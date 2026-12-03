import { Exclude, Type } from 'class-transformer';
import { ValidateNested } from 'class-validator';
import { ExposeProperty } from '../../../../common/decorators/expose-property.decorator';
import { TaskDto } from '../../../task/dto/response/task.dto';
import { SourceWithTaskCountsDto } from './source-with-task-counts.dto';

@Exclude()
export class SourceWithTasksDto extends SourceWithTaskCountsDto {
  @ExposeProperty({ type: [TaskDto] })
  @Type(() => TaskDto)
  @ValidateNested({ each: true })
  tasks: TaskDto[];
}
