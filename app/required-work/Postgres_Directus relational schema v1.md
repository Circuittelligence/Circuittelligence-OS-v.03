#   **Postgres/Directus relational schema v1** 

for the Circuittelligence OS execution layer.

A few previously uploaded files have expired from session cache. This schema is based on the final architecture we fixed in this discussion. Re-upload any expired files only if you want a strict line-by-line reconciliation against them.

---

# **1\. Schema layout**

Use separate Postgres schemas:

* `core` — identity, sessions, tenants  
* `hub` — intents, leases, runs, steps, artifacts  
* `registry` — skills, manifests, APIs, playbooks, policy, secrets, evidence  
* `agents` — definitions, archive, runtime state, checkpoints, lifecycle  
* `memory` — intrinsic experience memory  
* `aep` — AEP-specific runtime tables  
* `cns` — CNS-specific runtime tables  
* `ops` — responsibility/resource agent profiles, maintenance runbooks

That keeps Directus manageable and preserves hard boundaries.

---

# **2\. Core tables**

## **`core.tenants`**

create table core.tenants (  
  tenant\_id uuid primary key,  
  slug text unique not null,  
  display\_name text not null,  
  status text not null check (status in ('active','suspended','disabled')),  
  environment text not null default 'prod',  
  created\_at timestamptz not null default now()  
);

## **`core.users`**

create table core.users (  
  user\_id uuid primary key,  
  tenant\_id uuid not null references core.tenants(tenant\_id) on delete cascade,  
  email text not null,  
  display\_name text,  
  role text not null,  
  status text not null default 'active',  
  created\_at timestamptz not null default now(),  
  unique (tenant\_id, email)  
);

## **`core.sessions`**

create table core.sessions (  
  session\_id uuid primary key,  
  tenant\_id uuid not null references core.tenants(tenant\_id) on delete cascade,  
  user\_id uuid references core.users(user\_id) on delete set null,  
  nomen\_identity text not null,  
  status text not null check (status in ('active','idle','expired','revoked')),  
  started\_at timestamptz not null default now(),  
  ended\_at timestamptz  
);  
create index idx\_sessions\_tenant\_status on core.sessions (tenant\_id, status);

---

# **3\. HUB tables**

## **`hub.kosmos_intents`**

create table hub.kosmos\_intents (  
  intent\_id uuid primary key,  
  tenant\_id uuid not null references core.tenants(tenant\_id) on delete cascade,  
  agent\_id uuid,  
  session\_id uuid not null references core.sessions(session\_id) on delete cascade,  
  domain text not null,  
  target\_mode text not null,  
  requested\_outcome text not null,  
  execution\_payload jsonb not null default '{}'::jsonb,  
  forma\_stamp text not null check (forma\_stamp in ('ADMIT','AUTHORIZED\_EXECUTION')),  
  authorization\_signature text,  
  max\_timeout\_seconds integer not null check (max\_timeout\_seconds \> 0 and max\_timeout\_seconds \<= 300),  
  max\_total\_attempts integer not null default 1 check (max\_total\_attempts \> 0 and max\_total\_attempts \<= 20),  
  requires\_human\_gate boolean not null default false,  
  forbidden\_flags jsonb not null default '\[\]'::jsonb,  
  side\_effect\_class text not null default 'none',  
  allow\_checkpointing boolean not null default true,  
  issued\_at timestamptz not null default now(),  
  expires\_at timestamptz not null  
);  
create index idx\_kosmos\_intents\_tenant\_session on hub.kosmos\_intents (tenant\_id, session\_id);  
create index idx\_kosmos\_intents\_domain on hub.kosmos\_intents (domain, target\_mode);

## **`hub.dispatch_requests`**

