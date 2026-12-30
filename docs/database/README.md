# CampTam database design (PostgreSQL)

Multi-tenant campaign platform; Brevo first, provider-independent core. Everything here is tested on PostgreSQL 16 (`sql/verify.sh`: 12 checks, including 8 parallel workers x 50 inserts producing 400 distinct, gap-free codes).

* Brevo research: [`../brevo-integration.md`](../brevo-integration.md)
* Scripts (run in order): `sql/001` … `sql/006`; `007` optional; `008` samples (rolls back); `verify.sh`
* ERD source: [`erd.mmd`](erd.mmd) (also below)

## 1. Migration execution order

| # | File | Contents | Notes |
|---|---|---|---|
| 1 | `001_code_sequences_and_helpers.sql` | `system_code_sequences`, `generate_unique_code()`, audit / no-delete / immutability trigger functions | must be first |
| 2 | `002_tables.sql` | the 30 other tables in dependency order, PKs, FKs, UNIQUE, CHECKs | |
| 3 | `003_indexes.sql` | partial unique indexes (active rows) + FK/search indexes | after tables |
| 4 | `004_triggers.sql` | attaches unique_code, audit, no-delete, append-only, template versioning | |
| 5 | `005_seed_master_data.sql` | 31 code sequences, 5 providers, 4 roles, 18 permissions, role matrix, 2 placeholder plans | idempotent; **before any business insert** |
| 6 | `006_views.sql` | current consent, sendable contacts, credential-free connections | |
| 7 | `007_rls_optional.sql` | tenant Row Level Security | optional, not applied by default |
| – | `008_samples.sql` | sample inserts/selects, `ROLLBACK` at end | dev only |

Dependency order of creation inside 002: users → organizations → organization_members → email_providers → organization_provider_connections → email_sender_identities → contacts … → email_templates → email_template_versions → campaigns → campaign_schedules → campaign_batches → campaign_recipients → email_messages → email_events → provider_webhook_events → email_suppressions → statistics → billing → system roles/permissions.

## 2. How the mandatory standards are implemented

| Standard | Implementation |
|---|---|
| BIGINT identity PK | `id BIGINT GENERATED ALWAYS AS IDENTITY` on all 32 tables; no UUIDs |
| Central unique codes | `BEFORE INSERT` trigger on each core table calls `generate_unique_code(<table>)`; the value a client sends is **overwritten**, so codes cannot be forged or generated per table. `unique_code VARCHAR(30) NOT NULL UNIQUE` (full UNIQUE: codes are never reused, even for soft-deleted rows). |
| `generate_unique_code` | single `UPDATE … RETURNING` on the sequence row = atomic + row-locked; concurrent inserts queue and get distinct numbers. Runs in the caller's transaction, so a rolled-back insert also rolls back its number (no committed code is ever reused; sequences are never reset by soft delete). Missing config raises `P0002` with a clear message. `LPAD` would truncate once a number outgrows `number_length`, so it only pads. |
| Used sequence protection | trigger forbids delete / soft-delete / rename / re-prefix / rewind / shortening once `current_number > 0` |
| Audit + soft delete (7 columns) | exactly as specified on every table. Trusted values: triggers set `created_by/modified_by/deleted_by` from `app.current_user_id` (backend runs `SELECT set_config('app.current_user_id', '<id>', true)` once per transaction), stamp the dates with `NOW()`, make `created_*` immutable and ignore anything the client sends. A `CHECK` ties `is_deleted` to `deleted_date`. |
| No physical deletion | `BEFORE DELETE` trigger on every table raises; purge under an approved retention policy needs a DBA to disable it deliberately |
| Consent & unsubscribe history | `contact_consent` and `email_events` are append-only (UPDATE blocked); suppressions are lifted by soft delete, never removed |
| FKs on BIGINT ids | yes; never codes |
| Tenant isolation | every org-owned table has `organization_id`; children reference parents with **composite FKs** `(organization_id, parent_id)`, so a row cannot point at another tenant's parent (verified). Optional RLS in `007`. Campaign sender must belong to the same connection. |
| Partial unique indexes | all business uniqueness is `WHERE NOT is_deleted` (email per org, one default connection/sender per org, one live subscription per org, …) |
| Idempotent webhooks | `UNIQUE(provider_connection_id, provider_event_id)` + `ON CONFLICT DO NOTHING`; events dedupe on `(email_message_id, provider_event_id)` |
| Secrets | `credentials_encrypted` holds an app-layer encrypted envelope only; the credential-free view `v_provider_connections_safe` is what the API reads |
| CHECK constraints | every status/enum column, counters ≥ 0, date ordering, `processed ≤ total`, etc. |

