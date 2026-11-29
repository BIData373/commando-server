import path from 'node:path';
import { mockFileStorageDir, mockFileStoragePort } from '../../src/common/consts/env';

export const PORT = Number(mockFileStoragePort ?? 4100);
export const STORAGE_DIR = path.resolve(mockFileStorageDir ?? 'tmp/mock-file-storage');

export const DEFAULT_CONTENT_TYPE = 'application/octet-stream';
export const MAX_UPLOAD_BYTES = 30 * 1024 * 1024;
