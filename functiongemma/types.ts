export interface AgentCard {
  agent_card_id: string;
  agent_id: string;
  agent_class: string;
  responsibility_domain: string;
  current_goal: string;
  requested_mode: string;
  context_refs: string[];
  experience_summary_ref?: string;
  constraint_profile: Record<string, any>;
  issued_at: string;
}

export interface CapabilitySelectionRequest {
  request_id: string;
  agent_card_id: string;
  intent_id: string;
  tenant_id: string;
  domain: string;
  goal_class: string;
  requested_mode: string;
  candidate_constraints: Record<string, any>;
  environment_scope?: string;
  created_at: string;
}

export interface CapabilitySelectionResult {
  selection_id: string;
  request_id: string;
  recommended_playbook_id?: string;
  recommended_skills: string[];
  recommended_apis: string[];
  selection_rationale: Record<string, any>;
  confidence?: number;
  alternatives: string[];
  requires_human_gate: boolean;
  generated_at: string;
}

export interface LeaseAssemblyRecord {
  assembly_id: string;
  selection_id: string;
  playbook_id?: string;
  selected_skill_ids: string[];
  selected_api_ids: string[];
  selected_secret_scope_ids: string[];
  constraints_applied: Record<string, any>;
  registry_versions_used: Record<string, any>;
  assembled_at: string;
}
