import { describe, test, expect, vi, beforeEach } from 'vitest';
import { PgRegistryService } from './PgRegistryService';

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

describe('PgRegistryService', () => {
  let service: PgRegistryService;

  beforeEach(() => {
    mockFetch.mockReset();
    service = new PgRegistryService('http://hub:8000');
  });

  // ─── getSkillDefinition ───

  test('getSkillDefinition returns skill when found', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({
      skill_definition: {
        skill_id: 'repo_read',
        name: 'repo_read',
        domain: 'coding',
        version: '1.0.0',
      },
    }));

    const skill = await service.getSkillDefinition('repo_read');
    expect(skill).not.toBeNull();
    expect(skill!.skill_id).toBe('repo_read');
    expect(skill!.domain).toBe('coding');
    expect(mockFetch).toHaveBeenCalledWith(
      'http://hub:8000/dispatch',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  test('getSkillDefinition returns null on 404', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({}, false, 404));
    const skill = await service.getSkillDefinition('nonexistent');
    expect(skill).toBeNull();
  });

  // ─── getSkillManifest ───

  test('getSkillManifest returns manifest', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({
      skill_manifest: {
        manifest_id: 'mf-001',
        skill_id: 'repo_read',
        version: '1.0.0',
        execution_type: 'python_module',
        command: 'hub.tools.repo_read',
        timeout_seconds: 30,
      },
    }));

    const manifest = await service.getSkillManifest('repo_read', '1.0.0');
    expect(manifest).not.toBeNull();
    expect(manifest!.manifest_id).toBe('mf-001');
    expect(manifest!.execution_type).toBe('python_module');
  });

  test('getSkillManifest returns null on failure', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({}, false, 500));
    const manifest = await service.getSkillManifest('bad', '0.0.0');
    expect(manifest).toBeNull();
  });

  // ─── getPlaybookTemplate ───

  test('getPlaybookTemplate returns playbook', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({
      playbook_template: {
        playbook_id: 'pb-001',
        name: 'Deploy Workflow',
        domain: 'ops',
        goal_class: 'deploy',
      },
    }));

    const pb = await service.getPlaybookTemplate('pb-001');
    expect(pb).not.toBeNull();
    expect(pb!.name).toBe('Deploy Workflow');
  });

  // ─── queryCapabilities ───

  test('queryCapabilities returns skills and playbooks', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({
      skills: [
        { name: 'repo_read', skill_id: 'repo_read', domain: 'coding' },
        { name: 'github_mcp', skill_id: 'github_mcp', domain: 'coding' },
      ],
      playbooks: [
        { playbook_id: 'pb-1', name: 'Code Review', domain: 'coding', goal_class: 'review' },
      ],
    }));

    const result = await service.queryCapabilities('coding', 'review');
    expect(result.skills).toHaveLength(2);
    expect(result.playbooks).toHaveLength(1);
    expect(result.skills[0].name).toBe('repo_read');
  });

  test('queryCapabilities returns empty on failure', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({}, false, 500));
    const result = await service.queryCapabilities('bad', 'bad');
    expect(result.skills).toHaveLength(0);
    expect(result.playbooks).toHaveLength(0);
  });

  // ─── recordEvidence ───

  test('recordEvidence posts to /telemetry', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ ok: true }));

    await service.recordEvidence({
      evidence_id: 'ev-001',
      capability_type: 'skill',
      capability_ref: 'repo_read',
      success: true,
      policy_violation: false,
      drift_flags: [],
      recorded_at: '2025-01-01T00:00:00Z',
    });

    expect(mockFetch).toHaveBeenCalledWith(
      'http://hub:8000/telemetry',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  test('recordEvidence throws on failure', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse('Server Error', false, 500));
    await expect(
      service.recordEvidence({
        evidence_id: 'ev-002',
        capability_type: 'skill',
        capability_ref: 'bad_skill',
        success: false,
        policy_violation: true,
        drift_flags: ['schema_mismatch'],
        recorded_at: '2025-01-01T00:00:00Z',
      }),
    ).rejects.toThrow('Failed to record evidence');
  });

  // ─── URL normalization ───

  test('strips trailing slashes from hubUrl', async () => {
    const svc = new PgRegistryService('http://hub:8000///');
    mockFetch.mockResolvedValueOnce(jsonResponse({}));
    await svc.getSkillDefinition('test');
    expect(mockFetch).toHaveBeenCalledWith(
      'http://hub:8000/dispatch',
      expect.any(Object),
    );
  });
});
