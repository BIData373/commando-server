import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import { TransformToBoolean } from '../../../../common/decorators/transform-to-boolean.decorator';

export class GetIncludeDraftsDto {
  @ApiProperty({ type: Boolean, required: false, description: 'Managers only: also return the draft tasks an extraction left in the source' })
  @IsOptional()
  @IsBoolean()
  @TransformToBoolean()
  includeDrafts?: boolean;
}
