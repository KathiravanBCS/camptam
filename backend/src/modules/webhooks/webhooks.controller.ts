import { Body, Controller, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { FastifyRequest } from 'fastify';
import { ApiErrorResponse } from '../../common/decorators/api-error-response.decorator';
import { WebhooksService } from './webhooks.service';

@ApiTags('Webhooks')
@Controller('webhooks/email')
export class WebhooksController {
  constructor(private readonly webhooks: WebhooksService) {}

  @Post(':connectionCode')
  // A provider can send bursts for a big campaign; the secret header is the protection here.
  @SkipThrottle()
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Delivery events from the email provider. Needs the connection’s secret in the x-camptam-webhook-secret header (or as a Bearer token).',
  })
  @ApiOkResponse({
    description: 'Events stored; repeated events are counted as duplicates.',
  })
  @ApiErrorResponse(401, 'Unknown connection or wrong secret')
  receive(
    @Param('connectionCode') connectionCode: string,
    @Req() request: FastifyRequest,
    @Body() body: unknown,
  ) {
    return this.webhooks.receive(connectionCode, request.headers, body);
  }
}
