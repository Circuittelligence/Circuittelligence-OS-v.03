---
skill_version: "1.0.1"
name: "repo_patch_apply"
display_name: "Repository Patch Apply"
description: "Apply code modifications to repository through validated patch application."
domain:
  - "coding"
  - "deployment"
owner: "Circuittelligence"
status: "active"
maturity: "verified"
tags:
  - "git"
  - "patching"
  - "code-modification"
  - "mcp"

purpose:
  summary: "Deterministic code modification through explicit patch manifests."
  allowed_tasks:
    - "apply_patch"
    - "validate_patch"
    - "commit_changes"
  disallowed_tasks:
    - "force_push"
    - "rewrite_history"
    - "delete_branches"
    - "arbitrary_git_commands"

tooling:
  tool_required: "repo_patch_apply"
  execution_type: "mcp"
  command: "python3"
  args_template:
    - "-m"
    - "tools.repo_patch_apply"
    - "--payload"
    - "{{execution_payload_json}}"
  environment_requirements:
    required_binaries:
      - "git"
      - "patch"
    required_env_vars:
      - "GIT_USER_NAME"
      - "GIT_USER_EMAIL"
    optional_env_vars: []
  allowed_invocation_method: "registered_manifest_only"
  substitution_policy: "forbid"

contracts:
  input_schema:
    type: "object"
    required:
      - "action"
      - "repo_path"
    properties:
      action:
        type: "string"
        enum: ["apply_patch", "validate_patch", "commit"]
      repo_path:
        type: "string"
      patch_content:
        type: "string"
      commit_message:
        type: "string"
      branch_name:
        type: "string"
    additionalProperties: false

  output_schema:
    type: "object"
    required:
      - "status"
    properties:
      status:
        type: "string"
        enum: ["success", "failure", "conflict"]
      commit_hash:
        type: "string"
      validation_result:
        type: "object"
      conflict_details:
        type: "array"
      error:
        type: "string"
    additionalProperties: false

execution_policy:
  timeout_seconds: 120
  retry_policy:
    max_attempts: 1
    backoff_seconds: 0
    retry_on: []
  forbidden_flags:
    - "--force"
    - "-f"
    - "--force-with-lease"
    - "rebase"
  side_effect_class: "external_mutation"
  requires_human_review: false
  requires_forma_authorized_execution: true

hub_enforcement:
  registry_key: "repo_patch_apply"
  must_match_target_skill: true
  enforce_declared_tool_only: true
  enforce_input_schema: true
  enforce_output_schema: true
  enforce_timeout: true
  enforce_forbidden_flags: true

observation_metadata:
  verification_status: "active"
  last_verified_at: "2026-03-15T00:00:00Z"
  last_verified_by: "librarian_functiongemma"
  observed_tool_exists: true
  observed_invocation_matches_manifest: true
  output_schema_match_rate: 1.0
  timeout_rate: 0.0
  retry_success_rate: 0.98
  drift_flags: []
  unstable_facts: []
  notes: "Requires AUTHORIZED_EXECUTION stamp. Conflicts must be resolved explicitly."
  recommendation: "retain"
  evidence_log:
    counters:
      total_runs: 156
      total_successes: 153
      total_failures: 3
      schema_failures: 0
      manifest_drift_events: 0
---

# Repository Patch Apply Protocol

## Overview
`repo_patch_apply` applies code modifications deterministically through validated patch application. It enforces explicit validation and conflict detection.

## Safety Constraints
- All patches must be pre-validated
- Conflicts block execution (no auto-resolution)
- Requires AUTHORIZED_EXECUTION FORMA stamp
- Commit messages are captured and logged
- No force-push or history rewriting
