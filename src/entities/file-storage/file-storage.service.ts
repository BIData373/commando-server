import { IFileToStore } from './interfaces/file-to-store.interface'
import { IStoredFile } from './interfaces/stored-file.interface'

export abstract class FileStorageService {
  abstract upload(file: IFileToStore, folder: string): Promise<string>

  abstract download(key: string): Promise<IStoredFile>

  abstract delete(key: string): Promise<void>
}
