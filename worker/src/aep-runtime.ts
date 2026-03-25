import { DurableObject } from "cloudflare:workers";
import {
  buildCapabilityRequest,
  cloneIntent,
  fetchJson,
  nowIso,
  requireFormaStamp,
  resolveHubUrl,
} from './runtime-utils';

type AepPhase =
  | 'hydrate_context'
  | 'planner_deliberation'
  | 'capability_request'
  | 'implementation'
  | 'review'
  | 'audit'
  | 'polisher'
  | 'deployment'
  | 'evidence_update'
  | 'retry_decision'
  | 'return_state';

type AepStatus = 'running' | 'waiting' | 'completed' | 'failed' | 'timeout';

type AepPlanStep = {
  step_id: string;
  name: string;
  target_skill?: string;
  domain?: string;
  execution_payload?: Record<string, any>;
};

type AepRuntimeState = {
  runtime_id: string;
  agent_id: string;
  task_id?: string;
  phase: AepPhase;
  planner_state_ref?: string;
  auditor_state_ref?: string;
  polisher_state_ref?: string;
  current_attempt: number;
  max_attempts: number;
  active_lease_id?: string;
  deployment_plan_id?: string;
  audit_required: boolean;
  status: AepStatus;
  updated_at: string;
  last_error?: string;
};

type AepExecutionResult = {
  phase: string;
  step_id?: string;
  ok: boolean;
  status: number;
  selected_skill?: string;
  lease_id?: string;
  response: any;
};

export class AepAgentRuntime extends DurableObject {
  private runtimeState: AepRuntimeState | null = null;
  private ctx: DurableObjectState;
  private runtimeEnv: Record<string, any>;

  constructor(ctx: DurableObjectState, env: Record<string, any>) {
    super(ctx, env);
    this.ctx = ctx;
    this.runtimeEnv = env;
  }

  private async loadState(): Promise<AepRuntimeState> {
    if (this.runtimeState) return this.runtimeState;
    const stored = await this.ctx.storage.get<AepRuntimeState>('aep_runtime');
    if (stored) {
      this.runtimeState = stored;
      return stored;
    }
    const now = nowIso();
    this.runtimeState = {
      runtime_id: `aep_${Date.now()}`,
      agent_id: 'agent-unknown',
      phase: 'hydrate_context',
      current_attempt: 0,
      max_attempts: 3,
      audit_required: false,
      status: 'waiting',
      updated_at: now,
    };
    await this.ctx.storage.put('aep_runtime', this.runtimeState);
    return this.runtimeState;
  }

  private async saveState(next: AepRuntimeState): Promise<void> {
    this.runtimeState = next;
    await this.ctx.storage.put('aep_runtime', next);
  }

  private buildPlan(intent: Record<string, any>): AepPlanStep[] {
    const payload = intent.execution_payload || {};
    const rawSteps = Array.isArray(payload.plan_steps)
      ? payload.plan_steps
      : Array.isArray(payload.steps)
        ? payload.steps
        : [];

    if (!rawSteps.length) {
      const fallbackDomain = intent.domain || undefined;
      return [
        {
          step_id: 'step_1',
          name: 'execute_intent',
          target_skill: intent.target_skill || 'AUTO',
          domain: typeof fallbackDomain === 'string' ? fallbackDomain : undefined,
          execution_payload: payload,
        },
      ];
    }

    return rawSteps.map((step: any, index: number) => ({
      step_id: step.step_id || `step_${index + 1}`,
      name: step.name || `plan_step_${index + 1}`,
      target_skill: step.target_skill || intent.target_skill || 'AUTO',
      domain: step.domain || intent.domain,
      execution_payload: step.execution_payload || payload,
    }));
  }

