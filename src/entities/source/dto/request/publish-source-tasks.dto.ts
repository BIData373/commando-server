import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, ArrayUnique, IsArray } from 'class-validator';
import { EntityExists } from '../../../../common/decorators/entity-exists.decorator';
import { IsPositiveInt } from '../../../../common/decorators/is-positive-int.decorator';
import { GetContextDto } from '../../../../common/dto/request/get-context.dto';
import { ISourceContext } from '../../interfaces/source-context.interface';

export class PublishSourceTasksDto extends GetContextDto<ISourceContext> {
  @ApiProperty({ type: [Number] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsPositiveInt({ each: true })
  @EntityExists('task', {
    each: true,
    findArgs: ({ value, obj }) => ({
      where: { id: value, sourceId: obj.context.source.id, draft: true, deletedAt: null }
    })
  })
  taskIds: number[];
}
