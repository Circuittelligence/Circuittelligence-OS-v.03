# Circuittelligence OS: FunctionGemma Capability Assembler Spec

## **1. Core Concept**
FunctionGemma is the capability assembler sitting directly behind the front control plane and before the HUB execution boundary. Its sole responsibility is to evaluate an agent's context and issue a time-bound, constraint-heavy `ExecutionLease` containing the explicitly authorized capability package required to fulfill a `KosmosIntent`. It is the system's dynamic capability governor.

## **2. Capabilities Assembly Lifecycle**
FunctionGemma operates as a strict, synchronous pipeline:
1.  **Read AgentCard:** Receives the embodied agent's context via the `HubDispatchRequest`. It parses the `AgentCard` to determine the agent's identity, class, responsibility domain, current goal, requested mode, constraint profile, and intrinsic experience summary (`ExperienceSummary`).
2.  **Evaluate Registry:** Generates a `CapabilitySelectionRequest` and queries the Postgres Capability Registry for legal skills, APIs, and `PlaybookTemplate`s based on the `KosmosIntent` domain, goal class, and the tenant's `CapabilityPolicy`.
3.  **Reconcile Evidence:** Cross-references shared institutional evidence (`CapabilityEvidence`, `CapabilityAnnotation`) with the agent's specific lived experience summary. For example, if the shared registry shows a 90% success rate for a skill, but the agent's intrinsic memory demotes it (due to repeated specific failures in its domain), FunctionGemma will adjust its ranking accordingly.
4.  **Rank Capabilities:** Generates a `CapabilitySelectionResult` ranking candidate playbooks, skills, and APIs, providing a `selection_rationale` and a `confidence` score.
5.  **Assemble Execution Lease:** Selects the optimal path and constructs a bounded `ExecutionLease` (`LeaseAssemblyRecord`). The lease explicitly lists authorized skills, APIs, operations, constraints (e.g., timeouts, attempt limits), and issues an expiration timestamp.
6.  **Annotate Registry:** After an execution run concludes, FunctionGemma (or the Librarian agent) writes a `CapabilityAnnotation` back to the Registry describing the success, schema match, or specific drift flags observed during the run.

## **3. Critical Invariants**
*   FunctionGemma **never** executes tools itself.
*   FunctionGemma **cannot** invent, synthesize, or alter tool manifests; it only selects from the authorized Postgres Registry.
*   FunctionGemma **cannot** mutate canonical memory (LOCI/ALETHEIA) directly.
*   FunctionGemma must rigorously enforce the `SecretScope` constraints. If a requested tool requires secrets not authorized for the agent's class, the lease is rejected.
