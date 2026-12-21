import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsArray, IsDate, IsOptional, ValidateNested } from 'class-validator';
import { IsNotEmptyString } from '../../../../common/decorators/is-not-empty-string.decorator';
import { GetManagerWorkspaceIdFieldDto } from '../../../workspace/dto/request/get-workspace-id-field.dto';
import { CreateSourceTaskDto } from './create-source-task.dto';

export class GetSourceFieldsDto extends GetManagerWorkspaceIdFieldDto {
  @ApiProperty()
  @IsNotEmptyString()
  name: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsDate()
  @Type(() => Date)
  date?: Date;

  @ApiProperty({ type: [String], required: false })
  @IsOptional()
  @IsArray()
  @IsNotEmptyString({ each: true })
  @Transform(({ value }) => (
    !!value
      ? (
        Array.isArray(value)
          ? value
          : [value]
      )
      : []
  ))
  tags?: string[];

  @ApiPropertyOptional({ type: [CreateSourceTaskDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateSourceTaskDto)
  tasks?: CreateSourceTaskDto[];
}
