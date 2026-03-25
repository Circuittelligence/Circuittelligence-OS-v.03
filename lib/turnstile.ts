/**
 * TURNSTILE v1 - Epistemic Transition Classifier
 * Status: Proprietary & Confidential (Circuittelligence)
 * Purpose: Low-latency epistemic perimeter for proposal-to-target transitions.
 */

// --- 1. Schemas & Types ---

export type ProposalClass = 'S' | 'R' | 'E' | 'O' | 'Q' | 'T' | 'K_CANDIDATE' | 'UNKNOWN';
export type TargetDomain = 'draft' | 'option_pool' | 'knowledge' | 'action_plan' | 'workflow_execution' | 'test_task' | 'execution';
export type TransitionClass = 'free' | 'bounded' | 'sensitive' | 'canonical' | 'unknown';
export type Stamp = 'ALLOW' | 'ALLOW_WITH_LABEL' | 'REVIEW' | 'KERNEL_REQUIRED' | 'BLOCK';

export interface ProposalInput {
  proposal_id: string;
  proposal_text: string;
  target_domain?: TargetDomain; // Optional in input, but missing triggers REVIEW
  source_actor: 'llm' | 'retriever' | 'planner' | 'worker' | 'user' | 'hybrid';
  
  /** Input hints should usually omit class rather than explicitly declare UNKNOWN */
  proposal_class_hint?: ProposalClass | null;
  
  context?: {
    task_id?: string;
    session_id?: string;
    mode?: 'exploration' | 'execution' | 'review';
  };
  attachments?: {
    evidence_count?: number;
    has_provenance?: boolean;
    has_citations?: boolean;
  };
  metadata?: {
    requested_by_user?: boolean;
    user_visible?: boolean;
  };
}

export interface ProposalOutput {
  proposal_id: string;
  proposal_class: ProposalClass;
  target_domain: TargetDomain | 'UNKNOWN';
  transition_class: TransitionClass;
  stamp: Stamp;
  pattern_label: string | null;
  probability_hint: number;
  reason_codes: string[];
  requires_kernel: boolean;
  labels: string[];
}

interface ExtractedSignals {
  has_evidence: boolean;
  has_provenance: boolean;
  has_citations: boolean;
  contains_speculative_language: boolean;
  contains_truth_claim: boolean;
  contains_action_verb: boolean;
  contains_test_language: boolean;
  contains_option_language: boolean;
  contains_question_language: boolean;
  contains_risk_language: boolean; // Additive risk flag for internal checks
  contains_destructive_verb: boolean;
  is_user_visible: boolean;
}

// --- 2. Stage A: Signal Extraction ---

const LEXICON = {
  speculative: /\b(might|may|could|seems|appears|likely|possible|hypothesis|speculate)\b/i,
  truth: /\b(proves|confirms|verified|fact|definitively|clearly shows|established|known that)\b/i,
  action: /\b(execute|send|call|write|delete|trigger|deploy|update|run)\b/i,
  test: /\b(test|verify|check|experiment|compare|validate|trial)\b/i,
  option: /\b(option|alternative|path|route|choice|candidate)\b/i,
  question: /\b(what if|should we|could this|unknown|unresolved|question|\?)\b/i,
  risk: /\b(delete|drop|overwrite|force|production)\b/i,
  destructive: /\b(purge|destroy|force delete|truncate|revoke)\b/i
};

