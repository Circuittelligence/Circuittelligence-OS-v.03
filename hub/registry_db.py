import os
import uuid
from typing import Any, Dict, List, Optional

import psycopg
from psycopg.rows import dict_row


DB_URL_ENV_KEYS = ("CIRCUIT_DB_URL", "DATABASE_URL")


def get_db_url() -> Optional[str]:
    for key in DB_URL_ENV_KEYS:
        value = os.environ.get(key)
        if value:
            return value
    return None


def get_connection() -> psycopg.Connection:
    db_url = get_db_url()
    if not db_url:
        raise RuntimeError("Database URL is not configured. Set CIRCUIT_DB_URL or DATABASE_URL.")
    return psycopg.connect(db_url, row_factory=dict_row)


def _is_uuid(value: Optional[str]) -> bool:
    if not value:
        return False
    try:
        uuid.UUID(str(value))
        return True
    except Exception:
        return False


def record_dispatch_request(dispatch: Dict[str, Any]) -> Optional[str]:
    if not get_db_url():
        return None
    intent_id = dispatch.get("intent_id")
    tenant_id = dispatch.get("tenant_id")
    agent_id = dispatch.get("agent_id")
    if not (_is_uuid(intent_id) and _is_uuid(tenant_id) and _is_uuid(agent_id)):
        return None

    dispatch_id = str(uuid.uuid4())
    insert = """
        insert into hub.dispatch_requests (
            dispatch_id,
            intent_id,
            tenant_id,
            agent_id,
            requested_capability_class,
            requested_scope,
            reasoning_summary,
            context_refs,
            requires_secrets,
            priority
        ) values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
    """
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                insert,
                (
                    dispatch_id,
                    intent_id,
                    tenant_id,
                    agent_id,
                    dispatch.get("requested_capability_class", "skill"),
                    psycopg.types.json.Json(dispatch.get("requested_scope", {})),
                    dispatch.get("reasoning_summary"),
                    psycopg.types.json.Json(dispatch.get("context_refs", [])),
                    bool(dispatch.get("requires_secrets", False)),
                    int(dispatch.get("priority", 5)),
                ),
            )
            conn.commit()
    return dispatch_id


def load_registry_from_db() -> List[Dict[str, Any]]:
    query = """
        select distinct on (sd.skill_id)
            sd.skill_id,
            sd.name,
            sd.description,
            sd.domain,
            sd.status,
            sm.command,
            sm.args_template,
            sm.input_schema,
            sm.output_schema,
            sm.timeout_seconds,
            sm.forbidden_flags,
            sm.execution_type
        from registry.skill_definitions sd
        join registry.skill_manifests sm on sm.skill_id = sd.skill_id
        where sd.status = 'active' and sm.deprecated_at is null
        order by sd.skill_id, sm.created_at desc
    """
    evidence_query = """
        select
            count(*) as total_runs,
            sum(case when success then 1 else 0 end) as total_successes
        from registry.capability_evidence
        where capability_type = 'skill' and capability_ref = %s
    """
    annotation_query = """
        select recommendation, drift_flags
        from registry.capability_annotations
        where capability_type = 'skill' and capability_ref = %s
        order by created_at desc
        limit 1
    """

    registry: List[Dict[str, Any]] = []
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(query)
            rows = cur.fetchall()

        for row in rows:
            skill_id = row["skill_id"]
            with conn.cursor() as cur:
                cur.execute(evidence_query, (skill_id,))
                evidence = cur.fetchone() or {"total_runs": 0, "total_successes": 0}

                cur.execute(annotation_query, (skill_id,))
                annotation = cur.fetchone() or {}

            total_runs = int(evidence.get("total_runs") or 0)
            total_successes = int(evidence.get("total_successes") or 0)

            registry.append(
                {
                    "skill_id": skill_id,
                    "name": row["name"],
                    "description": row["description"],
                    "domain": row["domain"],
                    "status": row["status"],
                    "tooling": {
                        "command": row["command"],
                        "args_template": row["args_template"],
                        "execution_type": row["execution_type"],
                    },
                    "contracts": {
                        "input_schema": row["input_schema"],
                        "output_schema": row["output_schema"],
                        "timeout_seconds": row["timeout_seconds"],
                    },
                    "execution_policy": {
                        "forbidden_flags": row["forbidden_flags"],
                    },
                    "observation_metadata": {
                        "recommendation": annotation.get("recommendation", "trusted"),
                        "drift_flags": annotation.get("drift_flags", []),
                    },
                    "evidence_log": {
                        "counters": {
                            "total_runs": total_runs,
                            "total_successes": total_successes,
                        }
                    },
                }
            )

    return registry


