# Circuittelligence OS: Resource & Maintenance Agent Model

## **1. Core Concept**
Resource and Maintenance Agents are dedicated exclusively to preserving the health, integrity, and stability of the system's infrastructure and external vendor surfaces. They operate automatically in the background, preventing founder drag, detecting capability drift, and ensuring the execution layer remains highly deterministic.

## **2. Standard Pattern (`ResourceAgentProfile`)**
All Maintenance Agents conform to the `ResourceAgentProfile` schema:
*   **Resource Domain:** The specific infrastructure or system wing they manage (e.g., Postgres, Cloudflare, Workspace, Registry).
*   **Managed Surfaces:** The exact systems, endpoints, or APIs they are authorized to monitor.
*   **Maintenance Playbooks:** Pre-authorized health-check, rollback, or repair playbooks defined via `MaintenanceRunbook` (e.g., restart a failed worker, flag a deprecated API).
*   **Allowed Observation Classes:** The types of logs, errors, or evidence they can read (e.g., `hub.execution_steps`, `capability_evidence`).
*   **Escalation Targets:** Defines when human intervention is absolutely required (e.g., severe drift, unrecoverable platform outage, unauthorized access attempts).

## **3. Canonical Examples**
1.  **HUB Maintenance Agent:** Monitors execution anomalies, manifest drift, lease failures, kernel health, and runtime regressions.
2.  **Registry / Librarian Maintenance Agent:** Audits skill/API annotation quality, aggregates capability evidence, flags stale or deprecated records, detects semantic capability drift, and updates system-wide recommendations.
3.  **Platform Maintenance Agent:** Monitors the physical Cloudflare infrastructure, Directus admin APIs, Postgres database health, deployment logs, and overall environment integrity.
4.  **Workspace Maintenance Agent:** Automates internal Google Workspace administration, inbox triage, calendar hygiene, document indexing, and meeting summary writing.
