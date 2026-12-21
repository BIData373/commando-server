import { Injectable } from '@nestjs/common'
import { keyBy, mapValues, maxBy, omit } from 'lodash'
import { chatUrl, messageRelayUsername, invalidationDays, notificationTemplate, vectorUrl } from '../../common/consts/env'
import { renderTemplate } from '../../common/functions/template'
import { PrismaService } from '../../common/prisma.service'
import { ArchivedUserAssigneeTask, ArchivedWorkspaceAssigneeTask, PermissionType, Prisma, Task, User } from '../../types/prisma'
import { ArchivedWorkspaceAssigneeService } from '../archived-workspace-assignee-task/archived-workspace-assignee-task.service'
import { MessageRelayService } from '../services/message-relay.service'
import { SourceAttachmentService } from '../source-attachment/source-attachment.service'
import { tagsConnectOrCreateArgs, tagsSetOrCreateArgs } from '../tag/functions/tag-args'
import { WorkspaceWithPermissions } from '../workspace/types/workspace-with-permission.type'
import { WorkspaceService } from '../workspace/workspace.service'
import { CreateTaskDto } from './dto/request/create-task.dto'
import { UpdateTaskDto } from './dto/request/update-task.dto'
import { taskAssigneeStatusesCreateArgs } from './functions/task-args'
import dayjs from 'dayjs'


type AssigneeStatusInclude = {
  include: {
    assignee: {
      include: {
        users: { include: { user: true } }
        _count: { select: { users: true } }
      }
    }
    status: true
    createdBy: true
    updatedBy: true
  }
}

type AssigneeStatusEntity = Prisma.AssigneeTaskStatusGetPayload<AssigneeStatusInclude>

type WorkspaceInclude = { include: { userWorkspaceVisits: true } }

export type TaskIncludePayload = Prisma.TaskGetPayload<{
  include: {
    assigneeStatuses: AssigneeStatusInclude,
    updatedBy: true,
    source: true,
    tags: true,
    messages: true,
    status: true,
    archivedWorkspaceAssigneeTask: true,
    archivedUserAssigneeTask: true,
    workspace: WorkspaceInclude,
    userViewedTasks: true,
    _count: {
      select: {
        assigneeStatuses: true,
        messages: true
      }
    }
  }
}>

type TaskLatestUpdatePayload = Prisma.TaskGetPayload<{
  include: {
    assigneeStatuses: AssigneeStatusInclude,
    updatedBy: true
  }
}>

@Injectable()
export class TaskService {
  static readonly TASK_ROW_ID_SEPARATOR = "_"

  static readonly commonWhere: Prisma.TaskWhereInput = {
    deletedAt: null,
    OR: [
      { sourceId: null },
      { source: { draft: false } }
    ]
  }

  static readonly orderBy = {
    createdAt: 'desc'
  } satisfies Prisma.TaskOrderByWithRelationInput;

  // Every count goes through one _count, so ask for them all here: two spread _counts keep only the last.
  // userId counts the statuses whose assignee includes that user
  static includeCounts({ messages = false, userId }: { messages?: boolean; userId?: number }) {
    return {
      _count: {
        select: {
          messages: messages && { where: { deletedAt: null } },
          assigneeStatuses: userId !== undefined && {
            where: { assignee: { users: { some: { userId } } } }
          }
        }
      }
    } satisfies Prisma.TaskInclude
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly messageRelayService: MessageRelayService
  ) { }

