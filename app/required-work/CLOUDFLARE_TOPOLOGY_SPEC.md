# Circuittelligence OS: Cloudflare Topology Spec

## **1. Core Concept**
Circuittelligence OS operates as a protected multi-tenant control plane deployed natively on Cloudflare's global network. It strictly separates the public brand narrative from the protected operating surface, utilizing Workers, Durable Objects, and R2 to enforce isolation, low latency, and deterministic state management.

## **2. Surface Boundaries & Routing**
*   **Public Narrative Surface (`circuittelligence.com`):** Handles brand, public narrative, proof, marketing, and contact. Unauthenticated visitors are routed here or see a login page linking to `.net`.
*   **Protected Operating Surface (`circuittelligence.net`):** Handles client login, operator login, tenant entry, protected APIs, and the application runtime.
*   **Tenant Routing Model:** Each client receives a hard tenant boundary (e.g., `client-a.circuittelligence.net`, `ops.circuittelligence.net`). Every single request resolves immediately to a specific `tenant_id`, `user_id`, `session_id`, and `environment`. There is zero implicit tenancy.

## **3. Component Map & Responsibilities**
1.  **Workers (Front Control Layer):** The API surface. Handles TURNSTILE classification, FORMA-adjacent gating, `KosmosIntent` creation, tenant routing, request normalization, and auth-aware entry.
2.  **Durable Objects / Agents Runtime (The Corporeal Body):** The stateful embodiment of the agents. DOs host the live agent state (`AgentRuntimeState`), checkpoints, recurring loops, long-running bounded workflows, and NOSTOS return-state handling. They ensure that an agent's context and execution phase survive across requests.
3.  **R2 (Artifact Storage):** Object storage for `ExecutionArtifact`s (e.g., generated files, evidence bundles, release artifacts). R2 is *never* the system of record; it only holds blobs referenced by Postgres.
4.  **Queues (Async Processing):** Handles heavy background work, Librarian annotation tasks, delayed retries, and non-blocking evidence writes back to Postgres.
5.  **Secrets / Bindings:** Tenant- or environment-scoped credentials, API tokens, and service bindings securely injected only when authorized by a `SecretScope` via an `ExecutionLease`.

## **4. External Persistent Systems (The Data Plane)**
*   **Postgres:** The core durable system of record. Holds tenants, users, intents, leases, execution runs, the Capability Registry, the Agent Archive, and Intrinsic Experience Memory.
*   **Directus:** The structured management surface sitting entirely on top of Postgres. It serves as the admin console, operator UI, and collection editor. It *never* owns execution law; it only exposes structured data.
