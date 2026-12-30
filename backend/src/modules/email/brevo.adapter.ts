import { createHash } from 'node:crypto';
import {
  ProviderError,
  type EmailProviderAdapter,
  type NormalizedEvent,
  type NormalizedEventSubtype,
  type NormalizedEventType,
  type OutboundMessage,
  type ProviderCredentials,
  type SenderCheck,
} from './email-provider';

export const webhookSecretHeader = 'x-camptam-webhook-secret';

/** Brevo webhook event name -> our event type and subtype (see docs/brevo-integration.md section 5). */
const eventMap: Record<
  string,
  { type: NormalizedEventType; subtype?: NormalizedEventSubtype }
> = {
  request: { type: 'sent' },
  delivered: { type: 'delivered' },
  opened: { type: 'opened' },
  unique_opened: { type: 'opened' },
  proxy_open: { type: 'opened' },
  click: { type: 'clicked' },
  hard_bounce: { type: 'bounced', subtype: 'hard' },
  invalid_email: { type: 'bounced', subtype: 'invalid' },
  soft_bounce: { type: 'bounced', subtype: 'soft' },
  deferred: { type: 'deferred' },
  blocked: { type: 'blocked', subtype: 'blocked' },
  error: { type: 'failed' },
  spam: { type: 'complained' },
  unsubscribe: { type: 'unsubscribed' },
  unsubscribed: { type: 'unsubscribed' },
};

/** Brevo writes message ids as `<abc@domain>`; the angle brackets are not part of the id. */
export function normalizeMessageId(id: string): string {
  return id.trim().replace(/^<|>$/g, '');
}

type Json = Record<string, unknown>;

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/** Brevo has no event id, so ours is a hash of what identifies the event (research doc, section 4). */
export function brevoEventKey(
  messageId: string,
  event: string,
  occurredAtMs: number,
  link: string | undefined,
): string {
  return createHash('sha256')
    .update([messageId, event, occurredAtMs, link ?? ''].join('|'))
    .digest('hex');
}

export class BrevoAdapter implements EmailProviderAdapter {
  readonly code = 'brevo';

  constructor(
    private readonly baseUrl: string,
    private readonly http: typeof fetch = fetch,
  ) {}

  async verifyCredentials(credentials: ProviderCredentials) {
    const account = await this.request<Json>(credentials, 'GET', '/account');

    return {
      accountName: asString(account.companyName) ?? asString(account.email),
    };
  }

  async send(credentials: ProviderCredentials, message: OutboundMessage) {
    const result = await this.request<Json>(
      credentials,
      'POST',
      '/smtp/email',
      {
        sender: message.from,
        to: [message.to.name ? message.to : { email: message.to.email }],
        subject: message.subject,
        htmlContent: message.html,
        ...(message.text && { textContent: message.text }),
        ...(message.replyTo && { replyTo: { email: message.replyTo } }),
        headers: message.headers,
        ...(message.tags?.length && { tags: message.tags }),
      },
    );
    const id = asString(result.messageId);

    if (!id) {
      throw new ProviderError(
        'Brevo accepted the email but sent no messageId',
        502,
        false,
      );
    }

    return { providerMessageId: normalizeMessageId(id) };
  }

  async createSender(
    credentials: ProviderCredentials,
    sender: { name: string; email: string },
  ) {
    const result = await this.request<Json>(
      credentials,
      'POST',
      '/senders',
      sender,
    );

    return { providerSenderId: String(result.id), needsOtp: true };
  }

  async validateSender(
    credentials: ProviderCredentials,
    providerSenderId: string,
    otp: string,
  ) {
    await this.request(
      credentials,
      'PUT',
      `/senders/${encodeURIComponent(providerSenderId)}/validate`,
      { otp: Number(otp) },
    );
  }

  async checkSender(
    credentials: ProviderCredentials,
    providerSenderId: string,
  ): Promise<SenderCheck> {
    const result = await this.request<{ senders?: Json[] }>(
      credentials,
      'GET',
      '/senders',
    );
    const found = result.senders?.find(
      (s) => String(s.id) === providerSenderId,
    );

    if (!found) return 'failed';

    return found.active === true ? 'verified' : 'pending';
  }

