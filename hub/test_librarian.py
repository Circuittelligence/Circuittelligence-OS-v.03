"""Tests for hub/librarian.py — drift detection and capability annotation."""
import pytest
from librarian import analyze_skill_drift, analyze_registry_drift, build_capability_annotation


class TestAnalyzeSkillDrift:
    def test_healthy_skill(self):
        manifest = {
            "name": "good_skill",
            "evidence_log": {
                "counters": {"total_runs": 100, "total_successes": 99, "schema_failures": 0},
                "rolling_history": ["success"] * 20,
            },
        }
        report = analyze_skill_drift(manifest)
        assert report["recommendation"] == "trusted"
        assert report["drift_flags"] == []
        assert report["success_rate"] > 0.95

    def test_degraded_success_rate(self):
        manifest = {
            "name": "bad_skill",
            "evidence_log": {
                "counters": {"total_runs": 20, "total_successes": 10, "schema_failures": 0},
                "rolling_history": ["success", "failure"] * 10,
            },
        }
        report = analyze_skill_drift(manifest)
        assert "success_rate_degraded" in report["drift_flags"]
        assert report["recommendation"] != "trusted"

    def test_schema_drift(self):
        manifest = {
            "name": "drifty_skill",
            "evidence_log": {
                "counters": {"total_runs": 20, "total_successes": 18, "schema_failures": 5},
            },
        }
        report = analyze_skill_drift(manifest)
        assert "schema_match_degraded" in report["drift_flags"]

    def test_timeout_elevated(self):
        manifest = {
            "name": "slow_skill",
            "evidence_log": {"counters": {"total_runs": 10, "total_successes": 10}},
            "observation_metadata": {"timeout_rate": 0.25},
        }
        report = analyze_skill_drift(manifest)
        assert "timeout_rate_elevated" in report["drift_flags"]

    def test_failure_streak_detected(self):
        manifest = {
            "name": "streak_skill",
            "evidence_log": {
                "counters": {"total_runs": 10, "total_successes": 7, "schema_failures": 0},
                "rolling_history": ["success"] * 7 + ["failure"] * 3,
            },
        }
        report = analyze_skill_drift(manifest)
        assert any("streak" in f for f in report["drift_flags"])
        assert report["max_failure_streak"] == 3

    def test_restrict_recommendation_on_bad_streak(self):
        manifest = {
            "name": "broken_skill",
            "evidence_log": {
                "counters": {"total_runs": 10, "total_successes": 5, "schema_failures": 0},
                "rolling_history": ["success"] * 5 + ["failure"] * 5,
            },
        }
        report = analyze_skill_drift(manifest)
        assert report["recommendation"] in ("restrict", "review")

    def test_no_runs_is_trusted(self):
        manifest = {"name": "new_skill", "evidence_log": {"counters": {}}}
        report = analyze_skill_drift(manifest)
        assert report["recommendation"] == "trusted"

    def test_existing_drift_flags_preserved(self):
        manifest = {
            "name": "flagged_skill",
            "evidence_log": {"counters": {"total_runs": 10, "total_successes": 10}},
            "observation_metadata": {"drift_flags": ["legacy_flag"]},
        }
        report = analyze_skill_drift(manifest)
        assert "legacy_flag" in report["drift_flags"]


class TestAnalyzeRegistryDrift:
    def test_all_healthy(self):
        registry = [
            {"name": "a", "evidence_log": {"counters": {"total_runs": 50, "total_successes": 50}}},
            {"name": "b", "evidence_log": {"counters": {"total_runs": 50, "total_successes": 50}}},
        ]
        report = analyze_registry_drift(registry)
        assert report["overall_health"] == "healthy"
        assert report["healthy"] == 2
        assert report["flagged_skills"] == []

    def test_degraded_registry(self):
        registry = [
            {"name": "ok", "evidence_log": {"counters": {"total_runs": 50, "total_successes": 50}}},
            {
                "name": "bad",
                "evidence_log": {
                    "counters": {"total_runs": 20, "total_successes": 5},
                    "rolling_history": ["success"] * 5 + ["failure"] * 15,
                },
            },
        ]
        report = analyze_registry_drift(registry)
        assert report["overall_health"] in ("degraded", "warning")
        assert len(report["flagged_skills"]) >= 1

    def test_empty_registry(self):
        report = analyze_registry_drift([])
        assert report["overall_health"] == "healthy"
        assert report["total_skills"] == 0

    def test_skips_nameless(self):
        report = analyze_registry_drift([{"evidence_log": {}}])
        assert report["total_skills"] == 0


class TestBuildCapabilityAnnotation:
    def test_builds_annotation(self):
        drift_report = {
            "skill_name": "test_skill",
            "success_rate": 0.95,
            "schema_match_rate": 1.0,
            "timeout_rate": 0.0,
            "max_failure_streak": 0,
            "drift_flags": [],
            "recommendation": "trusted",
            "recent_failure_rate": 0.0,
        }
        annotation = build_capability_annotation("test_skill", drift_report)
        assert annotation["capability_type"] == "skill"
        assert annotation["capability_ref"] == "test_skill"
        assert annotation["recommendation"] == "trusted"
        assert annotation["written_by"] == "librarian"
        assert annotation["confidence"] == 1.0

    def test_annotation_for_degraded_skill(self):
        drift_report = {
            "skill_name": "bad_skill",
            "success_rate": 0.5,
            "schema_match_rate": 0.7,
            "timeout_rate": 0.1,
            "max_failure_streak": 3,
            "drift_flags": ["success_rate_degraded", "schema_match_degraded"],
            "recommendation": "review",
            "recent_failure_rate": 0.4,
        }
        annotation = build_capability_annotation("bad_skill", drift_report)
        assert annotation["recommendation"] == "review"
        assert annotation["confidence"] == 0.6
        assert len(annotation["drift_flags"]) == 2
