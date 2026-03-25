/**
 * Circuittelligence OS — Stripe Integration
 *
 * Direct Stripe API calls. No SDK wrapper — uses fetch against
 * https://api.stripe.com/v1/* with form-encoded bodies, exactly
 * as Stripe prescribes for server-side integrations.
 *
 * This runs in Cloudflare Workers where Node.js stripe SDK is not available.
 * Stripe's REST API is the prescribed approach for edge runtimes.
 */

import * as crypto from 'crypto';
import type { StripeConfig } from './types';

const STRIPE_API = 'https://api.stripe.com/v1';

function stripeHeaders(secretKey: string): Record<string, string> {
  return {
    'Authorization': `Bearer ${secretKey}`,
    'Content-Type': 'application/x-www-form-urlencoded',
    'Stripe-Version': '2024-12-18.acacia',
  };
}

function encodeBody(params: Record<string, string | number | boolean | undefined>): string {
  const entries: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) {
      entries.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
    }
  }
  return entries.join('&');
}

// Nested param encoding for Stripe (e.g., metadata[tenant_id])
function encodeNestedBody(params: Record<string, any>, prefix?: string): string {
  const entries: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    const fullKey = prefix ? `${prefix}[${key}]` : key;
    if (typeof value === 'object' && !Array.isArray(value)) {
      entries.push(encodeNestedBody(value, fullKey));
    } else {
      entries.push(`${encodeURIComponent(fullKey)}=${encodeURIComponent(String(value))}`);
    }
  }
  return entries.join('&');
}

async function stripeRequest(
  method: string,
  path: string,
  secretKey: string,
  body?: Record<string, any>,
): Promise<any> {
  const url = `${STRIPE_API}${path}`;
  const opts: RequestInit = {
    method,
    headers: stripeHeaders(secretKey),
  };
  if (body && (method === 'POST' || method === 'DELETE')) {
    opts.body = encodeNestedBody(body);
  }

  const res = await fetch(url, opts);
  const data = await res.json();

  if (!res.ok) {
    const err = (data as any).error;
    throw new Error(
      `Stripe ${method} ${path} failed (${res.status}): ${err?.message || JSON.stringify(data)}`
    );
  }

  return data;
}

// ── Customers ──────────────────────────────────────────────────

export async function createCustomer(
  config: StripeConfig,
  email: string,
  name: string,
  tenantId: string,
): Promise<any> {
  return stripeRequest('POST', '/customers', config.secret_key, {
    email,
    name,
    metadata: { tenant_id: tenantId },
  });
}

export async function getCustomer(config: StripeConfig, customerId: string): Promise<any> {
  return stripeRequest('GET', `/customers/${customerId}`, config.secret_key);
}

export async function updateCustomer(
  config: StripeConfig,
  customerId: string,
  params: { email?: string; name?: string; metadata?: Record<string, string> },
): Promise<any> {
  return stripeRequest('POST', `/customers/${customerId}`, config.secret_key, params);
}

// ── Subscriptions ──────────────────────────────────────────────

export async function createSubscription(
  config: StripeConfig,
  customerId: string,
  priceId: string,
  tenantId: string,
): Promise<any> {
  return stripeRequest('POST', '/subscriptions', config.secret_key, {
    customer: customerId,
    'items[0][price]': priceId,
    payment_behavior: 'default_incomplete',
    payment_settings: { save_default_payment_method: 'on_subscription' },
    expand: ['latest_invoice.payment_intent'],
    metadata: { tenant_id: tenantId },
  });
}

export async function getSubscription(config: StripeConfig, subscriptionId: string): Promise<any> {
  return stripeRequest('GET', `/subscriptions/${subscriptionId}`, config.secret_key);
}

export async function cancelSubscription(
  config: StripeConfig,
  subscriptionId: string,
  atPeriodEnd: boolean = true,
): Promise<any> {
  if (atPeriodEnd) {
    return stripeRequest('POST', `/subscriptions/${subscriptionId}`, config.secret_key, {
      cancel_at_period_end: 'true',
    });
  }
  return stripeRequest('DELETE', `/subscriptions/${subscriptionId}`, config.secret_key);
}

