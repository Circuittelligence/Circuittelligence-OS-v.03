import os
import json
import yaml
import uuid
import hashlib
from datetime import datetime, timezone
from fastapi import FastAPI, Request, HTTPException
import asyncio
import jsonschema
import time
import urllib.request
import urllib.error
import psutil
from filelock import FileLock, Timeout
from typing import Optional, Dict, Any

from registry_db import (
    get_db_url,
    load_registry_from_db,
    record_skill_evidence,
    issue_execution_lease,
    get_execution_lease,
    upsert_kosmos_intent,
    get_kosmos_intent,
    create_execution_run,
    finish_execution_run,
    record_dispatch_request,
    upsert_experience_node,
)

app = FastAPI()

# Registry and Schema paths
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SCHEMA_PATH = os.path.join(BASE_DIR, "kosmos-intent-v1.json")
REGISTRY_DIR = os.path.join(BASE_DIR, "registry")
AUDIT_DIR = os.path.join(BASE_DIR, "audit")
EXPERIENCE_DIR = os.path.join(BASE_DIR, "experience")

# Tenant/environment defaults for registry evidence writes
DEFAULT_TENANT_ID = os.environ.get("CIRCUIT_TENANT_ID")
DEFAULT_ENV_SCOPE = os.environ.get("CIRCUIT_ENV_SCOPE", "prod")

# Load Schema
with open(SCHEMA_PATH, 'r') as f:
    KOSMOS_SCHEMA = json.load(f)

# Load Registry (now scans multiple .md files)
def load_registry():
    db_url = get_db_url()
    if db_url:
        return load_registry_from_db()

    registry = []
    if not os.path.exists(REGISTRY_DIR):
        return registry

    for filename in os.listdir(REGISTRY_DIR):
        if filename.endswith(".md"):
            filepath = os.path.join(REGISTRY_DIR, filename)
            with open(filepath, 'r') as f:
                content = f.read()
                if content.startswith('---'):
                    parts = content.split('---', 2)
                    if len(parts) >= 3:
                        frontmatter = yaml.safe_load(parts[1])
                        if frontmatter and frontmatter.get("name"):
                            registry.append(frontmatter)
    return registry

def append_audit_log(name: str, payload: dict) -> None:
    os.makedirs(AUDIT_DIR, exist_ok=True)
    filepath = os.path.join(AUDIT_DIR, f"{name}.jsonl")
    with open(filepath, "a", encoding="utf-8") as f:
        f.write(json.dumps(payload, default=str) + "\n")

def rank_candidates(intent_data: dict, registry: list) -> list:
    domain = (intent_data.get("domain") or "").lower()
    ranked = []
    for skill in registry:
        name = skill.get("name")
        if not name:
            continue
        s_domain = skill.get("domain", [])
        if isinstance(s_domain, str):
            s_domain = [s_domain]
        domain_match = not domain or any(str(d).lower() == domain for d in s_domain)
        counters = (skill.get("evidence_log") or {}).get("counters", {})
        total_runs = float(counters.get("total_runs", 0) or 0)
        total_successes = float(counters.get("total_successes", 0) or 0)
        success_rate = (total_successes / total_runs) if total_runs > 0 else 0.5
        score = success_rate + (0.1 if domain_match else 0.0)
        ranked.append({
            "name": name,
            "score": round(score, 4),
            "success_rate": round(success_rate, 4),
            "domain_match": domain_match
        })
    ranked.sort(key=lambda x: x["score"], reverse=True)
    return ranked

def compute_evidence_score(skill_manifest: dict) -> float:
    if not skill_manifest:
        return 0.5
    counters = (skill_manifest.get("evidence_log") or {}).get("counters", {})
    total_runs = float(counters.get("total_runs", 0) or 0)
    total_successes = float(counters.get("total_successes", 0) or 0)
    success_rate = (total_successes / total_runs) if total_runs > 0 else 0.5
    schema_failures = float(counters.get("schema_failures", 0) or 0)
    schema_match_from_counters = (
        (1.0 - (schema_failures / total_runs)) if total_runs > 0 else success_rate
    )

    observation = skill_manifest.get("observation_metadata") or {}
    schema_match_rate = observation.get("output_schema_match_rate")
    if schema_match_rate is None:
        schema_match_rate = schema_match_from_counters
    else:
        try:
            schema_match_rate = float(schema_match_rate)
        except (TypeError, ValueError):
            schema_match_rate = schema_match_from_counters
    schema_match_rate = max(schema_match_from_counters, schema_match_rate)
    timeout_rate = float(observation.get("timeout_rate", 0.0) or 0.0)
    timeout_rate = max(0.0, min(1.0, timeout_rate))

    base = (0.6 * float(success_rate)) + (0.4 * float(schema_match_rate))
    base *= (1.0 - timeout_rate)

    drift_flags = observation.get("drift_flags") or []
    drift_penalty = min(0.2, 0.05 * len(drift_flags))
    score = base - drift_penalty
    return max(0.0, min(1.0, score))

def combine_confidence(semantic_fit: float, evidence_score: float) -> float:
    semantic_fit = max(0.0, min(1.0, float(semantic_fit)))
    evidence_score = max(0.0, min(1.0, float(evidence_score)))
    combined = (0.7 * evidence_score) + (0.3 * semantic_fit)
    return round(max(0.0, min(1.0, combined)), 4)

