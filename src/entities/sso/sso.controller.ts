import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { TransformPlainToInstance } from 'class-transformer';
import { ssoClientId, ssoRedirectUri, ssoSite } from '../../common/consts/env';
import { SsoParamsDto } from './dto/response/sso-params.dto';

export const ssoParamsRoute = 'sso/params'

@Controller()
export class SsoController {
  @ApiOperation({ operationId: 'getSsoParams' })
  @Get(ssoParamsRoute)
  @ApiOkResponse({ type: SsoParamsDto })
  @TransformPlainToInstance(SsoParamsDto)
  async getParams() {
    return {
      site: ssoSite,
      client_id: ssoClientId,
      redirect_uri: ssoRedirectUri,
      response_type: 'code',
    };
  }
}
