import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import {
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
import {
  ListMessagesQueryDto,
  MessageDetailDto,
  MessagePageDto,
  MessageSummaryDto,
} from './dto/message-dtos';
import { MailMessagesService } from './mail-messages.service';

@ApiTags('Mailbox messages')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiErrorResponse(401, 'Not signed in')
@ApiErrorResponse(404, 'Mailbox or message not found (or not yours)')
@ApiErrorResponse(
  409,
  'The mailbox must be reconnected (code mailbox_reauth_required)',
)
@Throttle({ default: { limit: 120, ttl: 60_000 } })
@Controller('mailboxes/:id')
export class MailMessagesController {
  constructor(private readonly messages: MailMessagesService) {}

  @Get('messages')
  @ApiOperation({
    summary:
      'Messages of your mailbox (inbox, sent items or drafts), live from Microsoft',
  })
  @ApiOkResponse({ type: MessagePageDto })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
    @Query() query: ListMessagesQueryDto,
  ) {
    return this.messages.list(user, id, query);
  }

  @Get('messages/:messageId')
  @ApiOperation({
    summary: 'One message with a sanitized body and attachment details',
  })
  @ApiOkResponse({ type: MessageDetailDto })
  get(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
    @Param('messageId') messageId: string,
  ) {
    return this.messages.get(user, id, messageId);
  }

  @Get('conversations/:conversationId')
  @ApiOperation({ summary: 'All messages of one conversation, oldest first' })
  @ApiOkResponse({ type: [MessageSummaryDto] })
  thread(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
    @Param('conversationId') conversationId: string,
  ) {
    return this.messages.thread(user, id, conversationId);
  }
}
