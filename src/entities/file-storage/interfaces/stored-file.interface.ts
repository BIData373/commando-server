import { Readable } from 'node:stream';

export interface IStoredFile {
  stream: Readable;
  contentType: string;
  contentLength?: number;
}