  static baseInclude(userId?: number, attachmentsWhere?: Prisma.SourceAttachmentWhereInput) {
    return {
      tags: { include: { createdBy: true, updatedBy: true } },
      source: {
        where: { deletedAt: null },
        include: {
          tags: { include: { createdBy: true, updatedBy: true } },
          createdBy: true,
          updatedBy: true,
          deletedBy: true,
          attachments: {
            where: attachmentsWhere,
            include: SourceAttachmentService.include,
            orderBy: { createdAt: 'asc' }
          }
        }
      },
      messages: {
        where: { deletedAt: null },
        include: {
          user: true,
          createdBy: true,
          updatedBy: true,
          deletedBy: true
        },
        orderBy: TaskService.orderBy,
        take: 1,
      },
      ...TaskService.includeCounts({ messages: true, userId }),
      createdBy: true,
      updatedBy: true,
      deletedBy: true,
      status: true,
      assigneeStatuses: {
        where: {
          assignee: {
            deletedAt: null,
          }
        },
        orderBy: { assigneeId: 'asc' },
        include: {
          assignee: {
            include: {
              users: { include: { user: true } },
              createdBy: true,
              updatedBy: true,
              deletedBy: true,
              _count: {
                select: {
                  users: userId !== undefined
                    ? { where: { userId, statusEditable: true } }
                    : true
                }
              }
            }
          },
          status: true,
          createdBy: true,
          updatedBy: true
        }
      }
    } satisfies Prisma.TaskInclude
  }

  // The task as a whole was last touched by whichever came last: an edit to the task itself or to one of its assignee statuses
  static withLatestUpdate<TTask extends TaskLatestUpdatePayload>(task: TTask) {
    const { updatedAt, updatedBy } = maxBy([task, ...task.assigneeStatuses], 'updatedAt')!

    return { ...task, updatedAt, updatedBy }
  }

  static withWorkspaceInclude(userId?: number, workspaceId?: number, attachmentsWhere?: Prisma.SourceAttachmentWhereInput) {
    return {
      ...TaskService.baseInclude(userId, attachmentsWhere),
      workspace: {
        include: {
          createdBy: true,
          updatedBy: true,
          deletedBy: true,
          ...(userId && { userWorkspaceVisits: { where: { userId, workspaceId } } }),
          permissions: userId
            ? { where: { userId } }
            : true
        }
      },
      userViewedTasks: { where: { userId } }
    } satisfies Prisma.TaskInclude
  }

  static withArchivedInclude(userId: number, attachmentsWhere?: Prisma.SourceAttachmentWhereInput) {
    return {
      ...TaskService.baseInclude(userId, attachmentsWhere),
      archivedWorkspaceAssigneeTask: true,
      archivedUserAssigneeTask: { where: { userId } }
    } satisfies Prisma.TaskInclude
  }

  static withWorkspaceAndArchivedInclude(userId: number, attachmentsWhere?: Prisma.SourceAttachmentWhereInput) {
    return {
      ...TaskService.withWorkspaceInclude(userId, undefined, attachmentsWhere),
      ...TaskService.withArchivedInclude(userId, attachmentsWhere)
    } satisfies Prisma.TaskInclude
  }

  static getArchivedIdsMap(
    archives: (ArchivedWorkspaceAssigneeTask | ArchivedUserAssigneeTask)[]
  ): Record<number, Date | undefined> {
    return mapValues(keyBy(archives, 'assigneeId'), 'createdAt')
  }

  static formatAssigneeStatus(
    workspace: WorkspaceWithPermissions,
    user: User,
    workspaceArchivedIds: Record<number, Date | undefined>,
    personalArchivedIds: Record<number, Date | undefined>,
    wholeTaskArchivedAt: Date | null,
    isAssigned: boolean,
    isWorkspaceArchive: boolean,
    assigneeStatus?: AssigneeStatusEntity,
  ) {
    const workspaceArchivedAt = (assigneeStatus && workspaceArchivedIds[assigneeStatus.assigneeId])
      ?? wholeTaskArchivedAt
      ?? null
    const personalArchivedAt = (assigneeStatus && personalArchivedIds[assigneeStatus.assigneeId]) ?? null

    const isTaskArchived = isWorkspaceArchive ? workspaceArchivedAt : (workspaceArchivedAt || personalArchivedAt)

    const isEditableAssignee = !!assigneeStatus?.assignee.statusEditable &&
      assigneeStatus.assignee._count.users > 0

    const editable = !!user.info?.isBI || (
      ((
        workspace.assigneeStatusEditable && isAssigned && isEditableAssignee) ||
        workspace.permissions[0]?.type === PermissionType.MANAGER
      ) && !isTaskArchived
    )

    return {
      ...assigneeStatus,
      workspaceArchivedAt,
      personalArchivedAt,
      editable
    }
  }

