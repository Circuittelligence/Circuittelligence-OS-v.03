/**
 * Circuittelligence OS — Auth Types
 *
 * Four token classes, code-enforced:
 *   owner  — hardcoded, no org identity, full system write
 *   admin  — org-scoped, resource-scoped, read/execute within tenant
 *   user   — org-scoped, narrower access
 *   public — read-only, no identity
 */

export type TokenRole = 'owner' | 'admin' | 'user' | 'public';

export interface TokenClaims {
  /** Token class */
  role: TokenRole;
  /** Only set for admin/user tokens */
  tenant_id?: string;
  /** Only set for admin/user tokens */
  user_id?: string;
  /** Google Workspace email, set for admin/user */
  email?: string;
  /** Resource scopes this token can access (admin/user only) */
  scopes?: string[];
  /** Issued-at epoch seconds */
  iat: number;
  /** Expires-at epoch seconds */
  exp: number;
}

export interface GoogleOAuthConfig {
  client_id: string;
  client_secret: string;
  redirect_uri: string;
  /** Your Google Workspace domain — only emails from this domain are accepted */
  hosted_domain: string;
}

export interface GoogleTokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope: string;
  token_type: string;
  id_token: string;
}

export interface GoogleUserInfo {
  sub: string;
  email: string;
  email_verified: boolean;
  hd?: string; // hosted domain
  name?: string;
  picture?: string;
}

export interface OAuthState {
  redirect_after?: string;
  nonce: string;
}

export interface StoredSession {
  session_id: string;
  tenant_id: string;
  user_id: string;
  email: string;
  role: TokenRole;
  google_access_token: string;
  google_refresh_token?: string;
  google_token_expires_at: number;
  created_at: string;
  expires_at: string;
}
