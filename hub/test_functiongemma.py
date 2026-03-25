"""
Tests for FunctionGemma / Librarian — the actual routing, evidence scoring,
domain inference, fallback selection, and confidence combination logic.

These test the real Python functions, not TypeScript wrappers.
"""
import sys
import os
import json
import pytest
from unittest.mock import patch, MagicMock
from datetime import datetime, timezone, timedelta

# Add hub to path so imports resolve
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# We must mock torch/transformers/peft before importing main,
# because FunctionGemmaRouter tries to load a real model.
sys.modules["torch"] = MagicMock()
sys.modules["transformers"] = MagicMock()
sys.modules["peft"] = MagicMock()
sys.modules["psutil"] = MagicMock()
sys.modules["filelock"] = MagicMock()
sys.modules["jsonschema"] = MagicMock()

# Mock registry_db so main.py doesn't need a real DB
mock_registry_db = MagicMock()
mock_registry_db.get_db_url = MagicMock(return_value=None)
mock_registry_db.load_registry_from_db = MagicMock(return_value=[])
mock_registry_db.record_skill_evidence = MagicMock()
mock_registry_db.issue_execution_lease = MagicMock(return_value="lease-test")
mock_registry_db.get_execution_lease = MagicMock(return_value=None)
mock_registry_db.upsert_kosmos_intent = MagicMock()
mock_registry_db.get_kosmos_intent = MagicMock(return_value=None)
mock_registry_db.create_execution_run = MagicMock(return_value="run-test")
mock_registry_db.finish_execution_run = MagicMock()
mock_registry_db.record_dispatch_request = MagicMock(return_value="dispatch-test")
mock_registry_db.upsert_experience_node = MagicMock()
sys.modules["registry_db"] = mock_registry_db

# Mock the KOSMOS schema file read
_schema = {
    "type": "object",
    "properties": {"intent_id": {"type": "string"}},
}
with patch("builtins.open", MagicMock(return_value=MagicMock(
    __enter__=lambda s: MagicMock(read=lambda: json.dumps(_schema)),
    __exit__=lambda *a: None,
))):
    import main


# ─── compute_evidence_score ───

class TestComputeEvidenceScore:
    def test_empty_manifest_returns_half(self):
        assert main.compute_evidence_score({}) == 0.5
        assert main.compute_evidence_score(None) == 0.5

    def test_perfect_record(self):
        manifest = {
            "evidence_log": {
                "counters": {"total_runs": 100, "total_successes": 100, "schema_failures": 0}
            }
        }
        score = main.compute_evidence_score(manifest)
        assert score == 1.0

    def test_all_failures(self):
        manifest = {
            "evidence_log": {
                "counters": {"total_runs": 100, "total_successes": 0, "schema_failures": 100}
            }
        }
        score = main.compute_evidence_score(manifest)
        assert score == 0.0

    def test_mixed_record(self):
        manifest = {
            "evidence_log": {
                "counters": {"total_runs": 10, "total_successes": 7, "schema_failures": 1}
            }
        }
        score = main.compute_evidence_score(manifest)
        assert 0.5 < score < 1.0

    def test_drift_flags_penalize(self):
        base = {
            "evidence_log": {"counters": {"total_runs": 10, "total_successes": 10}},
        }
        clean_score = main.compute_evidence_score(base)

        drifted = {
            **base,
            "observation_metadata": {
                "drift_flags": ["schema_drift", "timeout_drift", "api_change", "output_mismatch"]
            },
        }
        drifted_score = main.compute_evidence_score(drifted)
        assert drifted_score < clean_score

    def test_timeout_rate_reduces_score(self):
        base = {
            "evidence_log": {"counters": {"total_runs": 10, "total_successes": 10}},
        }
        clean_score = main.compute_evidence_score(base)

        timed_out = {
            **base,
            "observation_metadata": {"timeout_rate": 0.5},
        }
        timeout_score = main.compute_evidence_score(timed_out)
        assert timeout_score < clean_score

    def test_score_never_exceeds_bounds(self):
        manifest = {
            "evidence_log": {"counters": {"total_runs": 1000, "total_successes": 1000}},
            "observation_metadata": {"output_schema_match_rate": 1.5},  # invalid, should clamp
        }
        score = main.compute_evidence_score(manifest)
        assert 0.0 <= score <= 1.0


# ─── combine_confidence ───