def infer_routing_domain(intent_data: dict) -> Optional[str]:
    text = " ".join(filter(None, [
        str(intent_data.get("requested_outcome") or ""),
        str((intent_data.get("execution_payload") or {}).get("raw_text") or ""),
    ])).lower()

    if any(token in text for token in ("/var/", "/etc/", "/home/", "/tmp/", "syslog", "file", "directory")):
        return "system"
    if any(token in text for token in ("select ", " from ", " where ", " join ", "sql", "database")):
        return "data"
    if any(token in text for token in ("git ", "commit", "branch", "pull request", "repository")):
        return "coding"
    return None

def fallback_selection_by_evidence(intent_data: dict, registry: list) -> Optional[dict]:
    routing_domain = intent_data.get("domain") or infer_routing_domain(intent_data)
    candidates = []
    for skill in registry:
        name = skill.get("name")
        if not name:
            continue
        domains = skill.get("domain", [])
        if isinstance(domains, str):
            domains = [domains]
        domain_match = True
        if routing_domain:
            domain_match = any(str(d).lower() == routing_domain.lower() for d in domains)
            if not domain_match:
                continue
        evidence_score = compute_evidence_score(skill)
        candidates.append((evidence_score, name))

    if not candidates and routing_domain:
        for skill in registry:
            name = skill.get("name")
            if not name:
                continue
            evidence_score = compute_evidence_score(skill)
            candidates.append((evidence_score, name))

    if not candidates:
        return None

    evidence_score, name = max(candidates, key=lambda item: item[0])
    confidence = combine_confidence(0.5, evidence_score)
    return {
        "selected_skill": name,
        "confidence_score": confidence,
        "routing_logic": "evidence_fallback",
    }

def preselect_by_evidence(intent_data: dict, registry: list) -> Optional[dict]:
    routing_domain = intent_data.get("domain") or infer_routing_domain(intent_data)
    candidates = []
    for skill in registry:
        name = skill.get("name")
        if not name:
            continue
        domains = skill.get("domain", [])
        if isinstance(domains, str):
            domains = [domains]
        if routing_domain:
            if not any(str(d).lower() == routing_domain.lower() for d in domains):
                continue
        evidence_score = compute_evidence_score(skill)
        candidates.append((evidence_score, name))

    if not candidates:
        return None

    candidates.sort(key=lambda item: item[0], reverse=True)
    top_score, top_name = candidates[0]
    runner_up = candidates[1][0] if len(candidates) > 1 else 0.0

    if top_score >= 0.9 and (top_score - runner_up) >= 0.15:
        confidence = combine_confidence(0.5, top_score)
        return {
            "selected_skill": top_name,
            "confidence_score": confidence,
            "routing_logic": "evidence_preselect",
        }
    return None

def resolve_secret_scopes(skill_manifest: dict) -> list:
    if not skill_manifest:
        return []
    # Accept multiple manifest conventions for secret scope requirement.
    direct = skill_manifest.get("secret_scope_required")
    if direct:
        return [direct] if isinstance(direct, str) else list(direct)
    execution_policy = skill_manifest.get("execution_policy", {})
    policy_scope = execution_policy.get("secret_scope_required") or execution_policy.get("secret_scopes")
    if policy_scope:
        return [policy_scope] if isinstance(policy_scope, str) else list(policy_scope)
    return []

def record_agent_experience(intent_data: dict, target_skill: str, outcome: str, run_id: Optional[str]) -> None:
    agent_id = intent_data.get("agent_id") or "agent-unknown"
    domain = intent_data.get("domain") or "unknown"
    statement = f"{domain}:{target_skill}"
    context_hash = hashlib.sha256(statement.encode("utf-8")).hexdigest()

    delta_alpha = 1.0 if outcome == "success" else 0.0
    delta_beta = 1.0 if outcome != "success" else 0.0

    if get_db_url():
        try:
            upsert_experience_node(
                agent_id=agent_id,
                domain=domain,
                pattern_type="skill_route",
                statement=statement,
                context_hash=context_hash,
                delta_alpha=delta_alpha,
                delta_beta=delta_beta,
                run_id=run_id,
                outcome=outcome,
            )
            return
        except Exception as e:
            append_audit_log("experience_errors", {"agent_id": agent_id, "error": str(e)})

    os.makedirs(EXPERIENCE_DIR, exist_ok=True)
    filepath = os.path.join(EXPERIENCE_DIR, f"{agent_id}.json")
    data = {"agent_id": agent_id, "nodes": {}}
    if os.path.exists(filepath):
        try:
            with open(filepath, "r", encoding="utf-8") as f:
                data = json.load(f)
        except Exception:
            data = {"agent_id": agent_id, "nodes": {}}

    node = data["nodes"].get(context_hash, {
        "domain": domain,
        "statement": statement,
        "alpha": 0.0,
        "beta": 0.0,
        "weight": 0.0,
        "last_used_at": None,
        "runs": []
    })
    node["alpha"] = float(node.get("alpha", 0.0)) + delta_alpha
    node["beta"] = float(node.get("beta", 0.0)) + delta_beta
    denom = node["alpha"] + node["beta"]
    node["weight"] = round(node["alpha"] / denom, 4) if denom > 0 else 0.0
    node["last_used_at"] = datetime.utcnow().isoformat() + "Z"
    if run_id:
        node["runs"].append(run_id)
    data["nodes"][context_hash] = node

    with open(filepath, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)

    append_audit_log(
        "experience_updates",
        {
            "agent_id": agent_id,
            "domain": domain,
            "statement": statement,
            "outcome": outcome,
            "delta_alpha": delta_alpha,
            "delta_beta": delta_beta,
            "run_id": run_id,
        },
    )