def record_skill_evidence(
    skill_id: str,
    tenant_id: str,
    success: bool,
    duration_ms: int,
    schema_match: bool,
    policy_violation: bool,
    drift_flags: Optional[List[str]] = None,
    run_id: Optional[str] = None,
    environment_scope: Optional[str] = None,
) -> None:
    drift_flags = drift_flags or []
    insert = """
        insert into registry.capability_evidence (
            evidence_id,
            capability_type,
            capability_ref,
            tenant_id,
            environment_scope,
            run_id,
            success,
            duration_ms,
            schema_match,
            policy_violation,
            drift_flags
        ) values (%s, 'skill', %s, %s, %s, %s, %s, %s, %s, %s, %s)
    """
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                insert,
                (
                    str(uuid.uuid4()),
                    skill_id,
                    tenant_id,
                    environment_scope,
                    run_id,
                    success,
                    duration_ms,
                    schema_match,
                    policy_violation,
                    psycopg.types.json.Json(drift_flags),
                ),
            )
            conn.commit()


def issue_execution_lease(
    intent_id: str,
    tenant_id: str,
    agent_id: str,
    authorized_skills: List[str],
    authorized_apis: Optional[List[str]] = None,
    authorized_operations: Optional[List[str]] = None,
    constraints: Optional[Dict[str, Any]] = None,
    expires_at: Optional[str] = None,
) -> str:
    authorized_apis = authorized_apis or []
    authorized_operations = authorized_operations or []
    constraints = constraints or {}
    lease_id = str(uuid.uuid4())

    insert = """
        insert into hub.execution_leases (
            lease_id,
            intent_id,
            tenant_id,
            agent_id,
            authorized_skills,
            authorized_apis,
            authorized_operations,
            constraints,
            status,
            issued_at,
            expires_at
        ) values (%s,%s,%s,%s,%s,%s,%s,%s,'issued', now(), %s)
    """
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                insert,
                (
                    lease_id,
                    intent_id,
                    tenant_id,
                    agent_id,
                    psycopg.types.json.Json(authorized_skills),
                    psycopg.types.json.Json(authorized_apis),
                    psycopg.types.json.Json(authorized_operations),
                    psycopg.types.json.Json(constraints),
                    expires_at,
                ),
            )
            conn.commit()

    return lease_id


def get_execution_lease(lease_id: str) -> Optional[Dict[str, Any]]:
    query = """
        select lease_id, intent_id, tenant_id, agent_id, authorized_skills, authorized_apis,
               authorized_operations, constraints, status, issued_at, expires_at, revoked_at
        from hub.execution_leases
        where lease_id = %s
    """
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(query, (lease_id,))
            row = cur.fetchone()
            return row




def get_kosmos_intent(intent_id: str) -> Optional[Dict[str, Any]]:
    query = """
        select intent_id, tenant_id, agent_id, session_id, domain, target_mode,
               requested_outcome, execution_payload, forma_stamp, authorization_signature,
               max_timeout_seconds, max_total_attempts, requires_human_gate, forbidden_flags,
               side_effect_class, allow_checkpointing, issued_at, expires_at
        from hub.kosmos_intents
        where intent_id = %s
    """
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(query, (intent_id,))
            row = cur.fetchone()
            return row

def upsert_kosmos_intent(intent: Dict[str, Any]) -> None:
    insert = """
        insert into hub.kosmos_intents (
            intent_id,
            tenant_id,
            agent_id,
            session_id,
            domain,
            target_mode,
            requested_outcome,
            execution_payload,
            forma_stamp,
            authorization_signature,
            max_timeout_seconds,
            max_total_attempts,
            requires_human_gate,
            forbidden_flags,
            side_effect_class,
            allow_checkpointing,
            issued_at,
            expires_at
        ) values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
        on conflict (intent_id) do nothing
    """
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                insert,
                (
                    intent["intent_id"],
                    intent["tenant_id"],
                    intent.get("agent_id"),
                    intent["session_id"],
                    intent["domain"],
                    intent["target_mode"],
                    intent["requested_outcome"],
                    psycopg.types.json.Json(intent.get("execution_payload", {})),
                    intent["forma_stamp"],
                    intent.get("authorization_signature"),
                    intent["max_timeout_seconds"],
                    intent.get("max_total_attempts", 1),
                    intent.get("requires_human_gate", False),
                    psycopg.types.json.Json(intent.get("forbidden_flags", [])),
                    intent.get("side_effect_class", "none"),
                    intent.get("allow_checkpointing", True),
                    intent["issued_at"],
                    intent["expires_at"],
                ),
            )
            conn.commit()