create table hub.dispatch\_requests (  
  dispatch\_id uuid primary key,  
  intent\_id uuid not null references hub.kosmos\_intents(intent\_id) on delete cascade,  
  tenant\_id uuid not null references core.tenants(tenant\_id) on delete cascade,  
  agent\_id uuid not null,  
  requested\_capability\_class text not null,  
  requested\_scope jsonb not null default '{}'::jsonb,  
  reasoning\_summary text,  
  context\_refs jsonb not null default '\[\]'::jsonb,  
  requires\_secrets boolean not null default false,  
  priority integer not null default 5,  
  created\_at timestamptz not null default now()  
);  
create index idx\_dispatch\_requests\_intent on hub.dispatch\_requests (intent\_id);

## **`hub.execution_leases`**

create table hub.execution\_leases (  
  lease\_id uuid primary key,  
  intent\_id uuid not null references hub.kosmos\_intents(intent\_id) on delete cascade,  
  tenant\_id uuid not null references core.tenants(tenant\_id) on delete cascade,  
  agent\_id uuid not null,  
  playbook\_id uuid,  
  authorized\_skills jsonb not null default '\[\]'::jsonb,  
  authorized\_apis jsonb not null default '\[\]'::jsonb,  
  authorized\_operations jsonb not null default '\[\]'::jsonb,  
  constraints jsonb not null default '{}'::jsonb,  
  status text not null check (status in ('issued','active','expired','revoked','consumed')),  
  issued\_at timestamptz not null default now(),  
  expires\_at timestamptz not null,  
  revoked\_at timestamptz  
);  
create index idx\_execution\_leases\_intent on hub.execution\_leases (intent\_id, status);  
create index idx\_execution\_leases\_agent on hub.execution\_leases (agent\_id, status);

## **`hub.execution_runs`**

create table hub.execution\_runs (  
  run\_id uuid primary key,  
  lease\_id uuid not null references hub.execution\_leases(lease\_id) on delete cascade,  
  intent\_id uuid not null references hub.kosmos\_intents(intent\_id) on delete cascade,  
  tenant\_id uuid not null references core.tenants(tenant\_id) on delete cascade,  
  agent\_id uuid not null,  
  status text not null check (status in ('running','completed','failed','timeout','cancelled')),  
  started\_at timestamptz not null default now(),  
  ended\_at timestamptz,  
  duration\_ms integer,  
  result\_ref text,  
  error\_class text,  
  error\_message text,  
  retry\_count integer not null default 0,  
  schema\_conformant boolean,  
  policy\_violations jsonb not null default '\[\]'::jsonb  
);  
create index idx\_execution\_runs\_tenant\_status on hub.execution\_runs (tenant\_id, status);  
create index idx\_execution\_runs\_lease on hub.execution\_runs (lease\_id);

## **`hub.execution_steps`**

create table hub.execution\_steps (  
  step\_id uuid primary key,  
  run\_id uuid not null references hub.execution\_runs(run\_id) on delete cascade,  
  sequence integer not null,  
  operation\_type text not null,  
  skill\_id uuid,  
  api\_id uuid,  
  input\_ref text,  
  output\_ref text,  
  status text not null check (status in ('running','completed','failed','skipped')),  
  duration\_ms integer,  
  checkpoint\_written boolean not null default false,  
  notes text,  
  created\_at timestamptz not null default now(),  
  unique (run\_id, sequence)  
);  
create index idx\_execution\_steps\_run on hub.execution\_steps (run\_id, sequence);

## **`hub.execution_artifacts`**

create table hub.execution\_artifacts (  
  artifact\_id uuid primary key,  
  run\_id uuid not null references hub.execution\_runs(run\_id) on delete cascade,  
  tenant\_id uuid not null references core.tenants(tenant\_id) on delete cascade,  
  artifact\_type text not null,  
  storage\_ref text not null,  
  schema\_hash text,  
  visibility text not null default 'tenant' check (visibility in ('internal','tenant','public')),  
  produced\_at timestamptz not null default now()  
);  
create index idx\_execution\_artifacts\_run on hub.execution\_artifacts (run\_id);

---

# **4\. Capability registry tables**

## **`registry.skill_definitions`**

create table registry.skill\_definitions (  
  skill\_id uuid primary key,  
  registry\_key text unique not null,  
  name text not null,  
  display\_name text not null,  
  domain text not null,  
  description text not null,  
  status text not null check (status in ('active','restricted','deprecated','disabled')),  
  maturity text not null,  
  owner text not null,  
  version text not null,  
  created\_at timestamptz not null default now()  
);

