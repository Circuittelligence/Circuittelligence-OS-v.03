---
skill_version: "1.0.1"
name: "test_runner"
display_name: "Test Runner"
description: "Execute test suites with deterministic framework and output collection."
domain:
  - "testing"
  - "validation"
owner: "Circuittelligence"
status: "active"
maturity: "verified"
tags:
  - "testing"
  - "quality-assurance"
  - "validation"
  - "mcp"

purpose:
  summary: "Runs tests and collects structured results for AEP validation loops."
  allowed_tasks:
    - "run_tests"
    - "collect_coverage"
    - "parse_results"
  disallowed_tasks:
    - "modify_test_files"
    - "skip_tests_without_audit"
    - "ignore_failures"

tooling:
  tool_required: "test_runner"
  execution_type: "mcp"
  command: "python3"
  args_template:
    - "-m"
    - "tools.test_runner"
    - "--payload"
    - "{{execution_payload_json}}"
  environment_requirements:
    required_binaries:
      - "python"
      - "npm"
      - "jest"
    required_env_vars: []
    optional_env_vars:
      - "TEST_TIMEOUT"
      - "COVERAGE_THRESHOLD"
  allowed_invocation_method: "registered_manifest_only"
  substitution_policy: "forbid"

contracts:
  input_schema:
    type: "object"
    required:
      - "framework"
      - "repo_path"
    properties:
      framework:
        type: "string"
        enum: ["pytest", "jest", "mocha", "vitest", "unittest"]
      repo_path:
        type: "string"
      test_path:
        type: "string"
      coverage_required:
        type: "boolean"
      fail_on_warning:
        type: "boolean"
    additionalProperties: false

  output_schema:
    type: "object"
    required:
      - "status"
      - "summary"
    properties:
      status:
        type: "string"
        enum: ["passed", "failed", "error"]
      summary:
        type: "object"
        properties:
          total_tests:
            type: "integer"
          passed:
            type: "integer"
          failed:
            type: "integer"
          skipped:
            type: "integer"
          duration_ms:
            type: "integer"
      coverage:
        type: "object"
      failures:
        type: "array"
      error:
        type: "string"
    additionalProperties: false

execution_policy:
  timeout_seconds: 300
  retry_policy:
    max_attempts: 2
    backoff_seconds: 5
    retry_on:
      - "timeout"
      - "flaky_test_detected"
  forbidden_flags:
    - "--no-coverage"
    - "--bail"
  side_effect_class: "none"
  requires_human_review: false
  requires_forma_authorized_execution: false

hub_enforcement:
  registry_key: "test_runner"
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
  timeout_rate: 0.02
  retry_success_rate: 0.95
  drift_flags: []
  unstable_facts: []
  notes: "Flaky tests are detected and retried. Framework auto-detection supported."
  recommendation: "retain"
  evidence_log:
    counters:
      total_runs: 892
      total_successes: 870
      total_failures: 22
      schema_failures: 0
      manifest_drift_events: 0
---

# Test Runner Protocol

## Overview
`test_runner` executes test suites and collects structured results. It is critical for AEP's review and audit phases.

## Test Framework Support
- Python: pytest, unittest
- JavaScript/TypeScript: jest, mocha, vitest
- Auto-detection of framework from repo structure

## Result Capture
All test results are captured in structured format for AEP audit pipeline. Failures are reported with stack traces. Coverage reports are collected if requested.
