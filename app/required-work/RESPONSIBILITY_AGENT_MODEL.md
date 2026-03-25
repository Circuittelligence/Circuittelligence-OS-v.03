# Circuittelligence OS: Responsibility Agent Model

## **1. Core Concept**
Responsibility Agents are domain-specific operating agents that manage the core business functions of the organization. They share the identical underlying `AgentSubstrate` (Durable Objects, strict checkpoints, `hub_dispatch`) as advanced agents like AEP or CNS, but operate with much narrower, specialized `ResponsibilityAgentProfile`s and execution disciplines. They run the business day-to-day.

## **2. Standard Pattern (`ResponsibilityAgentProfile`)**
All Responsibility Agents conform to the `ResponsibilityAgentProfile` schema in Postgres:
*   **Responsibility Domain:** A strict, non-overlapping area of business logic (e.g., Sales, Content, Research, Ops).
*   **Allowed Modes:** Specific operational modes the agent is permitted to enter (e.g., `drafting`, `analyzing`, `scheduling`).
*   **Preferred Playbook Classes:** Pre-authorized playbook templates for their domain, optimizing FunctionGemma's ranking.
*   **Experience Namespace:** An isolated domain for their intrinsic memory updates (e.g., the Proposal Agent's success at closing deals doesn't bleed into the Research Agent's memory of source reliability).
*   **Maintenance Pairing:** An optional link to a specific `ResourceAgentProfile` (e.g., the Ops Agent might be paired with the Workspace Maintenance Agent).

## **3. Canonical Examples (The Minimal Agent Set)**
1.  **Architect Agent:** System design, synthesis, and decision framing. Heavily uses Consultant Mode to synthesize AEP/CNS evidence.
2.  **Research Agent:** Evidence gathering, source triage, and brief synthesis. **Invariant:** No canonical write capability without a strict FORMA path. Mostly read-only API/process skills.
3.  **Content Agent:** Drafts, campaign assets, messaging variants. **Invariant:** Produces checkpoint outputs for human selection; no autonomous publishing by default.
4.  **Proposal / Sales Agent:** Proposal assembly, pricing modeling, outreach drafts, qualification support, and CRM artifact generation.
5.  **Client Delivery Agent:** Deliverables compilation, project execution coordination, and client-facing document routing.
6.  **Ops Agent:** Scheduling, internal coordination, workflow planning, and recurring administrative workflows (e.g., calendar APIs, task manager APIs).
