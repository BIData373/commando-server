import { createReadStream } from 'node:fs';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { IFileToStore } from '../../src/entities/file-storage/interfaces/file-to-store.interface';
import { IFsEntryFieldsToPatch } from '../../src/entities/file-storage/interfaces/fs-entry-fields-to-patch.interface';
import { STORAGE_DIR } from './consts';

interface IStoredMeta {
  folder: string;
  originalName: string;
  contentType: string;
  isTrashed: boolean;
}

interface IStoredFolder {
  id: number;
  parentFolder: string;
  name: string;
  isTrashed: boolean;
}

const ID_PATTERN = /^\d+$/;
const FOLDERS_FILE = 'folders.json';

let nextId = 1;
let folders: IStoredFolder[] = [];

function foldersPath() {
  return path.join(STORAGE_DIR, FOLDERS_FILE);
}

async function readFolders() {
  try {
    const raw = await readFile(foldersPath(), 'utf8');
    const stored: IStoredFolder[] = JSON.parse(raw);

    return stored;
  } catch {
    return [];
  }
}

function dataPath(id: string) {
  return path.join(STORAGE_DIR, id);
}

function metaPath(id: string) {
  return path.join(STORAGE_DIR, `${id}.json`);
}

async function writeFolders(updated: IStoredFolder[]) {
  folders = updated;
  await writeFile(foldersPath(), JSON.stringify(folders));
}

function findFolder(id: string) {
  return folders.find((folder) => String(folder.id) === id);
}

async function readMeta(key: string) {
  if (!ID_PATTERN.test(key)) {
    return null;
  }

  try {
    const meta: IStoredMeta = JSON.parse(await readFile(metaPath(key), 'utf8'));

    return meta;
  } catch {
    return null;
  }
}

export async function initStorage() {
  await mkdir(STORAGE_DIR, { recursive: true });

  folders = await readFolders();

  const entries = await readdir(STORAGE_DIR);
  const ids = entries
    .filter((name) => ID_PATTERN.test(name))
    .map(Number)
    .concat(folders.map(({ id }) => id));

  nextId = ids.length ? Math.max(...ids) + 1 : 1;
}

export async function createFolder(parentFolder: string, name: string) {
  const folder: IStoredFolder = {
    id: nextId++,
    parentFolder,
    name,
    isTrashed: false
  };

  await writeFolders([...folders, folder]);

  return folder.id;
}

async function readActiveFiles() {
  const entries = await readdir(STORAGE_DIR);
  const ids = entries.filter((entry) => ID_PATTERN.test(entry));
  const files = await Promise.all(ids.map(async (id) => ({ id, meta: await readMeta(id) })));

  return files.flatMap(({ id, meta }) => meta && !meta.isTrashed ? [{ id, meta }] : []);
}

export async function hasFileNamed(folder: string, name: string) {
  return (await readActiveFiles()).some(({ meta }) => meta.folder === folder && meta.originalName === name);
}

export async function listFolder(folderId: string) {
  const childFolders = folders
    .filter((folder) => !folder.isTrashed && folder.parentFolder === folderId)
    .map(({ id, name }) => ({ id, name }));

  const childFiles = (await readActiveFiles())
    .filter(({ meta }) => meta.folder === folderId)
    .map(({ id, meta }) => ({ id: Number(id), name: meta.originalName }));

  const folder = findFolder(folderId);

  return {
    folder: { id: folder?.id ?? folderId, name: folder?.name ?? folderId },
    children: [...childFolders, ...childFiles]
  };
}

export async function saveFile({ buffer, name, contentType }: IFileToStore, folder: string) {
  const id = nextId++;
  const meta: IStoredMeta = {
    folder,
    originalName: name,
    contentType,
    isTrashed: false
  };

  await writeFile(dataPath(String(id)), buffer);
  await writeFile(metaPath(String(id)), JSON.stringify(meta));

  return id;
}

export async function findFile(key: string) {
  const meta = await readMeta(key);

  if (!meta || meta.isTrashed || findFolder(meta.folder)?.isTrashed) {
    return null;
  }

  const { size } = await stat(dataPath(key));

  return { ...meta, size, open: () => createReadStream(dataPath(key)) };
}

export async function patchEntry(key: string, fieldsToPatch: IFsEntryFieldsToPatch) {
  if (findFolder(key)) {
    await writeFolders(folders.map((folder) => String(folder.id) === key ? { ...folder, ...fieldsToPatch } : folder));

    return true;
  }

  const meta = await readMeta(key);

  if (!meta) {
    return false;
  }

  await writeFile(metaPath(key), JSON.stringify({ ...meta, ...fieldsToPatch }));

  return true;
}
