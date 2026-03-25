import argparse
import json
import os
import urllib.error
import urllib.request
from typing import Any, Dict


def _success(payload: Dict[str, Any]) -> Dict[str, Any]:
    result = {"status": "success"}
    result.update(payload)
    return result


def _failure(message: str, status: str = "failure") -> Dict[str, Any]:
    return {"status": status, "error": message}


def _resolve_github_token(payload: Dict[str, Any]) -> str | None:
    token = payload.get("github_token") or os.environ.get("GITHUB_TOKEN")
    if token:
        return str(token)
    return None


def _dispatch_workflow(repo: str, workflow: str, ref: str, inputs: Dict[str, Any], token: str) -> Dict[str, Any]:
    url = f"https://api.github.com/repos/{repo}/actions/workflows/{workflow}/dispatches"
    body = json.dumps({"ref": ref, "inputs": inputs or {}}).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "Content-Type": "application/json",
            "User-Agent": "circuittelligence-os",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        return {"status_code": resp.status}


def handle(payload: Dict[str, Any]) -> Dict[str, Any]:
    try:
        repo = payload.get("repo") or os.environ.get("GITHUB_REPO")
        workflow = payload.get("workflow") or os.environ.get("GITHUB_WORKFLOW", "deploy-worker.yml")
        ref = payload.get("ref") or os.environ.get("GITHUB_REF", "main")
        if not repo:
            return _failure("repo is required (e.g. owner/name)")

        token = _resolve_github_token(payload)
        if not token:
            return _failure("GITHUB_TOKEN is not configured")

        inputs = payload.get("inputs") if isinstance(payload.get("inputs"), dict) else {}
        dispatch = _dispatch_workflow(str(repo), str(workflow), str(ref), inputs, token)
        return _success({"deployment_id": None, "workflow": workflow, "ref": ref, "dispatch": dispatch})
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="replace")
        return _failure(f"GitHub API error {exc.code}: {raw}")
    except Exception as exc:
        return _failure(f"Workflow dispatch failed: {exc}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--payload", required=True, help="JSON payload")
    args = parser.parse_args()
    try:
        payload = json.loads(args.payload)
    except json.JSONDecodeError as exc:
        print(json.dumps(_failure(f"Invalid JSON payload: {exc}")))
        return
    print(json.dumps(handle(payload)))


if __name__ == "__main__":
    main()
