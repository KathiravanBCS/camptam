import { Controller, Get, Header, HttpCode, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { UnsubscribeService } from './unsubscribe.service';

/** Public: the link in every email. The signed token is the only credential. */
@ApiTags('Unsubscribe')
@Controller('unsubscribe')
export class UnsubscribeController {
  constructor(private readonly unsubscribe: UnsubscribeService) {}

  @Get(':token')
  @Header('content-type', 'text/html; charset=utf-8')
  @Header('cache-control', 'no-store')
  @ApiOperation({
    summary:
      'The page a recipient sees after opening the link (changes nothing)',
  })
  page(@Param('token') token: string) {
    return this.unsubscribe.confirmationPage(token);
  }

  @Post(':token')
  @HttpCode(200)
  @Header('content-type', 'text/html; charset=utf-8')
  @Header('cache-control', 'no-store')
  @ApiOperation({
    summary:
      'Unsubscribes the contact (also the target of the one-click List-Unsubscribe-Post header)',
  })
  confirm(@Param('token') token: string) {
    return this.unsubscribe.unsubscribe(token);
  }
}
