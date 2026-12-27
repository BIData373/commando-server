import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common'
import axios, { AxiosInstance, AxiosResponse, HttpStatusCode, isAxiosError } from 'axios'
import { Readable } from 'node:stream'
import { fileStorageApiKey, fileStorageAppName, fileStorageFolder, fileStorageUrl } from '../../common/consts/env'
import { IId } from '../../common/interfaces/id.interface'
import { FILE_STORAGE_AUTH_HEADERS, FILE_STORAGE_UPLOAD_HEADERS } from './consts/headers'
import { FILE_STORAGE_ROUTES } from './consts/routes'
import { FileStorageService } from './file-storage.service'
import { buildRoutePath } from './functions/build-route-path'
import { findMissingEnv } from './functions/find-missing-env'
import { ICreateFolderBody } from './interfaces/create-folder-body.interface'
import { IFileStorageEntry } from './interfaces/file-storage-entry.interface'
import { IFileStorageFolderResult } from './interfaces/file-storage-folder-result.interface'
import { IFileStorageUploadResult } from './interfaces/file-storage-upload-result.interface'
import { IFileToStore } from './interfaces/file-to-store.interface'
import { IFolderContents } from './interfaces/folder-contents.interface'
import { IGetFolderQuery } from './interfaces/get-folder-query.interface'
import { IPatchFsEntriesBody } from './interfaces/patch-fs-entries-body.interface'
import { IStoredFile } from './interfaces/stored-file.interface'
import { IStoredFileLocation } from './interfaces/stored-file-location.interface'
import { FolderOrderBy } from './types/folder-order-by.enum'

const FOLDER_PAGE_SIZE = 100
const LIST_FOLDER_TIMEOUT_MS = 15_000
const CREATE_FOLDER_TIMEOUT_MS = 5_000
const UPLOAD_TIMEOUT_MS = 15_000
const DOWNLOAD_TIMEOUT_MS = 15_000
const DELETE_TIMEOUT_MS = 5_000

const requiredEnv = {
  FILE_STORAGE_URL: fileStorageUrl,
  FILE_STORAGE_API_KEY: fileStorageApiKey,
  FILE_STORAGE_APP_NAME: fileStorageAppName,
  FILE_STORAGE_FOLDER: fileStorageFolder
}

@Injectable()
export class ApiFileStorageService extends FileStorageService {
  private readonly logger = new Logger(ApiFileStorageService.name)
  private readonly httpClient: AxiosInstance | null = null

  constructor() {
    super()

    const missing = findMissingEnv(requiredEnv)

    if (missing.length) {
      this.logger.warn(`API client not initialized — missing env vars: ${missing.join(', ')}`)
      return
    }

    this.httpClient = axios.create({
      baseURL: fileStorageUrl,
      headers: {
        [FILE_STORAGE_AUTH_HEADERS.apiKey]: fileStorageApiKey!,
        [FILE_STORAGE_AUTH_HEADERS.appName]: fileStorageAppName!
      }
    })

    this.logger.log('API client initialized')
  }

  private get client() {
    if (!this.httpClient) {
      throw new ServiceUnavailableException('File storage is not configured')
    }

    return this.httpClient
  }

  private static describeError(err: unknown) {
    if (isAxiosError(err)) {
      return err.response
        ? `status ${err.response.status}`
        : `${err.code ?? 'network error'}: ${err.message}`
    }

    return err
  }

  private static readEntryId(data: Partial<IId> | undefined) {
    if (data?.id === undefined || data.id === null) {
      throw new Error('File storage response is missing an id')
    }

    return String(data.id)
  }

  private async trash(fsEntryId: string) {
    await this.client.patch<unknown, unknown, IPatchFsEntriesBody>(
      FILE_STORAGE_ROUTES.patchEntries,
      {
        fsEntriesToUpdate: [
          {
            fsEntryId,
            fieldsToPatch: {
              isTrashed: true
            }
          }
        ]
      },
      {
        timeout: DELETE_TIMEOUT_MS
      }
    )
  }

