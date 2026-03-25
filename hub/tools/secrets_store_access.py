import argparse
import json
import os
import uuid
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List


def _authorized(payload: Dict[str, Any]) -> Dict[str, Any]:
    result = {"status": "authorized"}
    result.update(payload)
    return result


def _denied(message: str) -> Dict[str, Any]:
    return {"status": "denied", "error": message}


def _fetch_secrets(scope: str, required_keys: List[str]) -> Dict[str, Any] | None:
    api_base = os.environ.get("SECRETS_API")
    bearer = os.environ.get("SECRETS_BEARER")
    if not api_base or not bearer:
        return None

    url = api_base.rstrip("/")
    body = json.dumps({"scope": scope, "keys": required_keys}).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={
            "Authorization": f"Bearer {bearer}",
            "Content-Type": "application/json",
            "User-Agent": "circuittelligence-os/1.0",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            payload = json.loads(raw)
    except Exception:
        return None

    if isinstance(payload, dict):
        for key in ("secrets", "data", "result", "payload"):
            if isinstance(payload.get(key), dict):
                return payload[key]
        return payload
    return None


def handle(payload: Dict[str, Any]) -> Dict[str, Any]:
    scope = payload.get("secret_scope_name")
    if not scope:
        return _denied("secret_scope_name is required")

    # Enforce that the requesting agent is authorized for this scope.
    # The HUB sets authorized_secret_scopes from the execution lease.
    authorized_scopes = payload.get("authorized_secret_scopes")
    if authorized_scopes is not None:
        if not isinstance(authorized_scopes, list):
            authorized_scopes = [authorized_scopes]
        if str(scope) not in [str(s) for s in authorized_scopes]:
            return _denied(f"Secret scope '{scope}' is not authorized for this agent")

    required_keys = payload.get("required_keys") or []
    if required_keys and not isinstance(required_keys, list):
        return _denied("required_keys must be an array")

    secrets = _fetch_secrets(str(scope), [str(k) for k in required_keys])
    if secrets is None:
        return _denied("Secrets store unavailable (SECRETS_API/SECRETS_BEARER not set)")

    if required_keys:
        missing = [k for k in required_keys if k not in secrets]
        if missing:
            return _denied(f"Missing required keys: {', '.join(missing)}")

    expiry = datetime.now(timezone.utc) + timedelta(minutes=10)
    return _authorized(
        {
            "secret_scope_id": str(uuid.uuid4()),
            "expiry_at": expiry.isoformat(),
            "injected_secrets": secrets,
        }
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--payload", required=True, help="JSON payload")
    args = parser.parse_args()
    try:
        payload = json.loads(args.payload)
    except json.JSONDecodeError as exc:
        print(json.dumps(_denied(f"Invalid JSON payload: {exc}")))
        return
    print(json.dumps(handle(payload)))


if __name__ == "__main__":
    main()