class TestCombineConfidence:
    def test_equal_weights(self):
        # 0.7 * 0.8 + 0.3 * 0.8 = 0.8
        assert main.combine_confidence(0.8, 0.8) == 0.8

    def test_evidence_weighted_more(self):
        # evidence_score weighted at 0.7, semantic at 0.3
        result = main.combine_confidence(1.0, 0.0)
        assert result == 0.3  # 0.7*0 + 0.3*1 = 0.3

    def test_clamps_inputs(self):
        result = main.combine_confidence(5.0, -1.0)
        assert 0.0 <= result <= 1.0

    def test_both_zero(self):
        assert main.combine_confidence(0.0, 0.0) == 0.0

    def test_both_one(self):
        assert main.combine_confidence(1.0, 1.0) == 1.0


# ─── infer_routing_domain ───

class TestInferRoutingDomain:
    def test_system_domain_from_paths(self):
        intent = {"requested_outcome": "Read /var/log/syslog"}
        assert main.infer_routing_domain(intent) == "system"

    def test_data_domain_from_sql(self):
        intent = {"requested_outcome": "Run SELECT * FROM users WHERE active = true"}
        assert main.infer_routing_domain(intent) == "data"

    def test_coding_domain_from_git(self):
        intent = {"requested_outcome": "Create a git commit with the changes"}
        assert main.infer_routing_domain(intent) == "coding"

    def test_none_when_ambiguous(self):
        intent = {"requested_outcome": "Do something cool"}
        assert main.infer_routing_domain(intent) is None

    def test_reads_execution_payload(self):
        intent = {
            "requested_outcome": "process data",
            "execution_payload": {"raw_text": "git branch list"},
        }
        assert main.infer_routing_domain(intent) == "coding"


# ─── rank_candidates ───

class TestRankCandidates:
    def test_ranks_by_success_rate(self):
        registry = [
            {"name": "good_skill", "domain": ["coding"], "evidence_log": {"counters": {"total_runs": 10, "total_successes": 9}}},
            {"name": "bad_skill", "domain": ["coding"], "evidence_log": {"counters": {"total_runs": 10, "total_successes": 2}}},
        ]
        ranked = main.rank_candidates({"domain": "coding"}, registry)
        assert ranked[0]["name"] == "good_skill"
        assert ranked[1]["name"] == "bad_skill"
        assert ranked[0]["score"] > ranked[1]["score"]

    def test_domain_match_bonus(self):
        registry = [
            {"name": "system_skill", "domain": ["system"], "evidence_log": {"counters": {"total_runs": 10, "total_successes": 5}}},
            {"name": "coding_skill", "domain": ["coding"], "evidence_log": {"counters": {"total_runs": 10, "total_successes": 5}}},
        ]
        ranked = main.rank_candidates({"domain": "coding"}, registry)
        coding = next(r for r in ranked if r["name"] == "coding_skill")
        system = next(r for r in ranked if r["name"] == "system_skill")
        assert coding["domain_match"] is True
        assert system["domain_match"] is False
        assert coding["score"] > system["score"]

    def test_no_evidence_defaults_half(self):
        registry = [{"name": "new_skill", "domain": ["coding"]}]
        ranked = main.rank_candidates({"domain": "coding"}, registry)
        assert ranked[0]["success_rate"] == 0.5

    def test_skips_nameless_skills(self):
        registry = [{"domain": ["coding"]}, {"name": "real", "domain": ["coding"]}]
        ranked = main.rank_candidates({}, registry)
        assert len(ranked) == 1
        assert ranked[0]["name"] == "real"


# ─── preselect_by_evidence ───

class TestPreselectByEvidence:
    def test_preselects_high_confidence_skill(self):
        registry = [
            {"name": "dominant", "domain": ["coding"], "evidence_log": {"counters": {"total_runs": 100, "total_successes": 98}}},
            {"name": "weak", "domain": ["coding"], "evidence_log": {"counters": {"total_runs": 100, "total_successes": 50}}},
        ]
        result = main.preselect_by_evidence({"domain": "coding"}, registry)
        assert result is not None
        assert result["selected_skill"] == "dominant"
        assert result["routing_logic"] == "evidence_preselect"

    def test_no_preselect_when_close_scores(self):
        registry = [
            {"name": "a", "domain": ["coding"], "evidence_log": {"counters": {"total_runs": 100, "total_successes": 90}}},
            {"name": "b", "domain": ["coding"], "evidence_log": {"counters": {"total_runs": 100, "total_successes": 88}}},
        ]
        result = main.preselect_by_evidence({"domain": "coding"}, registry)
        # Scores too close (< 0.15 gap), should not preselect
        assert result is None

    def test_no_preselect_below_threshold(self):
        registry = [
            {"name": "mediocre", "domain": ["coding"], "evidence_log": {"counters": {"total_runs": 10, "total_successes": 5}}},
        ]
        result = main.preselect_by_evidence({"domain": "coding"}, registry)
        # Score ~0.5, below 0.9 threshold
        assert result is None


