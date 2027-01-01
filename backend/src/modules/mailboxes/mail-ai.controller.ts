import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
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
  AiConsentStatusDto,
  AnalysisDto,
  GrantAiConsentDto,
  ReplyDraftDto,
  ReplyDraftRequestDto,
  SetOrganizationAiDto,
  WithdrawAiConsentDto,
} from './dto/ai-dtos';
import { MailAiService } from './mail-ai.service';

@ApiTags('Mailbox AI')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiErrorResponse(401, 'Not signed in')
@ApiErrorResponse(404, 'Mailbox not found (or not yours)')
@Controller()
export class MailAiController {
  constructor(private readonly ai: MailAiService) {}

  @Put('mail-settings/ai')
  @ApiOperation({
    summary: 'Owner or admin: turn AI on or off for the organization',
  })
  @ApiErrorResponse(403, 'Only an owner or admin can change this')
  setOrganization(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SetOrganizationAiDto,
  ) {
    return this.ai.setOrganizationEnabled(
      user,
      dto.enabled,
      dto.providerTermsReviewed,
    );
  }

  @Get('mailboxes/:id/ai/consent')
  @ApiOperation({
    summary: 'What AI would do with this mailbox, and whether you agreed',
  })
  @ApiOkResponse({ type: AiConsentStatusDto })
  consent(@CurrentUser() user: AuthenticatedUser, @EntityIdParam() id: number) {
    return this.ai.consentStatus(user, id);
  }

  @Post('mailboxes/:id/ai/consent')
  @HttpCode(200)
  @ApiOperation({ summary: 'Allow AI for this mailbox' })
  @ApiOkResponse({ type: AiConsentStatusDto })
  grant(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
    @Body() dto: GrantAiConsentDto,
  ) {
    return this.ai.grant(user, id, dto);
  }

  @Post('mailboxes/:id/ai/consent/withdraw')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Stop AI for this mailbox at once (optionally delete saved results)',
  })
  @ApiOkResponse({ type: AiConsentStatusDto })
  withdraw(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
    @Body() dto: WithdrawAiConsentDto,
  ) {
    return this.ai.withdraw(user, id, dto.deleteInsights === true);
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('mailboxes/:id/messages/:messageId/ai/analyze')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Summary, category, priority, sentiment and tasks for one message',
  })
  @ApiOkResponse({ type: AnalysisDto })
  @ApiErrorResponse(
    403,
    'AI is off for the organization or you have not agreed (see code)',
  )
  analyze(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
    @Param('messageId') messageId: string,
  ) {
    return this.ai.analyze(user, id, messageId);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('mailboxes/:id/messages/:messageId/ai/reply-draft')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Write a reply and save it as an Outlook draft. Nothing is sent.',
  })
  @ApiOkResponse({ type: ReplyDraftDto })
  replyDraft(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
    @Param('messageId') messageId: string,
    @Body() dto: ReplyDraftRequestDto,
  ) {
    return this.ai.draftReply(user, id, messageId, dto.instruction);
  }
}
