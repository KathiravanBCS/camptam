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
  ApiTags,
} from '@nestjs/swagger';
import { canManageContent } from '../../common/constants/organization-roles';
import { ApiErrorResponse } from '../../common/decorators/api-error-response.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { EntityIdParam } from '../../common/decorators/entity-id-param.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request';
import { CampaignsService } from './campaigns.service';
import {
  CampaignListResponseDto,
  CampaignResponseDto,
  CreateCampaignDto,
  ListCampaignsQueryDto,
  ListRecipientsQueryDto,
  RecipientListResponseDto,
  SendCampaignDto,
  SendResultDto,
  UpdateCampaignDto,
} from './dto/campaign-dtos';

@ApiTags('Campaigns')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiErrorResponse(401, 'Not signed in')
@Controller('campaigns')
export class CampaignsController {
  constructor(private readonly campaigns: CampaignsService) {}

  @Get()
  @ApiOperation({
    summary: 'List the campaigns (paged) with their delivery numbers',
  })
  @ApiOkResponse({ type: CampaignListResponseDto })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListCampaignsQueryDto,
  ) {
    return this.campaigns.list(user, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One campaign with its delivery numbers' })
  @ApiOkResponse({ type: CampaignResponseDto })
  @ApiErrorResponse(404, 'Campaign not found')
  get(@CurrentUser() user: AuthenticatedUser, @EntityIdParam() id: number) {
    return this.campaigns.get(user, id);
  }

  @Get(':id/recipients')
  @ApiOperation({
    summary: 'Who the campaign goes to and what happened to each email (paged)',
  })
  @ApiOkResponse({ type: RecipientListResponseDto })
  recipients(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
    @Query() query: ListRecipientsQueryDto,
  ) {
    return this.campaigns.recipients(user, id, query);
  }

  @Post()
  @Roles(...canManageContent)
  @ApiOperation({ summary: 'Create a draft campaign' })
  @ApiCreatedResponse({ type: CampaignResponseDto })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCampaignDto,
  ) {
    return this.campaigns.create(user, dto);
  }

  @Patch(':id')
  @Roles(...canManageContent)
  @ApiOperation({ summary: 'Change a draft campaign' })
  @ApiOkResponse({ type: CampaignResponseDto })
  @ApiErrorResponse(409, 'The campaign is not a draft')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
    @Body() dto: UpdateCampaignDto,
  ) {
    return this.campaigns.update(user, id, dto);
  }

  @Delete(':id')
  @Roles(...canManageContent)
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a campaign (soft delete)' })
  @ApiNoContentResponse()
  remove(@CurrentUser() user: AuthenticatedUser, @EntityIdParam() id: number) {
    return this.campaigns.remove(user, id);
  }

  @Post(':id/send')
  @Roles(...canManageContent)
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Send a draft campaign now, or at scheduledAt, to a contact list or to every subscribed contact. Suppressed addresses are left out.',
  })
  @ApiOkResponse({ type: SendResultDto })
  send(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
    @Body() dto: SendCampaignDto,
  ) {
    return this.campaigns.send(user, id, dto);
  }

  @Post(':id/pause')
  @Roles(...canManageContent)
  @HttpCode(200)
  @ApiOperation({ summary: 'Pause a scheduled or sending campaign' })
  @ApiOkResponse({ type: CampaignResponseDto })
  pause(@CurrentUser() user: AuthenticatedUser, @EntityIdParam() id: number) {
    return this.campaigns.pause(user, id);
  }

  @Post(':id/resume')
  @Roles(...canManageContent)
  @HttpCode(200)
  @ApiOperation({ summary: 'Continue a paused campaign' })
  @ApiOkResponse({ type: CampaignResponseDto })
  resume(@CurrentUser() user: AuthenticatedUser, @EntityIdParam() id: number) {
    return this.campaigns.resume(user, id);
  }

  @Post(':id/cancel')
  @Roles(...canManageContent)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Cancel a campaign for good; emails not sent yet are skipped',
  })
  @ApiOkResponse({ type: CampaignResponseDto })
  cancel(@CurrentUser() user: AuthenticatedUser, @EntityIdParam() id: number) {
    return this.campaigns.cancel(user, id);
  }
}
