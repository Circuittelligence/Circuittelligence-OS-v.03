---
skill_version: 1.0.0
name: github_mcp
display_name: GitHub MCP
description: Interacts with GitHub through the registered MCP interface.
domain:
- coding
- testing
owner: Circuittelligence
status: active
maturity: verified
tags:
- github
- mcp
purpose:
  summary: Provides deterministic GitHub repository interaction.
  allowed_tasks:
  - read_repository
  - open_issue
  disallowed_tasks:
  - arbitrary_shell_execution
tooling:
  tool_required: github_mcp
  execution_type: mcp
  command: python3
  args_template:
  - -m
  - tools.github_mcp
  - --payload
  - '{{execution_payload_json}}'
  environment_requirements:
    required_binaries:
    - python
    required_env_vars: []
    optional_env_vars:
    - GITHUB_TOKEN
    - CIRCUIT_REPO_ROOT
  allowed_invocation_method: registered_manifest_only
  substitution_policy: forbid
contracts:
  input_schema:
    type: object
    required:
    - action
    properties:
      action:
        type: string
    additionalProperties: true
  output_schema:
    type: object
    required:
    - status
    - result
    properties:
      status:
        type: string
        enum:
        - success
        - failure
      result:
        type: object
    additionalProperties: true
execution_policy:
  timeout_seconds: 120
  retry_policy:
    max_attempts: 2
    backoff_seconds: 2
    retry_on:
    - timeout
  forbidden_flags:
  - --force
  - -rf
  side_effect_class: external_mutation
  requires_human_review: false
  requires_forma_authorized_execution: true
hub_enforcement:
  registry_key: github_mcp
  must_match_target_skill: true
  enforce_declared_tool_only: true
  enforce_input_schema: true
  enforce_output_schema: true
  enforce_timeout: true
  enforce_forbidden_flags: true
observation_metadata:
  verification_status: pending
  last_verified_at: '2026-03-09T01:21:09.515694Z'
  last_verified_by: ''
  observed_tool_exists: false
  observed_invocation_matches_manifest: false
  output_schema_match_rate: 0.0
  timeout_rate: 0.0
  retry_success_rate: 0.0
  drift_flags:
  - timeout_observed
  unstable_facts: []
  notes: ''
  recommendation: review
evidence_log:
  last_run:
    execution_id: ''
    session_id: ''
    kosmos_intent_id: ''
    forma_stamp: ''
    result_status: ''
    duration_ms: 0
    schema_conformant: false
    policy_violations: []
  counters:
    total_runs: 19
    total_successes: 16
    total_failures: 3
    schema_failures: 0
    manifest_drift_events: 0
---
