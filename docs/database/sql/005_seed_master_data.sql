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
