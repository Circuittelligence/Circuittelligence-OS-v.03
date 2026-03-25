export interface AepRuntimeState {
  runtime_id: string;
  agent_id: string;
  task_id?: string;
  phase: string;
  planner_state_ref?: string;
  auditor_state_ref?: string;
  polisher_state_ref?: string;
  current_attempt: number;
  max_attempts: number;
  active_lease_id?: string;
  deployment_plan_id?: string;
  audit_required: boolean;
  status: 'running' | 'waiting' | 'completed' | 'failed' | 'timeout';
  updated_at: string;
}

export interface AepPhaseEvent {
  phase_event_id: string;
  runtime_id: string;
  phase: string;
  input_ref?: string;
  output_ref?: string;
  decision?: string;
  notes?: string;
  recorded_at: string;
}

export interface AepOutcomeEnvelope {
  outcome_id: string;
  runtime_id: string;
  success: boolean;
  artifact_refs: string[];
  evidence_refs: string[];
  audit_summary: Record<string, any>;
  next_action?: string;
  completed_at: string;
}
