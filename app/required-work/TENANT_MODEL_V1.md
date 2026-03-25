# Circuittelligence OS: Tenant Model v1

## **1. Core Concept**
Circuittelligence OS is explicitly designed for scale as a multi-tenant platform. It ensures impenetrable, hard boundaries between client environments while maintaining a single, shared, deterministic OS kernel. The fundamental law is: The client owns the data; Circuittelligence owns the capability infrastructure.

## **2. Isolation Dimensions**
Every component in the architecture enforces isolation:
1.  **Identity:** Separate users, roles, and sessions per tenant (`core.tenants`, `core.users`, `core.sessions`).
2.  **Execution & Authority:** `KosmosIntent`s, `ExecutionLease`s, and `ExecutionRun`s are strictly scoped by `tenant_id`. An agent operating under Tenant A cannot request capabilities or access data belonging to Tenant B.
3.  **Data (Logical & Physical):** Tenant data boundaries are enforced logically via Postgres schemas or Row-Level Security (RLS) policies. Physical isolation is enforced via Cloudflare subdomain routing and Worker environment bindings.
4.  **Policies & Secrets:** Domain policies (`registry.capability_policies`) and credentials (`registry.secret_scopes`) are entirely tenant-specific.
5.  **Artifacts:** Files stored in R2 (`ExecutionArtifact`) are partitioned by tenant namespace.

## **3. Shared vs. Isolated Architecture**
*   **Shared (The OS):** The canonical codebase, the kernel logic (TURNSTILE, FORMA, HUB, FunctionGemma logic), the generic agent definitions, the manifest schemas, and the overarching Postgres schema structure.
*   **Tenant-Isolated (The Data):** Tenant identity, injected secrets, active sessions, custom domain policies, execution history (runs/steps), intrinsic experience memory (where appropriate or isolated per tenant), and routing subdomains.

## **4. Three Deployment Modes**
The platform supports three distinct deployment models to accommodate varying client security postures:
1.  **Shared Platform Hosted (Default Mode):** One canonical codebase deployed to one Cloudflare platform. Separate tenant configurations and data boundaries enforce isolation.
2.  **Dedicated Hosted Tenant (High Security):** The exact same OS architecture, but provisioned on dedicated deployment/compute resources for larger or more sensitive clients requiring stronger physical isolation.
3.  **Self-Hosted Derivative (Rare Mode):** Release artifacts are delivered to the client to run on their own infrastructure. The system is still governed by the exact same contracts, manifests, and epistemic gates.
