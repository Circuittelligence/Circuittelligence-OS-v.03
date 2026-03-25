export interface ResponsibilityAgentProfile {
  agent_id: string;
  responsibility_domain: string;
  allowed_modes: string[];
  preferred_playbook_classes: string[];
  experience_namespace: string;
  maintenance_pair_agent_id?: string;
  status: string;
}

export interface ResourceAgentProfile {
  agent_id: string;
  resource_domain: string;
  managed_surfaces: string[];
  maintenance_playbook_classes: string[];
  allowed_observation_classes: string[];
  escalation_targets: string[];
  status: string;
}

export interface MaintenanceRunbook {
  runbook_id: string;
  resource_domain: string;
  trigger_type: string;
  allowed_operations: string[];
  health_checks: Record<string, any>[];
  rollback_rules: Record<string, any>;
  checkpoint_policy: Record<string, any>;
  requires_human_gate: boolean;
  version: string;
  created_at: string;
}
