# Circuittelligence OS: KOSMOS Intent Schema

## **1. Core Concept**
The `KosmosIntent` is the strict execution contract passed from the deterministic epistemic gates (FORMA) into the execution layer (HUB, FunctionGemma, Agents). It represents a formally authorized unit of work that the system must fulfill. It is the fundamental atom of action in Circuittelligence OS.

## **2. Structural Contract**
The `KosmosIntent` rigorously bounds what an agent can request capabilities for.
*   **Identity:** `intent_id` (UUID), `tenant_id` (UUID - explicit multi-tenant isolation), `agent_id` (optional if originating before agent assignment), `session_id` (UUID - active session scope).
*   **Scope:** `domain` (e.g., `devops`, `content_creation`, `data_etl`, `communications`), `target_mode` (e.g., `execution`, `deployment`, `consultation`, `creative_checkpoint`).
*   **Objective:** `requested_outcome` (the high-level goal text), `execution_payload` (specific data, context, or parameters required for the intent).
*   **Authority (The Epistemic Stamp):** `forma_stamp` (Must be either `ADMIT` or `AUTHORIZED_EXECUTION`. Any other value is rejected by the HUB). `authorization_signature` (cryptographic proof of FORMA passage).
*   **Governance Constraints:** `max_timeout_seconds` (1-300 seconds), `max_total_attempts` (1-20), `requires_human_gate` (boolean), `forbidden_flags` (array of specific commands or arguments to explicitly block), `side_effect_class` (`none`, `internal_mutation`, `external_mutation`), `allow_checkpointing` (boolean).
*   **Lifecycle:** `issued_at` (timestamp), `expires_at` (timestamp - intents cannot live indefinitely).

## **3. JSON Schema Definition (Strict Validation)**
```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "KosmosIntent",
  "type": "object",
  "properties": {
    "intent_id": { "type": "string", "format": "uuid" },
    "tenant_id": { "type": "string", "format": "uuid" },
    "agent_id": { "type": "string", "format": "uuid" },
    "session_id": { "type": "string", "format": "uuid" },
    "domain": { "type": "string" },
    "target_mode": { "type": "string" },
    "requested_outcome": { "type": "string" },
    "execution_payload": { "type": "object" },
    "forma_stamp": { "type": "string", "enum": ["ADMIT", "AUTHORIZED_EXECUTION"] },
    "authorization_signature": { "type": "string" },
    "max_timeout_seconds": { "type": "integer", "minimum": 1, "maximum": 300 },
    "max_total_attempts": { "type": "integer", "minimum": 1, "maximum": 20 },
    "requires_human_gate": { "type": "boolean" },
    "forbidden_flags": { "type": "array", "items": { "type": "string" } },
    "side_effect_class": { "type": "string", "default": "none" },
    "allow_checkpointing": { "type": "boolean", "default": true },
    "issued_at": { "type": "string", "format": "date-time" },
    "expires_at": { "type": "string", "format": "date-time" }
  },
  "required": ["intent_id", "tenant_id", "session_id", "domain", "target_mode", "requested_outcome", "forma_stamp", "max_timeout_seconds", "issued_at", "expires_at"]
}
```