  private async runCapabilityStep(
    intent: Record<string, any>,
    step: AepPlanStep,
    summary: string
  ): Promise<AepExecutionResult> {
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

    const capabilityRequest = buildCapabilityRequest(stepIntent.domain, summary);
    const dispatch = await fetchJson(`${hubUrl}/hub_dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intent: stepIntent, capability_request: capabilityRequest }),
    });

    if (!dispatch.ok) {
      return {
        phase: 'capability_request',
        step_id: step.step_id,
        ok: false,
        status: dispatch.status,
        response: dispatch.data,
      };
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
      phase: 'implementation',
      step_id: step.step_id,
      ok: exec.ok,
      status: exec.status,
      selected_skill,
      lease_id,
      response: exec.data,
    };
  }

  private async runAudit(intent: Record<string, any>): Promise<AepExecutionResult> {
    const payload = intent.execution_payload || {};
    const auditSkill = payload.audit_target_skill || payload.audit_skill;
    if (!auditSkill) {
      return {
        phase: 'audit',
        ok: false,
        status: 400,
        response: { error: 'audit_required_missing_skill' },
      };
    }

    const auditStep: AepPlanStep = {
      step_id: 'audit_step',
      name: 'audit',
      target_skill: auditSkill,
      domain: payload.audit_domain || intent.domain || undefined,
      execution_payload: payload.audit_payload || payload,
    };

    return this.runCapabilityStep(intent, auditStep, 'AEP audit capability request');
  }

  private async runDeployment(intent: Record<string, any>): Promise<AepExecutionResult | null> {
    const payload = intent.execution_payload || {};
    const deploySkill = payload.deployment_target_skill || payload.deployment_skill;
    if (!deploySkill) {
      return null;
    }
    const deployStep: AepPlanStep = {
      step_id: 'deployment_step',
      name: 'deployment',
      target_skill: deploySkill,
      domain: payload.deployment_domain || intent.domain || undefined,
      execution_payload: payload.deployment_payload || payload,
    };
    return this.runCapabilityStep(intent, deployStep, 'AEP deployment capability request');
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
      const maxAttempts = intent.max_total_attempts || state.max_attempts || 3;
      const retryAllowed = Boolean(intent.execution_payload?.retry_on_failure);
      const auditRequired = Boolean(intent.execution_payload?.audit_required);

      state = {
        ...state,
        agent_id: intent.agent_id || state.agent_id,
        task_id: intent.intent_id || state.task_id,
        phase: 'hydrate_context',
        max_attempts: maxAttempts,
        audit_required: auditRequired,
        status: 'running',
        updated_at: now,
      };
      await this.saveState(state);

      const plan = this.buildPlan(intent);
      await this.ctx.storage.put('aep_plan', plan);

      const phaseHistory: string[] = [];
      const results: AepExecutionResult[] = [];
      let finalStatus: AepStatus = 'failed';
      let lastError: string | undefined;
      let lastSuccessResult: AepExecutionResult | null = null;
      let lastFailureResult: AepExecutionResult | null = null;

      for (let attempt = state.current_attempt + 1; attempt <= maxAttempts; attempt++) {
        state = {
          ...state,
          current_attempt: attempt,
          phase: 'hydrate_context',
          status: 'running',
          updated_at: nowIso(),
        };
        await this.saveState(state);
        phaseHistory.push('hydrate_context');

        state = { ...state, phase: 'planner_deliberation', updated_at: nowIso() };
        await this.saveState(state);
        phaseHistory.push('planner_deliberation');

        let failed = false;
        for (const step of plan) {
          state = { ...state, phase: 'capability_request', updated_at: nowIso() };
          await this.saveState(state);
          phaseHistory.push('capability_request');

          const result = await this.runCapabilityStep(
            intent,
            step,
            `AEP capability request for ${step.name}`
          );
          results.push(result);

          if (!result.ok) {
            failed = true;
            lastFailureResult = result;
            lastError = JSON.stringify(result.response);
            break;
          }

          lastSuccessResult = result;
          state = {
            ...state,
            phase: 'implementation',
            active_lease_id: result.lease_id,
            updated_at: nowIso(),
          };
          await this.saveState(state);
          phaseHistory.push('implementation');
        }

        if (failed) {
          state = { ...state, phase: 'retry_decision', updated_at: nowIso() };
          await this.saveState(state);
          phaseHistory.push('retry_decision');
          if (retryAllowed && attempt < maxAttempts) {
            continue;
          }
          finalStatus = 'failed';
          break;
        }

        if (auditRequired) {
          state = { ...state, phase: 'audit', updated_at: nowIso() };
          await this.saveState(state);
          phaseHistory.push('audit');

          const auditResult = await this.runAudit(intent);
          results.push(auditResult);

          if (!auditResult.ok) {
            lastFailureResult = auditResult;
            lastError = JSON.stringify(auditResult.response);
            finalStatus = 'failed';
            break;
          }

          const auditResponse = auditResult.response || {};
          if (auditResponse?.status === 'needs_polish' || auditResponse?.polish_required) {
            const payload = intent.execution_payload || {};
            const polisherSkill = payload.polisher_target_skill || payload.polisher_skill;
            if (!polisherSkill) {
              lastError = 'polisher_required_missing_skill';
              finalStatus = 'failed';
              break;
            }
            state = { ...state, phase: 'polisher', updated_at: nowIso() };
            await this.saveState(state);
            phaseHistory.push('polisher');

            const polishStep: AepPlanStep = {
              step_id: 'polisher_step',
              name: 'polisher',
              target_skill: polisherSkill,
              domain: payload.polisher_domain || intent.domain,
              execution_payload: payload.polisher_payload || payload,
            };
            const polishResult = await this.runCapabilityStep(intent, polishStep, 'AEP polisher capability request');
            results.push(polishResult);

            if (!polishResult.ok) {
              lastFailureResult = polishResult;
              lastError = JSON.stringify(polishResult.response);
              finalStatus = 'failed';
              break;
            }
            lastSuccessResult = polishResult;
          }
        }

        const deploymentResult = await this.runDeployment(intent);
        if (deploymentResult) {
          state = { ...state, phase: 'deployment', updated_at: nowIso() };
          await this.saveState(state);
          phaseHistory.push('deployment');
          results.push(deploymentResult);
          if (!deploymentResult.ok) {
            lastFailureResult = deploymentResult;
            lastError = JSON.stringify(deploymentResult.response);
            finalStatus = 'failed';
            break;
          }
          lastSuccessResult = deploymentResult;
        }

        state = { ...state, phase: 'evidence_update', updated_at: nowIso() };
        await this.saveState(state);
        phaseHistory.push('evidence_update');

        finalStatus = 'completed';
        break;
      }

      state = {
        ...state,
        phase: 'return_state',
        status: finalStatus,
        updated_at: nowIso(),
        last_error: lastError,
      };
      await this.saveState(state);
      phaseHistory.push('return_state');

      const basePayload = finalStatus === 'completed'
        ? (lastSuccessResult?.response ?? {})
        : (lastFailureResult?.response ?? { error: lastError || 'AEP failed' });

      const responsePayload =
        basePayload && typeof basePayload === 'object'
          ? { ...basePayload }
          : { raw: basePayload };

      responsePayload._aep_runtime = {
        status: finalStatus,
        runtime_id: state.runtime_id,
        agent_id: state.agent_id,
        attempt: state.current_attempt,
        max_attempts: state.max_attempts,
        phase_history: phaseHistory,
        last_error: lastError,
      };

      const statusCode = finalStatus === 'completed'
        ? (lastSuccessResult?.status || 200)
        : (lastFailureResult?.status || 500);

      return new Response(JSON.stringify(responsePayload), {
        status: statusCode,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response('Not Found', { status: 404 });
  }
}
