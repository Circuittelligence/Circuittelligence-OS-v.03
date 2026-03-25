import argparse
import json
import os
import subprocess
from pathlib import Path
from typing import Any, Dict, List


def _success(payload: Dict[str, Any]) -> Dict[str, Any]:
    result = {"status": "success"}
    result.update(payload)
    return result


def _conflict(message: str) -> Dict[str, Any]:
    return {"status": "conflict", "conflict_details": [message]}


def _failure(message: str) -> Dict[str, Any]:
    return {"status": "failure", "error": message}


def _run_git(args: List[str], cwd: Path, input_text: str | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["git", *args],
        cwd=str(cwd),
        input=input_text,
        capture_output=True,
        text=True,
        check=False,
    )


def _resolve_repo_path(payload: Dict[str, Any]) -> Path:
    repo_path = payload.get("repo_path") or os.environ.get("CIRCUIT_REPO_ROOT") or os.getcwd()
    return Path(repo_path).resolve()


def _ensure_git_repo(repo_path: Path) -> None:
    status = _run_git(["rev-parse", "--is-inside-work-tree"], repo_path)
    if status.returncode != 0 or status.stdout.strip().lower() != "true":
        raise ValueError(f"Not a git repository: {repo_path}")


def _validate_patch(repo_path: Path, patch_content: str) -> Dict[str, Any]:
    result = _run_git(["apply", "--check", "--whitespace=nowarn", "-"], repo_path, patch_content)
    if result.returncode != 0:
        return {"validation_result": {"ok": False, "stderr": result.stderr.strip()}}
    return {"validation_result": {"ok": True}}


def _apply_patch(repo_path: Path, patch_content: str) -> Dict[str, Any]:
    result = _run_git(["apply", "--whitespace=nowarn", "-"], repo_path, patch_content)
    if result.returncode != 0:
        stderr = result.stderr.strip()
        if "patch failed" in stderr.lower():
            return {"conflict": stderr}
        raise ValueError(stderr or "git apply failed")
    return {}


def _commit_changes(repo_path: Path, commit_message: str, branch_name: str | None) -> Dict[str, Any]:
    if not commit_message:
        raise ValueError("commit_message is required")

    if branch_name:
        checkout = _run_git(["checkout", branch_name], repo_path)
        if checkout.returncode != 0:
            create = _run_git(["checkout", "-b", branch_name], repo_path)
            if create.returncode != 0:
                raise ValueError(create.stderr.strip() or "Failed to create branch")

    status = _run_git(["status", "--porcelain"], repo_path)
    if status.returncode != 0:
        raise ValueError(status.stderr.strip() or "git status failed")
    if not status.stdout.strip():
        raise ValueError("No changes to commit")

    user_name = os.environ.get("GIT_USER_NAME")
    user_email = os.environ.get("GIT_USER_EMAIL")
    if not user_name or not user_email:
        raise ValueError("GIT_USER_NAME and GIT_USER_EMAIL must be set")

    add = _run_git(["add", "-A"], repo_path)
    if add.returncode != 0:
        raise ValueError(add.stderr.strip() or "git add failed")

    commit = _run_git(
        ["-c", f"user.name={user_name}", "-c", f"user.email={user_email}", "commit", "-m", commit_message],
        repo_path,
    )
    if commit.returncode != 0:
        raise ValueError(commit.stderr.strip() or "git commit failed")

    sha = _run_git(["rev-parse", "HEAD"], repo_path)
    if sha.returncode != 0:
        raise ValueError(sha.stderr.strip() or "git rev-parse failed")
    return {"commit_hash": sha.stdout.strip()}


def handle(payload: Dict[str, Any]) -> Dict[str, Any]:
    action = str(payload.get("action") or "").strip()
    if not action:
        return _failure("Missing action")

    repo_path = _resolve_repo_path(payload)
    try:
        _ensure_git_repo(repo_path)
    except Exception as exc:
        return _failure(str(exc))

    try:
        if action == "validate_patch":
            patch_content = payload.get("patch_content")
            if not patch_content:
                return _failure("patch_content is required")
            return _success(_validate_patch(repo_path, str(patch_content)))

        if action == "apply_patch":
            patch_content = payload.get("patch_content")
            if not patch_content:
                return _failure("patch_content is required")
            outcome = _apply_patch(repo_path, str(patch_content))
            if "conflict" in outcome:
                return _conflict(outcome["conflict"])
            return _success({})

        if action == "commit":
            commit_message = payload.get("commit_message")
            branch_name = payload.get("branch_name")
            return _success(_commit_changes(repo_path, str(commit_message or ""), str(branch_name) if branch_name else None))

        return _failure("Unsupported action")
    except Exception as exc:
        return _failure(str(exc))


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
