-- =============================================================================
-- 002  Tables (31 incl. system_code_sequences created in 001; 30 here)
-- Every table: BIGINT identity PK, seven audit/soft-delete columns, and (core
-- tables) unique_code filled by trigger via generate_unique_code().
-- Foreign keys use BIGINT ids only. Org-owned tables carry organization_id and
-- reference their parents with COMPOSITE FKs (organization_id, parent_id) so a
-- row can never point at another tenant's parent (rules 6, 15, 16).
-- Indexes are in 003_indexes.sql, triggers in 004_triggers.sql.
-- =============================================================================

-- ======================= MODULE A : AUTHENTICATION =========================
CREATE TABLE users (                                                   -- 1
    id               BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    first_name       VARCHAR(100) NOT NULL,
    last_name        VARCHAR(100),
    email            VARCHAR(320) NOT NULL,
    password_hash    VARCHAR(255) NOT NULL,           -- argon2id/bcrypt hash only
    profile_image    VARCHAR(500),
    email_verified   BOOLEAN      NOT NULL DEFAULT FALSE,
    account_status   VARCHAR(20)  NOT NULL DEFAULT 'pending',
    last_login_at    TIMESTAMPTZ,
    password_changed_at TIMESTAMPTZ,                 -- tokens issued before this are rejected
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_users_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_users PRIMARY KEY (id),
    CONSTRAINT uq_users_unique_code UNIQUE (unique_code),
    CONSTRAINT chk_users_email_format CHECK (position('@' IN email) > 1),
    CONSTRAINT chk_users_account_status CHECK (account_status IN ('pending','active','suspended','disabled'))
);

-- ======================= MODULE B : ORGANISATIONS ==========================
CREATE TABLE organizations (                                           -- 2
    id               BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    name             VARCHAR(200) NOT NULL,
    slug             VARCHAR(100) NOT NULL,
    industry         VARCHAR(100),
    website          VARCHAR(500),
    country          VARCHAR(100),
    timezone         VARCHAR(64)  NOT NULL DEFAULT 'UTC',
    status           VARCHAR(20)  NOT NULL DEFAULT 'active',
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_organizations_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_organizations PRIMARY KEY (id),
    CONSTRAINT uq_organizations_unique_code UNIQUE (unique_code),
    CONSTRAINT chk_organizations_slug CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    CONSTRAINT chk_organizations_status CHECK (status IN ('active','suspended','closed'))
);

CREATE TABLE organization_members (                                    -- 3
    id               BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id  BIGINT NOT NULL,
    user_id          BIGINT NOT NULL,
    role             VARCHAR(20) NOT NULL DEFAULT 'member',
    status           VARCHAR(20) NOT NULL DEFAULT 'active',
    joined_at        TIMESTAMPTZ,
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_organization_members_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_organization_members PRIMARY KEY (id),
    CONSTRAINT uq_organization_members_unique_code UNIQUE (unique_code),
    CONSTRAINT fk_organization_members_organization FOREIGN KEY (organization_id) REFERENCES organizations (id),
    CONSTRAINT fk_organization_members_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT chk_organization_members_role CHECK (role IN ('owner','admin','manager','member')),
    CONSTRAINT chk_organization_members_status CHECK (status IN ('invited','active','suspended','removed'))
);

-- ======================= MODULE C : EMAIL PROVIDERS ========================
CREATE TABLE email_providers (                                         -- 4
    id               BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    provider_code    VARCHAR(50)  NOT NULL,
    provider_name    VARCHAR(100) NOT NULL,
    provider_type    VARCHAR(30)  NOT NULL DEFAULT 'email',
    api_supported    BOOLEAN NOT NULL DEFAULT TRUE,
    smtp_supported   BOOLEAN NOT NULL DEFAULT FALSE,
    status           VARCHAR(20)  NOT NULL DEFAULT 'planned',
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_email_providers_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_email_providers PRIMARY KEY (id),
    CONSTRAINT uq_email_providers_unique_code UNIQUE (unique_code),
    CONSTRAINT chk_email_providers_code CHECK (provider_code ~ '^[a-z][a-z0-9_]*$'),
    CONSTRAINT chk_email_providers_type CHECK (provider_type IN ('email','sms','whatsapp','social')),
    CONSTRAINT chk_email_providers_status CHECK (status IN ('active','planned','deprecated','disabled')),
    CONSTRAINT chk_email_providers_transport CHECK (api_supported OR smtp_supported)
);

