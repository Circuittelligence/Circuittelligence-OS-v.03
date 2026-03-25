import { Hono } from 'hono';
import { routeProposal, ProposalInput } from '../../lib/turnstile';
import { evaluateExecutionForma, evaluateKnowledgeForma } from '../../lib/forma-execution';
import * as crypto from 'crypto';

import { SessionState } from './polaris';
import { AgentRuntime } from './agent-runtime';
import { AepAgentRuntime } from './aep-runtime';
import { CnsAgentRuntime } from './cns-runtime';
import { ResponsibilityAgentRuntime } from './responsibility-runtime';

import { PgRegistryService } from '../../registry';
import { PgExperienceMemoryService } from '../../memory';
import { PgCapabilityAssembler } from '../../functiongemma';

import { resolveTokenRole, canAccess, issueAdminToken, issueUserToken } from '../../auth/tokens';
import { buildAuthorizationUrl, exchangeCodeForTokens, getUserInfo, validateWorkspaceDomain, refreshAccessToken } from '../../auth/google';
import { verifyWebhookSignature, createCustomer, createCheckoutSession, createSubscription, cancelSubscription, getSubscription, listInvoices, createBillingPortalSession, listPaymentMethods } from '../../billing/stripe';
import type { TokenRole, TokenClaims, GoogleOAuthConfig } from '../../auth/types';
import type { StripeConfig } from '../../billing/types';

import { initializeAuth, createTenantUser, unlockPremiumFeatures } from './auth';
import { revenueGate } from './middleware';

type FormaDecision = {
  decision: 'ADMIT' | 'AUTHORIZED_EXECUTION' | 'REJECT';
  reasons: string[];
  requires_human_gate: boolean;
  forbidden_flags: string[];
  side_effect_class: string;
};

type Bindings = {
  POLARIS_STATE: any;
  HUB_EXECUTION_URL: string;
  OS_API_TOKEN?: string;
  OS_JWT_SECRET?: string;
  OS_TENANT_ID?: string;
  AGENT_RUNTIME: any;
  AEP_RUNTIME: any;
  CNS_RUNTIME: any;
  RESPONSIBILITY_RUNTIME: any;
  AI_GATEWAY_ACCOUNT?: string;
  AI_GATEWAY_NAME?: string;
  AI_GATEWAY_BASE_URL?: string;
  AI_GATEWAY_HF_MODEL?: string;
  // Google Workspace OAuth
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REDIRECT_URI?: string;
  GOOGLE_HOSTED_DOMAIN?: string;
  // Stripe
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_PUBLISHABLE_KEY?: string;
  // D1 — Lucia Auth identity database
  IDENTITY_DB?: D1Database;
};

type Variables = {
  registry: PgRegistryService;
  memory: PgExperienceMemoryService;
  assembler: PgCapabilityAssembler;
  tokenRole: TokenRole;
  tokenClaims: TokenClaims | null;
};

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

app.use('*', async (c, next) => {
  const hubUrl = c.env.HUB_EXECUTION_URL || 'http://127.0.0.1:8000';
  c.set('registry', new PgRegistryService(hubUrl));
  c.set('memory', new PgExperienceMemoryService(hubUrl));
  c.set('assembler', new PgCapabilityAssembler(hubUrl));
  await next();
});


function clampTimeout(value: number | undefined, fallback: number): number {
  const raw = Number.isFinite(value) ? (value as number) : fallback;
  return Math.max(1, Math.min(300, Math.floor(raw)));
}

function resolveTenantId(proposal: ProposalInput, env: Bindings): string {
  return (proposal as any).tenant_id
    || (proposal.context as any)?.tenant_id
    || env.OS_TENANT_ID
    || crypto.randomUUID();
}

function resolveSessionId(proposal: ProposalInput): string {
  return proposal.context?.session_id
    || (proposal as any).session_id
    || crypto.randomUUID();
}

function resolveAgentId(proposal: ProposalInput): string {
  return (proposal as any).agent_id || 'agent-default';
}

