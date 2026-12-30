# Brevo integration research

Purpose: decide how CampTam integrates Brevo while staying provider-independent (Resend, Amazon SES, Mailgun, SendGrid later).
Sources: Brevo developer docs (`developers.brevo.com`: how-it-works, send-a-transactional-email, secured-webhooks, how-to-use-webhooks, api-limits) and third-party webhook guidance, read on 2026-12-30. Items marked **(verify)** could not be confirmed from the pages available and must be checked against a live account before implementation. No call was made to Brevo (no credentials available).

## 1. API basics

| Topic | Finding |
|---|---|
| Base URL | `https://api.brevo.com/v3/` |
| Auth | API key in the `api-key` header, plus `content-type: application/json`. Keys are created per account in Brevo settings. |
| Rate limiting | HTTP `429` plus `x-sib-ratelimit-limit`, `x-sib-ratelimit-remaining`, `x-sib-ratelimit-reset` headers. |
| Transactional send limit | `POST /smtp/email`: 3.6M requests/hour (1,000 rps) on the standard tier, 2,000 rps Advanced, 6,000 rps Extended. |
| Other limits | `GET /smtp/emails` 7,200/h; `GET /smtp/statistics/events` 5/min; every other `/smtp/*` endpoint 300/h (standard tier). Marketing endpoints (contacts, campaigns, senders) have their own, much lower, limits **(verify)**. |

## 2. Transactional API vs Campaign API

* **Transactional** (`POST /v3/smtp/email`): one call sends one message or, with `messageVersions`, many personalised versions **(verify: max versions per call, documented as up to 1,000)**. Body: `sender`, `to`, `subject`, `htmlContent` / `textContent` or `templateId`, `params`, `headers`, `tags`, `replyTo`, `scheduledAt` **(verify)**. Returns `201` with `messageId` (`messageIds` for batched sends) used to correlate webhooks. High limits, no Brevo-side list required.
* **Email Campaigns** (`/v3/emailCampaigns`): Brevo owns the recipient lists, scheduling, A/B tests, and statistics. Requires contacts to be synced into Brevo lists, and uses Brevo's own unsubscribe handling and (lower) marketing limits.

**Recommendation: send campaigns through the transactional endpoint.** CampTam already owns contacts, lists, consent, suppression, scheduling, batching and statistics (see the database design), so the provider only needs to be a *delivery pipe*. This is the only approach that every future provider (Resend, SES, Mailgun, SendGrid) can offer identically, and it avoids copying contacts into Brevo. Consequences:

1. CampTam must add its own unsubscribe link and `List-Unsubscribe` / `List-Unsubscribe-Post` headers to each message and handle the unsubscribe itself.
2. CampTam must check suppressions (contact, address, consent) before every send.
3. CampTam batches recipients (`campaign_batches`) and respects `429`.
4. Brevo's campaign API is intentionally not used; if ever wanted it would be an optional adapter capability.

## 3. Sender and domain verification

Brevo refuses mail from unverified senders. Flow (endpoints from Brevo reference **(verify exact shapes)**): `POST /senders` creates a sender (Brevo emails an OTP/validation), `PUT /senders/{id}/validate` submits the OTP; for a domain `POST /senders/domains`, then DNS records (Brevo code TXT, DKIM, DMARC) are published by the customer and `PUT /senders/domains/{domain}/authenticate` checks them. Free mailbox domains (gmail/outlook) cannot be DKIM-authenticated and will often be rewritten or rejected, so the UI should steer customers to their own domain.

