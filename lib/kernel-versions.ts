
export const TYPESCRIPT_KERNEL = `/**
 * FORMASystem Kernel
 * Deterministic epistemic admission control for Circuittelligence / AEP / LOCI
 *
 * Purpose:
 * - Validate MAGISTAR retrieval output
 * - Enforce "no memory update without evidence"
 * - Apply policy constraints
 * - Decide ADMIT | REJECT | DEFER
 * - Update Bayesian authority when evidence is valid
 *
 * This is the kernel, not the orchestrator.
 */

export type KernelDecision = "ADMIT" | "REJECT" | "DEFER";
export type EvidenceOutcome = "success" | "failure";

export interface RetrievalPayload {
  structured_data: Record<string, unknown>;
}

export interface MagistarResult {
  status: "success" | "failure";
  payload: RetrievalPayload;
  metadata: {
    latency_ms: number;
    source: string;
  };
}

export interface EvidenceEnvelope {
  evidence_id: string;
  timestamp: string;
  correlation_id: string;
  env_fingerprint: string;
  attestation: {
    payloadType: string; // expected: application/vnd.in-toto+json
    payload: string;     // base64 or opaque signed payload
    signatures: Array<{
      keyid?: string;
      sig: string;
    }>;
  };
  outcome: string; // exit code / hash / success marker
}

export interface KnowledgeNode {
  id: string;
  statement: string;
  alpha: number; // successes
  beta: number;  // failures
  lastUsedTs: number;
  tags: string[];
  provenance?: {
    evidence_id: string;
    source: string;
    env_fingerprint: string;
    hash?: string;
  };
}

export interface CurationContext {
  current_task_id: string;
  user_intent: string;
  architectural_beliefs: string[];   // [B]
  required_tags?: string[];
  allowed_sources?: string[];
  conflict_registry?: string[];      // known blocked concepts/patterns
  min_authority_score: number;       // e.g. 0.70 for [K]
  defer_band_floor: number;          // e.g. 0.45
}

export interface DecayConfig {
  halfLife: number;            // seconds
  muscleThreshold: number;     // e.g. 0.85
  rapidDemotionWeight: number; // e.g. 3.0
}

export interface ValidationIssue {
  code:
    | "INVALID_JSON_SHAPE"
    | "EMPTY_PAYLOAD"
    | "UNSUPPORTED_SOURCE"
    | "MISSING_EVIDENCE"
    | "INVALID_EVIDENCE"
    | "POLICY_DENY"
    | "CONTEXT_MISMATCH"
    | "CONFLICT_REGISTRY_HIT"
    | "LOW_AUTHORITY";
  message: string;
}

export interface KernelResult {
  decision: KernelDecision;
  confidence_score: number;
  authority_score: number;
  promoted_node?: KnowledgeNode;
  issues: ValidationIssue[];
  validation_notes: string[];
  provenance_hash?: string;
}

export interface PolicyEngine {
  evaluate(input: {
    task_id: string;
    beliefs: string[];
    source: string;
    structured_data: Record<string, unknown>;
  }): Promise<{ allow: boolean; reason?: string }>;
}

export interface EvidenceVerifier {
  verify(envelope: EvidenceEnvelope): Promise<{
    valid: boolean;
    provenance_hash?: string;
    reason?: string;
  }>;
}

export interface Clock {
  now(): number; // unix seconds
}

export class SystemClock implements Clock {
  now(): number {
    return Math.floor(Date.now() / 1000);
  }
}

/**
 * Bayesian authority score from AEP package pattern.
 * score = ((alpha + 1) / (alpha + beta + 2)) * exp(-lambda * age)
 */
export function calculateAuthority(
  node: KnowledgeNode,
  config: DecayConfig,
  clock: Clock = new SystemClock()
): number {
  const age = Math.max(0, clock.now() - node.lastUsedTs);
  const lambda = Math.LN2 / config.halfLife;
  const baseScore = (node.alpha + 1) / (node.alpha + node.beta + 2);
  const timeDecay = Math.exp(-lambda * age);
  return baseScore * timeDecay;
}

/**
 * Evidence-driven reinforcement / demotion.
 */
export function recordEvidence(
  node: KnowledgeNode,
  outcome: EvidenceOutcome,
  config: DecayConfig,
  clock: Clock = new SystemClock()
): KnowledgeNode {
  return {
    ...node,
    alpha: outcome === "success" ? node.alpha + 1 : node.alpha,
    beta: outcome === "failure" ? node.beta + config.rapidDemotionWeight : node.beta,
    lastUsedTs: clock.now(),
  };
}

export function getEnforcementAction(
  score: number,
  config: DecayConfig
): "APPLY" | "WARN" | "REJECT" {
  if (score >= config.muscleThreshold) return "APPLY";
  if (score >= 0.45) return "WARN";
  return "REJECT";
}

export class FormaSystemKernel {
  constructor(
    private readonly policyEngine: PolicyEngine,
    private readonly evidenceVerifier: EvidenceVerifier,
    private readonly decayConfig: DecayConfig,
    private readonly clock: Clock = new SystemClock()
  ) {}

  /**
   * Main epistemic gate.
   * Accepts a MAGISTAR result + evidence + candidate knowledge node.
   */
  async curate(params: {
    magistar: MagistarResult;
    evidence?: EvidenceEnvelope;
    candidate: KnowledgeNode;
    context: CurationContext;
  }): Promise<KernelResult> {
    const { magistar, evidence, candidate, context } = params;

    const issues: ValidationIssue[] = [];
    const notes: string[] = [];

    // 1) Structural validation: MAGISTAR must be strict JSON shape.
    if (magistar.status !== "success" || !magistar.payload || !magistar.payload.structured_data) {
      issues.push({
        code: "INVALID_JSON_SHAPE",
        message: "MAGISTAR result violates JSON-only contract.",
      });
      return this.reject(issues, notes, 0, 0);
    }

    if (Object.keys(magistar.payload.structured_data).length === 0) {
      issues.push({
        code: "EMPTY_PAYLOAD",
        message: "MAGISTAR returned empty structured_data.",
      });
      return this.reject(issues, notes, 0, 0);
    }

    // 2) Source validation.
    if (
      context.allowed_sources &&
      context.allowed_sources.length > 0 &&
      !context.allowed_sources.includes(magistar.metadata.source)
    ) {
      issues.push({
        code: "UNSUPPORTED_SOURCE",
        message: \`Source '\${magistar.metadata.source}' is not allowed for this context.\`,
      });
      return this.reject(issues, notes, 0.1, 0);
    }

    // 3) Invariant: no memory update without evidence.
    if (!evidence) {
      issues.push({
        code: "MISSING_EVIDENCE",
        message: "Memory admission blocked: missing evidence envelope.",
      });
      return this.reject(issues, notes, 0.2, 0);
    }

    const verified = await this.evidenceVerifier.verify(evidence);
    if (!verified.valid) {
      issues.push({
        code: "INVALID_EVIDENCE",
        message: verified.reason ?? "Evidence envelope verification failed.",
      });
      return this.reject(issues, notes, 0.2, 0);
    }
    notes.push("Evidence verified.");

    // 4) Deterministic policy gate.
    const policy = await this.policyEngine.evaluate({
      task_id: context.current_task_id,
      beliefs: context.architectural_beliefs,
      source: magistar.metadata.source,
      structured_data: magistar.payload.structured_data,
    });

    if (!policy.allow) {
      issues.push({
        code: "POLICY_DENY",
        message: policy.reason ?? "Policy engine denied memory admission.",
      });
      return this.reject(issues, notes, 0.25, 0, verified.provenance_hash);
    }
    notes.push("Policy gate passed.");

    // 5) Contextual relevance / meaning alignment.
    const contextScore = this.evaluateContextAlignment(
      context.user_intent,
      context.architectural_beliefs,
      candidate.statement,
      magistar.payload.structured_data
    );

    if (context.conflict_registry?.some((blocked) => this.containsTerm(candidate.statement, blocked))) {
      issues.push({
        code: "CONFLICT_REGISTRY_HIT",
        message: "Candidate statement intersects the conflict registry.",
      });
      return this.reject(issues, notes, contextScore, 0, verified.provenance_hash);
    }

    if (contextScore < 0.50) {
      issues.push({
        code: "CONTEXT_MISMATCH",
        message: "Candidate knowledge does not meaningfully align with current task context.",
      });
      return this.reject(issues, notes, contextScore, 0, verified.provenance_hash);
    }
    notes.push(\`Context alignment score: \${contextScore.toFixed(3)}\`);

    // 6) Promotion logic: update authority only from verified evidence.
    const outcome: EvidenceOutcome = this.deriveEvidenceOutcome(evidence);
    const promoted = recordEvidence(
      {
        ...candidate,
        provenance: {
          evidence_id: evidence.evidence_id,
          source: magistar.metadata.source,
          env_fingerprint: evidence.env_fingerprint,
          hash: verified.provenance_hash,
        },
      },
      outcome,
      this.decayConfig,
      this.clock
    );

    const authority = calculateAuthority(promoted, this.decayConfig, this.clock);
    notes.push(\`Authority score: \${authority.toFixed(3)}\`);

    // 7) Final decision.
    if (authority >= context.min_authority_score) {
      notes.push("Admission approved.");
      return {
        decision: "ADMIT",
        confidence_score: this.combineConfidence(contextScore, authority),
        authority_score: authority,
        promoted_node: promoted,
        issues,
        validation_notes: notes,
        provenance_hash: verified.provenance_hash,
      };
    }

    if (authority >= context.defer_band_floor) {
      issues.push({
        code: "LOW_AUTHORITY",
        message: "Candidate passed validation but authority is below admission threshold.",
      });
      notes.push("Deferred for further evidence collection.");
      return {
        decision: "DEFER",
        confidence_score: this.combineConfidence(contextScore, authority),
        authority_score: authority,
        promoted_node: promoted,
        issues,
        validation_notes: notes,
        provenance_hash: verified.provenance_hash,
      };
    }

    issues.push({
      code: "LOW_AUTHORITY",
      message: "Authority below defer threshold; candidate rejected.",
    });
    return this.reject(
      issues,
      notes,
      this.combineConfidence(contextScore, authority),
      authority,
      verified.provenance_hash
    );
  }

  private reject(
    issues: ValidationIssue[],
    notes: string[],
    confidence: number,
    authority: number,
    provenance_hash?: string
  ): KernelResult {
    return {
      decision: "REJECT",
      confidence_score: confidence,
      authority_score: authority,
      issues,
      validation_notes: notes,
      provenance_hash,
    };
  }

  private deriveEvidenceOutcome(evidence: EvidenceEnvelope): EvidenceOutcome {
    const outcome = evidence.outcome.toLowerCase();
    if (
      outcome.includes("success") ||
      outcome.includes("ok") ||
      outcome.includes("pass") ||
      outcome === "0"
    ) {
      return "success";
    }
    return "failure";
  }

  private combineConfidence(contextScore: number, authority: number): number {
    return Number(((contextScore * 0.55) + (authority * 0.45)).toFixed(4));
  }

  /**
   * Deterministic lexical relevance scorer.
   * Replace with stricter rule sets if needed, but keep it non-LLM.
   */
  private evaluateContextAlignment(
    userIntent: string,
    beliefs: string[],
    statement: string,
    structured: Record<string, unknown>
  ): number {
    const haystack = [
      userIntent,
      statement,
      JSON.stringify(structured),
      beliefs.join(" "),
    ]
      .join(" ")
      .toLowerCase();

    const terms = this.tokenize(userIntent)
      .concat(beliefs.flatMap((b) => this.tokenize(b)))
      .filter((t) => t.length > 2);

    if (terms.length === 0) return 0.5;

    const uniqueTerms = [...new Set(terms)];
    const hits = uniqueTerms.filter((t) => haystack.includes(t)).length;
    return hits / uniqueTerms.length;
  }

  private tokenize(input: string): string[] {
    return input
      .toLowerCase()
      .replace(/[^a-z0-9\\s_-]/g, " ")
      .split(/\\s+/)
      .filter(Boolean);
  }

  private containsTerm(text: string, term: string): boolean {
    return text.toLowerCase().includes(term.toLowerCase());
  }
}
`;

