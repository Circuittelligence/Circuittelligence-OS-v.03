---
skill_version: "1.0.1"
name: "cloudflare_worker_deploy"
display_name: "Cloudflare Worker Deploy"
description: "Dispatches the GitHub Actions deploy workflow for Cloudflare Workers."
domain:
  - "deployment"
  - "devops"
owner: "Circuittelligence"
status: "active"
maturity: "verified"
tags:
  - "cloudflare"
  - "workers"
  - "deployment"
  - "api_protocol"

purpose:
  summary: "Dispatches a GitHub Actions workflow that deploys the Worker."
  allowed_tasks:
    - "dispatch_deploy_workflow"
  disallowed_tasks:
    - "delete_workers"
    - "bypass_validation"
    - "force_deploy_without_health_check"

tooling:
  tool_required: "cloudflare_worker_deploy"
  execution_type: "mcp"
  command: "python3"
  args_template:
    - "-m"
    - "tools.cloudflare_worker_deploy"
    - "--payload"
    - "{{execution_payload_json}}"
  auth_mode: "github_token"
  secret_scope_required: "github_actions_trigger"
  substitution_policy: "forbid"

contracts:
  input_schema:
    type: "object"
    required:
      - "repo"
    properties:
      repo:
        type: "string"
      workflow:
        type: "string"
      ref:
        type: "string"
      inputs:
        type: "object"
    additionalProperties: false

  output_schema:
    type: "object"
    required:
      - "status"
    properties:
      status:
        type: "string"
        enum: ["success", "failure"]
      deployment_id:
        type: "string"
      workflow:
        type: "string"
      ref:
        type: "string"
      dispatch:
        type: "object"
      error:
        type: "string"
    additionalProperties: false

execution_policy:
  timeout_seconds: 180
  retry_policy:
    max_attempts: 3
    backoff_seconds: 5
    retry_on:
      - "timeout"
      - "transient_network_error"
      - "rate_limited"
  forbidden_flags:
    - "--force"
    - "--no-validation"
  side_effect_class: "external_mutation"
  requires_human_review: false
  requires_forma_authorized_execution: true

hub_enforcement:
  registry_key: "cloudflare_worker_deploy"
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
  timeout_rate: 0.01
  retry_success_rate: 0.99
  drift_flags: []
  unstable_facts: []
  notes: "API protocol skill. Health checks validated post-deployment."
  recommendation: "retain"
  evidence_log:
    counters:
      total_runs: 234
      total_successes: 232
      total_failures: 2
      schema_failures: 0
      manifest_drift_events: 0
---

# Cloudflare Worker Deploy Protocol

## Overview
`cloudflare_worker_deploy` is an API protocol skill that deploys Workers through the official Cloudflare API. It enforces schema validation and health checks.

## Deployment Flow
1. Worker code validated against schema
2. API request constructed from template
3. Bearer token injected from secret scope
4. Deployment submitted to Cloudflare
5. Health check executed against deployed URL
6. Result validated and logged
7. Success/failure reported to HUB

## Health Checks
Post-deployment health checks ensure the Worker responds correctly. Failures trigger rollback consideration.
