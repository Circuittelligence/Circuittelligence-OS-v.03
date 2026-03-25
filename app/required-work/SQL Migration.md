# SQL Migration

Below is the minimum complete document pack to finalize the Circuittelligence OS execution layer for production.

Some earlier uploaded files have expired from the session cache, so this list is based on the final architecture we fixed here. Re-upload any expired source files only if you want exact reconciliation against those originals.

# **1\. Foundational governance documents**

These define what the system is and what can never be violated.

### **1\. `PAXIS_PRD.md`**

The final product requirements document for the platform.

Already defined in substance.

### **2\. `PAXIS_SYSTEM_INVARIANTS.md`**

The non-negotiable laws.

Must include:

* no action without authorization  
* no memory write without FORMA  
* no execution outside manifests  
* no silent execution  
* authority narrows downward  
* client owns data, Circuittelligence owns capability infrastructure

### **3\. `PAXIS_CONTROL_MAP.md`**

The one-page system diagram in text or visual form.

Must show:

* NOMEN  
* POLARIS  
* TURNSTILE  
* FORMA  
* KOSMOS  
* FunctionGemma  
* HUB  
* Librarian  
* NOSTOS  
* LOCI/ALETHEIA

# **2\. Execution-layer architecture documents**

These define the actual production execution layer.

### **4\. `EXECUTION_LAYER_ARCHITECTURE.md`**

The master explanation of the execution layer.

Must define:

* agent runtime vs OS boundary  
* capability checkout model  
* HUB as sole executor  
* FunctionGemma as capability selector  
* registry as system of record  
* intrinsic agent experience vs shared institutional evidence

### **5\. `HUB_EXECUTION_KERNEL_SPEC.md`**

Defines HUB behavior.

Must include:

* only executes from KOSMOS \+ lease  
* thaw / execute / freeze model  
* schema enforcement  
* manifest fidelity  
* logging / telemetry / artifact production  
* policy violation handling

### **6\. `CAPABILITY_REGISTRY_SPEC.md`**

Defines the registry as a database-backed dynamic ledger.

Must include:

* skills  
* manifests  
* APIs  
* playbooks  
* policies  
* secret scopes  
* evidence  
* annotations  
* versioning and audit rules

### **7\. `FUNCTIONGEMMA_CAPABILITY_ASSEMBLER_SPEC.md`**

Defines FunctionGemma behavior.

Must include:

* reads agent card  
* evaluates registry  
* reconciles shared evidence \+ intrinsic summary  
* assembles execution lease  
* updates annotations after runs  
* never executes tools directly

# **3\. Agent substrate documents**

These define what an agent is in Circuittelligence OS.

### **8\. `AGENT_SUBSTRATE_SPEC.md`**

Defines the runtime body and archive model.

Must include:

* archived agent definition  
* Durable Object / Agent SDK embodiment  
* runtime state  
* checkpoints  
* lifecycle events  
* native permanent skills:  
  * `hub_dispatch`  
  * `secrets_store_access`

### **9\. `AGENT_EXPERIENCE_MEMORY_SPEC.md`**

This is critical.

Must define:

* intrinsic agent memory  
* direct-experience-only update law  
* time decay  
* reranking  
* Bayesian reinforcement / demotion  
* shared evidence vs intrinsic experience split

### **10\. `CAPABILITY_LEASE_SPEC.md`**

Defines what a temporary execution lease is.

Must include:

* issued by HUB/FG  
* time-limited  
* skills/APIs/playbook/constraints  
* expiry / revocation  
* no standing tool ownership by agents

# **4\. Advanced agent documents**

These are the complex agents that are not “apps.”

### **11\. `AEP_AGENT_RUNTIME_SPEC.md`**

Defines AEP as an advanced resident agent.

Must include:

* recursive orchestration loop  
* planner / auditor / polisher phases  
* coding / review / deployment / audit loop  
* capability requests via HUB only  
* intrinsic experience updates  
* retry / redrive / bounded attempt law

