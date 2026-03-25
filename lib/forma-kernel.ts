
/**
 * FORMASystem Kernel
 * Deterministic epistemic admission control for Circuittelligence / AEP / LOCI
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
        message: `Source '${magistar.metadata.source}' is not allowed for this context.`,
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
    notes.push(`Context alignment score: ${contextScore.toFixed(3)}`);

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
    notes.push(`Authority score: ${authority.toFixed(3)}`);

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
      .replace(/[^a-z0-9\s_-]/g, " ")
      .split(/\s+/)
      .filter(Boolean);
  }

  private containsTerm(text: string, term: string): boolean {
    return text.toLowerCase().includes(term.toLowerCase());
  }
}

/**
 * Minimal in-memory policy engine.
 * Replace with OPA-backed implementation in production.
 */
export class StaticPolicyEngine implements PolicyEngine {
  constructor(private readonly deniedTerms: string[] = []) {}

  async evaluate(input: {
    task_id: string;
    beliefs: string[];
    source: string;
    structured_data: Record<string, unknown>;
  }): Promise<{ allow: boolean; reason?: string }> {
    const blob = JSON.stringify(input).toLowerCase();

    for (const term of this.deniedTerms) {
      if (blob.includes(term.toLowerCase())) {
        return {
          allow: false,
          reason: `Denied by static policy term match: ${term}`,
        };
      }
    }

    return { allow: true };
  }
}

/**
 * Minimal evidence verifier.
 * In production this should validate DSSE signature chain, payloadType,
 * signer trust root, env fingerprint, and subject hash.
 */
export class BasicEvidenceVerifier implements EvidenceVerifier {
  async verify(envelope: EvidenceEnvelope): Promise<{
    valid: boolean;
    provenance_hash?: string;
    reason?: string;
  }> {
    if (!envelope.evidence_id) {
      return { valid: false, reason: "Missing evidence_id." };
    }

    if (!envelope.attestation?.payloadType) {
      return { valid: false, reason: "Missing attestation payloadType." };
    }

    if (envelope.attestation.payloadType !== "application/vnd.in-toto+json") {
      return {
        valid: false,
        reason: "Invalid payloadType; expected application/vnd.in-toto+json.",
      };
    }

    if (!envelope.attestation.signatures || envelope.attestation.signatures.length === 0) {
      return { valid: false, reason: "Missing attestation signatures." };
    }

    if (!envelope.env_fingerprint) {
      return { valid: false, reason: "Missing env_fingerprint." };
    }

    const provenance_hash = await this.sha256(
      `${envelope.evidence_id}:${envelope.timestamp}:${envelope.env_fingerprint}:${envelope.outcome}`
    );

    if (!provenance_hash) {
      return { valid: false, reason: "Unable to compute provenance hash." };
    }

    return { valid: true, provenance_hash };
  }

  private async sha256(input: string): Promise<string | null> {
    const data = new TextEncoder().encode(input);
    if (globalThis.crypto?.subtle) {
      const digest = await globalThis.crypto.subtle.digest("SHA-256", data);
      return `sha256:${this.toHex(digest)}`;
    }

    try {
      const { createHash } = await import("crypto");
      return `sha256:${createHash("sha256").update(input).digest("hex")}`;
    } catch {
      return null;
    }
  }

  private toHex(buffer: ArrayBuffer): string {
    return Array.from(new Uint8Array(buffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
}
