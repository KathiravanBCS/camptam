-- Mailbox foundation (Microsoft Graph integration, step A). Additive only: nothing existing is changed.
-- New: mailbox_connections, mailbox_credentials, oauth_states, jobs, mail_audit_logs.

INSERT INTO system_code_sequences (entity_name, code_prefix, number_length) VALUES
 ('mailbox_connections','MBOX',4)
ON CONFLICT (entity_name) DO NOTHING;

-- A user's connected mailbox (delegated access, owned by that user inside one organization).
CREATE TABLE mailbox_connections (
    id                  BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code         VARCHAR(30)  NOT NULL,
    organization_id     BIGINT       NOT NULL,
    user_id             BIGINT       NOT NULL,           -- the connecting user: the only owner of this mailbox
    provider            VARCHAR(30)  NOT NULL,
    provider_tenant_id  VARCHAR(64)  NOT NULL,           -- Microsoft "tid"
    provider_account_id VARCHAR(64)  NOT NULL,           -- Microsoft "oid" (stable); never the email address
    account_kind        VARCHAR(10)  NOT NULL,
    email_address       VARCHAR(320) NOT NULL,           -- display only; can change
    display_name        VARCHAR(200),
    status              VARCHAR(20)  NOT NULL DEFAULT 'connected',
    granted_scopes      TEXT[]       NOT NULL DEFAULT '{}',
    connected_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    sync_enabled        BOOLEAN      NOT NULL DEFAULT FALSE,   -- syncing starts only after the user's second consent step
    sync_start_date     TIMESTAMPTZ,
    last_sync_at        TIMESTAMPTZ,
    last_error_code     VARCHAR(100),
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_mailbox_connections_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_mailbox_connections PRIMARY KEY (id),
    CONSTRAINT uq_mailbox_connections_unique_code UNIQUE (unique_code),
    CONSTRAINT uq_mailbox_connections_org_id UNIQUE (organization_id, id),
    CONSTRAINT fk_mbc_organization FOREIGN KEY (organization_id) REFERENCES organizations (id),
    CONSTRAINT fk_mbc_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT chk_mbc_provider CHECK (provider IN ('microsoft')),
    CONSTRAINT chk_mbc_account_kind CHECK (account_kind IN ('work','personal')),
    CONSTRAINT chk_mbc_status CHECK (status IN ('connected','needs_reauth','disconnected','error')),
    CONSTRAINT chk_mbc_email CHECK (position('@' IN email_address) > 1),
    CONSTRAINT chk_mbc_sync_requires_connected CHECK (NOT sync_enabled OR status = 'connected')
);
CREATE UNIQUE INDEX uq_mailbox_connections_account
    ON mailbox_connections (organization_id, provider, provider_tenant_id, provider_account_id) WHERE NOT is_deleted;
CREATE INDEX ix_mbc_user ON mailbox_connections (organization_id, user_id) WHERE NOT is_deleted;
SELECT apply_standard_triggers('mailbox_connections'::regclass, TRUE);

-- The encrypted Microsoft token cache (holds the refresh token). One row per connection, never listed or returned.
-- Not a business record: it is physically deleted when the mailbox is disconnected.
CREATE TABLE mailbox_credentials (
    id                    BIGINT GENERATED ALWAYS AS IDENTITY,
    organization_id       BIGINT      NOT NULL,
    mailbox_connection_id BIGINT      NOT NULL,
    token_cache_encrypted TEXT        NOT NULL,          -- SecretBox envelope
    encryption_key_id     VARCHAR(20) NOT NULL,
    refreshed_at          TIMESTAMPTZ,
    refresh_failure_count INTEGER     NOT NULL DEFAULT 0,
    created_date          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_date         TIMESTAMPTZ,
    CONSTRAINT pk_mailbox_credentials PRIMARY KEY (id),
    CONSTRAINT uq_mailbox_credentials_connection UNIQUE (mailbox_connection_id),
    CONSTRAINT uq_mailbox_credentials_org_connection UNIQUE (organization_id, mailbox_connection_id),
    CONSTRAINT fk_mbcred_connection FOREIGN KEY (organization_id, mailbox_connection_id)
        REFERENCES mailbox_connections (organization_id, id),
    CONSTRAINT chk_mbcred_failures CHECK (refresh_failure_count >= 0)
);

