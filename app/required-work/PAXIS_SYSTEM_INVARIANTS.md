# Circuittelligence OS: System Invariants

These invariants are the non-negotiable laws defining the architecture. Any code or operational change that violates these invariants is considered a systemic failure and must be reverted.

## **Invariant 1: No Action Without Authorization**
Every intent originating from a user, scheduled maintenance trigger, or another agent must pass the TURNSTILE and FORMA gates to produce a formal `KosmosIntent`. There is no implicit or "shadow" execution path in the OS.

## **Invariant 2: No Memory Write Without FORMA**
Direct mutation to the system's shared canonical memory (LOCI/ALETHEIA) must pass epistemic gates. Speculative agent writing into institutional knowledge is strictly forbidden.

## **Invariant 3: No Execution Outside Manifests**
The HUB is the singular, exclusive executor. It must strictly adhere to the `SkillManifest` or `ApiDefinition` from the Capability Registry. Agents cannot invent capabilities, write arbitrary bash scripts to run, or bypass the schema.

## **Invariant 4: No Silent Execution**
Every tool or API execution must generate an `ExecutionRun` and `ExecutionStep` record in Postgres. No network request or state mutation can occur without producing auditable artifacts linked to a specific `ExecutionLease`.

## **Invariant 5: Capability Sovereignty (No Permanent Tool Ownership)**
Agents natively own exactly two skills for their entire lifecycle:
1. `hub_dispatch`
2. `secrets_store_access`.
All other skills, APIs, and playbooks are dynamically issued via a time-limited `ExecutionLease` by the FunctionGemma capability assembler.

## **Invariant 6: Intrinsic Experience Updates Only From Lived Evidence**
An agent's intrinsic experience (`AgentExperienceNode`) is the system's economic moat. It can only be updated (altering alpha/beta weights and decay patterns) via direct, validated HUB execution results (`ExperienceUpdateEvent`). It cannot be updated from text instructions, registry descriptions, LLM context windows, or speculative reasoning.

## **Invariant 7: The Separation of Registry and Memory**
The **Registry** is for authorization, policy, manifests, and shared institutional evidence (e.g., "The Cloudflare API is currently throwing 500s across the platform").
The **Experience Memory** is the lived operational competence of a specific agent line (e.g., "Agent A has learned that Playbook X succeeds 94% of the time when compiling Next.js"). These two data stores must never be conflated.

## **Invariant 8: Absolute Tenant Data Sovereignty**
The client owns their data; Circuittelligence owns the capability infrastructure. Architecture must enforce tenant data boundaries logically (via Postgres schemas/RLS) and physically (via Cloudflare routing and environment isolation). There is no implicit tenancy; every request must resolve to a `tenant_id`.
