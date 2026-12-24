import { IFileStorageEntry } from './file-storage-entry.interface';

export interface IFolderContents {
  children: IFileStorageEntry[];
  folder: IFileStorageEntry;
}
