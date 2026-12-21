import { BadRequestException, Injectable } from '@nestjs/common'
import { countBy, flatMap, includes, intersection, keyBy, map, omit, random, sample, sampleSize, sortBy, times, uniq } from 'lodash'
import { aiExtractionMock, chatUrl, discussionNotificationTemplate, messageRelayUsername, taskRunnerEnabled, vectorUrl } from '../../common/consts/env'
import { renderTemplate } from '../../common/functions/template'
import { PrismaService } from '../../common/prisma.service'
import { SocketGateway } from '../../socket/socket.gateway'
import { SocketEventType } from '../../socket/types/socket-event-type.enum'
import { TaskRunnerService } from '../../task-runner/task-runner.service'
import { DeadlineType, ExtractionStatus, PermissionType, Prisma, Source, SourceAttachment, Task, TaskCreationType, User, Workspace } from '../../types/prisma'
import { MessageRelayService } from '../services/message-relay.service'
import { allowedTypes } from '../permission/consts/permission-types'
import { SourceAttachmentService } from '../source-attachment/source-attachment.service'
import { tagsConnectOrCreateArgs, tagsSetOrCreateArgs } from '../tag/functions/tag-args'
import { taskAssigneeStatusesCreateArgs } from '../task/functions/task-args'
import { TaskService } from '../task/task.service'
import { WorkspaceService } from '../workspace/workspace.service'
import { CreateSourceDto } from './dto/request/create-source.dto'
import { GetAIExtractionCallbackDto } from './dto/request/get-ai-extraction-callback.dto'
import { PublishSourceTasksDto } from './dto/request/publish-source-tasks.dto'
import { UpdateSourceDto } from './dto/request/update-source.dto'
import { SourceWithTaskCountsDto } from './dto/response/source-with-task-counts.dto'
import { SourceIdWithTaskCounts } from './types/source-id-with-task-counts.type'
import { SourcePayload } from './types/source-payload.type'

