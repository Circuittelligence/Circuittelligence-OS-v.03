import { ProposalInput, ProposalOutput } from './turnstile';

type FormaDecision = {
  decision: 'ADMIT' | 'AUTHORIZED_EXECUTION' | 'REJECT';
  reasons: string[];
  requires_human_gate: boolean;
  forbidden_flags: string[];
  side_effect_class: string;
};

function hasEvidence(proposal: ProposalInput): boolean {
  const attachments = proposal.attachments;
  if (!attachments) return false;
  const evidenceCount = attachments.evidence_count || 0;
  return evidenceCount > 0 || attachments.has_provenance === true || attachments.has_citations === true;
}

function isDataGatherSkill(proposal: ProposalInput): boolean {
  const targetSkill = (proposal as any).test_target_skill || (proposal as any).target_skill || '';
  return ['local_fs_mcp', 'sql_query_mcp', 'github_mcp'].includes(String(targetSkill));
}

export function evaluateKnowledgeForma(
  proposal: ProposalInput,
  turnstile: ProposalOutput
): FormaDecision {
  if (turnstile.stamp === 'BLOCK') {
    return {
      decision: 'REJECT',
      reasons: ['Blocked by TURNSTILE'],
      requires_human_gate: true,
      forbidden_flags: [],
      side_effect_class: 'knowledge_capture'
    };
  }

  if (!hasEvidence(proposal) && !isDataGatherSkill(proposal)) {
    return {
      decision: 'REJECT',
      reasons: ['Missing evidence for KERNEL_REQUIRED proposal'],
      requires_human_gate: true,
      forbidden_flags: [],
      side_effect_class: 'knowledge_capture'
    };
  }

  return {
    decision: 'ADMIT',
    reasons: [],
    requires_human_gate: false,
    forbidden_flags: [],
    side_effect_class: 'knowledge_capture'
  };
}

export function evaluateExecutionForma(
  _proposal: ProposalInput,
  turnstile: ProposalOutput
): FormaDecision {
  if (turnstile.stamp === 'BLOCK') {
    return {
      decision: 'REJECT',
      reasons: ['Blocked by TURNSTILE'],
      requires_human_gate: true,
      forbidden_flags: [],
      side_effect_class: 'external_mutation'
    };
  }

  const requiresHumanGate = turnstile.stamp === 'REVIEW' || turnstile.stamp === 'KERNEL_REQUIRED';

  return {
    decision: 'AUTHORIZED_EXECUTION',
    reasons: [],
    requires_human_gate: requiresHumanGate,
    forbidden_flags: [],
    side_effect_class: 'external_mutation'
  };
}
