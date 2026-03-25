import { DurableObject } from "cloudflare:workers";
import {
  buildCapabilityRequest,
  cloneIntent,
  fetchJson,
  nowIso,
  requireFormaStamp,
  resolveHubUrl,
} from './runtime-utils';

type ResponsibilityProfile = {
  id: string;
  domain: string;
  mode: 'execution' | 'knowledge';
  requires_human_gate?: boolean;
  allow_external_mutation?: boolean;
};

type ResponsibilityState = {
  runtime_id: string;
  agent_id: string;
  profile_id: string;
  domain: string;
  mode: 'execution' | 'knowledge';
  status: 'running' | 'waiting' | 'completed' | 'failed';
  updated_at: string;
  last_error?: string;
};

const RESPONSIBILITY_PROFILES: ResponsibilityProfile[] = [
  { id: 'architect', domain: 'architecture', mode: 'knowledge', requires_human_gate: true },
  { id: 'research', domain: 'research', mode: 'knowledge' },
  { id: 'content', domain: 'content', mode: 'knowledge', requires_human_gate: true },
  { id: 'proposal', domain: 'sales', mode: 'knowledge', requires_human_gate: true },
  { id: 'client_delivery', domain: 'delivery', mode: 'execution', allow_external_mutation: true },
  { id: 'ops', domain: 'operations', mode: 'execution', allow_external_mutation: true },
  { id: 'hub_maintenance', domain: 'maintenance', mode: 'execution', allow_external_mutation: true },
  { id: 'registry_maintenance', domain: 'registry', mode: 'execution', allow_external_mutation: true },
  { id: 'platform_maintenance', domain: 'platform', mode: 'execution', allow_external_mutation: true },
  { id: 'workspace_maintenance', domain: 'workspace', mode: 'execution', allow_external_mutation: true },
];

function resolveProfile(intent: Record<string, any>): ResponsibilityProfile {
  const explicit = intent.agent_profile || intent.agent_role || intent.agent_type;
  if (explicit) {
    const found = RESPONSIBILITY_PROFILES.find(p => p.id === String(explicit).toLowerCase());
    if (found) return found;
  }
  const agentId = String(intent.agent_id || '').toLowerCase();
  const match = RESPONSIBILITY_PROFILES.find(profile => agentId.includes(profile.id));
  return match || RESPONSIBILITY_PROFILES[0];
}

export class ResponsibilityAgentRuntime extends DurableObject {
  private runtimeState: ResponsibilityState | null = null;
  private ctx: DurableObjectState;
  private runtimeEnv: Record<string, any>;

  constructor(ctx: DurableObjectState, env: Record<string, any>) {
    super(ctx, env);
    this.ctx = ctx;
    this.runtimeEnv = env;
  }

  private async loadState(): Promise<ResponsibilityState> {
    if (this.runtimeState) return this.runtimeState;
    const stored = await this.ctx.storage.get<ResponsibilityState>('responsibility_runtime');
    if (stored) {
      this.runtimeState = stored;
      return stored;
    }
    const now = nowIso();
    this.runtimeState = {
      runtime_id: `resp_${Date.now()}`,
      agent_id: 'agent-unknown',
      profile_id: 'architect',
      domain: 'architecture',
      mode: 'knowledge',
      status: 'waiting',
      updated_at: now,
    };
    await this.ctx.storage.put('responsibility_runtime', this.runtimeState);
    return this.runtimeState;
  }

  private async saveState(next: ResponsibilityState): Promise<void> {
    this.runtimeState = next;
    await this.ctx.storage.put('responsibility_runtime', next);
  }

  private async runSingleStep(intent: Record<string, any>, summary: string) {
    const hubUrl = resolveHubUrl(this.runtimeEnv);
    const stepIntent = cloneIntent(intent, {
      target_skill: intent.target_skill || 'AUTO',
      domain: intent.domain,
    });
    const capabilityRequest = buildCapabilityRequest(stepIntent.domain, summary);

    const dispatch = await fetchJson(`${hubUrl}/hub_dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intent: stepIntent, capability_request: capabilityRequest }),
    });

    if (!dispatch.ok) {
      return { ok: false, phase: 'capability_request', status: dispatch.status, response: dispatch.data };
    }

    const selected_skill = dispatch.data?.selected_skill || stepIntent.target_skill || 'AUTO';
    const lease_id = dispatch.data?.lease_id;
    const execIntent = cloneIntent(stepIntent, { target_skill: selected_skill, lease_id });

    const exec = await fetchJson(`${hubUrl}/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intent: execIntent }),
    });

    return {
      ok: exec.ok,
      phase: 'execute',
      status: exec.status,
      selected_skill,
      lease_id,
      response: exec.data,
    };
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/state') {
      const current = await this.loadState();
      return Response.json(current);
    }

    if (request.method === 'POST' && url.pathname === '/execute') {
      const payload = await request.json();
      const intent = payload.intent || payload;

      const stampError = requireFormaStamp(intent);
      if (stampError) {
        return new Response(stampError, { status: 403 });
      }

      const profile = resolveProfile(intent);
      const requiresHumanGate = Boolean(intent.requires_human_gate || profile.requires_human_gate);
      const allowMutation = profile.allow_external_mutation ?? false;

      if (!allowMutation && intent.side_effect_class === 'external_mutation') {
        return new Response(JSON.stringify({
          status: 'blocked',
          reason: 'external_mutation_not_allowed',
          profile: profile.id,
        }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const now = nowIso();
      let state = await this.loadState();
      state = {
        ...state,
        agent_id: intent.agent_id || state.agent_id,
        profile_id: profile.id,
        domain: profile.domain,
        mode: profile.mode,
        status: 'running',
        updated_at: now,
      };
      await this.saveState(state);

      const shapedIntent = cloneIntent(intent, {
        domain: intent.domain || profile.domain,
        target_mode: profile.mode,
      });

      const result = await this.runSingleStep(shapedIntent, `Responsibility agent (${profile.id}) capability request`);

      if (!result.ok) {
        state = { ...state, status: 'failed', last_error: JSON.stringify(result.response), updated_at: nowIso() };
        await this.saveState(state);
        return new Response(JSON.stringify({ status: 'failed', profile: profile.id, result }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (requiresHumanGate) {
        state = { ...state, status: 'waiting', updated_at: nowIso() };
        await this.saveState(state);
        return new Response(JSON.stringify({
          status: 'waiting',
          profile: profile.id,
          result,
        }), {
          status: 202,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      state = { ...state, status: 'completed', updated_at: nowIso() };
      await this.saveState(state);

      return new Response(JSON.stringify({
        status: 'completed',
        profile: profile.id,
        result,
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response('Not Found', { status: 404 });
  }
}
