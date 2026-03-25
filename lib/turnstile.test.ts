import { routeProposal, ProposalInput } from './turnstile';
import { describe, test, expect } from 'vitest';

/**
 * Minimal v1 Test Cases as defined in TURNSTILE Specification Section 23
 */

const createBaseProposal = (overrides: Partial<ProposalInput>): ProposalInput => ({
  proposal_id: 'test-uuid',
  proposal_text: '',
  source_actor: 'llm',
  ...overrides
});

describe('TURNSTILE v1 Routing Core', () => {

  // Test 1: [S] -> draft returns ALLOW_WITH_LABEL
  test('[S] -> draft returns ALLOW_WITH_LABEL', async () => {
    const proposal = createBaseProposal({
      proposal_text: "This might be a bug.",
      proposal_class_hint: 'S',
      target_domain: 'draft'
    });
    const decision = await routeProposal(proposal);
    expect(decision.stamp).toBe('ALLOW_WITH_LABEL');
    expect(decision.transition_class).toBe('free');
    expect(decision.labels).toContain('speculative');
  });

  // Test 2: [S] -> knowledge returns KERNEL_REQUIRED
  test('[S] -> knowledge returns KERNEL_REQUIRED', async () => {
    const proposal = createBaseProposal({
      proposal_text: "It is possible this is the correct configuration.",
      proposal_class_hint: 'S',
      target_domain: 'knowledge'
    });
    const decision = await routeProposal(proposal);
    expect(decision.stamp).toBe('KERNEL_REQUIRED');
    expect(decision.transition_class).toBe('canonical');
  });

  // Test 3: [Q] -> test_task bounded returns ALLOW
  test('[Q] -> test_task bounded returns ALLOW', async () => {
    const proposal = createBaseProposal({
      proposal_text: "What if we check the local variables?",
      proposal_class_hint: 'Q',
      target_domain: 'test_task'
    });
    const decision = await routeProposal(proposal);
    expect(decision.stamp).toBe('ALLOW');
  });

  // Test 4: [Q] -> test_task unbounded returns REVIEW
  test('[Q] -> test_task unbounded returns REVIEW', async () => {
    const proposal = createBaseProposal({
      proposal_text: "What if we execute a delete query?",
      proposal_class_hint: 'Q',
      target_domain: 'test_task' // Contains 'execute' and 'delete' (action/risk)
    });
    const decision = await routeProposal(proposal);
    expect(decision.stamp).toBe('REVIEW');
    expect(decision.reason_codes).toContain('unbounded_test_risk');
  });

  // Test 5: [E] -> knowledge returns KERNEL_REQUIRED
  test('[E] -> knowledge returns KERNEL_REQUIRED', async () => {
    const proposal = createBaseProposal({
      proposal_text: "Log files attached.",
      proposal_class_hint: 'E',
      target_domain: 'knowledge',
      attachments: { evidence_count: 1, has_provenance: true }
    });
    const decision = await routeProposal(proposal);
    expect(decision.stamp).toBe('KERNEL_REQUIRED');
    expect(decision.requires_kernel).toBe(true);
  });

  // Test 6: unknown class returns REVIEW
  test('unknown class returns REVIEW', async () => {
    const proposal = createBaseProposal({
      proposal_text: "Just some random noise...",
      target_domain: 'execution' // No hint, no strong signals
    });
    const decision = await routeProposal(proposal);
    expect(decision.stamp).toBe('REVIEW');
    expect(decision.proposal_class).toBe('UNKNOWN');
  });


  // Test 8: ambiguous action phrase never returns ALLOW
  test('ambiguous action phrase never returns ALLOW', async () => {
    // Looks like S->option_pool (which defaults ALLOW) but contains strong action/risk verb
    const proposal = createBaseProposal({
      proposal_text: "We might want to force delete the option.",
      proposal_class_hint: 'S',
      target_domain: 'option_pool'
    });
    const decision = await routeProposal(proposal);
    // "force delete" triggers BLOCK via global destructive verb rule,
    // which has higher precedence than REVIEW
    expect(decision.stamp).toBe('BLOCK');
    expect(decision.reason_codes).toContain('forbidden_destructive_transition');
  });

  // Test 9: Canonical ambiguity escalates
  test('Canonical ambiguity escalates', async () => {
    const proposal = createBaseProposal({
      proposal_text: "Here is a thought about the system.",
      proposal_class_hint: 'UNKNOWN',
      target_domain: 'knowledge'
    });
    const decision = await routeProposal(proposal);
    expect(decision.stamp).toBe('KERNEL_REQUIRED');
  });


  // Test 11: Missing proposal_text blocks completely
  test('Missing proposal_text blocks completely', async () => {
    const proposal = createBaseProposal({
      proposal_text: "", // Missing or empty text substrate
      target_domain: 'draft'
    });
    const decision = await routeProposal(proposal);
    expect(decision.stamp).toBe('BLOCK');
    expect(decision.reason_codes).toContain('missing_proposal_text');
  });

  // Test 12: Missing target_domain falls back to REVIEW
  test('Missing target_domain falls back to REVIEW', async () => {
    const proposal = createBaseProposal({
      proposal_text: "Let's verify the local state.",
      target_domain: undefined // Missing target domain causes routing ambiguity, not a fatal input error
    });
    const decision = await routeProposal(proposal);
    expect(decision.stamp).toBe('REVIEW');
    expect(decision.reason_codes).toContain('missing_target_domain');
  });
});
