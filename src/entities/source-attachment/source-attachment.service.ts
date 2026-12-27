import { Injectable, Logger, NotFoundException, StreamableFile } from '@nestjs/common';
import { decodeMulterFilename, encodeContentDispositionFilename } from '../../common/functions/string';
import { PrismaService } from '../../common/prisma.service';
import { Prisma, SourceAttachment, User } from '../../types/prisma';
import { FileStorageService } from '../file-storage/file-storage.service';
import { IFileToStore } from '../file-storage/interfaces/file-to-store.interface';
import { IStoredFileLocation } from '../file-storage/interfaces/stored-file-location.interface';
import { viewerTypes } from '../permission/consts/permission-types';
import { UserInfo } from '../user/types/user-info.type';
import { CreateSourceAttachmentDto } from './dto/request/create-source-attachment.dto';
import { UpdateSourceAttachmentDto } from './dto/request/update-source-attachment.dto';

@Injectable()
export class SourceAttachmentService {
  static readonly include = {
    createdBy: true,
    updatedBy: true
  } satisfies Prisma.SourceAttachmentInclude;

  static readonly storedWhere = {
    key: { not: null }
  } satisfies Prisma.SourceAttachmentWhereInput;

  static accessibleWhere({ id: userId, info }: Pick<User, 'id'> & { info: Pick<UserInfo, 'isBI'> | null }) {
    if (info?.isBI) {
      return {} satisfies Prisma.SourceAttachmentWhereInput;
    }

    return {
      OR: [
        {
          source: {
            workspace: {
              permissions: { some: { userId, type: { in: viewerTypes } } }
            }
          }
        },
        {
          visibleToAssignees: true,
          source: {
            tasks: {
              some: {
                deletedAt: null,
                draft: false,
                assigneeStatuses: {
                  some: {
                    assignee: {
                      deletedAt: null,
                      users: { some: { userId } }
                    }
                  }
                }
              }
            }
          }
        }
      ]
    } satisfies Prisma.SourceAttachmentWhereInput;
  }

  // A draft only gets assignee statuses and views (saving the review marks its rows viewed)
  static async deleteDraftsTx(tx: Prisma.TransactionClient, where: Prisma.SourceAttachmentWhereInput) {
    const draftWhere = { draft: true, sourceAttachment: where } satisfies Prisma.TaskWhereInput;

    await Promise.all([
      tx.assigneeTaskStatus.deleteMany({ where: { task: draftWhere } }),
      tx.userViewedTasks.deleteMany({ where: { task: draftWhere } })
    ]);

    return await tx.task.deleteMany({ where: draftWhere });
  }

  private readonly logger = new Logger(SourceAttachmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly fileStorage: FileStorageService
  ) { }

  // FIX Hash the file (sha256) on upload and store it, to spot a document that is already attached to the source
  static toFileToStore({ buffer, originalname, mimetype }: Express.Multer.File) {
    return {
      buffer,
      name: decodeMulterFilename(originalname),
      contentType: mimetype
    } satisfies IFileToStore;
  }

  async upload(id: number, file: IFileToStore) {
    return await this.fileStorage.upload(file, String(id));
  }

  async create(
    { sourceId, visibleToAssignees }: Omit<CreateSourceAttachmentDto, 'context' | 'attachment'>,
    file: Express.Multer.File,
    userId: number
  ) {
    const fileToStore = SourceAttachmentService.toFileToStore(file);

    const { id } = await this.prisma.sourceAttachment.create({
      data: {
        name: fileToStore.name,
        size: file.size,
        sourceId,
        visibleToAssignees,
        createdById: userId,
        updatedById: userId
      },
      select: { id: true }
    });

    let location: IStoredFileLocation | undefined;

    try {
      location = await this.upload(id, fileToStore);

      return await this.prisma.sourceAttachment.update({
        where: { id },
        data: location,
        include: SourceAttachmentService.include
      });
    } catch (err) {
      await this.prisma.sourceAttachment.deleteMany({ where: { id } }).catch((deleteErr: unknown) => {
        this.logger.error(
          `Reverting attachment ${id} after a failed upload failed — an orphan row with no file is left in the DB`,
          { err: deleteErr }
        );
      });

      if (location) {
        this.logger.warn(`Attachment ${id} was uploaded as "${location.key}" but saving its key failed — trashing the file`);
        await this.fileStorage.delete(location);
      }

      throw err;
    }
  }

  async findOne(id: number) {
    return await this.prisma.sourceAttachment.findUnique({
      where: { id },
      include: SourceAttachmentService.include
    });
  }

  async download({ id, key, name }: SourceAttachment) {
    if (!key) {
      this.logger.warn(`Attachment ${id} has no stored file — its upload is still running, or its row was not reverted after a failed upload`);
      throw new NotFoundException('File not found in storage');
    }

    const { stream, contentType, contentLength } = await this.fileStorage.download(key);

    return new StreamableFile(stream, {
      type: contentType,
      length: contentLength,
      disposition: `attachment; filename*=UTF-8''${encodeContentDispositionFilename(name)}`
    });
  }

  async deleteFile(location: IStoredFileLocation) {
    await this.fileStorage.delete(location);
  }

  async update(id: number, dto: UpdateSourceAttachmentDto, updatedById: number) {
    return await this.prisma.sourceAttachment.update({
      where: { id },
      data: { ...dto, updatedById },
      include: SourceAttachmentService.include
    });
  }

  // The document's drafts go with it; its published tasks keep living without it
  async remove({ id, key, folderKey }: SourceAttachment) {
    const removed = await this.prisma.$transaction(async tx => {
      await SourceAttachmentService.deleteDraftsTx(tx, { id });

      return await tx.sourceAttachment.delete({
        where: { id },
        include: SourceAttachmentService.include
      });
    });

    if (key) {
      await this.fileStorage.delete({ key, folderKey });
    }

    return removed;
  }
}
