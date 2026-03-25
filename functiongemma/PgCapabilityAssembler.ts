import type { CapabilityAssembler } from './CapabilityAssembler';
import type {
  AgentCard,
  CapabilitySelectionRequest,
  CapabilitySelectionResult,
} from './types';
import type { ExecutionLease } from '../hub/types';

/**
 * PgCapabilityAssembler
 *
 * Implements the CapabilityAssembler interface by delegating to the HUB
 * FastAPI backend. The HUB already runs FunctionGemma (LoRA-adapted model)
 * for capability selection and evidence-based fallback ranking.
 *
 * This assembler NEVER executes tools directly. It:
 * 1. Reads the AgentCard
 * 2. Evaluates the capability registry via HUB
 * 3. Reconciles intent + shared evidence + intrinsic summary
 * 4. Ranks candidate playbooks/skills/APIs
 * 5. Assembles a bounded ExecutionLease
 * 6. Annotates the registry after execution
 */
export class PgCapabilityAssembler implements CapabilityAssembler {
  private readonly hubUrl: string;

  constructor(hubUrl: string) {
    this.hubUrl = hubUrl.replace(/\/+$/, '');
  }

  async evaluateRequest(
    agentCard: AgentCard,
    request: CapabilitySelectionRequest,
  ): Promise<CapabilitySelectionResult> {
    // POST to HUB /dispatch which runs FunctionGemma + evidence ranking
    const res = await fetch(`${this.hubUrl}/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        intent_id: request.intent_id,
        tenant_id: request.tenant_id,
        agent_id: agentCard.agent_id,
        domain: request.domain,
        requested_outcome: request.goal_class,
        execution_payload: {
          agent_class: agentCard.agent_class,
          responsibility_domain: agentCard.responsibility_domain,
          current_goal: agentCard.current_goal,
          requested_mode: request.requested_mode,
          experience_summary_ref: agentCard.experience_summary_ref,
          context_refs: agentCard.context_refs,
          candidate_constraints: request.candidate_constraints,
        },
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`FunctionGemma evaluation failed: ${res.status} ${text}`);
    }

    const body = await res.json() as Record<string, any>;

    // The HUB /dispatch returns: selected_skill, confidence_score, ranked_candidates, lease
    const selectedSkill = body.selected_skill ?? null;
    const confidence = body.confidence_score ?? 0;
    const ranked: any[] = body.ranked_candidates ?? [];

    return {
      selection_id: `sel-${request.request_id}-${Date.now()}`,
      request_id: request.request_id,
      recommended_playbook_id: body.recommended_playbook_id,
      recommended_skills: selectedSkill ? [selectedSkill] : [],
      recommended_apis: body.recommended_apis ?? [],
      selection_rationale: {
        routing_logic: body.routing_logic ?? 'functiongemma',
        confidence_score: confidence,
        ranked_candidates: ranked,
        domain_match: body.domain_match ?? true,
      },
      confidence,
      alternatives: ranked
        .filter((c: any) => c.name !== selectedSkill)
        .map((c: any) => c.name),
      requires_human_gate: confidence < 0.5,
      generated_at: new Date().toISOString(),
    };
  }

  async assembleLease(
    selectionResult: CapabilitySelectionResult,
    tenantId: string,
    agentId: string,
    intentId: string,
  ): Promise<ExecutionLease> {
    // POST to HUB /forma/issue to create the intent and lease together
    const res = await fetch(`${this.hubUrl}/forma/issue`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        intent_id: intentId,
        tenant_id: tenantId,
        agent_id: agentId,
        session_id: intentId, // session must exist in core.sessions
        domain: selectionResult.selection_rationale.domain ?? 'unknown',
        target_mode: 'execution',
        requested_outcome: selectionResult.recommended_skills.join(', '),
        execution_payload: {
          selected_skills: selectionResult.recommended_skills,
          selected_apis: selectionResult.recommended_apis,
          playbook_id: selectionResult.recommended_playbook_id,
          selection_id: selectionResult.selection_id,
        },
        forma_stamp: 'AUTHORIZED_EXECUTION',
        max_timeout_seconds: 120,
        max_total_attempts: 3,
        requires_human_gate: selectionResult.requires_human_gate,
        forbidden_flags: [],
        side_effect_class: 'bounded',
        allow_checkpointing: true,
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Lease assembly failed: ${res.status} ${text}`);
    }

    const body = await res.json() as Record<string, any>;
    const lease = body.lease ?? body.execution_lease ?? body;

    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 120_000).toISOString();

    return {
      lease_id: lease.lease_id ?? `lease-${intentId}-${Date.now()}`,
      intent_id: lease.intent_id ?? intentId,
      tenant_id: lease.tenant_id ?? tenantId,
      agent_id: lease.agent_id ?? agentId,
      playbook_id: selectionResult.recommended_playbook_id,
      authorized_skills: selectionResult.recommended_skills,
      authorized_apis: selectionResult.recommended_apis,
      authorized_operations: lease.authorized_operations ?? selectionResult.recommended_skills,
      constraints: lease.constraints ?? {
        max_timeout_seconds: 120,
        max_attempts: 3,
        forbidden_flags: [],
      },
      status: lease.status ?? 'issued',
      issued_at: lease.issued_at ?? now,
      expires_at: lease.expires_at ?? expiresAt,
      revoked_at: lease.revoked_at,
    };
  }

  async annotateExecution(
    leaseId: string,
    runId: string,
    success: boolean,
    evidence: any,
  ): Promise<void> {
    const now = new Date().toISOString();

    // Write telemetry for FunctionGemma retraining
    const telemetryPromise = fetch(`${this.hubUrl}/telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_type: 'execution_annotation',
        lease_id: leaseId,
        run_id: runId,
        success,
        evidence,
        recorded_at: now,
      }),
    });

    // Write CapabilityAnnotation record for drift tracking
    const annotationPromise = fetch(`${this.hubUrl}/audit/annotation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        capability_type: 'skill',
        capability_ref: evidence?.skill_name ?? leaseId,
        annotation_type: 'execution_outcome',
        recommendation: success ? 'trusted' : 'review',
        confidence: success ? 1.0 : 0.3,
        notes: `run_id=${runId}, success=${success}`,
        drift_flags: evidence?.drift_flags ?? [],
        last_verified_at: now,
        written_by: 'PgCapabilityAssembler',
      }),
    });

    const [telemetryRes, annotationRes] = await Promise.allSettled([
      telemetryPromise,
      annotationPromise,
    ]);

    // Telemetry failure is critical; annotation failure is logged but not thrown
    if (telemetryRes.status === 'rejected') {
      throw new Error(`Telemetry failed: ${telemetryRes.reason}`);
    }
    const tRes = telemetryRes.value;
    if (!tRes.ok) {
      const text = await tRes.text();
      throw new Error(`Telemetry failed: ${tRes.status} ${text}`);
    }

    if (annotationRes.status === 'rejected') {
      console.error(`[PgCapabilityAssembler] Annotation write failed: ${annotationRes.reason}`);
    } else {
      const aRes = annotationRes.value;
      if (!aRes.ok) {
        console.error(`[PgCapabilityAssembler] Annotation write failed: ${aRes.status}`);
      }
    }
  }
}
