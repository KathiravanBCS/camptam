-- Foundation schema. Source of truth: docs/database/sql/001..006 (concatenated; keep in sync).

-- ===== 001_code_sequences_and_helpers.sql =====
-- =============================================================================
-- 001  Centralised code sequences + reusable helper functions
-- Run first. Everything else depends on it.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- system_code_sequences : one row per entity that owns a unique_code.
-- Has no unique_code itself (it is the code registry).
-- ---------------------------------------------------------------------------
CREATE TABLE system_code_sequences (
    id              BIGINT GENERATED ALWAYS AS IDENTITY,
    entity_name     VARCHAR(100) NOT NULL,   -- table name, e.g. 'users'
    code_prefix     VARCHAR(20)  NOT NULL,   -- e.g. 'USER'
    current_number  BIGINT       NOT NULL DEFAULT 0,
    number_length   INT          NOT NULL DEFAULT 4,
    created_by      BIGINT,
    created_date    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    modified_by     BIGINT,
    modified_date   TIMESTAMPTZ,
    is_deleted      BOOLEAN      NOT NULL DEFAULT FALSE,
    deleted_by      BIGINT,
    deleted_date    TIMESTAMPTZ,
    CONSTRAINT pk_system_code_sequences PRIMARY KEY (id),
    -- Plain (not partial) uniques: an entity name / prefix is never re-assigned,
    -- so an allocated code can never collide with a later one.
    CONSTRAINT uq_system_code_sequences_entity_name UNIQUE (entity_name),
    CONSTRAINT uq_system_code_sequences_code_prefix UNIQUE (code_prefix),
    CONSTRAINT chk_system_code_sequences_prefix   CHECK (code_prefix ~ '^[A-Z]{2,20}$'),
    CONSTRAINT chk_system_code_sequences_number   CHECK (current_number >= 0),
    CONSTRAINT chk_system_code_sequences_length   CHECK (number_length BETWEEN 1 AND 15),
    CONSTRAINT chk_system_code_sequences_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL))
);

-- ---------------------------------------------------------------------------
-- generate_unique_code(p_entity_name)
--   * single UPDATE ... RETURNING = atomic read-increment under a row lock, so
--     concurrent transactions queue on the row and never get the same number.
--   * runs inside the caller's transaction (see assign_unique_code trigger):
--     if the insert rolls back, the increment rolls back too, so a number that
--     was never committed is never "allocated" and committed numbers are never
--     reused or reset (soft delete never touches the sequence).
--   * LPAD would silently TRUNCATE when the number outgrows number_length, so the
--     number is only padded, never cut.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION generate_unique_code(p_entity_name VARCHAR)
RETURNS VARCHAR
LANGUAGE plpgsql
AS $$
DECLARE
    v_prefix VARCHAR(20);
    v_number BIGINT;
    v_length INT;
BEGIN
    UPDATE system_code_sequences
       SET current_number = current_number + 1
     WHERE entity_name = p_entity_name
       AND is_deleted = FALSE
    RETURNING code_prefix, current_number, number_length
         INTO v_prefix, v_number, v_length;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No active code sequence configured for entity "%" in system_code_sequences', p_entity_name
            USING ERRCODE = 'P0002',
                  HINT = 'Insert a row into system_code_sequences for this entity before inserting records.';
    END IF;

    RETURN v_prefix || CASE WHEN length(v_number::text) >= v_length
                            THEN v_number::text
                            ELSE lpad(v_number::text, v_length, '0') END;
END;
$$;

COMMENT ON FUNCTION generate_unique_code(VARCHAR) IS
 'Atomic, concurrency-safe business-code generator backed by system_code_sequences.';

-- ---------------------------------------------------------------------------
-- Trigger functions shared by every table (attached in 004_triggers.sql)
-- ---------------------------------------------------------------------------

