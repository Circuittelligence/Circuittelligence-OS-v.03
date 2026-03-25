# Circuittelligence OS: Agent Experience Memory Spec

## **1. Core Concept**
Circuittelligence OS rigidly separates shared institutional evidence (Registry) from the intrinsic, lived operational experience of a specific agent. This compounding intrinsic memory forms the economic moat of the system. An agent "learns" not by reading instructions, but by attempting actions and processing the physical outcomes (success or failure) recorded by the HUB.

## **2. Memory Dynamics**
1.  **Intrinsic Experience (`AgentExperienceNode`):** An isolated, Bayesian-reinforced behavioral pattern belonging only to a specific agent's domain. Examples: "Deploying a Next.js worker via the `cloudflare_api` to the `prod` environment consistently succeeds."
2.  **Direct-Experience-Only Update Law:** Memory nodes can only be reinforced (increased `alpha`) or demoted (increased `beta`) based on `ExperienceUpdateEvent` logs derived directly from actual HUB execution results (`ExecutionRun`). They cannot be updated from instructions, registry descriptions, LLM context windows, or speculative reasoning. This prevents hallucination from poisoning the agent's operational competence.
3.  **Decay and Re-ranking:** Memories decay over time based on a `decay_half_life`. Nodes with consistent, recent success are preferred in future FunctionGemma capability selections (e.g., generating an `ExperienceSummary` that elevates a specific playbook). Frequently failing or timeout-prone nodes are rapidly demoted or retired (`status: demoted` or `retired`).
4.  **Experience Edges (`AgentExperienceEdge`):** Relationships between experience patterns (e.g., "Deploying to Prod" -> "Requires Database Migration First"). These edges are also Bayesian-weighted and reinforced based on sequential execution success.

## **3. Shared Evidence vs. Intrinsic Experience**
*   **Shared Evidence (Registry):** General success rates, schema mismatches, and latency spikes of a tool or API across the entire OS (all agents, all tenants). Used for platform health, manifest updates, and Librarian maintenance.
*   **Intrinsic Experience (Memory):** An agent's personalized track record ("worker_deploy_v2 reliable in prod, cloudflare_api latency spike after step 3"). Used exclusively by that specific agent (and FunctionGemma) during lease assembly to optimize future runs.

## **4. Memory Updates in the Runtime Loop**
1.  HUB executes the tool/API and logs an `ExecutionRun`.
2.  An `ExperienceUpdateEvent` is immediately fired.
3.  The relevant `AgentExperienceNode`'s `alpha` (success) or `beta` (failure) is adjusted.
4.  The node's overall `weight` is recalculated based on its new alpha/beta values and time decay.
5.  A new `ExperienceSummary` is generated, summarizing top patterns, demoted patterns, recent failures, preferred routes, and vendor reliability notes.
6.  This summary is passed back to FunctionGemma in the `AgentCard` on the next `HubDispatchRequest`.
