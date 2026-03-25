export type HubCallResult = {
  ok: boolean;
  status: number;
  data: any;
  raw: string;
};

export async function fetchJson(url: string, init?: RequestInit): Promise<HubCallResult> {
  const response = await fetch(url, init);
  const raw = await response.text();
  let data: any = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch (e) {
    data = { error: 'Invalid JSON', raw };
  }
  return {
    ok: response.ok,
    status: response.status,
    data,
    raw,
  };
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function cloneIntent(intent: Record<string, any>, overrides: Record<string, any>): Record<string, any> {
  const mergedPayload = {
    ...(intent.execution_payload || {}),
    ...(overrides.execution_payload || {}),
  };
  return {
    ...intent,
    ...overrides,
    execution_payload: mergedPayload,
  };
}

export function requireFormaStamp(intent: Record<string, any>): string | null {
  const stamp = intent?.forma_stamp;
  if (!stamp || !['AUTHORIZED_EXECUTION', 'ADMIT'].includes(stamp)) {
    return 'Invalid FORMA stamp';
  }
  return null;
}

export function resolveHubUrl(env: Record<string, any>): string {
  return env.HUB_EXECUTION_URL || 'http://127.0.0.1:8000';
}

export function buildCapabilityRequest(domain: string | undefined, summary: string, priority = 5): Record<string, any> {
  return {
    requested_capability_class: 'skill',
    requested_scope: { domain: domain || 'unknown' },
    reasoning_summary: summary,
    context_refs: [],
    priority,
  };
}
