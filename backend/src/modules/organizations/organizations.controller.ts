import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Post,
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
import { canAdminister } from '../../common/constants/organization-roles';
import { ApiErrorResponse } from '../../common/decorators/api-error-response.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { EntityIdParam } from '../../common/decorators/entity-id-param.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request';
import {
  AddMemberDto,
  MemberDto,
  OrganizationDto,
  UpdateMemberDto,
  UpdateOrganizationDto,
} from './dto/organization.dto';
import { OrganizationsService } from './organizations.service';

@ApiTags('Organizations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiErrorResponse(401, 'Not signed in')
@Controller('organizations/current')
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Get()
  @ApiOperation({ summary: 'The organization the token acts in' })
  @ApiOkResponse({ type: OrganizationDto })
  get(@CurrentUser() user: AuthenticatedUser) {
    return this.organizationsService.getCurrent(user);
  }

  @Patch()
  @Roles(...canAdminister)
  @ApiOperation({ summary: 'Change organization details (owner or admin)' })
  @ApiOkResponse({ type: OrganizationDto })
  @ApiErrorResponse(403, 'Owner or admin role required')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateOrganizationDto,
  ) {
    return this.organizationsService.updateCurrent(user, dto);
  }

  @Get('members')
  @ApiOperation({ summary: 'Members of the organization' })
  @ApiOkResponse({ type: [MemberDto] })
  members(@CurrentUser() user: AuthenticatedUser) {
    return this.organizationsService.listMembers(user);
  }

  @Post('members')
  @Roles(...canAdminister)
  @ApiOperation({
    summary: 'Add an existing user to the organization (owner or admin)',
  })
  @ApiCreatedResponse({ type: MemberDto })
  @ApiErrorResponse(404, 'No active account uses this email address')
  @ApiErrorResponse(409, 'This user is already a member of the organization')
  addMember(@CurrentUser() user: AuthenticatedUser, @Body() dto: AddMemberDto) {
    return this.organizationsService.addMember(user, dto);
  }

  @Patch('members/:id')
  @Roles(...canAdminister)
  @ApiOperation({
    summary: 'Change a member’s role or suspend them (owner or admin)',
  })
  @ApiOkResponse({ type: MemberDto })
  @ApiErrorResponse(404, 'Member not found')
  updateMember(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
    @Body() dto: UpdateMemberDto,
  ) {
    return this.organizationsService.updateMember(user, id, dto);
  }

  @Delete('members/:id')
  @HttpCode(204)
  @Roles(...canAdminister)
  @ApiOperation({
    summary: 'Remove a member (soft delete; the last owner cannot be removed)',
  })
  @ApiNoContentResponse()
  @ApiErrorResponse(404, 'Member not found')
  removeMember(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
  ) {
    return this.organizationsService.removeMember(user, id);
  }
}
