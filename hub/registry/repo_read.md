---
skill_version: 1.0.1
name: repo_read
display_name: Repository Read
description: Read repository contents, metadata, and history without mutation.
domain:
- coding
- analysis
owner: Circuittelligence
status: active
maturity: verified
tags:
- git
- repository
- read-only
- mcp
purpose:
  summary: Deterministic read access to repository structure, files, and git history.
  allowed_tasks:
  - read_file_contents
  - list_directory
  - read_git_log
  - get_file_metadata
  disallowed_tasks:
  - modify_files
  - create_branches
  - delete_content
tooling:
  tool_required: repo_read
  execution_type: mcp
  command: python
  args_template:
  - -m
  - tools.repo_read
  - --payload
  - '{{execution_payload_json}}'
  environment_requirements:
    required_binaries:
    - git
    required_env_vars: []
    optional_env_vars:
    - GIT_PAGER
  allowed_invocation_method: registered_manifest_only
  substitution_policy: forbid
contracts:
  input_schema:
    type: object
    required:
    - action
    - repo_path
    properties:
      action:
        type: string
        enum:
        - read_file
        - list_dir
        - get_log
        - get_metadata
      repo_path:
        type: string
      file_path:
        type: string
      limit:
        type: integer
    additionalProperties: false
  output_schema:
    type: object
    required:
    - status
    properties:
      status:
        type: string
        enum:
        - success
        - failure
      content:
        type: string
      entries:
        type: array
      metadata:
        type: object
      error:
        type: string
    additionalProperties: false
execution_policy:
  timeout_seconds: 60
  retry_policy:
    max_attempts: 2
    backoff_seconds: 1
    retry_on:
    - timeout
    - transient_network_error
  forbidden_flags:
  - --force
  - -D
  side_effect_class: none
  requires_human_review: false
  requires_forma_authorized_execution: false
hub_enforcement:
  registry_key: repo_read
  must_match_target_skill: true
  enforce_declared_tool_only: true
  enforce_input_schema: true
  enforce_output_schema: true
  enforce_timeout: true
  enforce_forbidden_flags: true
observation_metadata:
  verification_status: active
  last_verified_at: '2026-03-22T22:57:55.218350Z'
  last_verified_by: librarian_functiongemma
  observed_tool_exists: true
  observed_invocation_matches_manifest: true
  output_schema_match_rate: 1.0
  timeout_rate: 0.0
  retry_success_rate: 1.0
  drift_flags: []
  unstable_facts: []
  notes: Read-only skill. No side effects.
  recommendation: trusted
  evidence_log:
    counters:
      total_runs: 47
      total_successes: 47
      total_failures: 0
      schema_failures: 0
      manifest_drift_events: 0
evidence_log:
  counters:
    total_runs: 1
    total_successes: 1
  rolling_history:
  - success
  last_run:
    latency_breakdown:
      thaw_ms: 0
      proc_ms: 204
      freeze_ms: 9
    resource_usage:
      peak_memory_mb: 8.92
    exit_code: 0
    nomen_id: unknown
    timestamp: '2026-03-22T22:57:55.218350Z'
    status: success
---

# Repository Read Protocol

## Overview
`repo_read` provides strictly read-only access to repository contents, structure, and metadata. It enforces side-effect-free operation through manifest constraints.

## Safety Guarantees
- No file modifications
- No branch creation/deletion
- No configuration changes
- Pure information retrieval only
