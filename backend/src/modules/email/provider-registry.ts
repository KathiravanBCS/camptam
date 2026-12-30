import { BadRequestException } from '@nestjs/common';
import type { EmailProviderAdapter } from './email-provider';

/** Finds the adapter for `email_providers.provider_code`. Adding a provider = one adapter here. */
export class ProviderRegistry {
  private readonly byCode = new Map<string, EmailProviderAdapter>();

  constructor(adapters: EmailProviderAdapter[]) {
    for (const adapter of adapters) this.byCode.set(adapter.code, adapter);
  }

  get(code: string): EmailProviderAdapter {
    const adapter = this.byCode.get(code);

    if (!adapter) {
      throw new BadRequestException(
        `The provider "${code}" is not supported yet`,
      );
    }

    return adapter;
  }

  /** Replaces an adapter (tests). */
  set(adapter: EmailProviderAdapter) {
    this.byCode.set(adapter.code, adapter);
  }
}
