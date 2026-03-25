import { describe, test, expect } from 'vitest';
import {
  FormaSystemKernel,
  StaticPolicyEngine,
  BasicEvidenceVerifier,
  calculateAuthority,
  recordEvidence,
  getEnforcementAction,
  type KnowledgeNode,
  type DecayConfig,
  type Clock,
  type MagistarResult,
  type EvidenceEnvelope,
  type CurationContext,
} from './forma-kernel';

const fixedClock: Clock = { now: () => 1000000 };

const defaultDecay: DecayConfig = {
  halfLife: 86400, // 1 day in seconds
  muscleThreshold: 0.85,
  rapidDemotionWeight: 3.0,
};

function makeNode(overrides: Partial<KnowledgeNode> = {}): KnowledgeNode {
  return {
    id: 'node-1',
    statement: 'TypeScript strict mode prevents runtime errors',
    alpha: 5,
    beta: 1,
    lastUsedTs: 1000000,
    tags: ['typescript', 'strict'],
    ...overrides,
  };
}

function makeEvidence(overrides: Partial<EvidenceEnvelope> = {}): EvidenceEnvelope {
  return {
    evidence_id: 'ev-001',
    timestamp: '2025-01-01T00:00:00Z',
    correlation_id: 'corr-001',
    env_fingerprint: 'sha256:abc123',
    attestation: {
      payloadType: 'application/vnd.in-toto+json',
      payload: 'eyJ0ZXN0IjogdHJ1ZX0=',
      signatures: [{ keyid: 'key-1', sig: 'sig-abc' }],
    },
    outcome: 'success',
    ...overrides,
  };
}

function makeMagistar(overrides: Partial<MagistarResult> = {}): MagistarResult {
  return {
    status: 'success',
    payload: { structured_data: { key: 'value', domain: 'typescript' } },
    metadata: { latency_ms: 50, source: 'internal' },
    ...overrides,
  };
}

function makeContext(overrides: Partial<CurationContext> = {}): CurationContext {
  return {
    current_task_id: 'task-001',
    user_intent: 'Verify TypeScript strict mode configuration',
    architectural_beliefs: ['TypeScript strict mode is required'],
    min_authority_score: 0.70,
    defer_band_floor: 0.45,
    ...overrides,
  };
}

// ─── calculateAuthority ───

describe('calculateAuthority', () => {
  test('returns base score when age is 0', () => {
    const node = makeNode({ alpha: 5, beta: 1, lastUsedTs: 1000000 });
    const score = calculateAuthority(node, defaultDecay, fixedClock);
    // (5+1)/(5+1+2) = 6/8 = 0.75, decay = exp(0) = 1
    expect(score).toBeCloseTo(0.75, 4);
  });

  test('decays with age', () => {
    const node = makeNode({ alpha: 5, beta: 1, lastUsedTs: 1000000 - 86400 }); // 1 half-life ago
    const score = calculateAuthority(node, defaultDecay, fixedClock);
    // 0.75 * exp(-ln2) = 0.75 * 0.5 = 0.375
    expect(score).toBeCloseTo(0.375, 3);
  });

  test('fresh node with no history scores ~0.5', () => {
    const node = makeNode({ alpha: 0, beta: 0, lastUsedTs: 1000000 });
    const score = calculateAuthority(node, defaultDecay, fixedClock);
    // (0+1)/(0+0+2) = 0.5
    expect(score).toBeCloseTo(0.5, 4);
  });

  test('high-success node scores high', () => {
    const node = makeNode({ alpha: 50, beta: 0, lastUsedTs: 1000000 });
    const score = calculateAuthority(node, defaultDecay, fixedClock);
    // (51)/(52) ≈ 0.9808
    expect(score).toBeGreaterThan(0.95);
  });

  test('high-failure node scores low', () => {
    const node = makeNode({ alpha: 0, beta: 50, lastUsedTs: 1000000 });
    const score = calculateAuthority(node, defaultDecay, fixedClock);
    // (1)/(52) ≈ 0.019
    expect(score).toBeLessThan(0.05);
  });
});

// ─── recordEvidence ───

