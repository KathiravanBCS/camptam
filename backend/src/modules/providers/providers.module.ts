import { Module } from '@nestjs/common';
import { ConnectionCredentialsService } from './connection-credentials.service';
import { ConnectionsService } from './connections.service';
import {
  ConnectionsController,
  SendersController,
} from './providers.controller';
import { SendersService } from './senders.service';

@Module({
  controllers: [ConnectionsController, SendersController],
  providers: [ConnectionsService, SendersService, ConnectionCredentialsService],
  exports: [ConnectionCredentialsService, ConnectionsService],
})
export class ProvidersModule {}
