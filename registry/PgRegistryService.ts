import type { RegistryService } from './RegistryService';
import type {
  SkillDefinition,
  SkillManifest,
  PlaybookTemplate,
  CapabilityEvidence,
} from './types';

/**
 * PgRegistryService
 *
 * Implements the RegistryService interface by proxying requests
 * to the HUB FastAPI backend, which owns the Postgres connection.
 *
 * The HUB already has all registry queries wired through registry_db.py.
 * This service acts as the TypeScript boundary that Cloudflare Workers
 * and Durable Objects use to query the registry without direct DB access.
 */
export class PgRegistryService implements RegistryService {
  private readonly hubUrl: string;

  constructor(hubUrl: string) {
    this.hubUrl = hubUrl.replace(/\/+$/, '');
  }

  async getSkillDefinition(skillId: string): Promise<SkillDefinition | null> {
    const res = await fetch(`${this.hubUrl}/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query_type: 'skill_definition',
        skill_id: skillId,
      }),
    });

    if (!res.ok) return null;

    const body = await res.json() as Record<string, any>;
    const skill = body.skill_definition ?? body.data ?? null;
    if (!skill || !skill.skill_id) return null;

    return {
      skill_id: skill.skill_id,
      registry_key: skill.registry_key ?? skill.skill_id,
      name: skill.name,
      display_name: skill.display_name ?? skill.name,
      domain: skill.domain,
      description: skill.description ?? '',
      status: skill.status ?? 'active',
      maturity: skill.maturity ?? 'unknown',
      owner: skill.owner ?? 'system',
      version: skill.version ?? '1.0.0',
      created_at: skill.created_at ?? new Date().toISOString(),
    };
  }

  async getSkillManifest(skillId: string, version: string): Promise<SkillManifest | null> {
    const res = await fetch(`${this.hubUrl}/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query_type: 'skill_manifest',
        skill_id: skillId,
        version,
      }),
    });

    if (!res.ok) return null;

    const body = await res.json() as Record<string, any>;
    const manifest = body.skill_manifest ?? body.data ?? null;
    if (!manifest || !manifest.manifest_id) return null;

    return {
      manifest_id: manifest.manifest_id,
      skill_id: manifest.skill_id ?? skillId,
      version: manifest.version ?? version,
      tool_required: manifest.tool_required ?? '',
      execution_type: manifest.execution_type ?? 'python_module',
      command: manifest.command ?? '',
      args_template: manifest.args_template ?? {},
      input_schema: manifest.input_schema ?? {},
      output_schema: manifest.output_schema ?? {},
      timeout_seconds: manifest.timeout_seconds ?? 30,
      retry_policy: manifest.retry_policy ?? {},
      forbidden_flags: manifest.forbidden_flags ?? [],
      side_effect_class: manifest.side_effect_class ?? 'none',
      requires_forma_authorized_execution: manifest.requires_forma_authorized_execution ?? false,
      substitution_policy: manifest.substitution_policy ?? 'forbid',
      created_at: manifest.created_at ?? new Date().toISOString(),
      deprecated_at: manifest.deprecated_at,
    };
  }

  async getPlaybookTemplate(playbookId: string): Promise<PlaybookTemplate | null> {
    const res = await fetch(`${this.hubUrl}/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query_type: 'playbook_template',
        playbook_id: playbookId,
      }),
    });

    if (!res.ok) return null;

    const body = await res.json() as Record<string, any>;
    const playbook = body.playbook_template ?? body.data ?? null;
    if (!playbook || !playbook.playbook_id) return null;

    return {
      playbook_id: playbook.playbook_id,
      name: playbook.name,
      domain: playbook.domain,
      goal_class: playbook.goal_class,
      allowed_skills: playbook.allowed_skills ?? [],
      allowed_apis: playbook.allowed_apis ?? [],
      allowed_step_classes: playbook.allowed_step_classes ?? [],
      forbidden_step_classes: playbook.forbidden_step_classes ?? [],
      preconditions: playbook.preconditions ?? [],
      health_checks: playbook.health_checks ?? [],
      rollback_strategy: playbook.rollback_strategy ?? {},
      checkpoint_policy: playbook.checkpoint_policy ?? {},
      human_gate_rules: playbook.human_gate_rules ?? [],
      version: playbook.version ?? '1.0.0',
      created_at: playbook.created_at ?? new Date().toISOString(),
    };
  }

  async queryCapabilities(
    domain: string,
    goalClass: string,
  ): Promise<{ skills: SkillDefinition[]; playbooks: PlaybookTemplate[] }> {
    const res = await fetch(`${this.hubUrl}/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query_type: 'capabilities',
        domain,
        goal_class: goalClass,
      }),
    });

    if (!res.ok) return { skills: [], playbooks: [] };

    const body = await res.json() as Record<string, any>;

    const rawSkills: any[] = body.skills ?? body.registry ?? [];
    const skills: SkillDefinition[] = rawSkills.map((s: any) => ({
      skill_id: s.skill_id ?? s.name,
      registry_key: s.registry_key ?? s.name,
      name: s.name,
      display_name: s.display_name ?? s.name,
      domain: s.domain ?? domain,
      description: s.description ?? '',
      status: s.status ?? 'active',
      maturity: s.maturity ?? 'unknown',
      owner: s.owner ?? 'system',
      version: s.version ?? '1.0.0',
      created_at: s.created_at ?? new Date().toISOString(),
    }));

    const rawPlaybooks: any[] = body.playbooks ?? [];
    const playbooks: PlaybookTemplate[] = rawPlaybooks.map((p: any) => ({
      playbook_id: p.playbook_id,
      name: p.name,
      domain: p.domain ?? domain,
      goal_class: p.goal_class ?? goalClass,
      allowed_skills: p.allowed_skills ?? [],
      allowed_apis: p.allowed_apis ?? [],
      allowed_step_classes: p.allowed_step_classes ?? [],
      forbidden_step_classes: p.forbidden_step_classes ?? [],
      preconditions: p.preconditions ?? [],
      health_checks: p.health_checks ?? [],
      rollback_strategy: p.rollback_strategy ?? {},
      checkpoint_policy: p.checkpoint_policy ?? {},
      human_gate_rules: p.human_gate_rules ?? [],
      version: p.version ?? '1.0.0',
      created_at: p.created_at ?? new Date().toISOString(),
    }));

    return { skills, playbooks };
  }

  async recordEvidence(evidence: CapabilityEvidence): Promise<void> {
    const res = await fetch(`${this.hubUrl}/telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_type: 'capability_evidence',
        evidence_id: evidence.evidence_id,
        capability_type: evidence.capability_type,
        capability_ref: evidence.capability_ref,
        tenant_id: evidence.tenant_id,
        environment_scope: evidence.environment_scope,
        run_id: evidence.run_id,
        success: evidence.success,
        duration_ms: evidence.duration_ms,
        schema_match: evidence.schema_match,
        policy_violation: evidence.policy_violation,
        drift_flags: evidence.drift_flags,
        recorded_at: evidence.recorded_at,
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Failed to record evidence: ${res.status} ${text}`);
    }
  }
}
