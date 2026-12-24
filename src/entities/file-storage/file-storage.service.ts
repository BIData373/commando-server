import { IFileToStore } from './interfaces/file-to-store.interface'
import { IStoredFile } from './interfaces/stored-file.interface'
import { IStoredFileLocation } from './interfaces/stored-file-location.interface'

export abstract class FileStorageService {
  abstract upload(file: IFileToStore, folderName: string): Promise<IStoredFileLocation>

  abstract download(key: string): Promise<IStoredFile>

  abstract delete(location: IStoredFileLocation): Promise<void>
}