CREATE TABLE organization_provider_connections (                       -- 5
    id                    BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id       BIGINT NOT NULL,
    provider_id           BIGINT NOT NULL,
    connection_name       VARCHAR(150) NOT NULL,
    connection_mode       VARCHAR(30)  NOT NULL DEFAULT 'customer_owned',
    credentials_encrypted TEXT,                  -- app-layer AES-256-GCM envelope; NEVER returned by any API/DTO
    provider_config       JSONB NOT NULL DEFAULT '{}'::jsonb,  -- NON-secret, provider-specific (webhook auth mode, region...)
    is_default            BOOLEAN NOT NULL DEFAULT FALSE,
    connection_status     VARCHAR(20) NOT NULL DEFAULT 'pending',
    verified_at           TIMESTAMPTZ,
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_organization_provider_connections_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_organization_provider_connections PRIMARY KEY (id),
    CONSTRAINT uq_organization_provider_connections_unique_code UNIQUE (unique_code),
    CONSTRAINT uq_organization_provider_connections_org_id UNIQUE (organization_id, id),
    CONSTRAINT fk_opc_organization FOREIGN KEY (organization_id) REFERENCES organizations (id),
    CONSTRAINT fk_opc_provider FOREIGN KEY (provider_id) REFERENCES email_providers (id),
    CONSTRAINT chk_opc_mode CHECK (connection_mode IN ('platform_managed','customer_owned')),
    CONSTRAINT chk_opc_status CHECK (connection_status IN ('pending','verified','failed','disabled')),
    -- platform_managed uses the platform's own secret (held outside this row)
    CONSTRAINT chk_opc_credentials CHECK (connection_mode = 'platform_managed' OR credentials_encrypted IS NOT NULL),
    CONSTRAINT chk_opc_default_requires_usable CHECK (NOT is_default OR connection_status <> 'disabled')
);

CREATE TABLE email_sender_identities (                                 -- 6
    id                    BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id       BIGINT NOT NULL,
    provider_connection_id BIGINT NOT NULL,
    sender_name           VARCHAR(150) NOT NULL,
    sender_email          VARCHAR(320) NOT NULL,
    reply_to_email        VARCHAR(320),
    domain                VARCHAR(255),
    provider_sender_id    VARCHAR(100),          -- id of the sender at the provider (e.g. Brevo sender id)
    verification_status   VARCHAR(20) NOT NULL DEFAULT 'unverified',
    is_default            BOOLEAN NOT NULL DEFAULT FALSE,
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_email_sender_identities_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_email_sender_identities PRIMARY KEY (id),
    CONSTRAINT uq_email_sender_identities_unique_code UNIQUE (unique_code),
    CONSTRAINT uq_email_sender_identities_org_id UNIQUE (organization_id, id),
    CONSTRAINT uq_email_sender_identities_org_id_conn UNIQUE (organization_id, id, provider_connection_id),
    CONSTRAINT fk_esi_connection FOREIGN KEY (organization_id, provider_connection_id)
        REFERENCES organization_provider_connections (organization_id, id),
    CONSTRAINT chk_esi_sender_email CHECK (position('@' IN sender_email) > 1),
    CONSTRAINT chk_esi_verification CHECK (verification_status IN ('unverified','pending','verified','failed'))
);

-- ======================= CONTACTS ==========================================
CREATE TABLE contacts (                                                -- 7
    id               BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id  BIGINT NOT NULL,
    first_name       VARCHAR(100),
    last_name        VARCHAR(100),
    email            VARCHAR(320) NOT NULL,
    phone_number     VARCHAR(30),
    company_name     VARCHAR(200),
    job_title        VARCHAR(150),
    country          VARCHAR(100),
    contact_status   VARCHAR(20) NOT NULL DEFAULT 'subscribed',
    custom_fields    JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_contacts_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_contacts PRIMARY KEY (id),
    CONSTRAINT uq_contacts_unique_code UNIQUE (unique_code),
    CONSTRAINT uq_contacts_org_id UNIQUE (organization_id, id),
    CONSTRAINT fk_contacts_organization FOREIGN KEY (organization_id) REFERENCES organizations (id),
    CONSTRAINT chk_contacts_email CHECK (position('@' IN email) > 1),
    CONSTRAINT chk_contacts_status CHECK (contact_status IN ('pending','subscribed','unsubscribed','bounced','complained','blocked')),
    CONSTRAINT chk_contacts_custom_fields CHECK (jsonb_typeof(custom_fields) = 'object')
);

