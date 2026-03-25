---
skill_version: 1.0.0
name: sql_query_mcp
display_name: SQL Query MCP
description: Executes read-only SQL queries against the database.
domain:
- data
- retrieval
owner: Circuittelligence
status: active
maturity: verified
tags:
- sql
- database
- mcp
purpose:
  summary: Provides deterministic database retrieval operations.
  allowed_tasks:
  - select
  - explain
  disallowed_tasks:
  - insert
  - update
  - delete
  - drop
  - truncate
  - alter
tooling:
  tool_required: sql_query_mcp
  execution_type: mcp
  command: python3
  args_template:
  - -m
  - tools.sql_query_mcp
  - --payload
  - '{{execution_payload_json}}'
  environment_requirements:
    required_binaries:
    - python
    required_env_vars:
    - CIRCUIT_DB_URL
    - DATABASE_URL
    optional_env_vars: []
  allowed_invocation_method: registered_manifest_only
  substitution_policy: forbid
contracts:
  input_schema:
    type: object
    required:
    - query
    properties:
      query:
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
  timeout_seconds: 60
  retry_policy:
    max_attempts: 1
    backoff_seconds: 0
    retry_on: []
  forbidden_flags:
  - --force
  - DROP
  - DELETE
  - UPDATE
  - INSERT
  side_effect_class: read_only
  requires_human_review: false
  requires_forma_authorized_execution: true
hub_enforcement:
  registry_key: sql_query_mcp
  must_match_target_skill: true
  enforce_declared_tool_only: true
  enforce_input_schema: true
  enforce_output_schema: true
  enforce_timeout: true
  enforce_forbidden_flags: true
observation_metadata:
  verification_status: pending
  last_verified_at: '2026-03-09T01:21:09.413722Z'
  last_verified_by: ''
  observed_tool_exists: false
  observed_invocation_matches_manifest: false
  output_schema_match_rate: 0.0
  timeout_rate: 0.0
  retry_success_rate: 0.0
  drift_flags:
  - output_schema_drift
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
    total_runs: 8
    total_successes: 0
    total_failures: 8
    schema_failures: 8
    manifest_drift_events: 8
---
