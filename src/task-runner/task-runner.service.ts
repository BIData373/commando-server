import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Injectable, Optional } from '@nestjs/common';
import { includes, random, sample, sampleSize, times } from 'lodash';
import { randomUUID } from 'node:crypto';
import { InjectPinoLogger, PinoLogger } from 'pino-nestjs';
import { rabbitmqQueue, taskRunnerEnabled } from '../common/consts/env';
import { GetAIExtractionCallbackDto } from '../entities/source/dto/request/get-ai-extraction-callback.dto';
import { DeadlineType, ExtractionStatus } from '../types/prisma';
import { TaskRegistry } from './interfaces/task-registry.interface';

@Injectable()
export class TaskRunnerService {
  // Dev stand-in for the AI runner's answer, for when the runner is off.
  // 'tasks', 'empty' and 'error' force one outcome; anything else (such as 'random') picks one at random, errors included.
  static mockExtractionResult(mode: string, assigneeIds: number[]): Pick<GetAIExtractionCallbackDto, 'error' | 'tasks'> {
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

  // Long enough for a client to show its loading state
  static mockExtractionDelay() {
    return random(4000, 8000);
  }

  constructor(
    @Optional() private readonly amqp: AmqpConnection,
    @InjectPinoLogger(TaskRunnerService.name) private readonly logger: PinoLogger,
  ) { }

  sendTask<
    TTaskName extends keyof TaskRegistry,
    TTaskArgs extends TaskRegistry[TTaskName]['args'],
    TTaskKwargs extends TaskRegistry[TTaskName]['kwargs']
  >(name: TTaskName, args?: TTaskArgs, kwargs?: TTaskKwargs): void {
    if (!taskRunnerEnabled) {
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
}
