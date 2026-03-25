import type { AgentRuntime } from './AgentRuntime';
import type {
  AgentRuntimeState,
  AgentCheckpoint,
} from './types';

/**
 * DurableObjectAgentRuntime
 *
 * Implements the AgentRuntime interface using Cloudflare Durable Object
 * state.storage for persistence. Agents are OS residents that temporarily
 * inhabit stateful runtime bodies.
 *
 * This runtime:
 * - Loads/resumes agent state from Durable Object storage
 * - Dispatches capability requests to the HUB via hub_dispatch
 * - Persists checkpoints for loop continuity and failure recovery
 * - Handles NOSTOS return-state integration on termination
 *
 * Agents permanently own exactly two native skills:
 *   - hub_dispatch
 *   - secrets_store_access
 * Everything else is leased dynamically through FunctionGemma.
 */
export class DurableObjectAgentRuntime implements AgentRuntime {
  private readonly storage: DurableObjectStorage;
  private readonly hubUrl: string;

  constructor(state: DurableObjectState, hubUrl: string) {
    this.storage = state.storage;
    this.hubUrl = hubUrl.replace(/\/+$/, '');
  }

  async loadRuntime(
    agentId: string,
    tenantId: string,
    sessionId?: string,
  ): Promise<AgentRuntimeState> {
    const storageKey = `runtime:${agentId}:${tenantId}`;
    const existing = await this.storage.get<AgentRuntimeState>(storageKey);

    if (existing) {
      // Resume: update session if provided, mark as running
      const resumed: AgentRuntimeState = {
        ...existing,
        session_id: sessionId ?? existing.session_id,
        status: 'running',
        updated_at: new Date().toISOString(),
      };
      await this.storage.put(storageKey, resumed);
      return resumed;
    }

    // Initialize new runtime body
    const now = new Date().toISOString();
    const runtimeState: AgentRuntimeState = {
      runtime_id: `rt-${agentId}-${Date.now()}`,
      agent_id: agentId,
      archive_id: `archive-${agentId}`,
      tenant_id: tenantId,
      session_id: sessionId,
      current_task_id: undefined,
      current_mode: 'execution',
      current_phase: 'hydrate_context',
      active_lease_id: undefined,
      attempt_counter: 0,
      checkpoint_ref: undefined,
      status: 'running',
      started_at: now,
      updated_at: now,
    };

    await this.storage.put(storageKey, runtimeState);
    return runtimeState;
  }

  async dispatchCapabilityRequest(
    runtimeId: string,
    requestPayload: any,
  ): Promise<void> {
    // Retrieve current runtime state to get tenant/agent context
    const stateEntries = await this.listRuntimesByPrefix('runtime:');
    let runtimeState: AgentRuntimeState | null = null;

    for (const [, value] of stateEntries) {
      const state = value as AgentRuntimeState;
      if (state.runtime_id === runtimeId) {
        runtimeState = state;
        break;
      }
    }

    if (!runtimeState) {
      throw new Error(`Runtime ${runtimeId} not found`);
    }

    // Dispatch to HUB via the agent's native hub_dispatch skill
    const res = await fetch(`${this.hubUrl}/hub_dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dispatch_id: `disp-${runtimeId}-${Date.now()}`,
        intent_id: requestPayload.intent_id ?? runtimeState.current_task_id,
        tenant_id: runtimeState.tenant_id,
        agent_id: runtimeState.agent_id,
        requested_capability_class: requestPayload.requested_capability_class ?? 'skill',
        requested_scope: requestPayload.requested_scope ?? {},
        reasoning_summary: requestPayload.reasoning_summary ?? '',
        context_refs: requestPayload.context_refs ?? [],
        requires_secrets: requestPayload.requires_secrets ?? false,
        priority: requestPayload.priority ?? 5,
        created_at: new Date().toISOString(),
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      // Update runtime state to reflect failure
      const storageKey = `runtime:${runtimeState.agent_id}:${runtimeState.tenant_id}`;
      runtimeState.status = 'waiting';
      runtimeState.attempt_counter += 1;
      runtimeState.updated_at = new Date().toISOString();
      await this.storage.put(storageKey, runtimeState);

      throw new Error(`Capability dispatch failed: ${res.status} ${text}`);
    }

    const body = await res.json() as Record<string, any>;

    // Update runtime with active lease if one was issued
    const storageKey = `runtime:${runtimeState.agent_id}:${runtimeState.tenant_id}`;
    runtimeState.active_lease_id = body.lease_id ?? body.lease?.lease_id;
    runtimeState.attempt_counter += 1;
    runtimeState.status = 'running';
    runtimeState.updated_at = new Date().toISOString();
    await this.storage.put(storageKey, runtimeState);
  }

  async saveCheckpoint(
    runtimeId: string,
    checkpoint: AgentCheckpoint,
  ): Promise<void> {
    // Persist checkpoint to Durable Object storage
    const checkpointKey = `checkpoint:${runtimeId}:${checkpoint.checkpoint_id}`;
    await this.storage.put(checkpointKey, checkpoint);

    // Also store a pointer to the latest checkpoint
    const latestKey = `checkpoint:${runtimeId}:latest`;
    await this.storage.put(latestKey, checkpoint);

    // Update the runtime state's checkpoint_ref and phase
    const stateEntries = await this.listRuntimesByPrefix('runtime:');
    for (const [key, value] of stateEntries) {
      const state = value as AgentRuntimeState;
      if (state.runtime_id === runtimeId) {
        state.checkpoint_ref = checkpoint.checkpoint_id;
        state.current_phase = checkpoint.phase;
        state.updated_at = new Date().toISOString();
        await this.storage.put(key, state);
        break;
      }
    }
  }

  async terminateRuntime(runtimeId: string, outcome: string): Promise<void> {
    // NOSTOS: Return agent to known state
    const stateEntries = await this.listRuntimesByPrefix('runtime:');

    for (const [key, value] of stateEntries) {
      const state = value as AgentRuntimeState;
      if (state.runtime_id === runtimeId) {
        const terminalStatus = outcome === 'completed' ? 'completed' : 'failed';
        const terminated: AgentRuntimeState = {
          ...state,
          status: terminalStatus,
          active_lease_id: undefined,
          current_phase: 'terminated',
          updated_at: new Date().toISOString(),
        };

        await this.storage.put(key, terminated);

        // Record the final checkpoint as a termination record
        const termCheckpoint: AgentCheckpoint = {
          checkpoint_id: `ckpt-term-${runtimeId}-${Date.now()}`,
          runtime_id: runtimeId,
          phase: 'terminated',
          state_snapshot_ref: key,
          reasoning_summary: `Runtime terminated with outcome: ${outcome}`,
          next_expected_transition: undefined,
          created_at: new Date().toISOString(),
        };
        const termKey = `checkpoint:${runtimeId}:terminal`;
        await this.storage.put(termKey, termCheckpoint);

        return;
      }
    }

    throw new Error(`Runtime ${runtimeId} not found for termination`);
  }

  /**
   * Helper: list all storage entries matching a key prefix.
   */
  private async listRuntimesByPrefix(prefix: string): Promise<Map<string, unknown>> {
    return this.storage.list({ prefix });
  }
}