  static formatTaskWorkspace(workspace: WorkspaceWithPermissions, user: User) {
    return {
      ...workspace,
      permissionType: !!user.info?.isBI
        ? PermissionType.MANAGER
        : workspace?.permissions?.[0]?.type
    }
  }

  static filterByArchivedAssignee<TTask extends TaskIncludePayload>(
    task: TTask,
    archivedIds: Record<number, Date | undefined>,
    isArchived?: boolean,
  ) {
    if (isArchived === undefined) {
      return task.assigneeStatuses
    }

    const isWholeTaskArchived = !!task.archivedAt

    if (task.assigneeStatuses.length === 0) {
      return isWholeTaskArchived !== isArchived ? null : task.assigneeStatuses
    }
    const activeAssignees = task.assigneeStatuses.filter(
      ({ assigneeId }) => isArchived
        ? !!archivedIds[assigneeId]
        : !archivedIds[assigneeId]
    )

    return activeAssignees.length === 0 ? null : activeAssignees
  }

  static formatAdditionalTaskFields<TTask extends TaskIncludePayload>(
    originalTask: TTask,
    workspace: WorkspaceWithPermissions,
    user: User,
    archiveLocation: 'workspace' | 'personal',
    isArchived?: boolean
  ) {
    const { assigneeStatuses, messages, status, ...rest } = TaskService.withLatestUpdate(originalTask)

    const workspaceArchiveMap = TaskService.getArchivedIdsMap(originalTask.archivedWorkspaceAssigneeTask)
    const personalArchiveMap = TaskService.getArchivedIdsMap(originalTask.archivedUserAssigneeTask)

    const isWorkspace = archiveLocation === 'workspace'
    const archivedIds = isWorkspace ? workspaceArchiveMap : personalArchiveMap

    const activeAssignees = TaskService.filterByArchivedAssignee(originalTask, archivedIds, isArchived)
    if (!activeAssignees) {
      return []
    }

    const isAssigned = originalTask._count.assigneeStatuses > 0

    return [{
      ...rest,
      status,
      // Task-level editable / archive fields, present whether or not the task has assignees
      ...TaskService.formatAssigneeStatus(
        workspace,
        user,
        workspaceArchiveMap,
        personalArchiveMap,
        originalTask.archivedAt,
        isAssigned,
        isWorkspace
      ),
      assigneeStatuses: activeAssignees.map(assigneeStatus =>
        TaskService.formatAssigneeStatus(
          workspace,
          user,
          workspaceArchiveMap,
          personalArchiveMap,
          originalTask.archivedAt,
          isAssigned,
          isWorkspace,
          assigneeStatus
        )
      ),
      workspace: TaskService.formatTaskWorkspace(workspace, user),
      ...TaskService.formatUserViewedTask(originalTask, user, isAssigned),
    }]
  }

  private async sendTaskCreatedNotifications(
    workspace: { title: string; chatNotification: boolean; mailNotification: boolean },
    taskId: number,
    taskName: string,
    recipients: string[]
  ) {
    const title = `קיבלת הנחיה חדשה מ${workspace.title}`
    const taskUrl = `${vectorUrl}/personal/tasks/${taskId}`

    if (workspace.chatNotification) {
      const chatMessage = `ההנחיה: ${taskName}\n מעבר להנחיה: ${taskUrl}`

      await this.messageRelayService.sendNotification(recipients, title, chatMessage, 'chat', undefined, messageRelayUsername!)
    }

    if (workspace.mailNotification) {
      const html = renderTemplate(notificationTemplate!, {
        workspaceName: workspace.title,
        taskName,
        taskUrl,
        vectorUrl: vectorUrl,
        chatUrl: chatUrl,
      })

      await this.messageRelayService.sendNotification(recipients, title, html, 'mail')
    }
  }