FUNCTIONGEMMA_MODE = os.environ.get("FUNCTIONGEMMA_MODE", "lora").lower()
FUNCTIONGEMMA_MODEL = os.environ.get("FUNCTIONGEMMA_MODEL", "functiongemma")
FUNCTIONGEMMA_OLLAMA_URL = os.environ.get("FUNCTIONGEMMA_OLLAMA_URL", "http://localhost:11434/api/chat")
FUNCTIONGEMMA_TIMEOUT_SECONDS = int(os.environ.get("FUNCTIONGEMMA_TIMEOUT_SECONDS", "8"))
FUNCTIONGEMMA_MODEL_ID = os.environ.get("FUNCTIONGEMMA_MODEL_ID", "google/functiongemma-270m-it")
FUNCTIONGEMMA_ADAPTER_PATH = os.environ.get(
    "FUNCTIONGEMMA_ADAPTER_PATH",
    "/root/Circuittelligence-OS/hub/functiongemma_adapter",
)
FUNCTIONGEMMA_CONFIDENCE_FLOOR = float(os.environ.get("FUNCTIONGEMMA_CONFIDENCE_FLOOR", "0.7"))
FUNCTIONGEMMA_SAVE_EVERY = int(os.environ.get("FUNCTIONGEMMA_SAVE_EVERY", "5"))
FUNCTIONGEMMA_ROUTER = None

def build_functiongemma_payload(intent_data: dict, registry: list) -> dict:
    # Keep payload compact: only essential fields for ranking.
    skill_summaries = []
    allowed_skill_names = []
    for skill in registry:
        name = skill.get("name")
        allowed_skill_names.append(name)
        skill_summaries.append({
            "name": name,
            "domain": skill.get("domain"),
            "description": skill.get("description", ""),
            "allowed_tasks": (skill.get("purpose") or {}).get("allowed_tasks", []),
            "forbidden_flags": (skill.get("execution_policy") or {}).get("forbidden_flags", []),
        })

    system_prompt = (
        "You are FunctionGemma, the capability assembler. "
        "Select exactly one skill from the provided list. "
        "The ONLY valid outputs for selected_skill are the names in allowed_skill_names. "
        "Respond ONLY with JSON: {\"selected_skill\": string, \"semantic_fit\": number, \"rationale\": string}. "
        "\"semantic_fit\" must be a number between 0 and 1 indicating language fit only. "
        "Never invent skills."
    )

    routing_domain = intent_data.get("domain") or infer_routing_domain(intent_data)
    intent_payload = {
        "target_mode": intent_data.get("target_mode"),
        "requested_outcome": intent_data.get("requested_outcome"),
        "execution_payload": intent_data.get("execution_payload", {}),
    }
    if routing_domain:
        intent_payload["domain"] = routing_domain

    user_payload = {
        "intent": intent_payload,
        "allowed_skill_names": allowed_skill_names,
        "skills": skill_summaries,
    }

    return {
        "model": FUNCTIONGEMMA_MODEL,
        "stream": False,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": json.dumps(user_payload)}
        ],
        "format": "json"
    }


def select_skill_with_ollama(intent_data: dict, registry: list) -> dict:
    payload = build_functiongemma_payload(intent_data, registry)
    req = urllib.request.Request(
        FUNCTIONGEMMA_OLLAMA_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=FUNCTIONGEMMA_TIMEOUT_SECONDS) as resp:
            raw = resp.read().decode("utf-8")
    except urllib.error.URLError as e:
        raise HTTPException(status_code=503, detail=f"FunctionGemma unavailable: {e}")

    try:
        response = json.loads(raw)
    except json.JSONDecodeError:
        raise HTTPException(status_code=502, detail="FunctionGemma returned invalid JSON")

    message = response.get("message", {})
    content = message.get("content", "")
    if not content:
        raise HTTPException(status_code=502, detail="FunctionGemma returned empty content")

    try:
        result = json.loads(content)
    except json.JSONDecodeError:
        raise HTTPException(status_code=502, detail="FunctionGemma content is not valid JSON")

    selected_skill = result.get("selected_skill")
    allowed_names = {s.get("name") for s in registry}
    if not selected_skill or selected_skill not in allowed_names:
        raise HTTPException(
            status_code=502,
            detail=f"FunctionGemma returned unknown skill: {selected_skill}"
        )

    semantic_fit = result.get("semantic_fit", result.get("confidence"))
    try:
        semantic_fit = float(semantic_fit) if semantic_fit is not None else 0.5
    except (TypeError, ValueError):
        semantic_fit = 0.5
    manifest = next((s for s in registry if s.get("name") == selected_skill), None)
    evidence_score = compute_evidence_score(manifest)
    confidence = combine_confidence(semantic_fit, evidence_score)

    return {
        "selected_skill": selected_skill,
        "confidence_score": confidence,
        "routing_logic": result.get("rationale", ""),
    }


def get_functiongemma_router():
    global FUNCTIONGEMMA_ROUTER
    if FUNCTIONGEMMA_ROUTER is None:
        from functiongemma_router import FunctionGemmaRouter

        FUNCTIONGEMMA_ROUTER = FunctionGemmaRouter(
            model_id=FUNCTIONGEMMA_MODEL_ID,
            adapter_path=FUNCTIONGEMMA_ADAPTER_PATH,
            confidence_floor=FUNCTIONGEMMA_CONFIDENCE_FLOOR,
            save_every=FUNCTIONGEMMA_SAVE_EVERY,
        )
    return FUNCTIONGEMMA_ROUTER


