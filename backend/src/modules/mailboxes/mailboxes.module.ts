import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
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
  imports: [ConfigModule.forFeature(microsoftConfig)],
  controllers: [
    MailboxesController,
    MailMessagesController,
    MicrosoftCallbackController,
  ],
  providers: [
    MailboxesService,
    MailboxAccessService,
    GraphClient,
    MailMessagesService,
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
  exports: [MailboxesService, MailboxAccessService, GraphClient],
})
export class MailboxesModule {}
