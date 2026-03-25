import { describe, test, expect, vi, beforeEach } from 'vitest';
import { PgCapabilityAssembler } from './PgCapabilityAssembler';

const mockFetch = vi.fn();
globalThis.fetch = mockFetch;

function jsonResponse(data: any, ok = true, status = 200) {
  return {
    ok,
    status,
    json: () => Promise.resolve(data),
    text: () => Promise.resolve(JSON.stringify(data)),
  };
}

describe('PgCapabilityAssembler', () => {
  let assembler: PgCapabilityAssembler;

  beforeEach(() => {
    mockFetch.mockReset();
    assembler = new PgCapabilityAssembler('http://hub:8000');
  });

  // ─── evaluateRequest ───

  test('evaluateRequest returns selection result from HUB', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({
      selected_skill: 'repo_read',
      confidence_score: 0.85,
      routing_logic: 'functiongemma',
      ranked_candidates: [
        { name: 'repo_read', score: 0.85 },
        { name: 'github_mcp', score: 0.70 },
      ],
    }));

    const result = await assembler.evaluateRequest(
      {
        agent_card_id: 'ac-1',
        agent_id: 'agent-aep',
        agent_class: 'AEP',
        responsibility_domain: 'coding',
        current_goal: 'Read repository',
        requested_mode: 'execution',
        context_refs: [],
        constraint_profile: {},
        issued_at: '2025-01-01T00:00:00Z',
      },
      {
        request_id: 'req-1',
        agent_card_id: 'ac-1',
        intent_id: 'int-1',
        tenant_id: 'tenant-1',
        domain: 'coding',
        goal_class: 'read',
        requested_mode: 'execution',
        candidate_constraints: {},
        created_at: '2025-01-01T00:00:00Z',
      },
    );

    expect(result.recommended_skills).toContain('repo_read');
    expect(result.confidence).toBe(0.85);
    expect(result.alternatives).toContain('github_mcp');
    expect(result.requires_human_gate).toBe(false); // confidence > 0.5
  });

  test('evaluateRequest throws on HUB failure', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse('error', false, 500));
    await expect(
      assembler.evaluateRequest(
        {
          agent_card_id: 'ac-1', agent_id: 'a', agent_class: 'AEP',
          responsibility_domain: 'd', current_goal: 'g', requested_mode: 'm',
          context_refs: [], constraint_profile: {}, issued_at: '',
        },
        {
          request_id: 'r', agent_card_id: 'ac-1', intent_id: 'i',
          tenant_id: 't', domain: 'd', goal_class: 'g', requested_mode: 'm',
          candidate_constraints: {}, created_at: '',
        },
      ),
    ).rejects.toThrow('FunctionGemma evaluation failed');
  });

  test('evaluateRequest sets requires_human_gate when confidence < 0.5', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({
      selected_skill: 'web_fetch',
      confidence_score: 0.3,
      ranked_candidates: [],
    }));

    const result = await assembler.evaluateRequest(
      {
        agent_card_id: 'ac-1', agent_id: 'a', agent_class: 'AEP',
        responsibility_domain: 'd', current_goal: 'g', requested_mode: 'm',
        context_refs: [], constraint_profile: {}, issued_at: '',
      },
      {
        request_id: 'r', agent_card_id: 'ac-1', intent_id: 'i',
        tenant_id: 't', domain: 'd', goal_class: 'g', requested_mode: 'm',
        candidate_constraints: {}, created_at: '',
      },
    );

    expect(result.requires_human_gate).toBe(true);
  });

  // ─── assembleLease ───

  test('assembleLease calls /forma/issue and returns lease', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({
      lease: {
        lease_id: 'lease-001',
        intent_id: 'int-1',
        tenant_id: 'tenant-1',
        agent_id: 'agent-1',
        status: 'issued',
        authorized_operations: ['repo_read'],
      },
    }));

    const lease = await assembler.assembleLease(
      {
        selection_id: 'sel-1',
        request_id: 'req-1',
        recommended_skills: ['repo_read'],
        recommended_apis: [],
        selection_rationale: { domain: 'coding' },
        confidence: 0.85,
        alternatives: [],
        requires_human_gate: false,
        generated_at: '',
      },
      'tenant-1',
      'agent-1',
      'int-1',
    );

    expect(lease.lease_id).toBe('lease-001');
    expect(lease.authorized_skills).toContain('repo_read');
    expect(lease.status).toBe('issued');
    expect(mockFetch).toHaveBeenCalledWith(
      'http://hub:8000/forma/issue',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  test('assembleLease throws on failure', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse('bad', false, 400));
    await expect(
      assembler.assembleLease(
        {
          selection_id: 's', request_id: 'r', recommended_skills: [],
          recommended_apis: [], selection_rationale: {}, confidence: 0,
          alternatives: [], requires_human_gate: false, generated_at: '',
        },
        't', 'a', 'i',
      ),
    ).rejects.toThrow('Lease assembly failed');
  });

  // ─── annotateExecution ───

  test('annotateExecution posts to /telemetry', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ ok: true }));
    await assembler.annotateExecution('lease-1', 'run-1', true, { duration_ms: 500 });
    expect(mockFetch).toHaveBeenCalledWith(
      'http://hub:8000/telemetry',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  test('annotateExecution throws on failure', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse('fail', false, 500));
    await expect(
      assembler.annotateExecution('lease-1', 'run-1', false, {}),
    ).rejects.toThrow('Annotation failed');
  });
});