def functiongemma_select(intent_data: dict, registry: list) -> dict:
    preselected = preselect_by_evidence(intent_data, registry)
    if preselected:
        return preselected
    if FUNCTIONGEMMA_MODE == "lora":
        router = get_functiongemma_router()
        return router.predict_skill(intent_data, registry)
    if FUNCTIONGEMMA_MODE == "ollama":
        return select_skill_with_ollama(intent_data, registry)
    raise HTTPException(status_code=500, detail=f"Unsupported FunctionGemma mode: {FUNCTIONGEMMA_MODE}")



ISSUED_INTENTS: Dict[str, Dict[str, Any]] = {}

def parse_iso(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace('Z', '+00:00'))
    except Exception:
        return None

def required_stamp_for_intent(intent_data: dict) -> str:
    target_mode = intent_data.get("target_mode")
    domain = intent_data.get("domain")
    if target_mode == "knowledge" or domain == "knowledge":
        return "ADMIT"
    return "AUTHORIZED_EXECUTION"

def record_issued_intent(intent_data: dict) -> None:
    intent_id = intent_data.get("intent_id")
    if not intent_id:
        raise HTTPException(status_code=400, detail="Missing intent_id")
    if get_db_url():
        upsert_kosmos_intent(intent_data)
        return
    ISSUED_INTENTS[intent_id] = intent_data

def load_issued_intent(intent_id: str) -> Optional[dict]:
    if get_db_url():
        return get_kosmos_intent(intent_id)
    return ISSUED_INTENTS.get(intent_id)

def verify_intent_issued(intent_data: dict) -> None:
    def _normalize_id(value: Optional[object]) -> Optional[str]:
        if value is None:
            return None
        return str(value)

    intent_id = intent_data.get("intent_id")
    if not intent_id:
        raise HTTPException(status_code=401, detail="Unauthorized: Intent not issued by FORMA")

    issued = load_issued_intent(intent_id)
    if not issued:
        raise HTTPException(status_code=401, detail="Unauthorized: Intent not issued by FORMA")

    required_stamp = required_stamp_for_intent(intent_data)
    issued_stamp = issued.get("forma_stamp")
    if issued_stamp != required_stamp:
        raise HTTPException(status_code=403, detail="FORMA stamp mismatch")

    if issued.get("tenant_id") and intent_data.get("tenant_id") and _normalize_id(issued.get("tenant_id")) != _normalize_id(intent_data.get("tenant_id")):
        raise HTTPException(status_code=403, detail="FORMA tenant mismatch")
    if issued.get("session_id") and intent_data.get("session_id") and _normalize_id(issued.get("session_id")) != _normalize_id(intent_data.get("session_id")):
        raise HTTPException(status_code=403, detail="FORMA session mismatch")
    if issued.get("agent_id") and intent_data.get("agent_id") and _normalize_id(issued.get("agent_id")) != _normalize_id(intent_data.get("agent_id")):
        raise HTTPException(status_code=403, detail="FORMA agent mismatch")

    expires_at = issued.get("expires_at") or intent_data.get("expires_at")
    expires_dt = parse_iso(expires_at) if expires_at else None
    if expires_dt and expires_dt <= datetime.now(timezone.utc):
        raise HTTPException(status_code=403, detail="FORMA intent expired")


@app.post("/forma/issue")
async def forma_issue(request: Request):
    try:
        raw_body = await request.body()
        data = json.loads(raw_body)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    intent_data = data.get("intent", data)

    try:
        jsonschema.validate(instance=intent_data, schema=KOSMOS_SCHEMA)
    except jsonschema.exceptions.ValidationError as e:
        raise HTTPException(status_code=422, detail=f"Schema validation failed: {e.message}")

    stamp = intent_data.get("forma_stamp")
    required_stamp = required_stamp_for_intent(intent_data)
    if stamp not in ("ADMIT", "AUTHORIZED_EXECUTION"):
        raise HTTPException(status_code=422, detail="Invalid FORMA stamp")
    if stamp != required_stamp:
        raise HTTPException(status_code=422, detail="FORMA stamp does not match target mode")

    record_issued_intent(intent_data)
    return {"status": "issued", "intent_id": intent_data.get("intent_id"), "forma_stamp": stamp}


@app.post("/dispatch")
async def dispatch_intent(request: Request):
    try:
        raw_body = await request.body()
        data = json.loads(raw_body)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    intent_data = data.get("intent", data)
    agent_card = data.get("agent_card")
    capability_request = data.get("capability_request")

    return await dispatch_intent_common(intent_data, agent_card, capability_request)


@app.post("/hub_dispatch")
async def hub_dispatch(request: Request):
    try:
        raw_body = await request.body()
        data = json.loads(raw_body)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    intent_data = data.get("intent", data)
    agent_card = data.get("agent_card")
    capability_request = data.get("capability_request")
    return await dispatch_intent_common(intent_data, agent_card, capability_request)


