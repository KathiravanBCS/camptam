import { Global, Module } from '@nestjs/common';
import { ConfigModule, type ConfigType } from '@nestjs/config';
import { BrevoAdapter } from './brevo.adapter';
import { emailConfig } from './email.config';
import type { EmailProviderAdapter } from './email-provider';
import { ProviderRegistry } from './provider-registry';
import { SecretBoxService } from './secret-box.service';
import { SuppressionService } from './suppression.service';

/** Shared pieces of email delivery: secret handling and the provider adapters. */
@Global()
@Module({
  imports: [ConfigModule.forFeature(emailConfig)],
  providers: [
    SecretBoxService,
    SuppressionService,
    {
      provide: ProviderRegistry,
      inject: [emailConfig.KEY],
      useFactory: (config: ConfigType<typeof emailConfig>) => {
        const adapters: EmailProviderAdapter[] = [
          new BrevoAdapter(config.brevoApiUrl),
        ];

        return new ProviderRegistry(adapters);
      },
    },
  ],
  exports: [
    SecretBoxService,
    SuppressionService,
    ProviderRegistry,
    ConfigModule,
  ],
})
export class EmailModule {}
