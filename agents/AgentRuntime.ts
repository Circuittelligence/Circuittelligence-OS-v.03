import type { AgentDefinition, AgentRuntimeState, AgentCheckpoint } from './types';

/**
 * Agent Substrate Runtime Boundary
 *
 * Manages the stateful embodied runtime for agents (e.g., via Cloudflare Durable Objects).
 */
export interface AgentRuntime {
  /**
   * Initializes or resumes an agent body.
   */
  loadRuntime(agentId: string, tenantId: string, sessionId?: string): Promise<AgentRuntimeState>;

  /**
   * Requests a capability lease through HUB.
   * (Agents do not execute external tools directly).
   */
  dispatchCapabilityRequest(runtimeId: string, requestPayload: any): Promise<void>;

  /**
   * Records a checkpoint for recovery and recursive loop continuity.
   */
  saveCheckpoint(runtimeId: string, checkpoint: AgentCheckpoint): Promise<void>;

  /**
   * Handles the NOSTOS return-state integration.
   */
  terminateRuntime(runtimeId: string, outcome: string): Promise<void>;
}
