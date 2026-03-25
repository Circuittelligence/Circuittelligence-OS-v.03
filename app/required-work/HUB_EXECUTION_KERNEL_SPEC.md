# Circuittelligence OS: HUB Execution Kernel Spec

## **1. Core Identity**
The HUB is the deterministic execution kernel. It is the only component in the architecture that can physically execute a tool, module, script, or API. It is the strict enforcer of all capability contracts.

## **2. Execution Contract (The Thaw/Execute/Freeze Model)**
Every execution request to the HUB strictly follows these steps:
1.  **Validation:** The HUB accepts only a valid, active `ExecutionLease` tied to an authorized `KosmosIntent`. If the lease is expired, revoked, or the `KosmosIntent` lacks the `AUTHORIZED_EXECUTION` FORMA stamp, the request is instantly rejected.
2.  **Thaw (Loading State):** The HUB retrieves the exact `SkillManifest` or `ApiDefinition` (versioned) from the Capability Registry. It identifies the required secrets defined by the `SecretScope` and securely injects them from the OS Secrets Store (e.g., Cloudflare Secrets).
3.  **Execute (Schema Enforcement):** The HUB maps the agent's inputs strictly according to the manifest's `input_schema`. It executes the command, MCP subprocess, Python module, or API protocol exactly as defined. It enforces the `timeout_seconds` and `forbidden_flags`.
4.  **Freeze (Validation):** The HUB captures the raw output. It standardizes the output against the manifest's `output_schema`. If the output violates the schema (e.g., missing required fields, wrong data types), the execution is flagged as `schema_conformant: false` and the agent receives a failure error for retry or redrive.
5.  **Telemetry:** The HUB creates immutable `ExecutionRun`, `ExecutionStep`, and `ExecutionArtifact` records in the Postgres database, generating the precise logs that drive the Librarian and Experience Memory layers.

## **3. Invariants & Rules**
*   **Manifest Fidelity:** The HUB cannot "guess" parameters or override defined execution methods (e.g., it cannot switch an API request to a CLI call because the API is down).
*   **Policy Violations:** If execution exceeds the `max_timeout_seconds` or attempts to mutate a forbidden path, the HUB terminates the process, flags a `policy_violation: true`, and halts the run immediately.
*   **Agent Isolation:** Agents cannot bypass the HUB to reach the OS shell or external network directly. The HUB is an impassable firewall.
*   **Artifact Generation:** All durable outputs from a run (e.g., generated files, reports, compiled binaries) are registered as `ExecutionArtifact` records in Postgres, with the physical file placed in `storage_ref` (e.g., R2). Visibility is scoped (internal, tenant, public).
