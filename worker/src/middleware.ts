/**
 * Circuittelligence OS — Global Access & Revenue Middleware
 * This middleware acts as the primary "Control Valve" for the OS.
 * It can be toggled between "Strict Hostage" (Paid Only) and "Freemium/Promo" modes.
 */
import { getCustomer } from '../../billing/stripe';
import type { StripeConfig } from '../../billing/types';

/**
 * Revenue gate middleware factory.
 * Mount on '/api/v1/*' to enforce the Hostage model.
 */
export function revenueGate(getStripeConfig: (env: any) => StripeConfig | null) {
  return async (c: any, next: any) => {
    // Owner bypasses revenue gate — this is you
    if (c.get('tokenRole') === 'owner') return next();

    const payload = c.get('tokenClaims');

    // 1. Identity Check (The Hard Block - Must be logged in)
    if (!payload) {
      return c.json({ error: "UNAUTHORIZED", message: "Login required." }, 401);
    }

    // 2. Revenue Check (The "Hostage" Gate)
    const hasPaid = payload.scopes?.includes('billing');

    /**
     * STRIPE-BASED PROMOTIONAL LOGIC
     * Instead of code-based toggles, we check the Stripe Customer for active promotions/coupons.
     * This allows marketing to control access via Stripe Dashboard without dev intervention.
     */
    let hasValidStripePromo = false;

    if (!hasPaid && payload.stripe_customer_id) {
      const stripe = getStripeConfig(c.env);
      if (stripe) {
        try {
          const customer = await getCustomer(stripe, payload.stripe_customer_id);

          // Check for active coupons or promotion codes applied to the customer or their subscriptions
          const hasActiveCoupon = !!(customer as any).discount;
          const hasActiveSubPromo = (customer as any).subscriptions?.data?.some((sub: any) => !!sub.discount);

          if (hasActiveCoupon || hasActiveSubPromo) {
            hasValidStripePromo = true;
          }
        } catch (e) {
          // If Stripe lookup fails, we default to the "Hostage" state for safety
          hasValidStripePromo = false;
        }
      }
    }

    // 3. Final Enforcement
    // Users are held hostage IF they haven't paid AND have no valid Stripe promotion
    if (!hasPaid && !hasValidStripePromo) {
      return c.json({
        error: "SUBSCRIPTION_REQUIRED",
        message: "Access to Circuittelligence OS requires an active plan or a valid promotional code.",
        checkout_url: "/api/v1/billing/subscribe"
      }, 402);
    }

    /**
     * 4. Granular "Hostage" Control
     * Even with a Promo, we might want to prevent heavy execution costs (The "Revenue Guard")
     */
    if (hasValidStripePromo && c.req.path.includes('/execute')) {
       // Optional: Check if the specific promo allows execution, or force upgrade for HUB tasks
       // return c.json({ error: "UPGRADE_REQUIRED", message: "Agent execution requires a paid plan." }, 402);
    }

    await next();
  };
}