Stored in `email_sender_identities`: `provider_sender_id` (Brevo's sender id), `domain`, `verification_status` (`unverified → pending → verified | failed`).

## 4. Webhooks (delivery tracking)

Brevo posts one JSON `POST` per event to the registered URL (`POST /webhooks`; marketing and transactional webhooks are separate, 40 per account combined).

* Transactional events: `request` (sent), `delivered`, `opened` (unique/first open), `click`, `soft_bounce`, `hard_bounce`, `invalid_email`, `deferred`, `blocked`, `error`, `spam` (complaint), `unsubscribed`.
* Payload fields: `event`, `email`, `id`, `message-id`, `date` (CET/CEST), `ts`, `ts_event`, `ts_epoch` (UTC), `subject`, `tag`, `tags`, `sending_ip`, `link` (clicks), `reason` (bounces).
* **No HMAC signature.** Brevo does not sign payloads. Supported protections: IP allowlist (Brevo publishes CIDR ranges), username/password in the URL, a bearer token (`auth: {type: bearer, token}`), custom headers. The spec's "verify signatures where supported" therefore maps to: bearer token or custom secret header compared in constant time, plus optional IP allowlist, with a per-connection secret and routing key. Each stored webhook records `verification_method` and `signature_verified`.
* **No event id and no documented retry/ordering guarantees.** The adapter must synthesise an idempotency key: `sha256(message-id | event | ts_event | link?)`, stored as `provider_event_id`. A unique index on `(provider_connection_id, provider_event_id)` makes duplicate deliveries a no-op (`INSERT ... ON CONFLICT DO NOTHING`).
* Order by `ts_event`/`ts_epoch` (UTC), never `date`.
* Respond `200` only after the raw event is persisted, then process asynchronously. Reconcile periodically via the Brevo API (e.g. `GET /smtp/statistics/events`, within its 5/min limit) because delivery of webhooks is not guaranteed.

## 5. Bounce, complaint, unsubscribe handling

| Brevo event | Normalised `email_events` | Action |
|---|---|---|
| `request` | `sent` | message `sent` |
| `delivered` | `delivered` | message/recipient `delivered` |
| `opened`, `click` | `opened`, `clicked` | recipient timestamps, stats |
| `hard_bounce`, `invalid_email` | `bounced` (+subtype `hard`/`invalid`) | **suppress**: `email_suppressions(hard_bounce / invalid)`, contact `bounced` |
| `soft_bounce`, `deferred` | `bounced` (soft) / `deferred` | retry/ignore; suppress after N soft bounces (`soft_bounce_limit`) |
| `blocked`, `error` | `blocked` / `failed` | log; investigate |
| `spam` | `complained` | **suppress** (`spam_complaint`), contact `complained` |
| `unsubscribed` | `unsubscribed` | suppress + consent `withdrawn` (history preserved) |

Brevo also keeps its own blocklist (`GET /smtp/blockedContacts`); CampTam treats its own suppression tables as the source of truth and may import Brevo's list.

## 6. Provider-independent adapter layer

Backend (NestJS) defines one port and one adapter per provider; nothing outside an adapter knows Brevo exists.

```ts
interface EmailProvider {
  readonly code: string;                                  // 'brevo', 'resend', ...
  verifyCredentials(c: Credentials): Promise<void>;
  send(c: Credentials, msg: OutboundMessage): Promise<{ providerMessageId: string }>;
  sendBatch(c: Credentials, msgs: OutboundMessage[]): Promise<BatchResult[]>;   // Brevo messageVersions
  createSender(c, s): Promise<{ providerSenderId: string }>;
  checkSender(c, s): Promise<'pending' | 'verified' | 'failed'>;
  verifyWebhook(req: RawRequest, c: Credentials): VerifiedWebhook;               // bearer / HMAC / IP
  parseWebhook(body: unknown): NormalizedEvent[];       // → sent|delivered|opened|clicked|bounced|complained|unsubscribed…
  listSuppressions?(c, since): AsyncIterable<SuppressionEntry>;
}
```

* Registry resolves the adapter from `email_providers.provider_code`; `organization_provider_connections` holds credentials (`credentials_encrypted`, AES-256-GCM envelope; key from env/KMS, never logged or returned) and non-secret options (`provider_config` JSONB).
* Adding Resend/SES/Mailgun/SendGrid = new adapter + one `email_providers` row, **no schema change**. Provider payloads live in `provider_webhook_events.payload`; normalised data lives in the generic tables.
* Webhook URL pattern: `POST /webhooks/email/:connectionUniqueCode` so the connection (and tenant) is known before the body is trusted.
* Rate limiting: per-connection token bucket honouring `x-sib-ratelimit-*`; retry `429`/`5xx` with exponential backoff; never retry a message already holding a `provider_message_id`.
* Platform-managed mode (`connection_mode = platform_managed`): platform's own Brevo key from secrets store, `credentials_encrypted` NULL, usage metered in `organization_usage`.

## 7. Open items needing a live Brevo account

Exact `messageVersions` size limits, `scheduledAt` support and window, sender/domain endpoint payloads, marketing endpoint rate limits, webhook retry policy, and how the bearer token arrives in the `Authorization` header (test delivery).
