import argparse
import json
import os
import re
from typing import Any, Dict, List

import psycopg
from psycopg.rows import dict_row


FORBIDDEN_PATTERN = re.compile(r"\b(insert|update|delete|drop|alter|truncate|create)\b", re.IGNORECASE)
ALLOWED_PATTERN = re.compile(r"^\s*(select|with|explain)\b", re.IGNORECASE)


def _success(result: Dict[str, Any]) -> Dict[str, Any]:
    return {"status": "success", "result": result}


def _failure(message: str, detail: Any = None) -> Dict[str, Any]:
    payload: Dict[str, Any] = {"message": message}
    if detail is not None:
        payload["detail"] = detail
    return {"status": "failure", "result": payload}


def _get_db_url() -> str:
    db_url = os.environ.get("CIRCUIT_DB_URL") or os.environ.get("DATABASE_URL")
    if not db_url:
        raise RuntimeError("Database URL is not configured")
    return db_url


def _validate_query(query: str) -> None:
    if not ALLOWED_PATTERN.match(query):
        raise ValueError("Query must start with SELECT, WITH, or EXPLAIN")
    if FORBIDDEN_PATTERN.search(query):
        raise ValueError("Forbidden SQL keyword detected")


def handle(payload: Dict[str, Any]) -> Dict[str, Any]:
    query = payload.get("query")
    if not query or not isinstance(query, str):
        return _failure("Missing query")

    try:
        _validate_query(query)
    except Exception as exc:
        return _failure("Query validation failed", str(exc))

    max_rows = int(payload.get("max_rows") or 200)

    try:
        with psycopg.connect(_get_db_url(), row_factory=dict_row) as conn:
            with conn.cursor() as cur:
                cur.execute(query)
                rows: List[Dict[str, Any]] = []
                truncated = False
                if cur.description:
                    fetched = cur.fetchmany(max_rows + 1)
                    if len(fetched) > max_rows:
                        truncated = True
                        fetched = fetched[:max_rows]
                    rows = [dict(row) for row in fetched]
                return _success({
                    "row_count": len(rows),
                    "truncated": truncated,
                    "rows": rows,
                })
    except Exception as exc:
        return _failure("Query execution failed", str(exc))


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