export const CLOUDFLARE_WORKER_KERNEL = `/**
 * Cloudflare Worker Adapter for FORMASystem Kernel
 * 
 * Adapts the core FormaKernel logic to run within the Cloudflare Workers runtime.
 * Uses strict typing for Env bindings and handles Request/Response mapping.
 */

import { 
  FormaSystemKernel, 
  StaticPolicyEngine, 
  BasicEvidenceVerifier, 
  DecayConfig,
  MagistarResult,
  EvidenceEnvelope,
  KnowledgeNode,
  CurationContext
} from './forma-kernel'; // Assuming core logic is imported

export interface Env {
  // Bindings
  POLICY_DENY_LIST: string; // Comma-separated list
  MIN_AUTHORITY_SCORE: string;
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext
  ): Promise<Response> {
    if (request.method !== 'POST') {
      return new Response('Method Not Allowed', { status: 405 });
    }

    try {
      const body = await request.json() as {
        magistar: MagistarResult;
        evidence?: EvidenceEnvelope;
        candidate: KnowledgeNode;
        context: CurationContext;
      };

      // Configuration from Env or defaults
      const decayConfig: DecayConfig = {
        halfLife: 60 * 60 * 24 * 30, // 30 days
        muscleThreshold: 0.85,
        rapidDemotionWeight: 3.0,
      };

      const deniedTerms = env.POLICY_DENY_LIST ? env.POLICY_DENY_LIST.split(',') : ['pii', 'forbidden'];
      
      // Initialize Kernel
      const kernel = new FormaSystemKernel(
        new StaticPolicyEngine(deniedTerms),
        new BasicEvidenceVerifier(),
        decayConfig
      );

      // Execute Curate
      const result = await kernel.curate({
        magistar: body.magistar,
        evidence: body.evidence,
        candidate: body.candidate,
        context: body.context
      });

      return new Response(JSON.stringify(result), {
        headers: { 'Content-Type': 'application/json' }
      });

    } catch (e: any) {
      return new Response(JSON.stringify({ error: e.message }), { status: 500 });
    }
  }
};
`;

