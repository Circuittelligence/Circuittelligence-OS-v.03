---
skill_version: 1.0.0
name: local_fs_mcp
display_name: Local File System MCP
description: Local file system reads/writes and directory operations.
domain:
- system
- storage
owner: Circuittelligence
status: active
maturity: verified
tags:
- fs
- local
- mcp
purpose:
  summary: Provides bounded access to the local file system.
  allowed_tasks:
  - read_file
  - list_directory
  - write_file
  disallowed_tasks:
  - delete_system_files
  - change_permissions
tooling:
  tool_required: local_fs_mcp
  execution_type: mcp
  command: python3
  args_template:
  - -m
  - tools.local_fs_mcp
  - --payload
  - '{{execution_payload_json}}'
  environment_requirements:
    required_binaries:
    - python
    required_env_vars: []
    optional_env_vars:
    - CIRCUIT_FS_ROOT
    - ALLOWED_FS_ROOT
    - CIRCUIT_FS_MAX_READ_BYTES
  allowed_invocation_method: registered_manifest_only
  substitution_policy: forbid
contracts:
  input_schema:
    type: object
    required:
    - action
    - path
    properties:
      action:
        type: string
      path:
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
  timeout_seconds: 30
  retry_policy:
    max_attempts: 1
    backoff_seconds: 0
    retry_on: []
  forbidden_flags:
  - --force
  - -rf
  - /root
  side_effect_class: local_mutation
  requires_human_review: false
  requires_forma_authorized_execution: true
hub_enforcement:
  registry_key: local_fs_mcp
  must_match_target_skill: true
  enforce_declared_tool_only: true
  enforce_input_schema: true
  enforce_output_schema: true
  enforce_timeout: true
  enforce_forbidden_flags: true
observation_metadata:
  verification_status: pending
  last_verified_at: '2026-03-09T01:21:09.610821Z'
  last_verified_by: ''
  observed_tool_exists: false
  observed_invocation_matches_manifest: false
  output_schema_match_rate: 0.0
  timeout_rate: 0.0
  retry_success_rate: 0.0
  drift_flags: []
  unstable_facts: []
  notes: ''
  recommendation: retain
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
    total_runs: 13
    total_successes: 13
    total_failures: 0
    schema_failures: 0
    manifest_drift_events: 0
---
