import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsOptional } from 'class-validator';
import { IsPositiveInt } from '../../../../common/decorators/is-positive-int.decorator';

export class GetFilterSourceIdDto {
  @ApiProperty({ type: Number, required: false })
  @IsOptional()
  @Type(() => Number)
  @IsPositiveInt()
  sourceId?: number;
}
