-- Row-Level Security policies for multi-tenant isolation.
-- Apply on VPS Postgres after creating an application role.
--
-- Usage:
--   1. Create an app role:  CREATE ROLE app_user LOGIN PASSWORD '...';
--   2. Grant schema usage:  GRANT USAGE ON SCHEMA core, hub, registry, agents, memory, aep, cns, ops TO app_user;
--   3. Grant table access:  GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA core, hub, ... TO app_user;
--   4. Apply this file:      psql -f ops/rls_policies.sql
--   5. SET app.current_tenant_id = '<uuid>' before each request in the connection pool.

-- Helper: all policies follow the same pattern:
--   tenant_id = current_setting('app.current_tenant_id')::uuid

-- ============================================================
-- core schema
-- ============================================================

ALTER TABLE core.tenants ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON core.tenants
  USING (tenant_id = current_setting('app.current_tenant_id')::uuid);

ALTER TABLE core.users ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON core.users
  USING (tenant_id = current_setting('app.current_tenant_id')::uuid);

ALTER TABLE core.sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON core.sessions
  USING (tenant_id = current_setting('app.current_tenant_id')::uuid);

-- ============================================================
-- hub schema
-- ============================================================

ALTER TABLE hub.kosmos_intents ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON hub.kosmos_intents
  USING (tenant_id = current_setting('app.current_tenant_id')::uuid);

ALTER TABLE hub.dispatch_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON hub.dispatch_requests
  USING (tenant_id = current_setting('app.current_tenant_id')::uuid);

ALTER TABLE hub.execution_leases ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON hub.execution_leases
  USING (tenant_id = current_setting('app.current_tenant_id')::uuid);

ALTER TABLE hub.execution_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON hub.execution_runs
  USING (tenant_id = current_setting('app.current_tenant_id')::uuid);

ALTER TABLE hub.execution_artifacts ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON hub.execution_artifacts
  USING (tenant_id = current_setting('app.current_tenant_id')::uuid);

-- execution_steps: no tenant_id column, secured via lease/run FK chain.
-- deployment_plans: global (no tenant_id), no RLS needed.
-- deployment_step_results: global, no RLS needed.

-- ============================================================
-- registry schema
-- ============================================================

-- skill_definitions, skill_manifests, api_definitions, playbook_templates,
-- native_skill_definitions: global registry data shared across tenants.
-- No RLS on these — they are read by all tenants.

ALTER TABLE registry.capability_policies ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON registry.capability_policies
  USING (tenant_id = current_setting('app.current_tenant_id')::uuid);

ALTER TABLE registry.capability_evidence ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON registry.capability_evidence
  USING (tenant_id = current_setting('app.current_tenant_id')::uuid);

ALTER TABLE registry.capability_selection_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON registry.capability_selection_requests
  USING (tenant_id = current_setting('app.current_tenant_id')::uuid);

-- ============================================================
-- agents schema
-- ============================================================

-- agent_definitions: global (no tenant_id), shared across tenants.

ALTER TABLE agents.agent_runtime_states ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON agents.agent_runtime_states
  USING (tenant_id = current_setting('app.current_tenant_id')::uuid);

-- agent_archive_records, agent_checkpoints, agent_lifecycle_events:
-- no direct tenant_id; secured via runtime FK chain.

-- ============================================================
-- memory schema
-- ============================================================

-- memory tables use agent_id, not tenant_id.
-- Cross-tenant isolation for memory requires agent_id scoping
-- through the agents.agent_definitions → agents.agent_runtime_states chain.
-- For direct RLS, the app must set app.current_agent_id.

-- ============================================================
-- Superuser bypass: table owners and superusers are NOT subject to RLS.
-- To enforce RLS on the table owner too, use FORCE ROW LEVEL SECURITY:
-- ============================================================

ALTER TABLE core.tenants FORCE ROW LEVEL SECURITY;
ALTER TABLE core.users FORCE ROW LEVEL SECURITY;
ALTER TABLE core.sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.kosmos_intents FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.dispatch_requests FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.execution_leases FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.execution_runs FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.execution_artifacts FORCE ROW LEVEL SECURITY;
ALTER TABLE registry.capability_policies FORCE ROW LEVEL SECURITY;
ALTER TABLE registry.capability_evidence FORCE ROW LEVEL SECURITY;
ALTER TABLE registry.capability_selection_requests FORCE ROW LEVEL SECURITY;
ALTER TABLE agents.agent_runtime_states FORCE ROW LEVEL SECURITY;
