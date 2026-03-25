# **Circuittelligence OS — Cloudflare Runtime Topology**

## **1\. Public vs protected surface**

### **Public surface**

`circuittelligence.com`

Purpose:

* brand  
* public narrative  
* proof  
* marketing  
* contact

### **Protected operating surface**

`circuittelligence.net`

Purpose:

* client login  
* operator login  
* tenant entry  
* protected APIs  
* application runtime

Unauthenticated visitor sees:

* login page  
* link back to `.com`

---

# **2\. Tenant routing model**

Each client gets a hard tenant boundary under the protected domain.

Examples:

client-a.circuittelligence.net  
client-b.circuittelligence.net  
ops.circuittelligence.net  
app.circuittelligence.net

Each request resolves immediately to:

* `tenant_id`  
* `user_id`  
* `session_id`  
* `environment`

No implicit tenancy.

---

# **3\. Top-level runtime layout**

Client Browser / Operator  
        ↓  
Cloudflare Access / Auth  
        ↓  
Workers entry surface  
        ↓  
Tenant resolution  
        ↓  
OS control plane  
        ├─ TURNSTILE  
        ├─ FORMA  
        ├─ KOSMOS intent builder  
        ├─ FunctionGemma request path  
        └─ Agent runtime dispatcher  
        ↓  
Execution boundary  
        ├─ HUB  
        ├─ Capability Registry  
        ├─ Execution Leases  
        └─ Skill/API invocation  
        ↓  
State / memory / evidence  
        ├─ POLARIS  
        ├─ Postgres  
        ├─ Directus  
        ├─ R2  
        └─ logs / annotations

---

# **4\. Cloudflare component map**

## **A. Workers**

Purpose:

* API surface  
* TURNSTILE  
* FORMA-adjacent gating  
* KOSMOS intent creation  
* tenant routing  
* request normalization  
* auth-aware entry point

This is the **front control layer**.

## **B. Durable Objects / Agents runtime**

Purpose:

* embodied agent runtime  
* live agent state  
* checkpoints  
* recurring loops  
* long-running bounded workflows  
* NOSTOS return-state handling

This is the **corporeal body** of agents.

## **C. R2**

Purpose:

* execution artifacts  
* checkpoint outputs  
* generated files  
* evidence bundles  
* release artifacts for self-hosted clients if needed

R2 is not the system of record.  
It is artifact/object storage.

## **D. Queues / async processing**

Purpose:

* heavy background work  
* annotation tasks  
* Librarian updates  
* delayed retries  
* non-blocking evidence writes

## **E. Secrets / bindings**

Purpose:

* tenant or environment scoped credentials  
* API tokens  
* service bindings  
* per-runtime capability boundaries

---

# **5\. External persistent systems**

## **Postgres**

This is the core durable system of record.

Holds:

* tenants  
* users  
* sessions  
* intents  
* leases  
* runs  
* steps  
* artifacts metadata  
* capability registry  
* agent archive  
* agent experience memory  
* annotations  
* maintenance records

## **Directus**

Sits on top of Postgres as:

* admin console  
* operator UI  
* client-visible structured management surface  
* collection editor  
* delivery interface

Directus does not own execution law.

It exposes and manages structured data.

---

# **6\. Registry topology**

The registry is not a file pile.

It is a service over Postgres.

## **Registry holds**

* skill definitions  
* skill manifests  
* API protocol manifests  
* playbooks  
* policies  
* secret scopes  
* evidence  
* annotations

## **Files still exist where useful**

`Skill.md` can remain as:

* source artifact  
* human-readable manifest  
* export/import format

But canonical truth lives in Postgres.

---

# **7\. FunctionGemma placement**

FunctionGemma sits **behind the front control plane and before HUB execution**.

Flow:

Intent  
↓  
AgentCard / DispatchRequest  
↓  
FunctionGemma  
↓  
Capability ranking  
↓  
ExecutionLease assembly  
↓  
HUB

FunctionGemma does not execute tools.  
It selects the bounded capability package.

---

# **8\. HUB topology**

HUB is the only execution authority.

It should be treated as a bounded service layer, whether implemented in Python or split across Python \+ Cloudflare-facing wrappers.

## **HUB owns**

