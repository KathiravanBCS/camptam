-- =============================================================================
-- 008  Sample INSERTs (codes are generated, never supplied) and sample SELECTs.
-- Wrapped in a transaction and ROLLED BACK: safe to run on a dev database.
-- The backend sets the actor once per transaction with set_config(..., true).
-- =============================================================================
BEGIN;
SELECT set_config('app.current_user_id', '1', true);

-- 1. user -> USER0001
INSERT INTO users (first_name, last_name, email, password_hash, account_status, email_verified)
VALUES ('Asha', 'Rao', 'asha@example.com', '$argon2id$v=19$...sample...', 'active', TRUE);

-- 2. organisation + owner membership (same transaction) -> ORG0001, MEM0001
WITH org AS (
  INSERT INTO organizations (name, slug, industry, country, timezone)
  VALUES ('Acme Traders', 'acme-traders', 'Retail', 'India', 'Asia/Kolkata') RETURNING id)
INSERT INTO organization_members (organization_id, user_id, role, status, joined_at)
SELECT org.id, u.id, 'owner', 'active', NOW() FROM org, users u WHERE u.email = 'asha@example.com';

-- 3. Brevo connection (ciphertext is produced by the backend, never plaintext) -> CONN0001
INSERT INTO organization_provider_connections
  (organization_id, provider_id, connection_name, connection_mode, credentials_encrypted, provider_config, is_default, connection_status)
SELECT o.id, p.id, 'Brevo (own account)', 'customer_owned', 'v1:BASE64IV:BASE64CIPHERTEXT:BASE64TAG',
       '{"webhook_auth":"bearer","region":"eu"}', TRUE, 'verified'
  FROM organizations o, email_providers p WHERE o.slug = 'acme-traders' AND p.provider_code = 'brevo';

-- 4. sender identity -> SEND0001
INSERT INTO email_sender_identities (organization_id, provider_connection_id, sender_name, sender_email, domain, verification_status, is_default)
SELECT c.organization_id, c.id, 'Acme Offers', 'offers@acme.example', 'acme.example', 'verified', TRUE
  FROM organization_provider_connections c WHERE c.connection_name = 'Brevo (own account)';

-- 5. contacts, list, tag, consent -> CONT0001.., CLST0001, CLMB0001, TAG0001, CTAG0001, CONS0001
INSERT INTO contacts (organization_id, first_name, email, country, custom_fields)
SELECT o.id, v.n, v.e, 'India', v.cf::jsonb FROM organizations o,
  (VALUES ('Ravi','ravi@example.com','{"city":"Chennai","plan":"gold"}'),
          ('Meena','meena@example.com','{"city":"Madurai"}')) v(n,e,cf)
 WHERE o.slug = 'acme-traders';

INSERT INTO contact_lists (organization_id, list_name, description)
SELECT id, 'Newsletter', 'Monthly newsletter' FROM organizations WHERE slug = 'acme-traders';

INSERT INTO contact_list_members (organization_id, contact_list_id, contact_id)
SELECT c.organization_id, l.id, c.id FROM contacts c JOIN contact_lists l ON l.organization_id = c.organization_id;

INSERT INTO contact_tags (organization_id, tag_name) SELECT id, 'vip' FROM organizations WHERE slug = 'acme-traders';
INSERT INTO contact_tag_mappings (organization_id, contact_id, tag_id)
SELECT c.organization_id, c.id, t.id FROM contacts c JOIN contact_tags t ON t.organization_id = c.organization_id WHERE c.email = 'ravi@example.com';

INSERT INTO contact_consent (organization_id, contact_id, channel, consent_status, consent_source, ip_address, evidence)
SELECT organization_id, id, 'email', 'granted', 'signup_form', '203.0.113.7', '{"form":"footer","user_agent":"Mozilla/5.0"}' FROM contacts;

-- 6. template (an automatic version 1 is created) -> TEMP0001, TVRS0001
INSERT INTO email_templates (organization_id, template_name, subject, html_content, plain_text_content, category, status)
SELECT id, 'Diwali offer', 'Diwali offers inside', '<h1>Hello {{first_name}}</h1>', 'Hello {{first_name}}', 'promotional', 'active'
  FROM organizations WHERE slug = 'acme-traders';
-- editing creates version 2
SELECT set_config('app.change_description', 'Added CTA', true);
UPDATE email_templates SET html_content = '<h1>Hello {{first_name}}</h1><a href="https://acme.example">Shop</a>' WHERE template_name = 'Diwali offer';

-- 7. campaign + recipients (snapshot only sendable contacts) -> CAMP0001, CRCP0001..
INSERT INTO campaigns (organization_id, campaign_name, email_template_id, email_template_version_id, provider_connection_id,
                       sender_identity_id, subject, preview_text, campaign_status)
