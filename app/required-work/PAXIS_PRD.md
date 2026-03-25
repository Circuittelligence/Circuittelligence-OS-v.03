# Circuittelligence OS: Product Requirements Document (PRD)

## **1. Product Overview**
Circuittelligence OS is not a generic AI wrapper or a prompt-engineering library; it is a rigid, multi-tenant agentic operating system designed to run on the Cloudflare network. Its core purpose is to provide an execution environment where advanced AI agents can act on behalf of the company with deterministic safety, bounded capabilities, and auditable evidence, all while separating shared institutional knowledge from intrinsic, compounding agent experience.

## **2. Core System Properties**
1.  **Deterministic Execution Authority:**
    *   No tool or action can occur without passing the TURNSTILE classifier and the FORMA epistemic authority gate.
    *   The HUB is the only component allowed to execute code, invoke APIs, or touch the network.
2.  **Capability Sovereignty (No Permanent Ownership):**
    *   Agents permanently own exactly two skills: `hub_dispatch` and `secrets_store_access`.
    *   Everything else—writing files, calling GitHub, deploying workers—must be leased dynamically through an `ExecutionLease` constructed by FunctionGemma.
3.  **Registry as Institutional Knowledge:**
    *   The OS abandons text files for capabilities. The Registry (Postgres) is the auditable, dynamic ledger for all skills, API definitions, playbooks, capability policies, and execution evidence.
4.  **Intrinsic Agent Experience:**
    *   Agents maintain their own operational memory (lived experience) completely isolated from shared Registry evidence.
    *   This memory is updated *only* from the physical outcomes of execution (success/failure), never from instructions or speculative reasoning. This creates a compounding economic moat for the agent.
5.  **Agents as OS Processes:**
    *   Agents are not "apps". They are stateful OS residents inhabiting a runtime body (e.g., Cloudflare Durable Objects).
    *   They receive scoped leases, operate within a bounded responsibility domain, and checkpoint their state during recursive loops.
6.  **Skills as Executable Contracts:**
    *   Skill manifests are complete execution recipes defining schemas, retries, timeouts, and side-effect classes. The HUB enforces them perfectly.

## **3. The 14-Step Runtime Loop**
Every action inside the OS follows this physical path:
1.  **Intent Initiation:** Proposal arrives (user, cron, agent).
2.  **TURNSTILE Classification:** Classifies the epistemic nature (e.g., Speculation, Execution Request).
3.  **FORMA Verification:** Enforces epistemic authority against policy/tenant boundaries.
4.  **KOSMOS Intent Creation:** A structured, formal unit of work is spawned.
5.  **Agent Activation:** The embodied runtime is loaded or resumed.
6.  **Capability Request:** The Agent realizes it lacks tools and uses `hub_dispatch`.
7.  **FunctionGemma Evaluation:** FG reads the AgentCard, Intent, and shared Registry state.
8.  **Capability Ranking:** FG selects and ranks the best playbook or skill set.
9.  **Execution Lease Issued:** A time-bound, constraint-heavy `ExecutionLease` is handed to the agent.
10. **HUB Execution:** Agent submits lease to HUB. HUB enforces the manifest contract.
11. **Tool/API Invocation:** HUB runs the physical code or SaaS API protocol.
12. **Result Validation:** HUB verifies output schema and artifacts.
13. **Evidence Recording:** Shared Registry is updated with the outcome (success, latency, drift).
14. **Agent Experience Update:** The specific agent's intrinsic memory nodes (alpha/beta weights) are updated based purely on the execution evidence.

## **4. Deployment Posture**
*   **Public Narrative Surface:** `circuittelligence.com` (Marketing & Brand)
*   **Protected Operating Surface:** `circuittelligence.net` (Cloudflare Access/Auth, multi-tenant boundaries)
*   **Data Isolation:** Each tenant has hard boundaries via Postgres schemas/RLS and Cloudflare subdomain routing.
*   **Persistent Storage:** Postgres (System of Record), Directus (Operator GUI), R2 (Artifacts).