  async deleteSender(
    credentials: ProviderCredentials,
    providerSenderId: string,
  ) {
    await this.request(
      credentials,
      'DELETE',
      `/senders/${encodeURIComponent(providerSenderId)}`,
    );
  }

  async registerWebhook(credentials: ProviderCredentials, url: string) {
    await this.request(credentials, 'POST', '/webhooks', {
      url,
      description: 'CampTam delivery tracking',
      type: 'transactional',
      events: [
        'request',
        'delivered',
        'opened',
        'click',
        'hard_bounce',
        'soft_bounce',
        'invalid_email',
        'deferred',
        'blocked',
        'error',
        'spam',
        'unsubscribe',
      ],
      auth: { type: 'bearer', token: credentials.webhookSecret },
    });
  }

  verifyWebhook(
    headers: Record<string, string | string[] | undefined>,
    credentials: ProviderCredentials,
    compare: (a: string, b: string) => boolean,
  ) {
    const first = (value: string | string[] | undefined) =>
      Array.isArray(value) ? value[0] : value;
    const custom = first(headers[webhookSecretHeader]);

    if (custom) {
      return {
        ok: compare(custom, credentials.webhookSecret),
        method: 'custom_header' as const,
      };
    }

    const [scheme, token] = (first(headers.authorization) ?? '').split(' ');

    if (scheme?.toLowerCase() === 'bearer' && token) {
      return {
        ok: compare(token, credentials.webhookSecret),
        method: 'bearer_token' as const,
      };
    }

    return { ok: false, method: 'none' as const };
  }

  parseWebhook(body: unknown): NormalizedEvent[] {
    const items = Array.isArray(body) ? body : [body];
    const events: NormalizedEvent[] = [];

    for (const item of items) {
      if (typeof item !== 'object' || item === null) continue;

      const raw = item as Json;
      const rawType = asString(raw.event);
      const mapped = rawType ? eventMap[rawType] : undefined;
      const messageId = asString(raw['message-id']);
      const email = asString(raw.email);

      if (!rawType || !mapped || !messageId || !email) continue;

      // ts_event / ts_epoch are UTC; `date` is CET/CEST and is never used (research doc, section 4).
      const seconds = Number(raw.ts_event ?? raw.ts);
      const millis = Number(raw.ts_epoch);
      const occurredAtMs =
        Number.isFinite(millis) && millis > 0
          ? millis
          : Number.isFinite(seconds) && seconds > 0
            ? seconds * 1000
            : NaN;

      if (Number.isNaN(occurredAtMs)) continue;

      const id = normalizeMessageId(messageId);
      const link = asString(raw.link);

      events.push({
        providerEventId: brevoEventKey(id, rawType, occurredAtMs, link),
        rawType,
        type: mapped.type,
        subtype: mapped.subtype,
        providerMessageId: id,
        email,
        occurredAt: new Date(occurredAtMs),
        link,
        reason: asString(raw.reason),
        raw: item,
      });
    }

    return events;
  }

  private async request<T = unknown>(
    credentials: ProviderCredentials,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    let response: Response;

    try {
      response = await this.http(`${this.baseUrl}${path}`, {
        method,
        headers: {
          'api-key': credentials.apiKey,
          accept: 'application/json',
          ...(body !== undefined && { 'content-type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      // Network failure or timeout: worth trying again.
      throw new ProviderError('Could not reach Brevo', 503, true);
    }

    const text = await response.text();
    const parsed: unknown = text ? safeJson(text) : {};

    if (!response.ok) {
      const message =
        (typeof parsed === 'object' && parsed !== null
          ? asString((parsed as Json).message)
          : undefined) ?? `Brevo answered ${response.status}`;
      const reset = Number(response.headers.get('x-sib-ratelimit-reset'));

      throw new ProviderError(
        message,
        response.status,
        response.status === 429 || response.status >= 500,
        response.status === 429 && reset > 0
          ? Math.min(reset * 1000, 60_000)
          : undefined,
        typeof parsed === 'object' && parsed !== null
          ? asString((parsed as Json).code)
          : undefined,
      );
    }

    return parsed as T;
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}
