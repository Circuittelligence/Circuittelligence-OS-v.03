"""
Librarian — Drift Detection and Capability Annotation Module

Analyzes execution evidence patterns across runs to detect:
1. Success rate degradation (skill reliability declining)
2. Schema match degradation (output structure drifting)
3. Timeout rate spikes (latency instability)
4. Rolling failure streaks

Used by the GET /audit/drift endpoint and the Librarian telemetry loop.
"""
import json
import os
from typing import Any, Dict, List, Optional

EVIDENCE_WINDOW = 20  # rolling window for drift detection
SUCCESS_RATE_THRESHOLD = 0.85  # below this = flagged
SCHEMA_MATCH_THRESHOLD = 0.90
TIMEOUT_RATE_THRESHOLD = 0.10
FAILURE_STREAK_THRESHOLD = 3


def analyze_skill_drift(manifest: dict) -> Dict[str, Any]:
    """Analyze a single skill manifest for drift signals.

    Returns a drift report with flags, scores, and recommendation.
    """
    name = manifest.get("name", "unknown")
    counters = (manifest.get("evidence_log") or {}).get("counters", {})
    observation = manifest.get("observation_metadata") or {}

    total_runs = float(counters.get("total_runs", 0) or 0)
    total_successes = float(counters.get("total_successes", 0) or 0)
    schema_failures = float(counters.get("schema_failures", 0) or 0)

    success_rate = (total_successes / total_runs) if total_runs > 0 else 1.0
    schema_match_rate = (1.0 - (schema_failures / total_runs)) if total_runs > 0 else 1.0
    timeout_rate = float(observation.get("timeout_rate", 0.0) or 0.0)

    rolling_history = (manifest.get("evidence_log") or {}).get("rolling_history", [])
    recent_failures = sum(1 for s in rolling_history[-EVIDENCE_WINDOW:] if s != "success")
    recent_total = len(rolling_history[-EVIDENCE_WINDOW:])
    recent_failure_rate = (recent_failures / recent_total) if recent_total > 0 else 0.0

    # Detect failure streaks
    streak = 0
    max_streak = 0
    for status in reversed(rolling_history):
        if status != "success":
            streak += 1
            max_streak = max(max_streak, streak)
        else:
            break

    drift_flags: List[str] = list(observation.get("drift_flags") or [])
    new_flags: List[str] = []

    if success_rate < SUCCESS_RATE_THRESHOLD and total_runs >= 5:
        new_flags.append("success_rate_degraded")
    if schema_match_rate < SCHEMA_MATCH_THRESHOLD and total_runs >= 5:
        new_flags.append("schema_match_degraded")
    if timeout_rate > TIMEOUT_RATE_THRESHOLD:
        new_flags.append("timeout_rate_elevated")
    if max_streak >= FAILURE_STREAK_THRESHOLD:
        new_flags.append(f"failure_streak_{max_streak}")
    if recent_failure_rate > 0.3 and recent_total >= 5:
        new_flags.append("recent_failure_spike")

    all_flags = list(set(drift_flags + new_flags))

    if not all_flags:
        recommendation = "trusted"
    elif any("streak" in f for f in all_flags) or recent_failure_rate > 0.5:
        recommendation = "restrict"
    elif len(all_flags) >= 2:
        recommendation = "review"
    else:
        recommendation = "monitor"

    return {
        "skill_name": name,
        "total_runs": int(total_runs),
        "success_rate": round(success_rate, 4),
        "schema_match_rate": round(schema_match_rate, 4),
        "timeout_rate": round(timeout_rate, 4),
        "recent_failure_rate": round(recent_failure_rate, 4),
        "max_failure_streak": max_streak,
        "drift_flags": all_flags,
        "new_drift_flags": new_flags,
        "recommendation": recommendation,
    }


def analyze_registry_drift(registry: List[dict]) -> Dict[str, Any]:
    """Analyze all skills in the registry for drift.

    Returns a summary with per-skill reports and overall health.
    """
    reports = []
    flagged = []
    for manifest in registry:
        if not manifest.get("name"):
            continue
        report = analyze_skill_drift(manifest)
        reports.append(report)
        if report["recommendation"] != "trusted":
            flagged.append(report)

    total_skills = len(reports)
    healthy = sum(1 for r in reports if r["recommendation"] == "trusted")
    monitoring = sum(1 for r in reports if r["recommendation"] == "monitor")
    review = sum(1 for r in reports if r["recommendation"] == "review")
    restricted = sum(1 for r in reports if r["recommendation"] == "restrict")

    if restricted > 0:
        overall = "degraded"
    elif review > 0:
        overall = "warning"
    elif monitoring > 0:
        overall = "nominal_with_monitors"
    else:
        overall = "healthy"

    return {
        "overall_health": overall,
        "total_skills": total_skills,
        "healthy": healthy,
        "monitoring": monitoring,
        "review": review,
        "restricted": restricted,
        "flagged_skills": flagged,
        "all_reports": reports,
    }


def build_capability_annotation(
    skill_name: str,
    drift_report: Dict[str, Any],
    written_by: str = "librarian",
) -> Dict[str, Any]:
    """Build a CapabilityAnnotation record from a drift report."""
    from datetime import datetime, timezone

    return {
        "capability_type": "skill",
        "capability_ref": skill_name,
        "annotation_type": "drift_analysis",
        "recommendation": drift_report["recommendation"],
        "confidence": 1.0 - drift_report.get("recent_failure_rate", 0.0),
        "notes": (
            f"success_rate={drift_report['success_rate']}, "
            f"schema_match={drift_report['schema_match_rate']}, "
            f"timeout_rate={drift_report['timeout_rate']}, "
            f"streak={drift_report['max_failure_streak']}"
        ),
        "drift_flags": drift_report.get("drift_flags", []),
        "last_verified_at": datetime.now(timezone.utc).isoformat(),
        "written_by": written_by,
    }
