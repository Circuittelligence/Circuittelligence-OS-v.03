# **production schema inventory** for the Circuittelligence OS execution layer.

This is the complete structural set needed to move from concept to production stance, based on the architecture now fixed in this discussion.

A few earlier uploaded files have expired from session cache, so this is based on the active system we have already established. If you want strict reconciliation against those expired PDFs, re-upload them.

---

# **I. Core Production Principle**

The execution layer is composed of **five interacting substrates**:

1. **HUB** — deterministic execution kernel  
2. **Capability Registry** — auditable system-of-record for skills, APIs, playbooks, policies, and evidence  
3. **FunctionGemma Layer** — capability assembly, lease issuance, and registry annotation  
4. **Agent Substrate** — stateful embodied runtime for agents  
5. **Experience Memory Layer** — intrinsic agent memory plus shared institutional evidence

Everything below exists to support those five.

---

# **II. HUB Production Schema Set**

## **1\. `KosmosIntent`**

Purpose: strict execution contract passed from FORMA into execution.

Required fields:

* `intent_id`  
* `tenant_id`  
* `agent_id`  
* `domain`  
* `target_mode`  
* `requested_outcome`  
* `execution_payload`  
* `authorization`  
* `constraints`  
* `issued_at`  
* `expires_at`

Suggested structure:

{  
  "intent\_id": "uuid",  
  "tenant\_id": "string",  
  "agent\_id": "string",  
  "domain": "coding|testing|content\_creation|data\_etl|devops\_infra|research|communications|ops",  
  "target\_mode": "execution|deployment|consultation|creative\_checkpoint",  
  "requested\_outcome": "string",  
  "execution\_payload": {},  
  "authorization": {  
    "forma\_stamp": "ADMIT|AUTHORIZED\_EXECUTION",  
    "session\_id": "string",  
    "signature": "string"  
  },  
  "constraints": {  
    "max\_timeout\_seconds": 300,  
    "max\_total\_attempts": 3,  
    "requires\_human\_gate": false,  
    "forbidden\_flags": \[\],  
    "side\_effect\_class": "none|internal\_mutation|external\_mutation",  
    "allow\_checkpointing": true  
  },  
  "issued\_at": "datetime",  
  "expires\_at": "datetime"  
}

---

## **2\. `HubDispatchRequest`**

Purpose: what an agent submits to HUB through its permanent native dispatch skill.

Fields:

* `dispatch_id`  
* `intent_id`  
* `agent_id`  
* `requested_capability_class`  
* `requested_scope`  
* `reasoning_summary`  
* `context_refs`  
* `requires_secrets`  
* `priority`

---

## **3\. `ExecutionLease`**

Purpose: time-limited authority packet rendered by FunctionGemma/HUB and handed to the agent.

Fields:

* `lease_id`  
* `intent_id`  
* `agent_id`  
* `tenant_id`  
* `playbook_id`  
* `authorized_skills`  
* `authorized_apis`  
* `authorized_operations`  
* `constraints`  
* `issued_at`  
* `expires_at`  
* `revoked_at`  
* `status`

This is the actual physical governor object.

---

## **4\. `ExecutionRun`**

Purpose: one concrete run against a lease.

Fields:

* `run_id`  
* `lease_id`  
* `intent_id`  
* `agent_id`  
* `tenant_id`  
* `status`  
* `started_at`  
* `ended_at`  
* `duration_ms`  
* `result_ref`  
* `error_class`  
* `error_message`  
* `retry_count`  
* `schema_conformant`  
* `policy_violations`

---

## **5\. `ExecutionStep`**

Purpose: fine-grained step log within a run.

Fields:

* `step_id`  
* `run_id`  
* `sequence`  
* `operation_type`  
* `skill_id`  
* `api_id`  
* `input_ref`  
* `output_ref`  
* `status`  
* `duration_ms`  
* `checkpoint_written`  
* `notes`

---

## **6\. `ExecutionArtifact`**

Purpose: all durable outputs from a run.

Fields:

* `artifact_id`  
* `run_id`  
* `artifact_type`  
* `storage_ref`  
* `schema_hash`  
* `produced_at`  
* `visibility`  
* `tenant_id`

---

# **III. Capability Registry Production Schema Set**

