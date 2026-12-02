import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ValidateNested } from 'class-validator';
import { GetUserViewDto } from './get-user-view.dto';
import { UserViewDto } from './user-view.dto';

export class UpsertUserViewDto extends GetUserViewDto {
  @ApiProperty({ type: UserViewDto })
  @ValidateNested()
  @Type(() => UserViewDto)
  view: UserViewDto;
}
