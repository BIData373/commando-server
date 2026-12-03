import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import { IsNotEmptyString } from '../../../../common/decorators/is-not-empty-string.decorator';
import { TransformToBoolean } from '../../../../common/decorators/transform-to-boolean.decorator';

export class GetSignedUrlDto {
  @ApiProperty({ required: true })
  @IsNotEmptyString()
  key: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNotEmptyString()
  filename?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  @TransformToBoolean()
  inline?: boolean;
}