CREATE TABLE contact_lists (                                           -- 8
    id               BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id  BIGINT NOT NULL,
    list_name        VARCHAR(150) NOT NULL,
    description      TEXT,
    status           VARCHAR(20) NOT NULL DEFAULT 'active',
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_contact_lists_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_contact_lists PRIMARY KEY (id),
    CONSTRAINT uq_contact_lists_unique_code UNIQUE (unique_code),
    CONSTRAINT uq_contact_lists_org_id UNIQUE (organization_id, id),
    CONSTRAINT fk_contact_lists_organization FOREIGN KEY (organization_id) REFERENCES organizations (id),
    CONSTRAINT chk_contact_lists_status CHECK (status IN ('active','archived'))
);

CREATE TABLE contact_list_members (                                    -- 9
    id               BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id  BIGINT NOT NULL,
    contact_list_id  BIGINT NOT NULL,
    contact_id       BIGINT NOT NULL,
    subscribed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_contact_list_members_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_contact_list_members PRIMARY KEY (id),
    CONSTRAINT uq_contact_list_members_unique_code UNIQUE (unique_code),
    CONSTRAINT fk_clm_list FOREIGN KEY (organization_id, contact_list_id) REFERENCES contact_lists (organization_id, id),
    CONSTRAINT fk_clm_contact FOREIGN KEY (organization_id, contact_id) REFERENCES contacts (organization_id, id)
);

CREATE TABLE contact_tags (                                            -- 10
    id               BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id  BIGINT NOT NULL,
    tag_name         VARCHAR(100) NOT NULL,
    description      TEXT,
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_contact_tags_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_contact_tags PRIMARY KEY (id),
    CONSTRAINT uq_contact_tags_unique_code UNIQUE (unique_code),
    CONSTRAINT uq_contact_tags_org_id UNIQUE (organization_id, id),
    CONSTRAINT fk_contact_tags_organization FOREIGN KEY (organization_id) REFERENCES organizations (id)
);

CREATE TABLE contact_tag_mappings (                                    -- 11
    id               BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id  BIGINT NOT NULL,
    contact_id       BIGINT NOT NULL,
    tag_id           BIGINT NOT NULL,
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_contact_tag_mappings_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_contact_tag_mappings PRIMARY KEY (id),
    CONSTRAINT uq_contact_tag_mappings_unique_code UNIQUE (unique_code),
    CONSTRAINT fk_ctm_contact FOREIGN KEY (organization_id, contact_id) REFERENCES contacts (organization_id, id),
    CONSTRAINT fk_ctm_tag FOREIGN KEY (organization_id, tag_id) REFERENCES contact_tags (organization_id, id)
);

CREATE TABLE contact_consent (                                         -- 12  (append-only history)
    id                BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id   BIGINT NOT NULL,
    contact_id        BIGINT NOT NULL,
    channel           VARCHAR(20) NOT NULL DEFAULT 'email',
    consent_status    VARCHAR(20) NOT NULL,
    consent_source    VARCHAR(100),
    consent_timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ip_address        INET,
    evidence          JSONB,
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_contact_consent_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_contact_consent PRIMARY KEY (id),
    CONSTRAINT uq_contact_consent_unique_code UNIQUE (unique_code),
    CONSTRAINT fk_consent_contact FOREIGN KEY (organization_id, contact_id) REFERENCES contacts (organization_id, id),
    CONSTRAINT chk_consent_channel CHECK (channel IN ('email','sms','whatsapp','social')),
    CONSTRAINT chk_consent_status CHECK (consent_status IN ('pending','granted','withdrawn','denied'))
);

CREATE TABLE contact_suppressions (                                    -- 13
    id               BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id  BIGINT NOT NULL,
    contact_id       BIGINT NOT NULL,
    channel          VARCHAR(20) NOT NULL DEFAULT 'email',
    suppression_type VARCHAR(30) NOT NULL,
    reason           TEXT,
    suppressed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_contact_suppressions_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_contact_suppressions PRIMARY KEY (id),
    CONSTRAINT uq_contact_suppressions_unique_code UNIQUE (unique_code),
    CONSTRAINT fk_csup_contact FOREIGN KEY (organization_id, contact_id) REFERENCES contacts (organization_id, id),
    CONSTRAINT chk_csup_channel CHECK (channel IN ('email','sms','whatsapp','social')),
    CONSTRAINT chk_csup_type CHECK (suppression_type IN ('unsubscribed','hard_bounce','spam_complaint','manual','invalid'))
);