## **`registry.skill_manifests`**

create table registry.skill\_manifests (  
  manifest\_id uuid primary key,  
  skill\_id uuid not null references registry.skill\_definitions(skill\_id) on delete cascade,  
  version text not null,  
  tool\_required text not null,  
  execution\_type text not null,  
  command text not null,  
  args\_template jsonb not null,  
  input\_schema jsonb not null,  
  output\_schema jsonb not null,  
  timeout\_seconds integer not null,  
  retry\_policy jsonb not null default '{}'::jsonb,  
  forbidden\_flags jsonb not null default '\[\]'::jsonb,  
  side\_effect\_class text not null,  
  requires\_forma\_authorized\_execution boolean not null default true,  
  substitution\_policy text not null default 'forbid',  
  created\_at timestamptz not null default now(),  
  deprecated\_at timestamptz,  
  unique (skill\_id, version)  
);  
create index idx\_skill\_manifests\_skill on registry.skill\_manifests (skill\_id, version);

## **`registry.api_definitions`**

create table registry.api\_definitions (  
  api\_id uuid primary key,  
  name text unique not null,  
  provider text not null,  
  surface\_class text not null,  
  auth\_mode text not null,  
  input\_schema jsonb not null,  
  output\_schema jsonb not null,  
  rate\_limit\_class text,  
  status text not null,  
  version text not null,  
  created\_at timestamptz not null default now()  
);

## **`registry.playbook_templates`**

create table registry.playbook\_templates (  
  playbook\_id uuid primary key,  
  name text unique not null,  
  domain text not null,  
  goal\_class text not null,  
  allowed\_skills jsonb not null default '\[\]'::jsonb,  
  allowed\_apis jsonb not null default '\[\]'::jsonb,  
  allowed\_step\_classes jsonb not null default '\[\]'::jsonb,  
  forbidden\_step\_classes jsonb not null default '\[\]'::jsonb,  
  preconditions jsonb not null default '\[\]'::jsonb,  
  health\_checks jsonb not null default '\[\]'::jsonb,  
  rollback\_strategy jsonb not null default '{}'::jsonb,  
  checkpoint\_policy jsonb not null default '{}'::jsonb,  
  human\_gate\_rules jsonb not null default '\[\]'::jsonb,  
  version text not null,  
  created\_at timestamptz not null default now()  
);

## **`registry.capability_policies`**

create table registry.capability\_policies (  
  policy\_id uuid primary key,  
  tenant\_id uuid references core.tenants(tenant\_id) on delete cascade,  
  domain text not null,  
  allowed\_skill\_ids jsonb not null default '\[\]'::jsonb,  
  allowed\_api\_ids jsonb not null default '\[\]'::jsonb,  
  forbidden\_skill\_ids jsonb not null default '\[\]'::jsonb,  
  forbidden\_api\_ids jsonb not null default '\[\]'::jsonb,  
  forbidden\_flags jsonb not null default '\[\]'::jsonb,  
  max\_timeout\_seconds integer,  
  max\_attempts integer,  
  requires\_human\_gate\_for jsonb not null default '\[\]'::jsonb,  
  created\_at timestamptz not null default now()  
);

## **`registry.secret_scopes`**

create table registry.secret\_scopes (  
  secret\_scope\_id uuid primary key,  
  name text unique not null,  
  allowed\_agent\_classes jsonb not null default '\[\]'::jsonb,  
  allowed\_skill\_ids jsonb not null default '\[\]'::jsonb,  
  allowed\_api\_ids jsonb not null default '\[\]'::jsonb,  
  secret\_keys jsonb not null default '\[\]'::jsonb,  
  issuance\_policy jsonb not null default '{}'::jsonb,  
  expiry\_policy jsonb not null default '{}'::jsonb,  
  created\_at timestamptz not null default now()  
);

## **`registry.capability_evidence`**