SELECT t.organization_id, 'Diwali blast', t.id,
       (SELECT v.id FROM email_template_versions v WHERE v.email_template_id = t.id ORDER BY version_number DESC LIMIT 1),
       s.provider_connection_id, s.id, t.subject, 'Up to 40% off', 'draft'
  FROM email_templates t JOIN email_sender_identities s ON s.organization_id = t.organization_id WHERE t.template_name = 'Diwali offer';

INSERT INTO campaign_recipients (organization_id, campaign_id, contact_id, recipient_email)
SELECT c.organization_id, ca.id, c.id, c.email FROM v_sendable_email_contacts c JOIN campaigns ca ON ca.organization_id = c.organization_id;

-- 8. a webhook arrives, idempotently (duplicate delivery is silently ignored) -> PWEV0001
INSERT INTO provider_webhook_events (organization_id, provider_connection_id, provider_event_id, event_type, payload, verification_method, signature_verified)
SELECT organization_id, id, 'sha256:abc123', 'delivered', '{"event":"delivered","message-id":"<m1@smtp-relay.brevo.com>"}', 'bearer_token', TRUE
  FROM organization_provider_connections
ON CONFLICT (provider_connection_id, provider_event_id) WHERE NOT is_deleted DO NOTHING;
INSERT INTO provider_webhook_events (organization_id, provider_connection_id, provider_event_id, event_type, payload, verification_method, signature_verified)
SELECT organization_id, id, 'sha256:abc123', 'delivered', '{}', 'bearer_token', TRUE
  FROM organization_provider_connections
ON CONFLICT (provider_connection_id, provider_event_id) WHERE NOT is_deleted DO NOTHING;   -- 0 rows

-- ------------------------------- SELECTS -------------------------------------
\echo '--- generated codes'
SELECT 'users' t, unique_code FROM users UNION ALL SELECT 'organizations', unique_code FROM organizations
UNION ALL SELECT 'contacts', unique_code FROM contacts UNION ALL SELECT 'templates', unique_code FROM email_templates
UNION ALL SELECT 'versions', unique_code FROM email_template_versions UNION ALL SELECT 'campaign', unique_code FROM campaigns ORDER BY 1, 2;

\echo '--- organisation members with user (tenant-scoped)'
SELECT o.unique_code AS org, m.unique_code AS member, u.unique_code AS "user", u.email, m.role
  FROM organization_members m
  JOIN organizations o ON o.id = m.organization_id AND NOT o.is_deleted
  JOIN users u ON u.id = m.user_id AND NOT u.is_deleted
 WHERE m.organization_id = (SELECT id FROM organizations WHERE slug = 'acme-traders') AND NOT m.is_deleted;

\echo '--- campaign -> template version -> connection -> provider -> sender'
SELECT ca.unique_code AS campaign, tv.unique_code AS version, tv.version_number, c.unique_code AS connection,
       p.provider_code, s.sender_email, count(cr.id) AS recipients
  FROM campaigns ca
  JOIN email_template_versions tv ON tv.id = ca.email_template_version_id
  JOIN organization_provider_connections c ON c.id = ca.provider_connection_id
  JOIN email_providers p ON p.id = c.provider_id
  JOIN email_sender_identities s ON s.id = ca.sender_identity_id
  LEFT JOIN campaign_recipients cr ON cr.campaign_id = ca.id AND NOT cr.is_deleted
 WHERE ca.organization_id = (SELECT id FROM organizations WHERE slug = 'acme-traders') AND NOT ca.is_deleted
 GROUP BY 1,2,3,4,5,6;

\echo '--- contacts with lists, tags and current email consent'
SELECT c.unique_code, c.email, string_agg(DISTINCT l.list_name, ',') AS lists, string_agg(DISTINCT t.tag_name, ',') AS tags, cc.consent_status
  FROM contacts c
  LEFT JOIN contact_list_members m ON m.contact_id = c.id AND NOT m.is_deleted
  LEFT JOIN contact_lists l ON l.id = m.contact_list_id
  LEFT JOIN contact_tag_mappings tm ON tm.contact_id = c.id AND NOT tm.is_deleted
  LEFT JOIN contact_tags t ON t.id = tm.tag_id
  LEFT JOIN v_contact_current_consent cc ON cc.contact_id = c.id AND cc.channel = 'email'
 WHERE c.organization_id = (SELECT id FROM organizations WHERE slug = 'acme-traders') AND NOT c.is_deleted
 GROUP BY c.id, c.unique_code, c.email, cc.consent_status ORDER BY c.id;

\echo '--- segmentation example: JSONB custom field + country'
SELECT unique_code, email FROM contacts
 WHERE organization_id = (SELECT id FROM organizations WHERE slug = 'acme-traders')
   AND NOT is_deleted AND custom_fields @> '{"city":"Chennai"}' AND country = 'India';

\echo '--- soft delete: audit columns filled by the database, not the client'
UPDATE contacts SET is_deleted = TRUE WHERE email = 'meena@example.com';
SELECT unique_code, is_deleted, created_by, modified_by, deleted_by, deleted_date IS NOT NULL AS has_deleted_date FROM contacts ORDER BY id;

ROLLBACK;
