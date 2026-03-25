# Circuittelligence OS: Execution Layer Architecture

## **1. The Operating System Paradigm**
The execution layer sits behind the deterministic reasoning controls (TURNSTILE/FORMA) and represents the bounded physical boundary where computation impacts external state. This layer is explicitly designed to function like an operating system handling system calls, not an AI application processing prompts.

## **2. Core Architectural Substrates**
1.  **HUB (Execution Kernel):** The sole execution authority in the OS. It receives an `ExecutionLease`, loads the specific `SkillManifest` or `ApiDefinition`, validates input schemas, runs the tool/process/API, validates output schemas, and logs the detailed result. It is the only component allowed to touch the network or the file system.
2.  **Capability Registry:** The Postgres-backed system of record defining `SkillDefinitions`, `ApiDefinitions`, and `PlaybookTemplates`. It entirely replaces file-based tool lists. It enforces maturity, ownership, versioning, and policy bindings (`CapabilityPolicy`, `SecretScope`).
3.  **FunctionGemma (Capability Assembler):** Sits between the Agent and the HUB. It reads the `AgentCard` from the agent, queries the Registry for legal capabilities, evaluates past evidence (both shared and intrinsic), and issues a time-bound `ExecutionLease`. It never executes tools itself.
4.  **Agent Substrate:** The stateful body hosting the agent's active phase, checkpoints, and loop memory. This is embodied in Cloudflare Durable Objects. The agent maintains a `current_task_id`, `current_mode`, `current_phase`, and a rigorous `attempt_counter` to bound its recursive loops.
5.  **Experience Memory Layer:** Divides knowledge into:
    *   **Shared Institutional Evidence:** Public capability success rates in the Registry (`CapabilityEvidence`, `CapabilityAnnotation`).
    *   **Intrinsic Agent Experience:** Local, Bayesian-reinforced behavioral patterns (`AgentExperienceNode`, `ExperienceUpdateEvent`) that compound into a specific agent's operational competence (`ExperienceSummary`).

## **3. The Capability Checkout Model (Physical Governor)**
1.  **Encounter Barrier:** An agent executing a plan encounters a barrier requiring external action (e.g., querying GitHub, deploying a Cloudflare Worker).
2.  **Dispatch Request:** The agent calls its permanent, native `hub_dispatch` skill, generating a `HubDispatchRequest`.
3.  **FunctionGemma Evaluation:** FunctionGemma receives the `AgentCard` and `KosmosIntent`. It ranks playbooks, skills, and APIs, generating a `CapabilitySelectionResult`.
4.  **Lease Assembly:** FunctionGemma constructs an `ExecutionLease` containing explicitly authorized skills/APIs, applying `constraints` (e.g., timeouts, forbidden flags, secret scopes).
5.  **HUB Execution:** The agent passes the `ExecutionLease` to the HUB. The HUB physically executes the specific tool defined by the manifest, validating all schemas and side-effects.

## **4. Deployment and Bounded Workflow Boundaries**
When an agent attempts a deployment (e.g., the AEP agent deploying code), the HUB enforces the `DeploymentPlan`. This plan dictates target surfaces, allowed operations, health checks, rollback strategies, and promotion gates. The `DeploymentStepResult` is rigorously logged, and any failure triggers a predefined rollback or human-gate requirement.
