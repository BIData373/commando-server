import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, ArrayUnique, IsArray } from 'class-validator';
import { IsPositiveInt } from '../../../../common/decorators/is-positive-int.decorator';

export class PublishSourceDto {
  @ApiProperty({ type: [Number], description: 'The draft tasks of the source to publish; any other draft left in the source is discarded' })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsPositiveInt({ each: true })
  taskIds: number[];
}
