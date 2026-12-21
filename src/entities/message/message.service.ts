import { Injectable } from '@nestjs/common';
import { map, uniq } from 'lodash';

import { PrismaService } from '../../common/prisma.service';
import { Prisma } from '../../types/prisma';
import { CreateMessageDto } from './dto/request/create-message.dto';
import { ListMessagesQueryDto } from './dto/request/list-messages-query.dto';

type MessageFilterHandlerFunction = () => Promise<Prisma.MessageGetPayload<typeof MessageService.findManyOptions>[]>

@Injectable()
export class MessageService {
  static readonly include = {
    user: true,
    createdBy: true,
    updatedBy: true,
    deletedBy: true
  } satisfies Prisma.MessageInclude;

  static readonly orderBy = {
    createdAt: 'desc'
  } satisfies Prisma.MessageOrderByWithRelationInput;

  static readonly findManyOptions = {
    include: MessageService.include,
    orderBy: MessageService.orderBy
  } satisfies Prisma.MessageFindManyArgs;

  constructor(private readonly prisma: PrismaService) { }

  async create({ context, ...dto }: CreateMessageDto, userId: number) {
    const message = await this.prisma.message.create({
      data: {
        ...dto,
        userId,
        createdById: userId,
        updatedById: userId
      },
      include: MessageService.include
    });

    const now = new Date()
    await this.prisma.userViewedTasks.upsert({
      where: { userId_taskId: { userId, taskId: dto.taskId } },
      create: { userId, taskId: dto.taskId },
      update: { viewedAt: now },
    });

    return { ...message, viewed: true }
  }

  async findMessagesByFilter({
    isArchived,
    ...dto
  }: ListMessagesQueryDto,
    userId: number
  ) {
    const handlers = {
      taskIds: () => this.findByTaskIds(dto.taskIds!, userId),
      workspaceId: () => this.findInWorkspace(dto.workspaceId!, userId, isArchived),
      personal: () => this.findPersonal(userId, isArchived),
    } satisfies Record<keyof typeof dto, MessageFilterHandlerFunction>

    const keys = Object.keys(handlers) as (keyof typeof dto)[];
    const handlerKey = keys.find(k => Boolean(dto[k]));
    return handlerKey ? await handlers[handlerKey]() : [];
  }

  async findByTaskIds(taskIds: number[], userId: number,) {
    const message = await this.getIsMessageViewedExtension(null, userId, taskIds)
    return await message.findMany({
      where: { taskId: { in: taskIds }, deletedAt: null },
      ...MessageService.findManyOptions
    });
  }

  async findInWorkspace(workspaceId: number, userId: number, isArchived?: boolean) {
    const archiveWhere: Prisma.TaskWhereInput = isArchived
      ? {
        OR: [
          { archivedAt: { not: null } },
          {
            archivedWorkspaceAssigneeTask: {
              some: {
                assignee: {
                  deletedAt: null
                }
              }
            }
          }
        ]
      }
      : { archivedAt: null };

    const messages = await this.prisma.message.findMany({
      where: {
        deletedAt: null,
        task: {
          deletedAt: null,
          workspaceId,
          ...archiveWhere
        }
      },
      ...MessageService.findManyOptions
    });

    return await this.withViewed(messages, userId);
  }

  async findPersonal(userId: number, isArchived?: boolean) {
    const archiveWhere: Prisma.TaskWhereInput = {
      archivedUserAssigneeTask: isArchived ?
        { some: { userId } } : { none: { userId } }
    };
    const messages = await this.prisma.message.findMany({
      where: {
        deletedAt: null,
        task: {
          deletedAt: null,
          assigneeStatuses: {
            some: {
              assignee: {
                deletedAt: null,
                users: { some: { userId } }
              }
            }
          },
          ...archiveWhere,
        }
      },
      ...MessageService.findManyOptions
    });

    return await this.withViewed(messages, userId);
  }

  // A message is viewed when its task was opened after the message was written
  private async withViewed<TMessage extends { taskId: number; createdAt: Date }>(messages: TMessage[], userId: number) {
    const viewedTasks = await this.prisma.userViewedTasks.findMany({
      where: { userId, taskId: { in: uniq(map(messages, 'taskId')) } },
      select: { taskId: true, viewedAt: true }
    });
    const viewedAtByTaskId = new Map(viewedTasks.map(({ taskId, viewedAt }) => [taskId, viewedAt]));

    return messages.map(message => {
      const viewedAt = viewedAtByTaskId.get(message.taskId);
      return { ...message, viewed: !!viewedAt && viewedAt >= message.createdAt };
    });
  }

  async findOne(id: number, userId: number) {
    const message = await this.getIsMessageViewedExtension(id, userId)
    return await message.findUnique({
      where: { id, deletedAt: null },
      include: MessageService.include
    })
  }


  async remove(id: number, deletedById: number) {
    return await this.updateMessage(id, deletedById, { deletedAt: new Date(), deletedById });
  }

  async updateMessage(id: number, userId: number, data: Prisma.MessageUncheckedUpdateInput) {
    const message = await this.getIsMessageViewedExtension(id, userId);
    return await message.update({
      where: { id },
      data,
      include: MessageService.include
    });
  }

  async getIsMessageViewedExtension(
    id: number | null,
    userId: number,
    taskIds?: number[]
  ) {
    const viewedTask = await this.prisma.userViewedTasks.findFirst({
      where: {
        userId,
        task: (taskIds ? { id: { in: taskIds } } : { messages: { some: { id: id! } } })
      },
      select: { viewedAt: true }
    });

    const viewedAt = viewedTask?.viewedAt ?? null;
    return this.prisma.$extends({
      result: {
        message: {
          viewed: {
            needs: { createdAt: true },
            compute: (msg) => viewedAt !== null && viewedAt >= msg.createdAt,
          }
        }
      }
    }).message
  }
}
