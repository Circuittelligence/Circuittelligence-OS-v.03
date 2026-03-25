# Circuittelligence OS: Capability Registry Spec

## **1. Core Concept**
The Capability Registry is the Postgres-backed dynamic ledger containing all authorized capabilities for the OS. It abandons the "dynamic file system" tool lists in favor of a canonical database. It serves as the auditable system of record for skills, APIs, playbooks, policies, secrets, and shared evidence.

## **2. Required Substrates**
1.  **Skills (`SkillDefinition` / `SkillManifest`):** The canonical identity and immutable, versioned execution contract for processes, MCP modules, Python modules, or CLI bridges. The `SkillManifest` dictates the exact execution type, inputs, outputs, timeout, side effects, and authorization requirements.
2.  **APIs (`ApiDefinition`):** The new execution-type extension representing SaaS, vendor integrations, and service contracts (e.g., Notion, GitHub, Cloudflare APIs). These define the HTTP method, path template, auth mode, secret scope, input/output schemas, and rate limit classes.
3.  **Playbooks (`PlaybookTemplate`):** Approved, pre-authored methods of use, not just tool identities. Playbooks combine allowed skills, allowed APIs, forbidden step classes, preconditions, rollback strategies, health checks, checkpoint policies, and human-gate rules.
4.  **Policies (`CapabilityPolicy`):** Tenant-scoped bindings mapping business domains to allowed or forbidden skills and APIs. They define the maximum timeout, attempt limits, and specific conditions triggering human review.
5.  **Secrets (`SecretScope`):** The explicit, auditable mapping of what secrets may be injected for a capability class. They define allowed agent classes, allowed skill/API IDs, the exact secret keys required, and their issuance/expiry policies.
6.  **Evidence (`CapabilityEvidence`):** Shared institutional evidence (success rates, schema matches, policy violations) continuously derived from HUB execution runs (`ExecutionRun`). This represents the platform's overall health and reliability for a given tool/API.
7.  **Annotations (`CapabilityAnnotation`):** Librarian and FunctionGemma annotations written back into the registry after verifying capability drift, performance degradation, or schema mismatches. Annotations define recommendations, confidence scores, and specific `drift_flags` (e.g., `schema_mismatch`, `timeout_frequent`, `auth_failures`).

## **3. Versioning & Audit Rules**
*   All `SkillManifest` and `ApiDefinition` updates are versioned immutably. Modifying an existing contract requires a new version string.
*   Changes to `SecretScope` bindings or `CapabilityPolicy` trigger an immediate audit log and invalidate active `ExecutionLease`s relying on the modified capability.
*   Playbooks (`PlaybookTemplate`) represent the highest level of human-authored governance and are strictly versioned.
*   Evidence (`CapabilityEvidence`) is appended only; existing rows are never mutated or deleted.

## **4. Substitution Policies**
The `SkillManifest` enforces a `substitution_policy`. If an execution fails and the policy is `forbid`, FunctionGemma cannot issue a lease for an alternate tool. If `allow`, an alternate ranked skill (e.g., a fallback API) can be selected in subsequent `ExecutionLease` assemblies.
