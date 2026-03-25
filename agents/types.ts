export interface AgentDefinition {
  agent_id: string;
  name: string;
  agent_class: string;
  responsibility_domain: string;
  execution_discipline: string;
  allowed_modes: string[];
  native_skills: string[];
  native_secret_scopes: string[];
  state_schema: Record<string, any>;
  experience_namespace: string;
  lifecycle_rules: Record<string, any>;
  version: string;
  created_at: string;
}

export interface AgentArchiveRecord {
  archive_id: string;
  agent_id: string;
  version: string;
  definition_ref: string;
  experience_memory_ref?: string;
  status: 'archived' | 'active' | 'deprecated';
  last_activated_at?: string;
  last_unloaded_at?: string;
}

export interface AgentRuntimeState {
  runtime_id: string;
  agent_id: string;
  archive_id: string;
  tenant_id: string;
  session_id?: string;
  current_task_id?: string;
  current_mode: string;
  current_phase?: string;
  active_lease_id?: string;
  attempt_counter: number;
  checkpoint_ref?: string;
  status: 'idle' | 'running' | 'waiting' | 'completed' | 'failed' | 'timeout';
  started_at: string;
  updated_at: string;
}

export interface AgentCheckpoint {
  checkpoint_id: string;
  runtime_id: string;
  phase: string;
  state_snapshot_ref: string;
  reasoning_summary?: string;
  next_expected_transition?: string;
  created_at: string;
}

export interface AgentLifecycleEvent {
  event_id: string;
  agent_id: string;
  runtime_id?: string;
  event_type: string;
  from_state?: string;
  to_state?: string;
  reason?: string;
  recorded_at: string;
}
