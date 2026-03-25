import { describe, test, expect, vi, beforeEach } from 'vitest';
import { PgExperienceMemoryService } from './PgExperienceMemoryService';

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

describe('PgExperienceMemoryService', () => {
  let service: PgExperienceMemoryService;

  beforeEach(() => {
    mockFetch.mockReset();
    service = new PgExperienceMemoryService('http://hub:8000');
  });

  // ─── queryExperienceNodes ───

  test('queryExperienceNodes returns mapped nodes', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({
      experience_nodes: [
        {
          experience_node_id: 'en-1',
          agent_id: 'agent-1',
          domain: 'coding',
          pattern_type: 'skill_route',
          statement: 'coding:repo_read',
          context_hash: 'abc',
          alpha: 5,
          beta: 1,
          weight: 0.75,
          status: 'active',
        },
      ],
    }));

    const nodes = await service.queryExperienceNodes('agent-1', 'coding');
    expect(nodes).toHaveLength(1);
    expect(nodes[0].experience_node_id).toBe('en-1');
    expect(nodes[0].alpha).toBe(5);
  });

  test('queryExperienceNodes returns empty on failure', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({}, false, 500));
    const nodes = await service.queryExperienceNodes('agent-1', 'coding');
    expect(nodes).toHaveLength(0);
  });

  // ─── getExperienceSummary ───

  test('getExperienceSummary computes top patterns from nodes', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({
      experience_nodes: [
        { experience_node_id: 'en-1', statement: 'coding:repo_read', alpha: 10, beta: 0, weight: 0.9, status: 'active' },
        { experience_node_id: 'en-2', statement: 'coding:github_mcp', alpha: 5, beta: 1, weight: 0.7, status: 'active' },
        { experience_node_id: 'en-3', statement: 'coding:old_tool', alpha: 1, beta: 5, weight: 0.1, status: 'demoted' },
      ],
    }));

    const summary = await service.getExperienceSummary('agent-1', 'coding');
    expect(summary.agent_id).toBe('agent-1');
    expect(summary.domain).toBe('coding');
    expect(summary.top_patterns[0]).toBe('coding:repo_read');
    expect(summary.demoted_patterns).toContain('coding:old_tool');
    expect(summary.preferred_routes).toHaveLength(2); // only active nodes
  });

  test('getExperienceSummary identifies recent failures', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({
      experience_nodes: [
        { experience_node_id: 'en-1', statement: 'data:sql_bad', alpha: 1, beta: 5, weight: 0.2, status: 'active' },
      ],
    }));

    const summary = await service.getExperienceSummary('agent-2', 'data');
    expect(summary.recent_failures).toContain('data:sql_bad');
  });

  // ─── updateExperience ───

  test('updateExperience posts to /telemetry and returns node', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({
      experience_node: {
        experience_node_id: 'en-1',
        agent_id: 'agent-1',
        domain: 'coding',
        pattern_type: 'skill_route',
        statement: 'coding:repo_read',
        context_hash: 'abc',
        alpha: 6,
        beta: 1,
        weight: 0.78,
        last_used_at: '2025-06-01T00:00:00Z',
        status: 'active',
        source_run_ids: ['run-1'],
      },
    }));

    const node = await service.updateExperience({
      update_id: 'upd-1',
      agent_id: 'agent-1',
      run_id: 'run-1',
      experience_node_id: 'en-1',
      outcome: 'success',
      delta_alpha: 1,
      delta_beta: 0,
      updated_at: '2025-06-01T00:00:00Z',
    });

    expect(node.experience_node_id).toBe('en-1');
    expect(node.alpha).toBe(6);
    expect(mockFetch).toHaveBeenCalledWith(
      'http://hub:8000/telemetry',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  test('updateExperience throws on failure', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse('error', false, 500));
    await expect(
      service.updateExperience({
        update_id: 'upd-2',
        agent_id: 'agent-1',
        run_id: 'run-2',
        experience_node_id: 'en-1',
        outcome: 'failure',
        delta_alpha: 0,
        delta_beta: 1,
        updated_at: '2025-06-01T00:00:00Z',
      }),
    ).rejects.toThrow('Failed to update experience');
  });
});