-- ======================= TEMPLATES =========================================
CREATE TABLE email_templates (                                         -- 14
    id                 BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id    BIGINT NOT NULL,
    template_name      VARCHAR(200) NOT NULL,
    subject            VARCHAR(998),
    html_content       TEXT NOT NULL DEFAULT '',
    plain_text_content TEXT,
    category           VARCHAR(30) NOT NULL DEFAULT 'marketing',
    status             VARCHAR(20) NOT NULL DEFAULT 'draft',
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_email_templates_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_email_templates PRIMARY KEY (id),
    CONSTRAINT uq_email_templates_unique_code UNIQUE (unique_code),
    CONSTRAINT uq_email_templates_org_id UNIQUE (organization_id, id),
    CONSTRAINT fk_email_templates_organization FOREIGN KEY (organization_id) REFERENCES organizations (id),
    CONSTRAINT chk_email_templates_category CHECK (category IN ('marketing','newsletter','promotional','announcement','transactional','other')),
    CONSTRAINT chk_email_templates_status CHECK (status IN ('draft','active','archived'))
);

CREATE TABLE email_template_versions (                                 -- 15  (immutable snapshots)
    id                 BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id    BIGINT NOT NULL,
    email_template_id  BIGINT NOT NULL,
    version_number     INT NOT NULL,
    subject            VARCHAR(998),
    html_content       TEXT NOT NULL,
    plain_text_content TEXT,
    change_description VARCHAR(500),
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_email_template_versions_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_email_template_versions PRIMARY KEY (id),
    CONSTRAINT uq_email_template_versions_unique_code UNIQUE (unique_code),
    CONSTRAINT uq_email_template_versions_org_id UNIQUE (organization_id, id),
    -- plain UNIQUE: a version number is never reused even if a version is soft-deleted
    CONSTRAINT uq_email_template_versions_number UNIQUE (email_template_id, version_number),
    CONSTRAINT fk_etv_template FOREIGN KEY (organization_id, email_template_id) REFERENCES email_templates (organization_id, id),
    CONSTRAINT chk_etv_version CHECK (version_number >= 1)
);

-- ======================= CAMPAIGNS =========================================
CREATE TABLE campaigns (                                               -- 16
    id                         BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id            BIGINT NOT NULL,
    campaign_name              VARCHAR(200) NOT NULL,
    campaign_type              VARCHAR(30) NOT NULL DEFAULT 'regular',
    channel                    VARCHAR(20) NOT NULL DEFAULT 'email',
    email_template_id          BIGINT,
    email_template_version_id  BIGINT,       -- frozen content actually sent (set when queued)
    provider_connection_id     BIGINT,
    sender_identity_id         BIGINT,
    subject                    VARCHAR(998),
    preview_text               VARCHAR(255),
    campaign_status            VARCHAR(20) NOT NULL DEFAULT 'draft',
    scheduled_at               TIMESTAMPTZ,
    started_at                 TIMESTAMPTZ,
    completed_at               TIMESTAMPTZ,
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_campaigns_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_campaigns PRIMARY KEY (id),
    CONSTRAINT uq_campaigns_unique_code UNIQUE (unique_code),
    CONSTRAINT uq_campaigns_org_id UNIQUE (organization_id, id),
    CONSTRAINT fk_campaigns_organization FOREIGN KEY (organization_id) REFERENCES organizations (id),
    CONSTRAINT fk_campaigns_template FOREIGN KEY (organization_id, email_template_id) REFERENCES email_templates (organization_id, id),
    CONSTRAINT fk_campaigns_template_version FOREIGN KEY (organization_id, email_template_version_id) REFERENCES email_template_versions (organization_id, id),
    CONSTRAINT fk_campaigns_connection FOREIGN KEY (organization_id, provider_connection_id) REFERENCES organization_provider_connections (organization_id, id),
    -- sender must belong to the SAME connection and organisation
    CONSTRAINT fk_campaigns_sender FOREIGN KEY (organization_id, sender_identity_id, provider_connection_id)
        REFERENCES email_sender_identities (organization_id, id, provider_connection_id),
    CONSTRAINT chk_campaigns_sender_needs_connection CHECK (sender_identity_id IS NULL OR provider_connection_id IS NOT NULL),
    CONSTRAINT chk_campaigns_type CHECK (campaign_type IN ('regular','ab_test','automated')),
    CONSTRAINT chk_campaigns_channel CHECK (channel IN ('email','sms','whatsapp','social')),
    CONSTRAINT chk_campaigns_status CHECK (campaign_status IN ('draft','scheduled','queued','processing','paused','completed','failed','cancelled')),
    CONSTRAINT chk_campaigns_dates CHECK (completed_at IS NULL OR started_at IS NULL OR completed_at >= started_at),
    CONSTRAINT chk_campaigns_scheduled CHECK (campaign_status <> 'scheduled' OR scheduled_at IS NOT NULL),
    -- an email campaign can only leave draft/cancelled once it is fully configured
    CONSTRAINT chk_campaigns_ready CHECK (
        channel <> 'email'
        OR campaign_status IN ('draft','cancelled')
        OR (provider_connection_id IS NOT NULL AND sender_identity_id IS NOT NULL AND subject IS NOT NULL
            AND email_template_id IS NOT NULL))
);

