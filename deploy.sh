#!/bin/bash
# ----------------------------------------------------------------
# PAXIS TUNNEL-NATIVE INFRASTRUCTURE SYNC (CLEAN DEPLOYMENT)
# Status: Proprietary & Confidential (Circuittelligence)
# ----------------------------------------------------------------
# This script assumes the repository is cloned to /root/Circuittelligence-OS
# It uses the existing, verified codebase instead of recreating files from scratch.

set -e

REPO_DIR="/root/Circuittelligence-OS"
HUB_DIR="${REPO_DIR}/hub"
WORKER_DIR="${REPO_DIR}/worker"
SECRETS_FILE="/etc/paxis-hub.env"

# Verify repository exists
if [ ! -d "$REPO_DIR" ]; then
  echo "ERROR: Repository directory $REPO_DIR not found."
  echo "Please clone the repository to $REPO_DIR before running this script."
  exit 1
fi

echo "================================================================"
echo "1. CONFIGURING PHYSICAL HUB SOURCE (Deterministic Kernel + Librarian)"
echo "================================================================"

cd "$HUB_DIR"

# Ensure venv exists and is updated
if [ ! -d "venv" ]; then
  echo "Creating virtual environment..."
  python3 -m venv venv
fi

echo "Installing HUB dependencies..."
./venv/bin/pip install --upgrade pip
./venv/bin/pip install -r requirements.txt

# Ensure registry directory exists for manifests
mkdir -p registry

echo "HUB configured successfully."

echo "================================================================"
echo "2. CONFIGURING PHYSICAL WORKER SOURCE (High-Fidelity TURNSTILE v1)"
echo "================================================================"

cd "$WORKER_DIR"

echo "Ensuring worker dependencies are up to date..."
npm install

# Configure Wrangler for the existing worker
echo "Generating wrangler.toml..."
cat << EOF > wrangler.toml
name = "paxis-epistemic-edge"
main = "src/index.ts"
compatibility_date = "2024-09-23"
compatibility_flags = [ "nodejs_compat" ]

[vars]
# The worker expects the python HUB to be listening locally or via a tunnel.
# In the repository's index.ts, it fetches from http://127.0.0.1:8000/execute
# If using a public tunnel, this would need to be passed as an env var to fetch.
HUB_EXECUTION_URL = "https://hub.urbanbotandbrand.com/execute"

[[durable_objects.bindings]]
name = "POLARIS_STATE"
class_name = "SessionState"

[[migrations]]
tag = "v1"
new_classes = ["SessionState"]
EOF

echo "================================================================"
echo "3. SECRETS CONFIGURATION (Cloudflare & Local Persistence)"
echo "================================================================"

# 1. Check and Provision the OS_API_TOKEN (For frontend -> Worker auth)
TOKEN_EXISTS=$(npx wrangler secret list | grep -w "OS_API_TOKEN" || true)

if [ -z "$TOKEN_EXISTS" ]; then
  echo "OS_API_TOKEN is missing from Cloudflare."
  read -s -p "Please paste the OS_API_TOKEN (Front Door Key) here: " OS_API_TOKEN
  echo ""

  if [ -z "$OS_API_TOKEN" ]; then
    echo "ERROR: OS_API_TOKEN cannot be empty."
    exit 1
  fi

  echo "Injecting OS_API_TOKEN into Cloudflare Worker Secrets..."
  echo "$OS_API_TOKEN" | npx wrangler secret put OS_API_TOKEN
else
  echo "SUCCESS: OS_API_TOKEN is already securely stored in Cloudflare."
fi
echo "Deploying worker via Wrangler..."
# Assuming npm/npx is installed and authenticated
npx wrangler deploy

echo "Worker deployed successfully."

echo "================================================================"
echo "3. CONFIGURING SYSTEMD SERVICE FOR PAXIS HUB"
echo "================================================================"

echo "Creating systemd service file..."
# We use EnvironmentFile here to securely load the secret instead of writing it in plaintext into the .service file
cat << EOF > /etc/systemd/system/paxis-hub.service
[Unit]
Description=PAXIS Execution HUB (FastAPI)
After=network.target cloudflared.service

[Service]
User=root
WorkingDirectory=${HUB_DIR}
EnvironmentFile=${SECRETS_FILE}
ExecStart=${HUB_DIR}/venv/bin/python3 -m uvicorn main:app --host 127.0.0.1 --port 8000
Restart=always

[Install]
WantedBy=multi-user.target
EOF

echo "Reloading systemd and restarting PAXIS HUB..."
systemctl daemon-reload
systemctl enable paxis-hub
systemctl restart paxis-hub

echo "================================================================"
echo "INFRASTRUCTURE SEALED"
echo "Worker Endpoint (Hono/Turnstile): Active on Cloudflare"
echo "HUB Target (FastAPI): Listening on 127.0.0.1:8000 (/execute)"
echo "Logs: journalctl -u paxis-hub.service -f"
echo "================================================================"
