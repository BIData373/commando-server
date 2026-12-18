import { Exclude } from 'class-transformer';
import { ExposeProperty } from '../../../../common/decorators/expose-property.decorator';

@Exclude()
export class SsoParamsDto {
  @ExposeProperty()
  site: string;

  @ExposeProperty()
  client_id: string;

  @ExposeProperty()
  redirect_uri: string;

  @ExposeProperty({ enum: ['code'] })
  response_type: 'code';
}
