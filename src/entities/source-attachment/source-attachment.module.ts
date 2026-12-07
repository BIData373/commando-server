import { Module } from '@nestjs/common';
import { FileStorageModule } from '../file-storage/file-storage.module';
import { SourceAttachmentController } from './source-attachment.controller';
import { SourceAttachmentService } from './source-attachment.service';

@Module({
  imports: [FileStorageModule],
  controllers: [SourceAttachmentController],
  providers: [SourceAttachmentService],
  exports: [SourceAttachmentService]
})
export class SourceAttachmentModule { }
