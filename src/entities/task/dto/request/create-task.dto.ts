import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsDefined, IsNumber, IsOptional, IsPositive, ValidateIf, ValidateNested } from 'class-validator';
import { EntityExists } from '../../../../common/decorators/entity-exists.decorator';
import { IdExists } from '../../../../common/decorators/id-exists.decorator';
import { IsIdPermitted } from '../../../../common/decorators/is-permitted-id.decorator';
import { TransformToBoolean } from '../../../../common/decorators/transform-to-boolean.decorator';
import { PermissionType } from '../../../../types/prisma';
import { GetTaskAssigneeDto } from './get-task-assignee.dto';
import { GetTaskFieldsDto } from './get-task-fields.dto';

export class CreateTaskDto extends GetTaskFieldsDto {
  @ApiProperty()
  @IsIdPermitted('workspace', PermissionType.MANAGER, { filterDeletedAt: true })
  workspaceId: number

  @ApiProperty({ type: Number, required: false, nullable: true })
  // A draft is a task of an extraction review, so it needs its source and document
  @ValidateIf(({ draft, sourceId, sourceAttachmentId }) => draft === true || sourceId != null || sourceAttachmentId != null)
  @IsDefined()
  @IdExists('source', {
    findArgs: ({ value, obj }) => ({
      where: {
        id: value,
        deletedAt: null,
        workspace: { id: obj.workspaceId }
      },
    })
  })
  sourceId?: number;

  @ApiProperty({ type: Number, required: false, nullable: true })
  @ValidateIf(({ draft, sourceAttachmentId }) => draft === true || sourceAttachmentId != null)
  @IsDefined()
  @IdExists('sourceAttachment', {
    findArgs: ({ value, obj }) => ({
      where: { id: value, sourceId: obj.sourceId }
    })
  })
  sourceAttachmentId?: number;

  @ApiProperty({ type: Boolean, required: false })
  @IsOptional()
  @IsBoolean()
  @TransformToBoolean()
  draft?: boolean;

  @ApiProperty({ type: [GetTaskAssigneeDto], required: false })
  @IsOptional()
  @IsArray()
  @EntityExists('assignee', {
    each: true,
    validateIf: ({ value, obj }) => !!value && !!obj.workspaceId,
    findArgs: ({ value, obj }) => ({
      where: { id: value!.id, workspaceId: obj.workspaceId! }
    })
  })
  @ValidateNested({ each: true })
  @Type(() => GetTaskAssigneeDto)
  assignees?: GetTaskAssigneeDto[]
}