async def dispatch_intent_common(intent_data: dict, agent_card: Optional[dict], capability_request: Optional[dict]):
    verify_intent_issued(intent_data)

    registry = load_registry()
    ranking = rank_candidates(intent_data, registry)
    target_skill = intent_data.get("target_skill", "AUTO")
    routing_decision = None
    if target_skill == "AUTO":
        routing_decision = functiongemma_select(intent_data, registry)
        selected_skill = routing_decision.get("selected_skill")
        confidence = routing_decision.get("confidence_score", 0.0)
        if selected_skill == "NULL_SET":
            raise HTTPException(status_code=501, detail="No candidates passed registry filter")
        if confidence < 0.85 or selected_skill == "ROUTING_REVIEW":
            fallback = fallback_selection_by_evidence(intent_data, registry)
            if fallback and fallback.get("confidence_score", 0.0) >= 0.85:
                routing_decision = {
                    **fallback,
                    "routing_logic": f"{routing_decision.get('routing_logic', '')}|fallback_evidence",
                }
                selected_skill = fallback["selected_skill"]
                confidence = fallback["confidence_score"]
            else:
                raise HTTPException(status_code=400, detail="Routing confidence below threshold")
        target_skill = selected_skill

    skill_manifest = next((s for s in registry if s.get("name") == target_skill), None)
    if not skill_manifest:
        raise HTTPException(
            status_code=404,
            detail=json.dumps(
                {"status": "error", "reason": "registry_miss", "message": f"Skill {target_skill} not found in registry"}
            ),
        )
    if get_db_url() and not skill_manifest.get("skill_id"):
        raise HTTPException(
            status_code=404,
            detail=json.dumps(
                {"status": "error", "reason": "registry_miss", "message": f"Skill {target_skill} not found in registry"}
            ),
        )

    # Step 6: Agent capability request (record + audit)
    dispatch_record = {
        "intent_id": intent_data.get("intent_id"),
        "tenant_id": intent_data.get("tenant_id"),
        "agent_id": intent_data.get("agent_id", "agent-unknown"),
        "requested_capability_class": (capability_request or {}).get("requested_capability_class", "skill"),
        "requested_scope": (capability_request or {}).get("requested_scope", {"domain": intent_data.get("domain")}),
        "reasoning_summary": (capability_request or {}).get("reasoning_summary", ""),
        "context_refs": (capability_request or {}).get("context_refs", []),
        "requires_secrets": bool(resolve_secret_scopes(skill_manifest)),
        "priority": int((capability_request or {}).get("priority", 5)),
    }

    dispatch_id = None
    if get_db_url():
        dispatch_id = record_dispatch_request(dispatch_record)
    else:
        dispatch_id = str(uuid.uuid4())
        append_audit_log("dispatch_requests", {**dispatch_record, "dispatch_id": dispatch_id})

    # Step 9: Execution lease assembly
    secret_scopes = resolve_secret_scopes(skill_manifest)
    if get_db_url():
        lease_id = issue_execution_lease(
            intent_id=intent_data["intent_id"],
            tenant_id=intent_data["tenant_id"],
            agent_id=intent_data.get("agent_id", "agent-unknown"),
            authorized_skills=[str(skill_manifest["skill_id"])],
            authorized_operations=["execute"],
            constraints={"max_timeout_seconds": intent_data.get("max_timeout_seconds", 60)},
            expires_at=intent_data.get("expires_at"),
        )
    else:
        lease_id = str(uuid.uuid4())

    lease_payload = {
        "lease_id": lease_id,
        "authorized_skills": [target_skill],
        "authorized_operations": ["execute"],
        "authorized_secret_scopes": secret_scopes,
        "constraints": {"max_timeout_seconds": intent_data.get("max_timeout_seconds", 60)},
    }

    append_audit_log(
        "capability_selections",
        {
            "dispatch_id": dispatch_id,
            "selected_skill": target_skill,
            "routing_decision": routing_decision or {},
            "ranking": ranking,
        },
    )
    append_audit_log(
        "lease_assemblies",
        {
            "dispatch_id": dispatch_id,
            "lease": lease_payload,
        },
    )

    return {
        "selected_skill": target_skill,
        "lease_id": lease_id,
        "dispatch_id": dispatch_id,
        "ranking": ranking,
        "routing_decision": routing_decision or {},
        "lease": lease_payload,
    }


@app.post("/telemetry")
async def telemetry_update(request: Request):
    try:
        raw_body = await request.body()
        data = json.loads(raw_body)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    intent_data = data.get("intent")
    ideal_tool_call = data.get("ideal_tool_call")
    confidence = data.get("confidence")

    if not intent_data or ideal_tool_call is None or confidence is None:
        raise HTTPException(status_code=400, detail="Missing intent, ideal_tool_call, or confidence")

    if FUNCTIONGEMMA_MODE != "lora":
        return {"status": "skipped", "reason": "FunctionGemma mode is not lora"}

    registry = load_registry()
    router = get_functiongemma_router()
    prompt = router.format_prompt(intent_data, registry)
    avg_loss = router.update_from_telemetry(prompt, ideal_tool_call, float(confidence))

    if avg_loss is None:
        return {"status": "skipped", "reason": "confidence_below_floor"}

    return {"status": "updated", "avg_loss": avg_loss}

