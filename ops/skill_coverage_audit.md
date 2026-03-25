# Skill Coverage Audit — AGENT_TO_SKILL_MATRIX_V1

**Generated**: 2026-03-23
**Source**: `app/required-work/AGENT_TO_SKILL_MATRIX_V1.md`

## Implemented Tools (hub/tools/)

| Tool | Registry Manifest | Status |
|------|-------------------|--------|
| `local_fs_mcp` | YES | Active |
| `github_mcp` | YES | Active |
| `sql_query_mcp` | YES | Active |
| `repo_read` | YES | Active |
| `repo_patch_apply` | YES | Active |
| `test_runner` | YES | Active |
| `web_fetch` | YES | Active |
| `cloudflare_worker_deploy` | YES | Active |
| `secrets_store_access` | YES | Active |
| `hub_dispatch` | YES (native) | Active |

**Total implemented: 10 tools, 10 registry manifests — fully aligned.**

## Coverage by Agent

### AEP Agent — 5/14 skills covered (36%)

| Skill | Covered By | Gap |
|-------|-----------|-----|
| `repo_read` | `hub/tools/repo_read.py` | — |
| `repo_search` | — | Needs tool |
| `repo_patch_apply` | `hub/tools/repo_patch_apply.py` | — |
| `test_runner` | `hub/tools/test_runner.py` | — |
| `build_runner` | — | Needs tool |
| `lint_runner` | — | Needs tool |
| `schema_validator` | — | Needs tool |
| `artifact_writer` | — | Needs tool |
| `audit_report_writer` | — | Needs tool |
| `cloudflare_worker_deploy` | `hub/tools/cloudflare_worker_deploy.py` | — |
| `github_pr_create` | `hub/tools/github_mcp.py` (partial) | Subsume into github_mcp |
| `github_pr_review` | — | Needs tool or github_mcp extension |
| `github_commit_push` | `hub/tools/github_mcp.py` (partial) | Subsume into github_mcp |
| `ci_pipeline_trigger` | — | Needs tool |

### CNS Agent — 1/11 skills covered (9%)

| Skill | Covered By | Gap |
|-------|-----------|-----|
| `web_fetch` | `hub/tools/web_fetch.py` | — |
| `document_fetch` | — | Needs tool |
| `document_parse` | — | Needs tool |
| `source_summary` | — | Needs tool |
| `brief_writer` | — | Needs tool |
| `checkpoint_artifact_writer` | — | Needs tool |
| `rss_feed_fetch` | — | Needs tool |
| `web_search_api` | — | Needs tool |
| `news_api_fetch` | — | Needs tool |
| `experience_summary_reader` | — | Needs tool |
| `registry_evidence_reader` | — | Needs tool |

### Responsibility Agents (Architect through Workspace) — 0% coverage

These agents require ~40 additional skills across 8 agent classes.
None are implemented yet. They represent the **Phase 2 skill buildout**.

## Priority Gaps (Highest Impact)

1. **`repo_search`** — AEP needs codebase search (could extend `repo_read`)
2. **`build_runner`** — AEP needs build execution (similar to `test_runner`)
3. **`lint_runner`** — AEP needs linting (similar to `test_runner`)
4. **`document_fetch`** — CNS needs document retrieval (extend `web_fetch`)
5. **`registry_evidence_reader`** — Both CNS and AEP need evidence access (new `GET /audit` endpoint covers this)
6. **`capability_evidence_reader`** — AEP observation (covered by new `GET /audit/drift` endpoint)

## Tool ↔ Manifest Alignment

All 9 Python tools have matching registry manifests. Every manifest's `command` field
resolves to a real module in `hub/tools/`. The `fix_registry_skill_manifest_tools.sql`
migration has been applied to align the DB-backed manifests.

**No orphan manifests. No orphan tools.**
