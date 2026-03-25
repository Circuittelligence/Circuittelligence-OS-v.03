# CIRCUITTELLIGENCE OS: ENGINEERING & CAPABILITY MANUAL

## 1. Architectural Topology

The OS operates on a split-plane architecture, bridging serverless edge orchestration with a physical execution layer.

- **The Edge Router** (Cloudflare Worker - `worker/src/index.ts`): A Hono-based API that serves as the entry point (`/api/v1/propose`). It holds zero operational state and performs no physical mutations. Its sole job is to run boundary defense (Turnstile), calculate authorization math (Forma), and dispatch to Durable Objects.

- **The Cognitive Substrate** (Durable Objects): Stateful, long-running agent profiles (`polaris.ts`, `aep-runtime.ts`, `cns-runtime.ts`, etc.) that orchestrate multi-phase loops (hydrate, plan, implement, review).

- **The Execution Kernel** (Python FastAPI - `hub/main.py`): A protected, localhost-bound server (`127.0.0.1:8000`) that proxies via Cloudflare Tunnel. It is the only component that can spawn physical subprocesses, mutate files, or write to the PostgreSQL ledger.

- **The Operator Terminal** (Canvas): The React frontend serving as the human-in-the-loop interface to authenticate (`OS_API_TOKEN`) and monitor the execution pipeline.

## 2. Core Governance Capabilities

Before any intent can execute, the OS subjects it to two rigid mathematical filters.

### TURNSTILE (Perimeter Defense)

- **Location:** `lib/turnstile.ts`
- **Mechanism:** A deterministic classifier that evaluates the `proposal_text` against 26 hardcoded risk signatures (e.g., `DESTRUCTIVE_MUTATION`, `CREDENTIAL_ACCESS`, `SYSTEM_OVERRIDE`).
- **Output:** Returns `BLOCK`, `REVIEW`, or `KERNEL_REQUIRED`.

### FORMA KERNEL (Epistemic Authorization)

- **Location:** `lib/forma-kernel.ts`
- **Mechanism:** If Turnstile requires Kernel analysis, Forma calculates a Bayesian confidence score based on the Agent's past success.
- **Math:** `(alpha + 1) / (alpha + beta + 2)`. It applies an exponential time decay (`exp(-lambda * age)`) to degrade the value of old knowledge.
- **Output:** If confidence clears the threshold (e.g., >0.85), Forma stamps the payload as `AUTHORIZED_EXECUTION` and wraps it in a KOSMOS Intent v1 JSON envelope.

## 3. Cognitive Runtimes (The Agents)

Intents are routed to specific Durable Objects based on the `agent_type` or `target_mode`.

### AEP (Autonomous Execution Profile)

- **File:** `worker/src/aep-runtime.ts`
- **Purpose:** Code generation, infrastructure deployment, and systemic mutation.
- **Loop:** Executes a 9-phase pipeline: `hydrate -> plan -> capability -> implement -> review -> audit -> polish -> deploy -> record_evidence`.

### CNS (Cognitive Navigation System)

- **File:** `worker/src/cns-runtime.ts`
- **Purpose:** Read-only research and epistemic synthesis.
- **Loop:** Features a physical `taste_gate` that pauses execution (HTTP 202) to require human approval before committing knowledge to memory.

### Responsibility Agent

- **File:** `worker/src/responsibility-runtime.ts`
- **Purpose:** Evaluates requested actions against the agent's specific role restrictions before permitting database writes.

## 4. Execution Capabilities (The Hub)

When an agent dispatches an intent to the Hub, the Python kernel takes over.

### FunctionGemma Assembly

- **Mechanism:** The hub does not blindly trust the requested tool. It uses FunctionGemma (running via local LoRA adapter or Ollama) to semantically select the best tool from the Registry based on the intent string.
- **Fallback:** If LLM confidence drops below 0.85, the Hub falls back to an evidence-based selector (`preselect_by_evidence`), ranking tools purely by historical success rates.

### The 9 Physical Tools (`hub/tools/`)

The OS currently ships with 9 native capabilities, executed as isolated subprocesses:

| # | Tool | Purpose |
|---|------|---------|
| 1 | `github_mcp` | Git operations (clone, commit, push, PR creation) |
| 2 | `local_fs_mcp` | File system read/write/delete capabilities |
| 3 | `repo_patch_apply` | AST / diff application for code mutation |
| 4 | `sql_query_mcp` | Direct Postgres mutation and retrieval |
| 5 | `web_fetch` | HTTP scraping and data extraction |
| 6 | `cloudflare_worker_deploy` | Triggers Wrangler to push code to the edge |
| 7 | `secrets_store_access` | Retrieves necessary credentials |
| 8 | `repo_read` | Reads repository directory trees |
| 9 | `test_runner` | Executes Vitest/Pytest suites to verify code mutations |

### The Librarian & Memory

- **Telemetry** (`librarian.py`): After a tool executes, the Librarian captures peak memory, CPU time, and exit codes. It checks the JSON output against the skill's JSON Schema to flag `output_schema_drift`.
- **Memory Update:** The Hub fires a request back to the `PgExperienceMemoryService` to update the Agent's `alpha` (success) or `beta` (failure) ledger, allowing the OS to "learn" from broken code.

## 5. OPERATOR INSTRUCTION MANUAL

### Phase 1: Cold Booting the OS

1. **Provision the Database:**
   - Connect to a PostgreSQL instance.
   - Execute `ops/POSTGRES_MIGRATION_PACK.sql` to generate the `core`, `hub`, `registry`, and `memory` schemas.
   - Execute `ops/bootstrap.sh` to inject the tool definitions.

2. **Deploy the Edge:**
   - Generate a secure random string for your `OS_API_TOKEN`.
   - Run `npx wrangler secret put OS_API_TOKEN` and paste the string.
   - Run `npx wrangler deploy` in the `/worker` directory.

3. **Start the Execution Hub:**
   - On your secure host machine, run `deploy.sh`. This will configure the Python virtual environment and start the Hub as a systemd service (`paxis-hub.service`) listening on port 8000.

### Phase 2: Operating the Terminal (UI)

1. Open the Next.js application (`npx next dev` or deploy).
2. **Authentication:** Enter your `OS_API_TOKEN` into the Master Token input. This locks your session to the Edge Worker.
3. **Dispatching:** Type an intent (e.g., "Read the Next.js config and update the target domains").
4. **Monitoring:** The UI Ledger will step through the physical lifecycle:
   - Turnstile Cleared -> Forma Stamped -> AEP Loop Started -> Subprocess Executed -> Memory Updated.

### Phase 3: Adding a New Skill to the OS

To expand the OS's capabilities, you must satisfy the strict Capability Registry Spec:

1. **Write the Tool:** Create a Python script in `hub/tools/my_new_tool.py` that outputs strictly validated JSON matching an exact schema.

2. **Write the Manifest:** Create a Markdown file in `hub/registry/my_new_tool.md`.
   - It must contain YAML frontmatter with `name`, `domain`, `execution_policy.forbidden_flags`, and `contracts.output_schema`.

3. **Sync:** Once the Markdown file is present and the Hub restarts, the `load_registry()` function will automatically parse it, and FunctionGemma will immediately begin considering it for incoming intents.

### Phase 4: Auditing & Debugging

- **Drift Analysis:** Hit `http://127.0.0.1:8000/audit/drift` to get a JSON report of which tools are failing schema validations or timing out.
- **Postgres Ledger:** Check the `memory.agent_experience_nodes` table to manually inspect the `alpha` and `beta` values of your agents to see their real-time confidence scores.