const RESPONSIBILITY_AGENT_IDS = [
  'architect',
  'research',
  'content',
  'proposal',
  'client_delivery',
  'ops',
  'hub_maintenance',
  'registry_maintenance',
  'platform_maintenance',
  'workspace_maintenance'
];

function resolveRuntimeBinding(intent: Record<string, any>, env: Bindings): any {
  const agentId = String(intent.agent_id || '').toLowerCase();
  const agentType = String(intent.agent_type || intent.agent_role || intent.agent_profile || '').toLowerCase();
  const targetMode = String(intent.target_mode || '').toLowerCase();

  const isResponsibility = RESPONSIBILITY_AGENT_IDS.some(id => agentId.includes(id) || agentType === id);

  if (isResponsibility && env.RESPONSIBILITY_RUNTIME) {
    return env.RESPONSIBILITY_RUNTIME;
  }

  if ((agentType === 'cns' || agentId.startsWith('cns') || targetMode === 'knowledge') && env.CNS_RUNTIME) {
    return env.CNS_RUNTIME;
  }

  if ((agentType === 'aep' || agentId.startsWith('aep') || targetMode === 'execution') && env.AEP_RUNTIME) {
    return env.AEP_RUNTIME;
  }

  return env.AGENT_RUNTIME;
}

function buildKosmosIntent(
  proposal: ProposalInput,
  formaDecision: FormaDecision,
  env: Bindings
): Record<string, any> {
  const now = new Date();
  const issuedAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();
  const targetSkill = (proposal as any).test_target_skill || (proposal as any).target_skill || 'AUTO';
  const targetMode = proposal.target_domain === 'knowledge' ? 'knowledge' : 'execution';

  return {
    version: 'kosmos-intent-v1',
    intent_id: crypto.randomUUID(),
    tenant_id: resolveTenantId(proposal, env),
    session_id: resolveSessionId(proposal),
    agent_id: resolveAgentId(proposal),
    domain: (proposal as any).domain || '',
    target_mode: targetMode,
    requested_outcome: (proposal as any).requested_outcome || proposal.proposal_text,
    target_skill: targetSkill,
    execution_payload: (proposal as any).execution_payload || { raw_text: proposal.proposal_text },
    forma_stamp: formaDecision.decision,
    authorization_signature: '',
    max_timeout_seconds: clampTimeout((proposal as any).test_timeout || (proposal as any).max_timeout_seconds, 60),
    max_total_attempts: (proposal as any).max_total_attempts || 3,
    requires_human_gate: formaDecision.requires_human_gate,
    forbidden_flags: formaDecision.forbidden_flags || [],
    side_effect_class: formaDecision.side_effect_class || 'external_mutation',
    allow_checkpointing: true,
    issued_at: issuedAt,
    expires_at: expiresAt
  };
}

// Helper to transition state via Durable Object
async function transitionState(c: any, newState: 'idle' | 'pending_retrieval' | 'governance_review' | 'executing') {
  if (c.env.POLARIS_STATE) {
    const id = c.env.POLARIS_STATE.idFromName('global-session');
    const obj = c.env.POLARIS_STATE.get(id);
    await obj.fetch(new Request('http://durable-object/transition', {
      method: 'POST',
      body: JSON.stringify({ state: newState }),
      headers: { 'Content-Type': 'application/json' }
    }));
  }
}

app.get('/state', async (c) => {
  if (c.env.POLARIS_STATE) {
    const id = c.env.POLARIS_STATE.idFromName('global-session');
    const obj = c.env.POLARIS_STATE.get(id);
    const res = await obj.fetch(new Request('http://durable-object/state'));
    return c.json(await res.json());
  }
  return c.json({ state: 'idle' });
});

// ── Token Resolution Middleware ─────────────────────────────────
// Resolves every request to one of: owner | admin | user | public
// Owner = OS_API_TOKEN match (hardcoded, you).
// Admin/User = valid JWT signed with OS_JWT_SECRET.
// Public = no token or invalid token.

