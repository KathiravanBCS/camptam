import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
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
import {
  AddListMembersDto,
  ContactListDto,
  ContactListsService,
  CreateContactListDto,
} from './contact-lists.service';

@ApiTags('Contacts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiErrorResponse(401, 'Not signed in')
@Controller('contact-lists')
export class ContactListsController {
  constructor(private readonly lists: ContactListsService) {}

  @Get()
  @ApiOperation({ summary: 'The contact lists a campaign can be sent to' })
  @ApiOkResponse({ type: [ContactListDto] })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.lists.list(user);
  }

  @Post()
  @Roles(...canManageContent)
  @ApiOperation({ summary: 'Create an empty list' })
  @ApiCreatedResponse({ type: ContactListDto })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateContactListDto,
  ) {
    return this.lists.create(user, dto);
  }

  @Post(':id/members')
  @Roles(...canManageContent)
  @HttpCode(200)
  @ApiOperation({ summary: 'Add contacts to a list' })
  addMembers(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
    @Body() dto: AddListMembersDto,
  ) {
    return this.lists.addMembers(user, id, dto);
  }
}