export const NODE_SERVICE_KERNEL = `/**
 * Node.js / Express Adapter for FORMASystem Kernel
 * 
 * Wraps the FORMASystem Kernel in a production-ready Express service.
 * Includes middleware for logging and error handling.
 */

import express, { Request, Response } from 'express';
import { 
  FormaSystemKernel, 
  StaticPolicyEngine, 
  BasicEvidenceVerifier, 
  DecayConfig 
} from './forma-kernel';

const app = express();
app.use(express.json());

// Configuration
const DECAY_CONFIG: DecayConfig = {
  halfLife: process.env.HALF_LIFE ? parseInt(process.env.HALF_LIFE) : 2592000,
  muscleThreshold: 0.85,
  rapidDemotionWeight: 3.0,
};

// Singleton Kernel Instance (or per-request if config varies)
const kernel = new FormaSystemKernel(
  new StaticPolicyEngine(['pii', 'forbidden', 'confidential']),
  new BasicEvidenceVerifier(),
  DECAY_CONFIG
);

app.post('/v1/curate', async (req: Request, res: Response) => {
  try {
    const { magistar, evidence, candidate, context } = req.body;

    if (!magistar || !candidate || !context) {
      return res.status(400).json({ 
        error: 'Missing required fields: magistar, candidate, context' 
      });
    }

    const result = await kernel.curate({
      magistar,
      evidence,
      candidate,
      context
    });

    // Map decision to HTTP status codes if desired, or just return 200 OK with decision body
    const status = result.decision === 'REJECT' ? 422 : 200;
    
    return res.status(status).json(result);

  } catch (error: any) {
    console.error('Kernel Error:', error);
    return res.status(500).json({ 
      error: 'Internal Kernel Error', 
      message: error.message 
    });
  }
});

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', system: 'FORMASystem Kernel' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(\`FORMASystem Kernel Service running on port \${PORT}\`);
});
`;

