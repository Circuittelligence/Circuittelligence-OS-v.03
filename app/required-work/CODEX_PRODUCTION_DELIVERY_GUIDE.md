# Circuittelligence OS: Codex Production Delivery Guide

This document defines exactly what Codex (or the human operator) must do in VS Code to deliver the Circuittelligence OS execution layer into a real production environment.

---

## **1. What Is Already Implemented (DO NOT BREAK)**
The repository currently represents a **vertical slice of the OS kernel**. You must preserve the following working components:
*   `lib/forma-kernel.ts` (Epistemic authorization)
*   `lib/turnstile.ts` & `turnstile-index.json` (Perimeter classification)
*   `hub/main.py` & `kosmos-intent-v1.json` (HUB execution kernel prototype)
*   `worker/src/index.ts` & `polaris.ts` (Cloudflare Worker entry surface & Durable Object state machine)
*   `app/`, `components/`, `hooks/` (Next.js visual runtime explorer)

**Rule:** Do not globally refactor or move these files until Phase 2 (the atomic physical restructure). For now, the new production layers (`functiongemma/`, `registry/`, `agents/`, `memory/`) sit *alongside* them.

---

## **2. Database & Infrastructure Provisioning (Manual Execution Steps)**

### **A. Postgres Provisioning**
The OS relies on a strictly defined multi-schema relational database.
1.  **Provision a real Postgres instance** (e.g., Supabase, Neon, AWS RDS, or GCP Cloud SQL).
2.  **Apply the Migration Pack:**
    *   Locate `app/required-work/POSTGRES_MIGRATION_PACK.sql`.
    *   Connect to the production Postgres instance via `psql` or your database client.
    *   Execute the entire script to generate the `core`, `hub`, `registry`, `agents`, `memory`, `aep`, `cns`, and `ops` schemas and their respective tables.

### **B. Directus Deployment**
Directus serves as the structured management surface for operators.
1.  **Deploy Directus** pointing to the newly provisioned Postgres instance.
2.  **Configure Collections:** Configure Directus to expose the following tables initially:
    *   `core.tenants`, `core.users`, `core.sessions`
    *   `registry.skill_definitions`, `registry.skill_manifests`, `registry.api_definitions`, `registry.playbook_templates`
    *   `registry.capability_annotations`, `registry.capability_evidence`
    *   `agents.agent_definitions`, `ops.responsibility_agent_profiles`, `ops.resource_agent_profiles`, `ops.maintenance_runbooks`
3.  *Note: Keep noisy execution tables (`hub.execution_steps`, `memory.agent_experience_edges`, `hub.execution_runs`) hidden from the UI initially.*

### **C. Cloudflare Configuration (Credentials & Bindings)**
The runtime body of the OS lives in Cloudflare.
1.  **Update `wrangler.toml`:**
    *   Ensure the `[[durable_objects.bindings]]` block correctly maps to the Agent Substrate class (e.g., `Polaris` or the new `AgentRuntime`).
    *   Configure D1 or Hyperdrive bindings if the Worker needs to query Postgres natively from the edge.
2.  **Set Live Secrets:** Use `npx wrangler secret put <KEY>` for the following required bindings:
    *   `DB_URL` (Postgres connection string for Hyperdrive or direct pg connection)
    *   `DIRECTUS_ADMIN_TOKEN` (If the Worker interacts with the Directus API)
    *   Tenant-specific API keys defined in `registry.secret_scopes` (e.g., `CLOUDFLARE_PROD_WRITE`, `GITHUB_TOKEN`).
    *   *Do NOT commit these secrets to `.env` or the codebase.*

---

## **3. Implementation Tasks for Codex (VS Code)**

To finalize the 14-step OS pipeline (`TURNSTILE → FORMA → KOSMOS → FunctionGemma → ExecutionLease → HUB → Evidence → Agent Experience`), Codex must implement real database-backed services:

### **A. Wire the Registry Service (Postgres)**
*   Open `registry/RegistryService.ts` and create `PgRegistryService.ts`.
*   Implement real SQL queries (using `pg`, `postgres`, or Cloudflare Hyperdrive) against the `registry.skill_definitions`, `registry.skill_manifests`, and `registry.capability_evidence` tables.

### **B. Wire the FunctionGemma Assembler (LLM + Postgres)**
*   Open `functiongemma/CapabilityAssembler.ts` and create `PgCapabilityAssembler.ts`.
*   Implement `evaluateRequest` to query the new `PgRegistryService`. If dynamic ranking is required, integrate the specific LLM call here, providing it the `AgentCard` and `ExperienceSummary`.
*   Implement `assembleLease` to physically `INSERT INTO hub.execution_leases` in Postgres.

### **C. Update the HUB Boundary (Strict Manifest Enforcement)**
*   The current `hub/main.py` executes tools defined by the manifest.
*   Update `hub/main.py` (or rewrite in TS depending on the final architecture) to strictly enforce the `ExecutionLease`. It must query `hub.execution_leases` to verify the lease is `active` and unexpired before execution.
*   Ensure the HUB performs an `INSERT INTO hub.execution_runs` and `hub.execution_steps` in Postgres upon tool execution.

### **D. Wire the Agent Substrate & Experience Memory**
*   Open `agents/AgentRuntime.ts` and create `DurableObjectAgentRuntime.ts`. Map the `AgentRuntime` to Cloudflare Durable Objects. The Durable Object `state.storage` should sync checkpoints to `agents.agent_checkpoints`.
*   Open `memory/ExperienceMemoryService.ts` and create `PgExperienceMemoryService.ts`. When the HUB returns an execution result, `updateExperience` must execute an `UPDATE memory.agent_experience_nodes SET alpha = alpha + $1, beta = beta + $2 WHERE ...`.

---

## **4. Final Validation**
1.  Create a test tenant in `core.tenants`.
2.  Seed the `registry.native_skill_definitions` with `hub_dispatch` and `secrets_store_access`.
3.  Deploy the worker via `npx wrangler deploy`.
4.  Execute a test intent through the frontend UI and verify that:
    *   The intent hits TURNSTILE/FORMA.
    *   FunctionGemma issues a lease.
    *   The HUB executes the real tool via the manifest.
    *   The Run, Evidence, and Experience rows physically appear in Postgres.