This replaces the “dynamic file system” as system-of-record.

## **7\. `SkillDefinition`**

Purpose: canonical skill identity.

Fields:

* `skill_id`  
* `name`  
* `display_name`  
* `domain`  
* `description`  
* `status`  
* `maturity`  
* `owner`  
* `version`  
* `registry_key`

---

## **8\. `SkillManifest`**

Purpose: execution contract for the skill.

Fields:

* `manifest_id`  
* `skill_id`  
* `version`  
* `tool_required`  
* `execution_type`  
* `command`  
* `args_template`  
* `input_schema`  
* `output_schema`  
* `timeout_seconds`  
* `retry_policy`  
* `forbidden_flags`  
* `side_effect_class`  
* `requires_forma_authorized_execution`  
* `substitution_policy`  
* `created_at`  
* `deprecated_at`

---

## **9\. `ApiDefinition`**

Purpose: canonical API capability entry.

Fields:

* `api_id`  
* `name`  
* `provider`  
* `surface_class`  
* `auth_mode`  
* `input_schema`  
* `output_schema`  
* `rate_limit_class`  
* `status`  
* `version`

---

## **10\. `PlaybookTemplate`**

Purpose: approved method of use, not just tool identity.

Fields:

* `playbook_id`  
* `name`  
* `domain`  
* `goal_class`  
* `allowed_skills`  
* `allowed_apis`  
* `allowed_step_classes`  
* `forbidden_step_classes`  
* `preconditions`  
* `health_checks`  
* `rollback_strategy`  
* `checkpoint_policy`  
* `human_gate_rules`  
* `version`

---

## **11\. `CapabilityPolicy`**

Purpose: policy binding for capabilities.

Fields:

* `policy_id`  
* `tenant_scope`  
* `domain`  
* `allowed_skill_ids`  
* `allowed_api_ids`  
* `forbidden_skill_ids`  
* `forbidden_api_ids`  
* `forbidden_flags`  
* `max_timeout_seconds`  
* `max_attempts`  
* `requires_human_gate_for`  
* `created_at`

---

## **12\. `SecretScope`**

Purpose: what secrets may be injected for what capability class.

Fields:

* `secret_scope_id`  
* `name`  
* `allowed_agent_classes`  
* `allowed_skill_ids`  
* `allowed_api_ids`  
* `secret_keys`  
* `issuance_policy`  
* `expiry_policy`

---

## **13\. `CapabilityEvidence`**

Purpose: shared institutional evidence.

Fields:

* `evidence_id`  
* `capability_type`  
* `capability_ref`  
* `tenant_scope`  
* `environment_scope`  
* `run_id`  
* `success`  
* `duration_ms`  
* `schema_match`  
* `policy_violation`  
* `drift_flags`  
* `recorded_at`

---

## **14\. `CapabilityAnnotation`**

Purpose: Librarian / FunctionGemma annotation back into registry.

Fields:

* `annotation_id`  
* `capability_ref`  
* `annotation_type`  
* `recommendation`  
* `confidence`  
* `notes`  
* `drift_flags`  
* `last_verified_at`  
* `written_by`

---

# **IV. FunctionGemma Production Behavior and Schema Set**

FG becomes a **capability assembler and lease issuer over the registry**.

## **15\. `AgentCard`**

Purpose: issued by the reasoning module / archive to tell FG what the embodied agent is and intends.

Fields:

* `agent_card_id`  
* `agent_id`  
* `agent_class`  
* `responsibility_domain`  
* `current_goal`  
* `requested_mode`  
* `context_refs`  
* `experience_summary_ref`  
* `constraint_profile`  
* `issued_at`

---

## **16\. `CapabilitySelectionRequest`**

Purpose: normalized input to FG.

Fields:

* `request_id`  
* `agent_card_id`  
* `intent_id`  
* `domain`  
* `goal_class`  
* `requested_mode`  
* `candidate_constraints`  
* `tenant_id`  
* `environment_scope`

---

## **17\. `CapabilitySelectionResult`**

Purpose: ranked capability recommendation produced by FG.

Fields:

* `selection_id`  
* `request_id`  
* `recommended_playbook_id`  
* `recommended_skills`  
* `recommended_apis`  
* `selection_rationale`  
* `confidence`  
* `alternatives`  
* `requires_human_gate`  
* `generated_at`

