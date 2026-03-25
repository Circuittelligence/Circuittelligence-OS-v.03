import os
import uuid
from pathlib import Path
from typing import Any, Dict

import psycopg
import yaml
from psycopg.types.json import Json


DB_URL_ENV_KEYS = ("CIRCUIT_DB_URL", "DATABASE_URL")


def get_db_url() -> str:
    for key in DB_URL_ENV_KEYS:
        value = os.environ.get(key)
        if value:
            return value
    raise RuntimeError("Database URL is not configured. Set CIRCUIT_DB_URL or DATABASE_URL.")


def parse_frontmatter(path: Path) -> Dict[str, Any]:
    content = path.read_text(encoding="utf-8")
    if not content.startswith("---"):
        return {}
    parts = content.split("---", 2)
    if len(parts) < 3:
        return {}
    return yaml.safe_load(parts[1]) or {}


def get_domain(frontmatter: Dict[str, Any]) -> str:
    domain = frontmatter.get("domain")
    if isinstance(domain, list) and domain:
        return domain[0]
    if isinstance(domain, str):
        return domain
    return "unknown"


def main() -> None:
    repo_root = Path(__file__).resolve().parents[1]
    registry_dir = repo_root / "hub" / "registry"

    with psycopg.connect(get_db_url()) as conn:
        with conn.cursor() as cur:
            for file_path in registry_dir.glob("*.md"):
                data = parse_frontmatter(file_path)
                if not data:
                    continue

                registry_key = data.get("hub_enforcement", {}).get("registry_key") or data.get("name")
                if not registry_key:
                    continue

                skill_name = data.get("name", registry_key)
                version = data.get("skill_version", "1.0.0")

                cur.execute(
                    "select skill_id from registry.skill_definitions where registry_key = %s",
                    (registry_key,),
                )
                row = cur.fetchone()
                if row:
                    skill_id = row[0]
                else:
                    skill_id = str(uuid.uuid4())
                    cur.execute(
                        """
                        insert into registry.skill_definitions (
                            skill_id,
                            registry_key,
                            name,
                            display_name,
                            domain,
                            description,
                            status,
                            maturity,
                            owner,
                            version
                        ) values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                        """,
                        (
                            skill_id,
                            registry_key,
                            skill_name,
                            data.get("display_name", skill_name),
                            get_domain(data),
                            data.get("description", ""),
                            data.get("status", "active"),
                            data.get("maturity", "experimental"),
                            data.get("owner", "unknown"),
                            version,
                        ),
                    )

                tooling = data.get("tooling", {})
                contracts = data.get("contracts", {})
                execution_policy = data.get("execution_policy", {})

                cur.execute(
                    """
                    insert into registry.skill_manifests (
                        manifest_id,
                        skill_id,
                        version,
                        tool_required,
                        execution_type,
                        command,
                        args_template,
                        input_schema,
                        output_schema,
                        timeout_seconds,
                        retry_policy,
                        forbidden_flags,
                        side_effect_class,
                        requires_forma_authorized_execution,
                        substitution_policy
                    ) values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                    on conflict (skill_id, version) do nothing
                    """,
                    (
                        str(uuid.uuid4()),
                        skill_id,
                        version,
                        tooling.get("tool_required", registry_key),
                        tooling.get("execution_type", "mcp"),
                        tooling.get("command", "python"),
                        Json(tooling.get("args_template", [])),
                        Json(contracts.get("input_schema", {})),
                        Json(contracts.get("output_schema", {})),
                        execution_policy.get("timeout_seconds", 120),
                        Json(execution_policy.get("retry_policy", {})),
                        Json(execution_policy.get("forbidden_flags", [])),
                        execution_policy.get("side_effect_class", "external_mutation"),
                        execution_policy.get("requires_forma_authorized_execution", True),
                        tooling.get("substitution_policy", "forbid"),
                    ),
                )

        conn.commit()

    print("Registry seed complete.")


if __name__ == "__main__":
    main()