export async function updateSubscription(
  config: StripeConfig,
  subscriptionId: string,
  newPriceId: string,
): Promise<any> {
  // Get current subscription to find the item ID
  const sub = await getSubscription(config, subscriptionId);
  const itemId = sub.items?.data?.[0]?.id;
  if (!itemId) throw new Error('No subscription item found');

  return stripeRequest('POST', `/subscriptions/${subscriptionId}`, config.secret_key, {
    'items[0][id]': itemId,
    'items[0][price]': newPriceId,
    proration_behavior: 'create_prorations',
  });
}

// ── Checkout Sessions ──────────────────────────────────────────

export async function createCheckoutSession(
  config: StripeConfig,
  customerId: string,
  priceId: string,
  tenantId: string,
  successUrl: string,
  cancelUrl: string,
): Promise<any> {
  return stripeRequest('POST', '/checkout/sessions', config.secret_key, {
    customer: customerId,
    'line_items[0][price]': priceId,
    'line_items[0][quantity]': '1',
    mode: 'subscription',
    success_url: successUrl,
    cancel_url: cancelUrl,
    metadata: { tenant_id: tenantId },
  });
}

// ── Payment Methods ────────────────────────────────────────────

export async function listPaymentMethods(
  config: StripeConfig,
  customerId: string,
): Promise<any> {
  return stripeRequest(
    'GET',
    `/customers/${customerId}/payment_methods?type=card`,
    config.secret_key,
  );
}

export async function detachPaymentMethod(
  config: StripeConfig,
  paymentMethodId: string,
): Promise<any> {
  return stripeRequest('POST', `/payment_methods/${paymentMethodId}/detach`, config.secret_key);
}

// ── Invoices ───────────────────────────────────────────────────

export async function listInvoices(
  config: StripeConfig,
  customerId: string,
  limit: number = 10,
): Promise<any> {
  return stripeRequest(
    'GET',
    `/invoices?customer=${customerId}&limit=${limit}`,
    config.secret_key,
  );
}

export async function getInvoice(config: StripeConfig, invoiceId: string): Promise<any> {
  return stripeRequest('GET', `/invoices/${invoiceId}`, config.secret_key);
}

// ── Billing Portal ─────────────────────────────────────────────

export async function createBillingPortalSession(
  config: StripeConfig,
  customerId: string,
  returnUrl: string,
): Promise<any> {
  return stripeRequest('POST', '/billing_portal/sessions', config.secret_key, {
    customer: customerId,
    return_url: returnUrl,
  });
}

// ── Webhook Signature Verification ─────────────────────────────

/**
 * Verify Stripe webhook signature.
 * Stripe signs webhooks with HMAC-SHA256 using the webhook signing secret.
 * The signature is in the Stripe-Signature header as:
 *   t=<timestamp>,v1=<signature>
 *
 * Tolerance: 300 seconds (5 minutes) by default.
 */
export function verifyWebhookSignature(
  payload: string,
  signatureHeader: string,
  webhookSecret: string,
  toleranceSeconds: number = 300,
): { valid: boolean; event?: any; error?: string } {
  const elements = signatureHeader.split(',');
  let timestamp: string | undefined;
  let signature: string | undefined;

  for (const element of elements) {
    const [key, value] = element.split('=', 2);
    if (key === 't') timestamp = value;
    if (key === 'v1') signature = value;
  }

  if (!timestamp || !signature) {
    return { valid: false, error: 'Missing timestamp or signature' };
  }

  const ts = parseInt(timestamp, 10);
  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - ts) > toleranceSeconds) {
    return { valid: false, error: 'Timestamp outside tolerance' };
  }

  // Stripe's prescribed signature computation:
  // HMAC-SHA256(webhook_secret, "<timestamp>.<raw_body>")
  const signedPayload = `${timestamp}.${payload}`;
  const hmac = crypto.createHmac('sha256', webhookSecret);
  hmac.update(signedPayload);
  const expectedSignature = hmac.digest('hex');

  // Constant-time comparison
  if (expectedSignature.length !== signature.length) {
    return { valid: false, error: 'Signature mismatch' };
  }
  let diff = 0;
  for (let i = 0; i < expectedSignature.length; i++) {
    diff |= expectedSignature.charCodeAt(i) ^ signature.charCodeAt(i);
  }
  if (diff !== 0) {
    return { valid: false, error: 'Signature mismatch' };
  }

  try {
    const event = JSON.parse(payload);
    return { valid: true, event };
  } catch {
    return { valid: false, error: 'Invalid JSON payload' };
  }
}
