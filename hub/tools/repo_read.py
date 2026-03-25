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


def _failure(message: str) -> Dict[str, Any]:
    return {"status": "failure", "error": message}


def _run_git(args: List[str], cwd: Path) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["git", *args],
        cwd=str(cwd),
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


def _safe_target(repo_path: Path, file_path: str) -> Path:
    target = (repo_path / file_path).resolve()
    if target != repo_path and repo_path not in target.parents:
        raise ValueError("Path is outside repository root")
    return target


def _list_dir(repo_path: Path, file_path: str) -> Dict[str, Any]:
    target = _safe_target(repo_path, file_path or ".")
    if not target.exists() or not target.is_dir():
        raise ValueError("Target directory does not exist")
    entries = []
    for item in target.iterdir():
        entries.append(
            {
                "name": item.name,
                "type": "dir" if item.is_dir() else "file",
                "size": item.stat().st_size if item.is_file() else None,
            }
        )
    return {"entries": entries}


def _read_file(repo_path: Path, file_path: str) -> Dict[str, Any]:
    if not file_path:
        raise ValueError("file_path is required")
    target = _safe_target(repo_path, file_path)
    if not target.exists() or not target.is_file():
        raise ValueError("File does not exist")
    max_bytes = int(os.environ.get("CIRCUIT_FS_MAX_READ_BYTES", "1048576"))
    data = target.read_bytes()
    truncated = len(data) > max_bytes
    if truncated:
        data = data[:max_bytes]
    return {"content": data.decode("utf-8", errors="replace"), "metadata": {"path": str(target), "truncated": truncated}}


def _get_log(repo_path: Path, limit: int) -> Dict[str, Any]:
    limit = max(1, min(limit, 100))
    log = _run_git(["log", f"-{limit}", "--pretty=oneline"], repo_path)
    if log.returncode != 0:
        raise ValueError(log.stderr.strip() or "git log failed")
    return {"content": log.stdout.strip()}


def _get_metadata(repo_path: Path) -> Dict[str, Any]:
    branch = _run_git(["rev-parse", "--abbrev-ref", "HEAD"], repo_path)
    log = _run_git(["log", "-1", "--pretty=oneline"], repo_path)
    diff = _run_git(["status", "--porcelain"], repo_path)
    return {
        "metadata": {
            "repo_path": str(repo_path),
            "branch": branch.stdout.strip(),
            "last_commit": log.stdout.strip(),
            "status_porcelain": diff.stdout.splitlines(),
        }
    }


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
        if action == "list_dir":
            return _success(_list_dir(repo_path, str(payload.get("file_path") or "")))
        if action == "read_file":
            return _success(_read_file(repo_path, str(payload.get("file_path") or "")))
        if action == "get_log":
            limit = int(payload.get("limit") or 10)
            return _success(_get_log(repo_path, limit))
        if action == "get_metadata":
            return _success(_get_metadata(repo_path))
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