CREATE TABLE campaign_schedules (                                      -- 18 (created before batches/recipients for FK order of batch is irrelevant)
    id               BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id  BIGINT NOT NULL,
    campaign_id      BIGINT NOT NULL,
    scheduled_at     TIMESTAMPTZ NOT NULL,
    timezone         VARCHAR(64) NOT NULL DEFAULT 'UTC',
    schedule_status  VARCHAR(20) NOT NULL DEFAULT 'pending',
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_campaign_schedules_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_campaign_schedules PRIMARY KEY (id),
    CONSTRAINT uq_campaign_schedules_unique_code UNIQUE (unique_code),
    CONSTRAINT fk_cs_campaign FOREIGN KEY (organization_id, campaign_id) REFERENCES campaigns (organization_id, id),
    CONSTRAINT chk_cs_status CHECK (schedule_status IN ('pending','triggered','cancelled','failed'))
);

CREATE TABLE campaign_batches (                                        -- 19
    id               BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id  BIGINT NOT NULL,
    campaign_id      BIGINT NOT NULL,
    batch_number     INT NOT NULL,
    total_recipients INT NOT NULL DEFAULT 0,
    processed_count  INT NOT NULL DEFAULT 0,   -- attempted (includes failed)
    failed_count     INT NOT NULL DEFAULT 0,
    batch_status     VARCHAR(20) NOT NULL DEFAULT 'pending',
    started_at       TIMESTAMPTZ,
    completed_at     TIMESTAMPTZ,
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_campaign_batches_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_campaign_batches PRIMARY KEY (id),
    CONSTRAINT uq_campaign_batches_unique_code UNIQUE (unique_code),
    CONSTRAINT uq_campaign_batches_org_id UNIQUE (organization_id, id),
    CONSTRAINT fk_cb_campaign FOREIGN KEY (organization_id, campaign_id) REFERENCES campaigns (organization_id, id),
    CONSTRAINT chk_cb_number CHECK (batch_number >= 1),
    CONSTRAINT chk_cb_counts CHECK (total_recipients >= 0 AND processed_count >= 0 AND failed_count >= 0
                                    AND failed_count <= processed_count AND processed_count <= total_recipients),
    CONSTRAINT chk_cb_status CHECK (batch_status IN ('pending','processing','completed','failed','cancelled')),
    CONSTRAINT chk_cb_dates CHECK (completed_at IS NULL OR started_at IS NULL OR completed_at >= started_at)
);

CREATE TABLE campaign_recipients (                                     -- 17
    id                   BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id      BIGINT NOT NULL,
    campaign_id          BIGINT NOT NULL,
    campaign_batch_id    BIGINT,
    contact_id           BIGINT NOT NULL,
    recipient_email      VARCHAR(320) NOT NULL,     -- snapshot at send time
    recipient_status     VARCHAR(20) NOT NULL DEFAULT 'pending',
    provider_message_id  VARCHAR(255),
    sent_at              TIMESTAMPTZ,
    delivered_at         TIMESTAMPTZ,
    opened_at            TIMESTAMPTZ,
    clicked_at           TIMESTAMPTZ,
    bounced_at           TIMESTAMPTZ,
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_campaign_recipients_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_campaign_recipients PRIMARY KEY (id),
    CONSTRAINT uq_campaign_recipients_unique_code UNIQUE (unique_code),
    CONSTRAINT uq_campaign_recipients_org_id UNIQUE (organization_id, id),
    CONSTRAINT fk_cr_campaign FOREIGN KEY (organization_id, campaign_id) REFERENCES campaigns (organization_id, id),
    CONSTRAINT fk_cr_batch FOREIGN KEY (organization_id, campaign_batch_id) REFERENCES campaign_batches (organization_id, id),
    CONSTRAINT fk_cr_contact FOREIGN KEY (organization_id, contact_id) REFERENCES contacts (organization_id, id),
    CONSTRAINT chk_cr_status CHECK (recipient_status IN ('pending','queued','sent','delivered','opened','clicked','bounced','complained','unsubscribed','failed','suppressed','skipped'))
);

