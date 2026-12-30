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
import { ApiErrorResponse } from '../../common/decorators/api-error-response.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { EntityIdParam } from '../../common/decorators/entity-id-param.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request';
import { ContactsService } from './contacts.service';
import {
  ContactListResponseDto,
  ContactResponseDto,
} from './dto/contact-response.dto';
import { CreateContactDto } from './dto/create-contact.dto';
import { ListContactsQueryDto } from './dto/list-contacts-query.dto';
import { UpdateContactDto } from './dto/update-contact.dto';

@ApiTags('Contacts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@ApiErrorResponse(401, 'Not signed in')
@Controller('contacts')
export class ContactsController {
  constructor(private readonly contactsService: ContactsService) {}

  @Get()
  @ApiOperation({ summary: 'List the signed-in business’s contacts (paged)' })
  @ApiOkResponse({ type: ContactListResponseDto })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListContactsQueryDto,
  ) {
    return this.contactsService.list(user.id, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One contact' })
  @ApiOkResponse({ type: ContactResponseDto })
  @ApiErrorResponse(404, 'Contact not found')
  get(@CurrentUser() user: AuthenticatedUser, @EntityIdParam() id: number) {
    return this.contactsService.get(user.id, id);
  }

  @Post()
  @ApiOperation({ summary: 'Add a contact' })
  @ApiCreatedResponse({ type: ContactResponseDto })
  @ApiErrorResponse(409, 'A contact with this email address already exists')
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateContactDto,
  ) {
    return this.contactsService.create(user.id, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change a contact (only the fields sent)' })
  @ApiOkResponse({ type: ContactResponseDto })
  @ApiErrorResponse(404, 'Contact not found')
  @ApiErrorResponse(409, 'A contact with this email address already exists')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
    @Body() dto: UpdateContactDto,
  ) {
    return this.contactsService.update(user.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a contact' })
  @ApiNoContentResponse()
  @ApiErrorResponse(404, 'Contact not found')
  remove(@CurrentUser() user: AuthenticatedUser, @EntityIdParam() id: number) {
    return this.contactsService.remove(user.id, id);
  }
}
