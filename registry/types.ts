export interface SkillDefinition {
  skill_id: string;
  registry_key: string;
  name: string;
  display_name: string;
  domain: string;
  description: string;
  status: 'active' | 'restricted' | 'deprecated' | 'disabled';
  maturity: string;
  owner: string;
  version: string;
  created_at: string;
}

export interface SkillManifest {
  manifest_id: string;
  skill_id: string;
  version: string;
  tool_required: string;
  execution_type: 'mcp' | 'python_module' | 'cli' | 'api_protocol';
  command: string;
  args_template: Record<string, any>;
  input_schema: Record<string, any>;
  output_schema: Record<string, any>;
  timeout_seconds: number;
  retry_policy: Record<string, any>;
  forbidden_flags: string[];
  side_effect_class: string;
  requires_forma_authorized_execution: boolean;
  substitution_policy: 'forbid' | 'allow';
  created_at: string;
  deprecated_at?: string;
}

export interface ApiDefinition {
  api_id: string;
  name: string;
  provider: string;
  surface_class: string;
  auth_mode: string;
  input_schema: Record<string, any>;
  output_schema: Record<string, any>;
  rate_limit_class?: string;
  status: string;
  version: string;
  created_at: string;
}

export interface PlaybookTemplate {
  playbook_id: string;
  name: string;
  domain: string;
  goal_class: string;
  allowed_skills: string[];
  allowed_apis: string[];
  allowed_step_classes: string[];
  forbidden_step_classes: string[];
  preconditions: Record<string, any>[];
  health_checks: Record<string, any>[];
  rollback_strategy: Record<string, any>;
  checkpoint_policy: Record<string, any>;
  human_gate_rules: Record<string, any>[];
  version: string;
  created_at: string;
}

export interface CapabilityPolicy {
  policy_id: string;
  tenant_id?: string;
  domain: string;
  allowed_skill_ids: string[];
  allowed_api_ids: string[];
  forbidden_skill_ids: string[];
  forbidden_api_ids: string[];
  forbidden_flags: string[];
  max_timeout_seconds?: number;
  max_attempts?: number;
  requires_human_gate_for: string[];
  created_at: string;
}

export interface SecretScope {
  secret_scope_id: string;
  name: string;
  allowed_agent_classes: string[];
  allowed_skill_ids: string[];
  allowed_api_ids: string[];
  secret_keys: string[];
  issuance_policy: Record<string, any>;
  expiry_policy: Record<string, any>;
  created_at: string;
}

export interface CapabilityEvidence {
  evidence_id: string;
  capability_type: 'skill' | 'api' | 'playbook';
  capability_ref: string;
  tenant_id?: string;
  environment_scope?: string;
  run_id?: string;
  success: boolean;
  duration_ms?: number;
  schema_match?: boolean;
  policy_violation: boolean;
  drift_flags: string[];
  recorded_at: string;
}

export interface CapabilityAnnotation {
  annotation_id: string;
  capability_type: 'skill' | 'api' | 'playbook';
  capability_ref: string;
  annotation_type: string;
  recommendation?: string;
  confidence?: number;
  notes?: string;
  drift_flags: string[];
  last_verified_at?: string;
  written_by: string;
  created_at: string;
}

export interface NativeSkillDefinition {
  native_skill_id: string;
  name: string;
  description: string;
  input_schema: Record<string, any>;
  output_schema: Record<string, any>;
  allowed_agent_classes: string[];
  permanent: boolean;
}
