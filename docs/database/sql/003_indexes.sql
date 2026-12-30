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
