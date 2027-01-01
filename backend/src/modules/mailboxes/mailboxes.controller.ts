import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { FastifyReply } from 'fastify';
import { canManageContent } from '../../common/constants/organization-roles';
import { ApiErrorResponse } from '../../common/decorators/api-error-response.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { EntityIdParam } from '../../common/decorators/entity-id-param.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request';
import {
  MailboxConfigResponseDto,
  MailboxResponseDto,
  StartConnectResponseDto,
  UpdateSyncDto,
} from './dto/mailbox-dtos';
import { MailboxesService } from './mailboxes.service';

@ApiTags('Mailboxes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiErrorResponse(401, 'Not signed in')
@Controller('mailboxes')
export class MailboxesController {
  constructor(private readonly mailboxes: MailboxesService) {}

  @Get('config')
  @ApiOperation({
    summary:
      'Whether Microsoft mailboxes are set up, and which permissions are requested',
  })
  @ApiOkResponse({ type: MailboxConfigResponseDto })
  config() {
    return this.mailboxes.getConfig();
  }

  @Get()
  @ApiOperation({
    summary:
      'Connected mailboxes (your own; administrators also see colleagues’ status)',
  })
  @ApiOkResponse({ type: [MailboxResponseDto] })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.mailboxes.list(user);
  }

  @Post('microsoft/connect')
  @HttpCode(201)
  @Roles(...canManageContent)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'Starts connecting a Microsoft mailbox: returns the Microsoft sign-in address',
  })
  @ApiCreatedResponse({ type: StartConnectResponseDto })
  @ApiErrorResponse(
    403,
    'Only owners, admins and managers can connect a mailbox',
  )
  @ApiErrorResponse(503, 'Microsoft mailboxes are not set up on this server')
  connect(@CurrentUser() user: AuthenticatedUser) {
    return this.mailboxes.startMicrosoftConnect(user);
  }

  @Post(':id/reconnect')
  @HttpCode(201)
  @Roles(...canManageContent)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'Signs in again for an existing mailbox (expired or revoked access)',
  })
  @ApiCreatedResponse({ type: StartConnectResponseDto })
  reconnect(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
  ) {
    return this.mailboxes.startMicrosoftConnect(user, id);
  }

  @Patch(':id/sync')
  @Roles(...canManageContent)
  @ApiOperation({ summary: 'Turns synchronization on or off for your mailbox' })
  @ApiOkResponse({ type: MailboxResponseDto })
  updateSync(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
    @Body() dto: UpdateSyncDto,
  ) {
    return this.mailboxes.updateSync(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    summary:
      'Disconnects your mailbox, deletes the stored Microsoft tokens, pauses its automations and (unless deleteData=false) deletes the copies of mail and AI results',
  })
  @ApiNoContentResponse()
  async disconnect(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
    @Query('deleteData') deleteData?: string,
  ) {
    await this.mailboxes.disconnect(user, id, deleteData !== 'false');
  }
}

/** Where Microsoft sends the browser back. It has no login header, so it is its own controller without the guards. */
@ApiTags('Mailboxes')
@Controller('mailboxes/microsoft')
export class MicrosoftCallbackController {
  constructor(private readonly mailboxes: MailboxesService) {}

  @Get('callback')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Microsoft sign-in redirect target (browser only)' })
  async callback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Query('error_description') errorDescription: string | undefined,
    @Res() reply: FastifyReply,
  ) {
    const location = await this.mailboxes.completeMicrosoftConnect({
      code: typeof code === 'string' ? code : undefined,
      state: typeof state === 'string' ? state : undefined,
      error: typeof error === 'string' ? error : undefined,
      error_description:
        typeof errorDescription === 'string' ? errorDescription : undefined,
    });

    return reply
      .status(302)
      .header('location', location)
      .header('cache-control', 'no-store')
      .header('referrer-policy', 'no-referrer')
      .send();
  }
}
