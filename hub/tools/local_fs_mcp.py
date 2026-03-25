import argparse
import json
import os
from pathlib import Path
from typing import Any, Dict


def _success(result: Dict[str, Any]) -> Dict[str, Any]:
    return {"status": "success", "result": result}


def _failure(message: str, detail: Any = None) -> Dict[str, Any]:
    payload: Dict[str, Any] = {"message": message}
    if detail is not None:
        payload["detail"] = detail
    return {"status": "failure", "result": payload}


def _resolve_root() -> Path:
    root = os.environ.get("CIRCUIT_FS_ROOT") or os.environ.get("ALLOWED_FS_ROOT")
    if root:
        return Path(root).resolve()
    return Path.cwd().resolve()


def _safe_path(root: Path, input_path: str) -> Path:
    candidate = Path(input_path)
    if not candidate.is_absolute():
        candidate = (root / candidate).resolve()
    else:
        candidate = candidate.resolve()

    if candidate != root and root not in candidate.parents:
        raise ValueError("Path is outside the allowed root")
    return candidate


def handle(payload: Dict[str, Any]) -> Dict[str, Any]:
    action = str(payload.get("action") or "").strip()
    if not action:
        return _failure("Missing action")

    root = _resolve_root()

    try:
        target = _safe_path(root, str(payload.get("path") or ""))
    except Exception as exc:
        return _failure("Invalid path", str(exc))

    if action == "list_directory":
        try:
            entries = []
            for item in target.iterdir():
                entries.append({
                    "name": item.name,
                    "type": "dir" if item.is_dir() else "file",
                    "size": item.stat().st_size if item.is_file() else None,
                })
            return _success({"path": str(target), "entries": entries})
        except Exception as exc:
            return _failure("Failed to list directory", str(exc))

    if action == "read_file":
        max_bytes = int(os.environ.get("CIRCUIT_FS_MAX_READ_BYTES", "1048576"))
        try:
            with target.open("rb") as handle_file:
                data = handle_file.read(max_bytes + 1)
            truncated = len(data) > max_bytes
            if truncated:
                data = data[:max_bytes]
            text = data.decode("utf-8", errors="replace")
            return _success({"path": str(target), "content": text, "truncated": truncated})
        except Exception as exc:
            return _failure("Failed to read file", str(exc))

    if action == "write_file":
        content = payload.get("content")
        if content is None:
            return _failure("Missing content for write_file")
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            with target.open("w", encoding="utf-8") as handle_file:
                handle_file.write(str(content))
            return _success({"path": str(target), "bytes_written": len(str(content))})
        except Exception as exc:
            return _failure("Failed to write file", str(exc))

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
