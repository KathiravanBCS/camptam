import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiErrorResponse } from '../../common/decorators/api-error-response.decorator';
import { canAdminister } from '../../common/constants/organization-roles';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

/** For owners and admins: background jobs that gave up, so a failure does not stay hidden. */
@ApiTags('Mail administration')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiErrorResponse(401, 'Not signed in')
@ApiErrorResponse(403, 'Only an owner or admin')
@Controller('mail-admin')
export class MailAdminController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('dead-jobs')
  @ApiOperation({
    summary: 'Jobs of your organization that failed for good (newest first)',
  })
  async deadJobs(@CurrentUser() user: AuthenticatedUser) {
    this.assertAdmin(user);
    const rows = await this.prisma.job.findMany({
      where: { organizationId: BigInt(user.organizationId), status: 'dead' },
      orderBy: { id: 'desc' },
      take: 100,
    });

    return rows.map((row) => ({
      id: Number(row.id),
      jobType: row.jobType,
      attempts: row.attempts,
      lastError: row.lastError,
      finishedAt: row.finishedDate?.toISOString() ?? null,
    }));
  }

  @Post('dead-jobs/:id/retry')
  @ApiOperation({ summary: 'Put a dead job back in the queue' })
  async retry(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    this.assertAdmin(user);
    const changed = await this.prisma.job.updateMany({
      where: {
        id: BigInt(id),
        organizationId: BigInt(user.organizationId),
        status: 'dead',
      },
      data: {
        status: 'queued',
        attempts: 0,
        runAt: new Date(),
        lastError: null,
        finishedDate: null,
      },
    });

    if (changed.count === 0) throw new NotFoundException('Job not found');

    return { requeued: true };
  }

  private assertAdmin(user: AuthenticatedUser) {
    if (!(canAdminister as readonly string[]).includes(user.role)) {
      throw new ForbiddenException('Only an owner or admin can see this');
    }
  }
}