-- Actor of the current transaction. The backend runs
--   SELECT set_config('app.current_user_id', '<id>', true);
-- once per transaction (SET LOCAL). Client-supplied audit values are ignored.
CREATE OR REPLACE FUNCTION app_current_user_id() RETURNS BIGINT
LANGUAGE sql STABLE AS
$$ SELECT NULLIF(current_setting('app.current_user_id', true), '')::BIGINT $$;

-- BEFORE INSERT: assign unique_code. TG_ARGV[0] = entity_name.
-- Whatever the client sent in unique_code is discarded.
CREATE OR REPLACE FUNCTION assign_unique_code() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.unique_code := generate_unique_code(TG_ARGV[0]);
    RETURN NEW;
END;
$$;

-- BEFORE UPDATE: unique_code is immutable.
CREATE OR REPLACE FUNCTION protect_unique_code() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.unique_code IS DISTINCT FROM OLD.unique_code THEN
        RAISE EXCEPTION 'unique_code of %.% is immutable', TG_TABLE_NAME, OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END;
$$;

-- BEFORE INSERT OR UPDATE: trusted audit + soft-delete columns.
CREATE OR REPLACE FUNCTION set_audit_columns() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_user BIGINT := app_current_user_id();
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.created_by   := v_user;
        NEW.created_date := NOW();
        NEW.modified_by  := NULL;
        NEW.modified_date:= NULL;
        NEW.is_deleted   := FALSE;
        NEW.deleted_by   := NULL;
        NEW.deleted_date := NULL;
        RETURN NEW;
    END IF;

    -- UPDATE
    IF NEW.id IS DISTINCT FROM OLD.id THEN
        RAISE EXCEPTION 'id of %.% is immutable', TG_TABLE_NAME, OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    NEW.created_by   := OLD.created_by;
    NEW.created_date := OLD.created_date;
    NEW.modified_by  := v_user;
    NEW.modified_date:= NOW();

    IF NOT OLD.is_deleted AND NEW.is_deleted THEN          -- soft delete
        NEW.deleted_by   := v_user;
        NEW.deleted_date := NOW();
    ELSIF OLD.is_deleted AND NOT NEW.is_deleted THEN       -- restore
        NEW.deleted_by   := NULL;
        NEW.deleted_date := NULL;
    ELSIF OLD.is_deleted AND NEW.is_deleted THEN           -- edit of a deleted row
        RAISE EXCEPTION 'Row %.% is soft-deleted; restore it before editing', TG_TABLE_NAME, OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    ELSE
        NEW.deleted_by   := NULL;
        NEW.deleted_date := NULL;
    END IF;
    RETURN NEW;
END;
$$;

-- BEFORE DELETE: no physical deletion (rules 12 / 3). Purging under an approved
-- retention policy must be done by a DBA who disables this trigger explicitly.
CREATE OR REPLACE FUNCTION prevent_physical_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Physical DELETE on % is not allowed; soft-delete instead (UPDATE ... SET is_deleted = TRUE)', TG_TABLE_NAME
        USING ERRCODE = 'integrity_constraint_violation';
END;
$$;

-- Append-only history tables (consent, email events): no UPDATE at all.
CREATE OR REPLACE FUNCTION prevent_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '% is append-only; insert a new row instead of updating', TG_TABLE_NAME
        USING ERRCODE = 'integrity_constraint_violation';
END;
$$;

-- system_code_sequences guard: a configuration that has issued codes can never be
-- deleted, renamed, re-prefixed, shortened or rewound.
CREATE OR REPLACE FUNCTION protect_used_code_sequence() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.current_number > 0 THEN
        IF NEW.is_deleted
           OR NEW.entity_name  IS DISTINCT FROM OLD.entity_name
           OR NEW.code_prefix  IS DISTINCT FROM OLD.code_prefix
           OR NEW.current_number < OLD.current_number
           OR NEW.number_length  < OLD.number_length THEN
            RAISE EXCEPTION 'Code sequence "%" has already issued codes (current_number = %) and cannot be deleted, renamed, re-prefixed, shortened or rewound',
                OLD.entity_name, OLD.current_number
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

