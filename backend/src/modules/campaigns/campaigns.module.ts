import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module';
import { UnsubscribeModule } from '../unsubscribe/unsubscribe.module';
import { WebhooksModule } from '../webhooks/webhooks.module';
import { CampaignWorker } from './campaign-worker.service';
import { CampaignsController } from './campaigns.controller';
import { CampaignsService } from './campaigns.service';

@Module({
  imports: [ProvidersModule, UnsubscribeModule, WebhooksModule],
  controllers: [CampaignsController],
  providers: [CampaignsService, CampaignWorker],
  exports: [CampaignWorker],
})
export class CampaignsModule {}
