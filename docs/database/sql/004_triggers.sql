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
