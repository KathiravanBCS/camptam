import { Module } from '@nestjs/common';
import { ConfigModule, type ConfigType } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { stdSerializers } from 'pino';
import { withoutQueryString } from './common/utils/log-url';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { appConfig } from './config/app.config';
import { authConfig } from './config/auth.config';
import { databaseConfig } from './config/database.config';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { CampaignsModule } from './modules/campaigns/campaigns.module';
import { CodesModule } from './modules/codes/codes.module';
import { ContactsModule } from './modules/contacts/contacts.module';
import { TemplatesModule } from './modules/templates/templates.module';
import { EmailModule } from './modules/email/email.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { MailboxesModule } from './modules/mailboxes/mailboxes.module';
import { OrganizationsModule } from './modules/organizations/organizations.module';
import { ProvidersModule } from './modules/providers/providers.module';
import { UnsubscribeModule } from './modules/unsubscribe/unsubscribe.module';
import { UsersModule } from './modules/users/users.module';
import { WebhooksModule } from './modules/webhooks/webhooks.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig, databaseConfig, authConfig],
    }),
    LoggerModule.forRootAsync({
      inject: [appConfig.KEY],
      useFactory: (config: ConfigType<typeof appConfig>) => ({
        pinoHttp: {
          level: config.isProduction ? 'info' : 'debug',
          transport: config.isProduction
            ? undefined
            : { target: 'pino-pretty', options: { singleLine: true } },
          redact: ['req.headers.authorization', 'req.headers.cookie'],
          serializers: {
            // The sign-in callback URL carries the one-time code and state; never log a query string.
            req: (request: Parameters<typeof stdSerializers.req>[0]) => {
              const serialized = stdSerializers.req(request);

              return {
                ...serialized,
                url: withoutQueryString(serialized.url),
                query: undefined,
              };
            },
          },
        },
      }),
    }),
    // A generous default for every route; sign-in and registration set tighter limits.
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 300,
        // Only the integration tests set this, to register many accounts in a minute.
        skipIf: () => process.env.THROTTLE_DISABLED === 'true',
      },
    ]),
    PrismaModule,
    CodesModule,
    AuthModule,
    UsersModule,
    OrganizationsModule,
    ContactsModule,
    TemplatesModule,
    EmailModule,
    ProvidersModule,
    WebhooksModule,
    UnsubscribeModule,
    CampaignsModule,
    JobsModule,
    AuditModule,
    MailboxesModule,
    // Next modules, one folder each under src/modules: more email providers (failover), mailboxes (Gmail and Outlook), inbox (NDJSON streaming), classifier.
  ],
  controllers: [AppController],
  providers: [AppService, { provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
