import { Module } from '@nestjs/common';
import { ContactListsController } from './contact-lists.controller';
import { ContactListsService } from './contact-lists.service';
import { ContactsController } from './contacts.controller';
import { ContactsService } from './contacts.service';

@Module({
  controllers: [ContactsController, ContactListsController],
  providers: [ContactsService, ContactListsService],
})
export class ContactsModule {}