---

## **18\. `LeaseAssemblyRecord`**

Purpose: trace of how FG assembled the final lease.

Fields:

* `assembly_id`  
* `selection_id`  
* `playbook_id`  
* `selected_skill_ids`  
* `selected_api_ids`  
* `selected_secret_scope_ids`  
* `constraints_applied`  
* `registry_versions_used`  
* `assembled_at`

---

## **FunctionGemma behavior rules**

FG should do only these things:

1. read `AgentCard`  
2. query registry for legal capabilities  
3. reconcile:  
   * current intent  
   * shared evidence  
   * agent intrinsic experience summary  
4. rank candidate playbooks/skills/APIs  
5. assemble one bounded `ExecutionLease`  
6. receive result logs  
7. write `CapabilityAnnotation`  
8. update agent-local experience summary pointers

FG should **not**:

* execute tools  
* authorize truth  
* bypass HUB  
* mutate canonical memory directly

---

# **V. Agent Substrate Production Schema Set**

The agent is an archived operational definition that temporarily inhabits a stateful runtime body.

## **19\. `AgentDefinition`**

Purpose: durable agent blueprint.

Fields:

* `agent_id`  
* `name`  
* `agent_class`  
* `responsibility_domain`  
* `execution_discipline`  
* `allowed_modes`  
* `native_skills`  
* `native_secret_scopes`  
* `state_schema`  
* `experience_namespace`  
* `lifecycle_rules`  
* `version`

---

## **20\. `AgentArchiveRecord`**

Purpose: archived record for a line of agent continuity.

Fields:

* `archive_id`  
* `agent_id`  
* `version`  
* `definition_ref`  
* `experience_memory_ref`  
* `status`  
* `last_activated_at`  
* `last_unloaded_at`

---

## **21\. `AgentRuntimeState`**

Purpose: live body state in Durable Object / Agent SDK.

Fields:

* `runtime_id`  
* `agent_id`  
* `archive_id`  
* `tenant_id`  
* `session_id`  
* `current_task_id`  
* `current_mode`  
* `current_phase`  
* `active_lease_id`  
* `attempt_counter`  
* `checkpoint_ref`  
* `status`  
* `started_at`  
* `updated_at`

---

## **22\. `AgentCheckpoint`**

Purpose: state recovery and recursive loop continuity.

Fields:

* `checkpoint_id`  
* `runtime_id`  
* `phase`  
* `state_snapshot_ref`  
* `reasoning_summary`  
* `next_expected_transition`  
* `created_at`

---

## **23\. `AgentLifecycleEvent`**

Purpose: auditable embodiment history.

Fields:

* `event_id`  
* `agent_id`  
* `runtime_id`  
* `event_type`  
* `from_state`  
* `to_state`  
* `reason`  
* `recorded_at`

---

# **VI. Intrinsic Agent Experience Memory Schema Set**

This is the key distinction you insisted on.

Registry \= authorization and shared evidence.  
Agent experience \= lived operational competence.

## **24\. `AgentExperienceNode`**

Purpose: one intrinsic experience item.

Fields:

* `experience_node_id`  
* `agent_id`  
* `domain`  
* `pattern_type`  
* `statement`  
* `context_hash`  
* `alpha`  
* `beta`  
* `last_used_at`  
* `weight`  
* `decay_half_life`  
* `source_run_ids`  
* `status`

---

## **25\. `AgentExperienceEdge`**

Purpose: relationship between experience patterns.

Fields:

* `edge_id`  
* `agent_id`  
* `from_node_id`  
* `to_node_id`  
* `relation_type`  
* `weight`  
* `last_reinforced_at`

---

## **26\. `ExperienceUpdateEvent`**

Purpose: updates only from direct action/evidence.

Fields:

* `update_id`  
* `agent_id`  
* `run_id`  
* `experience_node_id`  
* `outcome`  
* `delta_alpha`  
* `delta_beta`  
* `decayed_score_before`  
* `score_after`  
* `updated_at`

---

## **27\. `ExperienceSummary`**

Purpose: compact summary passed to FG or Architect.

Fields:

