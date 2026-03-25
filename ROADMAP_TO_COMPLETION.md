# CIRCUITTELLIGENCE OS — ROADMAP TO COMPLETION

**Generated**: 2026-03-22
**Branch**: `claude/review-codebase-spec-QieMT`
**Overall completion**: ~75% (revised upward — worker runtimes are real logic, not stubs)

---

## CURRENT STATE (What's Done)

| Layer | Component | Status | Notes |
|-------|-----------|--------|-------|
| **Governance** | TURNSTILE classifier | DONE + TESTED | 338 LOC, 12 tests, spec-complete |
| **Governance** | FORMA kernel | DONE | 512 LOC, Bayesian scoring, policy engine |
| **Governance** | FORMA execution routing | DONE | 79 LOC, TURNSTILE→FORMA bridge |
| **Governance** | KOSMOS intent schema | DONE | JSON Schema validated by HUB |
| **Execution** | HUB FastAPI backend | DONE | 1051 LOC, 5 routes, real Postgres |
| **Execution** | FunctionGemma Python router | DONE | 302 LOC, LoRA + evidence fallback |
| **Execution** | 9 HUB tools | DONE | fs, git, sql, secrets, deploy, web, test, patch |
| **Worker** | Hono entry + routes | DONE | 395 LOC, TURNSTILE→FORMA→dispatch pipeline |
| **Worker** | AEP runtime (9 phases) | DONE | 441 LOC, full phase machine |
| **Worker** | CNS runtime (8 phases) | DONE | 329 LOC, research→taste gate→finalize |
| **Worker** | Responsibility runtime | DONE | 218 LOC, 10 role profiles |
| **Worker** | Base AgentRuntime DO | DONE | 164 LOC, dispatch→execute cycle |
| **Worker** | POLARIS session state | DONE | 47 LOC, state machine |
| **Worker** | Runtime utilities | DONE | 61 LOC, fetchJson/cloneIntent/etc |
| **Types** | All `types.ts` files | DONE | Complete contracts for all domains |
| **Services** | PgRegistryService | DONE | 211 LOC, HUB proxy (just created) |
| **Services** | PgExperienceMemoryService | DONE | 151 LOC, Bayesian decay (just created) |
| **Services** | PgCapabilityAssembler | DONE | 180 LOC, FunctionGemma wrapper (just created) |
| **Services** | DurableObjectAgentRuntime | DONE | 209 LOC, DO storage (just created) |
| **Infra** | Postgres schema | DONE | Migrations applied on VPS |
| **Infra** | wrangler.toml | DONE | 5 DOs declared, routes configured |
| **Infra** | Package + tsconfig | DONE | Vitest, Wrangler, Hono, TypeScript 5.9 |

---

## WHAT REMAINS (Ordered by Priority)

### PHASE 1 — WIRING (Unblock the Pipeline)

These are the items that connect existing working parts to each other.
Estimated scope: ~50 lines of changes across 4 existing files.

| # | Task | File | What | Why |
|---|------|------|------|-----|
| 1.1 | Export implementations from index files | `registry/index.ts` | Add `export { PgRegistryService } from './PgRegistryService'` | Workers can't import the implementations |
| 1.2 | Export implementations from index files | `memory/index.ts` | Add `export { PgExperienceMemoryService } from './PgExperienceMemoryService'` | Same |
| 1.3 | Export implementations from index files | `functiongemma/index.ts` | Add `export { PgCapabilityAssembler } from './PgCapabilityAssembler'` | Same |
| 1.4 | Export implementations from index files | `agents/index.ts` | Add `export { DurableObjectAgentRuntime } from './DurableObjectAgentRuntime'` | Same |
| 1.5 | Wire services into Worker routes | `worker/src/index.ts` | Instantiate PgRegistryService, PgCapabilityAssembler, PgExperienceMemoryService using `env.HUB_EXECUTION_URL` and pass to runtimes where needed | Currently runtimes call HUB directly; service layer gives them typed access to registry + memory |

**Phase 1 unblocks**: The full typed pipeline from Worker → Services → HUB.

---

### PHASE 2 — TESTING (Prove It Works)

Only TURNSTILE has tests. The governance layer and service layer need coverage.

| # | Task | File | What |
|---|------|------|------|
| 2.1 | FORMA kernel tests | `lib/forma-kernel.test.ts` (new) | Test ADMIT/DEFER/REJECT decisions, Bayesian authority calculation, evidence recording, rapid demotion |
| 2.2 | FORMA execution tests | `lib/forma-execution.test.ts` (new) | Test evaluateKnowledgeForma and evaluateExecutionForma routing |
| 2.3 | Service unit tests (mocked HUB) | `registry/PgRegistryService.test.ts` (new) | Mock fetch, verify correct HUB URLs called, verify type mapping |
| 2.4 | Service unit tests (mocked HUB) | `memory/PgExperienceMemoryService.test.ts` (new) | Mock fetch, verify Bayesian decay calculation |
| 2.5 | Service unit tests (mocked HUB) | `functiongemma/PgCapabilityAssembler.test.ts` (new) | Mock fetch, verify lease assembly |
| 2.6 | Integration smoke test | `tests/pipeline.test.ts` (new) | Full 14-step pipeline with mocked HUB: insert session → TURNSTILE → FORMA → dispatch → execute → evidence |