# ─── fallback_selection_by_evidence ───

class TestFallbackSelectionByEvidence:
    def test_selects_best_in_domain(self):
        registry = [
            {"name": "good", "domain": ["coding"], "evidence_log": {"counters": {"total_runs": 10, "total_successes": 9}}},
            {"name": "bad", "domain": ["coding"], "evidence_log": {"counters": {"total_runs": 10, "total_successes": 1}}},
        ]
        result = main.fallback_selection_by_evidence({"domain": "coding"}, registry)
        assert result is not None
        assert result["selected_skill"] == "good"
        assert result["routing_logic"] == "evidence_fallback"

    def test_falls_back_to_all_skills_when_no_domain_match(self):
        registry = [
            {"name": "only_one", "domain": ["system"], "evidence_log": {"counters": {"total_runs": 10, "total_successes": 8}}},
        ]
        result = main.fallback_selection_by_evidence({"domain": "coding"}, registry)
        assert result is not None
        assert result["selected_skill"] == "only_one"

    def test_returns_none_when_empty(self):
        result = main.fallback_selection_by_evidence({"domain": "coding"}, [])
        assert result is None


# ─── FunctionGemmaRouter internal methods ───

class TestFunctionGemmaRouterInternals:
    """Test the deterministic parts of FunctionGemmaRouter that don't need the model."""

    def test_extract_json_candidates_single(self):
        from functiongemma_router import FunctionGemmaRouter
        # We can't instantiate the real router (needs model), so test the static method
        # by calling it on a mock instance
        router = MagicMock(spec=FunctionGemmaRouter)
        raw = '{"selected_skill": "repo_read", "semantic_fit": 0.9, "rationale": "matches"}'
        result = FunctionGemmaRouter._extract_json_candidates(router, raw)
        assert len(result) == 1
        assert result[0]["selected_skill"] == "repo_read"

    def test_extract_json_candidates_multiple(self):
        from functiongemma_router import FunctionGemmaRouter
        router = MagicMock(spec=FunctionGemmaRouter)
        raw = 'Here are options: {"selected_skill": "a", "semantic_fit": 0.8} and {"selected_skill": "b", "semantic_fit": 0.6}'
        result = FunctionGemmaRouter._extract_json_candidates(router, raw)
        assert len(result) == 2

    def test_extract_json_candidates_garbage(self):
        from functiongemma_router import FunctionGemmaRouter
        router = MagicMock(spec=FunctionGemmaRouter)
        raw = "No JSON here at all"
        result = FunctionGemmaRouter._extract_json_candidates(router, raw)
        assert len(result) == 0

    def test_extract_json_candidates_malformed(self):
        from functiongemma_router import FunctionGemmaRouter
        router = MagicMock(spec=FunctionGemmaRouter)
        raw = '{"broken": true, "missing_close'
        result = FunctionGemmaRouter._extract_json_candidates(router, raw)
        assert len(result) == 0

    def test_infer_domain_system(self):
        from functiongemma_router import FunctionGemmaRouter
        router = MagicMock(spec=FunctionGemmaRouter)
        assert FunctionGemmaRouter._infer_domain(router, {"requested_outcome": "read /etc/hosts"}) == "system"

    def test_infer_domain_data(self):
        from functiongemma_router import FunctionGemmaRouter
        router = MagicMock(spec=FunctionGemmaRouter)
        assert FunctionGemmaRouter._infer_domain(router, {"requested_outcome": "SELECT * FROM users"}) == "data"

    def test_infer_domain_coding(self):
        from functiongemma_router import FunctionGemmaRouter
        router = MagicMock(spec=FunctionGemmaRouter)
        assert FunctionGemmaRouter._infer_domain(router, {"requested_outcome": "git commit changes"}) == "coding"

    def test_compute_evidence_score_method(self):
        from functiongemma_router import FunctionGemmaRouter
        router = MagicMock(spec=FunctionGemmaRouter)
        score = FunctionGemmaRouter._compute_evidence_score(router, {
            "evidence_log": {"counters": {"total_runs": 10, "total_successes": 10}}
        })
        assert score == 1.0

    def test_combine_confidence_method(self):
        from functiongemma_router import FunctionGemmaRouter
        router = MagicMock(spec=FunctionGemmaRouter)
        result = FunctionGemmaRouter._combine_confidence(router, 0.8, 0.8)
        assert result == 0.8

    def test_format_prompt_structure(self):
        from functiongemma_router import FunctionGemmaRouter
        router = MagicMock(spec=FunctionGemmaRouter)
        prompt = FunctionGemmaRouter.format_prompt(router,
            {"domain": "coding", "target_mode": "execution", "requested_outcome": "read repo"},
            [{"name": "repo_read", "domain": "coding", "description": "Read repos"}]
        )
        assert "<start_of_turn>system" in prompt
        assert "<start_of_turn>user" in prompt
        assert "<start_of_turn>model" in prompt
        assert "repo_read" in prompt


