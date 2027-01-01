import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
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
  controllers: [MailboxesController, MicrosoftCallbackController],
  providers: [
    MailboxesService,
    { provide: MICROSOFT_IDENTITY, useClass: MsalIdentityClient },
  ],
  exports: [MailboxesService],
})
export class MailboxesModule {}
