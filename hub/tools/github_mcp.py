import argparse
import json
import os
import subprocess
import urllib.request
from typing import Any, Dict


def _success(result: Dict[str, Any]) -> Dict[str, Any]:
    return {"status": "success", "result": result}


def _failure(message: str, detail: Any = None) -> Dict[str, Any]:
    payload: Dict[str, Any] = {"message": message}
    if detail is not None:
        payload["detail"] = detail
    return {"status": "failure", "result": payload}


def _run_git(args, cwd):
    return subprocess.run(
        ["git", *args],
        cwd=cwd,
        capture_output=True,
        text=True,
        check=False,
    )


def _read_repository(payload: Dict[str, Any]) -> Dict[str, Any]:
    repo_path = payload.get("repo_path") or os.environ.get("CIRCUIT_REPO_ROOT") or os.getcwd()
    status = _run_git(["rev-parse", "--is-inside-work-tree"], repo_path)
    if status.returncode != 0:
        return _failure("Not a git repository", status.stderr.strip())

    branch = _run_git(["rev-parse", "--abbrev-ref", "HEAD"], repo_path)
    log = _run_git(["log", "-1", "--pretty=oneline"], repo_path)
    diff = _run_git(["status", "--porcelain"], repo_path)

    return _success({
        "repo_path": repo_path,
        "branch": branch.stdout.strip(),
        "last_commit": log.stdout.strip(),
        "status_porcelain": diff.stdout.splitlines(),
    })


def _open_issue(payload: Dict[str, Any]) -> Dict[str, Any]:
    token = os.environ.get("GITHUB_TOKEN")
    if not token:
        return _failure("GITHUB_TOKEN is not configured")

    repo = payload.get("repo")
    title = payload.get("title")
    body = payload.get("body") or ""
    if not repo or not title:
        return _failure("Missing repo or title for open_issue")

    url = f"https://api.github.com/repos/{repo}/issues"
    data = json.dumps({"title": title, "body": body}).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "Content-Type": "application/json",
            "User-Agent": "circuittelligence-os",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except Exception as exc:
        return _failure("GitHub API request failed", str(exc))

    return _success({
        "issue_number": payload.get("number"),
        "issue_url": payload.get("html_url"),
        "state": payload.get("state"),
    })


def handle(payload: Dict[str, Any]) -> Dict[str, Any]:
    action = str(payload.get("action") or "").strip()
    if not action:
        return _failure("Missing action")

    if action == "read_repository":
        return _read_repository(payload)

    if action == "open_issue":
        return _open_issue(payload)

    return _failure("Unsupported action", action)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--payload", required=True, help="JSON payload")
    args = parser.parse_args()

    try:
        payload = json.loads(args.payload)
    except json.JSONDecodeError as exc:
        print(json.dumps(_failure("Invalid JSON payload", str(exc))))
        return

    result = handle(payload)
    print(json.dumps(result))


if __name__ == "__main__":
    main()
