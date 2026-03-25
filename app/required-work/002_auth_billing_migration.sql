-- Circuittelligence OS — Auth & Billing Schema Migration
-- Adds auth.* and billing.* schemas for Google Workspace IdP and Stripe payments

CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS billing;

-- ── Auth Tables ────────────────────────────────────────────────

create table auth.oauth_configs (
  config_id uuid primary key,
  provider text not null check (provider in ('google_workspace')),
  client_id text not null,
  hosted_domain text not null,
  redirect_uri text not null,
  scopes text not null,
  status text not null default 'active' check (status in ('active','disabled')),
  created_at timestamptz not null default now()
);

create table auth.user_identities (
  identity_id uuid primary key,
  user_id uuid not null references core.users(user_id) on delete cascade,
  tenant_id uuid not null references core.tenants(tenant_id) on delete cascade,
  provider text not null check (provider in ('google_workspace')),
  provider_sub text not null,
  email text not null,
  email_verified boolean not null default false,
  hosted_domain text,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_sub)
);

create index idx_user_identities_user on auth.user_identities (user_id);
create index idx_user_identities_email on auth.user_identities (email);

create table auth.refresh_tokens (
  token_id uuid primary key,
  user_id uuid not null references core.users(user_id) on delete cascade,
  tenant_id uuid not null references core.tenants(tenant_id) on delete cascade,
  google_refresh_token text not null,
  google_access_token text,
  google_token_expires_at timestamptz,
  os_refresh_token_hash text not null,
  status text not null default 'active' check (status in ('active','revoked','expired')),
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);

create index idx_refresh_tokens_user on auth.refresh_tokens (user_id, status);
create index idx_refresh_tokens_hash on auth.refresh_tokens (os_refresh_token_hash);

create table auth.access_log (
  log_id uuid primary key,
  user_id uuid references core.users(user_id) on delete set null,
  tenant_id uuid references core.tenants(tenant_id) on delete set null,
  role text not null,
  action text not null,
  resource text,
  ip_address text,
  user_agent text,
  success boolean not null,
  failure_reason text,
  recorded_at timestamptz not null default now()
);

create index idx_access_log_user on auth.access_log (user_id, recorded_at desc);
create index idx_access_log_tenant on auth.access_log (tenant_id, recorded_at desc);

-- ── Billing Tables ─────────────────────────────────────────────

create table billing.customers (
  customer_id uuid primary key,
  tenant_id uuid not null references core.tenants(tenant_id) on delete cascade,
  stripe_customer_id text unique not null,
  email text not null,
  name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_billing_customers_tenant on billing.customers (tenant_id);
create index idx_billing_customers_stripe on billing.customers (stripe_customer_id);

create table billing.subscriptions (
  subscription_id uuid primary key,
  tenant_id uuid not null references core.tenants(tenant_id) on delete cascade,
  stripe_subscription_id text unique not null,
  stripe_customer_id text not null,
  stripe_price_id text not null,
  status text not null check (status in ('active','past_due','canceled','incomplete','trialing','unpaid')),
  current_period_start timestamptz not null,
  current_period_end timestamptz not null,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_billing_subscriptions_tenant on billing.subscriptions (tenant_id, status);
create index idx_billing_subscriptions_stripe on billing.subscriptions (stripe_subscription_id);

create table billing.payment_methods (
  payment_method_id uuid primary key,
  tenant_id uuid not null references core.tenants(tenant_id) on delete cascade,
  stripe_payment_method_id text unique not null,
  type text not null,
  card_last4 text,
  card_brand text,
  card_exp_month integer,
  card_exp_year integer,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

create index idx_billing_payment_methods_tenant on billing.payment_methods (tenant_id);

create table billing.invoices (
  invoice_id uuid primary key,
  tenant_id uuid not null references core.tenants(tenant_id) on delete cascade,
  stripe_invoice_id text unique not null,
  stripe_subscription_id text,
  amount_due integer not null,
  amount_paid integer not null default 0,
  currency text not null default 'usd',
  status text not null check (status in ('draft','open','paid','void','uncollectible')),
  invoice_url text,
  invoice_pdf text,
  period_start timestamptz not null,
  period_end timestamptz not null,
  created_at timestamptz not null default now()
);

create index idx_billing_invoices_tenant on billing.invoices (tenant_id, created_at desc);
create index idx_billing_invoices_stripe on billing.invoices (stripe_invoice_id);

create table billing.webhook_events (
  event_id uuid primary key,
  stripe_event_id text unique not null,
  event_type text not null,
  payload jsonb not null,
  processed boolean not null default false,
  processed_at timestamptz,
  error text,
  received_at timestamptz not null default now()
);

create index idx_billing_webhook_events_type on billing.webhook_events (event_type, processed);
