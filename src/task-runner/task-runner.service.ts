import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Injectable, Optional } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { includes, map, random, sample, sampleSize, times } from 'lodash';
import { randomUUID } from 'node:crypto';
import { InjectPinoLogger, PinoLogger } from 'pino-nestjs';
import { aiExtractionMock, rabbitmqQueue, taskRunnerEnabled } from '../common/consts/env';
import { PrismaService } from '../common/prisma.service';
import { GetAIExtractionCallbackDto } from '../entities/source/dto/request/get-ai-extraction-callback.dto';
import { SourceService } from '../entities/source/source.service';
import { DeadlineType, ExtractionStatus } from '../types/prisma';
import { TaskRegistry } from './interfaces/task-registry.interface';

@Injectable()
export class TaskRunnerService {
  constructor(
    @Optional() private readonly amqp: AmqpConnection,
    @InjectPinoLogger(TaskRunnerService.name) private readonly logger: PinoLogger,
    private readonly prisma: PrismaService,
    // Looked up when the mock answers: the source service itself sends tasks through this one
    private readonly moduleRef: ModuleRef,
  ) { }

  sendTask<
    TTaskName extends keyof TaskRegistry,
    TTaskArgs extends TaskRegistry[TTaskName]['args'],
    TTaskKwargs extends TaskRegistry[TTaskName]['kwargs']
  >(name: TTaskName, args?: TTaskArgs, kwargs?: TTaskKwargs): void {
    if (!taskRunnerEnabled) {
      if (aiExtractionMock && name === 'vector.process_document') {
        this.mockProcessDocument(args as TaskRegistry['vector.process_document']['args'], aiExtractionMock);
        return;
      }

      this.logger.info(`Task runner disabled — ignoring task "${name}"`);
      return;
    }

    const id = randomUUID();

    const body = Buffer.from(
      JSON.stringify([
        args ?? [],
        kwargs ?? {},
        {
          callbacks: null,
          errbacks: null,
          chain: null,
          chord: null,
        },
      ]),
      "utf8",
    );

    this.amqp.channel.sendToQueue(
      rabbitmqQueue!,
      body,
      {
        contentType: "application/json",
        contentEncoding: "utf-8",
        deliveryMode: 2,
        correlationId: id,
        headers: {
          lang: "py",
          task: name,
          id,
          root_id: id,
          parent_id: null,
          group: null,
        },
      },
    );
  }

  // Dev stand-in for the AI runner, for when it is off: answers through the same path as the real callback.
  // 'tasks', 'empty' and 'error' force one outcome; anything else (such as 'random') picks one at random, errors included.
  private mockProcessDocument([sourceId, attachmentId]: TaskRegistry['vector.process_document']['args'], mode: string) {
    // Long enough for a client to show its loading state
    setTimeout(async () => {
      try {
        const source = await this.prisma.source.findUniqueOrThrow({ where: { id: sourceId } });
        const assignees = await this.prisma.assignee.findMany({
          where: { workspaceId: source.workspaceId, deletedAt: null },
          select: { id: true }
        });

        await this.moduleRef.get(SourceService, { strict: false }).processAiResult(source, {
          attachmentId,
          ...TaskRunnerService.mockResult(mode, map(assignees, 'id'))
        });
      } catch (e) {
        this.logger.error(e, 'Mock AI extraction failed');
      }
    }, random(4000, 8000));
  }

  private static mockResult(mode: string, assigneeIds: number[]): Pick<GetAIExtractionCallbackDto, 'error' | 'tasks'> {
    const outcome = includes(['tasks', 'empty', 'error'], mode)
      ? mode
      : sample(['tasks', 'tasks', 'tasks', 'tasks', 'tasks', 'tasks', 'empty', 'error', 'error']);

    if (outcome === 'error') {
      return { error: sample([ExtractionStatus.AI_SERVICE_ERROR, ExtractionStatus.BACKEND_ERROR] as const) };
    }

    if (outcome === 'empty') {
      return { tasks: [] };
    }

    return {
      tasks: times(random(3, 6), index => ({
        title: `Mock task ${index + 1}: ${sample(['follow up on the decisions', 'send the summary', 'schedule the next meeting', 'review the budget'])}`,
        deadlineType: sample(Object.values(DeadlineType)),
        deadlineDate: new Date(Date.now() + random(1, 30) * 24 * 60 * 60 * 1000).toISOString(),
        assigneeIds: sampleSize(assigneeIds, random(0, 2))
      }))
    };
  }
}
