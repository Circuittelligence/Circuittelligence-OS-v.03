# Circuittelligence OS: CNS Agent Runtime Spec

## **1. Core Concept**
The Circuittelligence Nervous System (CNS) Agent is an advanced, resident exploratory agent focused on research, framing, content generation, and option synthesis. While AEP focuses on hard mutations (code, infrastructure), CNS focuses on knowledge synthesis, strategic options, and "taste-gated" outputs. It operates under a softer, creative contract, but remains strictly bounded by the OS's epistemic gates (TURNSTILE/FORMA).

## **2. Runtime Phasing**
The CNS Agent's `CnsRuntimeState` moves through specific exploratory phases:
1.  **Research (`research`):** Explores data sources using `hub_dispatch` to lease web-fetch, document-parse, or specific SaaS API capabilities.
2.  **Frame Generation (`frame_generation`):** Synthesizes raw data into structured frames or analytical perspectives.
3.  **Option Generation (`option_generation`):** Generates multiple distinct options or alternatives.
4.  **Checkpointing (`checkpoint`):** Outputs a formal `CnsCheckpointArtifact` containing `artifact_refs`, a `narrative_summary`, and explicitly generated `alternatives`.
5.  **Consultant Review (`consultant_review`):** If configured, the CNS agent uses "Consultant Mode" to engage a secondary, specialized advisory LLM (e.g., an Architect or specialized expert model). The `CnsConsultantEnvelope` captures the `recommendation`, `evidence_basis`, `risk_notes`, and `confidence`.
6.  **Taste Gate (`taste_gate`):** Presents the best checkpoints and consultant recommendations for human selection or approval (if `requires_human_gate` is true).
7.  **Revision (`revision`):** Iterates based on explicit human feedback or consultant risk flags.
8.  **Finalize (`finalize`):** Generates the final output artifact and concludes the runtime state.

## **3. Operational Boundaries & Invariants**
*   **No Autonomous Mutation:** The CNS Agent is generally forbidden from executing destructive or hard-mutation operations (`side_effect_class: external_mutation`). It generates checkpoints, options, and drafts.
*   **Consultant Separation:** Consultant Mode is strictly advisory. The consulting LLM cannot execute tools, and the CNS agent retains final synthesis authority.
*   **Human-in-the-Loop:** CNS workflows frequently utilize `taste_decision_required` to force a human review before publishing campaigns or finalizing strategic documents.
