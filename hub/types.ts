export interface KosmosIntent {
  intent_id: string;
  tenant_id: string;
  agent_id?: string;
  session_id: string;
  domain: string;
  target_mode: string;
  requested_outcome: string;
  execution_payload: Record<string, any>;
  forma_stamp: 'ADMIT' | 'AUTHORIZED_EXECUTION';
  authorization_signature?: string;
  max_timeout_seconds: number;
  max_total_attempts: number;
  requires_human_gate: boolean;
  forbidden_flags: string[];
  side_effect_class: string;
  allow_checkpointing: boolean;
  issued_at: string;
  expires_at: string;
}

export interface HubDispatchRequest {
  dispatch_id: string;
  intent_id: string;
  tenant_id: string;
  agent_id: string;
  requested_capability_class: string;
  requested_scope: Record<string, any>;
  reasoning_summary?: string;
  context_refs: string[];
  requires_secrets: boolean;
  priority: number;
  created_at: string;
}

export interface ExecutionLease {
  lease_id: string;
  intent_id: string;
  tenant_id: string;
  agent_id: string;
  playbook_id?: string;
  authorized_skills: string[];
  authorized_apis: string[];
  authorized_operations: string[];
  constraints: Record<string, any>;
  status: 'issued' | 'active' | 'expired' | 'revoked' | 'consumed';
  issued_at: string;
  expires_at: string;
  revoked_at?: string;
}

export interface ExecutionRun {
  run_id: string;
  lease_id: string;
  intent_id: string;
  tenant_id: string;
  agent_id: string;
  status: 'running' | 'completed' | 'failed' | 'timeout' | 'cancelled';
  started_at: string;
  ended_at?: string;
  duration_ms?: number;
  result_ref?: string;
  error_class?: string;
  error_message?: string;
  retry_count: number;
  schema_conformant?: boolean;
  policy_violations: string[];
}

export interface ExecutionStep {
  step_id: string;
  run_id: string;
  sequence: number;
  operation_type: string;
  skill_id?: string;
  api_id?: string;
  input_ref?: string;
  output_ref?: string;
  status: 'running' | 'completed' | 'failed' | 'skipped';
  duration_ms?: number;
  checkpoint_written: boolean;
  notes?: string;
  created_at: string;
}

export interface ExecutionArtifact {
  artifact_id: string;
  run_id: string;
  tenant_id: string;
  artifact_type: string;
  storage_ref: string;
  schema_hash?: string;
  visibility: 'internal' | 'tenant' | 'public';
  produced_at: string;
}

export interface DeploymentPlan {
  deployment_plan_id: string;
  environment: string;
  target_surface: string;
  allowed_operations: string[];
  forbidden_operations: string[];
  preconditions: Record<string, any>[];
  health_checks: Record<string, any>[];
  rollback_strategy: Record<string, any>;
  promotion_rules: Record<string, any>;
  max_step_timeout: number;
  max_total_duration: number;
  requires_human_gate_for: string[];
  checkpoint_policy: Record<string, any>;
  created_at: string;
}

export interface DeploymentStepResult {
  step_result_id: string;
  deployment_plan_id: string;
  run_id: string;
  operation: string;
  observed_state: Record<string, any>;
  decision_taken?: string;
  rollback_triggered: boolean;
  recorded_at: string;
}