describe('recordEvidence', () => {
  test('success increments alpha', () => {
    const node = makeNode({ alpha: 5, beta: 1 });
    const updated = recordEvidence(node, 'success', defaultDecay, fixedClock);
    expect(updated.alpha).toBe(6);
    expect(updated.beta).toBe(1);
  });

  test('failure increments beta by rapidDemotionWeight', () => {
    const node = makeNode({ alpha: 5, beta: 1 });
    const updated = recordEvidence(node, 'failure', defaultDecay, fixedClock);
    expect(updated.alpha).toBe(5);
    expect(updated.beta).toBe(1 + 3.0); // rapidDemotionWeight = 3.0
  });

  test('updates lastUsedTs to current clock', () => {
    const node = makeNode({ lastUsedTs: 500000 });
    const updated = recordEvidence(node, 'success', defaultDecay, fixedClock);
    expect(updated.lastUsedTs).toBe(1000000);
  });
});

// ─── getEnforcementAction ───

describe('getEnforcementAction', () => {
  test('high score returns APPLY', () => {
    expect(getEnforcementAction(0.90, defaultDecay)).toBe('APPLY');
  });

  test('medium score returns WARN', () => {
    expect(getEnforcementAction(0.60, defaultDecay)).toBe('WARN');
  });

  test('low score returns REJECT', () => {
    expect(getEnforcementAction(0.30, defaultDecay)).toBe('REJECT');
  });

  test('threshold boundary returns APPLY', () => {
    expect(getEnforcementAction(0.85, defaultDecay)).toBe('APPLY');
  });

  test('defer floor boundary returns WARN', () => {
    expect(getEnforcementAction(0.45, defaultDecay)).toBe('WARN');
  });
});

// ─── StaticPolicyEngine ───

describe('StaticPolicyEngine', () => {
  test('allows when no denied terms match', async () => {
    const engine = new StaticPolicyEngine(['forbidden']);
    const result = await engine.evaluate({
      task_id: 'task-1',
      beliefs: ['good belief'],
      source: 'internal',
      structured_data: { safe: true },
    });
    expect(result.allow).toBe(true);
  });

  test('denies when denied term is present', async () => {
    const engine = new StaticPolicyEngine(['forbidden']);
    const result = await engine.evaluate({
      task_id: 'task-1',
      beliefs: ['this is forbidden'],
      source: 'internal',
      structured_data: {},
    });
    expect(result.allow).toBe(false);
    expect(result.reason).toContain('forbidden');
  });
});

// ─── BasicEvidenceVerifier ───

describe('BasicEvidenceVerifier', () => {
  const verifier = new BasicEvidenceVerifier();

  test('valid evidence passes verification', async () => {
    const result = await verifier.verify(makeEvidence());
    expect(result.valid).toBe(true);
    expect(result.provenance_hash).toMatch(/^sha256:/);
  });

  test('missing evidence_id fails', async () => {
    const result = await verifier.verify(makeEvidence({ evidence_id: '' }));
    expect(result.valid).toBe(false);
  });

  test('wrong payloadType fails', async () => {
    const ev = makeEvidence();
    ev.attestation.payloadType = 'text/plain';
    const result = await verifier.verify(ev);
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('payloadType');
  });

  test('missing signatures fails', async () => {
    const ev = makeEvidence();
    ev.attestation.signatures = [];
    const result = await verifier.verify(ev);
    expect(result.valid).toBe(false);
  });

  test('missing env_fingerprint fails', async () => {
    const result = await verifier.verify(makeEvidence({ env_fingerprint: '' }));
    expect(result.valid).toBe(false);
  });
});

// ─── FormaSystemKernel (Integration) ───