## 3. Decisions and deviations that need approval

Nothing in the mandatory standards was simplified. The following are **additions or interpretations** — please confirm or reject each.

1. **Stack — decided: NestJS + Mantine.** The brief names Express + Material UI; the repository already uses NestJS 11 (Prisma 7) and Mantine 9. Nothing was changed. Recommendation: keep NestJS/Mantine (the adapter layer maps naturally to Nest providers). The brief's other items (PostgreSQL, React + Vite, Prisma) match.
2. **Prisma vs raw SQL — decided.** The scripts rely on triggers, partial/expression indexes and composite FKs that Prisma's schema language cannot express, so the schema is SQL-first: `backend/prisma/migrations/20261230180000_foundation` is 001–006 concatenated, and `schema.prisma` is pulled from it (camelCase models) only for the typed client. The old test-only baseline was replaced (approved: the previous database was test data).
3. **Audit column names.** Used the brief's `created_date / modified_date / deleted_date`, not the general guideline's `created_at / updated_at`.
4. **Extra table `system_code_sequences`** is the 32nd table (the brief's 31 + the registry itself); it has no `unique_code`.
5. **Extra columns** (each justified, all nullable/defaulted):
   * `organization_provider_connections.provider_config JSONB` — non-secret provider options (webhook auth mode, region).
   * `email_sender_identities.provider_sender_id` — provider's sender id.
   * `email_template_versions.subject` — a snapshot without the subject is incomplete.
   * `campaigns.email_template_version_id` — freezes the exact content that was sent.
   * `campaign_recipients.campaign_batch_id` — links a recipient to its batch.
   * `email_events.event_subtype` (hard/soft/invalid…) — needed to decide suppression.
   * `provider_webhook_events.verification_method, signature_verified, processing_attempts, error_message`.
   * `subscription_plans.currency` (default `INR`; money needs a currency – confirm).
6. **Brevo does not sign webhooks** (see research). "Verify signatures where supported" is implemented as bearer token / secret header / IP allowlist, recorded per event. Provider event ids are synthesised for Brevo.
7. **Send campaigns via the transactional API**, not Brevo's campaign API (rationale in the research doc).
8. **Spec gaps I did not fill (no tables added without approval):** CSV/Excel import tracking (suggest `contact_import_jobs` + `contact_import_rows`), saved dynamic segments (suggest `contact_segments`; today segmentation = JSONB `custom_fields` + tags + lists + country queries), unsubscribe token storage, campaign A/B variants, and an audit-history table of field changes. Say which you want in phase 1.
9. **Seeded plans are placeholders** (Free/Starter, zero price) — real pricing needed.
10. **`organization_members.role`** is a CHECK (owner/admin/manager/member) as the brief says; `system_roles` / `role_permissions` hold the permission matrix by the same names but are not FK-linked, to avoid circularity. Alternative: FK the column to `system_roles.role_name`.
11. **`users.password_changed_at` was added** (tokens issued before a password change are revoked). **Audit actor columns have no FK to `users`** (system/bootstrap/webhook writes legitimately have no user, and 32×3 FKs would slow writes). Backend sets the actor; NULL = system.
12. **Subscription `start_date`/`end_date` are `TIMESTAMPTZ`** (rule 9 over the word "date"); `statistic_date` is a `DATE` (a calendar day).
13. **Growth note:** `email_events` and `provider_webhook_events` will be the largest tables; plan monthly range partitioning (needs the partition key in the PK) and payload retention when volume justifies it.

## 4. Entity relationship diagram

Every org-owned table also has `organization_id` (composite FK to its parent).

```mermaid
erDiagram
    campaign_batches ||--o{ campaign_recipients : "campaign_batch_id"
    campaign_recipients ||--o{ email_messages : "campaign_recipient_id"
    campaigns ||--o{ campaign_batches : "campaign_id"
    campaigns ||--o{ campaign_daily_statistics : "campaign_id"
    campaigns ||--o{ campaign_recipients : "campaign_id"
    campaigns ||--o{ campaign_schedules : "campaign_id"
    campaigns ||--o{ campaign_statistics : "campaign_id"
    campaigns ||--o{ email_messages : "campaign_id"
    contact_lists ||--o{ contact_list_members : "contact_list_id"
    contact_tags ||--o{ contact_tag_mappings : "tag_id"
    contacts ||--o{ campaign_recipients : "contact_id"
    contacts ||--o{ contact_consent : "contact_id"
    contacts ||--o{ contact_list_members : "contact_id"
    contacts ||--o{ contact_suppressions : "contact_id"
    contacts ||--o{ contact_tag_mappings : "contact_id"
    email_messages ||--o{ email_events : "email_message_id"
    email_providers ||--o{ organization_provider_connections : "provider_id"
    email_sender_identities ||--o{ campaigns : "provider_connection_id,sender_identity_id"
    email_template_versions ||--o{ campaigns : "email_template_version_id"
    email_templates ||--o{ campaigns : "email_template_id"
    email_templates ||--o{ email_template_versions : "email_template_id"
    organization_provider_connections ||--o{ campaigns : "provider_connection_id"
    organization_provider_connections ||--o{ email_messages : "provider_connection_id"
    organization_provider_connections ||--o{ email_sender_identities : "provider_connection_id"
    organization_provider_connections ||--o{ organization_usage : "provider_connection_id"
    organization_provider_connections ||--o{ provider_webhook_events : "provider_connection_id"
    organizations ||--o{ campaign_batches : "tenant"
    organizations ||--o{ campaign_daily_statistics : "tenant"
    organizations ||--o{ campaign_recipients : "tenant"
    organizations ||--o{ campaign_schedules : "tenant"
    organizations ||--o{ campaign_statistics : "tenant"
    organizations ||--o{ campaigns : "organization_id"
    organizations ||--o{ contact_consent : "tenant"
    organizations ||--o{ contact_list_members : "tenant"
    organizations ||--o{ contact_lists : "organization_id"
    organizations ||--o{ contact_suppressions : "tenant"
    organizations ||--o{ contact_tag_mappings : "tenant"
    organizations ||--o{ contact_tags : "organization_id"
    organizations ||--o{ contacts : "organization_id"
    organizations ||--o{ email_events : "tenant"
    organizations ||--o{ email_messages : "tenant"
    organizations ||--o{ email_sender_identities : "tenant"
    organizations ||--o{ email_suppressions : "organization_id"
    organizations ||--o{ email_template_versions : "tenant"
    organizations ||--o{ email_templates : "organization_id"
    organizations ||--o{ organization_members : "organization_id"
    organizations ||--o{ organization_provider_connections : "organization_id"
    organizations ||--o{ organization_subscriptions : "organization_id"
    organizations ||--o{ organization_usage : "organization_id"
    organizations ||--o{ provider_webhook_events : "tenant"
    subscription_plans ||--o{ organization_subscriptions : "subscription_plan_id"
    system_permissions ||--o{ role_permissions : "permission_id"
    system_roles ||--o{ role_permissions : "role_id"
    users ||--o{ organization_members : "user_id"
    campaign_batches {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
        bigint campaign_id FK
    }
    campaign_daily_statistics {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
        bigint campaign_id FK
    }
    campaign_recipients {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
        bigint campaign_id FK
        bigint campaign_batch_id FK
        bigint contact_id FK
    }
    campaign_schedules {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
        bigint campaign_id FK
    }
    campaign_statistics {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
        bigint campaign_id FK
    }
    campaigns {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
        bigint email_template_id FK
        bigint email_template_version_id FK
        bigint provider_connection_id FK
        bigint sender_identity_id FK
    }
    contact_consent {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
        bigint contact_id FK
    }
    contact_list_members {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
        bigint contact_list_id FK
        bigint contact_id FK
    }
    contact_lists {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
    }
    contact_suppressions {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
        bigint contact_id FK
    }
    contact_tag_mappings {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
        bigint contact_id FK
        bigint tag_id FK
    }
    contact_tags {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
    }
    contacts {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
    }
    email_events {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
        bigint email_message_id FK
    }
    email_messages {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
        bigint campaign_id FK
        bigint campaign_recipient_id FK
        bigint provider_connection_id FK
    }
    email_providers {
        bigint id PK
        varchar unique_code UK
    }
    email_sender_identities {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
        bigint provider_connection_id FK
    }
    email_suppressions {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
    }
    email_template_versions {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
        bigint email_template_id FK
    }
    email_templates {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
    }
    organization_members {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
        bigint user_id FK
    }
    organization_provider_connections {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
        bigint provider_id FK
    }
    organization_subscriptions {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
        bigint subscription_plan_id FK
    }
    organization_usage {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
        bigint provider_connection_id FK
    }
    organizations {
        bigint id PK
        varchar unique_code UK
    }
    provider_webhook_events {
        bigint id PK
        varchar unique_code UK
        bigint organization_id FK
        bigint provider_connection_id FK
    }
    role_permissions {
        bigint id PK
        varchar unique_code UK
        bigint role_id FK
        bigint permission_id FK
    }
    subscription_plans {
        bigint id PK
        varchar unique_code UK
    }
    system_code_sequences {
        bigint id PK
    }
    system_permissions {
        bigint id PK
        varchar unique_code UK
    }
    system_roles {
        bigint id PK
        varchar unique_code UK
    }
    users {
        bigint id PK
        varchar unique_code UK
    }
```

## 5. Table-by-table explanation

Classification: **M** master/config, **T** transaction, **C** child, **J** junction, **H** append-only history. "Org" = carries `organization_id`.

| # | Table (code) | Class | Purpose and key relationships |
|---|---|---|---|
| 0 | `system_code_sequences` | M | Registry of `entity_name → prefix, current_number, number_length`; locked/incremented by `generate_unique_code`. |
| 1 | `users` (USER) | M | Login accounts. Unique email among active rows (case-insensitive). Hash only; `account_status` pending/active/suspended/disabled. |
| 2 | `organizations` (ORG) | M | Tenant root. Unique active `slug`. |
| 3 | `organization_members` (MEM) | J | users ↔ organizations with role (owner/admin/manager/member) and status. Partial unique prevents duplicate active membership. |
| 4 | `email_providers` (PROV) | M | Provider catalogue: brevo (active); resend, amazon_ses, mailgun, sendgrid (planned). |
| 5 | `organization_provider_connections` (CONN) | C Org | An org's connection to a provider. Mode platform_managed / customer_owned; encrypted credentials; non-secret `provider_config`; one default per org (partial unique). Anchor for senders, campaigns, messages, webhooks, usage. |
| 6 | `email_sender_identities` (SEND) | C Org | From-name/address per connection with verification status; one default per org; unique address per connection. |
| 7 | `contacts` (CONT) | T Org | People to email. Unique active email per org (duplicate detection for imports); `custom_fields` JSONB (GIN-indexed) for segmentation. |
| 8 | `contact_lists` (CLST) | T Org | Named lists, unique active name per org. |
| 9 | `contact_list_members` (CLMB) | J Org | contact ↔ list; one active membership; leaving = soft delete. |
| 10 | `contact_tags` (TAG) | M Org | Tag catalogue per org. |
| 11 | `contact_tag_mappings` (CTAG) | J Org | contact ↔ tag. |
| 12 | `contact_consent` (CONS) | H Org | Append-only consent history per contact+channel (granted/withdrawn…), source, IP, evidence JSONB. Latest row = current (`v_contact_current_consent`). |
| 13 | `contact_suppressions` (SUPP) | T Org | Per-contact suppression (unsubscribed, hard_bounce, spam_complaint, manual, invalid) per channel. |
| 14 | `email_templates` (TEMP) | T Org | Reusable templates (HTML + text); edits auto-snapshot into versions. |
| 15 | `email_template_versions` (TVRS) | H Org | Immutable numbered snapshots (content cannot be edited). |
| 16 | `campaigns` (CAMP) | T Org | Campaign definition + status machine; references template (and frozen version), connection and sender (same connection enforced); must be fully configured before leaving draft/cancelled. |
| 17 | `campaign_recipients` (CRCP) | C Org | One row per contact per campaign (unique active) with snapshot email, status and tracking timestamps; optional batch. |
| 18 | `campaign_schedules` (CSCH) | C Org | Schedule with timezone; at most one pending per campaign. |
| 19 | `campaign_batches` (BATC) | C Org | Send batches with counters (`failed ≤ processed ≤ total`). |
| 20 | `email_messages` (EMSG) | T Org | One actual message handed to a provider, `provider_message_id` unique per connection; campaign links optional (future one-off mail). |
| 21 | `email_events` (EEVT) | H Org | Normalised delivery/engagement events (sent…unsubscribed + deferred/blocked/failed), idempotent per message + provider event id. |
| 22 | `provider_webhook_events` (PWEV) | H Org | Raw inbound webhooks: payload, verification result, processing state; idempotent per connection + event id. |
| 23 | `email_suppressions` (ESUP) | T Org | Address-level suppression independent of contact rows (bounces, complaints, unsubscribes, imports). |
| 24 | `campaign_statistics` (CSTA) | T Org | One aggregate row per campaign (recomputed from events). |
| 25 | `campaign_daily_statistics` (CDST) | T Org | Per-campaign per-day counters; unique `(campaign_id, statistic_date)` among active rows. |
| 26 | `subscription_plans` (PLAN) | M | Global plans: prices, limits (NULL = unlimited), `features` JSONB. |
| 27 | `organization_subscriptions` (SUBS) | T Org | Org ↔ plan; at most one live (trialing/active/past_due) per org. |
| 28 | `organization_usage` (USAG) | T Org | Metered usage per period, optionally per connection; unique per period/type. |
| 29 | `system_roles` (ROLE) | M | Role catalogue (seeded owner/admin/manager/member). |
| 30 | `system_permissions` (PERM) | M | Permission catalogue (`area.action` codes). |
| 31 | `role_permissions` (RPER) | J | Role ↔ permission matrix (seeded). |

## 6. Rules for the backend (so the guarantees hold)

1. Open one transaction per request/job; first statement `SELECT set_config('app.current_user_id', '<id>', true);` (and `app.current_organization_id` if RLS is enabled). Insert the business row and related rows in the same transaction.
2. Never send `unique_code` or audit columns from the frontend; they are ignored by the database anyway.
3. Every query filters `organization_id = :orgId AND is_deleted = FALSE`.
4. Credentials: encrypt in the service layer, read only through `v_provider_connections_safe` except inside the adapter that must decrypt.
5. Soft delete = `UPDATE … SET is_deleted = TRUE`; a parent is soft-deleted together with its children in one transaction (FKs are `RESTRICT`, nothing cascades).
