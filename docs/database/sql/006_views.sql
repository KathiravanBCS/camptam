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