describe('FormaSystemKernel', () => {
  const policy = new StaticPolicyEngine();
  const verifier = new BasicEvidenceVerifier();

  function makeKernel() {
    return new FormaSystemKernel(policy, verifier, defaultDecay, fixedClock);
  }

  test('ADMIT: valid input with good authority', async () => {
    const kernel = makeKernel();
    const result = await kernel.curate({
      magistar: makeMagistar(),
      evidence: makeEvidence(),
      candidate: makeNode({ alpha: 10, beta: 0 }),
      context: makeContext(),
    });
    expect(result.decision).toBe('ADMIT');
    expect(result.authority_score).toBeGreaterThan(0.7);
    expect(result.provenance_hash).toMatch(/^sha256:/);
  });

  test('REJECT: failed MAGISTAR status', async () => {
    const kernel = makeKernel();
    const result = await kernel.curate({
      magistar: makeMagistar({ status: 'failure' }),
      evidence: makeEvidence(),
      candidate: makeNode(),
      context: makeContext(),
    });
    expect(result.decision).toBe('REJECT');
    expect(result.issues[0].code).toBe('INVALID_JSON_SHAPE');
  });

  test('REJECT: empty structured_data', async () => {
    const kernel = makeKernel();
    const result = await kernel.curate({
      magistar: makeMagistar({
        payload: { structured_data: {} },
      }),
      evidence: makeEvidence(),
      candidate: makeNode(),
      context: makeContext(),
    });
    expect(result.decision).toBe('REJECT');
    expect(result.issues[0].code).toBe('EMPTY_PAYLOAD');
  });

  test('REJECT: unsupported source', async () => {
    const kernel = makeKernel();
    const result = await kernel.curate({
      magistar: makeMagistar({ metadata: { latency_ms: 50, source: 'external' } }),
      evidence: makeEvidence(),
      candidate: makeNode(),
      context: makeContext({ allowed_sources: ['internal'] }),
    });
    expect(result.decision).toBe('REJECT');
    expect(result.issues[0].code).toBe('UNSUPPORTED_SOURCE');
  });

  test('REJECT: missing evidence', async () => {
    const kernel = makeKernel();
    const result = await kernel.curate({
      magistar: makeMagistar(),
      evidence: undefined,
      candidate: makeNode(),
      context: makeContext(),
    });
    expect(result.decision).toBe('REJECT');
    expect(result.issues[0].code).toBe('MISSING_EVIDENCE');
  });

  test('REJECT: invalid evidence', async () => {
    const kernel = makeKernel();
    const badEvidence = makeEvidence();
    badEvidence.attestation.payloadType = 'text/plain';
    const result = await kernel.curate({
      magistar: makeMagistar(),
      evidence: badEvidence,
      candidate: makeNode(),
      context: makeContext(),
    });
    expect(result.decision).toBe('REJECT');
    expect(result.issues[0].code).toBe('INVALID_EVIDENCE');
  });

  test('REJECT: policy denial', async () => {
    const denyPolicy = new StaticPolicyEngine(['blocked_term']);
    const kernel = new FormaSystemKernel(denyPolicy, verifier, defaultDecay, fixedClock);
    const result = await kernel.curate({
      magistar: makeMagistar({
        payload: { structured_data: { content: 'has blocked_term inside' } },
      }),
      evidence: makeEvidence(),
      candidate: makeNode(),
      context: makeContext(),
    });
    expect(result.decision).toBe('REJECT');
    expect(result.issues.some((i) => i.code === 'POLICY_DENY')).toBe(true);
  });

  test('REJECT: conflict registry hit', async () => {
    const kernel = makeKernel();
    const result = await kernel.curate({
      magistar: makeMagistar(),
      evidence: makeEvidence(),
      candidate: makeNode({ statement: 'Use eval for dynamic code' }),
      context: makeContext({ conflict_registry: ['eval'] }),
    });
    expect(result.decision).toBe('REJECT');
    expect(result.issues.some((i) => i.code === 'CONFLICT_REGISTRY_HIT')).toBe(true);
  });

  test('DEFER: authority in defer band', async () => {
    const kernel = makeKernel();
    // Node with moderate evidence, failure outcome to lower authority
    const result = await kernel.curate({
      magistar: makeMagistar(),
      evidence: makeEvidence({ outcome: 'failure' }),
      candidate: makeNode({ alpha: 2, beta: 2 }),
      context: makeContext({ min_authority_score: 0.70, defer_band_floor: 0.30 }),
    });
    // After failure: alpha=2, beta=2+3=5 → (3)/(9) = 0.333 → in defer band
    expect(result.decision).toBe('DEFER');
    expect(result.issues.some((i) => i.code === 'LOW_AUTHORITY')).toBe(true);
  });

  test('promoted_node has provenance attached', async () => {
    const kernel = makeKernel();
    const result = await kernel.curate({
      magistar: makeMagistar(),
      evidence: makeEvidence(),
      candidate: makeNode({ alpha: 20, beta: 0 }),
      context: makeContext(),
    });
    expect(result.decision).toBe('ADMIT');
    expect(result.promoted_node).toBeDefined();
    expect(result.promoted_node!.provenance?.evidence_id).toBe('ev-001');
    expect(result.promoted_node!.provenance?.hash).toMatch(/^sha256:/);
  });
});
