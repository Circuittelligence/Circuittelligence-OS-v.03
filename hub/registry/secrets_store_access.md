---
skill_version: "1.0.1"
name: "secrets_store_access"
display_name: "Secrets Store Access"
description: "Native skill owned by every agent. Handles authorized secret scope injections and secure credential passing."
domain:
  - "execution"
  - "security"
owner: "Circuittelligence"
status: "active"
maturity: "verified"
tags:
  - "native"
  - "permanent"
  - "secrets"
  - "security"

purpose:
  summary: "The only permanent skill for credential access. Mediates all secret injection."
  allowed_tasks:
    - "request_secret_scope"
    - "inject_credentials"
    - "validate_secret_authorization"
  disallowed_tasks:
    - "store_secrets_locally"
    - "log_credentials"
    - "expose_secrets_to_context"

tooling:
  tool_required: "secrets_store_access"
  execution_type: "mcp"
  command: "python3"
  args_template:
    - "-m"
    - "tools.secrets_store_access"
    - "--payload"
    - "{{execution_payload_json}}"
  environment_requirements:
    required_binaries: []
    required_env_vars: []
    optional_env_vars: []
  allowed_invocation_method: "native_agent_capability"
  substitution_policy: "forbid"

contracts:
  input_schema:
    type: "object"
    required:
      - "intent_id"
      - "secret_scope_name"
    properties:
      intent_id:
        type: "string"
        format: "uuid"
      secret_scope_name:
        type: "string"
      lease_id:
        type: "string"
        format: "uuid"
      required_keys:
        type: "array"
        items:
          type: "string"
    additionalProperties: false

  output_schema:
    type: "object"
    required:
      - "status"
    properties:
      status:
        type: "string"
        enum: ["authorized", "denied", "expired"]
      injected_secrets:
        type: "object"
      secret_scope_id:
        type: "string"
        format: "uuid"
      expiry_at:
        type: "string"
        format: "date-time"
      error:
        type: "string"
    additionalProperties: false

execution_policy:
  timeout_seconds: 10
  retry_policy:
    max_attempts: 1
    backoff_seconds: 0
    retry_on: []
  forbidden_flags: []
  side_effect_class: "none"
  requires_human_review: false
  requires_forma_authorized_execution: false

hub_enforcement:
  registry_key: "secrets_store_access"
  must_match_target_skill: true
  enforce_declared_tool_only: true
  enforce_input_schema: true
  enforce_output_schema: true
  enforce_timeout: true
  enforce_forbidden_flags: true

observation_metadata:
  verification_status: "permanent"
  last_verified_at: "2026-03-20T00:00:00Z"
  last_verified_by: "system"
  observed_tool_exists: true
  observed_invocation_matches_manifest: true
  output_schema_match_rate: 1.0
  timeout_rate: 0.0
  retry_success_rate: 1.0
  drift_flags: []
  unstable_facts: []
  notes: "Native skill. Permanent. No drift possible."
  recommendation: "retain"
  evidence_log:
    counters:
      total_runs: 0
      total_successes: 0
      total_failures: 0
      schema_failures: 0
      manifest_drift_events: 0
---

# Secrets Store Access Protocol

## Overview
`secrets_store_access` is the second permanent skill owned by every agent. It is the sole mechanism by which agents request and receive authorized credentials without ever storing or exposing them.

## Strict Governance
This skill **never** returns raw secrets to the agent's context. Instead, it returns a scoped binding that the HUB injects at execution time. Credentials are never logged, cached, or persisted by the agent.

## How It Works
1. Agent needs to execute a capability requiring credentials (e.g., GitHub API)
2. Agent calls `secrets_store_access` with the required secret scope name
3. System validates the agent's authorization against the `SecretScope` policy
4. If authorized, secrets are bound to the `ExecutionLease` with expiry
5. HUB injects secrets into the environment only at execution time
6. Secrets are discarded immediately after execution
7. No record of the actual secret material is retained

## Invariant
Secrets never flow through agent memory, logs, or context. They are injected only at the moment of HUB execution.
