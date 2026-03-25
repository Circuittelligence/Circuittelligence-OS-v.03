# Circuittelligence OS: Librarian Observation Spec

## **1. Core Concept**
The Librarian (often implemented via the `Registry / Librarian Maintenance Agent`) is the vital feedback mechanism that closes the execution loop of the OS. Its purpose is to continuously observe HUB execution runs, analyze empirical evidence, detect capability drift, and update the Capability Registry with annotations. It ensures the Registry reflects the true, current operational reality of the platform, not just the theoretical manifests.

## **2. Observation Cycle**
1.  **Evidence Ingestion:** The HUB writes immutable `ExecutionRun` and `ExecutionStep` records. The Librarian parses these logs to generate structured `CapabilityEvidence` entries (e.g., success, duration, schema match, policy violation flags).
2.  **Drift Detection:** The Librarian compares recent empirical evidence against the canonical `SkillManifest` or `ApiDefinition`. It actively looks for:
    *   Unexpected schema changes (e.g., an API suddenly returning new fields).
    *   Latency spikes (`duration_ms` exceeding historical norms).
    *   Elevated failure rates or auth rejections.
    These are categorized as specific `drift_flags`.
3.  **Annotation Writing:** The Librarian writes `CapabilityAnnotation` records back into the Registry. These annotations update:
    *   `recommendation`: The Librarian's assessment (e.g., `stable`, `requires_review`, `deprecate_v1`).
    *   `confidence`: A numerical score (0-1) reflecting the statistical reliability of the capability.
    *   `last_verified_at`: Timestamp of the observation.
4.  **Experience Memory Sync:** Concurrently, the specific executing agent's intrinsic memory (`ExperienceUpdateEvent`) is updated by the `ExperienceMemoryService`, reinforcing or demoting its local behavioral patterns based on the same HUB evidence.

## **3. Annotation Taxonomy**
*   **`drift_flags`:** Specific, programmatic identifiers for issues observed. Examples: `schema_mismatch`, `timeout_frequent`, `auth_failures`, `unexpected_side_effects`.
*   **`recommendation`:** Actionable flags that FunctionGemma and Operators consume.

## **4. Strict Invariants**
*   **No Execution Interference:** The Librarian cannot alter, intercept, or modify an actively executing `KosmosIntent` or `ExecutionLease`. It is purely an observer and annotator.
*   **Evidence-Based Only:** Annotations and confidence scores must be derived algorithmically from recorded HUB evidence (`ExecutionRun`), never from LLM speculation or assumption.
