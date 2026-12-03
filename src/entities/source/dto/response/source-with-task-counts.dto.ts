import { Exclude, Type } from 'class-transformer';
import { ExposeProperty } from '../../../../common/decorators/expose-property.decorator';
import { SourceDto } from './source.dto';
import { TaskCountsDto } from './task-counts.dto';

@Exclude()
export class SourceWithTaskCountsDto extends SourceDto {
  @ExposeProperty({ type: TaskCountsDto })
  @Type(() => TaskCountsDto)
  taskCounts: TaskCountsDto;
}
