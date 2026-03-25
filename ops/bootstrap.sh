#!/bin/bash
# ----------------------------------------------------------------
# Circuittelligence OS — One-Command Bootstrap
# Usage:  CIRCUIT_DB_URL="postgres://user:pass@host/db" bash ops/bootstrap.sh
# ----------------------------------------------------------------
# This is the "I don't want to engineer, I want to use the OS" script.
# It creates the database, seeds tenant #1, seeds the registry,
# applies RLS, and prints a confirmation. Run once, done forever.
# ----------------------------------------------------------------
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"

# ── Resolve database URL ──────────────────────────────────────────
DB_URL="${CIRCUIT_DB_URL:-${DATABASE_URL:-}}"
if [ -z "$DB_URL" ]; then
  echo "ERROR: Set CIRCUIT_DB_URL or DATABASE_URL before running."
  echo "  Example: CIRCUIT_DB_URL='postgres://user:pass@localhost/circuittelligence' bash ops/bootstrap.sh"
  exit 1
fi
export CIRCUIT_DB_URL="$DB_URL"

echo ""
echo "═══════════════════════════════════════════════════════"
echo "  Circuittelligence OS  —  Bootstrap"
echo "═══════════════════════════════════════════════════════"
echo ""

# ── Step 1: Run migration pack (creates all schemas + tables) ─────
echo "[1/4] Creating schemas and tables …"
psql "$DB_URL" -f "$REPO_DIR/app/required-work/POSTGRES_MIGRATION_PACK.sql" 2>&1 | tail -1
echo "      Done."

# ── Step 2: Seed tenant #1, user #1, session #1 ──────────────────
echo "[2/4] Seeding your tenant, user, and first session …"

TENANT_ID="6f2f4c0e-6f9d-4b8d-9d7e-2a8d3f6c1b71"  # matches wrangler.toml OS_TENANT_ID
OWNER_EMAIL="${OWNER_EMAIL:-owner@urbanbotandbrand.com}"
OWNER_NAME="${OWNER_NAME:-Gabriel}"

psql "$DB_URL" -v ON_ERROR_STOP=1 <<SQL
-- Tenant
INSERT INTO core.tenants (tenant_id, slug, display_name, status, environment)
VALUES ('${TENANT_ID}', 'urbanbotandbrand', 'Urban Bot & Brand', 'active', 'prod')
ON CONFLICT (tenant_id) DO NOTHING;

-- Owner user
INSERT INTO core.users (user_id, tenant_id, email, display_name, role)
VALUES (gen_random_uuid(), '${TENANT_ID}', '${OWNER_EMAIL}', '${OWNER_NAME}', 'owner')
ON CONFLICT (tenant_id, email) DO NOTHING;

-- First active session
INSERT INTO core.sessions (session_id, tenant_id, nomen_identity, status)
SELECT gen_random_uuid(), '${TENANT_ID}', '${OWNER_NAME}-primary', 'active'
WHERE NOT EXISTS (
  SELECT 1 FROM core.sessions
  WHERE tenant_id = '${TENANT_ID}' AND nomen_identity = '${OWNER_NAME}-primary'
);
SQL
echo "      Done — tenant ${TENANT_ID}"

# ── Step 3: Apply RLS policies ────────────────────────────────────
echo "[3/4] Applying row-level security policies …"
psql "$DB_URL" -f "$REPO_DIR/ops/rls_policies.sql" 2>&1 | tail -1
echo "      Done."

# ── Step 4: Seed skill registry ───────────────────────────────────
echo "[4/4] Seeding skill registry from hub/registry manifests …"

# Ensure python deps are available
if [ -d "$REPO_DIR/hub/venv" ]; then
  PYTHON="$REPO_DIR/hub/venv/bin/python3"
else
  PYTHON="python3"
fi

$PYTHON "$REPO_DIR/ops/seed_registry.py"

echo ""
echo "═══════════════════════════════════════════════════════"
echo "  Bootstrap complete."
echo ""
echo "  Tenant:  Urban Bot & Brand"
echo "  ID:      ${TENANT_ID}"
echo "  Owner:   ${OWNER_NAME} <${OWNER_EMAIL}>"
echo ""
echo "  Next steps:"
echo "    • VPS:   bash deploy.sh          (starts HUB + Worker)"
echo "    • Local: npx wrangler deploy     (deploys edge Worker)"
echo "    • Test:  curl https://hub.urbanbotandbrand.com/health"
echo "═══════════════════════════════════════════════════════"
echo ""
