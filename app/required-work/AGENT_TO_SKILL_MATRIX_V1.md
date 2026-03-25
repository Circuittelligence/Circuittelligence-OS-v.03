# **AGENT\_TO\_SKILL\_MATRIX\_V1**

## **Native skills (owned by every agent)**

These are permanent.

hub\_dispatch  
secrets\_store\_access  
---

Everything else must be leased through HUB

Below is the **AGENT\_TO\_SKILL\_MATRIX\_V1** for Circuittelligence OS. This ties together:

* the minimal **agent set**  
* the **Skill.md / API protocol manifests**  
* the **HUB execution model**  
* the **FunctionGemma capability checkout**  
* the **native skills all agents always possess**

This becomes the **implementation map** for the registry.

---

**1\. AEP Agent (Agentic Execution Protocol)**

Purpose  
Recursive architecture → implementation → deployment → audit loop.

## **Allowed playbook classes**

architecture  
code\_analysis  
code\_modification  
test\_execution  
deployment  
audit

## **Skills**

Process / MCP

repo\_read  
repo\_search  
repo\_patch\_apply  
test\_runner  
build\_runner  
lint\_runner  
schema\_validator  
artifact\_writer  
audit\_report\_writer

API protocol

cloudflare\_worker\_deploy  
github\_pr\_create  
github\_pr\_review  
github\_commit\_push  
ci\_pipeline\_trigger

Observation / evidence

capability\_evidence\_reader  
registry\_annotation\_writer  
execution\_log\_reader

---

# **2\. CNS Agent (Circuittelligence Nervous System)**

Purpose  
Exploratory thinking \+ research \+ campaign generation.

## **Allowed playbook classes**

research  
analysis  
content\_exploration  
checkpoint\_generation  
consultant\_mode

## **Skills**

Process

web\_fetch  
document\_fetch  
document\_parse  
source\_summary  
brief\_writer  
checkpoint\_artifact\_writer

API protocol

rss\_feed\_fetch  
web\_search\_api  
news\_api\_fetch

Consultant mode

experience\_summary\_reader  
registry\_evidence\_reader  
consultant\_recommendation\_writer

---

# **3\. Architect Agent**

Purpose  
System design and decision synthesis.

## **Skills**

Process

architecture\_modeler  
decision\_matrix\_builder  
design\_document\_writer  
system\_map\_writer

API protocol

registry\_query\_api  
experience\_summary\_api

Consultant mode

aep\_consultant\_request  
cns\_consultant\_request

---

# **4\. Research Agent**

Purpose  
Evidence gathering and source triage.

## **Skills**

Process

web\_fetch  
source\_extract  
source\_rank  
citation\_builder  
evidence\_summary

API protocol

web\_search\_api  
academic\_search\_api  
news\_api

Forbidden

execution  
deployment  
mutation

---

# **5\. Content Agent**

Purpose  
Drafts and campaign assets.

## **Skills**

Process

content\_draft\_writer  
variant\_generator  
headline\_generator  
asset\_description\_writer  
checkpoint\_writer

API protocol

image\_generation\_api  
video\_generation\_api  
asset\_storage\_api

Publishing is not automatic.

Must pass:

human checkpoint

---

# **6\. Proposal / Sales Agent**

Purpose  
Client proposals and outreach.

## **Skills**

Process

proposal\_builder  
pricing\_modeler  
outreach\_draft\_writer  
client\_summary\_writer

API protocol

crm\_api\_write  
email\_api\_send  
calendar\_api\_schedule

---

# **7\. Client Delivery Agent**

Purpose  
Deliverables and project execution coordination.

## **Skills**

Process

deliverable\_compiler  
artifact\_bundle\_creator  
report\_writer  
client\_summary\_writer

API protocol

client\_storage\_upload  
email\_delivery\_api  
document\_sharing\_api

---

# **8\. Ops Agent**

Purpose  
Administrative orchestration.

## **Skills**

Process

schedule\_builder  
task\_list\_writer  
workflow\_planner  
report\_compiler

API protocol

calendar\_api  
task\_manager\_api  
notification\_api

---

# **9\. HUB Maintenance Agent**

Purpose  
Execution kernel stability.

## **Skills**

Process

run\_log\_reader  
manifest\_validator  
kernel\_health\_check  
execution\_anomaly\_detector

API protocol

registry\_annotation\_writer  
incident\_report\_api

---

# **10\. Registry / Librarian Agent**

Purpose  
Institutional knowledge quality.

## **Skills**

Process

capability\_evidence\_aggregator  
annotation\_writer  
drift\_detector  
manifest\_quality\_checker

API protocol

registry\_update\_api  
registry\_query\_api

---

# **11\. Platform Maintenance Agent**

Purpose  
Infrastructure surfaces.

## **Skills**

API protocol

cloudflare\_api  
postgres\_admin\_api  
directus\_admin\_api  
deployment\_api

Process

infra\_health\_check  
config\_validator  
deployment\_log\_reader

---

# **12\. Workspace Maintenance Agent**

Purpose  
Internal workspace automation.

## **Skills**

API protocol

gmail\_api  
calendar\_api  
drive\_api

Process

inbox\_triage  
document\_indexer  
meeting\_summary\_writer

---

# **Skill manifest classification**

Every skill in the registry must define:

execution\_type

Valid types

mcp  
python\_module  
cli  
api\_protocol

---

# **Example skill manifest (API protocol)**

skill\_version: 1.0.0

name: cloudflare\_worker\_deploy  
execution\_type: api\_protocol  
provider: cloudflare

api\_contract:  
  method: POST  
  path\_template: /client/v4/accounts/{account\_id}/workers/scripts/{script\_name}

auth\_mode: bearer\_token  
secret\_scope\_required: cloudflare\_prod\_write

contracts:  
  input\_schema: worker\_deploy\_input  
  output\_schema: worker\_deploy\_result

execution\_policy:  
  timeout\_seconds: 60  
  retry\_policy: exponential\_backoff

safety:  
  side\_effect\_class: external\_mutation  
  requires\_forma\_authorized\_execution: true

---

# **Resulting capability flow**

Every action now follows:

agent  
 ↓  
hub\_dispatch  
 ↓  
FunctionGemma capability selection  
 ↓  
ExecutionLease  
 ↓  
HUB  
 ↓  
Skill execution  
 ↓  
Evidence \+ experience update

---

# **What this matrix accomplishes**

This matrix establishes:

1. the **minimum operational workforce**  
2. the **allowed capability surface**  
3. the **registry structure**  
4. the **manifest requirements**  
5. the **agent specialization boundaries**

It converts the system from theory to a **deployable capability graph**.

---

If you want, the next thing to finalize — and the last architectural piece — is the **Circuittelligence OS capability graph** that visually shows:

Agents  
 ↓  
Playbooks  
 ↓  
Skills  
 ↓  
Tools/APIs

Once that is drawn, the entire platform becomes mechanically implementable.

