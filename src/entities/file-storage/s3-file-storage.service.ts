import {
  DeleteObjectCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
  S3ServiceException
} from '@aws-sdk/client-s3'
import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { Readable } from 'node:stream'
import { s3Bucket } from '../../common/consts/env'
import { FileStorageService } from './file-storage.service'
import { createS3Client, S3_REQUIRED_ENV } from './functions/create-s3-client'
import { findMissingEnv } from './functions/find-missing-env'
import { IFileToStore } from './interfaces/file-to-store.interface'
import { IStoredFile } from './interfaces/stored-file.interface'
import { IStoredFileLocation } from './interfaces/stored-file-location.interface'

const KEY_PREFIX = 'sources'
const REQUEST_TIMEOUT_MS = 15_000
const DELETE_TIMEOUT_MS = 5_000

@Injectable()
export class S3FileStorageService extends FileStorageService {
  private readonly logger = new Logger(S3FileStorageService.name)
  private readonly s3Client: S3Client | null = null

  constructor() {
    super()

    const missing = findMissingEnv(S3_REQUIRED_ENV)

    if (missing.length) {
      this.logger.warn(`S3 client not initialized — missing env vars: ${missing.join(', ')}`)
      return
    }

    this.s3Client = createS3Client(REQUEST_TIMEOUT_MS)

    this.logger.log('S3 client initialized')
  }

  private get client() {
    if (!this.s3Client) {
      throw new ServiceUnavailableException('File storage is not configured')
    }

    return this.s3Client
  }

  private static describeError(err: unknown) {
    if (err instanceof S3ServiceException) {
      return `${err.name} (status ${err.$metadata.httpStatusCode ?? 'unknown'}): ${err.message}`
    }

    return err
  }

  async upload({ buffer, name, contentType }: IFileToStore): Promise<IStoredFileLocation> {
    const key = `${KEY_PREFIX}/${randomUUID()}${path.extname(name)}`

    try {
      await this.client.send(new PutObjectCommand({
        Bucket: s3Bucket,
        Key: key,
        Body: buffer,
        ContentType: contentType
      }))

      return { key, folderKey: null }
    } catch (err) {
      this.logger.error(`Upload failed for key "${key}"`, { err: S3FileStorageService.describeError(err) })

      if (this.s3Client && !(err instanceof S3ServiceException)) {
        this.logger.warn(`Upload for key "${key}" got no response from S3 — deleting it in case the object was stored`)

        try {
          await this.deleteObject(key)
          this.logger.log(`Cleanup of key "${key}" after the failed upload succeeded`)
        } catch (cleanupErr) {
          this.logger.error(
            `Cleanup of key "${key}" after the failed upload failed — the object may be orphaned in the bucket`,
            { err: S3FileStorageService.describeError(cleanupErr) }
          )
        }
      }

      throw new ServiceUnavailableException('File storage is unavailable')
    }
  }

  async download(key: string): Promise<IStoredFile> {
    try {
      const { Body, ContentType, ContentLength } = await this.client.send(new GetObjectCommand({
        Bucket: s3Bucket,
        Key: key
      }))

      if (!(Body instanceof Readable)) {
        throw new Error('S3 response body is not a readable stream')
      }

      return {
        stream: Body,
        contentType: ContentType ?? 'application/octet-stream',
        contentLength: ContentLength && ContentLength > 0 ? ContentLength : undefined
      }
    } catch (err) {
      if (err instanceof NoSuchKey) {
        throw new NotFoundException('File not found in storage')
      }

      this.logger.error(`Download failed for key "${key}"`, { err: S3FileStorageService.describeError(err) })
      throw new ServiceUnavailableException('File storage is unavailable')
    }
  }

  private async deleteObject(key: string) {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: s3Bucket, Key: key }),
      { abortSignal: AbortSignal.timeout(DELETE_TIMEOUT_MS) }
    )
  }

  async delete({ key }: IStoredFileLocation): Promise<void> {
    try {
      await this.deleteObject(key)
    } catch (err) {
      this.logger.error(`Delete failed for key "${key}" — the object is orphaned in the bucket`, { err: S3FileStorageService.describeError(err) })
    }
  }
}
