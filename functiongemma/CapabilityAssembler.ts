import type {
  AgentCard,
  CapabilitySelectionRequest,
  CapabilitySelectionResult
} from './types';
import type { ExecutionLease } from '../hub/types';

/**
 * FunctionGemma Capability Assembler
 *
 * Responsibilities:
 * 1. Read AgentCard
 * 2. Evaluate capability registry
 * 3. Reconcile intent + shared evidence + intrinsic summary
 * 4. Rank candidate playbooks/skills/APIs
 * 5. Assemble bounded ExecutionLease
 * 6. Annotate registry after execution
 *
 * NEVER executes tools directly.
 */
export interface CapabilityAssembler {
  /**
   * Generates a capability selection ranking from an agent card and intent.
   */
  evaluateRequest(
    agentCard: AgentCard,
    request: CapabilitySelectionRequest
  ): Promise<CapabilitySelectionResult>;

  /**
   * Assembles a physical execution lease from the selected capabilities.
   */
  assembleLease(
    selectionResult: CapabilitySelectionResult,
    tenantId: string,
    agentId: string,
    intentId: string
  ): Promise<ExecutionLease>;

  /**
   * Records capability annotations back to the registry after a run is completed.
   */
  annotateExecution(
    leaseId: string,
    runId: string,
    success: boolean,
    evidence: any
  ): Promise<void>;
}