### **12\. `CNS_AGENT_RUNTIME_SPEC.md`**

Defines CNS as an advanced resident exploratory agent.

Must include:

* research  
* frame generation  
* option generation  
* checkpoint artifacts  
* consultant mode  
* taste gate  
* revision loop  
* soft contract for creative exploration

### **13\. `CONSULTANT_MODE_SPEC.md`**

Defines the advisory interface used by Architect LLM.

Must include:

* separate advisory source  
* recommendation structure  
* evidence basis  
* confidence  
* risk notes  
* no execution authority

# **5\. Responsibility and maintenance agent documents**

These define the simpler agent families.

### **14\. `RESPONSIBILITY_AGENT_MODEL.md`**

Defines the standard pattern for business function agents.

Should include examples:

* Architect Agent  
* Research Agent  
* Content Agent  
* Proposal Agent  
* Client Delivery Agent  
* Operations Agent

### **15\. `RESOURCE_MAINTENANCE_AGENT_MODEL.md`**

Defines maintenance agents for system wings.

Should include examples:

* HUB Maintenance Agent  
* Registry/Librarian Maintenance Agent  
* Directus Maintenance Agent  
* Postgres Maintenance Agent  
* Cloudflare Maintenance Agent  
* Google Workspace Maintenance Agent

### **16\. `AGENT_RESPONSIBILITY_MAP_V1.md`**

Concrete map of every agent, scope, pairings, and domain.

This is one of the most immediately useful docs.

# **6\. Contract and schema documents**

These are the machine-facing definitions.

### **17\. `KOSMOS_INTENT_SCHEMA.md`**

Strict JSON schema \+ explanatory contract.

### **18\. `SKILL_MANIFEST_SCHEMA_V1.md`**

Canonical `Skill.md` schema.

Must include:

* specification  
* execution contract  
* observation metadata  
* evidence log

### **19\. `TURNSTILE_V1_SPEC.md`**

Frozen perimeter classifier contract.

### **20\. `DEPLOYMENT_PLAN_SCHEMA_V1.md`**

Defines bounded deployment workflows.

Must include:

* environment  
* target surface  
* allowed operations  
* forbidden operations  
* preconditions  
* health checks  
* rollback  
* promotion gates  
* human gates

### **21\. `AGENT_CARD_SCHEMA.md`**

Defines what the reasoning/archive layer hands to FunctionGemma.

### **22\. `EXECUTION_LEASE_SCHEMA.md`**

Defines the packet handed to an embodied agent.

### **23\. `RUN_LOG_AND_ARTIFACT_SCHEMA.md`**

Defines execution logs, step logs, artifacts, policy violations, evidence references.

# **7\. Database documents**

These move the architecture into real production stance.

### **24\. `POSTGRES_RELATIONAL_SCHEMA_V1.md`**

Human-readable schema reference for all tables.

### **25\. `POSTGRES_MIGRATION_PACK.sql`**

Actual migration file(s).

This is mandatory.

### **26\. `DIRECTUS_COLLECTION_MAP.md`**

Defines which tables are managed in Directus and how.

Must specify:

* which tables are admin-facing  
* which tables stay operational only  
* role permissions  
* visibility rules

# **8\. Cloudflare deployment documents**

These are required because this is not a demo.

### **27\. `CLOUDFLARE_TOPOLOGY_SPEC.md`**

Defines:

* `.com` public surface  
* `.net` protected surface  
* client subdomain model  
* Workers / Workers for Platforms layout  
* tenant routing

### **28\. `TENANT_MODEL_V1.md`**

Defines tenancy across:

* identity  
* config  
* data  
* execution  
* cost attribution

This is mandatory for scale.

### **29\. `TENANT_PROVISIONING_CHECKLIST.md`**

Defines what gets created for each new client:

* tenant ID  
* subdomain  
* secrets  
* policies  
* storage namespace  
* Directus scope  
* default agents  
* registry profile

