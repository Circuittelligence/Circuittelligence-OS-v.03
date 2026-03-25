import os
import psycopg
import uuid
import requests
import time
from datetime import datetime, timedelta, timezone

SECRETS_API = "https://secrets-agent.gabrielj07-gj.workers.dev"

def get_secret(key_name):
    try:
        response = requests.get(f"{SECRETS_API}/secret/{key_name}", timeout=5)
        response.raise_for_status()
        return response.json().get("value")
    except Exception as e:
        print(f"CRITICAL: Failed to fetch secret {key_name}: {e}")
        return None

DB_URL = get_secret("CIRCUIT_DB_URL")
if not DB_URL:
    print("WARNING: CIRCUIT_DB_URL secret could not be retrieved. Database operations will fail.")

HUB_URL = "http://127.0.0.1:8000"

def get_connection():
    return psycopg.connect(DB_URL)

def run_verification():
    tenant_id = str(uuid.uuid4())
    session_id = str(uuid.uuid4())
    
    print(f"--- 5-TABLE CANONICAL VERIFICATION ---")
    print(f"Tenant ID: {tenant_id}")
    print(f"Session ID: {session_id}")

    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                # Setup required core.tenants for FK
                cur.execute(
                    "INSERT INTO core.tenants (tenant_id, slug, display_name, status, environment) VALUES (%s, %s, %s, 'active', 'test') ON CONFLICT DO NOTHING",
                    (tenant_id, f"test-tenant-{tenant_id[:8]}", "Test Tenant")
                )
                # 1. Insert core.sessions row
                cur.execute(
                    "INSERT INTO core.sessions (session_id, tenant_id, nomen_identity, status) VALUES (%s, %s, 'pipeline', 'active')",
                    (session_id, tenant_id)
                )
                conn.commit()
                print("1. [OK] Inserted core.sessions row.")
    except Exception as e:
        print(f"Failed to insert session: {e}")
        return

    # 2. Issue FORMA intent
    print("2. Issuing FORMA intent...")
    proposal_payload = {
        "version": "kosmos-intent-v1",
        "intent_id": str(uuid.uuid4()),
        "tenant_id": tenant_id,
        "session_id": session_id,
        "agent_id": "verify-script",
        "target_skill": "repo_read",
        "domain": "coding",
        "target_mode": "system",
        "requested_outcome": "Verify Hub is online",
        "execution_payload": {
            "action": "list_dir",
            "repo_path": "."
        },
        "forma_stamp": "AUTHORIZED_EXECUTION",
        "max_timeout_seconds": 60,
        "issued_at": datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z'),
        "expires_at": (datetime.now(timezone.utc) + timedelta(minutes=5)).isoformat().replace('+00:00', 'Z')
    }
    try:
        resp = requests.post(f"{HUB_URL}/forma/issue", json=proposal_payload, timeout=5)
        resp_data = resp.json()
        print(f"   Response: {resp.status_code} - {resp_data}")
        intent_id = resp_data.get("intent_id")
        if not intent_id:
            print("   ERROR: No intent_id returned.")
            return
        print(f"2. [OK] Issued FORMA intent {intent_id}.")
    except Exception as e:
        print(f"   Failed to issue FORMA intent: {e}")
        return

    # 3. Dispatch
    print("3. Dispatching intent...")
    dispatch_payload = {
        "intent": {
            **proposal_payload,
            "intent_id": intent_id
        },
        "capability_request": {
            "requested_capability_class": "test",
            "reasoning_summary": "E2E testing verification."
        }
    }
    try:
        resp = requests.post(f"{HUB_URL}/hub_dispatch", json=dispatch_payload, timeout=5)
        resp_data = resp.json()
        print(f"   Response: {resp.status_code} - {resp_data}")
        lease_id = resp_data.get("lease_id")
        if not lease_id:
            print("   ERROR: No lease_id returned.")
            return
        print(f"3. [OK] Dispatched intent, received lease {lease_id}.")
    except Exception as e:
        print(f"   Failed to dispatch: {e}")
        return

    # 4. Execute
    print("4. Executing lease...")
    exec_payload = {
        "intent": {
            **proposal_payload,
            "intent_id": intent_id,
            "lease_id": lease_id
        }
    }
    try:
        resp = requests.post(f"{HUB_URL}/execute", json=exec_payload, timeout=5)
        resp_data = resp.json()
        print(f"   Response: {resp.status_code} - {resp_data}")
        run_id = resp_data.get("run_id")
        print(f"4. [OK] Executed lease, run_id: {run_id}.")
    except Exception as e:
        print(f"   Failed to execute: {e}")
        return

    # Wait for async processing
    time.sleep(1)

    # 5. Verify Rows
    print("5. Verifying rows in DB...")
    
    tables_to_check = [
        "hub.kosmos_intents",
        "hub.execution_leases",
        "hub.execution_runs",
        "registry.capability_evidence",
        "memory.agent_experience_nodes"
    ]
    
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                for table in tables_to_check:
                    cur.execute(f"SELECT COUNT(*) FROM {table}")
                    count = cur.fetchone()[0]
                    if count > 0:
                        print(f"   [OK] {table} has {count} rows.")
                    else:
                        print(f"   [FAIL] {table} is empty!")
    except Exception as e:
        print(f"   Failed to query tables: {e}")

if __name__ == "__main__":
    run_verification()
