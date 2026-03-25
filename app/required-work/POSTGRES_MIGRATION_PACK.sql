-- Circuittelligence OS Migration Pack
-- Generated from Architecture Specs

CREATE SCHEMA IF NOT EXISTS core;
CREATE SCHEMA IF NOT EXISTS hub;
CREATE SCHEMA IF NOT EXISTS registry;
CREATE SCHEMA IF NOT EXISTS agents;
CREATE SCHEMA IF NOT EXISTS memory;
CREATE SCHEMA IF NOT EXISTS aep;
CREATE SCHEMA IF NOT EXISTS cns;
CREATE SCHEMA IF NOT EXISTS ops;

create table core.tenants (
  tenant_id uuid primary key,
  slug text unique not null,
  display_name text not null,
  status text not null check (status in ('active','suspended','disabled')),
  environment text not null default 'prod',
  created_at timestamptz not null default now()
);

create table core.users (
  user_id uuid primary key,
  tenant_id uuid not null references core.tenants(tenant_id) on delete cascade,
  email text not null,
  display_name text,
  role text not null,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  unique (tenant_id, email)
);

create table core.sessions (
  session_id uuid primary key,
  tenant_id uuid not null references core.tenants(tenant_id) on delete cascade,
  user_id uuid references core.users(user_id) on delete set null,
  nomen_identity text not null,
  status text not null check (status in ('active','idle','expired','revoked')),
  started_at timestamptz not null default now(),
  ended_at timestamptz
);

create index idx_sessions_tenant_status on core.sessions (tenant_id, status);

