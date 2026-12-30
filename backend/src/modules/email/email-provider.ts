/** What a connection stores (encrypted): the provider key and the secret our webhook endpoint expects. */
export interface ProviderCredentials {
  apiKey: string;
  webhookSecret: string;
}

export interface OutboundMessage {
  from: { name: string; email: string };
  replyTo?: string;
  to: { email: string; name?: string };
  subject: string;
  html: string;
  text?: string;
  headers: Record<string, string>;
  tags?: string[];
}

export type NormalizedEventType =
  | 'sent'
  | 'delivered'
  | 'opened'
  | 'clicked'
  | 'bounced'
  | 'complained'
  | 'unsubscribed'
  | 'deferred'
  | 'blocked'
  | 'failed';

export type NormalizedEventSubtype =
  'hard' | 'soft' | 'invalid' | 'blocked' | 'other';

/** A provider webhook event in our own vocabulary. */
export interface NormalizedEvent {
  /** Idempotency key: the provider's event id, or a hash we build when it sends none. */
  providerEventId: string;
  /** The provider's own event name (kept for debugging). */
  rawType: string;
  type: NormalizedEventType;
  subtype?: NormalizedEventSubtype;
  providerMessageId: string;
  email: string;
  occurredAt: Date;
  link?: string;
  reason?: string;
  /** The provider's payload for this event, as received. */
  raw: unknown;
}

export type SenderCheck = 'pending' | 'verified' | 'failed';

/** Thrown by an adapter; `retryable` tells the sender whether trying again can help. */
export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryable: boolean,
    readonly retryAfterMs?: number,
    /** The provider's own error code, e.g. Brevo's "unauthorized". */
    readonly code?: string,
  ) {
    super(message);
  }
}

/** The one thing the rest of the app knows about a provider. Brevo is the first implementation. */
export interface EmailProviderAdapter {
  readonly code: string;
  /** Checks the key against the provider; throws ProviderError when it is rejected. */
  verifyCredentials(
    credentials: ProviderCredentials,
  ): Promise<{ accountName?: string }>;
  send(
    credentials: ProviderCredentials,
    message: OutboundMessage,
  ): Promise<{ providerMessageId: string }>;
  createSender(
    credentials: ProviderCredentials,
    sender: { name: string; email: string },
  ): Promise<{ providerSenderId: string; needsOtp: boolean }>;
  /** Submits the code the provider emailed to the sender address. */
  validateSender(
    credentials: ProviderCredentials,
    providerSenderId: string,
    otp: string,
  ): Promise<void>;
  checkSender(
    credentials: ProviderCredentials,
    providerSenderId: string,
  ): Promise<SenderCheck>;
  deleteSender(
    credentials: ProviderCredentials,
    providerSenderId: string,
  ): Promise<void>;
  /** Asks the provider to call `url` with `credentials.webhookSecret`. */
  registerWebhook(credentials: ProviderCredentials, url: string): Promise<void>;
  /** Checks the secret the provider sent along with a webhook call. */
  verifyWebhook(
    headers: Record<string, string | string[] | undefined>,
    credentials: ProviderCredentials,
    compare: (a: string, b: string) => boolean,
  ): { ok: boolean; method: 'bearer_token' | 'custom_header' | 'none' };
  parseWebhook(body: unknown): NormalizedEvent[];
}
