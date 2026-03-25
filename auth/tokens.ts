/**
 * Circuittelligence OS — Token Engine
 *
 * JWT-based tokens with four classes: owner, admin, user, public.
 * Owner token is checked by comparing against the hardcoded OS_API_TOKEN.
 * Admin/user tokens are JWTs signed with OS_JWT_SECRET.
 * Public requires no token.
 */

import * as crypto from 'crypto';
import type { TokenClaims, TokenRole } from './types';

// --- HMAC-SHA256 JWT (no dependency on jsonwebtoken at runtime in Worker) ---

function base64url(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64urlDecode(str: string): string {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = padded.length % 4;
  const final = pad ? padded + '='.repeat(4 - pad) : padded;
  return atob(final);
}

function hmacSign(payload: string, secret: string): string {
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(payload);
  return base64url(hmac.digest());
}

const JWT_HEADER = base64url(new TextEncoder().encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));

export function signToken(claims: TokenClaims, secret: string): string {
  const payload = base64url(new TextEncoder().encode(JSON.stringify(claims)));
  const signingInput = `${JWT_HEADER}.${payload}`;
  const signature = hmacSign(signingInput, secret);
  return `${signingInput}.${signature}`;
}

export function verifyToken(token: string, secret: string): TokenClaims | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const signingInput = `${parts[0]}.${parts[1]}`;
  const expectedSig = hmacSign(signingInput, secret);

  // Constant-time comparison
  if (expectedSig.length !== parts[2].length) return null;
  let diff = 0;
  for (let i = 0; i < expectedSig.length; i++) {
    diff |= expectedSig.charCodeAt(i) ^ parts[2].charCodeAt(i);
  }
  if (diff !== 0) return null;

  try {
    const decoded = base64urlDecode(parts[1]);
    const claims = JSON.parse(decoded) as TokenClaims;

    // Check expiry
    const now = Math.floor(Date.now() / 1000);
    if (claims.exp && claims.exp < now) return null;

    return claims;
  } catch {
    return null;
  }
}

export function issueAdminToken(
  secret: string,
  tenantId: string,
  userId: string,
  email: string,
  scopes: string[],
  ttlSeconds: number = 3600,
): string {
  const now = Math.floor(Date.now() / 1000);
  return signToken({
    role: 'admin',
    tenant_id: tenantId,
    user_id: userId,
    email,
    scopes,
    iat: now,
    exp: now + ttlSeconds,
  }, secret);
}

export function issueUserToken(
  secret: string,
  tenantId: string,
  userId: string,
  email: string,
  scopes: string[],
  ttlSeconds: number = 3600,
): string {
  const now = Math.floor(Date.now() / 1000);
  return signToken({
    role: 'user',
    tenant_id: tenantId,
    user_id: userId,
    email,
    scopes,
    iat: now,
    exp: now + ttlSeconds,
  }, secret);
}

/**
 * Resolve the token class from an incoming request.
 *
 * Priority:
 * 1. If Bearer token matches OS_API_TOKEN → owner
 * 2. If Bearer token is a valid JWT → admin or user (from claims)
 * 3. No token or invalid → public
 */
export function resolveTokenRole(
  authHeader: string | undefined,
  osApiToken: string,
  jwtSecret: string,
): { role: TokenRole; claims: TokenClaims | null } {
  if (!authHeader) {
    return { role: 'public', claims: null };
  }

  const token = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7)
    : authHeader;

  if (!token) {
    return { role: 'public', claims: null };
  }

  // Check owner token first (constant-time)
  if (osApiToken && token.length === osApiToken.length) {
    let diff = 0;
    for (let i = 0; i < token.length; i++) {
      diff |= token.charCodeAt(i) ^ osApiToken.charCodeAt(i);
    }
    if (diff === 0) {
      const now = Math.floor(Date.now() / 1000);
      return {
        role: 'owner',
        claims: { role: 'owner', iat: now, exp: now + 86400 },
      };
    }
  }

  // Try JWT
  const claims = verifyToken(token, jwtSecret);
  if (claims && (claims.role === 'admin' || claims.role === 'user')) {
    return { role: claims.role, claims };
  }

  return { role: 'public', claims: null };
}

/**
 * Check if a role has access to a given operation.
 *
 * owner  → everything
 * admin  → read, execute within their tenant
 * user   → read within their tenant, execute only scoped resources
 * public → read-only public endpoints
 */
export function canAccess(
  role: TokenRole,
  operation: 'read' | 'write' | 'execute' | 'admin',
): boolean {
  switch (role) {
    case 'owner':
      return true;
    case 'admin':
      return operation === 'read' || operation === 'execute';
    case 'user':
      return operation === 'read';
    case 'public':
      return operation === 'read';
    default:
      return false;
  }
}
