import { Exclude, Transform, Type } from 'class-transformer';
import { ExposeProperty } from '../../../../common/decorators/expose-property.decorator';
import { IdMetaFieldsDto } from '../../../../common/dto/response/id-meta-fields.dto';
import { DeadlineType, TaskCreationType } from '../../../../types/prisma';
import { MessageDto } from '../../../message/dto/response/message.dto';
import { SourceDto } from '../../../source/dto/response/source.dto';
import { TagDto } from '../../../tag/dto/response/tag.dto';
import { WorkspaceStatusDto } from '../../../workspace-status/dto/response/workspace-status.dto';
import { TaskIncludePayload } from '../../task.service';

@Exclude()
export class TaskFieldsDto extends IdMetaFieldsDto {
  @ExposeProperty()
  serialId: number;

  @ExposeProperty()
  title: string;

  @ExposeProperty({ type: String, nullable: true })
  description: string | null;

  @ExposeProperty()
  flagged: boolean;

  @ExposeProperty()
  draft: boolean;

  @ExposeProperty({ type: Number, nullable: true })
  sourceAttachmentId: number | null;

  @ExposeProperty({ enumName: 'DeadlineType', enum: DeadlineType })
  deadlineType: DeadlineType;

  @ExposeProperty({ enumName: 'TaskCreationType', enum: TaskCreationType })
  creationType: TaskCreationType;

  @ExposeProperty({ type: Date, nullable: true })
  dueDate: Date | null;

  @ExposeProperty({ type: String, nullable: true })
  notes: string | null;

  @ExposeProperty({ type: Date, nullable: true })
  workspaceArchivedAt: Date | null;

  @ExposeProperty()
  workspaceId: number;

  @ExposeProperty({ type: WorkspaceStatusDto })
  @Type(() => WorkspaceStatusDto)
  status: WorkspaceStatusDto;

  @ExposeProperty({ type: Date })
  @Type(() => Date)
  statusUpdatedAt: Date;

  @ExposeProperty({ type: SourceDto, nullable: true })
  @Type(() => SourceDto)
  source: SourceDto | null;

  @ExposeProperty({ type: [TagDto] })
  @Type(() => TagDto)
  tags: TagDto[];

  @ExposeProperty({ type: MessageDto })
  @Type(() => MessageDto)
  lastMessage: MessageDto;

  @ExposeProperty()
  @Transform(({ obj }: { obj: TaskIncludePayload }) => obj?._count?.messages)
  messageCount: number

  @ExposeProperty()
  editable: boolean;

  @ExposeProperty()
  viewedInTable: boolean;

  @ExposeProperty()
  viewedMessages: boolean;
}