* lease validation  
* manifest loading  
* exact execution recipe enforcement  
* run logging  
* step logging  
* artifact registration  
* output validation  
* policy violation reporting

Agents do not bypass HUB.

---

# **9\. Agent topology**

## **Archived layer**

Stored in Postgres:

* agent definitions  
* responsibility domains  
* lifecycle rules  
* intrinsic experience memory

## **Runtime layer**

Embodied in Durable Objects:

* current state  
* active task  
* checkpoints  
* active lease  
* current loop phase

## **Permanent native capabilities**

Every agent always owns only:

* `hub_dispatch`  
* `secrets_store_access`

Nothing else is permanent.

---

# **10\. Memory topology**

## **Canonical memory**

LOCI / ALETHEIA in Postgres.

Contains:

* durable truth  
* approved knowledge  
* validated records

FORMA-gated.

## **Intrinsic agent experience memory**

Also in Postgres, separate tables.

Contains:

* directly lived operational patterns  
* success/failure history  
* time-decayed rankings  
* preferred routes  
* demoted routes

This is per agent line.

## **Live runtime state**

In Durable Objects.

Contains:

* current execution context  
* transient body state  
* active phase  
* immediate loop memory

---

# **11\. Client data topology**

Your client-facing promise remains clean:

## **Hosted on Cloudflare**

* app/runtime/control layer  
* auth  
* orchestration  
* execution governance  
* platform security boundary

## **Client-controlled data**

Can remain:

* on their machine  
* in their systems  
* in their DB  
* in their cloud storage

As long as you provide a secure connection path:

* API  
* sync bridge  
* tunnel  
* controlled ingestion

So:

**application hosted by you, data may remain owned and located with them.**

---

# **12\. Three deployment modes**

## **Mode 1 — Shared platform hosted**

Default for most clients.

* one canonical codebase  
* one Cloudflare platform  
* separate tenant config  
* separate tenant data boundary  
* separate subdomain

## **Mode 2 — Dedicated hosted tenant**

For larger or more sensitive clients.

* same OS architecture  
* dedicated deployment/resources  
* stronger isolation

## **Mode 3 — Self-hosted derivative**

For rare cases.

* release artifacts delivered  
* client runs on their infra  
* still governed by same contracts and manifests

---

# **13\. Operational path by request**

The full runtime path is now:

1\. Client logs into circuittelligence.net  
2\. Worker resolves tenant and session  
3\. Proposal enters TURNSTILE  
4\. FORMA authorizes or rejects  
5\. KOSMOS intent is created  
6\. Agent runtime is loaded or resumed  
7\. Agent calls hub\_dispatch  
8\. FunctionGemma selects capability  
9\. ExecutionLease issued  
10\. HUB executes exact manifest/API protocol  
11\. Results validated and logged  
12\. Registry evidence updated  
13\. Agent intrinsic experience updated  
14\. NOSTOS returns workflow to known state  
15\. Directus / UI exposes results

That is the complete OS loop.

---

# **14\. What is shared vs isolated**

## **Shared**

* codebase  
* kernel logic  
* TURNSTILE  
* FORMA  
* HUB logic  
* FunctionGemma model family  
* manifest schema  
* DB schema

## **Tenant-isolated**

* tenant identity  
* secrets  
* sessions  
* policies  
* data rows / schemas / DBs as configured  
* artifacts  
* execution history  
* experience memory where appropriate  
* domains/subdomains

---

# **15\. Final architectural law**

The runtime topology enforces:

* one public narrative surface  
* one protected operating surface  
* one canonical OS  
* many tenant spaces  
* one shared deterministic kernel  
* per-tenant bounded execution and data separation

---

# **16\. Final conclusion**

This is the last architectural definition:

**Circuittelligence OS is deployed as a protected multi-tenant control plane on Cloudflare, with stateful agent bodies in Durable Objects, deterministic execution through HUB, capability selection through FunctionGemma, durable truth and registry records in Postgres, Directus as structured management surface, and client data remaining tenant-controlled unless explicitly hosted.**

After this, the next step is not more architecture.

It is:

* repo restructuring  
* schema migrations  
* registry implementation  
* FunctionGemma integration  
* agent substrate implementation  
* deployment.