  async listFolderChildren(folderId: string) {
    const children: IFileStorageEntry[] = []
    let page: IFileStorageEntry[]

    try {
      do {
        const { data } = await this.client.get<IFolderContents>(
          buildRoutePath(FILE_STORAGE_ROUTES.getFolder, { id: folderId }),
          {
            params: {
              limit: FOLDER_PAGE_SIZE,
              offset: children.length,
              orderBy: FolderOrderBy.ASC
            } satisfies IGetFolderQuery,
            timeout: LIST_FOLDER_TIMEOUT_MS
          }
        )

        page = data.children
        children.push(...page)
      } while (page.length > 0)

      return children
    } catch (err) {
      this.logger.error(`Listing folder "${folderId}" failed`, { err: ApiFileStorageService.describeError(err) })
      throw new ServiceUnavailableException('File storage is unavailable')
    }
  }

  async createFolder(name: string) {
    try {
      const { data } = await this.client.post<IFileStorageFolderResult, AxiosResponse<IFileStorageFolderResult>, ICreateFolderBody>(
        buildRoutePath(FILE_STORAGE_ROUTES.createFolder, { parentFolder: fileStorageFolder! }),
        { name },
        {
          timeout: CREATE_FOLDER_TIMEOUT_MS
        }
      )

      return ApiFileStorageService.readEntryId(data)
    } catch (err) {
      this.logger.error(`Folder creation failed for "${name}"`, { err: ApiFileStorageService.describeError(err) })

      if (this.httpClient && !(isAxiosError(err) && err.response)) {
        this.logger.warn(
          `Folder "${name}" may have been created under "${fileStorageFolder}" without its id being returned, so it was not cleaned up — check for an orphan folder`
        )
      }

      throw new ServiceUnavailableException('Failed to create the attachment folder in file storage')
    }
  }

  async uploadToFolder({ buffer, name, contentType }: IFileToStore, folder: string) {
    try {
      const { data } = await this.client.post<IFileStorageUploadResult>(
        buildRoutePath(FILE_STORAGE_ROUTES.upload, { folder }),
        buffer,
        {
          headers: {
            'Content-Type': 'application/octet-stream',
            [FILE_STORAGE_UPLOAD_HEADERS.fileName]: encodeURIComponent(name),
            [FILE_STORAGE_UPLOAD_HEADERS.fileType]: contentType,
            [FILE_STORAGE_UPLOAD_HEADERS.contentLength]: buffer.length
          },
          timeout: UPLOAD_TIMEOUT_MS
        }
      )

      return ApiFileStorageService.readEntryId(data)
    } catch (err) {
      this.logger.error(`Upload to folder "${folder}" failed`, { err: ApiFileStorageService.describeError(err) })
      throw new ServiceUnavailableException('File storage is unavailable')
    }
  }

  async upload(file: IFileToStore, folderName: string): Promise<IStoredFileLocation> {
    const folder = await this.createFolder(folderName)

    try {
      const key = await this.uploadToFolder(file, folder)

      return {
        key,
        folderKey: folder
      }
    } catch (err) {
      await this.trash(folder).catch((trashErr: unknown) => {
        this.logger.error(
          `Cleanup of folder "${folder}" failed — it is orphaned in storage, along with any file stored in it before the upload failed`,
          { err: ApiFileStorageService.describeError(trashErr) }
        )
      })

      throw err
    }
  }

  async download(key: string): Promise<IStoredFile> {
    try {
      const { data, headers } = await this.client.get<Readable>(
        buildRoutePath(FILE_STORAGE_ROUTES.download, { key }),
        {
          responseType: 'stream',
          timeout: DOWNLOAD_TIMEOUT_MS
        }
      )

      const contentLength = Number(headers['content-length'])

      return {
        stream: data,
        contentType: String(headers['content-type'] ?? 'application/octet-stream'),
        contentLength: Number.isFinite(contentLength) && contentLength > 0 ? contentLength : undefined
      }
    } catch (err) {
      if (isAxiosError(err) && err.response?.status === HttpStatusCode.NotFound) {
        throw new NotFoundException('File not found in storage')
      }

      this.logger.error(`Download failed for key "${key}"`, { err: ApiFileStorageService.describeError(err) })
      throw new ServiceUnavailableException('File storage is unavailable')
    }
  }

  async delete({ key, folderKey }: IStoredFileLocation): Promise<void> {
    try {
      await this.trash(folderKey ?? key)
    } catch (err) {
      const target = folderKey ? `folder "${folderKey}" of file "${key}"` : `file "${key}"`

      this.logger.error(`Delete failed for ${target} — it is orphaned in storage`, { err: ApiFileStorageService.describeError(err) })
    }
  }
}