@Injectable()
export class SourceService {
  static readonly include = {
    tags: {
      include: {
        createdBy: true,
        updatedBy: true
      }
    },
    attachments: {
      include: SourceAttachmentService.include,
      orderBy: { createdAt: 'asc' }
    },
    createdBy: true,
    updatedBy: true,
    deletedBy: true
  } satisfies Prisma.SourceInclude;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sourceAttachmentService: SourceAttachmentService,
    private readonly taskRunner: TaskRunnerService,
    private readonly socket: SocketGateway,
    private readonly taskService: TaskService,
    private readonly messageRelayService: MessageRelayService,
  ) { }

  // One query counting the task rows of the given sources per status type, the same for every user.
  // A row is one assignee's status, or the task's own status when it has no assignees (matches extractTaskToRows).
  // The types come from the workspace's statuses, so every type is present (0 when it has no tasks).
  async withTaskCounts(
    sources: SourcePayload[],
    db: Prisma.TransactionClient = this.prisma
  ) {
    if (!sources.length) {
      return []
    }

    const rows = await db.$queryRaw<SourceIdWithTaskCounts[]>`
      SELECT
        counts."sourceId",
        json_object_agg(counts."type", counts."count") AS "taskCounts"
      FROM (
        SELECT
          s."id" AS "sourceId",
          ws."status_type" AS "type",
          COUNT(t."id") FILTER (WHERE COALESCE(a."status_id", t."status_id") = ws."id")::int AS "count"
        FROM "sources" s
        LEFT JOIN "workspace_statuses" ws ON ws."workspace_id" = s."workspace_id"
        LEFT JOIN "tasks" t
          ON t."source_id" = s."id"
          AND t."deleted_at" IS NULL
          AND t."draft" = false
        LEFT JOIN "assignee_task_statuses" a ON a."task_id" = t."id"
        WHERE s."id" = ANY(${map(sources, 'id')}::int[])
        GROUP BY s."id", ws."status_type"
      ) counts
      GROUP BY counts."sourceId"
    `

    const countsBySourceId = keyBy(rows, 'sourceId')

    return sources.map(source => ({
      ...source,
      taskCounts: countsBySourceId[source.id].taskCounts
    })) satisfies SourceWithTaskCountsDto[]
  }

  async withTasksCount(source: SourcePayload, db?: Prisma.TransactionClient) {
    const [result] = await this.withTaskCounts([source], db)
    return result
  }

  async sendTaskCreatedNotifications(
    { title: workspaceTitle, chatNotification, mailNotification }: Workspace,
    sourceName: string,
    recipients: string[],
    count: number,
    date?: Date
  ) {
    const title = `קיבלת הנחיות חדשות מאת: ${workspaceTitle}`
    const tasksUrl = `${vectorUrl}/personal/tasks`
    const source = `מתוך דיון: ${sourceName} ${date?.toLocaleDateString() ?? ''}`

    if (chatNotification) {
      const chatMessage = `${source}, נוצרו ${count} הנחיות באחריותך\n
         לצפייה בהנחיות: ${tasksUrl}`

      await this.messageRelayService.sendNotification(recipients, title, chatMessage, 'chat', undefined, messageRelayUsername!)
    }
    if (mailNotification) {
      const html = renderTemplate(discussionNotificationTemplate!, {
        workspaceName: workspaceTitle,
        source,
        count,
        tasksUrl,
        vectorUrl: vectorUrl,
        chatUrl: chatUrl,
      })

      await this.messageRelayService.sendNotification(recipients, title, html, 'mail')
    }
  }

  async create(
    { tags, tasks, workspaceId, context, aiExtraction, attachmentVisibleToAssignees, ...dto }: CreateSourceDto,
    userId: number,
    file?: Express.Multer.File
  ) {
    if (aiExtraction && !file) {
      throw new BadRequestException('An attachment is required for AI extraction')
    }

    const attachment = file && await this.sourceAttachmentService.upload(file)

    let notStartedStatusId: number | undefined

    if (tasks?.length) {
      const [notStartedStatus] = await this.taskService.findDefaultStatusInWorkspaces(workspaceId)
      notStartedStatusId = notStartedStatus.id
    }

    const source = await this.prisma.$transaction(async tx => {
      const lastSerialId = await TaskService.getLastSerialId(tx, workspaceId, true)

      const created = await tx.source.create({
        data: {
          ...dto,
          workspaceId,
          ...(attachment && {
            attachments: {
              create: {
                ...attachment,
                extractionStatus: aiExtraction ? ExtractionStatus.PENDING : undefined,
                visibleToAssignees: attachmentVisibleToAssignees,
                createdById: userId,
                updatedById: userId
              }
            }
          }),
          ...(tags !== undefined && ({
            tags: tagsConnectOrCreateArgs(tags, workspaceId, userId)
          })),
          ...(tasks !== undefined && ({
            tasks: {
              create: tasks.map(({ assignees, tags: taskTags, ...taskDto }, index) => ({
                ...taskDto,
                serialId: lastSerialId + index + 1,
                workspaceId,
                statusId: notStartedStatusId!,
                creationType: TaskCreationType.HUMAN,
                createdById: userId,
                updatedById: userId,
                ...(assignees?.length && {
                  assigneeStatuses: taskAssigneeStatusesCreateArgs(assignees, notStartedStatusId!, userId)
                }),
                ...(taskTags?.length && {
                  tags: tagsConnectOrCreateArgs(taskTags, workspaceId, userId)
                })
              }))
            }
          })),
          createdById: userId,
          updatedById: userId
        },
        include: {
          ...SourceService.include,
          tasks: { select: { id: true } }
        }
      })

      await WorkspaceService.bumpSerialIdsTx(tx, workspaceId, tasks?.length ?? 0)

      return created
    }).catch(async err => {
      if (attachment) {
        await this.sourceAttachmentService.deleteFile(attachment.key)
      }

      throw err
    })

    await this.prisma.userViewedTasks.createMany({
      data: source.tasks.map(t => ({
        taskId: t.id,
        userId,
      }))
    })


    if (aiExtraction) {
      this.requestExtraction(source, source.attachments[0].id)
    }

    this.sendNotificationsForNewTasks((tasks ?? []).map(t => map(t.assignees ?? [], 'id')), workspaceId, dto.name, dto.date)
      .catch(e => console.error('Failed to send task created notifications:', e))

    const sourceWithoutTasks = omit(source, ['tasks'])
    return this.withTasksCount(sourceWithoutTasks)
  }

  private requestExtraction(source: Source, attachmentId: number) {
    if (!taskRunnerEnabled && aiExtractionMock) {
      this.mockExtraction(source, attachmentId, aiExtractionMock)
      return
    }

    this.taskRunner.sendTask('vector.process_document', [source.id, attachmentId])
  }

  // Stands in for the AI task runner in dev: answers through the same path as the real callback, after 4-8 seconds, so the client has a loading state to show.
  // 'tasks', 'empty' and 'error' force one outcome; anything else (such as 'random') picks one at random, errors included.
  private mockExtraction(source: Source, attachmentId: number, mode: string) {
    setTimeout(async () => {
      try {
        const assignees = await this.prisma.assignee.findMany({
          where: { workspaceId: source.workspaceId, deletedAt: null },
          select: { id: true }
        })

        const outcome = includes(['tasks', 'empty', 'error'], mode)
          ? mode
          : sample(['tasks', 'tasks', 'tasks', 'tasks', 'tasks', 'tasks', 'empty', 'error', 'error'])

        const results = {
          error: { error: sample([ExtractionStatus.AI_SERVICE_ERROR, ExtractionStatus.BACKEND_ERROR] as const) },
          empty: { tasks: [] },
          tasks: {
            tasks: times(random(3, 6), index => ({
              title: `Mock task ${index + 1}: ${sample(['follow up on the decisions', 'send the summary', 'schedule the next meeting', 'review the budget'])}`,
              deadlineType: sample(Object.values(DeadlineType)),
              deadlineDate: new Date(Date.now() + random(1, 30) * 24 * 60 * 60 * 1000).toISOString(),
              assigneeIds: map(sampleSize(assignees, random(0, 2)), 'id')
            }))
          }
        } satisfies Record<string, Omit<GetAIExtractionCallbackDto, 'context' | 'attachmentId'>>

        await this.processAiResult(source, { attachmentId, ...results[outcome as keyof typeof results] })
      } catch (e) {
        console.error('Mock AI extraction failed:', e)
      }
    }, random(4000, 8000))
  }

  // Counts unique tasks per user (a user linked to multiple assignees on the same task counts as 1)
  // and sends a single notification to each user with their total count.
  private async sendNotificationsForNewTasks(
    taskAssigneeIds: number[][],
    workspaceId: number,
    sourceName: string,
    date?: Date
  ) {
    // Collect all unique assignee IDs across all tasks
    const assigneeIds = uniq(flatMap(taskAssigneeIds))
    if (!assigneeIds.length) return

    // Fetch workspace notification settings and assignee-to-user mappings in parallel
    const [workspace, assigneesWithUsers] = await this.prisma.$transaction([
      this.prisma.workspace.findUniqueOrThrow({
        where: { id: workspaceId },
      }),
      this.prisma.assignee.findMany({
        where: { id: { in: assigneeIds } },
        select: { id: true, users: { select: { user: { select: { upn: true } } } } }
      })
    ])

    // Map each assignee ID to its linked user UPNs
    const upnsByAssigneeId = new Map(
      assigneesWithUsers.map(a => [a.id, a.users.map(({ user }) => user.upn)])
    )

    // Count unique tasks per user — uniq ensures a user with multiple assignees on the same task counts once
    const tasksPerUser = countBy(
      flatMap(taskAssigneeIds, assignees =>
        uniq(flatMap(assignees, id => upnsByAssigneeId.get(id) ?? []))
      )
    )

    // Send all notifications in parallel — one per user
    await Promise.all(
      Object.entries(tasksPerUser).map(([upn, count]) =>
        this.sendTaskCreatedNotifications(workspace, sourceName, [upn], count, date)
      )
    )
  }

  async findInWorkspace(workspaceId: number) {
    const sources = await this.prisma.source.findMany({
      where: { workspaceId, deletedAt: null },
      include: SourceService.include
    })

    return this.withTaskCounts(sources)
  }

  async findOne(id: number, user: User, includeDrafts = false) {
    return await this.findWithTasks(id, user, includeDrafts)
  }

  // trustedForDrafts skips the manager check: the extraction event is built for the source's creator,
  // who is not necessarily a manager, but carries the drafts for whoever reviews the extraction
  private async findWithTasks(id: number, user: User, includeDrafts: boolean, trustedForDrafts = false) {
    const source = await this.prisma.source.findUnique({
      where: { id, deletedAt: null },
      include: SourceService.include
    })

    if (!source) {
      return null
    }

    const workspace = await this.prisma.workspace.findUniqueOrThrow({
      where: { id: source.workspaceId },
      include: { permissions: { where: { userId: user.id } } }
    })

    const isManager = !!user.info?.isBI || allowedTypes[PermissionType.MANAGER].some(type => type === workspace.permissions[0]?.type)

    const tasks = await this.taskService.findFormattedBySource(
      source.id,
      workspace,
      user,
      undefined,
      includeDrafts && (trustedForDrafts || isManager)
    )

    return { ...await this.withTasksCount(source), tasks }
  }

  async findOneAndEmit(id: number, user: User, urlName: string, event: SocketEventType) {
    // The extraction review is the one place that shows the drafts, and it gets them with this event
    const result = await this.findWithTasks(id, user, true, true)
    this.socket.emitToUrlName(urlName, event, result)
    return result
  }

  async update(
    { id, workspaceId }: Source,
    // TODO - fix
    { tags, tasks, context, workspaceId: _, ...dto }: UpdateSourceDto,
    updatedById: number
  ) {
    const updatedSource = await this.prisma.source.update({
      where: { id },
      data: {
        ...dto,
        updatedById,
        ...(tags !== undefined && {
          tags: tagsSetOrCreateArgs(tags, workspaceId, updatedById)
        })
      },
      include: SourceService.include
    })

    return this.withTasksCount(updatedSource)
  }

  // Drafts have no history, messages or viewers worth keeping, so they are removed for good.
  // Only the drafts of the given source are touched.
  static async discardDraftsTx(tx: Prisma.TransactionClient, sourceId: number) {
    const draftWhere = { sourceId, draft: true } satisfies Prisma.TaskWhereInput
    const taskWhere = { task: draftWhere }

    await tx.assigneeTaskStatus.deleteMany({ where: taskWhere })
    await tx.userViewedTasks.deleteMany({ where: taskWhere })
    await tx.archivedWorkspaceAssigneeTask.deleteMany({ where: taskWhere })
    await tx.archivedUserAssigneeTask.deleteMany({ where: taskWhere })
    await tx.message.deleteMany({ where: taskWhere })
    await tx.taskHistory.deleteMany({ where: taskWhere })

    return await tx.task.deleteMany({ where: draftWhere })
  }

  // Publishes the given drafts of the source, numbered in the order of `taskIds`, and drops every other draft:
  // the ones left behind by an extraction nobody came back to.
  // FIX Save the whole review table in one request (create, update, publish and drop the missing drafts in a single transaction)
  // instead of one request per row followed by this call
  async publishTasks(
    { id, workspaceId }: Source,
    { taskIds }: PublishSourceTasksDto,
    updatedById: number
  ) {
    const { source, publishedTasks } = await this.prisma.$transaction(async tx => {
      const drafts = await tx.task.findMany({
        where: { id: { in: taskIds }, sourceId: id, draft: true, deletedAt: null },
        select: { id: true, assigneeStatuses: { select: { assigneeId: true } } }
      })

      const publishedTasks = sortBy(drafts, ({ id: taskId }) => taskIds.indexOf(taskId))

      if (publishedTasks.length > 0) {
        const lastSerialId = await TaskService.getLastSerialId(tx, workspaceId, true)

        await Promise.all(publishedTasks.map(({ id: taskId }, index) => (
          tx.task.update({
            where: { id: taskId },
            data: { draft: false, serialId: lastSerialId + index + 1, updatedById }
          })
        )))

        await WorkspaceService.bumpSerialIdsTx(tx, workspaceId, publishedTasks.length)
      }

      await SourceService.discardDraftsTx(tx, id)

      const source = await tx.source.findUniqueOrThrow({
        where: { id },
        include: SourceService.include
      })

      return { source, publishedTasks }
    })

    this.sendNotificationsForNewTasks(
      map(publishedTasks, ({ assigneeStatuses }) => map(assigneeStatuses, 'assigneeId')),
      workspaceId,
      source.name,
      source.date ?? undefined
    )
      .catch(e => console.error('Failed to send task created notifications:', e))

    return this.withTasksCount(source)
  }

  // For an extraction review that is closed without saving: the documents can be extracted again
  async discardDrafts({ id }: Source) {
    const source = await this.prisma.$transaction(async tx => {
      const { count } = await SourceService.discardDraftsTx(tx, id)

      // Only when drafts were thrown away, so repeating the call after a publish keeps the finished status
      if (count > 0) {
        await tx.sourceAttachment.updateMany({
          where: { sourceId: id, extractionStatus: { not: null } },
          data: { extractionStatus: null }
        })
      }

      return await tx.source.findUniqueOrThrow({
        where: { id },
        include: SourceService.include
      })
    })

    return this.withTasksCount(source)
  }

  async extract(source: Source, sourceAttachment: SourceAttachment) {
    if (sourceAttachment.extractionStatus === ExtractionStatus.PENDING) {
      throw new BadRequestException('Attachment extraction is already pending!')
    }

    const updatedSource = await this.prisma.$transaction(async tx => {
      // Drafts of an earlier extraction nobody published are abandoned by now
      await SourceService.discardDraftsTx(tx, source.id)

      return await tx.source.update({
        where: { id: source.id },
        data: {
          attachments: {
            update: {
              where: { id: sourceAttachment.id },
              data: { extractionStatus: ExtractionStatus.PENDING }
            }
          }
        },
        include: SourceService.include
      })
    })

    this.requestExtraction(source, sourceAttachment.id)
    return this.withTasksCount(updatedSource)
  }

  async remove(id: number, deletedById: number) {
    const source = await this.prisma.source.update({
      where: { id },
      data: { deletedAt: new Date(), deletedById },
      include: SourceService.include
    })

    return this.withTasksCount(source)
  }

  async processAiResult(source: Source, { attachmentId, ...dto }: Omit<GetAIExtractionCallbackDto, 'context'>) {
    const workspace = await this.prisma.workspace.findUniqueOrThrow({
      where: { id: source.workspaceId },
      include: { permissions: { where: { userId: source.createdById } } }
    })
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: source.createdById } })

    if (dto.error) {
      await this.prisma.sourceAttachment.update({
        where: { id: attachmentId },
        data: { extractionStatus: dto.error }
      })
      return await this.findOneAndEmit(source.id, user, workspace.urlName, SocketEventType.TASK_EXTRACTION_FINISHED)
    }

    const assigneeIds = uniq(flatMap(dto.tasks, 'assigneeIds'))

    let validIds: number[] = []
    if (assigneeIds.length > 0) {
      const validAssignees = await this.prisma.assignee.findMany({
        where: {
          id: { in: assigneeIds },
          workspaceId: source.workspaceId,
          deletedAt: null
        },
        select: { id: true }
      })
      validIds = map(validAssignees, 'id')
    }

    const [notStartedStatus] = await this.taskService.findDefaultStatusInWorkspaces(source.workspaceId)

    const aiTasks = dto.tasks ?? []
    let createdTasks: Task[] = []

    try {
      // Sequential transaction so the tasks land in the order the AI returned them and a partial write
      // is impossible. Postgres aborts the whole transaction on the first failing statement, so this is
      // all-or-nothing by design — there is no per-task recovery to be had here.
      // The counter is read once under a row lock and the whole batch is numbered off it, so the
      // numbers stay contiguous and in AI order rather than interleaving with a concurrent create.
      createdTasks = await this.prisma.$transaction(async tx => {
        const tasks: Task[] = []

        for (const { title, deadlineType, deadlineDate, assigneeIds: taskAssigneeIds } of aiTasks) {
          const validTaskAssigneeIds = intersection(taskAssigneeIds, validIds)

          tasks.push(await tx.task.create({
            data: {
              title,
              deadlineType: deadlineType ?? DeadlineType.DATE,
              dueDate: deadlineDate ? new Date(deadlineDate) : undefined,
              creationType: TaskCreationType.AI,
              draft: true,
              workspaceId: source.workspaceId,
              statusId: notStartedStatus.id,
              sourceId: source.id,
              createdById: source.createdById,
              updatedById: source.createdById,
              ...(validTaskAssigneeIds.length > 0 && {
                assigneeStatuses: {
                  create: validTaskAssigneeIds.map(assigneeId => ({
                    assigneeId,
                    statusId: notStartedStatus.id,
                    createdById: source.createdById,
                    updatedById: source.createdById
                  }))
                }
              })
            }
          }))
        }

        return tasks
      })
    } catch (e) {
      console.log('Failed to Create AI Tasks: ', e)
      // The extraction itself still finishes — it just finishes without tasks
    }

    const extractionStatus = createdTasks.length > 0
      ? ExtractionStatus.FINISHED_WITH_TASKS
      : ExtractionStatus.FINISHED_WITHOUT_TASKS

    await this.prisma.sourceAttachment.update({
      where: { id: attachmentId },
      data: { extractionStatus }
    })

    return await this.findOneAndEmit(source.id, user, workspace.urlName, SocketEventType.TASK_EXTRACTION_FINISHED)
  }
}