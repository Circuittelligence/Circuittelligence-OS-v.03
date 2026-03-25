---
skill_version: "1.0.1"
name: "web_fetch"
display_name: "Web Fetch"
description: "Fetch content from URLs with deterministic headers and timeout handling."
domain:
  - "research"
  - "content_retrieval"
owner: "Circuittelligence"
status: "active"
maturity: "verified"
tags:
  - "http"
  - "fetch"
  - "research"
  - "mcp"

purpose:
  summary: "Deterministic HTTP fetching for research and content exploration."
  allowed_tasks:
    - "fetch_url"
    - "follow_redirects"
    - "collect_headers"
  disallowed_tasks:
    - "post_requests"
    - "modify_remote_content"
    - "bypass_robots_txt"

tooling:
  tool_required: "web_fetch"
  execution_type: "mcp"
  command: "python3"
  args_template:
    - "-m"
    - "tools.web_fetch"
    - "--payload"
    - "{{execution_payload_json}}"
  environment_requirements:
    required_binaries: []
    required_env_vars: []
    optional_env_vars:
      - "HTTP_TIMEOUT"
      - "USER_AGENT"
  allowed_invocation_method: "registered_manifest_only"
  substitution_policy: "forbid"

contracts:
  input_schema:
    type: "object"
    required:
      - "url"
    properties:
      url:
        type: "string"
        format: "uri"
      follow_redirects:
        type: "boolean"
      max_redirects:
        type: "integer"
      timeout_seconds:
        type: "integer"
      headers:
        type: "object"
    additionalProperties: false

  output_schema:
    type: "object"
    required:
      - "status"
      - "content"
    properties:
      status:
        type: "string"
        enum: ["success", "failure", "timeout"]
      content:
        type: "string"
      headers:
        type: "object"
      status_code:
        type: "integer"
      final_url:
        type: "string"
      error:
        type: "string"
    additionalProperties: false

execution_policy:
  timeout_seconds: 60
  retry_policy:
    max_attempts: 2
    backoff_seconds: 2
    retry_on:
      - "timeout"
      - "transient_network_error"
      - "5xx_error"
  forbidden_flags:
    - "--insecure"
    - "--no-verify-ssl"
  side_effect_class: "none"
  requires_human_review: false
  requires_forma_authorized_execution: false

hub_enforcement:
  registry_key: "web_fetch"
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
  timeout_rate: 0.03
  retry_success_rate: 0.96
  drift_flags: []
  unstable_facts: []
  notes: "Respects robots.txt. No SSL verification warnings."
  recommendation: "retain"
  evidence_log:
    counters:
      total_runs: 1247
      total_successes: 1198
      total_failures: 49
      schema_failures: 0
      manifest_drift_events: 0
---

# Web Fetch Protocol

## Overview
`web_fetch` retrieves content from arbitrary URLs with deterministic behavior. It is critical for CNS research phase.

## Safety Constraints
- Respects robots.txt and rate-limiting headers
- Enforces redirect limits
- Timeout enforced
- No SSL bypass allowed
- User-Agent always set properly
