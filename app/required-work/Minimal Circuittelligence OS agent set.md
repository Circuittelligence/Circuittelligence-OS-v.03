# **I. Minimal Circuittelligence OS agent set**

You do **not** need dozens first. You need a compact operating set.

Some earlier uploaded files have expired from the session cache. Re-upload them if you want them incorporated directly. That does not block defining the structure now.

Yes — the next thing to lock is:

1. the **minimal agent set**  
2. the **adjacent Skill.md requirements**  
3. the **new API protocol pattern** you are pioneering alongside Skill.md

## **Core advanced agents**

These are the big resident agents.

### **1\. AEP Agent**

Scope:

* architecture-to-execution recursive loop  
* coding / review / deployment / audit  
* bounded retries  
* intrinsic operational experience memory

### **2\. CNS Agent**

Scope:

* research  
* framing  
* content exploration  
* consultant mode  
* checkpoint artifacts  
* taste-gated outputs

## **Core responsibility agents**

These run the business.

### **3\. Architect Agent**

Scope:

* system design  
* synthesis  
* decision framing  
* uses Consultant Mode from AEP/CNS evidence

### **4\. Research Agent**

Scope:

* evidence gathering  
* source triage  
* synthesis into briefs  
* no canonical write without FORMA path

### **5\. Content Agent**

Scope:

* drafts  
* campaign assets  
* messaging variants  
* checkpoint outputs for human selection

### **6\. Proposal / Sales Agent**

Scope:

* proposal assembly  
* outreach drafts  
* qualification support  
* sales artifact generation

### **7\. Client Delivery Agent**

Scope:

* deliverables  
* project execution coordination  
* client-facing artifact routing

### **8\. Ops Agent**

Scope:

* scheduling  
* internal coordination  
* recurring administrative workflows

## **Core maintenance/resource agents**

These prevent founder drag.

### **9\. HUB Maintenance Agent**

Scope:

* execution anomalies  
* manifest drift  
* lease failures  
* runtime regressions

### **10\. Registry / Librarian Maintenance Agent**

Scope:

* skill/api annotation quality  
* stale records  
* drift flags  
* recommendation updates

### **11\. Platform Maintenance Agent**

Scope:

* Cloudflare  
* Directus  
* Postgres  
* deployment health  
* environment integrity

### **12\. Workspace Maintenance Agent**

Scope:

* Google Workspace  
* inbox/admin automations  
* document/inbox/calendar operational hygiene

That is enough for v1.

# **II. Skill.md requirements for all agents**

Every skill should still follow the canonical three-layer model:

## **A. Specification**

* `name`  
* `display_name`  
* `description`  
* `domain`  
* `allowed_tasks`  
* `disallowed_tasks`

## **B. Execution contract**

* `tool_required`  
* `execution_type`  
* `command` or `api_protocol`  
* `args_template` or `request_template`  
* `input_schema`  
* `output_schema`  
* `timeout_seconds`  
* `retry_policy`  
* `forbidden_flags`  
* `side_effect_class`  
* `requires_forma_authorized_execution`

## **C. Observation metadata**

* `verification_status`  
* `last_verified_at`  
* `observed_invocation_matches_manifest`  
* `output_schema_match_rate`  
* `timeout_rate`  
* `retry_success_rate`  
* `drift_flags`  
* `recommendation`  
* `evidence_log`

# **III. New protocol pattern for API-backed skills**

This is the new thing you have effectively pioneered.

Not every skill should be expressed as shell/CLI process execution.

Some should be expressed as **API protocol manifests**.

That means a skill can be one of two execution classes:

## **1\. Process skill**

For:

* MCP subprocesses  
* Python modules  
* local tools  
* CLI bridges

Fields:

* `execution_type: process|mcp|python_module|cli`

## **2\. API protocol skill**

For:

* SaaS APIs  
* internal HTTP endpoints  
* vendor integrations  
* service contracts

Fields:

* `execution_type: api_protocol`

## **Required fields for API protocol skills**

### **Identity**

* `api_name`  
* `provider`  
* `version`

### **Endpoint contract**

* `base_url_ref`  
* `method`  
* `path_template`  
* `headers_template`  
* `query_template`  
* `body_template`

### **Auth contract**

* `auth_mode`  
* `secret_scope_required`  
* `token_injection_mode`

### **Input/output contract**

* `input_schema`  
* `output_schema`  
* `error_schema`

### **Execution policy**

* `timeout_seconds`  
* `retry_policy`  
* `rate_limit_class`  
* `idempotency_policy`

### **Safety**

* `forbidden_parameters`  
* `forbidden_paths`  
* `side_effect_class`  
* `requires_human_gate`  
* `requires_forma_authorized_execution`

### **Observation**

* same observation metadata block as other skills

# **IV. Canonical new document you need**

You now need one more schema doc in the pack:

## **`API_PROTOCOL_SKILL_SCHEMA_V1.md`**

This should define the API-native equivalent of Skill.md.

Short version of the structure:

skill\_version: "1.0.0"  
name: "notion\_api\_write"  
execution\_type: "api\_protocol"  
provider: "notion"  
api\_contract:  
  method: "POST"  
  path\_template: "/v1/pages"  
  auth\_mode: "bearer\_token"  
  secret\_scope\_required: "notion\_prod\_write"  
contracts:  
  input\_schema: {}  
  output\_schema: {}  
  error\_schema: {}  
execution\_policy:  
  timeout\_seconds: 60  
  retry\_policy: {}  
  forbidden\_parameters: \[\]  
  side\_effect\_class: "external\_mutation"  
observation\_metadata: {}  
evidence\_log: {}

# **V. Relationship between Skill.md and API protocol**

Best model:

* keep **one canonical manifest standard**  
* support multiple `execution_type` values

So Skill.md remains the umbrella, but now supports:

* `mcp`  
* `python_module`  
* `cli`  
* `api_protocol`

That is cleaner than inventing a totally separate manifest family.

# **VI. Minimal agent-to-skill adjacency map**

## **AEP Agent needs skills like:**

* `hub_dispatch`  
* `git_read`  
* `repo_analysis`  
* `patch_apply`  
* `test_runner`  
* `deployment_worker`  
* `audit_report`  
* `api_protocol` skills for vendor/deployment surfaces

## **CNS Agent needs skills like:**

* `web_research`  
* `source_fetch`  
* `brief_synthesis`  
* `content_checkpoint_writer`  
* `consultant_evidence_reader`

## **Research Agent**

* mostly read-only API/process skills

## **Content Agent**

* checkpoint and asset-generation skills  
* no autonomous publish by default

## **Maintenance Agents**

* health-check skills  
* drift-detection skills  
* manifest validation skills  
* bounded fix skills

# **VII. Direct recommendation**

Add these documents next:

1. `AGENT_RESPONSIBILITY_MAP_V1.md`  
2. `SKILL_MANIFEST_SCHEMA_V1.md` final  
3. `API_PROTOCOL_SKILL_SCHEMA_V1.md`  
4. `AGENT_TO_SKILL_MATRIX_V1.md`

That will fully connect:

* agent set  
* execution layer  
* registry structure  
* process skills  
* API protocol skills

The shortest conclusion is:

**You need about 12 agents, one unified manifest standard, and an execution-type extension for API-native skills.**

The next artifact to write should be the **AGENT\_TO\_SKILL\_MATRIX\_V1** because that is what turns all of this into an implementation map.