@app.post("/execute")
async def execute_intent(request: Request):
    try:
        raw_body = await request.body()
        data = json.loads(raw_body)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    # The Handshake: HUB verifies the intent was issued by FORMA
    intent_data = data.get("intent", data)
    verify_intent_issued(intent_data)

    # Step 1.2: Schema Validation
    try:
        jsonschema.validate(instance=intent_data, schema=KOSMOS_SCHEMA)
    except jsonschema.exceptions.ValidationError as e:
        raise HTTPException(status_code=422, detail=f"Schema validation failed: {e.message}")

    target_skill = intent_data["target_skill"]
    payload = intent_data["execution_payload"]
    timeout = intent_data["max_timeout_seconds"]
    tenant_id = intent_data.get("tenant_id")
    agent_id = intent_data.get("agent_id", "agent-unknown")
    intent_id = intent_data.get("intent_id")
    lease_id = intent_data.get("lease_id")

    if get_db_url():
        if not tenant_id or not intent_id:
            raise HTTPException(status_code=400, detail="Missing tenant_id or intent_id for DB-backed execution")
        upsert_kosmos_intent(intent_data)

    # Step 1.2 & 2.1: Registry Enforcement
    registry = load_registry()

    # Step 2.2: Activate Semantic Routing (FunctionGemma v1.0)
    if target_skill == "AUTO":
        routing_decision = functiongemma_select(intent_data, registry)
        selected_skill = routing_decision.get("selected_skill")
        confidence = routing_decision.get("confidence_score", 0.0)

        if selected_skill == "NULL_SET":
            raise HTTPException(status_code=501, detail=json.dumps({"status": "error", "reason": "not_implemented", "message": "FunctionGemma Stage 1 returned no candidates."}))

        if confidence < 0.85 or selected_skill == "ROUTING_REVIEW":
            fallback = fallback_selection_by_evidence(intent_data, registry)
            if fallback and fallback.get("confidence_score", 0.0) >= 0.85:
                routing_decision = {
                    **fallback,
                    "routing_logic": f"{routing_decision.get('routing_logic', '')}|fallback_evidence",
                }
                selected_skill = fallback["selected_skill"]
                confidence = fallback["confidence_score"]
            else:
                raise HTTPException(status_code=400, detail=json.dumps({"status": "error", "reason": "routing_failure", "message": "FunctionGemma confidence below 0.85. ROUTING_REVIEW triggered."}))

        target_skill = selected_skill

    # Map to skill manifest & ID
    skill_manifest = next((s for s in registry if s.get("name") == target_skill), None)

    if not skill_manifest:
        raise HTTPException(status_code=404, detail=json.dumps({"status": "error", "reason": "registry_miss", "message": f"Skill {target_skill} not found in registry"}))

    # Lease enforcement (DB-backed)
    if get_db_url():
        if not lease_id:
            lease_id = issue_execution_lease(
                intent_id=intent_id,
                tenant_id=tenant_id,
                agent_id=agent_id,
                authorized_skills=[str(skill_manifest.get("skill_id"))],
                authorized_operations=["execute"],
                constraints={"max_timeout_seconds": timeout},
                expires_at=intent_data.get("expires_at"),
            )

        lease = get_execution_lease(lease_id)
        if not lease:
            raise HTTPException(status_code=403, detail="Execution lease not found")

        if lease.get("status") not in ("issued", "active"):
            raise HTTPException(status_code=403, detail="Execution lease is not active")

        lease_expires = parse_iso(lease.get("expires_at") if isinstance(lease.get("expires_at"), str) else str(lease.get("expires_at")) if lease.get("expires_at") else None)
        if lease_expires and lease_expires <= datetime.now(timezone.utc):
            raise HTTPException(status_code=403, detail="Execution lease has expired")

        authorized_skills = lease.get("authorized_skills") or []
        if str(skill_manifest.get("skill_id")) not in authorized_skills:
            raise HTTPException(status_code=403, detail="Execution lease does not authorize this skill")

    # Stage 4: Post-Inference Verification
    domain = intent_data.get("domain")
    if domain:
        manifest_domains = skill_manifest.get("domain", [])
        if isinstance(manifest_domains, str): manifest_domains = [manifest_domains]
        if not any(d.lower() == domain.lower() for d in manifest_domains):
            raise HTTPException(status_code=403, detail=json.dumps({"status": "error", "reason": "domain_mismatch", "message": "Post-Inference Verification failed: Intent domain does not match manifest domain."}))

    # Step 1.2 & Testing: Bounded Parameter Check (Invariant 9)
    execution_policy = skill_manifest.get("execution_policy", {})
    forbidden_flags = execution_policy.get("forbidden_flags", [])
    payload_str = json.dumps(payload)
    for flag in forbidden_flags:
        if flag in payload_str:
             raise HTTPException(status_code=403, detail=json.dumps({"status": "error", "reason": "policy_violation", "message": f"Forbidden flag '{flag}' detected in payload"}))

    # Step 2.3: Implement the Librarian Telemetry Loop (Refinement v1.1)
    def librarian_update_manifest(
            skill_name: str,
            outcome_status: str,
            drift_event: Optional[str] = None,
            unstable_fact: Optional[str] = None,
            latency: Optional[dict] = None,
            resource_usage: Optional[dict] = None,
            exit_code: int = 0,
            nomen_id: str = "unknown",
            run_id: Optional[str] = None,
        ):
        import datetime
        filepath = os.path.join(REGISTRY_DIR, f"{skill_name}.md")
        lockpath = f"{filepath}.lock"
        if get_db_url():
            tenant_id = intent_data.get("tenant_id") or DEFAULT_TENANT_ID
            if not tenant_id:
                print("[Librarian] tenant_id missing; skipping evidence write.")
                return

            duration_ms = (latency or {}).get("proc_ms", 0)
            schema_match = outcome_status == "success"
            policy_violation = outcome_status == "policy_violation"
            drift_flags = [drift_event] if drift_event else []

            try:
                skill_manifest = next((s for s in registry if s.get("name") == skill_name), None)
                if not skill_manifest or not skill_manifest.get("skill_id"):
                    print(f"[Librarian] Skill '{skill_name}' not found in registry for evidence write.")
                    return

                record_skill_evidence(
                    skill_id=str(skill_manifest["skill_id"]),
                    tenant_id=tenant_id,
                    success=outcome_status == "success",
                    duration_ms=duration_ms,
                    schema_match=schema_match,
                    policy_violation=policy_violation,
                    drift_flags=drift_flags,
                    run_id=run_id,
                    environment_scope=DEFAULT_ENV_SCOPE,
                )
            except Exception as e:
                print(f"[Librarian] Failed to write registry evidence: {e}")
            return

        if not os.path.exists(filepath):
            return

        lock = FileLock(lockpath, timeout=5)
        try:
            with lock:
                with open(filepath, 'r') as f:
                    content = f.read()

                parts = content.split('---', 2)
                if len(parts) < 3: return

                frontmatter = yaml.safe_load(parts[1])

                # Initialize blocks if missing
                if "observation_metadata" not in frontmatter: frontmatter["observation_metadata"] = {}
                if "evidence_log" not in frontmatter: frontmatter["evidence_log"] = {}
                if "counters" not in frontmatter["evidence_log"]: frontmatter["evidence_log"]["counters"] = {}

                meta = frontmatter["observation_metadata"]
                log = frontmatter["evidence_log"]
                counters = log["counters"]

                # Mutate Observation Metadata
                meta["last_verified_at"] = datetime.datetime.utcnow().isoformat() + "Z"

                if drift_event:
                    if "drift_flags" not in meta: meta["drift_flags"] = []
                    if drift_event not in meta["drift_flags"]:
                        meta["drift_flags"].append(drift_event)

                if unstable_fact:
                    if "unstable_facts" not in meta: meta["unstable_facts"] = []
                    if unstable_fact not in meta["unstable_facts"]:
                        meta["unstable_facts"].append(unstable_fact)

                # Mutate Evidence Log (Rolling History for Failure Calc)
                if "rolling_history" not in log: log["rolling_history"] = []
                log["rolling_history"].append(outcome_status)
                if len(log["rolling_history"]) > 20:
                    log["rolling_history"].pop(0)

                failure_count = sum(1 for status in log["rolling_history"] if status != "success")
                failure_rate = failure_count / len(log["rolling_history"]) if len(log["rolling_history"]) > 0 else 0.0

                if failure_rate > 0.15:
                    meta["recommendation"] = "review" # or restrict
                elif not drift_event:
                    meta["recommendation"] = "trusted"

                # Standard counters
                counters["total_runs"] = counters.get("total_runs", 0) + 1
                if outcome_status == "success":
                    counters["total_successes"] = counters.get("total_successes", 0) + 1
                else:
                    counters["total_failures"] = counters.get("total_failures", 0) + 1

                if drift_event == "output_schema_drift":
                    counters["schema_failures"] = counters.get("schema_failures", 0) + 1
                    counters["manifest_drift_events"] = counters.get("manifest_drift_events", 0) + 1

                # Expanded Telemetry Payload
                log["last_run"] = {
                    "latency_breakdown": latency or {"thaw_ms": 0, "proc_ms": 0, "freeze_ms": 0},
                    "resource_usage": resource_usage or {"peak_memory_mb": 0},
                    "exit_code": exit_code,
                    "nomen_id": nomen_id,
                    "timestamp": meta["last_verified_at"],
                    "status": outcome_status
                }

                # Write back atomically
                new_yaml = yaml.dump(frontmatter, sort_keys=False, default_flow_style=False)
                with open(filepath, 'w') as f:
                    f.write("---\n" + new_yaml + "---" + parts[2])

        except Timeout:
            print(f"Librarian failed to acquire lock for {skill_name}")
        except Exception as e:
            print(f"Librarian failed to update manifest: {e}")

    # Execution Interception
    async def run_subprocess():
        thaw_start = time.time()

        thaw_ms = int((time.time() - thaw_start) * 1000)
        proc_start = time.time()

        # Real Execution using the manifest's tooling contract
        tooling = skill_manifest.get("tooling", {})
        cmd = tooling.get("command", "python")
        # Simplified args mapping: replace "{{execution_payload_json}}" with actual payload
        args = []
        for arg in tooling.get("args_template", []):
            if arg == "{{execution_payload_json}}":
                args.append(json.dumps(payload))
            else:
                args.append(arg)

        # Set the working directory to hub so it can resolve tools modules
        proc = await asyncio.create_subprocess_exec(
            cmd, *args,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            cwd=BASE_DIR
        )

        # Capture Peak Memory via psutil
        peak_memory_mb = 0
        try:
            p = psutil.Process(proc.pid)
            mem_info = p.memory_info()
            peak_memory_mb = round(mem_info.rss / (1024 * 1024), 2)
        except psutil.NoSuchProcess:
            pass

        stdout, stderr = await proc.communicate()
        proc_ms = int((time.time() - proc_start) * 1000)
        freeze_start = time.time()

        try:
            output_data = json.loads(stdout.decode().strip())
        except Exception:
            output_data = {"status": "failure", "result": {"raw": stdout.decode()}}

        exit_code = proc.returncode

        # Step 2.3: Validate Output Schema to detect drift
        contracts = skill_manifest.get("contracts", {})
        output_schema = contracts.get("output_schema")

        drift_event = None
        unstable_fact = None
        status = output_data.get("status", "failure")

        if output_schema:
            try:
                jsonschema.validate(instance=output_data, schema=output_schema)
            except jsonschema.exceptions.ValidationError as e:
                drift_event = "output_schema_drift"
                status = "failure"
                output_data = {"status": "error", "reason": "output_schema_drift", "message": f"Subprocess output violated schema: {e.message}"}

        # Signal Extraction for Retraining (Unstable Facts)
        raw_out = stdout.decode().lower()
        if "rate limit" in raw_out or "429" in raw_out:
            unstable_fact = "rate_limit_encountered"
        elif "connection timeout" in raw_out:
            unstable_fact = "transient_network_error"

        freeze_ms = int((time.time() - freeze_start) * 1000)

        # Step 2.3: Telemetry Write-Back
        latency = {"thaw_ms": thaw_ms, "proc_ms": proc_ms, "freeze_ms": freeze_ms}
        resource_usage = {"peak_memory_mb": peak_memory_mb}
        nomen_id = intent_data.get("nomen_id", "unknown")

        librarian_update_manifest(target_skill, status, drift_event, unstable_fact, latency, resource_usage, exit_code, nomen_id, run_id=run_id)

        return output_data

    try:
        run_id = None
        if get_db_url() and lease_id:
            run_id = create_execution_run(lease_id, intent_id, tenant_id, agent_id)

        # Enforce timeout natively
        result = await asyncio.wait_for(run_subprocess(), timeout=timeout)
        if result.get("status") == "error" and result.get("reason") == "output_schema_drift":
            if run_id:
                finish_execution_run(run_id, "failed", 0, False, "output_schema_drift", result.get("message"))
            record_agent_experience(intent_data, target_skill, "failure", run_id)
            raise HTTPException(status_code=502, detail=json.dumps(result))

        if run_id:
            finish_execution_run(run_id, "completed", 0, True)

        outcome = "success" if result.get("status") == "success" else "partial"
        record_agent_experience(intent_data, target_skill, outcome, run_id)
        return result
    except asyncio.TimeoutError:
        nomen_id = intent_data.get("nomen_id", "unknown")
        librarian_update_manifest(target_skill, "timeout", drift_event="timeout_observed", unstable_fact="execution_timed_out", exit_code=-1, nomen_id=nomen_id, run_id=run_id)
        if get_db_url() and lease_id:
            run_id = create_execution_run(lease_id, intent_id, tenant_id, agent_id)
            finish_execution_run(run_id, "timeout", 0, False, "timeout", "Execution exceeded max_timeout_seconds")
            record_agent_experience(intent_data, target_skill, "failure", run_id)
        else:
            record_agent_experience(intent_data, target_skill, "failure", None)
        raise HTTPException(status_code=408, detail=json.dumps({"status": "error", "reason": "TIMEOUT", "message": "Execution exceeded max_timeout_seconds and was killed."}))

