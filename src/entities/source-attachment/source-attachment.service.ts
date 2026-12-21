import { Injectable, StreamableFile } from '@nestjs/common';
import { decodeMulterFilename, encodeContentDispositionFilename } from '../../common/functions/string';
import { PrismaService } from '../../common/prisma.service';
import { Prisma, SourceAttachment, User } from '../../types/prisma';
import { FileStorageService } from '../file-storage/file-storage.service';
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

  constructor(
    private readonly prisma: PrismaService,
    private readonly fileStorage: FileStorageService
  ) { }

  // FIX Hash the file (sha256) on upload and store it, to spot a document that is already attached to the source
  async upload(file: Express.Multer.File) {
    const name = decodeMulterFilename(file.originalname);
    const key = await this.fileStorage.upload({ buffer: file.buffer, name, contentType: file.mimetype });

    return { key, name };
  }

  async create(
    { sourceId, visibleToAssignees }: Omit<CreateSourceAttachmentDto, 'context' | 'attachment'>,
    file: Express.Multer.File,
    userId: number
  ) {
    const { key, name } = await this.upload(file);

    return await this.prisma.sourceAttachment.create({
      data: {
        key,
        name,
        size: file.size,
        sourceId,
        visibleToAssignees,
        createdById: userId,
        updatedById: userId
      },
      include: SourceAttachmentService.include
    });
  }

  async findOne(id: number) {
    return await this.prisma.sourceAttachment.findUnique({
      where: { id },
      include: SourceAttachmentService.include
    });
  }

  async download({ key, name }: SourceAttachment) {
    const { stream, contentType, contentLength } = await this.fileStorage.download(key);

    return new StreamableFile(stream, {
      type: contentType,
      length: contentLength,
      disposition: `attachment; filename*=UTF-8''${encodeContentDispositionFilename(name)}`
    });
  }

  async deleteFile(key: string) {
    await this.fileStorage.delete(key);
  }

  async update(id: number, dto: UpdateSourceAttachmentDto, updatedById: number) {
    return await this.prisma.sourceAttachment.update({
      where: { id },
      data: { ...dto, updatedById },
      include: SourceAttachmentService.include
    });
  }

  // The document's drafts go with it; its published tasks keep living without it
  async remove({ id, key }: SourceAttachment) {
    const removed = await this.prisma.$transaction(async tx => {
      await SourceAttachmentService.deleteDraftsTx(tx, { id });

      return await tx.sourceAttachment.delete({
        where: { id },
        include: SourceAttachmentService.include
      });
    });

    await this.fileStorage.delete(key);

    return removed;
  }
}