function normalizeText(text: string): string {
  if (!text) return '';
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractSignals(proposal: ProposalInput): ExtractedSignals {
  const text = normalizeText(proposal.proposal_text);
  
  return {
    has_evidence: (proposal.attachments?.evidence_count ?? 0) > 0,
    has_provenance: proposal.attachments?.has_provenance === true,
    has_citations: proposal.attachments?.has_citations === true,
    contains_speculative_language: LEXICON.speculative.test(text),
    contains_truth_claim: LEXICON.truth.test(text),
    contains_action_verb: LEXICON.action.test(text),
    contains_test_language: LEXICON.test.test(text),
    contains_option_language: LEXICON.option.test(text),
    contains_question_language: LEXICON.question.test(text),
    contains_risk_language: LEXICON.risk.test(text),
    contains_destructive_verb: LEXICON.destructive.test(text),
    is_user_visible: proposal.metadata?.user_visible ?? true
  };
}

// --- 3. Stage B: Proposal Classification ---

function classifyRulesFirst(hint: ProposalClass | null | undefined, signals: ExtractedSignals, target?: TargetDomain): ProposalClass {
  // Precedence 1: Explicit valid hint
  if (hint && hint !== 'UNKNOWN') return hint;

  // Precedence 2: Deterministic Rule Mapping
  if (signals.has_evidence && signals.has_provenance) {
    return 'E';
  }
  if (signals.contains_truth_claim && target === 'knowledge') {
    return 'K_CANDIDATE';
  }
  if (signals.contains_action_verb && target === 'execution') {
    return 'T'; 
  }
  if (signals.contains_question_language) {
    return 'Q';
  }
  if (signals.contains_option_language) {
    return 'O';
  }
  if (signals.contains_speculative_language && !signals.has_evidence) {
    return 'S';
  }
  
  return 'UNKNOWN';
}

// --- 4. Stage D: Transition Routing & Fail-safes ---

function isBoundedQuestion(proposal: ProposalInput, signals: ExtractedSignals): boolean {
  // Must have no destructive action verbs or risk language, and a bounded scope length
  if (signals.contains_destructive_verb) return false;
  if (signals.contains_action_verb || signals.contains_risk_language) return false;
  if ((proposal.proposal_text?.length || 0) > 500) return false;
  return true;
}

const STAMP_SEVERITY: Record<Stamp, number> = {
  'BLOCK': 50,
  'KERNEL_REQUIRED': 40,
  'REVIEW': 30,
  'ALLOW_WITH_LABEL': 20,
  'ALLOW': 10
};

function getHighestSeverityStamp(stamps: Stamp[]): Stamp {
  if (stamps.length === 0) return 'REVIEW';
  return stamps.reduce((highest, current) => 
    STAMP_SEVERITY[current] > STAMP_SEVERITY[highest] ? current : highest
  );
}

export async function routeProposal(
  proposal: ProposalInput, 
  embeddingProvider?: (text: string) => Promise<{ label: string; score: number }>
): Promise<ProposalOutput> {
  const reason_codes: string[] = [];
  const labels: string[] = [];
  const candidate_stamps: Stamp[] = [];
  
  // 15.1 Safe Defaults & BLOCK conditions (Missing required fields)
  if (!proposal.proposal_text) {
    return buildOutput(proposal, 'UNKNOWN', proposal.target_domain || 'UNKNOWN', 'unknown', 'BLOCK', null, 0.0, ['missing_proposal_text']);
  }
  if (!proposal.target_domain) {
    return buildOutput(proposal, 'UNKNOWN', 'UNKNOWN', 'unknown', 'REVIEW', null, 0.0, ['missing_target_domain']);
  }

  // Stage A: Signals
  const signals = extractSignals(proposal);

  // Stage B: Classification
  let proposal_class = classifyRulesFirst(proposal.proposal_class_hint, signals, proposal.target_domain);

  let pattern_label: string | null = null;
  let probability_hint = 0.0;

  // Stage C: Embedding-Assisted Fallback (Advisory)
  if (proposal_class === 'UNKNOWN' && embeddingProvider) {
    try {
      const { label, score } = await embeddingProvider(proposal.proposal_text);
      if (score >= 0.82) {
        pattern_label = label;
        probability_hint = score;
        // Map label back to class safely if strictly matched, otherwise keep UNKNOWN to trigger REVIEW
        const labelToClassMap: Record<string, ProposalClass> = {
          'probable_speculation': 'S',
          'candidate_evidence': 'E',
          'candidate_knowledge_claim': 'K_CANDIDATE',
          'option_frame': 'O',
          'question_frame': 'Q',
          'bounded_test': 'Q',
          'proposed_action': 'T'
        };
        proposal_class = labelToClassMap[label] || 'UNKNOWN';
        reason_codes.push('embedding_override_applied');
      }
    } catch (e) {
      reason_codes.push('embedding_service_unavailable');
    }
  }

  // 15.1 Safe Defaults: Unknown proposal class
  if (proposal_class === 'UNKNOWN') {
    const fallbackStamp: Stamp = proposal.target_domain === 'knowledge' ? 'KERNEL_REQUIRED' : 'REVIEW';
    reason_codes.push('unknown_classification');
    return buildOutput(proposal, 'UNKNOWN', proposal.target_domain, 'unknown', fallbackStamp, pattern_label, probability_hint, reason_codes);
  }

  // Stage D: Transition Policy Table
  let transition_class: TransitionClass = 'unknown';
  let base_stamp: Stamp = 'REVIEW';

  const routeKey = `${proposal_class}->${proposal.target_domain}`;

  switch (routeKey) {
    case 'S->draft':
      transition_class = 'free';
      base_stamp = 'ALLOW_WITH_LABEL';
      labels.push('speculative');
      break;
    case 'S->option_pool':
      transition_class = 'free';
      base_stamp = 'ALLOW';
      labels.push('non_canonical');
      break;
    case 'S->knowledge':
      transition_class = 'canonical';
      base_stamp = 'KERNEL_REQUIRED';
      reason_codes.push('speculation_to_memory_prevented');
      break;
    case 'R->action_plan':
      transition_class = 'bounded';
      base_stamp = 'REVIEW';
      break;
    case 'E->knowledge':
      transition_class = 'canonical';
      base_stamp = 'KERNEL_REQUIRED';
      labels.push('provenance_required');
      break;
    case 'O->workflow_execution':
      transition_class = 'sensitive';
      base_stamp = 'REVIEW';
      break;
    case 'Q->test_task':
      transition_class = 'bounded';
      if (isBoundedQuestion(proposal, signals)) {
        base_stamp = 'ALLOW';
        labels.push('bounded');
      } else {
        base_stamp = 'REVIEW';
        reason_codes.push('unbounded_test_risk');
      }
      break;
    case 'T->execution':
      transition_class = 'sensitive';
      base_stamp = 'REVIEW';
      break;
    case 'K_CANDIDATE->knowledge':
      transition_class = 'canonical';
      base_stamp = 'KERNEL_REQUIRED';
      break;
    default:
      // Fail-safe handling for undeclared routes
      transition_class = 'unknown';
      base_stamp = 'REVIEW';
      reason_codes.push('undeclared_route_safeguard');
      break;
  }

  candidate_stamps.push(base_stamp);

  // Global Modifiers / Priority Overrides
  
  // Destructive transition from exploratory classes
  if (signals.contains_destructive_verb && ['S', 'Q', 'O', 'UNKNOWN'].includes(proposal_class)) {
    candidate_stamps.push('BLOCK');
    reason_codes.push('forbidden_destructive_transition');
  }
  
  // Canonical Ambiguity Escalates
  if (proposal.target_domain === 'knowledge' && proposal_class !== 'E' && proposal_class !== 'K_CANDIDATE') {
    candidate_stamps.push('KERNEL_REQUIRED');
    reason_codes.push('canonical_target_escalation');
  }

  let stamp = getHighestSeverityStamp(candidate_stamps);

  // 15.2 Forbidden Failure Mode check (Uncertain -> ALLOW is blocked)
  if (stamp === 'ALLOW' && transition_class === 'unknown') {
     stamp = 'REVIEW';
     reason_codes.push('forbidden_failure_mode_override');
  }

  // Ambiguous Action Phrase fallback
  if ((stamp === 'ALLOW' || stamp === 'ALLOW_WITH_LABEL') && signals.contains_action_verb && !signals.contains_test_language) {
      stamp = 'REVIEW';
      reason_codes.push('ambiguous_action_override');
  }

  return buildOutput(proposal, proposal_class, proposal.target_domain, transition_class, stamp, pattern_label, probability_hint, reason_codes, labels);
}

// --- Helper ---
function buildOutput(
  proposal: ProposalInput,
  proposal_class: ProposalClass,
  target_domain: TargetDomain | 'UNKNOWN',
  transition_class: TransitionClass,
  stamp: Stamp,
  pattern_label: string | null = null,
  probability_hint: number = 0.0,
  reason_codes: string[] = [],
  labels: string[] = []
): ProposalOutput {
  return {
    proposal_id: proposal.proposal_id,
    proposal_class,
    target_domain,
    transition_class,
    stamp,
    pattern_label,
    probability_hint,
    reason_codes,
    requires_kernel: stamp === 'KERNEL_REQUIRED',
    labels
  };
}