-- ======================= DELIVERY & TRACKING ===============================
CREATE TABLE email_messages (                                          -- 20
    id                     BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id        BIGINT NOT NULL,
    campaign_id            BIGINT,
    campaign_recipient_id  BIGINT,
    provider_connection_id BIGINT NOT NULL,
    provider_message_id    VARCHAR(255),
    recipient_email        VARCHAR(320) NOT NULL,
    subject                VARCHAR(998),
    delivery_status        VARCHAR(20) NOT NULL DEFAULT 'queued',
    sent_at                TIMESTAMPTZ,
    delivered_at           TIMESTAMPTZ,
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_email_messages_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_email_messages PRIMARY KEY (id),
    CONSTRAINT uq_email_messages_unique_code UNIQUE (unique_code),
    CONSTRAINT uq_email_messages_org_id UNIQUE (organization_id, id),
    CONSTRAINT fk_em_campaign FOREIGN KEY (organization_id, campaign_id) REFERENCES campaigns (organization_id, id),
    CONSTRAINT fk_em_recipient FOREIGN KEY (organization_id, campaign_recipient_id) REFERENCES campaign_recipients (organization_id, id),
    CONSTRAINT fk_em_connection FOREIGN KEY (organization_id, provider_connection_id) REFERENCES organization_provider_connections (organization_id, id),
    CONSTRAINT chk_em_status CHECK (delivery_status IN ('queued','sent','delivered','deferred','bounced','blocked','complained','failed'))
);

CREATE TABLE email_events (                                            -- 21  (append-only)
    id                BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id   BIGINT NOT NULL,
    email_message_id  BIGINT NOT NULL,
    event_type        VARCHAR(20) NOT NULL,
    event_subtype     VARCHAR(30),            -- e.g. bounce: hard | soft | invalid | blocked
    event_timestamp   TIMESTAMPTZ NOT NULL,
    event_data        JSONB,
    provider_event_id VARCHAR(255),           -- provider id, or adapter-synthesised hash when provider has none (Brevo)
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_email_events_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_email_events PRIMARY KEY (id),
    CONSTRAINT uq_email_events_unique_code UNIQUE (unique_code),
    CONSTRAINT fk_ee_message FOREIGN KEY (organization_id, email_message_id) REFERENCES email_messages (organization_id, id),
    CONSTRAINT chk_ee_type CHECK (event_type IN ('sent','delivered','opened','clicked','bounced','complained','unsubscribed','deferred','blocked','failed')),
    CONSTRAINT chk_ee_subtype CHECK (event_subtype IS NULL OR event_subtype IN ('hard','soft','invalid','blocked','mailbox_full','other'))
);

CREATE TABLE provider_webhook_events (                                 -- 22
    id                     BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id        BIGINT NOT NULL,
    provider_connection_id BIGINT NOT NULL,
    provider_event_id      VARCHAR(255) NOT NULL,   -- idempotency key (provider id or adapter hash)
    event_type             VARCHAR(50)  NOT NULL,   -- provider's own name, e.g. 'hard_bounce'
    payload                JSONB NOT NULL,          -- raw provider payload, kept for debugging
    verification_method    VARCHAR(20) NOT NULL DEFAULT 'none',
    signature_verified     BOOLEAN NOT NULL DEFAULT FALSE,
    processing_status      VARCHAR(20) NOT NULL DEFAULT 'received',
    processing_attempts    INT NOT NULL DEFAULT 0,
    error_message          TEXT,
    received_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at           TIMESTAMPTZ,
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_provider_webhook_events_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_provider_webhook_events PRIMARY KEY (id),
    CONSTRAINT uq_provider_webhook_events_unique_code UNIQUE (unique_code),
    CONSTRAINT fk_pwe_connection FOREIGN KEY (organization_id, provider_connection_id) REFERENCES organization_provider_connections (organization_id, id),
    CONSTRAINT chk_pwe_status CHECK (processing_status IN ('received','processing','processed','failed','ignored')),
    CONSTRAINT chk_pwe_verification CHECK (verification_method IN ('none','hmac_signature','bearer_token','basic_auth','custom_header','ip_allowlist')),
    CONSTRAINT chk_pwe_attempts CHECK (processing_attempts >= 0),
    CONSTRAINT chk_pwe_verified CHECK (NOT signature_verified OR verification_method <> 'none')
);