create table registry.capability\_evidence (  
  evidence\_id uuid primary key,  
  capability\_type text not null check (capability\_type in ('skill','api','playbook')),  
  capability\_ref uuid not null,  
  tenant\_id uuid references core.tenants(tenant\_id) on delete cascade,  
  environment\_scope text,  
  run\_id uuid references hub.execution\_runs(run\_id) on delete set null,  
  success boolean not null,  
  duration\_ms integer,  
  schema\_match boolean,  
  policy\_violation boolean not null default false,  
  drift\_flags jsonb not null default '\[\]'::jsonb,  
  recorded\_at timestamptz not null default now()  
);  
create index idx\_capability\_evidence\_ref on registry.capability\_evidence (capability\_type, capability\_ref, recorded\_at desc);

## **`registry.capability_annotations`**

create table registry.capability\_annotations (  
  annotation\_id uuid primary key,  
  capability\_type text not null check (capability\_type in ('skill','api','playbook')),  
  capability\_ref uuid not null,  
  annotation\_type text not null,  
  recommendation text,  
  confidence numeric(5,4),  
  notes text,  
  drift\_flags jsonb not null default '\[\]'::jsonb,  
  last\_verified\_at timestamptz,  
  written\_by text not null,  
  created\_at timestamptz not null default now()  
);  
create index idx\_capability\_annotations\_ref on registry.capability\_annotations (capability\_type, capability\_ref, created\_at desc);

---

# **5\. FunctionGemma tables**

## **`registry.agent_cards`**

create table registry.agent\_cards (  
  agent\_card\_id uuid primary key,  
  agent\_id uuid not null,  
  agent\_class text not null,  
  responsibility\_domain text not null,  
  current\_goal text not null,  
  requested\_mode text not null,  
  context\_refs jsonb not null default '\[\]'::jsonb,  
  experience\_summary\_ref uuid,  
  constraint\_profile jsonb not null default '{}'::jsonb,  
  issued\_at timestamptz not null default now()  
);

## **`registry.capability_selection_requests`**

create table registry.capability\_selection\_requests (  
  request\_id uuid primary key,  
  agent\_card\_id uuid not null references registry.agent\_cards(agent\_card\_id) on delete cascade,  
  intent\_id uuid not null references hub.kosmos\_intents(intent\_id) on delete cascade,  
  tenant\_id uuid not null references core.tenants(tenant\_id) on delete cascade,  
  domain text not null,  
  goal\_class text not null,  
  requested\_mode text not null,  
  candidate\_constraints jsonb not null default '{}'::jsonb,  
  environment\_scope text,  
  created\_at timestamptz not null default now()  
);

## **`registry.capability_selection_results`**

create table registry.capability\_selection\_results (  
  selection\_id uuid primary key,  
  request\_id uuid not null references registry.capability\_selection\_requests(request\_id) on delete cascade,  
  recommended\_playbook\_id uuid references registry.playbook\_templates(playbook\_id) on delete set null,  
  recommended\_skills jsonb not null default '\[\]'::jsonb,  
  recommended\_apis jsonb not null default '\[\]'::jsonb,  
  selection\_rationale jsonb not null default '{}'::jsonb,  
  confidence numeric(5,4),  
  alternatives jsonb not null default '\[\]'::jsonb,  
  requires\_human\_gate boolean not null default false,  
  generated\_at timestamptz not null default now()  
);

## **`registry.lease_assembly_records`**

create table registry.lease\_assembly\_records (  
  assembly\_id uuid primary key,  
  selection\_id uuid not null references registry.capability\_selection\_results(selection\_id) on delete cascade,  
  playbook\_id uuid references registry.playbook\_templates(playbook\_id) on delete set null,  
  selected\_skill\_ids jsonb not null default '\[\]'::jsonb,  
  selected\_api\_ids jsonb not null default '\[\]'::jsonb,  
  selected\_secret\_scope\_ids jsonb not null default '\[\]'::jsonb,  
  constraints\_applied jsonb not null default '{}'::jsonb,  
  registry\_versions\_used jsonb not null default '{}'::jsonb,  
  assembled\_at timestamptz not null default now()  
);