# ─── record_agent_experience ───

class TestRecordAgentExperience:
    def test_records_success(self, tmp_path):
        with patch.dict(os.environ, {}, clear=False):
            with patch("main.get_db_url", return_value=None):
                with patch("main.EXPERIENCE_DIR", str(tmp_path)):
                    main.record_agent_experience(
                        {"agent_id": "agent-test", "domain": "coding"},
                        "repo_read",
                        "success",
                        "run-123",
                    )
                    files = list(tmp_path.iterdir())
                    assert len(files) == 1
                    data = json.loads(files[0].read_text())
                    assert data["agent_id"] == "agent-test"
                    nodes = data["nodes"]
                    assert len(nodes) == 1
                    node = list(nodes.values())[0]
                    assert node["alpha"] == 1.0
                    assert node["beta"] == 0.0
                    assert node["weight"] == 1.0

    def test_records_failure(self, tmp_path):
        with patch("main.get_db_url", return_value=None):
            with patch("main.EXPERIENCE_DIR", str(tmp_path)):
                main.record_agent_experience(
                    {"agent_id": "agent-test", "domain": "coding"},
                    "repo_read",
                    "failure",
                    "run-456",
                )
                files = list(tmp_path.iterdir())
                data = json.loads(files[0].read_text())
                node = list(data["nodes"].values())[0]
                assert node["alpha"] == 0.0
                assert node["beta"] == 1.0
                assert node["weight"] == 0.0

    def test_accumulates_across_runs(self, tmp_path):
        with patch("main.get_db_url", return_value=None):
            with patch("main.EXPERIENCE_DIR", str(tmp_path)):
                main.record_agent_experience(
                    {"agent_id": "agent-test", "domain": "coding"},
                    "repo_read", "success", "run-1",
                )
                main.record_agent_experience(
                    {"agent_id": "agent-test", "domain": "coding"},
                    "repo_read", "success", "run-2",
                )
                main.record_agent_experience(
                    {"agent_id": "agent-test", "domain": "coding"},
                    "repo_read", "failure", "run-3",
                )
                data = json.loads(list(tmp_path.iterdir())[0].read_text())
                node = list(data["nodes"].values())[0]
                assert node["alpha"] == 2.0
                assert node["beta"] == 1.0
                # weight = 2/(2+1) = 0.6667
                assert abs(node["weight"] - 0.6667) < 0.001


# ─── required_stamp_for_intent ───

class TestRequiredStampForIntent:
    def test_knowledge_mode_requires_admit(self):
        assert main.required_stamp_for_intent({"target_mode": "knowledge"}) == "ADMIT"

    def test_knowledge_domain_requires_admit(self):
        assert main.required_stamp_for_intent({"domain": "knowledge"}) == "ADMIT"

    def test_execution_requires_authorized(self):
        assert main.required_stamp_for_intent({"target_mode": "execution"}) == "AUTHORIZED_EXECUTION"

    def test_default_requires_authorized(self):
        assert main.required_stamp_for_intent({}) == "AUTHORIZED_EXECUTION"


# ─── resolve_secret_scopes ───

class TestResolveSecretScopes:
    def test_direct_scope(self):
        assert main.resolve_secret_scopes({"secret_scope_required": "HF_TOKEN"}) == ["HF_TOKEN"]

    def test_execution_policy_scope(self):
        manifest = {"execution_policy": {"secret_scope_required": "API_KEY"}}
        assert main.resolve_secret_scopes(manifest) == ["API_KEY"]

    def test_no_scope(self):
        assert main.resolve_secret_scopes({}) == []
        assert main.resolve_secret_scopes(None) == []

    def test_list_scope(self):
        assert main.resolve_secret_scopes({"secret_scope_required": ["A", "B"]}) == ["A", "B"]