CREATE TABLE email_suppressions (                                      -- 23
    id               BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id  BIGINT NOT NULL,
    email            VARCHAR(320) NOT NULL,
    suppression_type VARCHAR(30) NOT NULL,
    reason           TEXT,
    source           VARCHAR(30) NOT NULL DEFAULT 'manual',
    suppressed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_email_suppressions_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_email_suppressions PRIMARY KEY (id),
    CONSTRAINT uq_email_suppressions_unique_code UNIQUE (unique_code),
    CONSTRAINT fk_esup_organization FOREIGN KEY (organization_id) REFERENCES organizations (id),
    CONSTRAINT chk_esup_email CHECK (position('@' IN email) > 1),
    CONSTRAINT chk_esup_type CHECK (suppression_type IN ('unsubscribed','hard_bounce','soft_bounce_limit','spam_complaint','blocked','invalid','manual')),
    CONSTRAINT chk_esup_source CHECK (source IN ('provider_webhook','user_unsubscribe','manual','import','api'))
);

-- ======================= ANALYTICS =========================================
CREATE TABLE campaign_statistics (                                     -- 24
    id                 BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id    BIGINT NOT NULL,
    campaign_id        BIGINT NOT NULL,
    total_recipients   BIGINT NOT NULL DEFAULT 0,
    total_sent         BIGINT NOT NULL DEFAULT 0,
    total_delivered    BIGINT NOT NULL DEFAULT 0,
    total_opened       BIGINT NOT NULL DEFAULT 0,
    total_clicked      BIGINT NOT NULL DEFAULT 0,
    total_bounced      BIGINT NOT NULL DEFAULT 0,
    total_complaints   BIGINT NOT NULL DEFAULT 0,
    total_unsubscribed BIGINT NOT NULL DEFAULT 0,
    calculated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_campaign_statistics_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_campaign_statistics PRIMARY KEY (id),
    CONSTRAINT uq_campaign_statistics_unique_code UNIQUE (unique_code),
    CONSTRAINT fk_cstat_campaign FOREIGN KEY (organization_id, campaign_id) REFERENCES campaigns (organization_id, id),
    CONSTRAINT chk_cstat_counts CHECK (total_recipients >= 0 AND total_sent >= 0 AND total_delivered >= 0 AND total_opened >= 0
        AND total_clicked >= 0 AND total_bounced >= 0 AND total_complaints >= 0 AND total_unsubscribed >= 0)
);

CREATE TABLE campaign_daily_statistics (                               -- 25
    id               BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id  BIGINT NOT NULL,
    campaign_id      BIGINT NOT NULL,
    statistic_date   DATE NOT NULL,
    sent_count       BIGINT NOT NULL DEFAULT 0,
    delivered_count  BIGINT NOT NULL DEFAULT 0,
    opened_count     BIGINT NOT NULL DEFAULT 0,
    clicked_count    BIGINT NOT NULL DEFAULT 0,
    bounced_count    BIGINT NOT NULL DEFAULT 0,
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_campaign_daily_statistics_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_campaign_daily_statistics PRIMARY KEY (id),
    CONSTRAINT uq_campaign_daily_statistics_unique_code UNIQUE (unique_code),
    CONSTRAINT fk_cdstat_campaign FOREIGN KEY (organization_id, campaign_id) REFERENCES campaigns (organization_id, id),
    CONSTRAINT chk_cdstat_counts CHECK (sent_count >= 0 AND delivered_count >= 0 AND opened_count >= 0 AND clicked_count >= 0 AND bounced_count >= 0)
);

-- ======================= BILLING & USAGE ===================================
CREATE TABLE subscription_plans (                                      -- 26
    id               BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    plan_name        VARCHAR(100) NOT NULL,
    monthly_price    NUMERIC(12,2) NOT NULL DEFAULT 0,
    yearly_price     NUMERIC(12,2) NOT NULL DEFAULT 0,
    currency         VARCHAR(3) NOT NULL DEFAULT 'INR',
    email_limit      BIGINT,      -- per month; NULL = unlimited
    contact_limit    BIGINT,      -- NULL = unlimited
    user_limit       INT,         -- NULL = unlimited
    features         JSONB NOT NULL DEFAULT '{}'::jsonb,
    status           VARCHAR(20) NOT NULL DEFAULT 'active',
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_subscription_plans_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_subscription_plans PRIMARY KEY (id),
    CONSTRAINT uq_subscription_plans_unique_code UNIQUE (unique_code),
    CONSTRAINT chk_plans_prices CHECK (monthly_price >= 0 AND yearly_price >= 0),
    CONSTRAINT chk_plans_currency CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT chk_plans_limits CHECK ((email_limit IS NULL OR email_limit >= 0) AND (contact_limit IS NULL OR contact_limit >= 0) AND (user_limit IS NULL OR user_limit >= 0)),
    CONSTRAINT chk_plans_status CHECK (status IN ('active','inactive','archived'))
);

