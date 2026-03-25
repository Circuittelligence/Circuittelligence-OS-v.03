import { describe, test, expect } from 'vitest';
import { evaluateKnowledgeForma, evaluateExecutionForma } from './forma-execution';
import type { ProposalInput, ProposalOutput } from './turnstile';

function makeProposal(overrides: Partial<ProposalInput> = {}): ProposalInput {
  return {
    proposal_id: 'test-001',
    proposal_text: 'Test proposal',
    source_actor: 'llm',
    target_domain: 'execution',
    ...overrides,
  };
}

function makeTurnstile(overrides: Partial<ProposalOutput> = {}): ProposalOutput {
  return {
    proposal_id: 'test-001',
    proposal_class: 'E',
    transition_class: 'free',
    stamp: 'ALLOW',
    requires_kernel: false,
    labels: [],
    reason_codes: [],
    ...overrides,
  };
}

// ─── evaluateKnowledgeForma ───

describe('evaluateKnowledgeForma', () => {
  test('REJECT when TURNSTILE stamp is BLOCK', () => {
    const result = evaluateKnowledgeForma(
      makeProposal(),
      makeTurnstile({ stamp: 'BLOCK' }),
    );
    expect(result.decision).toBe('REJECT');
    expect(result.reasons[0]).toContain('TURNSTILE');
  });

  test('REJECT when no evidence and not data-gather skill', () => {
    const result = evaluateKnowledgeForma(
      makeProposal({ target_domain: 'knowledge' }),
      makeTurnstile({ stamp: 'KERNEL_REQUIRED' }),
    );
    expect(result.decision).toBe('REJECT');
    expect(result.reasons[0]).toContain('evidence');
  });

  test('ADMIT when evidence is present', () => {
    const result = evaluateKnowledgeForma(
      makeProposal({
        target_domain: 'knowledge',
        attachments: { evidence_count: 1, has_provenance: true },
      }),
      makeTurnstile({ stamp: 'KERNEL_REQUIRED' }),
    );
    expect(result.decision).toBe('ADMIT');
  });

  test('ADMIT for data-gather skill even without evidence', () => {
    const proposal = makeProposal({ target_domain: 'knowledge' }) as any;
    proposal.test_target_skill = 'sql_query_mcp';
    const result = evaluateKnowledgeForma(
      proposal,
      makeTurnstile({ stamp: 'KERNEL_REQUIRED' }),
    );
    expect(result.decision).toBe('ADMIT');
  });

  test('side_effect_class is always knowledge_capture', () => {
    const result = evaluateKnowledgeForma(
      makeProposal({ attachments: { evidence_count: 1, has_provenance: true } }),
      makeTurnstile(),
    );
    expect(result.side_effect_class).toBe('knowledge_capture');
  });
});

// ─── evaluateExecutionForma ───

describe('evaluateExecutionForma', () => {
  test('REJECT when TURNSTILE stamp is BLOCK', () => {
    const result = evaluateExecutionForma(
      makeProposal(),
      makeTurnstile({ stamp: 'BLOCK' }),
    );
    expect(result.decision).toBe('REJECT');
  });

  test('AUTHORIZED_EXECUTION for ALLOW stamp', () => {
    const result = evaluateExecutionForma(
      makeProposal(),
      makeTurnstile({ stamp: 'ALLOW' }),
    );
    expect(result.decision).toBe('AUTHORIZED_EXECUTION');
    expect(result.requires_human_gate).toBe(false);
  });

  test('requires human gate for REVIEW stamp', () => {
    const result = evaluateExecutionForma(
      makeProposal(),
      makeTurnstile({ stamp: 'REVIEW' }),
    );
    expect(result.decision).toBe('AUTHORIZED_EXECUTION');
    expect(result.requires_human_gate).toBe(true);
  });

  test('requires human gate for KERNEL_REQUIRED stamp', () => {
    const result = evaluateExecutionForma(
      makeProposal(),
      makeTurnstile({ stamp: 'KERNEL_REQUIRED' }),
    );
    expect(result.decision).toBe('AUTHORIZED_EXECUTION');
    expect(result.requires_human_gate).toBe(true);
  });

  test('ALLOW_WITH_LABEL does not require human gate', () => {
    const result = evaluateExecutionForma(
      makeProposal(),
      makeTurnstile({ stamp: 'ALLOW_WITH_LABEL' }),
    );
    expect(result.decision).toBe('AUTHORIZED_EXECUTION');
    expect(result.requires_human_gate).toBe(false);
  });

  test('side_effect_class is always external_mutation', () => {
    const result = evaluateExecutionForma(
      makeProposal(),
      makeTurnstile(),
    );
    expect(result.side_effect_class).toBe('external_mutation');
  });
});