**Phase 2 delivers**: Confidence that the pipeline logic is correct before deployment.

---

### PHASE 3 — SECURITY HARDENING

| # | Task | File | What |
|---|------|------|------|
| 3.1 | Postgres RLS policies | `ops/rls_policies.sql` (new) | Row-level security on all `core.*` and `registry.*` tables keyed by `tenant_id` |
| 3.2 | Lease expiry enforcement | `hub/main.py` | The `/execute` endpoint should reject expired leases (currently it trusts `expires_at` but doesn't enforce) |
| 3.3 | Secret scope enforcement | `hub/tools/secrets_store_access.py` | Verify that the scope check matches the agent's `native_secret_scopes` from the agent definition |

**Phase 3 delivers**: Multi-tenant isolation and bounded execution trust.

---

### PHASE 4 — OBSERVABILITY (Librarian)

| # | Task | Where | What |
|---|------|-------|------|
| 4.1 | Capability annotation writes | `functiongemma/PgCapabilityAssembler.ts` | After `annotateExecution()` succeeds, also write a `CapabilityAnnotation` record (the type already exists in `registry/types.ts`) |
| 4.2 | Drift detection | `hub/main.py` or new `hub/librarian.py` | Compare evidence patterns across runs: flag when success_rate drops below threshold or schema_match degrades |
| 4.3 | Audit log queryability | `hub/main.py` | Add a `GET /audit` endpoint that reads from the `audit/` JSONL files or Postgres `execution_evidence` table |

**Phase 4 delivers**: The Librarian substrate — drift detection, annotation writing, audit visibility.

---

### PHASE 5 — REMAINING SKILL MANIFESTS

The `AGENT_TO_SKILL_MATRIX_V1.md` specifies which agent classes can use which skills.
Currently 10 skills are seeded. The full matrix requires verifying coverage.

| # | Task | What |
|---|------|------|
| 5.1 | Audit skill coverage | Compare the 10 seeded skills against the agent-to-skill matrix. Identify gaps. |
| 5.2 | Seed missing manifests | Insert any missing `skill_manifests` rows via the HUB registry_db or migration SQL |
| 5.3 | Verify tool↔manifest alignment | Each `skill_manifest.command` should resolve to a real tool in `hub/tools/` |

---

### PHASE 6 — DIRECTUS ADMIN UI

| # | Task | What |
|---|------|------|
| 6.1 | Configure Directus collections | Map Postgres tables → Directus collections for admin visibility |
| 6.2 | Set up role permissions | Admin can view all; tenant users see only their rows |
| 6.3 | Connect Directus to VPS Postgres | Point Directus at the same database the HUB uses |

**Phase 6 delivers**: Admin UI for inspecting registry, evidence, agent state, and leases without SQL.

---

### PHASE 7 — DEPLOY & E2E VALIDATION

| # | Task | What |
|---|------|------|
| 7.1 | Deploy Worker | `npx wrangler deploy --config worker/wrangler.toml` |
| 7.2 | Canonical E2E test | The 5-table verification from SESSION_LEARNINGS #9: |
|     |                    | 1. Insert `core.sessions` row |
|     |                    | 2. POST `/forma/issue` → verify `kosmos_intents` + `execution_leases` rows |
|     |                    | 3. POST `/hub_dispatch` → verify `dispatch_requests` row |
|     |                    | 4. POST `/execute` → verify `execution_runs` row |
|     |                    | 5. Check `execution_evidence` + `experience_nodes` updated |
| 7.3 | Production smoke | Hit `os.urbanbotandbrand.com/api/v1/propose` with a real proposal and trace the full 14-step flow |

---

## DEPENDENCY GRAPH

```
Phase 1 (Wiring)
    │
    ├──► Phase 2 (Testing) ──► Phase 7 (Deploy & E2E)
    │
    ├──► Phase 3 (Security)
    │
    └──► Phase 4 (Librarian)

Phase 5 (Skill Manifests) ── independent, can run in parallel
Phase 6 (Directus)        ── independent, can run in parallel
```

**Critical path**: Phase 1 → Phase 2 → Phase 7

Phases 3, 4, 5, 6 can proceed in parallel once Phase 1 is complete.

---

## WHAT NOT TO TOUCH

These are done and working. Do not rewrite, refactor, or "improve" them:

- `lib/turnstile.ts` + `lib/turnstile.test.ts`
- `lib/forma-kernel.ts` + `lib/forma-execution.ts`
- `hub/main.py` + `hub/registry_db.py` + `hub/functiongemma_router.py`
- `hub/tools/*` (all 9 tools)
- `worker/src/index.ts` (route structure)
- `worker/src/aep-runtime.ts`, `cns-runtime.ts`, `responsibility-runtime.ts`
- `worker/src/polaris.ts`, `runtime-utils.ts`
- All `types.ts` files
- `worker/wrangler.toml`
- `ops/fix_registry_skill_manifest_tools.sql`

---

## FASTEST PATH TO "IT WORKS END-TO-END"

1. **Phase 1** (30 min) — 4 index.ts exports + service wiring in worker
2. **Phase 2.6** (1 hour) — Integration smoke test proving the pipeline
3. **Phase 7.1** (5 min) — Deploy
4. **Phase 7.2** (30 min) — E2E 5-table verification

Everything else is hardening, coverage, and polish. The pipeline can demonstrably work after just Phase 1 + a deploy.
