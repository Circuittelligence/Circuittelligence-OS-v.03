import { DurableObject } from "cloudflare:workers";
import {
  buildCapabilityRequest,
  cloneIntent,
  fetchJson,
  nowIso,
  requireFormaStamp,
  resolveHubUrl,
} from './runtime-utils';

type CnsPhase =
  | 'research'
  | 'frame_generation'
  | 'option_generation'
  | 'checkpoint'
  | 'consultant_review'
  | 'taste_gate'
  | 'revision'
  | 'finalize';

type CnsStatus = 'running' | 'waiting' | 'completed' | 'failed' | 'archived';

type CnsRuntimeState = {
  runtime_id: string;
  agent_id: string;
  line_of_inquiry: string;
  exploration_mode: string;
  current_checkpoint_id?: string;
  option_pool_ref?: string;
  taste_decision_required: boolean;
  status: CnsStatus;
  updated_at: string;
  last_error?: string;
};

type ResearchStep = {
  step_id: string;
  name: string;
  target_skill?: string;
  domain?: string;
  execution_payload?: Record<string, any>;
};

export class CnsAgentRuntime extends DurableObject {
  private runtimeState: CnsRuntimeState | null = null;
  private ctx: DurableObjectState;
  private runtimeEnv: Record<string, any>;

  constructor(ctx: DurableObjectState, env: Record<string, any>) {
    super(ctx, env);
    this.ctx = ctx;
    this.runtimeEnv = env;
  }

  private async loadState(): Promise<CnsRuntimeState> {
    if (this.runtimeState) return this.runtimeState;
    const stored = await this.ctx.storage.get<CnsRuntimeState>('cns_runtime');
    if (stored) {
      this.runtimeState = stored;
      return stored;
    }
    const now = nowIso();
    this.runtimeState = {
      runtime_id: `cns_${Date.now()}`,
      agent_id: 'agent-unknown',
      line_of_inquiry: 'unknown',
      exploration_mode: 'standard',
      taste_decision_required: false,
      status: 'waiting',
      updated_at: now,
    };
    await this.ctx.storage.put('cns_runtime', this.runtimeState);
    return this.runtimeState;
  }

  private async saveState(next: CnsRuntimeState): Promise<void> {
    this.runtimeState = next;
    await this.ctx.storage.put('cns_runtime', next);
  }

  private buildResearchSteps(intent: Record<string, any>): ResearchStep[] {
    const payload = intent.execution_payload || {};
    const rawSteps = Array.isArray(payload.research_steps)
      ? payload.research_steps
      : Array.isArray(payload.steps)
        ? payload.steps
        : [];

    if (!rawSteps.length) {
      const fallbackDomain = intent.domain || undefined;
      return [
        {
          step_id: 'research_1',
          name: 'execute_intent',
          target_skill: intent.target_skill || 'AUTO',
          domain: typeof fallbackDomain === 'string' ? fallbackDomain : undefined,
          execution_payload: payload,
        },
      ];
    }

    return rawSteps.map((step: any, index: number) => ({
      step_id: step.step_id || `research_${index + 1}`,
      name: step.name || `research_step_${index + 1}`,
      target_skill: step.target_skill || intent.target_skill || 'AUTO',
      domain: step.domain || intent.domain || 'knowledge',
      execution_payload: step.execution_payload || payload,
    }));
  }