---

# **6\. Agent substrate tables**

## **`agents.agent_definitions`**

create table agents.agent\_definitions (  
  agent\_id uuid primary key,  
  name text not null,  
  agent\_class text not null,  
  responsibility\_domain text not null,  
  execution\_discipline text not null,  
  allowed\_modes jsonb not null default '\[\]'::jsonb,  
  native\_skills jsonb not null default '\["hub\_dispatch","secrets\_store\_access"\]'::jsonb,  
  native\_secret\_scopes jsonb not null default '\[\]'::jsonb,  
  state\_schema jsonb not null default '{}'::jsonb,  
  experience\_namespace text not null,  
  lifecycle\_rules jsonb not null default '{}'::jsonb,  
  version text not null,  
  created\_at timestamptz not null default now()  
);

## **`agents.agent_archive_records`**

create table agents.agent\_archive\_records (  
  archive\_id uuid primary key,  
  agent\_id uuid not null references agents.agent\_definitions(agent\_id) on delete cascade,  
  version text not null,  
  definition\_ref uuid not null references agents.agent\_definitions(agent\_id) on delete cascade,  
  experience\_memory\_ref uuid,  
  status text not null check (status in ('archived','active','deprecated')),  
  last\_activated\_at timestamptz,  
  last\_unloaded\_at timestamptz  
);

## **`agents.agent_runtime_states`**

create table agents.agent\_runtime\_states (  
  runtime\_id uuid primary key,  
  agent\_id uuid not null references agents.agent\_definitions(agent\_id) on delete cascade,  
  archive\_id uuid not null references agents.agent\_archive\_records(archive\_id) on delete cascade,  
  tenant\_id uuid not null references core.tenants(tenant\_id) on delete cascade,  
  session\_id uuid references core.sessions(session\_id) on delete cascade,  
  current\_task\_id uuid,  
  current\_mode text not null,  
  current\_phase text,  
  active\_lease\_id uuid references hub.execution\_leases(lease\_id) on delete set null,  
  attempt\_counter integer not null default 0,  
  checkpoint\_ref uuid,  
  status text not null check (status in ('idle','running','waiting','completed','failed','timeout')),  
  started\_at timestamptz not null default now(),  
  updated\_at timestamptz not null default now()  
);  
create index idx\_agent\_runtime\_states\_agent on agents.agent\_runtime\_states (agent\_id, status);

## **`agents.agent_checkpoints`**

create table agents.agent\_checkpoints (  
  checkpoint\_id uuid primary key,  
  runtime\_id uuid not null references agents.agent\_runtime\_states(runtime\_id) on delete cascade,  
  phase text not null,  
  state\_snapshot\_ref text not null,  
  reasoning\_summary text,  
  next\_expected\_transition text,  
  created\_at timestamptz not null default now()  
);  
create index idx\_agent\_checkpoints\_runtime on agents.agent\_checkpoints (runtime\_id, created\_at desc);

## **`agents.agent_lifecycle_events`**

create table agents.agent\_lifecycle\_events (  
  event\_id uuid primary key,  
  agent\_id uuid not null references agents.agent\_definitions(agent\_id) on delete cascade,  
  runtime\_id uuid references agents.agent\_runtime\_states(runtime\_id) on delete cascade,  
  event\_type text not null,  
  from\_state text,  
  to\_state text,  
  reason text,  
  recorded\_at timestamptz not null default now()  
);  
create index idx\_agent\_lifecycle\_events\_agent on agents.agent\_lifecycle\_events (agent\_id, recorded\_at desc);

---

# **7\. Intrinsic experience memory tables**

## **`memory.agent_experience_nodes`**

