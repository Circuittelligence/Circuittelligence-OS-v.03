# Circuittelligence OS ? Session Learnings (2026-03-21)

This document hardcodes the operational learnings from this session so the same failures do not repeat.

## 1) Authoritative VPS target
- **Use only:** `root@66.94.114.1`
- `66.94.144.1` timed out on port 22.
- Repo path on VPS: `/root/Circuittelligence-OS`

## 2) HUB service wiring (systemd)
- Service: `paxis-hub.service`
- Unit file: `/etc/systemd/system/paxis-hub.service`
- Env file: `/etc/paxis-hub.env`
- Hub listens locally: `http://127.0.0.1:8000`

Useful checks:
```bash
systemctl status paxis-hub.service
systemctl cat paxis-hub.service
sed -n '1,200p' /etc/paxis-hub.env
```

## 3) Database is live and required for the full 14-step runtime
- DB is reachable on the VPS at `127.0.0.1:5432`.
- `CIRCUIT_DB_URL` must be set in `/etc/paxis-hub.env` (do **not** hardcode secrets in repo).

Quick health check:
```bash
pg_isready -h 127.0.0.1 -p 5432
```

## 4) Critical FK constraint: session must exist
When issuing a FORMA intent, `hub.kosmos_intents.session_id` **must reference** an existing `core.sessions.session_id`.

If you skip the session insert, the HUB returns **500**:
```
psycopg.errors.ForeignKeyViolation: insert or update on table "kosmos_intents"
violates foreign key constraint "kosmos_intents_session_id_fkey"
```

**Required step before FORMA issue:**
```sql
insert into core.sessions (session_id, tenant_id, nomen_identity, status)
values (<SESSION_ID>, <TENANT_ID>, 'pipeline', 'active');
```

## 5) Skill manifests were still pointing to removed mocks
The registry DB still had skill manifests pointing to `mock_servers.*`.
This caused **empty execution output** and failed runs.

**Required fix:** point all MCP skill manifests at `tools.*` modules.
A patch is included at:
- `D:\Circuittelligence-Core\Circuittellignece-OS\Circuittelligence-OS\ops\fix_registry_skill_manifest_tools.sql`

Apply it on the VPS DB.

## 6) End-to-end pipeline proof (post-fix)
After updating the manifest commands, the full pipeline **succeeds**:
- FORMA issues intent
- FunctionGemma selects `local_fs_mcp`
- Lease is created
- HUB executes the tool
- Execution run is recorded
- Evidence is written

## 7) Tests that are real (and only these)
The repo currently runs **only** TURNSTILE tests:
```bash
npx vitest run
```
This validates TURNSTILE only. It does **not** prove the 14-step runtime.

## 8) Workforce plane remains limited by registry seeds
Only three skills are currently in the registry:
- `local_fs_mcp`
- `github_mcp`
- `sql_query_mcp`

For the workforce plane to be "running", the full matrix in:
- `D:\Circuittelligence-Core\Circuittellignece-OS\Circuittelligence-OS\app\required-work\AGENT_TO_SKILL_MATRIX_V1.md`

must be seeded into `registry.skill_definitions` + `registry.skill_manifests`.

## 9) Canonical end-to-end steps (non-negotiable)
1. Insert `core.sessions` row
2. Issue FORMA intent to `/forma/issue`
3. Dispatch to `/hub_dispatch`
4. Execute via `/execute`
5. Verify rows exist in:
   - `hub.kosmos_intents`
   - `hub.execution_leases`
   - `hub.execution_runs`
   - `registry.capability_evidence`
   - `memory.agent_experience_nodes`

## 10) No mock or stub execution allowed
- `mock_servers.*` is invalid.
- All manifests must execute `tools.*` modules.
- Any test or runtime path that uses stubs is not acceptable.

## 11) Evidence must link to execution runs
`registry.capability_evidence` was being written without `run_id`, which made run-scoped checks return 0.

**Fix:** pass `run_id` into the Librarian evidence writer.
- File: `D:\Circuittelligence-Core\Circuittellignece-OS\Circuittelligence-OS\hub\main.py`
- Updated `librarian_update_manifest(..., run_id=...)` and `record_skill_evidence(..., run_id=...)`.

## 12) FORMA mismatch: normalize UUIDs
Dispatch started failing with **“FORMA tenant mismatch”** because DB UUIDs were compared to strings.

**Fix:** normalize IDs to strings during comparison.
- File: `D:\Circuittelligence-Core\Circuittellignece-OS\Circuittelligence-OS\hub\main.py`

## 13) Registry expanded beyond 3 skills
Seeded new manifests from `SKILLSfiles.zip` and re-seeded the DB.
Current registry entries (10 total):
- `cloudflare_worker_deploy`
- `github_mcp`
- `hub_dispatch`
- `local_fs_mcp`
- `repo_patch_apply`
- `repo_read`
- `secrets_store_access`
- `sql_query_mcp`
- `test_runner`
- `web_fetch`

## 14) New real tool executors added
Implemented real `tools.*` modules and wired manifests to `python3 -m tools.<skill>`:
- `hub/tools/repo_read.py`
- `hub/tools/repo_patch_apply.py`
- `hub/tools/test_runner.py`
- `hub/tools/web_fetch.py`
- `hub/tools/secrets_store_access.py`
- `hub/tools/cloudflare_worker_deploy.py`

Corresponding manifests updated to `skill_version: 1.0.1` with new command templates.

## 15) Domain must match manifest domain
Execution enforces domain match. If intent domain ≠ manifest domain, HUB returns **403 domain_mismatch**.
Use correct domains per skill (e.g. `system`, `coding`, `data`, `testing`, `research`).

## 16) GitHub Actions deploy path added
Worker deployment should be driven by GitHub Actions (not VPS/HUB direct Cloudflare API).
- Workflow: `.github/workflows/deploy-worker.yml`
- Trigger: push to `main` affecting `worker/**`, `lib/**`, or core config files.
- Deploy command: `npx wrangler deploy --config worker/wrangler.toml`

## 17) cloudflare_worker_deploy now dispatches GitHub Actions
The HUB deploy skill was re-wired to dispatch a GitHub Actions workflow:
- Input requires `repo` (+ optional `workflow`, `ref`, `inputs`)
- Uses `GITHUB_TOKEN` if set; otherwise the skill fails cleanly.

## 18) Usability tests proved new tools execute
On VPS: `/root/run_usability_tests.sh`
- `repo_read` → success + evidence
- `repo_patch_apply` (validate) → success + evidence
- `test_runner` (vitest) → success + evidence
- `web_fetch` → success + evidence

---

This file is the permanent record of the session learnings. If any of these are violated, the runtime will regress.
