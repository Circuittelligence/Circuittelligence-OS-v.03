/**
 * Circuittelligence OS — Edge-Native Identity Layer
 * Implementation: Lucia Auth + Cloudflare D1
 * This replaces the "Hard Block" with a Managed User Database that
 * handles sessions, MFA, and granular permission persistence.
 */
import { lucia } from "lucia";
import { d1 } from "@lucia-auth/adapter-sqlite";
import { hmac } from "crypto";

// 1. Initialize the Managed Session Adapter (D1)
// This maps your D1 SQL table to the Identity layer
export const initializeAuth = (db: D1Database) => {
  return lucia({
    adapter: d1(db, {
      user: "user",        // Table for Identity
      session: "session"   // Table for active sessions
    }),
    env: "PROD",
    getUserAttributes: (data) => {
      return {
        email: data.email,
        stripeCustomerId: data.stripe_customer_id,
        isPromotional: data.is_promotional,
        // The scopes are stored in D1 and injected into every session
        scopes: JSON.parse(data.scopes || "[]")
      };
    }
  });
};

/**
 * 2. The "Non-Dissonant" Signup Flow
 * Instead of writing SQL, you call the library.
 * This automatically handles password hashing and salt generation.
 */
export async function createTenantUser(auth: any, email: string, rawPassword: string) {
  const user = await auth.createUser({
    key: {
      providerId: "email",
      providerUserId: email.toLowerCase(),
      password: rawPassword // Hashed automatically by Lucia
    },
    attributes: {
      email: email.toLowerCase(),
      stripe_customer_id: null, // Starts empty (Hostage Mode)
      scopes: JSON.stringify(['read']) // Default "Free" scope
    }
  });
  return user;
}

/**
 * 3. The Session Upgrade (Post-Payment)
 * When the Stripe Webhook hits, we update the D1 database.
 * This "Unlocks" the hostage state for the next session request.
 */
export async function unlockPremiumFeatures(db: D1Database, userId: string, stripeId: string) {
  const premiumScopes = ['read', 'execute', 'registry', 'billing', 'write'];

  await db.prepare(
    "UPDATE user SET stripe_customer_id = ?, scopes = ? WHERE id = ?"
  ).bind(stripeId, JSON.stringify(premiumScopes), userId).run();
}

/**
 * 4. D1 Schema for the Managed Database
 * Run this in your 'wrangler d1 execute'
 */
/*
CREATE TABLE user (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    stripe_customer_id TEXT,
    is_promotional BOOLEAN DEFAULT FALSE,
    scopes TEXT -- JSON array of strings
);

CREATE TABLE session (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    active_expires INTEGER NOT NULL,
    idle_expires INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES user(id)
);
*/
