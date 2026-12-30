import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { canAdminister } from '../../common/constants/organization-roles';
import { ApiErrorResponse } from '../../common/decorators/api-error-response.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { EntityIdParam } from '../../common/decorators/entity-id-param.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request';
import { parseEntityId } from '../../common/utils/entity-id';
import { ConnectionsService } from './connections.service';
import {
  ConnectionResponseDto,
  CreateConnectionDto,
  CreateSenderDto,
  SenderResponseDto,
  UpdateConnectionDto,
  ValidateSenderDto,
  WebhookSecretResponseDto,
} from './dto/provider-dtos';
import { SendersService } from './senders.service';

@ApiTags('Email providers')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiErrorResponse(401, 'Not signed in')
@Controller('provider-connections')
export class ConnectionsController {
  constructor(private readonly connections: ConnectionsService) {}

  @Get()
  @ApiOperation({
    summary:
      'The organization’s provider connections (the API key is never returned)',
  })
  @ApiOkResponse({ type: [ConnectionResponseDto] })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.connections.list(user);
  }

  @Post()
  @Roles(...canAdminister)
  @ApiOperation({
    summary:
      'Connect a provider: the API key is checked, then stored encrypted',
  })
  @ApiCreatedResponse({ type: ConnectionResponseDto })
  @ApiErrorResponse(400, 'The provider rejected the key')
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateConnectionDto,
  ) {
    return this.connections.create(user, dto);
  }

  @Patch(':id')
  @Roles(...canAdminister)
  @ApiOperation({ summary: 'Rename, make default, or replace the API key' })
  @ApiOkResponse({ type: ConnectionResponseDto })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
    @Body() dto: UpdateConnectionDto,
  ) {
    return this.connections.update(user, id, dto);
  }

  @Delete(':id')
  @Roles(...canAdminister)
  @HttpCode(204)
  @ApiNoContentResponse()
  @ApiErrorResponse(409, 'Campaigns in progress use this connection')
  remove(@CurrentUser() user: AuthenticatedUser, @EntityIdParam() id: number) {
    return this.connections.remove(user, id);
  }

  @Post(':id/verify')
  @Roles(...canAdminister)
  @HttpCode(200)
  @ApiOperation({ summary: 'Check the stored API key with the provider again' })
  @ApiOkResponse({ type: ConnectionResponseDto })
  verify(@CurrentUser() user: AuthenticatedUser, @EntityIdParam() id: number) {
    return this.connections.verify(user, id);
  }

  @Post(':id/webhook/register')
  @Roles(...canAdminister)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Ask the provider to send delivery events to this API',
  })
  @ApiOkResponse({ type: ConnectionResponseDto })
  registerWebhook(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
  ) {
    return this.connections.registerWebhook(user, id);
  }

  @Post(':id/webhook/rotate-secret')
  @Roles(...canAdminister)
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Make a new webhook secret and show it once (for setting the provider up by hand)',
  })
  @ApiOkResponse({ type: WebhookSecretResponseDto })
  rotateSecret(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
  ) {
    return this.connections.rotateWebhookSecret(user, id);
  }
}

@ApiTags('Email providers')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiErrorResponse(401, 'Not signed in')
@Controller('sender-identities')
export class SendersController {
  constructor(private readonly senders: SendersService) {}

  @Get()
  @ApiOperation({ summary: 'Sender addresses, optionally of one connection' })
  @ApiQuery({ name: 'connectionId', required: false })
  @ApiOkResponse({ type: [SenderResponseDto] })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('connectionId') connectionId?: string,
  ) {
    return this.senders.list(user, parseEntityId(connectionId) ?? undefined);
  }

  @Post()
  @Roles(...canAdminister)
  @ApiOperation({
    summary: 'Add a sender: the provider emails a code to the address',
  })
  @ApiCreatedResponse({ type: SenderResponseDto })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateSenderDto) {
    return this.senders.create(user, dto);
  }

  @Post(':id/validate')
  @Roles(...canAdminister)
  @HttpCode(200)
  @ApiOperation({ summary: 'Confirm the sender with the code from the email' })
  @ApiOkResponse({ type: SenderResponseDto })
  validate(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
    @Body() dto: ValidateSenderDto,
  ) {
    return this.senders.validate(user, id, dto.otp);
  }

  @Post(':id/refresh')
  @Roles(...canAdminister)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Ask the provider whether the sender is verified now',
  })
  @ApiOkResponse({ type: SenderResponseDto })
  refresh(@CurrentUser() user: AuthenticatedUser, @EntityIdParam() id: number) {
    return this.senders.refresh(user, id);
  }

  @Delete(':id')
  @Roles(...canAdminister)
  @HttpCode(204)
  @ApiNoContentResponse()
  remove(@CurrentUser() user: AuthenticatedUser, @EntityIdParam() id: number) {
    return this.senders.remove(user, id);
  }
}