  private async runResearchStep(intent: Record<string, any>, step: ResearchStep) {
    const hubUrl = resolveHubUrl(this.runtimeEnv);
    const stepDomain = step.domain || intent.domain || undefined;
    const stepOverrides: Record<string, any> = {
      target_skill: step.target_skill || intent.target_skill || 'AUTO',
      execution_payload: step.execution_payload || intent.execution_payload,
      requested_outcome: step.name || intent.requested_outcome,
    };
    if (typeof stepDomain === 'string' && stepDomain.trim()) {
      stepOverrides.domain = stepDomain;
    }
    const stepIntent = cloneIntent(intent, stepOverrides);

    const capabilityRequest = buildCapabilityRequest(stepIntent.domain, `CNS research: ${step.name}`);
    const dispatch = await fetchJson(`${hubUrl}/hub_dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intent: stepIntent, capability_request: capabilityRequest }),
    });

    if (!dispatch.ok) {
      return { ok: false, phase: 'research', status: dispatch.status, response: dispatch.data };
    }

    const selected_skill = dispatch.data?.selected_skill || stepIntent.target_skill || 'AUTO';
    const lease_id = dispatch.data?.lease_id;
    const execIntent = cloneIntent(stepIntent, {
      target_skill: selected_skill,
      lease_id,
    });

    const exec = await fetchJson(`${hubUrl}/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intent: execIntent }),
    });

    return {
      ok: exec.ok,
      phase: 'research',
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

      let state = await this.loadState();
      const now = nowIso();
      const payloadData = intent.execution_payload || {};
      const tasteGateRequired = Boolean(intent.requires_human_gate || payloadData.taste_decision_required);

      state = {
        ...state,
        agent_id: intent.agent_id || state.agent_id,
        line_of_inquiry: intent.requested_outcome || intent.execution_payload?.raw_text || state.line_of_inquiry,
        exploration_mode: payloadData.exploration_mode || state.exploration_mode || 'standard',
        taste_decision_required: tasteGateRequired,
        status: 'running',
        updated_at: now,
      };
      await this.saveState(state);

      const phaseHistory: string[] = [];
      const researchSteps = this.buildResearchSteps(intent);
      const researchResults: any[] = [];
      let lastSuccessResult: any | null = null;
      let lastFailureResult: any | null = null;
      let lastError: string | undefined;

      for (const step of researchSteps) {
        phaseHistory.push('research');
        const result = await this.runResearchStep(intent, step);
        researchResults.push(result);
        if (!result.ok) {
          lastFailureResult = result;
          lastError = JSON.stringify(result.response);
          state = { ...state, status: 'failed', last_error: lastError, updated_at: nowIso() };
          await this.saveState(state);
          break;
        }
        lastSuccessResult = result;
      }

      if (lastFailureResult) {
        const basePayload = lastFailureResult.response ?? { error: lastError || 'CNS failed' };
        const responsePayload = basePayload && typeof basePayload === 'object'
          ? { ...basePayload }
          : { raw: basePayload };

        responsePayload._cns_runtime = {
          status: 'failed',
          runtime_id: state.runtime_id,
          agent_id: state.agent_id,
          phase_history: phaseHistory,
          results_count: researchResults.length,
          last_error: lastError,
        };

        return new Response(JSON.stringify(responsePayload), {
          status: lastFailureResult.status || 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      phaseHistory.push('frame_generation');
      const frames = payloadData.frames || researchResults.map((res: any) => ({
        source: res.selected_skill,
        summary: res.response,
      }));

      phaseHistory.push('option_generation');
      const options = payloadData.options || frames.map((frame: any, index: number) => ({
        option_id: `option_${index + 1}`,
        frame,
      }));

      phaseHistory.push('checkpoint');
      const checkpointId = payloadData.checkpoint_id || `chk_${Date.now()}`;
      const checkpoint = {
        checkpoint_id: checkpointId,
        runtime_id: state.runtime_id,
        checkpoint_type: payloadData.checkpoint_type || 'cns_checkpoint',
        artifact_refs: payloadData.artifact_refs || [],
        narrative_summary: payloadData.narrative_summary || 'Checkpoint generated',
        alternatives: payloadData.alternatives || options,
        selection_request: payloadData.selection_request || null,
        created_at: nowIso(),
      };

      await this.ctx.storage.put('cns_checkpoint', checkpoint);
      state = { ...state, current_checkpoint_id: checkpointId, updated_at: nowIso() };
      await this.saveState(state);

      if (payloadData.consultant_skill) {
        phaseHistory.push('consultant_review');
        const consultantStep: ResearchStep = {
          step_id: 'consultant_step',
          name: 'consultant_review',
          target_skill: payloadData.consultant_skill,
          domain: payloadData.consultant_domain || intent.domain || undefined,
          execution_payload: payloadData.consultant_payload || payloadData,
        };
        const consultantResult = await this.runResearchStep(intent, consultantStep);
        researchResults.push(consultantResult);
        if (!consultantResult.ok) {
          state = { ...state, status: 'failed', last_error: JSON.stringify(consultantResult.response), updated_at: nowIso() };
          await this.saveState(state);
          return new Response(JSON.stringify({ status: 'failed', phase_history: phaseHistory, results: researchResults }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }

      if (tasteGateRequired) {
        phaseHistory.push('taste_gate');
        state = { ...state, status: 'waiting', updated_at: nowIso() };
        await this.saveState(state);
        return new Response(JSON.stringify({
          status: 'waiting',
          phase_history: phaseHistory,
          checkpoint,
          options,
        }), {
          status: 202,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      phaseHistory.push('revision');
      const revisionNotes = payloadData.revision_notes || payloadData.human_feedback || null;

      phaseHistory.push('finalize');
      state = { ...state, status: 'completed', updated_at: nowIso() };
      await this.saveState(state);

      const basePayload = lastSuccessResult?.response ?? {};
      const responsePayload = basePayload && typeof basePayload === 'object'
        ? { ...basePayload }
        : { raw: basePayload };

      responsePayload._cns_runtime = {
        status: 'completed',
        runtime_id: state.runtime_id,
        agent_id: state.agent_id,
        phase_history: phaseHistory,
        checkpoint,
        options,
        revision_notes: revisionNotes,
        results_count: researchResults.length,
      };

      return new Response(JSON.stringify(responsePayload), {
        status: lastSuccessResult?.status || 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response('Not Found', { status: 404 });
  }
}