-- One row per connect attempt in flight: the OAuth state, the PKCE verifier and who asked. Single use, short lived.
CREATE TABLE oauth_states (
    id                      BIGINT GENERATED ALWAYS AS IDENTITY,
    organization_id         BIGINT      NOT NULL,
    user_id                 BIGINT      NOT NULL,
    state_hash              VARCHAR(64) NOT NULL,        -- sha256 of the random state sent to Microsoft
    pkce_verifier_encrypted TEXT        NOT NULL,
    nonce_hash              VARCHAR(64) NOT NULL,
    scope_set               TEXT[]      NOT NULL,
    mailbox_connection_id   BIGINT,                      -- set when reconnecting or adding scopes to an existing mailbox
    expires_at              TIMESTAMPTZ NOT NULL,
    used_at                 TIMESTAMPTZ,
    created_date            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT pk_oauth_states PRIMARY KEY (id),
    CONSTRAINT uq_oauth_states_state UNIQUE (state_hash),
    CONSTRAINT fk_oas_organization FOREIGN KEY (organization_id) REFERENCES organizations (id),
    CONSTRAINT fk_oas_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT fk_oas_connection FOREIGN KEY (organization_id, mailbox_connection_id)
        REFERENCES mailbox_connections (organization_id, id)
);
CREATE INDEX ix_oas_expires ON oauth_states (expires_at);

-- Background jobs (replaces a queue server). Workers claim rows with FOR UPDATE SKIP LOCKED.
CREATE TABLE jobs (
    id              BIGINT GENERATED ALWAYS AS IDENTITY,
    job_type        VARCHAR(60)  NOT NULL,
    payload         JSONB        NOT NULL DEFAULT '{}'::jsonb,
    organization_id BIGINT,
    status          VARCHAR(12)  NOT NULL DEFAULT 'queued',
    run_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    attempts        INTEGER      NOT NULL DEFAULT 0,
    max_attempts    INTEGER      NOT NULL DEFAULT 5,
    locked_by       VARCHAR(100),
    locked_until    TIMESTAMPTZ,
    dedupe_key      VARCHAR(200),
    last_error      TEXT,
    created_date    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    finished_date   TIMESTAMPTZ,
    CONSTRAINT pk_jobs PRIMARY KEY (id),
    CONSTRAINT chk_jobs_status CHECK (status IN ('queued','running','done','dead')),
    CONSTRAINT chk_jobs_attempts CHECK (attempts >= 0 AND max_attempts >= 1),
    CONSTRAINT fk_jobs_organization FOREIGN KEY (organization_id) REFERENCES organizations (id)
);
CREATE INDEX ix_jobs_due ON jobs (run_at) WHERE status = 'queued';
CREATE INDEX ix_jobs_locked ON jobs (locked_until) WHERE status = 'running';
CREATE UNIQUE INDEX uq_jobs_dedupe_open ON jobs (dedupe_key) WHERE dedupe_key IS NOT NULL AND status IN ('queued','running');

-- Who did what to which mailbox. Append-only; never holds tokens or message content.
CREATE TABLE mail_audit_logs (
    id                    BIGINT GENERATED ALWAYS AS IDENTITY,
    organization_id       BIGINT       NOT NULL,
    user_id               BIGINT,
    mailbox_connection_id BIGINT,
    action                VARCHAR(60)  NOT NULL,
    resource_type         VARCHAR(40),
    resource_id           VARCHAR(100),
    status                VARCHAR(12)  NOT NULL,
    metadata              JSONB        NOT NULL DEFAULT '{}'::jsonb,
    occurred_at           TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT pk_mail_audit_logs PRIMARY KEY (id),
    CONSTRAINT chk_mal_status CHECK (status IN ('success','failure','denied')),
    CONSTRAINT fk_mal_organization FOREIGN KEY (organization_id) REFERENCES organizations (id),
    CONSTRAINT fk_mal_connection FOREIGN KEY (organization_id, mailbox_connection_id)
        REFERENCES mailbox_connections (organization_id, id)
);
CREATE INDEX ix_mal_org_time ON mail_audit_logs (organization_id, occurred_at DESC);
CREATE TRIGGER trg_mail_audit_logs_30_append_only BEFORE UPDATE ON mail_audit_logs
    FOR EACH ROW EXECUTE FUNCTION prevent_update();
CREATE TRIGGER trg_mail_audit_logs_90_no_delete BEFORE DELETE ON mail_audit_logs
    FOR EACH ROW EXECUTE FUNCTION prevent_physical_delete();
