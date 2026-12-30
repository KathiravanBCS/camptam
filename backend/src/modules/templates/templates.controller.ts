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
import { CreateTemplateDto } from './dto/create-template.dto';
import { ListTemplatesQueryDto } from './dto/list-templates-query.dto';
import {
  TemplateListResponseDto,
  TemplateResponseDto,
} from './dto/template-response.dto';
import { UpdateTemplateDto } from './dto/update-template.dto';
import { TemplatesService } from './templates.service';

@ApiTags('Templates')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiErrorResponse(401, 'Not signed in')
@Controller('templates')
export class TemplatesController {
  constructor(private readonly templatesService: TemplatesService) {}

  @Get()
  @ApiOperation({ summary: 'List the email templates (paged, without bodies)' })
  @ApiOkResponse({ type: TemplateListResponseDto })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListTemplatesQueryDto,
  ) {
    return this.templatesService.list(user, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One template with its HTML body' })
  @ApiOkResponse({ type: TemplateResponseDto })
  @ApiErrorResponse(404, 'Template not found')
  get(@CurrentUser() user: AuthenticatedUser, @EntityIdParam() id: number) {
    return this.templatesService.get(user, id);
  }

  @Post()
  @Roles(...canManageContent)
  @ApiOperation({ summary: 'Create a template' })
  @ApiCreatedResponse({ type: TemplateResponseDto })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateTemplateDto,
  ) {
    return this.templatesService.create(user, dto);
  }

  @Patch(':id')
  @Roles(...canManageContent)
  @ApiOperation({
    summary:
      'Change a template (only the fields sent). A changed subject or body is also saved as a new version.',
  })
  @ApiOkResponse({ type: TemplateResponseDto })
  @ApiErrorResponse(404, 'Template not found')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @EntityIdParam() id: number,
    @Body() dto: UpdateTemplateDto,
  ) {
    return this.templatesService.update(user, id, dto);
  }

  @Delete(':id')
  @Roles(...canManageContent)
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a template (soft delete)' })
  @ApiNoContentResponse()
  @ApiErrorResponse(404, 'Template not found')
  remove(@CurrentUser() user: AuthenticatedUser, @EntityIdParam() id: number) {
    return this.templatesService.remove(user, id);
  }
}