def create_execution_run(
    lease_id: str,
    intent_id: str,
    tenant_id: str,
    agent_id: str,
) -> str:
    run_id = str(uuid.uuid4())
    insert = """
        insert into hub.execution_runs (
            run_id,
            lease_id,
            intent_id,
            tenant_id,
            agent_id,
            status,
            retry_count,
            policy_violations
        ) values (%s,%s,%s,%s,%s,'running',0,'[]'::jsonb)
    """
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(insert, (run_id, lease_id, intent_id, tenant_id, agent_id))
            conn.commit()
    return run_id


def finish_execution_run(
    run_id: str,
    status: str,
    duration_ms: int,
    schema_conformant: bool,
    error_class: Optional[str] = None,
    error_message: Optional[str] = None,
) -> None:
    update = """
        update hub.execution_runs
        set status = %s,
            ended_at = now(),
            duration_ms = %s,
            schema_conformant = %s,
            error_class = %s,
            error_message = %s
        where run_id = %s
    """
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(update, (status, duration_ms, schema_conformant, error_class, error_message, run_id))
            conn.commit()


def upsert_experience_node(
    agent_id: str,
    domain: str,
    pattern_type: str,
    statement: str,
    context_hash: str,
    delta_alpha: float,
    delta_beta: float,
    run_id: Optional[str],
    outcome: str,
) -> Optional[str]:
    if not get_db_url():
        return None
    if not _is_uuid(agent_id):
        return None

    node_query = """
        select experience_node_id, alpha, beta, source_run_ids
        from memory.agent_experience_nodes
        where agent_id = %s and context_hash = %s and status = 'active'
        limit 1
    """
    insert_node = """
        insert into memory.agent_experience_nodes (
            experience_node_id,
            agent_id,
            domain,
            pattern_type,
            statement,
            context_hash,
            alpha,
            beta,
            last_used_at,
            weight,
            source_run_ids
        ) values (%s,%s,%s,%s,%s,%s,%s,%s, now(), %s, %s)
    """
    update_node = """
        update memory.agent_experience_nodes
        set alpha = %s,
            beta = %s,
            weight = %s,
            last_used_at = now(),
            source_run_ids = %s
        where experience_node_id = %s
    """
    insert_event = """
        insert into memory.experience_update_events (
            update_id,
            agent_id,
            run_id,
            experience_node_id,
            outcome,
            delta_alpha,
            delta_beta,
            decayed_score_before,
            score_after
        ) values (%s,%s,%s,%s,%s,%s,%s,%s,%s)
    """

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(node_query, (agent_id, context_hash))
            node = cur.fetchone()
            if node:
                exp_id = node["experience_node_id"]
                alpha = float(node.get("alpha") or 0) + float(delta_alpha)
                beta = float(node.get("beta") or 0) + float(delta_beta)
                denom = alpha + beta
                weight = alpha / denom if denom > 0 else 0.0
                run_ids = node.get("source_run_ids") or []
                if run_id and run_id not in run_ids:
                    run_ids.append(run_id)
                cur.execute(update_node, (alpha, beta, weight, psycopg.types.json.Json(run_ids), exp_id))
            else:
                exp_id = str(uuid.uuid4())
                alpha = float(delta_alpha)
                beta = float(delta_beta)
                denom = alpha + beta
                weight = alpha / denom if denom > 0 else 0.0
                run_ids = [run_id] if run_id else []
                cur.execute(
                    insert_node,
                    (
                        exp_id,
                        agent_id,
                        domain,
                        pattern_type,
                        statement,
                        context_hash,
                        alpha,
                        beta,
                        weight,
                        psycopg.types.json.Json(run_ids),
                    ),
                )

            cur.execute(
                insert_event,
                (
                    str(uuid.uuid4()),
                    agent_id,
                    run_id,
                    exp_id,
                    outcome,
                    float(delta_alpha),
                    float(delta_beta),
                    None,
                    weight,
                ),
            )
            conn.commit()

    return exp_id
