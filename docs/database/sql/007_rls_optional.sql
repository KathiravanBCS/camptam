-- =============================================================================
-- 007  OPTIONAL defence-in-depth: PostgreSQL Row Level Security per tenant.
-- Not applied by default. Composite FKs already stop cross-tenant references;
-- RLS additionally stops cross-tenant READS when a query forgets the filter.
-- Backend must run, per transaction:  SELECT set_config('app.current_organization_id','<id>',true);
-- Requires the app to connect as a NON-owner role (owners bypass RLS unless FORCE).
-- Webhook ingress that must look a connection up before the org is known should
-- use a dedicated SECURITY DEFINER function or a separate privileged role.
-- =============================================================================
DO $$
DECLARE t TEXT;
BEGIN
  FOR t IN SELECT c.table_name FROM information_schema.columns c
            JOIN information_schema.tables tb ON tb.table_name = c.table_name AND tb.table_schema = c.table_schema
           WHERE c.table_schema = current_schema() AND c.column_name = 'organization_id' AND tb.table_type = 'BASE TABLE'
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
        USING (organization_id = NULLIF(current_setting('app.current_organization_id', true), '')::BIGINT)
        WITH CHECK (organization_id = NULLIF(current_setting('app.current_organization_id', true), '')::BIGINT)$p$, t);
  END LOOP;
END $$;