create table memory.agent\_experience\_nodes (  
  experience\_node\_id uuid primary key,  
  agent\_id uuid not null references agents.agent\_definitions(agent\_id) on delete cascade,  
  domain text not null,  
  pattern\_type text not null,  
  statement text not null,  
  context\_hash text not null,  
  alpha numeric(10,4) not null default 0,  
  beta numeric(10,4) not null default 0,  
  last\_used\_at timestamptz,  
  weight numeric(10,4) not null default 0,  
  decay\_half\_life integer not null default 2592000,  
  source\_run\_ids jsonb not null default '\[\]'::jsonb,  
  status text not null default 'active' check (status in ('active','demoted','retired'))  
);  
create index idx\_agent\_experience\_nodes\_agent on memory.agent\_experience\_nodes (agent\_id, domain, status);

## **`memory.agent_experience_edges`**

create table memory.agent\_experience\_edges (  
  edge\_id uuid primary key,  
  agent\_id uuid not null references agents.agent\_definitions(agent\_id) on delete cascade,  
  from\_node\_id uuid not null references memory.agent\_experience\_nodes(experience\_node\_id) on delete cascade,  
  to\_node\_id uuid not null references memory.agent\_experience\_nodes(experience\_node\_id) on delete cascade,  
  relation\_type text not null,  
  weight numeric(10,4) not null default 0,  
  last\_reinforced\_at timestamptz  
);  
create index idx\_agent\_experience\_edges\_agent on memory.agent\_experience\_edges (agent\_id);

## **`memory.experience_update_events`**

create table memory.experience\_update\_events (  
  update\_id uuid primary key,  
  agent\_id uuid not null references agents.agent\_definitions(agent\_id) on delete cascade,  
  run\_id uuid references hub.execution\_runs(run\_id) on delete set null,  
  experience\_node\_id uuid not null references memory.agent\_experience\_nodes(experience\_node\_id) on delete cascade,  
  outcome text not null check (outcome in ('success','failure','partial')),  
  delta\_alpha numeric(10,4) not null default 0,  
  delta\_beta numeric(10,4) not null default 0,  
  decayed\_score\_before numeric(10,4),  
  score\_after numeric(10,4),  
  updated\_at timestamptz not null default now()  
);  
create index idx\_experience\_update\_events\_agent on memory.experience\_update\_events (agent\_id, updated\_at desc);

## **`memory.experience_summaries`**

create table memory.experience\_summaries (  
  summary\_id uuid primary key,  
  agent\_id uuid not null references agents.agent\_definitions(agent\_id) on delete cascade,  
  domain text not null,  
  top\_patterns jsonb not null default '\[\]'::jsonb,  
  demoted\_patterns jsonb not null default '\[\]'::jsonb,  
  recent\_failures jsonb not null default '\[\]'::jsonb,  
  preferred\_routes jsonb not null default '\[\]'::jsonb,  
  vendor\_reliability\_notes jsonb not null default '\[\]'::jsonb,  
  generated\_at timestamptz not null default now()  
);  
create index idx\_experience\_summaries\_agent on memory.experience\_summaries (agent\_id, generated\_at desc);

---

# **8\. AEP tables**

## **`aep.runtime_states`**

create table aep.runtime\_states (  
  runtime\_id uuid primary key,  
  agent\_id uuid not null references agents.agent\_definitions(agent\_id) on delete cascade,  
  task\_id uuid,  
  phase text not null,  
  planner\_state\_ref text,  
  auditor\_state\_ref text,  
  polisher\_state\_ref text,  
  current\_attempt integer not null default 0,  
  max\_attempts integer not null default 3,  
  active\_lease\_id uuid references hub.execution\_leases(lease\_id) on delete set null,  
  deployment\_plan\_id uuid,  
  audit\_required boolean not null default true,  
  status text not null check (status in ('running','waiting','completed','failed','timeout')),  
  updated\_at timestamptz not null default now()  
);

## **`aep.phase_events`**

create table aep.phase\_events (  
  phase\_event\_id uuid primary key,  
  runtime\_id uuid not null references aep.runtime\_states(runtime\_id) on delete cascade,  
  phase text not null,  
  input\_ref text,  
  output\_ref text,  
  decision text,  
  notes text,  
  recorded\_at timestamptz not null default now()  
);  
create index idx\_aep\_phase\_events\_runtime on aep.phase\_events (runtime\_id, recorded\_at);