* `summary_id`  
* `agent_id`  
* `domain`  
* `top_patterns`  
* `demoted_patterns`  
* `recent_failures`  
* `preferred_routes`  
* `vendor_reliability_notes`  
* `generated_at`

---

# **VII. Advanced Agent Schema Set**

## **A. AEP Agent**

AEP is a recursive orchestrator agent with strong execution law.

### **28\. `AepRuntimeState`**

Fields:

* `runtime_id`  
* `agent_id`  
* `task_id`  
* `phase`  
* `planner_state_ref`  
* `auditor_state_ref`  
* `polisher_state_ref`  
* `current_attempt`  
* `max_attempts`  
* `active_lease_id`  
* `deployment_plan_id`  
* `audit_required`  
* `status`

### **29\. `AepPhaseEvent`**

Fields:

* `phase_event_id`  
* `runtime_id`  
* `phase`  
* `input_ref`  
* `output_ref`  
* `decision`  
* `notes`  
* `recorded_at`

### **30\. `AepOutcomeEnvelope`**

Fields:

* `outcome_id`  
* `runtime_id`  
* `success`  
* `artifact_refs`  
* `evidence_refs`  
* `audit_summary`  
* `next_action`  
* `completed_at`

### **AEP phases**

Minimum enum:

* `hydrate_context`  
* `planner_deliberation`  
* `capability_request`  
* `implementation`  
* `review`  
* `audit`  
* `deployment`  
* `evidence_update`  
* `retry_decision`  
* `return_state`

---

## **B. CNS Agent**

CNS is exploratory, checkpoint-driven, softer contract, still bounded by law.

### **31\. `CnsRuntimeState`**

Fields:

* `runtime_id`  
* `agent_id`  
* `campaign_id`  
* `line_of_inquiry`  
* `exploration_mode`  
* `current_checkpoint_id`  
* `option_pool_ref`  
* `taste_decision_required`  
* `status`

### **32\. `CnsCheckpointArtifact`**

Fields:

* `checkpoint_id`  
* `runtime_id`  
* `checkpoint_type`  
* `artifact_refs`  
* `narrative_summary`  
* `alternatives`  
* `selection_request`  
* `created_at`

### **33\. `CnsConsultantEnvelope`**

Fields:

* `consultant_id`  
* `runtime_id`  
* `recommendation`  
* `alternatives`  
* `evidence_basis`  
* `risk_notes`  
* `confidence`  
* `environment_scope`  
* `recency_window_days`

CNS phases:

* `research`  
* `frame_generation`  
* `option_generation`  
* `checkpoint`  
* `consultant_review`  
* `taste_gate`  
* `revision`  
* `finalize`

---

# **VIII. Responsibility Agents and Resource Agents**

## **Responsibility agents**

These are domain-operating agents.

Examples:

* Architect Agent  
* Research Agent  
* Content Agent  
* Proposal Agent  
* Client Delivery Agent  
* Ops Agent

All of them can share one common schema:

## **34\. `ResponsibilityAgentProfile`**

Fields:

* `agent_id`  
* `responsibility_domain`  
* `allowed_modes`  
* `preferred_playbook_classes`  
* `experience_namespace`  
* `maintenance_pair_agent_id`  
* `status`

---

## **Resource / maintenance agents**

These preserve system wings.

Examples:

* Directus Maintenance Agent  
* Postgres Maintenance Agent  
* HUB Maintenance Agent  
* Cloudflare Maintenance Agent  
* Google Workspace Maintenance Agent  
* Registry / Librarian Maintenance Agent

## **35\. `ResourceAgentProfile`**

Fields:

* `agent_id`  
* `resource_domain`  
* `managed_surfaces`  
* `maintenance_playbook_classes`  
* `allowed_observation_classes`  
* `escalation_targets`  
* `status`

## **36\. `MaintenanceRunbook`**

Fields:

* `runbook_id`  
* `resource_domain`  
* `trigger_type`  
* `allowed_operations`  
* `health_checks`  
* `rollback_rules`  
* `checkpoint_policy`  
* `requires_human_gate`

---

# **IX. Deployment-Specific Schema Set**

Deployment is the special middle case.

## **37\. `DeploymentPlan`**

Fields:

* `deployment_plan_id`  
* `environment`  
* `target_surface`  
* `allowed_operations`  
* `forbidden_operations`  
* `preconditions`  
* `health_checks`  
* `rollback_strategy`  
* `promotion_rules`  
* `max_step_timeout`  
* `max_total_duration`  
* `requires_human_gate_for`  
* `checkpoint_policy`

## **38\. `DeploymentStepResult`**

Fields:

* `step_result_id`  
* `deployment_plan_id`  
* `run_id`  
* `operation`  
* `observed_state`  
* `decision_taken`  
* `rollback_triggered`  
* `recorded_at`

---

# **X. Minimal Permanent Native Agent Skills**

Every embodied agent permanently owns only:

## **39\. `NativeSkillDefinition`**

Minimum entries:

* `hub_dispatch`  
* `secrets_store_access`

Fields:

* `native_skill_id`  
* `name`  
* `description`  
* `input_schema`  
* `output_schema`  
* `allowed_agent_classes`  
* `permanent`

No agent should permanently own external operational tools beyond this.

---

# **XI. Required Production Changes by Subsystem**

## **HUB changes**

HUB must move to:

* lease-driven execution  
* database-backed capability lookup  
* strict run/step/artifact logging  
* execution only from `ExecutionLease`  
* no freeform tool possession by agents

## **Registry changes**

Registry must move from file-oriented dynamic assembly to:

* canonical DB-backed records  
* versioned manifests  
* versioned playbooks  
* evidence and annotation tables  
* auditable capability graph

## **FunctionGemma changes**

FG must become:

* agent-card reader  
* capability selector  
* lease assembler  
* registry annotator  
* shared-evidence reconciler

FG must stop being conceived as a loose file arranger.

## **Agent substrate changes**

All agents must become:

* archived operational definitions  
* stateful embodied runtimes  
* intrinsic-experience carriers  
* permanent owners only of `hub_dispatch` and `secrets_store_access`

## **Advanced agents**

AEP and CNS must become:

* agents, not apps  
* OS residents  
* recursive orchestrators with different execution disciplines  
* evidence-updating lines of continuity

---

# **XII. Final Production Schema Inventory**

Minimum full inventory:

1. `KosmosIntent`  
2. `HubDispatchRequest`  
3. `ExecutionLease`  
4. `ExecutionRun`  
5. `ExecutionStep`  
6. `ExecutionArtifact`  
7. `SkillDefinition`  
8. `SkillManifest`  
9. `ApiDefinition`  
10. `PlaybookTemplate`  
11. `CapabilityPolicy`  
12. `SecretScope`  
13. `CapabilityEvidence`  
14. `CapabilityAnnotation`  
15. `AgentCard`  
16. `CapabilitySelectionRequest`  
17. `CapabilitySelectionResult`  
18. `LeaseAssemblyRecord`  
19. `AgentDefinition`  
20. `AgentArchiveRecord`  
21. `AgentRuntimeState`  
22. `AgentCheckpoint`  
23. `AgentLifecycleEvent`  
24. `AgentExperienceNode`  
25. `AgentExperienceEdge`  
26. `ExperienceUpdateEvent`  
27. `ExperienceSummary`  
28. `AepRuntimeState`  
29. `AepPhaseEvent`  
30. `AepOutcomeEnvelope`  
31. `CnsRuntimeState`  
32. `CnsCheckpointArtifact`  
33. `CnsConsultantEnvelope`  
34. `ResponsibilityAgentProfile`  
35. `ResourceAgentProfile`  
36. `MaintenanceRunbook`  
37. `DeploymentPlan`  
38. `DeploymentStepResult`  
39. `NativeSkillDefinition`

---

# **XIII. Shortest Correct Summary**

Production stance requires:

* **HUB** to execute only through leases  
* **Registry** to become a database-backed capability ledger  
* **FunctionGemma** to assemble bounded leases from agent cards  
* **Agents** to be stateful embodied runtimes with intrinsic experience memory  
* **AEP and CNS** to become advanced resident agents with different execution disciplines  
* **Responsibility and resource agents** to share the same substrate, with narrower profiles

If you want the next artifact, the correct one is the **relational database schema / table design** for these 39 objects so this can go straight into Postgres and Directus.