-- Helper used by 004_triggers.sql to attach the standard trigger set.
CREATE OR REPLACE FUNCTION apply_standard_triggers(p_table REGCLASS, p_has_code BOOLEAN)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
    v_name TEXT := (SELECT relname FROM pg_class WHERE oid = p_table);
BEGIN
    IF p_has_code THEN
        EXECUTE format('CREATE TRIGGER trg_%1$s_10_unique_code BEFORE INSERT ON %2$s
                        FOR EACH ROW EXECUTE FUNCTION assign_unique_code(%3$L)', v_name, p_table, v_name);
        EXECUTE format('CREATE TRIGGER trg_%1$s_11_protect_code BEFORE UPDATE ON %2$s
                        FOR EACH ROW EXECUTE FUNCTION protect_unique_code()', v_name, p_table);
    END IF;
    EXECUTE format('CREATE TRIGGER trg_%1$s_20_audit BEFORE INSERT OR UPDATE ON %2$s
                    FOR EACH ROW EXECUTE FUNCTION set_audit_columns()', v_name, p_table);
    EXECUTE format('CREATE TRIGGER trg_%1$s_90_no_delete BEFORE DELETE ON %2$s
                    FOR EACH ROW EXECUTE FUNCTION prevent_physical_delete()', v_name, p_table);
END;
$$;

-- ===== 002_tables.sql =====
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

-- ===== 003_indexes.sql =====
-- =============================================================================
-- 003  Indexes
-- (a) partial UNIQUE indexes: uniqueness among ACTIVE (non-deleted) rows only
-- (b) one index per foreign key / hot filter. org-owned tables lead with
--     organization_id so every tenant query is index-assisted.
-- =============================================================================

-- ---------- (a) active-row uniqueness -----------------------------------------
CREATE UNIQUE INDEX uq_users_email_active              ON users (lower(email)) WHERE NOT is_deleted;
CREATE UNIQUE INDEX uq_organizations_slug_active       ON organizations (slug) WHERE NOT is_deleted;
CREATE UNIQUE INDEX uq_organization_members_active     ON organization_members (organization_id, user_id) WHERE NOT is_deleted;
CREATE UNIQUE INDEX uq_email_providers_code_active     ON email_providers (provider_code) WHERE NOT is_deleted;
CREATE UNIQUE INDEX uq_opc_name_active                 ON organization_provider_connections (organization_id, lower(connection_name)) WHERE NOT is_deleted;
CREATE UNIQUE INDEX uq_opc_one_default_per_org         ON organization_provider_connections (organization_id) WHERE is_default AND NOT is_deleted;
CREATE UNIQUE INDEX uq_esi_email_active                ON email_sender_identities (provider_connection_id, lower(sender_email)) WHERE NOT is_deleted;
CREATE UNIQUE INDEX uq_esi_one_default_per_org         ON email_sender_identities (organization_id) WHERE is_default AND NOT is_deleted;
CREATE UNIQUE INDEX uq_contacts_email_active           ON contacts (organization_id, lower(email)) WHERE NOT is_deleted;  -- duplicate detection
CREATE UNIQUE INDEX uq_contact_lists_name_active       ON contact_lists (organization_id, lower(list_name)) WHERE NOT is_deleted;
CREATE UNIQUE INDEX uq_clm_active                      ON contact_list_members (contact_list_id, contact_id) WHERE NOT is_deleted;
CREATE UNIQUE INDEX uq_contact_tags_name_active        ON contact_tags (organization_id, lower(tag_name)) WHERE NOT is_deleted;
CREATE UNIQUE INDEX uq_ctm_active                      ON contact_tag_mappings (contact_id, tag_id) WHERE NOT is_deleted;
CREATE UNIQUE INDEX uq_csup_active                     ON contact_suppressions (contact_id, channel, suppression_type) WHERE NOT is_deleted;
CREATE UNIQUE INDEX uq_email_templates_name_active     ON email_templates (organization_id, lower(template_name)) WHERE NOT is_deleted;
CREATE UNIQUE INDEX uq_cs_one_pending_per_campaign     ON campaign_schedules (campaign_id) WHERE schedule_status = 'pending' AND NOT is_deleted;
CREATE UNIQUE INDEX uq_cb_number_active                ON campaign_batches (campaign_id, batch_number) WHERE NOT is_deleted;
CREATE UNIQUE INDEX uq_cr_contact_active               ON campaign_recipients (campaign_id, contact_id) WHERE NOT is_deleted;
CREATE UNIQUE INDEX uq_em_provider_msg_active          ON email_messages (provider_connection_id, provider_message_id) WHERE provider_message_id IS NOT NULL AND NOT is_deleted;
CREATE UNIQUE INDEX uq_em_one_per_recipient            ON email_messages (campaign_recipient_id) WHERE campaign_recipient_id IS NOT NULL AND NOT is_deleted;
CREATE UNIQUE INDEX uq_ee_idempotent                   ON email_events (email_message_id, provider_event_id) WHERE provider_event_id IS NOT NULL AND NOT is_deleted;
CREATE UNIQUE INDEX uq_pwe_idempotent                  ON provider_webhook_events (provider_connection_id, provider_event_id) WHERE NOT is_deleted;
CREATE UNIQUE INDEX uq_esup_active                     ON email_suppressions (organization_id, lower(email), suppression_type) WHERE NOT is_deleted;
CREATE UNIQUE INDEX uq_cstat_campaign_active           ON campaign_statistics (campaign_id) WHERE NOT is_deleted;
CREATE UNIQUE INDEX uq_cdstat_campaign_date_active     ON campaign_daily_statistics (campaign_id, statistic_date) WHERE NOT is_deleted;
CREATE UNIQUE INDEX uq_plans_name_active               ON subscription_plans (lower(plan_name)) WHERE NOT is_deleted;
CREATE UNIQUE INDEX uq_osub_one_live_per_org           ON organization_subscriptions (organization_id) WHERE subscription_status IN ('trialing','active','past_due') AND NOT is_deleted;
CREATE UNIQUE INDEX uq_ousage_period_active            ON organization_usage (organization_id, COALESCE(provider_connection_id, 0), usage_type, billing_period_start) WHERE NOT is_deleted;
CREATE UNIQUE INDEX uq_system_roles_name_active        ON system_roles (role_name) WHERE NOT is_deleted;
CREATE UNIQUE INDEX uq_system_permissions_code_active  ON system_permissions (permission_code) WHERE NOT is_deleted;
CREATE UNIQUE INDEX uq_role_permissions_active         ON role_permissions (role_id, permission_id) WHERE NOT is_deleted;

-- ---------- (b) foreign-key / search indexes ----------------------------------
CREATE INDEX ix_users_last_login                ON users (last_login_at) WHERE NOT is_deleted;
CREATE INDEX ix_organization_members_user       ON organization_members (user_id) WHERE NOT is_deleted;
CREATE INDEX ix_opc_org                         ON organization_provider_connections (organization_id) WHERE NOT is_deleted;
CREATE INDEX ix_opc_provider                    ON organization_provider_connections (provider_id);
CREATE INDEX ix_esi_org                         ON email_sender_identities (organization_id) WHERE NOT is_deleted;
CREATE INDEX ix_esi_connection                  ON email_sender_identities (organization_id, provider_connection_id);
CREATE INDEX ix_contacts_org_status             ON contacts (organization_id, contact_status) WHERE NOT is_deleted;
CREATE INDEX ix_contacts_phone                  ON contacts (organization_id, phone_number) WHERE phone_number IS NOT NULL AND NOT is_deleted;
CREATE INDEX ix_contacts_org_country            ON contacts (organization_id, country) WHERE NOT is_deleted;
CREATE INDEX ix_contacts_custom_fields          ON contacts USING GIN (custom_fields jsonb_path_ops);
CREATE INDEX ix_contact_lists_org               ON contact_lists (organization_id) WHERE NOT is_deleted;
CREATE INDEX ix_clm_contact                     ON contact_list_members (organization_id, contact_id);
CREATE INDEX ix_ctm_tag                         ON contact_tag_mappings (organization_id, tag_id);
CREATE INDEX ix_consent_contact_latest          ON contact_consent (organization_id, contact_id, channel, consent_timestamp DESC);
CREATE INDEX ix_csup_contact                    ON contact_suppressions (organization_id, contact_id) WHERE NOT is_deleted;
CREATE INDEX ix_email_templates_org             ON email_templates (organization_id, status) WHERE NOT is_deleted;
CREATE INDEX ix_etv_template                    ON email_template_versions (organization_id, email_template_id);
CREATE INDEX ix_campaigns_org_status            ON campaigns (organization_id, campaign_status) WHERE NOT is_deleted;
CREATE INDEX ix_campaigns_due                   ON campaigns (scheduled_at) WHERE campaign_status = 'scheduled' AND NOT is_deleted;
CREATE INDEX ix_campaigns_template              ON campaigns (organization_id, email_template_id);
CREATE INDEX ix_campaigns_template_version      ON campaigns (organization_id, email_template_version_id);
CREATE INDEX ix_campaigns_connection            ON campaigns (organization_id, provider_connection_id);
CREATE INDEX ix_campaigns_sender                ON campaigns (organization_id, sender_identity_id);
CREATE INDEX ix_cs_due                          ON campaign_schedules (scheduled_at) WHERE schedule_status = 'pending' AND NOT is_deleted;
CREATE INDEX ix_cs_campaign                     ON campaign_schedules (organization_id, campaign_id);
CREATE INDEX ix_cr_campaign_status              ON campaign_recipients (organization_id, campaign_id, recipient_status) WHERE NOT is_deleted;
CREATE INDEX ix_cr_batch                        ON campaign_recipients (organization_id, campaign_batch_id);
CREATE INDEX ix_cr_contact                      ON campaign_recipients (organization_id, contact_id);
CREATE INDEX ix_cr_provider_message             ON campaign_recipients (provider_message_id) WHERE provider_message_id IS NOT NULL;
CREATE INDEX ix_em_campaign                     ON email_messages (organization_id, campaign_id);
CREATE INDEX ix_em_recipient_email              ON email_messages (organization_id, lower(recipient_email));
CREATE INDEX ix_em_status                       ON email_messages (organization_id, delivery_status) WHERE NOT is_deleted;
CREATE INDEX ix_ee_message                      ON email_events (organization_id, email_message_id, event_timestamp);
CREATE INDEX ix_ee_type_time                    ON email_events (organization_id, event_type, event_timestamp DESC);
CREATE INDEX ix_pwe_pending                     ON provider_webhook_events (received_at) WHERE processing_status IN ('received','failed');
CREATE INDEX ix_pwe_connection                  ON provider_webhook_events (organization_id, provider_connection_id, received_at DESC);
CREATE INDEX ix_esup_email                      ON email_suppressions (organization_id, lower(email)) WHERE NOT is_deleted;
CREATE INDEX ix_osub_plan                       ON organization_subscriptions (subscription_plan_id);
CREATE INDEX ix_ousage_connection               ON organization_usage (organization_id, provider_connection_id);
CREATE INDEX ix_rp_permission                   ON role_permissions (permission_id);
CREATE INDEX ix_cstat_campaign                  ON campaign_statistics (organization_id, campaign_id);

-- ===== 004_triggers.sql =====
-- =============================================================================
-- 004  Triggers: unique_code, audit/soft-delete, no physical delete, immutability
-- =============================================================================

-- Tables WITH unique_code (all but system_code_sequences)
SELECT apply_standard_triggers(t::regclass, TRUE) FROM unnest(ARRAY[
 'users','organizations','organization_members','email_providers','organization_provider_connections',
 'email_sender_identities','contacts','contact_lists','contact_list_members','contact_tags','contact_tag_mappings',
 'contact_consent','contact_suppressions','email_templates','email_template_versions','campaigns',
 'campaign_recipients','campaign_schedules','campaign_batches','email_messages','email_events',
 'provider_webhook_events','email_suppressions','campaign_statistics','campaign_daily_statistics',
 'subscription_plans','organization_subscriptions','organization_usage','system_roles','system_permissions',
 'role_permissions']) AS t;

-- The registry itself: audit + no-delete, no unique_code
SELECT apply_standard_triggers('system_code_sequences'::regclass, FALSE);
CREATE TRIGGER trg_system_code_sequences_30_protect BEFORE UPDATE ON system_code_sequences
    FOR EACH ROW EXECUTE FUNCTION protect_used_code_sequence();

-- Append-only history: consent and email events can never be edited
CREATE TRIGGER trg_contact_consent_30_append_only BEFORE UPDATE ON contact_consent
    FOR EACH ROW EXECUTE FUNCTION prevent_update();
CREATE TRIGGER trg_email_events_30_append_only BEFORE UPDATE ON email_events
    FOR EACH ROW EXECUTE FUNCTION prevent_update();

-- Template editing => automatic immutable version snapshot (same transaction)
CREATE OR REPLACE FUNCTION snapshot_email_template_version() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_next INT;
BEGIN
    IF TG_OP = 'UPDATE'
       AND NEW.html_content       IS NOT DISTINCT FROM OLD.html_content
       AND NEW.plain_text_content IS NOT DISTINCT FROM OLD.plain_text_content
       AND NEW.subject            IS NOT DISTINCT FROM OLD.subject THEN
        RETURN NEW;
    END IF;
    -- lock the parent row (already locked by the UPDATE; for INSERT it is new) so numbers cannot race
    SELECT COALESCE(MAX(version_number), 0) + 1 INTO v_next
      FROM email_template_versions WHERE email_template_id = NEW.id;
    INSERT INTO email_template_versions
        (organization_id, email_template_id, version_number, subject, html_content, plain_text_content, change_description)
    VALUES
        (NEW.organization_id, NEW.id, v_next, NEW.subject, NEW.html_content, NEW.plain_text_content,
         CASE WHEN TG_OP = 'INSERT' THEN 'Initial version'
              ELSE COALESCE(NULLIF(current_setting('app.change_description', true), ''), 'Edited') END);
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_email_templates_40_version AFTER INSERT OR UPDATE ON email_templates
    FOR EACH ROW EXECUTE FUNCTION snapshot_email_template_version();

-- Immutable template versions: content never changes once written
CREATE OR REPLACE FUNCTION protect_template_version_content() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.html_content IS DISTINCT FROM OLD.html_content
       OR NEW.plain_text_content IS DISTINCT FROM OLD.plain_text_content
       OR NEW.subject IS DISTINCT FROM OLD.subject
       OR NEW.version_number <> OLD.version_number
       OR NEW.email_template_id <> OLD.email_template_id THEN
        RAISE EXCEPTION 'email_template_versions content is immutable' USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_email_template_versions_30_immutable BEFORE UPDATE ON email_template_versions
    FOR EACH ROW EXECUTE FUNCTION protect_template_version_content();

-- ===== 005_seed_master_data.sql =====
-- =============================================================================
-- 005  Master data. Idempotent (re-runnable). Run BEFORE any business insert:
-- sequences must exist or generate_unique_code() raises.
-- =============================================================================

-- ---- code sequences (entity_name = table name) ------------------------------
INSERT INTO system_code_sequences (entity_name, code_prefix, number_length) VALUES
 ('users','USER',4),('organizations','ORG',4),('organization_members','MEM',4),
 ('email_providers','PROV',4),('organization_provider_connections','CONN',4),
 ('email_sender_identities','SEND',4),('contacts','CONT',4),('contact_lists','CLST',4),
 ('contact_list_members','CLMB',4),('contact_tags','TAG',4),('contact_tag_mappings','CTAG',4),
 ('contact_consent','CONS',4),('contact_suppressions','SUPP',4),('email_templates','TEMP',4),
 ('email_template_versions','TVRS',4),('campaigns','CAMP',4),('campaign_recipients','CRCP',4),
 ('campaign_schedules','CSCH',4),('campaign_batches','BATC',4),('email_messages','EMSG',4),
 ('email_events','EEVT',4),('provider_webhook_events','PWEV',4),('email_suppressions','ESUP',4),
 ('campaign_statistics','CSTA',4),('campaign_daily_statistics','CDST',4),('subscription_plans','PLAN',4),
 ('organization_subscriptions','SUBS',4),('organization_usage','USAG',4),('system_roles','ROLE',4),
 ('system_permissions','PERM',4),('role_permissions','RPER',4)
ON CONFLICT (entity_name) DO NOTHING;

-- ---- providers --------------------------------------------------------------
INSERT INTO email_providers (provider_code, provider_name, provider_type, api_supported, smtp_supported, status)
SELECT v.* FROM (VALUES
 ('brevo','Brevo','email',TRUE,TRUE,'active'),
 ('resend','Resend','email',TRUE,TRUE,'planned'),
 ('amazon_ses','Amazon SES','email',TRUE,TRUE,'planned'),
 ('mailgun','Mailgun','email',TRUE,TRUE,'planned'),
 ('sendgrid','SendGrid','email',TRUE,TRUE,'planned')) AS v(c,n,t,a,s,st)
WHERE NOT EXISTS (SELECT 1 FROM email_providers p WHERE p.provider_code = v.c AND NOT p.is_deleted);

-- ---- roles ------------------------------------------------------------------
INSERT INTO system_roles (role_name, description)
SELECT v.* FROM (VALUES
 ('owner','Full control of the organization, including billing and deletion'),
 ('admin','Manage members, provider connections and all marketing data'),
 ('manager','Create and send campaigns, manage contacts and templates'),
 ('member','View data and work on drafts')) AS v(n,d)
WHERE NOT EXISTS (SELECT 1 FROM system_roles r WHERE r.role_name = v.n AND NOT r.is_deleted);

-- ---- permissions ------------------------------------------------------------
INSERT INTO system_permissions (permission_code, permission_name, description)
SELECT v.* FROM (VALUES
 ('organization.manage','Manage organization','Edit organization settings'),
 ('organization.delete','Delete organization','Close the organization'),
 ('members.manage','Manage members','Invite, change role, remove members'),
 ('members.view','View members',NULL),
 ('providers.manage','Manage provider connections','Create/edit connections and credentials'),
 ('providers.view','View provider connections','Without credentials'),
 ('senders.manage','Manage sender identities',NULL),
 ('contacts.view','View contacts',NULL),
 ('contacts.manage','Manage contacts','Create, edit, import, tag, delete'),
 ('contacts.export','Export contacts',NULL),
 ('templates.view','View templates',NULL),
 ('templates.manage','Manage templates',NULL),
 ('campaigns.view','View campaigns',NULL),
 ('campaigns.manage','Create and edit campaigns',NULL),
 ('campaigns.send','Send or schedule campaigns',NULL),
 ('analytics.view','View analytics',NULL),
 ('billing.view','View billing and usage',NULL),
 ('billing.manage','Manage subscription',NULL)) AS v(c,n,d)
WHERE NOT EXISTS (SELECT 1 FROM system_permissions p WHERE p.permission_code = v.c AND NOT p.is_deleted);

-- ---- role -> permission matrix ---------------------------------------------
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
  FROM system_roles r
  JOIN system_permissions p ON NOT p.is_deleted
  JOIN (VALUES
    ('owner','*'),
    ('admin','organization.manage'),('admin','members.manage'),('admin','members.view'),('admin','providers.manage'),
    ('admin','providers.view'),('admin','senders.manage'),('admin','contacts.view'),('admin','contacts.manage'),
    ('admin','contacts.export'),('admin','templates.view'),('admin','templates.manage'),('admin','campaigns.view'),
    ('admin','campaigns.manage'),('admin','campaigns.send'),('admin','analytics.view'),('admin','billing.view'),
    ('manager','members.view'),('manager','providers.view'),('manager','contacts.view'),('manager','contacts.manage'),
    ('manager','contacts.export'),('manager','templates.view'),('manager','templates.manage'),('manager','campaigns.view'),
    ('manager','campaigns.manage'),('manager','campaigns.send'),('manager','analytics.view'),
    ('member','members.view'),('member','contacts.view'),('member','templates.view'),('member','campaigns.view'),
    ('member','analytics.view')) AS m(role_name, perm)
    ON m.role_name = r.role_name AND (m.perm = '*' OR m.perm = p.permission_code)
 WHERE NOT r.is_deleted
   AND NOT EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id AND rp.permission_id = p.id AND NOT rp.is_deleted);

-- ---- plans (PLACEHOLDER prices/limits: product owner to confirm) ------------
INSERT INTO subscription_plans (plan_name, monthly_price, yearly_price, currency, email_limit, contact_limit, user_limit, features)
SELECT v.* FROM (VALUES
 ('Free',    0::numeric, 0::numeric, 'INR',   1000::bigint,   500::bigint, 1, '{"scheduling":false}'::jsonb),
 ('Starter', 0::numeric, 0::numeric, 'INR',  10000::bigint,  2500::bigint, 3, '{"scheduling":true}'::jsonb)) AS v(n,m,y,c,e,ct,u,f)
WHERE NOT EXISTS (SELECT 1 FROM subscription_plans p WHERE lower(p.plan_name) = lower(v.n) AND NOT p.is_deleted);

-- ===== 006_views.sql =====
-- =============================================================================
-- 006  Convenience views (read-only). All expose organization_id: always filter by it.
-- =============================================================================

-- Latest consent per contact+channel
CREATE VIEW v_contact_current_consent AS
SELECT DISTINCT ON (organization_id, contact_id, channel)
       organization_id, contact_id, channel, consent_status, consent_source, consent_timestamp, id AS consent_id
  FROM contact_consent
 WHERE NOT is_deleted
 ORDER BY organization_id, contact_id, channel, consent_timestamp DESC, id DESC;

-- Contacts that may be emailed right now: subscribed, consent not withdrawn,
-- no active contact- or address-level suppression.
CREATE VIEW v_sendable_email_contacts AS
SELECT c.*
  FROM contacts c
 WHERE NOT c.is_deleted
   AND c.contact_status = 'subscribed'
   AND NOT EXISTS (SELECT 1 FROM contact_suppressions s
                    WHERE s.contact_id = c.id AND s.channel = 'email' AND NOT s.is_deleted)
   AND NOT EXISTS (SELECT 1 FROM email_suppressions e
                    WHERE e.organization_id = c.organization_id AND lower(e.email) = lower(c.email) AND NOT e.is_deleted)
   AND NOT EXISTS (SELECT 1 FROM v_contact_current_consent cc
                    WHERE cc.contact_id = c.id AND cc.channel = 'email' AND cc.consent_status IN ('withdrawn','denied'));

-- Provider connections WITHOUT credentials: the only shape the API layer may read.
CREATE VIEW v_provider_connections_safe AS
SELECT c.id, c.unique_code, c.organization_id, c.provider_id, p.provider_code, c.connection_name,
       c.connection_mode, c.is_default, c.connection_status, c.verified_at, c.provider_config
  FROM organization_provider_connections c
  JOIN email_providers p ON p.id = c.provider_id
 WHERE NOT c.is_deleted;