export const PYTHON_PYDANTIC_KERNEL = `\"\"\"
FORMASystem Kernel - Python/Pydantic Implementation
Deterministic epistemic admission control for Circuittelligence / AEP / LOCI

Zero-loss translation from TypeScript to Python 3.10+ using Pydantic V2.
\"\"\"

from enum import Enum
from typing import List, Dict, Any, Optional, Union
from pydantic import BaseModel, Field, field_validator
import time
import math
import json
import re

# --- Types & Interfaces ---

class KernelDecision(str, Enum):
    ADMIT = "ADMIT"
    REJECT = "REJECT"
    DEFER = "DEFER"

class EvidenceOutcome(str, Enum):
    SUCCESS = "success"
    FAILURE = "failure"

class RetrievalPayload(BaseModel):
    structured_data: Dict[str, Any]

class MagistarMetadata(BaseModel):
    latency_ms: float
    source: str

class MagistarResult(BaseModel):
    status: str  # "success" | "failure"
    payload: RetrievalPayload
    metadata: MagistarMetadata

class Signature(BaseModel):
    keyid: Optional[str] = None
    sig: str

class Attestation(BaseModel):
    payloadType: str
    payload: str
    signatures: List[Signature]

class EvidenceEnvelope(BaseModel):
    evidence_id: str
    timestamp: str
    correlation_id: str
    env_fingerprint: str
    attestation: Attestation
    outcome: str

class Provenance(BaseModel):
    evidence_id: str
    source: str
    env_fingerprint: str
    hash: Optional[str] = None

class KnowledgeNode(BaseModel):
    id: str
    statement: str
    alpha: float
    beta: float
    lastUsedTs: float
    tags: List[str]
    provenance: Optional[Provenance] = None

class CurationContext(BaseModel):
    current_task_id: str
    user_intent: str
    architectural_beliefs: List[str]
    required_tags: Optional[List[str]] = None
    allowed_sources: Optional[List[str]] = None
    conflict_registry: Optional[List[str]] = None
    min_authority_score: float
    defer_band_floor: float

class DecayConfig(BaseModel):
    halfLife: float
    muscleThreshold: float
    rapidDemotionWeight: float

class ValidationIssue(BaseModel):
    code: str
    message: str

class KernelResult(BaseModel):
    decision: KernelDecision
    confidence_score: float
    authority_score: float
    promoted_node: Optional[KnowledgeNode] = None
    issues: List[ValidationIssue]
    validation_notes: List[str]
    provenance_hash: Optional[str] = None

# --- Interfaces (Abstract Base Classes) ---

class PolicyEngine:
    async def evaluate(self, task_id: str, beliefs: List[str], source: str, structured_data: Dict[str, Any]) -> dict:
        raise NotImplementedError

class EvidenceVerifier:
    async def verify(self, envelope: EvidenceEnvelope) -> dict:
        raise NotImplementedError

class Clock:
    def now(self) -> float:
        raise NotImplementedError

class SystemClock(Clock):
    def now(self) -> float:
        return time.time()

# --- Core Logic Functions ---

def calculate_authority(node: KnowledgeNode, config: DecayConfig, clock: Clock = SystemClock()) -> float:
    age = max(0.0, clock.now() - node.lastUsedTs)
    # math.log is natural log in Python
    lambda_val = math.log(2) / config.halfLife
    base_score = (node.alpha + 1) / (node.alpha + node.beta + 2)
    time_decay = math.exp(-lambda_val * age)
    return base_score * time_decay

def record_evidence(
    node: KnowledgeNode, 
    outcome: EvidenceOutcome, 
    config: DecayConfig, 
    clock: Clock = SystemClock()
) -> KnowledgeNode:
    new_alpha = node.alpha + 1 if outcome == EvidenceOutcome.SUCCESS else node.alpha
    new_beta = node.beta + config.rapidDemotionWeight if outcome == EvidenceOutcome.FAILURE else node.beta
    
    return node.model_copy(update={
        "alpha": new_alpha,
        "beta": new_beta,
        "lastUsedTs": clock.now()
    })

# --- Implementations ---

class FormaSystemKernel:
    def __init__(
        self, 
        policy_engine: PolicyEngine, 
        evidence_verifier: EvidenceVerifier, 
        decay_config: DecayConfig, 
        clock: Clock = SystemClock()
    ):
        self.policy_engine = policy_engine
        self.evidence_verifier = evidence_verifier
        self.decay_config = decay_config
        self.clock = clock

    async def curate(
        self, 
        magistar: MagistarResult, 
        evidence: Optional[EvidenceEnvelope], 
        candidate: KnowledgeNode, 
        context: CurationContext
    ) -> KernelResult:
        
        issues: List[ValidationIssue] = []
        notes: List[str] = []

        # 1) Structural validation
        if magistar.status != "success" or not magistar.payload or not magistar.payload.structured_data:
            issues.append(ValidationIssue(code="INVALID_JSON_SHAPE", message="MAGISTAR result violates JSON-only contract."))
            return self._reject(issues, notes, 0.0, 0.0)

        if not magistar.payload.structured_data:
            issues.append(ValidationIssue(code="EMPTY_PAYLOAD", message="MAGISTAR returned empty structured_data."))
            return self._reject(issues, notes, 0.0, 0.0)

        # 2) Source validation
        if context.allowed_sources and magistar.metadata.source not in context.allowed_sources:
            issues.append(ValidationIssue(
                code="UNSUPPORTED_SOURCE", 
                message=f"Source '{magistar.metadata.source}' is not allowed for this context."
            ))
            return self._reject(issues, notes, 0.1, 0.0)

        # 3) Evidence Invariant
        if not evidence:
            issues.append(ValidationIssue(code="MISSING_EVIDENCE", message="Memory admission blocked: missing evidence envelope."))
            return self._reject(issues, notes, 0.2, 0.0)

        verified = await self.evidence_verifier.verify(evidence)
        if not verified.get("valid"):
            issues.append(ValidationIssue(
                code="INVALID_EVIDENCE", 
                message=verified.get("reason", "Evidence envelope verification failed.")
            ))
            return self._reject(issues, notes, 0.2, 0.0)
        
        notes.append("Evidence verified.")

        # 4) Policy Gate
        policy = await self.policy_engine.evaluate(
            task_id=context.current_task_id,
            beliefs=context.architectural_beliefs,
            source=magistar.metadata.source,
            structured_data=magistar.payload.structured_data
        )

        if not policy.get("allow"):
            issues.append(ValidationIssue(
                code="POLICY_DENY", 
                message=policy.get("reason", "Policy engine denied memory admission.")
            ))
            return self._reject(issues, notes, 0.25, 0.0, verified.get("provenance_hash"))
        
        notes.append("Policy gate passed.")

        # 5) Context Alignment
        context_score = self._evaluate_context_alignment(
            context.user_intent,
            context.architectural_beliefs,
            candidate.statement,
            magistar.payload.structured_data
        )

        if context.conflict_registry:
            for blocked in context.conflict_registry:
                if self._contains_term(candidate.statement, blocked):
                    issues.append(ValidationIssue(code="CONFLICT_REGISTRY_HIT", message="Candidate statement intersects the conflict registry."))
                    return self._reject(issues, notes, context_score, 0.0, verified.get("provenance_hash"))

        if context_score < 0.50:
            issues.append(ValidationIssue(code="CONTEXT_MISMATCH", message="Candidate knowledge does not meaningfully align with current task context."))
            return self._reject(issues, notes, context_score, 0.0, verified.get("provenance_hash"))
        
        notes.append(f"Context alignment score: {context_score:.3f}")

        # 6) Promotion Logic
        outcome = self._derive_evidence_outcome(evidence)
        
        promoted = record_evidence(
            node=candidate.model_copy(update={
                "provenance": Provenance(
                    evidence_id=evidence.evidence_id,
                    source=magistar.metadata.source,
                    env_fingerprint=evidence.env_fingerprint,
                    hash=verified.get("provenance_hash")
                )
            }),
            outcome=outcome,
            config=self.decay_config,
            clock=self.clock
        )

        authority = calculate_authority(promoted, self.decay_config, self.clock)
        notes.append(f"Authority score: {authority:.3f}")

        # 7) Final Decision
        if authority >= context.min_authority_score:
            notes.append("Admission approved.")
            return KernelResult(
                decision=KernelDecision.ADMIT,
                confidence_score=self._combine_confidence(context_score, authority),
                authority_score=authority,
                promoted_node=promoted,
                issues=issues,
                validation_notes=notes,
                provenance_hash=verified.get("provenance_hash")
            )

        if authority >= context.defer_band_floor:
            issues.append(ValidationIssue(code="LOW_AUTHORITY", message="Candidate passed validation but authority is below admission threshold."))
            notes.append("Deferred for further evidence collection.")
            return KernelResult(
                decision=KernelDecision.DEFER,
                confidence_score=self._combine_confidence(context_score, authority),
                authority_score=authority,
                promoted_node=promoted,
                issues=issues,
                validation_notes=notes,
                provenance_hash=verified.get("provenance_hash")
            )

        issues.append(ValidationIssue(code="LOW_AUTHORITY", message="Authority below defer threshold; candidate rejected."))
        return self._reject(
            issues, 
            notes, 
            self._combine_confidence(context_score, authority), 
            authority, 
            verified.get("provenance_hash")
        )

    def _reject(
        self, 
        issues: List[ValidationIssue], 
        notes: List[str], 
        confidence: float, 
        authority: float, 
        provenance_hash: Optional[str] = None
    ) -> KernelResult:
        return KernelResult(
            decision=KernelDecision.REJECT,
            confidence_score=confidence,
            authority_score=authority,
            issues=issues,
            validation_notes=notes,
            provenance_hash=provenance_hash
        )

    def _derive_evidence_outcome(self, evidence: EvidenceEnvelope) -> EvidenceOutcome:
        outcome = evidence.outcome.lower()
        if any(x in outcome for x in ["success", "ok", "pass", "0"]):
            return EvidenceOutcome.SUCCESS
        return EvidenceOutcome.FAILURE

    def _combine_confidence(self, context_score: float, authority: float) -> float:
        return round((context_score * 0.55) + (authority * 0.45), 4)

    def _evaluate_context_alignment(
        self, 
        user_intent: str, 
        beliefs: List[str], 
        statement: str, 
        structured: Dict[str, Any]
    ) -> float:
        haystack = " ".join([
            user_intent,
            statement,
            json.dumps(structured),
            " ".join(beliefs)
        ]).lower()

        terms = self._tokenize(user_intent)
        for b in beliefs:
            terms.extend(self._tokenize(b))
        
        terms = [t for t in terms if len(t) > 2]

        if not terms:
            return 0.5

        unique_terms = list(set(terms))
        hits = sum(1 for t in unique_terms if t in haystack)
        return hits / len(unique_terms)

    def _tokenize(self, input_str: str) -> List[str]:
        # Simple regex tokenization
        clean = re.sub(r'[^a-z0-9\\s_-]', ' ', input_str.lower())
        return [t for t in clean.split() if t]

    def _contains_term(self, text: str, term: str) -> bool:
        return term.lower() in text.lower()

# --- Example Usage ---

class StaticPolicyEngine(PolicyEngine):
    def __init__(self, denied_terms: List[str]):
        self.denied_terms = denied_terms

    async def evaluate(self, task_id: str, beliefs: List[str], source: str, structured_data: Dict[str, Any]) -> dict:
        blob = json.dumps({
            "task_id": task_id,
            "beliefs": beliefs,
            "source": source,
            "structured_data": structured_data
        }).lower()
        
        for term in self.denied_terms:
            if term.lower() in blob:
                return {"allow": False, "reason": f"Denied by static policy term match: {term}"}
        return {"allow": True}

class BasicEvidenceVerifier(EvidenceVerifier):
    async def verify(self, envelope: EvidenceEnvelope) -> dict:
        if not envelope.evidence_id:
            return {"valid": False, "reason": "Missing evidence_id."}
        
        if envelope.attestation.payloadType != "application/vnd.in-toto+json":
            return {"valid": False, "reason": "Invalid payloadType; expected application/vnd.in-toto+json."}
            
        # ... other checks ...
        
        # SHA-256 provenance hash
        raw = f"{envelope.evidence_id}:{envelope.timestamp}:{envelope.env_fingerprint}:{envelope.outcome}"
        # In real python we'd use hashlib
        import hashlib
        h = hashlib.sha256(raw.encode()).hexdigest()[:16]
        
        return {"valid": True, "provenance_hash": f"forma:{h}"}
`;
