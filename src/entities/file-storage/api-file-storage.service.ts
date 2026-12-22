import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common'
import axios, { AxiosInstance, HttpStatusCode, isAxiosError } from 'axios'
import { Readable } from 'node:stream'
import { fileStorageApiKey, fileStorageAppName, fileStorageFolder, fileStorageUrl } from '../../common/consts/env'
import { FILE_STORAGE_AUTH_HEADERS, FILE_STORAGE_UPLOAD_HEADERS } from './consts/headers'
import { FILE_STORAGE_ROUTES } from './consts/routes'
import { FileStorageService } from './file-storage.service'
import { buildRoutePath } from './functions/build-route-path'
import { findMissingEnv } from './functions/find-missing-env'
import { IFileStorageUploadResult } from './interfaces/file-storage-upload-result.interface'
import { IFileToStore } from './interfaces/file-to-store.interface'
import { IPatchFsEntriesBody } from './interfaces/patch-fs-entries-body.interface'
import { IStoredFile } from './interfaces/stored-file.interface'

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

  async upload({ buffer, name, contentType }: IFileToStore): Promise<string> {
    try {
      const { data } = await this.client.post<IFileStorageUploadResult>(
        buildRoutePath(FILE_STORAGE_ROUTES.upload, { folder: fileStorageFolder! }),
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

      return String(data.id)
    } catch (err) {
      this.logger.error('Upload failed', { err: ApiFileStorageService.describeError(err) })
      throw new ServiceUnavailableException('File storage is unavailable')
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

  async delete(key: string): Promise<void> {
    try {
      await this.client.patch<unknown, unknown, IPatchFsEntriesBody>(
        FILE_STORAGE_ROUTES.patchEntries,
        {
          fsEntriesToUpdate: [
            {
              fsEntryId: key,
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
    } catch (err) {
      this.logger.error(`Delete failed for key "${key}"`, { err: ApiFileStorageService.describeError(err) })
    }
  }
}
