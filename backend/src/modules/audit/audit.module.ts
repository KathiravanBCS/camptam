import { Global, Module } from '@nestjs/common';
import { MailAuditService } from './mail-audit.service';

@Global()
@Module({ providers: [MailAuditService], exports: [MailAuditService] })
export class AuditModule {}