  async findDefaultStatusInWorkspaces(...workspaceIds: number[]) {
    return await this.prisma.workspaceStatus.findMany({
      where: { type: 'NOT_STARTED', workspaceId: { in: workspaceIds } },
      orderBy: { id: 'asc' }
    })
  }


  static async getLastSerialId(
    tx: Prisma.TransactionClient,
    workspaceId: number,
    forUpdate: boolean = false
  ) {
    const [{ taskCounter }] = await tx.$queryRaw<{ taskCounter: number }[]>`
      SELECT "task_counter" AS "taskCounter"
      FROM "workspaces"
      WHERE "id" = ${workspaceId}
      ${forUpdate ? Prisma.sql`FOR UPDATE` : Prisma.empty}
    `

    return taskCounter
  }

  async create(
    { tags, workspaceId, sourceId, assignees, context, ...dto }: CreateTaskDto,
    user: User
  ) {
    const userId = user.id
    const [notStartedStatus] = await this.findDefaultStatusInWorkspaces(workspaceId)

    const createdTask = await this.prisma.$transaction(async tx => {
      const lastSerialId = await TaskService.getLastSerialId(tx, workspaceId, true)

      // A draft source's tasks are numbered and announced when the source is published
      const source = typeof sourceId === 'number'
        ? await tx.source.findUniqueOrThrow({ where: { id: sourceId }, select: { draft: true } })
        : null

      const task = await tx.task.create({
        data: {
          ...dto,
          ...(!source?.draft && { serialId: lastSerialId + 1 }),
          createdById: userId,
          updatedById: userId,
          workspaceId,
          statusId: notStartedStatus.id,
          ...(typeof sourceId === 'number' && {
            sourceId
          }),
          ...(assignees?.length && {
            assigneeStatuses: taskAssigneeStatusesCreateArgs(assignees, notStartedStatus.id, userId)
          }),
          ...(tags && {
            tags: tagsConnectOrCreateArgs(tags, workspaceId, userId)
          })
        },
        include: TaskService.withWorkspaceInclude(userId, workspaceId)
      })

      if (!source?.draft) {
        await WorkspaceService.bumpSerialIdsTx(tx, workspaceId, 1)
      }

      return task
    })

    if (!createdTask.source?.draft && assignees?.length) {
      const users = await this.prisma.user.findMany({
        where: {
          assignees: {
            some: {
              assigneeId: {
                in: assignees.map(({ id }) => id)
              }
            }
          }
        },
        select: {
          upn: true
        }
      })
      const recipients = users.map(({ upn }) => upn)

      await this.sendTaskCreatedNotifications(
        createdTask.workspace,
        createdTask.id,
        createdTask.title,
        recipients
      )
    }
    return await this.findOne(createdTask.id, user)
  }

  // FIX Dont include assignee users?
  async findInWorkspace(
    workspace: WorkspaceWithPermissions,
    user: User,
    sourceId?: number
  ) {
    return await this.prisma.task.findMany({
      where: {
        workspaceId: workspace.id,
        // A single source's tasks include its drafts, same as findBySource
        ...(sourceId ? { sourceId, deletedAt: null } : TaskService.commonWhere)
      },
      include: {
        ...TaskService.withArchivedInclude(user.id, SourceAttachmentService.accessibleWhere(user)),
        ...TaskService.withWorkspaceInclude(user.id, workspace.id, SourceAttachmentService.accessibleWhere(user)),
      },
      orderBy: TaskService.orderBy
    })
  }

