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

const ID_PATTERN = /^\d+$/;

let nextId = 1;

function dataPath(id: string) {
  return path.join(STORAGE_DIR, id);
}

function metaPath(id: string) {
  return path.join(STORAGE_DIR, `${id}.json`);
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

  const ids = (await readdir(STORAGE_DIR))
    .filter((name) => ID_PATTERN.test(name))
    .map(Number);

  nextId = ids.length ? Math.max(...ids) + 1 : 1;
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

  if (!meta || meta.isTrashed) {
    return null;
  }

  const { size } = await stat(dataPath(key));

  return { ...meta, size, open: () => createReadStream(dataPath(key)) };
}

export async function patchEntry(key: string, fieldsToPatch: IFsEntryFieldsToPatch) {
  const meta = await readMeta(key);

  if (!meta) {
    return false;
  }

  await writeFile(metaPath(key), JSON.stringify({ ...meta, ...fieldsToPatch }));

  return true;
}