## **`aep.outcome_envelopes`**

create table aep.outcome\_envelopes (  
  outcome\_id uuid primary key,  
  runtime\_id uuid not null references aep.runtime\_states(runtime\_id) on delete cascade,  
  success boolean not null,  
  artifact\_refs jsonb not null default '\[\]'::jsonb,  
  evidence\_refs jsonb not null default '\[\]'::jsonb,  
  audit\_summary jsonb not null default '{}'::jsonb,  
  next\_action text,  
  completed\_at timestamptz not null default now()  
);

---

# **9\. CNS tables**

## **`cns.runtime_states`**

create table cns.runtime\_states (  
  runtime\_id uuid primary key,  
  agent\_id uuid not null references agents.agent\_definitions(agent\_id) on delete cascade,  
  campaign\_id uuid,  
  line\_of\_inquiry text not null,  
  exploration\_mode text not null,  
  current\_checkpoint\_id uuid,  
  option\_pool\_ref text,  
  taste\_decision\_required boolean not null default false,  
  status text not null check (status in ('running','waiting','completed','failed','archived')),  
  updated\_at timestamptz not null default now()  
);

## **`cns.checkpoint_artifacts`**

create table cns.checkpoint\_artifacts (  
  checkpoint\_id uuid primary key,  
  runtime\_id uuid not null references cns.runtime\_states(runtime\_id) on delete cascade,  
  checkpoint\_type text not null,  
  artifact\_refs jsonb not null default '\[\]'::jsonb,  
  narrative\_summary text,  
  alternatives jsonb not null default '\[\]'::jsonb,  
  selection\_request text,  
  created\_at timestamptz not null default now()  
);

## **`cns.consultant_envelopes`**

create table cns.consultant\_envelopes (  
  consultant\_id uuid primary key,  
  runtime\_id uuid not null references cns.runtime\_states(runtime\_id) on delete cascade,  
  recommendation text not null,  
  alternatives jsonb not null default '\[\]'::jsonb,  
  evidence\_basis jsonb not null default '{}'::jsonb,  
  risk\_notes jsonb not null default '\[\]'::jsonb,  
  confidence text,  
  environment\_scope text,  
  recency\_window\_days integer,  
  created\_at timestamptz not null default now()  
);

---

# **10\. Responsibility and maintenance tables**

## **`ops.responsibility_agent_profiles`**

create table ops.responsibility\_agent\_profiles (  
  agent\_id uuid primary key references agents.agent\_definitions(agent\_id) on delete cascade,  
  responsibility\_domain text not null,  
  allowed\_modes jsonb not null default '\[\]'::jsonb,  
  preferred\_playbook\_classes jsonb not null default '\[\]'::jsonb,  
  experience\_namespace text not null,  
  maintenance\_pair\_agent\_id uuid,  
  status text not null default 'active'  
);

## **`ops.resource_agent_profiles`**

create table ops.resource\_agent\_profiles (  
  agent\_id uuid primary key references agents.agent\_definitions(agent\_id) on delete cascade,  
  resource\_domain text not null,  
  managed\_surfaces jsonb not null default '\[\]'::jsonb,  
  maintenance\_playbook\_classes jsonb not null default '\[\]'::jsonb,  
  allowed\_observation\_classes jsonb not null default '\[\]'::jsonb,  
  escalation\_targets jsonb not null default '\[\]'::jsonb,  
  status text not null default 'active'  
);

## **`ops.maintenance_runbooks`**

create table ops.maintenance\_runbooks (  
  runbook\_id uuid primary key,  
  resource\_domain text not null,  
  trigger\_type text not null,  
  allowed\_operations jsonb not null default '\[\]'::jsonb,  
  health\_checks jsonb not null default '\[\]'::jsonb,  
  rollback\_rules jsonb not null default '{}'::jsonb,  
  checkpoint\_policy jsonb not null default '{}'::jsonb,  
  requires\_human\_gate boolean not null default false,  
  version text not null,  
  created\_at timestamptz not null default now()  
);

---

# **11\. Deployment tables**

