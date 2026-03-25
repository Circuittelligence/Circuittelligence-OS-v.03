# Circuittelligence OS: AEP Agent Runtime Spec

## **1. Core Concept**
The Agentic Execution Protocol (AEP) Agent is a specialized, advanced resident orchestrator within Circuittelligence OS. It handles the complex, high-stakes recursive loop of architecture, implementation, deployment, and auditing. It is not an "app"; it is a stateful OS resident operating under the most stringent execution disciplines in the platform.

## **2. Recursive Orchestration Loop (Phases)**
The AEP Agent's `AepRuntimeState` moves through a strict sequence of phases (`AepPhaseEvent`), each requiring explicit `KosmosIntent` authority:
1.  **Hydrate Context (`hydrate_context`):** Loads the intent, tenant policy, and relevant `context_refs` from the reasoning model.
2.  **Planner Deliberation (`planner_deliberation`):** Analyzes the current architecture and synthesizes a step-by-step implementation plan.
3.  **Capability Request (`capability_request`):** The AEP Agent natively calls `hub_dispatch` to request capabilities (e.g., `repo_read`, `repo_patch_apply`, `test_runner`) from FunctionGemma.
4.  **Implementation (`implementation`):** The AEP Agent executes the plan step-by-step via the HUB, strictly adhering to the `ExecutionLease` constraints (timeouts, attempt limits).
5.  **Review/Audit (`review` / `audit`):** If `audit_required` is true, the `auditor_state_ref` evaluates the implementation's result against invariants (schema conformity, test passes, security flags).
6.  **Polisher (`polisher`):** Refines the implementation if the audit flags minor issues.
7.  **Deployment (`deployment`):** Generates and executes a formal `DeploymentPlan` (target surface, allowed operations, health checks, rollback strategy).
8.  **Evidence Update (`evidence_update`):** The `AepOutcomeEnvelope` integrates success/failure data back into the AEP's intrinsic memory (`ExperienceMemoryService`).
9.  **Retry Decision (`retry_decision`):** If any phase fails, the attempt counter increments. If `current_attempt < max_attempts`, the loop restarts at deliberation or implementation.
10. **Return State (`return_state`):** NOSTOS reconciliation.

## **3. Operational Boundaries & Invariants**
*   **No Permanent External Tools:** The AEP Agent permanently owns *only* `hub_dispatch` and `secrets_store_access`. It must lease every single compilation, linting, testing, and deployment capability dynamically through FunctionGemma.
*   **Bounded Retries:** The AEP agent cannot loop infinitely. Retries and redrives are hard-capped by the `max_attempts` integer in its `AepRuntimeState`. Exceeding this triggers a timeout/failure state.
*   **Intrinsic Memory Requirement:** Its intrinsic experience memory is rigorously updated after *every* deploy/audit loop, ensuring it structurally prefers successful playbooks (e.g., specific testing frameworks or deployment sequences) over time.
