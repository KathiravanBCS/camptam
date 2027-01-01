-- Mailbox steps D to G. Additive only. New: mailbox_messages, mailbox_sync_states, graph_subscriptions,
-- graph_notification_events, mail_outbound_messages, mail_settings, mail_ai_consents, mail_message_insights,
-- mail_automations, mail_automation_runs.

INSERT INTO system_code_sequences (entity_name, code_prefix, number_length) VALUES
 ('mail_automations','MAUT',4)
ON CONFLICT (entity_name) DO NOTHING;

-- Synced message metadata (copies of the customer's own mail). The full body is never stored.
CREATE TABLE mailbox_messages (
    id                    BIGINT GENERATED ALWAYS AS IDENTITY,
    organization_id       BIGINT       NOT NULL,
    mailbox_connection_id BIGINT       NOT NULL,
    provider_message_id   VARCHAR(400) NOT NULL,           -- Microsoft immutable id
    internet_message_id   VARCHAR(998),
    conversation_id       VARCHAR(400),
    folder                VARCHAR(12)  NOT NULL,
    subject               VARCHAR(998) NOT NULL DEFAULT '',
    from_address          VARCHAR(320),
    from_name             VARCHAR(300),
    to_addresses          JSONB        NOT NULL DEFAULT '[]'::jsonb,
    cc_addresses          JSONB        NOT NULL DEFAULT '[]'::jsonb,
    received_at           TIMESTAMPTZ,
    sent_at               TIMESTAMPTZ,
    body_preview          VARCHAR(600) NOT NULL DEFAULT '',
    has_attachments       BOOLEAN      NOT NULL DEFAULT FALSE,
    is_read               BOOLEAN      NOT NULL DEFAULT FALSE,
    importance            VARCHAR(8)   NOT NULL DEFAULT 'normal',
    is_removed            BOOLEAN      NOT NULL DEFAULT FALSE,
    created_date          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    modified_date         TIMESTAMPTZ,
    CONSTRAINT pk_mailbox_messages PRIMARY KEY (id),
    CONSTRAINT uq_mailbox_messages_provider UNIQUE (mailbox_connection_id, provider_message_id),
    CONSTRAINT fk_mbm_connection FOREIGN KEY (organization_id, mailbox_connection_id)
        REFERENCES mailbox_connections (organization_id, id),
    CONSTRAINT chk_mbm_folder CHECK (folder IN ('inbox','sentitems','drafts')),
    CONSTRAINT chk_mbm_importance CHECK (importance IN ('low','normal','high'))
);
CREATE INDEX ix_mbm_received ON mailbox_messages (mailbox_connection_id, received_at DESC) WHERE NOT is_removed;
CREATE INDEX ix_mbm_conversation ON mailbox_messages (mailbox_connection_id, conversation_id);

-- Where each folder's delta sync stands. The delta link embeds a Microsoft token, so it is encrypted.
CREATE TABLE mailbox_sync_states (
    id                    BIGINT GENERATED ALWAYS AS IDENTITY,
    organization_id       BIGINT       NOT NULL,
    mailbox_connection_id BIGINT       NOT NULL,
    folder                VARCHAR(12)  NOT NULL,
    delta_link_encrypted  TEXT,
    last_sync_at          TIMESTAMPTZ,
    status                VARCHAR(12)  NOT NULL DEFAULT 'idle',
    last_error            VARCHAR(300),
    resync_count          INTEGER      NOT NULL DEFAULT 0,
    created_date          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    modified_date         TIMESTAMPTZ,
    CONSTRAINT pk_mailbox_sync_states PRIMARY KEY (id),
    CONSTRAINT uq_mailbox_sync_states_folder UNIQUE (mailbox_connection_id, folder),
    CONSTRAINT fk_mss_connection FOREIGN KEY (organization_id, mailbox_connection_id)
        REFERENCES mailbox_connections (organization_id, id),
    CONSTRAINT chk_mss_status CHECK (status IN ('idle','syncing','error'))
);

CREATE TABLE graph_subscriptions (
    id                    BIGINT GENERATED ALWAYS AS IDENTITY,
    organization_id       BIGINT       NOT NULL,
    mailbox_connection_id BIGINT       NOT NULL,
    subscription_id       VARCHAR(100) NOT NULL,
    resource              VARCHAR(200) NOT NULL,
    expires_at            TIMESTAMPTZ  NOT NULL,
    client_state_hash     VARCHAR(64)  NOT NULL,          -- sha256 of the secret Microsoft sends back
    status                VARCHAR(12)  NOT NULL DEFAULT 'active',
    last_renewed_at       TIMESTAMPTZ,
    created_date          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT pk_graph_subscriptions PRIMARY KEY (id),
    CONSTRAINT uq_graph_subscriptions_sub UNIQUE (subscription_id),
    CONSTRAINT fk_gsub_connection FOREIGN KEY (organization_id, mailbox_connection_id)
        REFERENCES mailbox_connections (organization_id, id),
    CONSTRAINT chk_gsub_status CHECK (status IN ('active','expired','removed'))
);
CREATE INDEX ix_gsub_renewal ON graph_subscriptions (expires_at) WHERE status = 'active';

-- Every notification Microsoft sent, once. A repeat is a no-op (unique dedupe hash). Purged after 14 days.
CREATE TABLE graph_notification_events (
    id              BIGINT GENERATED ALWAYS AS IDENTITY,
    subscription_id VARCHAR(100) NOT NULL,
    dedupe_hash     VARCHAR(64)  NOT NULL,
    change_type     VARCHAR(30)  NOT NULL,
    received_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT pk_graph_notification_events PRIMARY KEY (id),
    CONSTRAINT uq_gne_dedupe UNIQUE (subscription_id, dedupe_hash)
);
CREATE INDEX ix_gne_received ON graph_notification_events (received_at);

-- Organization switches. AI is off until an administrator turns it on.
CREATE TABLE mail_settings (
    id                   BIGINT GENERATED ALWAYS AS IDENTITY,
    organization_id      BIGINT       NOT NULL,
    ai_enabled           BOOLEAN      NOT NULL DEFAULT FALSE,
    ai_enabled_by        BIGINT,
    ai_enabled_at        TIMESTAMPTZ,
    daily_send_cap       INTEGER      NOT NULL DEFAULT 100,
    message_retention_days INTEGER    NOT NULL DEFAULT 90,
    modified_date        TIMESTAMPTZ,
    CONSTRAINT pk_mail_settings PRIMARY KEY (id),
    CONSTRAINT uq_mail_settings_org UNIQUE (organization_id),
    CONSTRAINT fk_mset_organization FOREIGN KEY (organization_id) REFERENCES organizations (id),
    CONSTRAINT chk_mset_cap CHECK (daily_send_cap BETWEEN 1 AND 2000),
    CONSTRAINT chk_mset_retention CHECK (message_retention_days BETWEEN 7 AND 3650)
);

-- The send state machine. Graph accepting a request is not delivery; we only claim what we can see.
CREATE TABLE mail_outbound_messages (
    id                    BIGINT GENERATED ALWAYS AS IDENTITY,
    organization_id       BIGINT       NOT NULL,
    mailbox_connection_id BIGINT       NOT NULL,
    idempotency_key       VARCHAR(200) NOT NULL,
    kind                  VARCHAR(12)  NOT NULL,
    reply_to_message_id   VARCHAR(400),
    to_addresses          JSONB        NOT NULL,
    cc_addresses          JSONB        NOT NULL DEFAULT '[]'::jsonb,
    subject               VARCHAR(998) NOT NULL,
    body_html             TEXT         NOT NULL,
    draft_provider_id     VARCHAR(400),
    state                 VARCHAR(16)  NOT NULL DEFAULT 'queued',
    scheduled_for         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    submitted_at          TIMESTAMPTZ,
    accepted_at           TIMESTAMPTZ,
    error_code            VARCHAR(100),
    automation_run_id     BIGINT,
    created_by            BIGINT,
    created_date          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    modified_date         TIMESTAMPTZ,
    CONSTRAINT pk_mail_outbound_messages PRIMARY KEY (id),
    CONSTRAINT uq_mail_outbound_key UNIQUE (mailbox_connection_id, idempotency_key),
    CONSTRAINT fk_mout_connection FOREIGN KEY (organization_id, mailbox_connection_id)
        REFERENCES mailbox_connections (organization_id, id),
    CONSTRAINT chk_mout_kind CHECK (kind IN ('new','reply','automation')),
    CONSTRAINT chk_mout_state CHECK (state IN ('queued','submitting','accepted','unknown','failed','cancelled')),
    CONSTRAINT chk_mout_recipients CHECK (jsonb_typeof(to_addresses) = 'array' AND jsonb_array_length(to_addresses) BETWEEN 1 AND 50)
);
CREATE INDEX ix_mout_due ON mail_outbound_messages (scheduled_for) WHERE state = 'queued';
CREATE INDEX ix_mout_unknown ON mail_outbound_messages (submitted_at) WHERE state = 'unknown';
CREATE INDEX ix_mout_day ON mail_outbound_messages (mailbox_connection_id, submitted_at);

-- AI consent: one row per change, never edited. The newest row for a mailbox is the current answer.
CREATE TABLE mail_ai_consents (
    id                    BIGINT GENERATED ALWAYS AS IDENTITY,
    organization_id       BIGINT       NOT NULL,
    user_id               BIGINT       NOT NULL,
    mailbox_connection_id BIGINT       NOT NULL,
    consent_version       VARCHAR(20)  NOT NULL,
    consent_text_hash     VARCHAR(64)  NOT NULL,
    provider_name         VARCHAR(40)  NOT NULL,
    status                VARCHAR(10)  NOT NULL,
    created_date          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT pk_mail_ai_consents PRIMARY KEY (id),
    CONSTRAINT fk_mac_connection FOREIGN KEY (organization_id, mailbox_connection_id)
        REFERENCES mailbox_connections (organization_id, id),
    CONSTRAINT fk_mac_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT chk_mac_status CHECK (status IN ('granted','withdrawn'))
);
CREATE INDEX ix_mac_latest ON mail_ai_consents (mailbox_connection_id, id DESC);
CREATE TRIGGER trg_mail_ai_consents_30_append_only BEFORE UPDATE ON mail_ai_consents
    FOR EACH ROW EXECUTE FUNCTION prevent_update();
CREATE TRIGGER trg_mail_ai_consents_90_no_delete BEFORE DELETE ON mail_ai_consents
    FOR EACH ROW EXECUTE FUNCTION prevent_physical_delete();

-- What the AI said about a message. Apart from message data so it can be deleted on its own.
CREATE TABLE mail_message_insights (
    id                    BIGINT GENERATED ALWAYS AS IDENTITY,
    organization_id       BIGINT       NOT NULL,
    mailbox_connection_id BIGINT       NOT NULL,
    provider_message_id   VARCHAR(400) NOT NULL,
    feature               VARCHAR(20)  NOT NULL,
    prompt_version        VARCHAR(20)  NOT NULL,
    content_hash          VARCHAR(64)  NOT NULL,
    result                JSONB        NOT NULL,
    ai_provider           VARCHAR(40)  NOT NULL,
    model                 VARCHAR(100) NOT NULL,
    input_tokens          INTEGER,
    output_tokens         INTEGER,
    processed_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT pk_mail_message_insights PRIMARY KEY (id),
    CONSTRAINT uq_mmi_cache UNIQUE (mailbox_connection_id, provider_message_id, feature, prompt_version, content_hash),
    CONSTRAINT fk_mmi_connection FOREIGN KEY (organization_id, mailbox_connection_id)
        REFERENCES mailbox_connections (organization_id, id),
    CONSTRAINT chk_mmi_feature CHECK (feature IN ('analysis'))
);

-- Business e-mail automations. A mailbox may only be used by an automation its owner created and authorised.
CREATE TABLE mail_automations (
    id                    BIGINT GENERATED ALWAYS AS IDENTITY,
    unique_code           VARCHAR(30)  NOT NULL,
    organization_id       BIGINT       NOT NULL,
    mailbox_connection_id BIGINT       NOT NULL,
    name                  VARCHAR(200) NOT NULL,
    trigger_type          VARCHAR(10)  NOT NULL,
    schedule              JSONB,
    time_zone             VARCHAR(60)  NOT NULL DEFAULT 'Asia/Kolkata',
    template_id           BIGINT       NOT NULL,
    recipients            JSONB        NOT NULL,
    enabled               BOOLEAN      NOT NULL DEFAULT FALSE,
    requires_approval     BOOLEAN      NOT NULL DEFAULT TRUE,
    next_run_at           TIMESTAMPTZ,
    authorized_by         BIGINT       NOT NULL,
    authorized_at         TIMESTAMPTZ  NOT NULL,
    authorization_text_hash VARCHAR(64) NOT NULL,
    created_by BIGINT,
    created_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_by BIGINT,
    modified_date TIMESTAMPTZ,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_by BIGINT,
    deleted_date TIMESTAMPTZ,
    CONSTRAINT chk_mail_automations_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL)),
    CONSTRAINT pk_mail_automations PRIMARY KEY (id),
    CONSTRAINT uq_mail_automations_unique_code UNIQUE (unique_code),
    CONSTRAINT uq_mail_automations_org_id UNIQUE (organization_id, id),
    CONSTRAINT fk_mauto_connection FOREIGN KEY (organization_id, mailbox_connection_id)
        REFERENCES mailbox_connections (organization_id, id),
    CONSTRAINT fk_mauto_template FOREIGN KEY (organization_id, template_id)
        REFERENCES email_templates (organization_id, id),
    CONSTRAINT fk_mauto_authorized_by FOREIGN KEY (authorized_by) REFERENCES users (id),
    CONSTRAINT chk_mauto_trigger CHECK (trigger_type IN ('manual','schedule')),
    CONSTRAINT chk_mauto_schedule CHECK ((trigger_type = 'schedule') = (schedule IS NOT NULL)),
    CONSTRAINT chk_mauto_recipients CHECK (jsonb_typeof(recipients) = 'array' AND jsonb_array_length(recipients) BETWEEN 1 AND 20)
);
CREATE INDEX ix_mauto_due ON mail_automations (next_run_at) WHERE enabled AND NOT is_deleted;
SELECT apply_standard_triggers('mail_automations'::regclass, TRUE);

CREATE TABLE mail_automation_runs (
    id                 BIGINT GENERATED ALWAYS AS IDENTITY,
    organization_id    BIGINT       NOT NULL,
    automation_id      BIGINT       NOT NULL,
    scheduled_for      TIMESTAMPTZ  NOT NULL,
    status             VARCHAR(20)  NOT NULL,
    recipient_count    INTEGER      NOT NULL DEFAULT 0,
    skipped_count      INTEGER      NOT NULL DEFAULT 0,
    approved_by        BIGINT,
    approved_at        TIMESTAMPTZ,
    error              VARCHAR(300),
    created_date       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT pk_mail_automation_runs PRIMARY KEY (id),
    CONSTRAINT uq_mail_automation_runs_occurrence UNIQUE (automation_id, scheduled_for),
    CONSTRAINT fk_mar_automation FOREIGN KEY (organization_id, automation_id)
        REFERENCES mail_automations (organization_id, id),
    CONSTRAINT chk_mar_status CHECK (status IN ('awaiting_approval','queued','rejected','failed'))
);
ALTER TABLE mail_outbound_messages
    ADD CONSTRAINT fk_mout_run FOREIGN KEY (automation_run_id) REFERENCES mail_automation_runs (id);