  async findInWorkspaceFormatted(
    workspace: WorkspaceWithPermissions,
    user: User,
    isArchived?: boolean
  ) {
    const tasks = await this.findInWorkspace(workspace, user)

    return tasks.flatMap(task => TaskService.formatAdditionalTaskFields(
      task,
      workspace,
      user,
      'workspace',
      isArchived
    ))
  }

  static formatTaskRowId(taskId: number, assigneeId?: number) {
    return `${taskId}${TaskService.TASK_ROW_ID_SEPARATOR}${assigneeId}`
  }

  static isTimePassed(createdAt: Date) {
    const now = dayjs()
    return now.diff(dayjs(createdAt), 'days') >= invalidationDays
  }

  static formatUserViewedTask(
    { messages, userViewedTasks, workspace, createdAt }: TaskIncludePayload,
    user: User,
    isAssigned: boolean
  ) {

    const [latestWorkspaceEntry] = workspace.userWorkspaceVisits
    const [viewedTask] = userViewedTasks
    const [lastMessage] = messages

    const isTaskOpened = viewedTask?.viewedAt != null

    const viewedMessages = lastMessage == null || TaskService.isTimePassed(lastMessage.createdAt) || (
      isTaskOpened &&
      lastMessage.createdAt <= viewedTask.viewedAt
    )

    const viewedInWorkspaceTable = !!latestWorkspaceEntry && createdAt <= latestWorkspaceEntry.visitedAt
    const viewedInPersonalTable = isAssigned && user?.personalAreaEnteredAt !== null && createdAt <= user.personalAreaEnteredAt
    const viewedInTable = TaskService.isTimePassed(createdAt) || viewedInWorkspaceTable || viewedInPersonalTable || isTaskOpened

    return {
      viewedInTable,
      viewedMessages,
      lastMessage: lastMessage
        ? { ...lastMessage, viewed: isTaskOpened && lastMessage.createdAt <= viewedTask.viewedAt }
        : null
    }
  }

  static extractTaskToRows<TTask extends TaskIncludePayload>(
    task: TTask,
    workspace: WorkspaceWithPermissions,
    user: User,
    archiveLocation: 'workspace' | 'personal',
    isArchived?: boolean
  ) {
    const { assigneeStatuses, messages, status, ...taskFields } = task

    const workspaceArchiveMap = TaskService.getArchivedIdsMap(task.archivedWorkspaceAssigneeTask)
    const personalArchiveMap = TaskService.getArchivedIdsMap(task.archivedUserAssigneeTask)

    const isWorkspace = archiveLocation === 'workspace'
    const archivedIds = isWorkspace ? workspaceArchiveMap : personalArchiveMap

    const activeAssignees = TaskService.filterByArchivedAssignee(task, archivedIds, isArchived)
    if (!activeAssignees) {
      return []
    }

    const isAssigned = task._count.assigneeStatuses > 0

    const fields = {
      ...taskFields,
      ...TaskService.formatUserViewedTask(task, user, isAssigned)
    }

    if (isWorkspace && assigneeStatuses.length === 0) {
      return [{
        ...fields,
        ...TaskService.formatAssigneeStatus(
          workspace,
          user,
          workspaceArchiveMap,
          personalArchiveMap,
          task.archivedAt,
          isAssigned,
          isWorkspace
        ),
        otherAssignees: [],
        rowKey: TaskService.formatTaskRowId(taskFields.id),
        status,
      }]
    }

    const formattedAssigneeStatuses = assigneeStatuses.map(
      assigneeStatus => TaskService.formatAssigneeStatus(
        workspace,
        user,
        workspaceArchiveMap,
        personalArchiveMap,
        task.archivedAt,
        isAssigned,
        isWorkspace,
        assigneeStatus
      )
    )

    const activeAssigneeIds = new Set(activeAssignees.map(({ assigneeId }) => assigneeId))

    const formattedActiveAssignees = formattedAssigneeStatuses.filter(
      ({ assigneeId }) => assigneeId && activeAssigneeIds.has(assigneeId)
    )

    const assigneeStatusesForRows = !isWorkspace
      ? formattedActiveAssignees.filter(({ assignee }) => assignee?.users.some(({ userId }) => userId === user.id))
      : formattedActiveAssignees

    return assigneeStatusesForRows
      .map(({ assigneeId, updatedAt, updatedBy, ...assigneeStatusFields }) => ({
        ...fields,
        ...omit(assigneeStatusFields, ['statusId', 'taskId', 'createdAt', 'createdBy', 'createdById']),
        // A row is one assignee's view of the task, so its last update is the status's, not the task's
        updatedAt,
        updatedBy,
        rowKey: TaskService.formatTaskRowId(taskFields.id, assigneeStatusFields?.assignee?.id),
        otherAssignees: formattedAssigneeStatuses.filter(current => current.assigneeId !== assigneeId)
      }))
  }

