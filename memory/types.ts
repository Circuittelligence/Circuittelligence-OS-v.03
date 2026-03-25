export interface AgentExperienceNode {
  experience_node_id: string;
  agent_id: string;
  domain: string;
  pattern_type: string;
  statement: string;
  context_hash: string;
  alpha: number;
  beta: number;
  last_used_at?: string;
  weight: number;
  decay_half_life: number;
  source_run_ids: string[];
  status: 'active' | 'demoted' | 'retired';
}

export interface AgentExperienceEdge {
  edge_id: string;
  agent_id: string;
  from_node_id: string;
  to_node_id: string;
  relation_type: string;
  weight: number;
  last_reinforced_at?: string;
}

export interface ExperienceUpdateEvent {
  update_id: string;
  agent_id: string;
  run_id?: string;
  experience_node_id: string;
  outcome: 'success' | 'failure' | 'partial';
  delta_alpha: number;
  delta_beta: number;
  decayed_score_before?: number;
  score_after?: number;
  updated_at: string;
}

export interface ExperienceSummary {
  summary_id: string;
  agent_id: string;
  domain: string;
  top_patterns: string[];
  demoted_patterns: string[];
  recent_failures: string[];
  preferred_routes: string[];
  vendor_reliability_notes: string[];
  generated_at: string;
}
