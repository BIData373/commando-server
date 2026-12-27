import { GetObjectCommand } from '@aws-sdk/client-s3';
import {
  fileStorageApiKey,
  fileStorageAppName,
  fileStorageFolder,
  fileStorageUrl,
  s3Bucket
} from '../../src/common/consts/env';
import { createPrismaAdapter } from '../../src/common/functions/prisma-adapter';
import { ApiFileStorageService } from '../../src/entities/file-storage/api-file-storage.service';
import { createS3Client, S3_REQUIRED_ENV } from '../../src/entities/file-storage/functions/create-s3-client';
import { findMissingEnv } from '../../src/entities/file-storage/functions/find-missing-env';
import { IFileToStore } from '../../src/entities/file-storage/interfaces/file-to-store.interface';
import { PrismaClient } from '../../src/types/prisma';
import { S3_DOWNLOAD_TIMEOUT_MS, S3_KEY_PREFIX } from './consts';

const dryRun = process.argv.includes('--dry-run');

const missing = findMissingEnv({
  ...S3_REQUIRED_ENV,
  FILE_STORAGE_URL: fileStorageUrl,
  FILE_STORAGE_API_KEY: fileStorageApiKey,
  FILE_STORAGE_APP_NAME: fileStorageAppName,
  FILE_STORAGE_FOLDER: fileStorageFolder
});

if (missing.length) {
  console.error(`[Migrate] Missing env vars: ${missing.join(', ')} — exiting`);
  process.exit(1);
}

const s3 = createS3Client(S3_DOWNLOAD_TIMEOUT_MS);

const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const fileStorage = new ApiFileStorageService();

async function downloadFromS3(key: string) {
  const { Body, ContentType } = await s3.send(
    new GetObjectCommand({ Bucket: s3Bucket!, Key: key }),
    { abortSignal: AbortSignal.timeout(S3_DOWNLOAD_TIMEOUT_MS) }
  );

  if (!Body) {
    throw new Error('Empty S3 body');
  }

  const bytes = await Body.transformToByteArray();

  return {
    buffer: Buffer.from(bytes),
    contentType: ContentType ?? 'application/octet-stream'
  };
}

async function store(id: number, file: IFileToStore, folderIds: Map<string, string>) {
  const folderName = String(id);
  const existingFolder = folderIds.get(folderName);

  if (!existingFolder) {
    const folderKey = await fileStorage.createFolder(folderName);
    folderIds.set(folderName, folderKey);

    const key = await fileStorage.uploadToFolder(file, folderKey);

    return { key, folderKey };
  }

  const children = await fileStorage.listFolderChildren(existingFolder);
  const existingFile = children.find((child) => child.name === file.name);

  if (existingFile) {
    console.log(`[Migrate] #${id} "${file.name}" — reusing file ${existingFile.id} from an earlier run`);

    return { key: String(existingFile.id), folderKey: existingFolder };
  }

  console.log(`[Migrate] #${id} "${file.name}" — reusing folder ${existingFolder} from an earlier run`);

  const key = await fileStorage.uploadToFolder(file, existingFolder);

  return { key, folderKey: existingFolder };
}

async function main() {
  const attachments = await prisma.sourceAttachment.findMany({
    where: { key: { startsWith: S3_KEY_PREFIX } },
    select: { id: true, key: true, name: true },
    orderBy: { id: 'asc' }
  });

  console.log(`[Migrate] ${attachments.length} attachment(s) to migrate${dryRun ? ' (dry run)' : ''}`);

  const folders = await fileStorage.listFolderChildren(fileStorageFolder!);
  const folderIds = new Map(folders.map(({ id, name }) => [name, String(id)]));

  const failed: number[] = [];
  let migrated = 0;

  for (const { id, key, name } of attachments) {
    try {
      const { buffer, contentType } = await downloadFromS3(key!);

      if (dryRun) {
        console.log(`[Migrate] #${id} "${name}" — ${buffer.length} bytes, ${contentType}${folderIds.has(String(id)) ? ', folder exists from an earlier run' : ''}`);
        continue;
      }

      const location = await store(id, { buffer, name, contentType }, folderIds);

      await prisma.sourceAttachment.update({
        where: { id },
        data: location
      });

      migrated++;
      console.log(`[Migrate] #${id} "${name}" — ${key} → ${location.key} (folder ${location.folderKey})`);
    } catch (err) {
      failed.push(id);
      console.error(`[Migrate] #${id} "${name}" failed (${key}) — it keeps its S3 key, so the next run picks up where this one stopped`, err);
    }
  }

  console.log(`[Migrate] Done — migrated: ${migrated}, failed: ${failed.length}${failed.length ? ` (ids: ${failed.join(', ')})` : ''}`);

  if (failed.length) {
    process.exitCode = 1;
  }
}

main()
  .catch(err => {
    console.error('[Migrate] Fatal error', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
