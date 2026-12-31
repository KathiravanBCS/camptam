import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JobRunnerService } from './job-runner.service';
import { jobsConfig } from './jobs.config';
import { JobsService } from './jobs.service';

/** The job table and its runner, shared by the mailbox features (sync, renewal, sending, automations). */
@Global()
@Module({
  imports: [ConfigModule.forFeature(jobsConfig)],
  providers: [JobsService, JobRunnerService],
  exports: [JobsService, JobRunnerService],
})
export class JobsModule {}
