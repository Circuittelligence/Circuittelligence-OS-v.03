/**
 * Circuittelligence OS — Billing Types
 *
 * Maps to Stripe's actual object shapes. No abstraction layer.
 */

export interface StripeConfig {
  /** Stripe secret key (sk_live_... or sk_test_...) */
  secret_key: string;
  /** Stripe webhook signing secret (whsec_...) */
  webhook_secret: string;
  /** Stripe publishable key for client-side (pk_live_... or pk_test_...) */
  publishable_key: string;
}

export interface CustomerRecord {
  tenant_id: string;
  stripe_customer_id: string;
  email: string;
  name?: string;
  created_at: string;
}

export interface SubscriptionRecord {
  subscription_id: string;
  tenant_id: string;
  stripe_subscription_id: string;
  stripe_customer_id: string;
  stripe_price_id: string;
  status: 'active' | 'past_due' | 'canceled' | 'incomplete' | 'trialing' | 'unpaid';
  current_period_start: string;
  current_period_end: string;
  cancel_at_period_end: boolean;
  created_at: string;
  updated_at: string;
}

export interface PaymentMethodRecord {
  payment_method_id: string;
  tenant_id: string;
  stripe_payment_method_id: string;
  type: string;
  card_last4?: string;
  card_brand?: string;
  card_exp_month?: number;
  card_exp_year?: number;
  is_default: boolean;
  created_at: string;
}

export interface InvoiceRecord {
  invoice_id: string;
  tenant_id: string;
  stripe_invoice_id: string;
  stripe_subscription_id?: string;
  amount_due: number;
  amount_paid: number;
  currency: string;
  status: 'draft' | 'open' | 'paid' | 'void' | 'uncollectible';
  invoice_url?: string;
  invoice_pdf?: string;
  period_start: string;
  period_end: string;
  created_at: string;
}

export type WebhookEventType =
  | 'checkout.session.completed'
  | 'customer.subscription.created'
  | 'customer.subscription.updated'
  | 'customer.subscription.deleted'
  | 'invoice.paid'
  | 'invoice.payment_failed'
  | 'payment_method.attached'
  | 'payment_method.detached';
