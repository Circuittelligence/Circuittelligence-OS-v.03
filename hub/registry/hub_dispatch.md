---
skill_version: "1.0.0"
name: "hub_dispatch"
display_name: "HUB Dispatch"
description: "Native skill owned by every agent. Dispatches capability requests to FunctionGemma for lease assembly."
domain:
  - "execution"
  - "orchestration"
owner: "Circuittelligence"
status: "active"
maturity: "verified"
tags:
  - "native"
  - "permanent"
  - "hub"
  - "system"

purpose:
  summary: "The only permanent skill agents own. Issues capability requests to HUB."
  allowed_tasks:
    - "request_capability"
    - "submit_lease"
    - "report_execution_result"
  disallowed_tasks:
    - "execute_tools_directly"
    - "bypass_lease_validation"
    - "mutate_registry"

tooling:
  tool_required: "hub_dispatch"
  execution_type: "native"
  command: "hub_dispatch"
  args_template: []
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
      - "requested_capability_class"
    properties:
      intent_id:
        type: "string"
        format: "uuid"
      requested_capability_class:
        type: "string"
      requested_scope:
        type: "object"
      reasoning_summary:
        type: "string"
      context_refs:
        type: "array"
        items:
          type: "string"
      requires_secrets:
        type: "boolean"
    additionalProperties: false

  output_schema:
    type: "object"
    required:
      - "status"
      - "lease_id"
    properties:
      status:
        type: "string"
        enum: ["issued", "denied", "error"]
      lease_id:
        type: "string"
        format: "uuid"
      authorized_skills:
        type: "array"
        items:
          type: "string"
      authorized_apis:
        type: "array"
        items:
          type: "string"
      constraints:
        type: "object"
      error:
        type: "string"
    additionalProperties: false

execution_policy:
  timeout_seconds: 30
  retry_policy:
    max_attempts: 1
    backoff_seconds: 0
    retry_on: []
  forbidden_flags: []
  side_effect_class: "none"
  requires_human_review: false
  requires_forma_authorized_execution: false

hub_enforcement:
  registry_key: "hub_dispatch"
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

# HUB Dispatch Protocol

## Overview
`hub_dispatch` is the sole permanent skill owned by every agent in Circuittelligence OS. It is the physical mechanism by which agents request capabilities from the execution layer without permanently owning those capabilities.

## Strict Governance
Execution of `hub_dispatch` is a **native system capability**. It is invoked directly by the agent runtime, never through the HUB execution kernel. It is the gateway to all other capabilities.

## How It Works
1. Agent recognizes it needs external capability
2. Agent calls `hub_dispatch` with intent and capability request
3. FunctionGemma evaluates the request against registry and policy
4. FunctionGemma issues an `ExecutionLease` with bounded constraints
5. Agent receives lease and submits it to HUB for actual execution
6. After execution, agent reports results back through hub_dispatch
7. Evidence is recorded and agent experience is updated

## Invariant
No agent ever bypasses `hub_dispatch`. All capability requests flow through this native skill.
