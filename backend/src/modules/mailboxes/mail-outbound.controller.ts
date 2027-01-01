import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiErrorResponse } from '../../common/decorators/api-error-response.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { EntityIdParam } from '../../common/decorators/entity-id-param.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request';
import { OutboundMessageDto, SendMailDto } from './dto/outbound-dtos';
import { MailOutboundService } from './mail-outbound.service';

@ApiTags('Mailbox sending')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiErrorResponse(401, 'Not signed in')
@ApiErrorResponse(404, 'Mailbox not found (or not yours)')
@Throttle({ default: { limit: 30, ttl: 60_000 } })
@Controller('mailboxes/:id/outbound')
export class MailOutboundController {
  constructor(private readonly outbound: MailOutboundService) {}

  @Post()
  @HttpCode(202)
  @ApiOperation({
    summary:
      'Send a message from your mailbox (or schedule it). It is saved first and sent in the background.',
  })
  @ApiAcceptedResponse({ type: OutboundMessageDto })
  @ApiErrorResponse(429, 'The mailbox’s daily sending limit is used up')
  send(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
    @Body() dto: SendMailDto,
  ) {
    return this.outbound.queueForUser(user, id, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'Recent messages sent from this mailbox through CampTam',
  })
  @ApiOkResponse({ type: [OutboundMessageDto] })
  list(@CurrentUser() user: AuthenticatedUser, @EntityIdParam() id: number) {
    return this.outbound.listForUser(user, id);
  }

  @Post(':outboundId/cancel')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Cancel a scheduled message before it starts sending',
  })
  @ApiOkResponse({ type: OutboundMessageDto })
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
    @Param('outboundId', ParseIntPipe) outboundId: number,
  ) {
    return this.outbound.cancel(user, id, outboundId);
  }
}
