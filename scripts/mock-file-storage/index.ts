import express, { NextFunction, Request, Response } from 'express';
import { FILE_STORAGE_UPLOAD_HEADERS } from '../../src/entities/file-storage/consts/headers';
import { FILE_STORAGE_ROUTES } from '../../src/entities/file-storage/consts/routes';
import { ICreateFolderBody } from '../../src/entities/file-storage/interfaces/create-folder-body.interface';
import { IFileStorageFolderResult } from '../../src/entities/file-storage/interfaces/file-storage-folder-result.interface';
import { IFileStorageUploadResult } from '../../src/entities/file-storage/interfaces/file-storage-upload-result.interface';
import { IFolderContents } from '../../src/entities/file-storage/interfaces/folder-contents.interface';
import { IPatchFsEntriesBody } from '../../src/entities/file-storage/interfaces/patch-fs-entries-body.interface';
import { DEFAULT_CONTENT_TYPE, MAX_UPLOAD_BYTES, PORT, STORAGE_DIR } from './consts';
import { createFolder, findFile, hasFileNamed, initStorage, listFolder, patchEntry, saveFile } from './storage';

const app = express();

app.use(express.json());

app.post(FILE_STORAGE_ROUTES.createFolder, async (req: Request<{ parentFolder: string }, unknown, ICreateFolderBody>, res) => {
  const name = req.body?.name;

  if (!name) {
    res.status(400).json({ message: 'Missing "name"' });
    return;
  }

  const id = await createFolder(req.params.parentFolder, String(name));
  const result: IFileStorageFolderResult = { id };

  console.log(`[MockFileStorage] Created folder ${id} (${req.params.parentFolder}/${name})`);
  res.status(201).json(result);
});

app.get(FILE_STORAGE_ROUTES.getFolder, async (req: Request<{ id: string }>, res) => {
  const { folder, children } = await listFolder(req.params.id);
  const offset = Number(req.query.offset ?? 0);
  const limit = req.query.limit === undefined ? children.length : Number(req.query.limit);

  const result: IFolderContents = {
    folder,
    children: children.slice(offset, offset + limit)
  };

  res.json(result);
});

app.post(
  FILE_STORAGE_ROUTES.upload,
  express.raw({ type: () => true, limit: MAX_UPLOAD_BYTES }),
  async (req, res) => {
    const encodedName = req.header(FILE_STORAGE_UPLOAD_HEADERS.fileName);
    const contentType = req.header(FILE_STORAGE_UPLOAD_HEADERS.fileType);
    const contentLength = Number(req.header(FILE_STORAGE_UPLOAD_HEADERS.contentLength));
    const buffer: unknown = req.body;

    if (!encodedName || !contentType) {
      res.status(400).json({
        message: `Missing "${FILE_STORAGE_UPLOAD_HEADERS.fileName}" or "${FILE_STORAGE_UPLOAD_HEADERS.fileType}" header`
      });
      return;
    }

    if (!Buffer.isBuffer(buffer) || !buffer.length) {
      res.status(400).json({ message: 'Missing file body' });
      return;
    }

    if (contentLength !== buffer.length) {
      res.status(400).json({
        message: `"${FILE_STORAGE_UPLOAD_HEADERS.contentLength}" is ${contentLength}, body is ${buffer.length} bytes`
      });
      return;
    }

    const name = decodeURIComponent(encodedName);
    const folder = String(req.params.folder);

    if (await hasFileNamed(folder, name)) {
      res.status(409).json({ message: `A file named "${name}" already exists in folder ${folder}` });
      return;
    }

    const id = await saveFile({ buffer, name, contentType }, folder);
    console.log(`[MockFileStorage] Stored ${id} (${name}, ${buffer.length} bytes)`);

    const result: IFileStorageUploadResult = { id };
    res.status(201).json(result);
  }
);

app.get(FILE_STORAGE_ROUTES.download, async (req, res) => {
  const file = await findFile(String(req.params.key));

  if (!file) {
    res.status(404).json({ message: 'File not found' });
    return;
  }

  res.setHeader('Content-Type', file.contentType || DEFAULT_CONTENT_TYPE);
  res.setHeader('Content-Length', file.size);
  file.open().pipe(res);
});

app.patch(FILE_STORAGE_ROUTES.patchEntries, async (req: Request<unknown, unknown, IPatchFsEntriesBody>, res) => {
  const entries = req.body?.fsEntriesToUpdate;

  if (!Array.isArray(entries)) {
    res.status(400).json({ message: 'Missing "fsEntriesToUpdate"' });
    return;
  }

  const notFound: string[] = [];

  for (const { fsEntryId, fieldsToPatch } of entries) {
    const patched = await patchEntry(String(fsEntryId), fieldsToPatch ?? {});

    if (patched) {
      console.log(`[MockFileStorage] Patched ${fsEntryId}`, fieldsToPatch);
    } else {
      notFound.push(String(fsEntryId));
    }
  }

  if (notFound.length) {
    res.status(404).json({ message: `File(s) not found: ${notFound.join(', ')}` });
    return;
  }

  res.sendStatus(204);
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[MockFileStorage] Error: ', err);

  if (!res.headersSent) {
    res.status(500).json({ message: err instanceof Error ? err.message : 'Internal error' });
  }
});

initStorage().then(() => {
  app.listen(PORT, () => {
    console.log(`Mock file storage on http://localhost:${PORT}`);
    console.log(`Storing files in ${STORAGE_DIR}`);
  });
});