@app.get("/audit")
async def audit_query(request: Request):
    """Query audit logs. Accepts ?log=<name>&limit=<n> query params."""
    log_name = request.query_params.get("log", "capability_selections")
    limit = int(request.query_params.get("limit", "50"))

    filepath = os.path.join(AUDIT_DIR, f"{log_name}.jsonl")
    if not os.path.exists(filepath):
        return {"log": log_name, "entries": [], "total": 0}

    entries = []
    with open(filepath, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                try:
                    entries.append(json.loads(line))
                except json.JSONDecodeError:
                    continue

    # Return most recent entries first
    entries.reverse()
    return {
        "log": log_name,
        "entries": entries[:limit],
        "total": len(entries),
    }


@app.get("/audit/drift")
async def audit_drift():
    """Analyze all registry skills for drift and return a health report."""
    from librarian import analyze_registry_drift

    registry = load_registry()
    report = analyze_registry_drift(registry)
    return report


@app.post("/audit/annotation")
async def audit_annotation(request: Request):
    """Write a CapabilityAnnotation record to the audit log (and DB if available)."""
    try:
        raw_body = await request.body()
        data = json.loads(raw_body)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    data["recorded_at"] = datetime.now(timezone.utc).isoformat()
    append_audit_log("capability_annotations", data)

    if get_db_url():
        try:
            from registry_db import get_connection
            import uuid as _uuid
            with get_connection() as conn:
                with conn.cursor() as cur:
                    cur.execute("""
                        INSERT INTO registry.capability_annotations (
                            annotation_id, capability_type, capability_ref,
                            annotation_type, recommendation, confidence,
                            notes, drift_flags, last_verified_at, written_by
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """, (
                        str(_uuid.uuid4()),
                        data.get("capability_type", "skill"),
                        data.get("capability_ref"),
                        data.get("annotation_type", "execution_outcome"),
                        data.get("recommendation"),
                        data.get("confidence"),
                        data.get("notes"),
                        json.dumps(data.get("drift_flags", [])),
                        data.get("last_verified_at"),
                        data.get("written_by", "unknown"),
                    ))
                conn.commit()
        except Exception as e:
            append_audit_log("annotation_errors", {"error": str(e), "data": data})

    return {"status": "recorded"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)
