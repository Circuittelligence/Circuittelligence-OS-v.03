# Circuittelligence OS: Skill Manifest Schema v1

## **1. Core Concept**
The `SkillManifest` is the canonical execution recipe for *any* capability in the OS. It is not an advisory description for an LLM prompt; it is a strict, programmatic contract that the HUB enforces during execution. It prevents the usual AI failure mode of "inventing methods" or hallucinating parameters.

## **2. Structural Layers**
1.  **Specification:** Identity, domain, purpose, and version control (`name`, `display_name`, `description`, `domain`, `status`, `version`).
2.  **Execution Contract (The Law):** The exact physical mechanics of execution.
    *   `tool_required`: The specific binary, script, or endpoint.
    *   `execution_type`: Must be one of `mcp` (Model Context Protocol), `python_module`, `cli`, or `api_protocol`.
    *   `command`, `args_template`: The explicit format string or structure.
    *   `input_schema`, `output_schema`: JSON schemas that the HUB uses to validate data *before* and *after* execution. Failure here halts the process.
    *   `timeout_seconds`, `retry_policy`: Explicit bounds on execution time and redrive logic.
    *   `forbidden_flags`, `side_effect_class`: Safety bounds restricting destructive actions or specific command arguments (e.g., `rm -rf`).
    *   `requires_forma_authorized_execution`: Forces the HUB to check the `KosmosIntent` for the `AUTHORIZED_EXECUTION` stamp.
3.  **Observation Metadata:** Dynamic performance tracking maintained by the Librarian (`verification_status`, `last_verified_at`, `observed_invocation_matches_manifest`, `output_schema_match_rate`, `timeout_rate`, `retry_success_rate`, `drift_flags`, `recommendation`).
4.  **Evidence Log:** A summary of recent execution outcomes informing FunctionGemma ranking.

## **3. The `api_protocol` Extension (`ApiDefinition`)**
If `execution_type` is `api_protocol`, the manifest dictates interaction with SaaS APIs, vendor integrations, or internal HTTP endpoints. It defines:
*   `provider` (e.g., 'notion', 'github').
*   `method` (e.g., 'POST', 'GET').
*   `path_template`, `headers_template`, `query_template`, `body_template`.
*   `auth_mode` (e.g., 'bearer_token') and `secret_scope_required` (e.g., 'notion_prod_write').
*   `rate_limit_class`, `idempotency_policy`.
This maintains strict determinism over network boundaries, ensuring the agent cannot craft arbitrary HTTP requests.