  async findRowsInWorkspace(
    workspace: WorkspaceWithPermissions,
    user: User,
    isArchived?: boolean,
    sourceId?: number
  ) {
    const tasks = await this.findInWorkspace(workspace, user, sourceId)

    return tasks.map(task =>
      TaskService.extractTaskToRows(
        task,
        workspace,
        user,
        'workspace',
        isArchived
      )
    ).flat()
  }

  async findBySource(sourceId: number, user: User, workspaceId?: number, isArchived?: boolean) {
    return await this.prisma.task.findMany({
      where: {
        sourceId,
        deletedAt: null
      },
      include: {
        ...TaskService.withArchivedInclude(user.id, SourceAttachmentService.accessibleWhere(user)),
        ...TaskService.withWorkspaceInclude(user.id, workspaceId, SourceAttachmentService.accessibleWhere(user))
      },
      orderBy: { id: 'asc' }
    })
  }

  async findFormattedBySource(sourceId: number, workspace: WorkspaceWithPermissions, user: User, isArchived?: boolean) {
    const tasks = await this.findBySource(sourceId, user, workspace.id, isArchived)

    return tasks.flatMap(task => TaskService.formatAdditionalTaskFields(
      task,
      workspace,
      user,
      'workspace',
      isArchived
    ))
  }

  async findPersonal(user: User) {
    return await this.prisma.task.findMany({
      where: {
        assigneeStatuses: {
          some: {
            assignee: {
              deletedAt: null,
              users: { some: { userId: user.id } }
            }
          }
        },
        ...TaskService.commonWhere
      },
      include: TaskService.withWorkspaceAndArchivedInclude(user.id, SourceAttachmentService.accessibleWhere(user)),
      orderBy: TaskService.orderBy
    })
  }

  async findPersonalFormatted(user: User, isArchived?: boolean) {
    const tasks = await this.findPersonal(user)

    return tasks.flatMap(task => TaskService.formatAdditionalTaskFields(
      task,
      task.workspace,
      user,
      'personal',
      isArchived
    ))
  }

  async findPersonalRows(user: User, isArchived?: boolean) {
    const tasks = await this.findPersonal(user)

    return tasks.flatMap(task =>
      TaskService.extractTaskToRows(
        task,
        task.workspace,
        user,
        'personal',
        isArchived
      ).map(row => ({
        ...row,
        workspace: TaskService.formatTaskWorkspace(task.workspace, user)
      }))
    )
  }

  async findOne(id: number, user: User, includeDeleted = false) {
    const task = await this.prisma.task.findUnique({
      where: { id, ...(!includeDeleted && { deletedAt: null }) },
      include: TaskService.withWorkspaceAndArchivedInclude(user.id, SourceAttachmentService.accessibleWhere(user))
    })

    if (!task) {
      return null
    }

    const [formatted] = TaskService.formatAdditionalTaskFields(
      task,
      task.workspace,
      user,
      'workspace'
    )

    return formatted ?? null
  }

