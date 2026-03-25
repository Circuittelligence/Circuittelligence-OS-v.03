# Circuittelligence OS — Claude Code Rules

## Rule 1: Do exactly what is asked. Nothing more.

When given a fix, implement that fix. Do not:
- Add middleware to other files
- Wire variables into files that weren't mentioned
- Launch audit agents nobody requested
- "Improve" adjacent code
- Refactor anything not explicitly requested

A scoped fix means: read the target file, make the change described, test it, commit, push. Four steps.

## Rule 2: If the user gives you the exact code, use it.

Do not reinterpret, extend, or "complete" a fix the user wrote. Apply it as given.

## Rule 3: Test before pushing.

Replicate the function logic and run it locally. Prove the change works before committing.

## Rule 4: One file means one file.

If the fix targets deploy.sh, only deploy.sh changes. Do not touch hub/main.py, index.ts, agent-runtime.ts, or any other file unless explicitly told to.

## Rule 5: When told to stop, stop.

Do not finish the current thought. Do not explain. Stop.

## Architecture — Do Not Confuse These

- **OS_API_TOKEN**: The front door key. Checked by `worker/src/index.ts` line 172 via `c.env.OS_API_TOKEN`. Injected into Cloudflare via `npx wrangler secret put OS_API_TOKEN`. Never hardcoded in the repo.

## Deployment

- `deploy.sh` provisions OS_API_TOKEN into Cloudflare's secret store
- `ops/bootstrap.sh` seeds the database (schemas, tenant #1, user #1, session #1, registry, RLS)
- `wrangler.toml` in the repo is the source of truth — deploy.sh must not overwrite it

## Cost Awareness

Every unnecessary tool call, audit agent, and file edit costs tokens the user pays for. A 4-step fix should take 4 steps, not 19. Measure twice, cut once — then stop cutting.
