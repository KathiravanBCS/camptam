import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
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
import { ApiErrorResponse } from '../../common/decorators/api-error-response.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request';
import {
  AutomationDto,
  AutomationRunDto,
  CreateAutomationDto,
  SetAutomationEnabledDto,
} from './dto/automation-dtos';
import { MailAutomationsService } from './mail-automations.service';

@ApiTags('Mail automations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiErrorResponse(401, 'Not signed in')
@ApiErrorResponse(404, 'Not found (or not yours)')
@Controller('mail-automations')
export class MailAutomationsController {
  constructor(private readonly automations: MailAutomationsService) {}

  @Get()
  @ApiOperation({ summary: 'Your automations' })
  @ApiOkResponse({ type: [AutomationDto] })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.automations.list(user);
  }

  @Post()
  @ApiOperation({ summary: 'Create an automation (it starts switched off)' })
  @ApiOkResponse({ type: AutomationDto })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAutomationDto,
  ) {
    return this.automations.create(user, dto);
  }

  @Put(':id/enabled')
  @ApiOperation({ summary: 'Switch an automation on or off' })
  @ApiOkResponse({ type: AutomationDto })
  setEnabled(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SetAutomationEnabledDto,
  ) {
    return this.automations.setEnabled(user, id, dto.enabled);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an automation' })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.automations.remove(user, id);
  }

  @Post(':id/runs')
  @ApiOperation({ summary: 'Start a run now' })
  @ApiOkResponse({ type: AutomationRunDto })
  run(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.automations.runNow(user, id);
  }

  @Get(':id/runs')
  @ApiOperation({ summary: 'Recent runs' })
  @ApiOkResponse({ type: [AutomationRunDto] })
  runs(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.automations.listRuns(user, id);
  }

  @Post(':id/runs/:runId/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve a run: its emails are then sent' })
  @ApiOkResponse({ type: AutomationRunDto })
  approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Param('runId', ParseIntPipe) runId: number,
  ) {
    return this.automations.approve(user, id, runId);
  }

  @Post(':id/runs/:runId/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reject a run: nothing is sent' })
  @ApiOkResponse({ type: AutomationRunDto })
  reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Param('runId', ParseIntPipe) runId: number,
  ) {
    return this.automations.reject(user, id, runId);
  }
}