create table hub.kosmos_intents (
  intent_id uuid primary key,
  tenant_id uuid not null references core.tenants(tenant_id) on delete cascade,
  agent_id uuid,
  session_id uuid not null references core.sessions(session_id) on delete cascade,
  domain text not null,
  target_mode text not null,
  requested_outcome text not null,
  execution_payload jsonb not null default '{}'::jsonb,
  forma_stamp text not null check (forma_stamp in ('ADMIT','AUTHORIZED_EXECUTION')),
  authorization_signature text,
  max_timeout_seconds integer not null check (max_timeout_seconds > 0 and max_timeout_seconds <= 300),
  max_total_attempts integer not null default 1 check (max_total_attempts > 0 and max_total_attempts <= 20),
  requires_human_gate boolean not null default false,
  forbidden_flags jsonb not null default '[]'::jsonb,
  side_effect_class text not null default 'none',
  allow_checkpointing boolean not null default true,
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index idx_kosmos_intents_tenant_session on hub.kosmos_intents (tenant_id, session_id);

create index idx_kosmos_intents_domain on hub.kosmos_intents (domain, target_mode);

create table hub.dispatch_requests (
  dispatch_id uuid primary key,
  intent_id uuid not null references hub.kosmos_intents(intent_id) on delete cascade,
  tenant_id uuid not null references core.tenants(tenant_id) on delete cascade,
  agent_id uuid not null,
  requested_capability_class text not null,
  requested_scope jsonb not null default '{}'::jsonb,
  reasoning_summary text,
  context_refs jsonb not null default '[]'::jsonb,
  requires_secrets boolean not null default false,
  priority integer not null default 5,
  created_at timestamptz not null default now()
);

create index idx_dispatch_requests_intent on hub.dispatch_requests (intent_id);

create table hub.execution_leases (
  lease_id uuid primary key,
  intent_id uuid not null references hub.kosmos_intents(intent_id) on delete cascade,
  tenant_id uuid not null references core.tenants(tenant_id) on delete cascade,
  agent_id uuid not null,
  playbook_id uuid,
  authorized_skills jsonb not null default '[]'::jsonb,
  authorized_apis jsonb not null default '[]'::jsonb,
  authorized_operations jsonb not null default '[]'::jsonb,
  constraints jsonb not null default '{}'::jsonb,
  status text not null check (status in ('issued','active','expired','revoked','consumed')),
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);

create index idx_execution_leases_intent on hub.execution_leases (intent_id, status);

create index idx_execution_leases_agent on hub.execution_leases (agent_id, status);

create table hub.execution_runs (
  run_id uuid primary key,
  lease_id uuid not null references hub.execution_leases(lease_id) on delete cascade,
  intent_id uuid not null references hub.kosmos_intents(intent_id) on delete cascade,
  tenant_id uuid not null references core.tenants(tenant_id) on delete cascade,
  agent_id uuid not null,
  status text not null check (status in ('running','completed','failed','timeout','cancelled')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  duration_ms integer,
  result_ref text,
  error_class text,
  error_message text,
  retry_count integer not null default 0,
  schema_conformant boolean,
  policy_violations jsonb not null default '[]'::jsonb
);

create index idx_execution_runs_tenant_status on hub.execution_runs (tenant_id, status);

create index idx_execution_runs_lease on hub.execution_runs (lease_id);

create table hub.execution_steps (
  step_id uuid primary key,
  run_id uuid not null references hub.execution_runs(run_id) on delete cascade,
  sequence integer not null,
  operation_type text not null,
  skill_id uuid,
  api_id uuid,
  input_ref text,
  output_ref text,
  status text not null check (status in ('running','completed','failed','skipped')),
  duration_ms integer,
  checkpoint_written boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  unique (run_id, sequence)
);

create index idx_execution_steps_run on hub.execution_steps (run_id, sequence);

create table hub.execution_artifacts (
  artifact_id uuid primary key,
  run_id uuid not null references hub.execution_runs(run_id) on delete cascade,
  tenant_id uuid not null references core.tenants(tenant_id) on delete cascade,
  artifact_type text not null,
  storage_ref text not null,
  schema_hash text,
  visibility text not null default 'tenant' check (visibility in ('internal','tenant','public')),
  produced_at timestamptz not null default now()
);

create index idx_execution_artifacts_run on hub.execution_artifacts (run_id);

create table registry.skill_definitions (
  skill_id uuid primary key,
  registry_key text unique not null,
  name text not null,
  display_name text not null,
  domain text not null,
  description text not null,
  status text not null check (status in ('active','restricted','deprecated','disabled')),
  maturity text not null,
  owner text not null,
  version text not null,
  created_at timestamptz not null default now()
);

create table registry.skill_manifests (
  manifest_id uuid primary key,
  skill_id uuid not null references registry.skill_definitions(skill_id) on delete cascade,
  version text not null,
  tool_required text not null,
  execution_type text not null,
  command text not null,
  args_template jsonb not null,
  input_schema jsonb not null,
  output_schema jsonb not null,
  timeout_seconds integer not null,
  retry_policy jsonb not null default '{}'::jsonb,
  forbidden_flags jsonb not null default '[]'::jsonb,
  side_effect_class text not null,
  requires_forma_authorized_execution boolean not null default true,
  substitution_policy text not null default 'forbid',
  created_at timestamptz not null default now(),
  deprecated_at timestamptz,
  unique (skill_id, version)
);

create index idx_skill_manifests_skill on registry.skill_manifests (skill_id, version);

create table registry.api_definitions (
  api_id uuid primary key,
  name text unique not null,
  provider text not null,
  surface_class text not null,
  auth_mode text not null,
  input_schema jsonb not null,
  output_schema jsonb not null,
  rate_limit_class text,
  status text not null,
  version text not null,
  created_at timestamptz not null default now()
);

create table registry.playbook_templates (
  playbook_id uuid primary key,
  name text unique not null,
  domain text not null,
  goal_class text not null,
  allowed_skills jsonb not null default '[]'::jsonb,
  allowed_apis jsonb not null default '[]'::jsonb,
  allowed_step_classes jsonb not null default '[]'::jsonb,
  forbidden_step_classes jsonb not null default '[]'::jsonb,
  preconditions jsonb not null default '[]'::jsonb,
  health_checks jsonb not null default '[]'::jsonb,
  rollback_strategy jsonb not null default '{}'::jsonb,
  checkpoint_policy jsonb not null default '{}'::jsonb,
  human_gate_rules jsonb not null default '[]'::jsonb,
  version text not null,
  created_at timestamptz not null default now()
);

create table registry.capability_policies (
  policy_id uuid primary key,
  tenant_id uuid references core.tenants(tenant_id) on delete cascade,
  domain text not null,
  allowed_skill_ids jsonb not null default '[]'::jsonb,
  allowed_api_ids jsonb not null default '[]'::jsonb,
  forbidden_skill_ids jsonb not null default '[]'::jsonb,
  forbidden_api_ids jsonb not null default '[]'::jsonb,
  forbidden_flags jsonb not null default '[]'::jsonb,
  max_timeout_seconds integer,
  max_attempts integer,
  requires_human_gate_for jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table registry.secret_scopes (
  secret_scope_id uuid primary key,
  name text unique not null,
  allowed_agent_classes jsonb not null default '[]'::jsonb,
  allowed_skill_ids jsonb not null default '[]'::jsonb,
  allowed_api_ids jsonb not null default '[]'::jsonb,
  secret_keys jsonb not null default '[]'::jsonb,
  issuance_policy jsonb not null default '{}'::jsonb,
  expiry_policy jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table registry.capability_evidence (
  evidence_id uuid primary key,
  capability_type text not null check (capability_type in ('skill','api','playbook')),
  capability_ref uuid not null,
  tenant_id uuid references core.tenants(tenant_id) on delete cascade,
  environment_scope text,
  run_id uuid references hub.execution_runs(run_id) on delete set null,
  success boolean not null,
  duration_ms integer,
  schema_match boolean,
  policy_violation boolean not null default false,
  drift_flags jsonb not null default '[]'::jsonb,
  recorded_at timestamptz not null default now()
);

create index idx_capability_evidence_ref on registry.capability_evidence (capability_type, capability_ref, recorded_at desc);

create table registry.capability_annotations (
  annotation_id uuid primary key,
  capability_type text not null check (capability_type in ('skill','api','playbook')),
  capability_ref uuid not null,
  annotation_type text not null,
  recommendation text,
  confidence numeric(5,4),
  notes text,
  drift_flags jsonb not null default '[]'::jsonb,
  last_verified_at timestamptz,
  written_by text not null,
  created_at timestamptz not null default now()
);

create index idx_capability_annotations_ref on registry.capability_annotations (capability_type, capability_ref, created_at desc);

create table registry.agent_cards (
  agent_card_id uuid primary key,
  agent_id uuid not null,
  agent_class text not null,
  responsibility_domain text not null,
  current_goal text not null,
  requested_mode text not null,
  context_refs jsonb not null default '[]'::jsonb,
  experience_summary_ref uuid,
  constraint_profile jsonb not null default '{}'::jsonb,
  issued_at timestamptz not null default now()
);

create table registry.capability_selection_requests (
  request_id uuid primary key,
  agent_card_id uuid not null references registry.agent_cards(agent_card_id) on delete cascade,
  intent_id uuid not null references hub.kosmos_intents(intent_id) on delete cascade,
  tenant_id uuid not null references core.tenants(tenant_id) on delete cascade,
  domain text not null,
  goal_class text not null,
  requested_mode text not null,
  candidate_constraints jsonb not null default '{}'::jsonb,
  environment_scope text,
  created_at timestamptz not null default now()
);

create table registry.capability_selection_results (
  selection_id uuid primary key,
  request_id uuid not null references registry.capability_selection_requests(request_id) on delete cascade,
  recommended_playbook_id uuid references registry.playbook_templates(playbook_id) on delete set null,
  recommended_skills jsonb not null default '[]'::jsonb,
  recommended_apis jsonb not null default '[]'::jsonb,
  selection_rationale jsonb not null default '{}'::jsonb,
  confidence numeric(5,4),
  alternatives jsonb not null default '[]'::jsonb,
  requires_human_gate boolean not null default false,
  generated_at timestamptz not null default now()
);

create table registry.lease_assembly_records (
  assembly_id uuid primary key,
  selection_id uuid not null references registry.capability_selection_results(selection_id) on delete cascade,
  playbook_id uuid references registry.playbook_templates(playbook_id) on delete set null,
  selected_skill_ids jsonb not null default '[]'::jsonb,
  selected_api_ids jsonb not null default '[]'::jsonb,
  selected_secret_scope_ids jsonb not null default '[]'::jsonb,
  constraints_applied jsonb not null default '{}'::jsonb,
  registry_versions_used jsonb not null default '{}'::jsonb,
  assembled_at timestamptz not null default now()
);

create table agents.agent_definitions (
  agent_id uuid primary key,
  name text not null,
  agent_class text not null,
  responsibility_domain text not null,
  execution_discipline text not null,
  allowed_modes jsonb not null default '[]'::jsonb,
  native_skills jsonb not null default '["hub_dispatch","secrets_store_access"]'::jsonb,
  native_secret_scopes jsonb not null default '[]'::jsonb,
  state_schema jsonb not null default '{}'::jsonb,
  experience_namespace text not null,
  lifecycle_rules jsonb not null default '{}'::jsonb,
  version text not null,
  created_at timestamptz not null default now()
);

create table agents.agent_archive_records (
  archive_id uuid primary key,
  agent_id uuid not null references agents.agent_definitions(agent_id) on delete cascade,
  version text not null,
  definition_ref uuid not null references agents.agent_definitions(agent_id) on delete cascade,
  experience_memory_ref uuid,
  status text not null check (status in ('archived','active','deprecated')),
  last_activated_at timestamptz,
  last_unloaded_at timestamptz
);

create table agents.agent_runtime_states (
  runtime_id uuid primary key,
  agent_id uuid not null references agents.agent_definitions(agent_id) on delete cascade,
  archive_id uuid not null references agents.agent_archive_records(archive_id) on delete cascade,
  tenant_id uuid not null references core.tenants(tenant_id) on delete cascade,
  session_id uuid references core.sessions(session_id) on delete cascade,
  current_task_id uuid,
  current_mode text not null,
  current_phase text,
  active_lease_id uuid references hub.execution_leases(lease_id) on delete set null,
  attempt_counter integer not null default 0,
  checkpoint_ref uuid,
  status text not null check (status in ('idle','running','waiting','completed','failed','timeout')),
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_agent_runtime_states_agent on agents.agent_runtime_states (agent_id, status);

create table agents.agent_checkpoints (
  checkpoint_id uuid primary key,
  runtime_id uuid not null references agents.agent_runtime_states(runtime_id) on delete cascade,
  phase text not null,
  state_snapshot_ref text not null,
  reasoning_summary text,
  next_expected_transition text,
  created_at timestamptz not null default now()
);

create index idx_agent_checkpoints_runtime on agents.agent_checkpoints (runtime_id, created_at desc);

create table agents.agent_lifecycle_events (
  event_id uuid primary key,
  agent_id uuid not null references agents.agent_definitions(agent_id) on delete cascade,
  runtime_id uuid references agents.agent_runtime_states(runtime_id) on delete cascade,
  event_type text not null,
  from_state text,
  to_state text,
  reason text,
  recorded_at timestamptz not null default now()
);

create index idx_agent_lifecycle_events_agent on agents.agent_lifecycle_events (agent_id, recorded_at desc);

create table memory.agent_experience_nodes (
  experience_node_id uuid primary key,
  agent_id uuid not null references agents.agent_definitions(agent_id) on delete cascade,
  domain text not null,
  pattern_type text not null,
  statement text not null,
  context_hash text not null,
  alpha numeric(10,4) not null default 0,
  beta numeric(10,4) not null default 0,
  last_used_at timestamptz,
  weight numeric(10,4) not null default 0,
  decay_half_life integer not null default 2592000,
  source_run_ids jsonb not null default '[]'::jsonb,
  status text not null default 'active' check (status in ('active','demoted','retired'))
);

create index idx_agent_experience_nodes_agent on memory.agent_experience_nodes (agent_id, domain, status);

create table memory.agent_experience_edges (
  edge_id uuid primary key,
  agent_id uuid not null references agents.agent_definitions(agent_id) on delete cascade,
  from_node_id uuid not null references memory.agent_experience_nodes(experience_node_id) on delete cascade,
  to_node_id uuid not null references memory.agent_experience_nodes(experience_node_id) on delete cascade,
  relation_type text not null,
  weight numeric(10,4) not null default 0,
  last_reinforced_at timestamptz
);

create index idx_agent_experience_edges_agent on memory.agent_experience_edges (agent_id);

create table memory.experience_update_events (
  update_id uuid primary key,
  agent_id uuid not null references agents.agent_definitions(agent_id) on delete cascade,
  run_id uuid references hub.execution_runs(run_id) on delete set null,
  experience_node_id uuid not null references memory.agent_experience_nodes(experience_node_id) on delete cascade,
  outcome text not null check (outcome in ('success','failure','partial')),
  delta_alpha numeric(10,4) not null default 0,
  delta_beta numeric(10,4) not null default 0,
  decayed_score_before numeric(10,4),
  score_after numeric(10,4),
  updated_at timestamptz not null default now()
);

create index idx_experience_update_events_agent on memory.experience_update_events (agent_id, updated_at desc);

create table memory.experience_summaries (
  summary_id uuid primary key,
  agent_id uuid not null references agents.agent_definitions(agent_id) on delete cascade,
  domain text not null,
  top_patterns jsonb not null default '[]'::jsonb,
  demoted_patterns jsonb not null default '[]'::jsonb,
  recent_failures jsonb not null default '[]'::jsonb,
  preferred_routes jsonb not null default '[]'::jsonb,
  vendor_reliability_notes jsonb not null default '[]'::jsonb,
  generated_at timestamptz not null default now()
);

create index idx_experience_summaries_agent on memory.experience_summaries (agent_id, generated_at desc);

create table aep.runtime_states (
  runtime_id uuid primary key,
  agent_id uuid not null references agents.agent_definitions(agent_id) on delete cascade,
  task_id uuid,
  phase text not null,
  planner_state_ref text,
  auditor_state_ref text,
  polisher_state_ref text,
  current_attempt integer not null default 0,
  max_attempts integer not null default 3,
  active_lease_id uuid references hub.execution_leases(lease_id) on delete set null,
  deployment_plan_id uuid,
  audit_required boolean not null default true,
  status text not null check (status in ('running','waiting','completed','failed','timeout')),
  updated_at timestamptz not null default now()
);

create table aep.phase_events (
  phase_event_id uuid primary key,
  runtime_id uuid not null references aep.runtime_states(runtime_id) on delete cascade,
  phase text not null,
  input_ref text,
  output_ref text,
  decision text,
  notes text,
  recorded_at timestamptz not null default now()
);

create index idx_aep_phase_events_runtime on aep.phase_events (runtime_id, recorded_at);

create table aep.outcome_envelopes (
  outcome_id uuid primary key,
  runtime_id uuid not null references aep.runtime_states(runtime_id) on delete cascade,
  success boolean not null,
  artifact_refs jsonb not null default '[]'::jsonb,
  evidence_refs jsonb not null default '[]'::jsonb,
  audit_summary jsonb not null default '{}'::jsonb,
  next_action text,
  completed_at timestamptz not null default now()
);

create table cns.runtime_states (
  runtime_id uuid primary key,
  agent_id uuid not null references agents.agent_definitions(agent_id) on delete cascade,
  campaign_id uuid,
  line_of_inquiry text not null,
  exploration_mode text not null,
  current_checkpoint_id uuid,
  option_pool_ref text,
  taste_decision_required boolean not null default false,
  status text not null check (status in ('running','waiting','completed','failed','archived')),
  updated_at timestamptz not null default now()
);

create table cns.checkpoint_artifacts (
  checkpoint_id uuid primary key,
  runtime_id uuid not null references cns.runtime_states(runtime_id) on delete cascade,
  checkpoint_type text not null,
  artifact_refs jsonb not null default '[]'::jsonb,
  narrative_summary text,
  alternatives jsonb not null default '[]'::jsonb,
  selection_request text,
  created_at timestamptz not null default now()
);

create table cns.consultant_envelopes (
  consultant_id uuid primary key,
  runtime_id uuid not null references cns.runtime_states(runtime_id) on delete cascade,
  recommendation text not null,
  alternatives jsonb not null default '[]'::jsonb,
  evidence_basis jsonb not null default '{}'::jsonb,
  risk_notes jsonb not null default '[]'::jsonb,
  confidence text,
  environment_scope text,
  recency_window_days integer,
  created_at timestamptz not null default now()
);

create table ops.responsibility_agent_profiles (
  agent_id uuid primary key references agents.agent_definitions(agent_id) on delete cascade,
  responsibility_domain text not null,
  allowed_modes jsonb not null default '[]'::jsonb,
  preferred_playbook_classes jsonb not null default '[]'::jsonb,
  experience_namespace text not null,
  maintenance_pair_agent_id uuid,
  status text not null default 'active'
);

create table ops.resource_agent_profiles (
  agent_id uuid primary key references agents.agent_definitions(agent_id) on delete cascade,
  resource_domain text not null,
  managed_surfaces jsonb not null default '[]'::jsonb,
  maintenance_playbook_classes jsonb not null default '[]'::jsonb,
  allowed_observation_classes jsonb not null default '[]'::jsonb,
  escalation_targets jsonb not null default '[]'::jsonb,
  status text not null default 'active'
);

create table ops.maintenance_runbooks (
  runbook_id uuid primary key,
  resource_domain text not null,
  trigger_type text not null,
  allowed_operations jsonb not null default '[]'::jsonb,
  health_checks jsonb not null default '[]'::jsonb,
  rollback_rules jsonb not null default '{}'::jsonb,
  checkpoint_policy jsonb not null default '{}'::jsonb,
  requires_human_gate boolean not null default false,
  version text not null,
  created_at timestamptz not null default now()
);

create table hub.deployment_plans (
  deployment_plan_id uuid primary key,
  environment text not null,
  target_surface text not null,
  allowed_operations jsonb not null default '[]'::jsonb,
  forbidden_operations jsonb not null default '[]'::jsonb,
  preconditions jsonb not null default '[]'::jsonb,
  health_checks jsonb not null default '[]'::jsonb,
  rollback_strategy jsonb not null default '{}'::jsonb,
  promotion_rules jsonb not null default '{}'::jsonb,
  max_step_timeout integer not null,
  max_total_duration integer not null,
  requires_human_gate_for jsonb not null default '[]'::jsonb,
  checkpoint_policy jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table hub.deployment_step_results (
  step_result_id uuid primary key,
  deployment_plan_id uuid not null references hub.deployment_plans(deployment_plan_id) on delete cascade,
  run_id uuid not null references hub.execution_runs(run_id) on delete cascade,
  operation text not null,
  observed_state jsonb not null default '{}'::jsonb,
  decision_taken text,
  rollback_triggered boolean not null default false,
  recorded_at timestamptz not null default now()
);

create table registry.native_skill_definitions (
  native_skill_id uuid primary key,
  name text unique not null,
  description text not null,
  input_schema jsonb not null,
  output_schema jsonb not null,
  allowed_agent_classes jsonb not null default '[]'::jsonb,
  permanent boolean not null default true
);
