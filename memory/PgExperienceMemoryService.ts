import type { ExperienceMemoryService } from './ExperienceMemoryService';
import type {
  AgentExperienceNode,
  ExperienceUpdateEvent,
  ExperienceSummary,
} from './types';

/**
 * PgExperienceMemoryService
 *
 * Implements the ExperienceMemoryService interface by proxying requests
 * to the HUB FastAPI backend, which owns the Postgres connection and
 * already has upsert_experience_node wired in registry_db.py.
 *
 * This is the intrinsic agent experience layer — completely separate
 * from shared Registry evidence. Updates happen ONLY from lived
 * execution outcomes, never from instructions or speculation.
 */
export class PgExperienceMemoryService implements ExperienceMemoryService {
  private readonly hubUrl: string;

  constructor(hubUrl: string) {
    this.hubUrl = hubUrl.replace(/\/+$/, '');
  }

  async getExperienceSummary(agentId: string, domain: string): Promise<ExperienceSummary> {
    const nodes = await this.queryExperienceNodes(agentId, domain);

    const active = nodes.filter((n) => n.status === 'active');
    const demoted = nodes.filter((n) => n.status === 'demoted');

    // Sort by weight descending to find top patterns
    const sorted = [...active].sort((a, b) => b.weight - a.weight);
    const topPatterns = sorted.slice(0, 10).map((n) => n.statement);

    // Recent failures: nodes where beta > alpha (more failures than successes)
    const recentFailures = active
      .filter((n) => n.beta > n.alpha)
      .map((n) => n.statement);

    // Preferred routes: highest-weight active nodes
    const preferredRoutes = sorted.slice(0, 5).map((n) => n.statement);

    return {
      summary_id: `summary-${agentId}-${domain}-${Date.now()}`,
      agent_id: agentId,
      domain,
      top_patterns: topPatterns,
      demoted_patterns: demoted.map((n) => n.statement),
      recent_failures: recentFailures,
      preferred_routes: preferredRoutes,
      vendor_reliability_notes: [],
      generated_at: new Date().toISOString(),
    };
  }

  async updateExperience(event: ExperienceUpdateEvent): Promise<AgentExperienceNode> {
    const res = await fetch(`${this.hubUrl}/telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_type: 'experience_update',
        update_id: event.update_id,
        agent_id: event.agent_id,
        run_id: event.run_id,
        experience_node_id: event.experience_node_id,
        outcome: event.outcome,
        delta_alpha: event.delta_alpha,
        delta_beta: event.delta_beta,
        updated_at: event.updated_at,
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Failed to update experience: ${res.status} ${text}`);
    }

    const body = await res.json() as Record<string, any>;
    const node = body.experience_node ?? body.data ?? body;

    // Compute weight using Bayesian formula with time decay
    const alpha = node.alpha ?? event.delta_alpha;
    const beta = node.beta ?? event.delta_beta;
    const denom = alpha + beta + 2;
    const baseWeight = (alpha + 1) / denom;

    // Apply time decay if last_used_at is available
    let weight = baseWeight;
    if (node.last_used_at) {
      const ageMs = Date.now() - new Date(node.last_used_at).getTime();
      const halfLife = node.decay_half_life ?? 604800000; // default 7 days in ms
      const lambda = Math.LN2 / halfLife;
      weight = baseWeight * Math.exp(-lambda * ageMs);
    }

    return {
      experience_node_id: node.experience_node_id ?? event.experience_node_id,
      agent_id: node.agent_id ?? event.agent_id,
      domain: node.domain ?? 'unknown',
      pattern_type: node.pattern_type ?? 'skill_route',
      statement: node.statement ?? '',
      context_hash: node.context_hash ?? '',
      alpha,
      beta,
      last_used_at: node.last_used_at ?? event.updated_at,
      weight: Math.round(weight * 10000) / 10000,
      decay_half_life: node.decay_half_life ?? 604800000,
      source_run_ids: node.source_run_ids ?? (event.run_id ? [event.run_id] : []),
      status: node.status ?? 'active',
    };
  }

  async queryExperienceNodes(
    agentId: string,
    domain: string,
    queryOpts?: any,
  ): Promise<AgentExperienceNode[]> {
    const res = await fetch(`${this.hubUrl}/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query_type: 'experience_nodes',
        agent_id: agentId,
        domain,
        ...(queryOpts ?? {}),
      }),
    });

    if (!res.ok) return [];

    const body = await res.json() as Record<string, any>;
    const rawNodes: any[] = body.experience_nodes ?? body.nodes ?? body.data ?? [];

    return rawNodes.map((n: any) => ({
      experience_node_id: n.experience_node_id ?? n.id,
      agent_id: n.agent_id ?? agentId,
      domain: n.domain ?? domain,
      pattern_type: n.pattern_type ?? 'skill_route',
      statement: n.statement ?? '',
      context_hash: n.context_hash ?? '',
      alpha: n.alpha ?? 0,
      beta: n.beta ?? 0,
      last_used_at: n.last_used_at,
      weight: n.weight ?? 0,
      decay_half_life: n.decay_half_life ?? 604800000,
      source_run_ids: n.source_run_ids ?? n.runs ?? [],
      status: n.status ?? 'active',
    }));
  }
}
