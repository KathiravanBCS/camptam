import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppService, type HealthStatus } from './app.service';

@ApiTags('Health')
@Controller('health')
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  @ApiOperation({
    summary: 'Check application and database status',
    description:
      'Always answers 200 while the API is running. `database` is `down` when PostgreSQL cannot be reached.',
  })
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['ok'], example: 'ok' },
        database: { type: 'string', enum: ['up', 'down'], example: 'up' },
      },
    },
  })
  getHealth(): Promise<HealthStatus> {
    return this.appService.getHealth();
  }
}