## **`hub.deployment_plans`**

create table hub.deployment\_plans (  
  deployment\_plan\_id uuid primary key,  
  environment text not null,  
  target\_surface text not null,  
  allowed\_operations jsonb not null default '\[\]'::jsonb,  
  forbidden\_operations jsonb not null default '\[\]'::jsonb,  
  preconditions jsonb not null default '\[\]'::jsonb,  
  health\_checks jsonb not null default '\[\]'::jsonb,  
  rollback\_strategy jsonb not null default '{}'::jsonb,  
  promotion\_rules jsonb not null default '{}'::jsonb,  
  max\_step\_timeout integer not null,  
  max\_total\_duration integer not null,  
  requires\_human\_gate\_for jsonb not null default '\[\]'::jsonb,  
  checkpoint\_policy jsonb not null default '{}'::jsonb,  
  created\_at timestamptz not null default now()  
);

## **`hub.deployment_step_results`**

create table hub.deployment\_step\_results (  
  step\_result\_id uuid primary key,  
  deployment\_plan\_id uuid not null references hub.deployment\_plans(deployment\_plan\_id) on delete cascade,  
  run\_id uuid not null references hub.execution\_runs(run\_id) on delete cascade,  
  operation text not null,  
  observed\_state jsonb not null default '{}'::jsonb,  
  decision\_taken text,  
  rollback\_triggered boolean not null default false,  
  recorded\_at timestamptz not null default now()  
);

---

# **12\. Native skills table**

## **`registry.native_skill_definitions`**

create table registry.native\_skill\_definitions (  
  native\_skill\_id uuid primary key,  
  name text unique not null,  
  description text not null,  
  input\_schema jsonb not null,  
  output\_schema jsonb not null,  
  allowed\_agent\_classes jsonb not null default '\[\]'::jsonb,  
  permanent boolean not null default true  
);

Seed with:

* `hub_dispatch`  
* `secrets_store_access`

---

# **13\. Directus posture**

Put into Directus first:

* `core.tenants`  
* `registry.skill_definitions`  
* `registry.skill_manifests`  
* `registry.api_definitions`  
* `registry.playbook_templates`  
* `registry.capability_annotations`  
* `registry.capability_evidence`  
* `agents.agent_definitions`  
* `ops.responsibility_agent_profiles`  
* `ops.resource_agent_profiles`  
* `ops.maintenance_runbooks`

Keep out of Directus UI initially unless needed:

* `hub.execution_steps`  
* `memory.agent_experience_edges`  
* `aep.phase_events`  
* `cns.checkpoint_artifacts`

Those are operationally noisy.

---

# **14\. First implementation order**

Build in this order:

1. `core.tenants`, `core.users`, `core.sessions`  
2. `registry.skill_definitions`, `registry.skill_manifests`, `registry.api_definitions`  
3. `registry.playbook_templates`, `registry.capability_policies`, `registry.secret_scopes`  
4. `hub.kosmos_intents`, `hub.dispatch_requests`, `hub.execution_leases`  
5. `hub.execution_runs`, `hub.execution_steps`, `hub.execution_artifacts`  
6. `agents.agent_definitions`, `agents.agent_archive_records`, `agents.agent_runtime_states`  
7. `memory.agent_experience_nodes`, `memory.experience_update_events`, `memory.experience_summaries`  
8. `registry.agent_cards`, `registry.capability_selection_requests`, `registry.capability_selection_results`  
9. `aep.*`  
10. `cns.*`  
11. `ops.*`  
12. `hub.deployment_*`

---

# **15\. The production law this schema enforces**

* agents permanently own only `hub_dispatch` and `secrets_store_access`  
* all real execution goes through `ExecutionLease`  
* registry is the system of record  
* intrinsic agent experience is separate from shared evidence  
* AEP and CNS are advanced resident agents, not apps  
* responsibility and maintenance agents share the same substrate with different profiles

If you want the next artifact, I’ll turn this into a **ready-to-run SQL migration pack** with enums, indexes, and foreign-key order so you can apply it directly to Postgres.

