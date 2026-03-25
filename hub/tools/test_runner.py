import argparse
import json
import os
import subprocess
import time
from pathlib import Path
from typing import Any, Dict, List


def _success(payload: Dict[str, Any]) -> Dict[str, Any]:
    result = {"status": "passed"}
    result.update(payload)
    return result


def _failure(payload: Dict[str, Any]) -> Dict[str, Any]:
    result = {"status": "failed"}
    result.update(payload)
    return result


def _error(message: str) -> Dict[str, Any]:
    return {
        "status": "error",
        "summary": {"total_tests": 0, "passed": 0, "failed": 0, "skipped": 0, "duration_ms": 0},
        "error": message,
    }


def _resolve_repo_path(payload: Dict[str, Any]) -> Path:
    repo_path = payload.get("repo_path") or os.environ.get("CIRCUIT_REPO_ROOT") or os.getcwd()
    return Path(repo_path).resolve()


def _build_command(framework: str, test_path: str | None) -> List[str]:
    framework = framework.lower()
    if framework == "pytest":
        cmd = ["pytest"]
        if test_path:
            cmd.append(test_path)
        return cmd
    if framework == "unittest":
        cmd = ["python", "-m", "unittest"]
        if test_path:
            cmd.append(test_path)
        return cmd
    if framework in {"vitest", "jest", "mocha"}:
        cmd = ["npx", framework]
        if framework == "vitest":
            cmd.append("run")
        if test_path:
            cmd.append(test_path)
        return cmd
    raise ValueError("Unsupported framework")


def handle(payload: Dict[str, Any]) -> Dict[str, Any]:
    framework = payload.get("framework")
    if not framework:
        return _error("framework is required")

    repo_path = _resolve_repo_path(payload)
    if not repo_path.exists():
        return _error("repo_path does not exist")

    test_path = payload.get("test_path")
    try:
        cmd = _build_command(str(framework), str(test_path) if test_path else None)
    except Exception as exc:
        return _error(str(exc))

    timeout_sec = int(os.environ.get("TEST_TIMEOUT", "300"))
    start = time.time()
    try:
        proc = subprocess.run(
            cmd,
            cwd=str(repo_path),
            capture_output=True,
            text=True,
            timeout=timeout_sec,
            check=False,
        )
    except subprocess.TimeoutExpired:
        return _error("Test run timed out")
    except Exception as exc:
        return _error(str(exc))

    duration_ms = int((time.time() - start) * 1000)
    summary = {
        "total_tests": 0,
        "passed": 0,
        "failed": 0,
        "skipped": 0,
        "duration_ms": duration_ms,
    }

    output = (proc.stdout or "") + "\n" + (proc.stderr or "")
    failures: List[str] = []
    if proc.returncode != 0:
        tail = [line for line in output.strip().splitlines() if line][-20:]
        if tail:
            failures = tail
        return _failure({"summary": summary, "failures": failures})

    return _success({"summary": summary})


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--payload", required=True, help="JSON payload")
    args = parser.parse_args()
    try:
        payload = json.loads(args.payload)
    except json.JSONDecodeError as exc:
        print(json.dumps(_error(f"Invalid JSON payload: {exc}")))
        return
    print(json.dumps(handle(payload)))


if __name__ == "__main__":
    main()
