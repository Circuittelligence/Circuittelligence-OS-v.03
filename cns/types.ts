export interface CnsRuntimeState {
  runtime_id: string;
  agent_id: string;
  campaign_id?: string;
  line_of_inquiry: string;
  exploration_mode: string;
  current_checkpoint_id?: string;
  option_pool_ref?: string;
  taste_decision_required: boolean;
  status: 'running' | 'waiting' | 'completed' | 'failed' | 'archived';
  updated_at: string;
}

export interface CnsCheckpointArtifact {
  checkpoint_id: string;
  runtime_id: string;
  checkpoint_type: string;
  artifact_refs: string[];
  narrative_summary?: string;
  alternatives: string[];
  selection_request?: string;
  created_at: string;
}

export interface CnsConsultantEnvelope {
  consultant_id: string;
  runtime_id: string;
  recommendation: string;
  alternatives: string[];
  evidence_basis: Record<string, any>;
  risk_notes: string[];
  confidence?: string;
  environment_scope?: string;
  recency_window_days?: number;
  created_at: string;
}
