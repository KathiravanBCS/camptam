import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { aiConfig } from '../ai/ai.config';
import { jobsConfig } from '../jobs/jobs.config';
import { AI_FETCH, AI_PROVIDER } from '../ai/ai-provider';
import { GroqProvider } from '../ai/groq.provider';
import { GraphSubscriptionsService } from './graph-subscriptions.service';
import { GraphWebhookController } from './graph-webhook.controller';
import { MailAdminController } from './mail-admin.controller';
import { MailAiController } from './mail-ai.controller';
import { MailAiService } from './mail-ai.service';
import { MailAutomationsController } from './mail-automations.controller';
import { MailAutomationsService } from './mail-automations.service';
import { MailDataService } from './mail-data.service';
import { MailJobsService } from './mail-jobs.service';
import { MailOutboundController } from './mail-outbound.controller';
import { MailOutboundService } from './mail-outbound.service';
import { MailSyncService } from './mail-sync.service';
import { SuppressionService } from '../email/suppression.service';
import { GRAPH_FETCH, GRAPH_SLEEP, GraphClient } from './graph-client';
import { MailMessagesController } from './mail-messages.controller';
import { MailMessagesService } from './mail-messages.service';
import { MailboxAccessService } from './mailbox-access.service';
import {
  MailboxesController,
  MicrosoftCallbackController,
} from './mailboxes.controller';
import { MailboxesService } from './mailboxes.service';
import {
  MICROSOFT_IDENTITY,
  MsalIdentityClient,
} from './microsoft-identity.client';
import { microsoftConfig } from './microsoft.config';

@Module({
  imports: [
    ConfigModule.forFeature(microsoftConfig),
    ConfigModule.forFeature(aiConfig),
    ConfigModule.forFeature(jobsConfig),
  ],
  controllers: [
    MailboxesController,
    MailMessagesController,
    MicrosoftCallbackController,
    MailOutboundController,
    MailAiController,
    MailAutomationsController,
    MailAdminController,
    GraphWebhookController,
  ],
  providers: [
    MailboxesService,
    MailboxAccessService,
    GraphClient,
    MailMessagesService,
    MailSyncService,
    GraphSubscriptionsService,
    MailOutboundService,
    MailAiService,
    MailAutomationsService,
    MailDataService,
    MailJobsService,
    SuppressionService,
    GroqProvider,
    { provide: AI_PROVIDER, useExisting: GroqProvider },
    {
      provide: AI_FETCH,
      useValue: (url: string, init: RequestInit) => fetch(url, init),
    },
    {
      provide: GRAPH_FETCH,
      useValue: (url: string, init: RequestInit) => fetch(url, init),
    },
    {
      provide: GRAPH_SLEEP,
      useValue: (ms: number) =>
        new Promise<void>((resolve) => setTimeout(resolve, ms)),
    },
    { provide: MICROSOFT_IDENTITY, useClass: MsalIdentityClient },
  ],
  exports: [
    MailboxesService,
    MailboxAccessService,
    GraphClient,
    MailOutboundService,
  ],
})
export class MailboxesModule {}