  // A task is archived as a whole only while nobody is assigned to it
  static async clearWholeTaskArchiveTx(tx: Prisma.TransactionClient, taskId: number, updatedById: number) {
    await tx.task.updateMany({
      where: { id: taskId, archivedAt: { not: null } },
      data: { archivedAt: null, updatedById }
    })
  }

  static async detachAssigneesTx(tx: Prisma.TransactionClient, taskId: number, keptAssigneeIds: number[]) {
    // Counted on the assignees themselves, since the kept ones may not have a status row yet
    const keptAssignees = await tx.assignee.count({
      where: { id: { in: keptAssigneeIds }, deletedAt: null }
    })

    await ArchivedWorkspaceAssigneeService.detachArchivesTx(
      tx,
      { taskId, assigneeId: { notIn: keptAssigneeIds } },
      keptAssignees > 0
        ? undefined
        : {
          archivedAt: null,
          archivedWorkspaceAssigneeTask: { none: { assigneeId: { in: keptAssigneeIds } } }
        }
    )

    await tx.archivedUserAssigneeTask.deleteMany({
      where: { taskId, assigneeId: { notIn: keptAssigneeIds } }
    })
  }

  async update(
    { id, workspaceId, statusId: currentStatusId }: Task,
    { assignees, tags, context, sourceId, statusId, ...dto }: UpdateTaskDto,
    user: User
  ) {
    const updatedById = user.id
    const hasAssignees = assignees !== undefined && assignees.length > 0
    const assigneeIds = assignees?.map(({ id }) => id) ?? []

    const [notStartedStatus] = hasAssignees
      ? await this.findDefaultStatusInWorkspaces(workspaceId)
      : [null]

    await this.prisma.$transaction(async tx => {
      if (assignees !== undefined) {
        await TaskService.detachAssigneesTx(tx, id, assigneeIds)
      }

      const currentStatuses = hasAssignees
        ? await tx.assigneeTaskStatus.findMany({
          where: { taskId: id, assigneeId: { in: assigneeIds } },
          select: { assigneeId: true, statusId: true }
        })
        : []
      const currentStatusIds = new Map(currentStatuses.map(({ assigneeId, statusId }) => [assigneeId, statusId]))

      // Only the statuses of the assignees sent are touched, so the others keep their own updatedAt/By
      const assigneeStatuses = assignees && {
        deleteMany: !hasAssignees
          ? {}
          : {
            assigneeId: { notIn: assigneeIds }
          },
        ...(hasAssignees && {
          upsert: assignees.map(({
            id: assigneeId,
            description,
            statusId: assigneeStatusId
          }) => ({
            where: { taskId_assigneeId: { taskId: id, assigneeId } },
            create: {
              assigneeId,
              description,
              statusId: assigneeStatusId ?? notStartedStatus!.id,
              createdById: updatedById,
              updatedById
            },
            update: {
              assigneeId,
              description,
              statusId: assigneeStatusId,
              ...(assigneeStatusId !== undefined && assigneeStatusId !== currentStatusIds.get(assigneeId) && {
                statusUpdatedAt: new Date()
              }),
              updatedById
            }
          }))
        })
      } satisfies Prisma.AssigneeTaskStatusUncheckedUpdateManyWithoutTaskNestedInput | undefined

      await tx.task.update({
        where: { id },
        data: {
          ...dto,
          sourceId,
          statusId,
          ...(statusId !== undefined && statusId !== currentStatusId && {
            statusUpdatedAt: new Date()
          }),
          assigneeStatuses,
          ...(hasAssignees && { archivedAt: null }),
          ...(tags !== undefined && {
            tags: tagsSetOrCreateArgs(tags, workspaceId, updatedById)
          }),
          updatedById
        },
      })
    })

    return await this.findOne(id, user)
  }

  async remove(id: number, user: User) {
    await this.prisma.task.update({
      where: { id },
      data: { deletedAt: new Date(), deletedById: user.id, updatedById: user.id }
    })

    return await this.findOne(id, user, true)
  }
}