CREATE TABLE organization_subscriptions (                              -- 27
    id                    BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id       BIGINT NOT NULL,
    subscription_plan_id  BIGINT NOT NULL,
    subscription_status   VARCHAR(20) NOT NULL DEFAULT 'active',
    billing_cycle         VARCHAR(10) NOT NULL DEFAULT 'monthly',
    start_date            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    end_date              TIMESTAMPTZ,
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_organization_subscriptions_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_organization_subscriptions PRIMARY KEY (id),
    CONSTRAINT uq_organization_subscriptions_unique_code UNIQUE (unique_code),
    CONSTRAINT fk_osub_organization FOREIGN KEY (organization_id) REFERENCES organizations (id),
    CONSTRAINT fk_osub_plan FOREIGN KEY (subscription_plan_id) REFERENCES subscription_plans (id),
    CONSTRAINT chk_osub_status CHECK (subscription_status IN ('trialing','active','past_due','cancelled','expired')),
    CONSTRAINT chk_osub_cycle CHECK (billing_cycle IN ('monthly','yearly')),
    CONSTRAINT chk_osub_dates CHECK (end_date IS NULL OR end_date > start_date)
);

CREATE TABLE organization_usage (                                      -- 28
    id                     BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    organization_id        BIGINT NOT NULL,
    provider_connection_id BIGINT,
    usage_type             VARCHAR(30) NOT NULL,
    usage_quantity         BIGINT NOT NULL DEFAULT 0,
    billing_period_start   TIMESTAMPTZ NOT NULL,
    billing_period_end     TIMESTAMPTZ NOT NULL,
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_organization_usage_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_organization_usage PRIMARY KEY (id),
    CONSTRAINT uq_organization_usage_unique_code UNIQUE (unique_code),
    CONSTRAINT fk_ousage_organization FOREIGN KEY (organization_id) REFERENCES organizations (id),
    CONSTRAINT fk_ousage_connection FOREIGN KEY (organization_id, provider_connection_id) REFERENCES organization_provider_connections (organization_id, id),
    CONSTRAINT chk_ousage_type CHECK (usage_type IN ('emails_sent','contacts_total','users_total','api_requests')),
    CONSTRAINT chk_ousage_qty CHECK (usage_quantity >= 0),
    CONSTRAINT chk_ousage_period CHECK (billing_period_end > billing_period_start)
);

-- ======================= SYSTEM TABLES =====================================
CREATE TABLE system_roles (                                            -- 29
    id               BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    role_name        VARCHAR(50) NOT NULL,
    description      TEXT,
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_system_roles_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_system_roles PRIMARY KEY (id),
    CONSTRAINT uq_system_roles_unique_code UNIQUE (unique_code),
    CONSTRAINT chk_system_roles_name CHECK (role_name ~ '^[a-z][a-z0-9_]*$')
);

CREATE TABLE system_permissions (                                      -- 30
    id               BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    permission_code  VARCHAR(100) NOT NULL,
    permission_name  VARCHAR(150) NOT NULL,
    description      TEXT,
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_system_permissions_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_system_permissions PRIMARY KEY (id),
    CONSTRAINT uq_system_permissions_unique_code UNIQUE (unique_code),
    CONSTRAINT chk_system_permissions_code CHECK (permission_code ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$')
);

CREATE TABLE role_permissions (                                        -- 31
    id               BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code      VARCHAR(30)  NOT NULL,
    role_id          BIGINT NOT NULL,
    permission_id    BIGINT NOT NULL,
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_role_permissions_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_role_permissions PRIMARY KEY (id),
    CONSTRAINT uq_role_permissions_unique_code UNIQUE (unique_code),
    CONSTRAINT fk_rp_role FOREIGN KEY (role_id) REFERENCES system_roles (id),
    CONSTRAINT fk_rp_permission FOREIGN KEY (permission_id) REFERENCES system_permissions (id)
);
