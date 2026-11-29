import { Module } from '@nestjs/common';
import { fileStorageDriver } from '../../common/consts/env';
import { ApiFileStorageService } from './api-file-storage.service';
import { FileStorageService } from './file-storage.service';
import { S3FileStorageService } from './s3-file-storage.service';

@Module({
  providers: [
    {
      provide: FileStorageService,
      useClass: fileStorageDriver === 's3' ? S3FileStorageService : ApiFileStorageService
    }
  ],
  exports: [FileStorageService]
})
export class FileStorageModule { }