### **30\. `SECRETS_AND_BINDINGS_SPEC.md`**

Defines:

* what lives in Secrets Store  
* what binds to which runtime  
* which agents can request which scopes  
* expiry / issuance policy

# **9\. Observability and lifecycle documents**

These close the loop.

### **31\. `LIBRARIAN_OBSERVATION_SPEC.md`**

Defines:

* what gets written back after execution  
* annotation types  
* evidence update flow  
* drift flag taxonomy  
* recommendations

### **32\. `NOSTOS_LIFECYCLE_SPEC.md`**

Defines:

* completed / failed / timeout  
* return-to-known-state rules  
* orphan prevention  
* state reintegration into POLARIS / LOCI

### **33\. `FAILURE_AND_REDRIVE_POLICY.md`**

Defines:

* retries  
* escalation  
* when to halt  
* when to require human gate  
* when to demote patterns

# **10\. Immediate implementation pack**

If the goal is “finalize as soon as possible,” these are the documents that must exist first, before everything else.

## **Absolute must-have set**

1. `PAXIS_PRD.md`  
2. `PAXIS_SYSTEM_INVARIANTS.md`  
3. `EXECUTION_LAYER_ARCHITECTURE.md`  
4. `HUB_EXECUTION_KERNEL_SPEC.md`  
5. `CAPABILITY_REGISTRY_SPEC.md`  
6. `FUNCTIONGEMMA_CAPABILITY_ASSEMBLER_SPEC.md`  
7. `AGENT_SUBSTRATE_SPEC.md`  
8. `AGENT_EXPERIENCE_MEMORY_SPEC.md`  
9. `AEP_AGENT_RUNTIME_SPEC.md`  
10. `CNS_AGENT_RUNTIME_SPEC.md`  
11. `RESPONSIBILITY_AGENT_MODEL.md`  
12. `RESOURCE_MAINTENANCE_AGENT_MODEL.md`  
13. `KOSMOS_INTENT_SCHEMA.md`  
14. `SKILL_MANIFEST_SCHEMA_V1.md`  
15. `TURNSTILE_V1_SPEC.md`  
16. `POSTGRES_RELATIONAL_SCHEMA_V1.md`  
17. `POSTGRES_MIGRATION_PACK.sql`  
18. `CLOUDFLARE_TOPOLOGY_SPEC.md`  
19. `TENANT_MODEL_V1.md`  
20. `LIBRARIAN_OBSERVATION_SPEC.md`

That is the minimum serious production pack.

# **11\. The shortest way to think about the full set**

You need documents for:

* **law**  
* **topology**  
* **contracts**  
* **database**  
* **agent substrate**  
* **advanced agents**  
* **maintenance agents**  
* **observation**  
* **tenancy**  
* **deployment**

# **12\. What I recommend next**

The fastest path is:

### **Phase 1 — finalize the architecture docs**

Write these first:

* `EXECUTION_LAYER_ARCHITECTURE.md`  
* `HUB_EXECUTION_KERNEL_SPEC.md`  
* `CAPABILITY_REGISTRY_SPEC.md`  
* `FUNCTIONGEMMA_CAPABILITY_ASSEMBLER_SPEC.md`  
* `AGENT_SUBSTRATE_SPEC.md`

### **Phase 2 — finalize the machine contracts**

Write:

* KOSMOS  
* Skill Manifest  
* Agent Card  
* Execution Lease  
* Deployment Plan  
* Run Log schemas

### **Phase 3 — finalize the database and deployment docs**

Write:

* relational schema  
* SQL migrations  
* Directus collection map  
* Cloudflare topology  
* tenant model

### **Phase 4 — finalize advanced agent docs**

Write:

* AEP runtime  
* CNS runtime  
* consultant mode  
* responsibility map  
* maintenance map

If you want the fastest concrete next action, I should produce the **document pack in order**, starting with the five architecture docs and the six schema docs as the canonical foundation.