app.use('/api/*', async (c, next) => {
  const authHeader = c.req.header('Authorization') || c.req.header('X-OS-Token') || '';
  const osToken = c.env.OS_API_TOKEN || '';
  const jwtSecret = c.env.OS_JWT_SECRET || osToken; // fallback to OS_API_TOKEN as signing key

  const { role, claims } = resolveTokenRole(authHeader, osToken, jwtSecret);
  c.set('tokenRole', role);
  c.set('tokenClaims', claims);

  // Public can only hit explicitly public routes (handled per-route)
  // All /api/* routes require at least user-level auth
  if (role === 'public') {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  await next();
});

// Revenue Gate — enforces Stripe-based Hostage model on all /api/v1/* routes
app.use('/api/v1/*', revenueGate(getStripeConfig));

// Helper: require owner role
function requireOwner(c: any): boolean {
  return c.get('tokenRole') === 'owner';
}

// Helper: require at least admin
function requireAdmin(c: any): boolean {
  const role = c.get('tokenRole');
  return role === 'owner' || role === 'admin';
}

function resolveGatewayBase(env: Bindings): string | null {
  if (env.AI_GATEWAY_BASE_URL) return env.AI_GATEWAY_BASE_URL;
  if (env.AI_GATEWAY_ACCOUNT && env.AI_GATEWAY_NAME) {
    return `https://gateway.ai.cloudflare.com/v1/${env.AI_GATEWAY_ACCOUNT}/${env.AI_GATEWAY_NAME}/huggingface`;
  }
  return null;
}

function buildGatewayRequest(
  baseUrl: string,
  body: Record<string, any>,
  env: Bindings
): { url: string; payload: Record<string, any> } {
  const normalized = baseUrl.replace(/\/+$/, '');
  const isCompat = normalized.includes('/compat');
  const isChatCompletions = normalized.endsWith('/chat/completions');

  if (isCompat || isChatCompletions) {
    const url = isChatCompletions ? normalized : `${normalized}/chat/completions`;
    const payload = body.payload && typeof body.payload === 'object' ? body.payload : body;
    if (!payload.model) {
      payload.model = env.AI_GATEWAY_HF_MODEL || 'google/functiongemma-270m-it';
    }
    return { url, payload };
  }

  const model = body.model || env.AI_GATEWAY_HF_MODEL || 'google/functiongemma-270m-it';
  const inputs = body.inputs ?? 'ping';
  const url = `${normalized}/models/${encodeURIComponent(model)}`;
  return { url, payload: { inputs } };
}


// Primary Edge Route for handling Generative Outputs (End-to-End Pipeline Unification)
app.post('/api/v1/propose', async (c) => {
  try {
    const proposal = await c.req.json() as ProposalInput;

    // POLARIS state transition to governance review
    await transitionState(c, 'governance_review');

    // Step 1.1 TURNSTILE Integration: Route the proposal
    const decision = await routeProposal(proposal);

    if (decision.stamp === 'BLOCK') {
      await transitionState(c, 'idle');
      return c.json({ status: 'rejected', decision }, 403);
    }

    const requiresForma = decision.stamp === 'KERNEL_REQUIRED'
      || decision.stamp === 'REVIEW'
      || proposal.target_domain === 'execution'
      || proposal.target_domain === 'knowledge';

    if (!requiresForma) {
      await transitionState(c, 'idle');
      return c.json({ status: 'allowed', decision });
    }

    const isKnowledge = proposal.target_domain === 'knowledge';
    const formaDecision = isKnowledge
      ? evaluateKnowledgeForma(proposal, decision)
      : evaluateExecutionForma(proposal, decision);

    if (isKnowledge && formaDecision.decision !== 'ADMIT') {
      await transitionState(c, 'idle');
      return c.json({
        status: 'forma_rejected',
        reason: formaDecision.reasons[0] || 'FORMA rejected knowledge proposal',
        decision
      }, 403);
    }

    if (!isKnowledge && formaDecision.decision !== 'AUTHORIZED_EXECUTION') {
      await transitionState(c, 'idle');
      return c.json({
        status: 'forma_rejected',
        reason: formaDecision.reasons[0] || 'FORMA rejected execution proposal',
        decision
      }, 403);
    }

    const intent = buildKosmosIntent(proposal, formaDecision, c.env);
    const hubUrl = c.env.HUB_EXECUTION_URL || 'http://127.0.0.1:8000';

    let issueResponse: Response;
    try {
      issueResponse = await fetch(`${hubUrl}/forma/issue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ intent })
      });
    } catch (e: any) {
      await transitionState(c, 'idle');
      return c.json({
        status: 'error',
        reason: 'INFRASTRUCTURE_ERROR',
        hub_response: {
          status: 'error',
          reason: 'INFRASTRUCTURE_ERROR',
          message: `HUB connection failed: ${e.message}`
        }
      }, 503);
    }

    if (!issueResponse.ok) {
      const errText = await issueResponse.text();
      await transitionState(c, 'idle');
      return c.json({ status: 'forma_issue_failed', detail: errText }, 502);
    }

    await transitionState(c, 'executing');

    const timeoutMs = (intent.max_timeout_seconds + 5) * 1000;
    const abortController = new AbortController();
    const timeoutId = setTimeout(() => abortController.abort(), timeoutMs);

    let hubResponse: Response | undefined;
    let hubData: any;
    let isCatastrophicFailure = false;

    try {
      const binding = resolveRuntimeBinding(intent, c.env);
      const id = binding.idFromName(`${intent.tenant_id}:${intent.agent_id}`);
      const runtimeObject = binding.get(id);
      hubResponse = await runtimeObject.fetch('http://agent-runtime/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ intent }),
        signal: abortController.signal
      });

      const payloadText = await hubResponse!.text();
      try {
        hubData = JSON.parse(payloadText);
      } catch (e) {
        hubData = { error: 'Failed to parse HUB response', raw: payloadText };
      }
    } catch (e: any) {
      isCatastrophicFailure = true;
      hubData = {
        status: 'error',
        reason: 'INFRASTRUCTURE_ERROR',
        message: e.name === 'AbortError'
          ? 'HUB failed to return a payload within the grace period (Watchdog Triggered).'
          : `HUB connection failed: ${e.message}`
      };
    } finally {
      clearTimeout(timeoutId);
    }

    await transitionState(c, 'idle');

    if (isCatastrophicFailure || (hubData && hubData.reason === 'INFRASTRUCTURE_ERROR')) {
      return c.json({
        status: 'error',
        reason: 'INFRASTRUCTURE_ERROR',
        hub_response: hubData
      }, 503);
    }

    return new Response(JSON.stringify({
      status: (hubResponse && hubResponse.ok) ? 'success' : 'error',
      hub_status: hubResponse ? hubResponse.status : 503,
      hub_response: hubData,
      forma_stamp: intent.forma_stamp
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });

  } catch (err: any) {
    await transitionState(c, 'idle');
    return c.json({ error: err.message }, 500);
  }
});

// Secrets Store access via AI Gateway (NO raw secret access in Worker).
// Uses cf-aig-authorization with the Secrets Store reference name.
app.post('/api/v1/ai-gateway/hf', async (c) => {
  const baseUrl = resolveGatewayBase(c.env);
  if (!baseUrl) {
    return c.json({ error: 'AI Gateway base URL not configured' }, 500);
  }

  const body = await c.req.json().catch(() => ({}));
  const { url, payload } = buildGatewayRequest(baseUrl, body, c.env);
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'cf-aig-authorization': 'CIRCUIT_HF_TOKEN',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  const text = await response.text();
  return new Response(text, {
    status: response.status,
    headers: { 'Content-Type': response.headers.get('Content-Type') || 'application/json' }
  });
});

app.post('/api/v1/execute', async (c) => {
  const body = await c.req.json();
  const intent = body.intent || body;

  if (!intent || !['AUTHORIZED_EXECUTION', 'ADMIT'].includes(intent.forma_stamp)) {
    return c.json({ error: 'Invalid FORMA stamp' }, 403);
  }

  const binding = resolveRuntimeBinding(intent, c.env);
  const id = binding.idFromName(`${intent.tenant_id}:${intent.agent_id}`);
  const runtimeObject = binding.get(id);
  const response = await runtimeObject.fetch('http://agent-runtime/execute', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ intent })
  });

  const payload = await response.text();
  return new Response(payload, { status: response.status, headers: { 'Content-Type': 'application/json' } });
});

// ── Google Workspace OAuth Routes ──────────────────────────────

function getGoogleConfig(env: Bindings): GoogleOAuthConfig | null {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return null;
  return {
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    redirect_uri: env.GOOGLE_REDIRECT_URI || '',
    hosted_domain: env.GOOGLE_HOSTED_DOMAIN || '',
  };
}

function getStripeConfig(env: Bindings): StripeConfig | null {
  if (!env.STRIPE_SECRET_KEY) return null;
  return {
    secret_key: env.STRIPE_SECRET_KEY,
    webhook_secret: env.STRIPE_WEBHOOK_SECRET || '',
    publishable_key: env.STRIPE_PUBLISHABLE_KEY || '',
  };
}

// GET /auth/login — redirect to Google consent screen
app.get('/auth/login', async (c) => {
  const config = getGoogleConfig(c.env);
  if (!config) return c.json({ error: 'Google OAuth not configured' }, 500);

  const nonce = crypto.randomUUID();
  const state = { nonce, redirect_after: c.req.query('redirect') || '/' };
  const url = buildAuthorizationUrl(config, state);
  return c.redirect(url);
});

// GET /auth/callback — Google sends the user back here with ?code=...
app.get('/auth/callback', async (c) => {
  const config = getGoogleConfig(c.env);
  if (!config) return c.json({ error: 'Google OAuth not configured' }, 500);

  const code = c.req.query('code');
  if (!code) return c.json({ error: 'Missing authorization code' }, 400);

  const tokens = await exchangeCodeForTokens(config, code);
  const userInfo = await getUserInfo(tokens.access_token);

  if (!validateWorkspaceDomain(userInfo, config.hosted_domain)) {
    return c.json({ error: 'Email not from authorized Workspace domain' }, 403);
  }

  // Look up or create user via HUB
  const hubUrl = c.env.HUB_EXECUTION_URL || 'http://127.0.0.1:8000';
  const tenantId = c.env.OS_TENANT_ID || '';
  const jwtSecret = c.env.OS_JWT_SECRET || c.env.OS_API_TOKEN || '';

  // Resolve role: for now, first user from the domain gets admin, rest get user.
  // In production you'd check core.users for existing role assignment.
  const role: TokenRole = 'admin';
  const userId = crypto.randomUUID();

  // Hostage mode — read only until Stripe payment unlocks premium scopes
  const osToken = issueAdminToken(jwtSecret, tenantId, userId, userInfo.email, [
    'read',
  ], 3600);

  // Parse state for redirect
  let redirectAfter = '/';
  try {
    const stateParam = c.req.query('state');
    if (stateParam) {
      const parsed = JSON.parse(stateParam);
      redirectAfter = parsed.redirect_after || '/';
    }
  } catch {}

  return c.json({
    token: osToken,
    token_type: 'Bearer',
    expires_in: 3600,
    role,
    user: {
      user_id: userId,
      email: userInfo.email,
      name: userInfo.name,
      picture: userInfo.picture,
      tenant_id: tenantId,
    },
    google_access_token: tokens.access_token,
    google_refresh_token: tokens.refresh_token,
    redirect: redirectAfter,
  });
});

// POST /auth/refresh — exchange a Google refresh token for a new OS JWT
app.post('/auth/refresh', async (c) => {
  const config = getGoogleConfig(c.env);
  if (!config) return c.json({ error: 'Google OAuth not configured' }, 500);

  const body = await c.req.json().catch(() => ({}));
  const refreshToken = (body as any).refresh_token;
  if (!refreshToken) return c.json({ error: 'Missing refresh_token' }, 400);

  const tokens = await refreshAccessToken(config, refreshToken);
  const userInfo = await getUserInfo(tokens.access_token);

  if (!validateWorkspaceDomain(userInfo, config.hosted_domain)) {
    return c.json({ error: 'Email not from authorized Workspace domain' }, 403);
  }

  const jwtSecret = c.env.OS_JWT_SECRET || c.env.OS_API_TOKEN || '';
  const tenantId = c.env.OS_TENANT_ID || '';
  const userId = crypto.randomUUID();

  // Hostage mode — read only until Stripe payment unlocks premium scopes
  const osToken = issueAdminToken(jwtSecret, tenantId, userId, userInfo.email, [
    'read',
  ], 3600);

  return c.json({
    token: osToken,
    token_type: 'Bearer',
    expires_in: 3600,
    google_access_token: tokens.access_token,
  });
});

// ── Stripe Billing Routes ──────────────────────────────────────

// POST /api/v1/billing/checkout — create a Stripe Checkout Session
app.post('/api/v1/billing/checkout', async (c) => {
  if (!requireAdmin(c)) return c.json({ error: 'Forbidden' }, 403);

  const stripe = getStripeConfig(c.env);
  if (!stripe) return c.json({ error: 'Stripe not configured' }, 500);

  const body = await c.req.json() as Record<string, any>;
  const { customer_id, price_id, success_url, cancel_url } = body;
  if (!customer_id || !price_id) {
    return c.json({ error: 'Missing customer_id or price_id' }, 400);
  }

  const tenantId = c.get('tokenClaims')?.tenant_id || c.env.OS_TENANT_ID || '';
  const session = await createCheckoutSession(
    stripe, customer_id, price_id, tenantId,
    success_url || 'https://os.urbanbotandbrand.com/billing/success',
    cancel_url || 'https://os.urbanbotandbrand.com/billing/cancel',
  );
  return c.json(session);
});

// POST /api/v1/billing/customers — create a Stripe customer
app.post('/api/v1/billing/customers', async (c) => {
  if (!requireAdmin(c)) return c.json({ error: 'Forbidden' }, 403);

  const stripe = getStripeConfig(c.env);
  if (!stripe) return c.json({ error: 'Stripe not configured' }, 500);

  const body = await c.req.json() as Record<string, any>;
  const tenantId = c.get('tokenClaims')?.tenant_id || c.env.OS_TENANT_ID || '';
  const customer = await createCustomer(stripe, body.email, body.name, tenantId);
  return c.json(customer);
});

// POST /api/v1/billing/subscriptions — create a subscription
app.post('/api/v1/billing/subscriptions', async (c) => {
  if (!requireAdmin(c)) return c.json({ error: 'Forbidden' }, 403);

  const stripe = getStripeConfig(c.env);
  if (!stripe) return c.json({ error: 'Stripe not configured' }, 500);

  const body = await c.req.json() as Record<string, any>;
  const tenantId = c.get('tokenClaims')?.tenant_id || c.env.OS_TENANT_ID || '';
  const sub = await createSubscription(stripe, body.customer_id, body.price_id, tenantId);
  return c.json(sub);
});

// GET /api/v1/billing/subscriptions/:id — get subscription details
app.get('/api/v1/billing/subscriptions/:id', async (c) => {
  const stripe = getStripeConfig(c.env);
  if (!stripe) return c.json({ error: 'Stripe not configured' }, 500);

  const sub = await getSubscription(stripe, c.req.param('id'));
  return c.json(sub);
});

// POST /api/v1/billing/subscriptions/:id/cancel — cancel a subscription
app.post('/api/v1/billing/subscriptions/:id/cancel', async (c) => {
  if (!requireAdmin(c)) return c.json({ error: 'Forbidden' }, 403);

  const stripe = getStripeConfig(c.env);
  if (!stripe) return c.json({ error: 'Stripe not configured' }, 500);

  const body = await c.req.json().catch(() => ({})) as Record<string, any>;
  const atPeriodEnd = body.at_period_end !== false;
  const sub = await cancelSubscription(stripe, c.req.param('id'), atPeriodEnd);
  return c.json(sub);
});

// GET /api/v1/billing/invoices — list invoices for a customer
app.get('/api/v1/billing/invoices', async (c) => {
  const stripe = getStripeConfig(c.env);
  if (!stripe) return c.json({ error: 'Stripe not configured' }, 500);

  const customerId = c.req.query('customer_id');
  if (!customerId) return c.json({ error: 'Missing customer_id' }, 400);

  const invoices = await listInvoices(stripe, customerId);
  return c.json(invoices);
});

// GET /api/v1/billing/payment-methods — list payment methods
app.get('/api/v1/billing/payment-methods', async (c) => {
  const stripe = getStripeConfig(c.env);
  if (!stripe) return c.json({ error: 'Stripe not configured' }, 500);

  const customerId = c.req.query('customer_id');
  if (!customerId) return c.json({ error: 'Missing customer_id' }, 400);

  const methods = await listPaymentMethods(stripe, customerId);
  return c.json(methods);
});

// POST /api/v1/billing/portal — create a Stripe Billing Portal session
app.post('/api/v1/billing/portal', async (c) => {
  if (!requireAdmin(c)) return c.json({ error: 'Forbidden' }, 403);

  const stripe = getStripeConfig(c.env);
  if (!stripe) return c.json({ error: 'Stripe not configured' }, 500);

  const body = await c.req.json() as Record<string, any>;
  const session = await createBillingPortalSession(
    stripe, body.customer_id,
    body.return_url || 'https://os.urbanbotandbrand.com/billing',
  );
  return c.json(session);
});

// POST /webhooks/stripe — Stripe webhook receiver (no auth — Stripe signs it)
app.post('/webhooks/stripe', async (c) => {
  const stripe = getStripeConfig(c.env);
  if (!stripe) return c.json({ error: 'Stripe not configured' }, 500);

  const signature = c.req.header('Stripe-Signature') || '';
  const rawBody = await c.req.text();

  const { valid, event, error } = verifyWebhookSignature(
    rawBody, signature, stripe.webhook_secret,
  );

  if (!valid) {
    return c.json({ error: error || 'Invalid signature' }, 400);
  }

  // Process webhook events
  const eventType = event.type;
  const data = event.data?.object;

  // Unlock premium features in D1 when checkout completes
  if (eventType === 'checkout.session.completed' && c.env.IDENTITY_DB) {
    const customerId = data?.customer;
    const clientRefId = data?.client_reference_id; // user ID passed at checkout creation
    if (customerId && clientRefId) {
      try {
        await unlockPremiumFeatures(c.env.IDENTITY_DB, clientRefId, customerId);
      } catch {
        // Will retry on next webhook delivery
      }
    }
  }

  // Forward to HUB for DB persistence
  const hubUrl = c.env.HUB_EXECUTION_URL || 'http://127.0.0.1:8000';
  try {
    await fetch(`${hubUrl}/billing/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event_type: eventType, data, stripe_event_id: event.id }),
    });
  } catch {
    // Log but don't fail — Stripe will retry
  }

  return c.json({ received: true });
});

// GET /api/v1/billing/config — return publishable key for client-side
app.get('/api/v1/billing/config', async (c) => {
  return c.json({
    publishable_key: c.env.STRIPE_PUBLISHABLE_KEY || '',
  });
});

export { SessionState, AgentRuntime, AepAgentRuntime, CnsAgentRuntime, ResponsibilityAgentRuntime };
export default app;
