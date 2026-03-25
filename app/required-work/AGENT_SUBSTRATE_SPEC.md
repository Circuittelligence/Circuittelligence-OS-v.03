# Circuittelligence OS: Agent Substrate Spec

## **1. Core Concept**
An agent in Circuittelligence OS is an archived operational definition (blueprint) that temporarily inhabits a stateful runtime body (e.g., a Cloudflare Durable Object) to execute a bounded workflow. Agents are not generic LLM wrappers; they are OS residents with distinct lifecycle events, phases, checkpoints, and intrinsic memories. They operate under a strict recursive execution discipline.

## **2. Substrate Components**
1.  **Archived Definition (`AgentDefinition`):** The blueprint stored in Postgres containing the responsibility domain, execution discipline, allowed modes, state schema, experience namespace, lifecycle rules, and version.
2.  **Runtime State (`AgentRuntimeState`):** The embodied instance containing the active task ID, current mode (e.g., `execution`, `consultation`), current phase, attempt counter, and status (e.g., `idle`, `running`, `waiting`, `completed`, `failed`, `timeout`). It maintains the active `ExecutionLease` ID.
3.  **Checkpoints (`AgentCheckpoint`):** Saved states (`state_snapshot_ref`) for loop continuity, failure recovery, and recursive orchestration tracking. This enables an agent to resume a complex, multi-step process after a timeout or failure.
4.  **Lifecycle Events (`AgentLifecycleEvent`):** Auditable transitions between states (e.g., from `idle` to `running`, or `failed` to `completed` after retries). It captures the transition reason and records the timestamp.
5.  **Intrinsic Memory (`ExperienceMemoryService`):** Lived operational competence derived solely from the execution of physical skills or APIs via HUB, never from speculative reasoning or text instructions. This drives FunctionGemma ranking during lease assembly.

## **3. Native Capability Boundary**
Every agent inherently possesses only two native skills regardless of domain or class. These are permanently defined in the OS:
1.  `hub_dispatch` (To explicitly request external capabilities, APIs, and playbooks via a `HubDispatchRequest` and receive an `ExecutionLease`).
2.  `secrets_store_access` (To handle authorized `SecretScope` injections and pass securely scoped credentials back and forth through the OS, never exposing them to the raw LLM context).

All other capabilities—writing a file, pushing a commit, sending an email, deploying a worker—must be leased dynamically via FunctionGemma and executed physically via HUB.

## **4. The NOSTOS Integration**
When an agent finishes its task (status: `completed` or `failed`), it undergoes the NOSTOS return-state integration. This integration merges the agent's completed checkpoints back into the broader system (e.g., `KosmosIntent` status updates, system-level evidence recording), preventing orphaned workflows and guaranteeing state reconciliation.
