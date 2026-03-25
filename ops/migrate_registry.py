import os
from pathlib import Path

import psycopg


DB_URL_ENV_KEYS = ("CIRCUIT_DB_URL", "DATABASE_URL")


def get_db_url() -> str:
    for key in DB_URL_ENV_KEYS:
        value = os.environ.get(key)
        if value:
            return value
    raise RuntimeError("Database URL is not configured. Set CIRCUIT_DB_URL or DATABASE_URL.")


def main() -> None:
    repo_root = Path(__file__).resolve().parents[1]
    migration_path = repo_root / "app" / "required-work" / "POSTGRES_MIGRATION_PACK.sql"

    sql = migration_path.read_text(encoding="utf-8")
    with psycopg.connect(get_db_url()) as conn:
        conn.execute(sql)
        conn.commit()

    print("Migration pack applied.")


if __name__ == "__main__":
    main()
