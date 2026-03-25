# Circuittelligence OS: TURNSTILE v1 Spec

## **1. Core Concept**
TURNSTILE is the deterministic epistemic classifier sitting at the very perimeter of the OS control plane. It evaluates every incoming proposal—whether from a human user, an embodied agent, a scheduled cron process, or a system maintenance trigger—to determine its inherent nature *before* it reaches FORMA for authorization.

## **2. Epistemic Classification Categories**
Every proposal is strictly and immutably classified into exactly one of the following categories:
*   **S (Speculation):** A hypothesis, untested theory, or counterfactual ("What if we rewrote the auth service in Go?").
*   **E (Evidence):** Validated data, operational logs, or test results ("The Cloudflare worker returned a 500 error at 14:02").
*   **O (Option):** A generated alternative, strategic path, or creative draft ("Here are three proposed headlines for the campaign").
*   **Q (Question):** A request for information, clarification, or search ("What is the current version of the Notion API we support?").
*   **T (Execution Request):** A proposal explicitly requiring external action, tool invocation, or system mutation ("Deploy the updated worker to production").
*   **K (Knowledge Candidate):** Information proposed for permanent inclusion into the canonical memory (LOCI/ALETHEIA).

## **3. Operational Outputs**
TURNSTILE outputs a structured classification packet containing:
1.  `proposal_class`: The determined category (S, E, O, Q, T, K).
2.  `target_domain`: The business or system domain affected (e.g., devops, sales, infrastructure).
3.  `transition_class`: The required next state or routing gate.
4.  `stamp`: The immediate action required by the control plane (e.g., `REVIEW`, `PASS_TO_FORMA`, `REJECT`).

## **4. Strict Invariants**
*   **No Execution Authority:** TURNSTILE *never* authorizes execution; it only classifies the *intent* of the proposal.
*   **Mandatory FORMA Routing:** Any proposal classified as `T` (Execution Request) or `K` (Knowledge Candidate) must immediately and unavoidably proceed to FORMA for strict epistemic validation against tenant policies and capability boundaries. If it bypasses FORMA, the HUB will instantly reject it.
