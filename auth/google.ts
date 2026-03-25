/**
 * Circuittelligence OS — Google Workspace IdP
 *
 * Real OAuth2 flow against Google's endpoints.
 * Only accepts users from the configured hosted domain (your Google Workspace).
 */

import type {
  GoogleOAuthConfig,
  GoogleTokenResponse,
  GoogleUserInfo,
  OAuthState,
} from './types';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v3/userinfo';
const GOOGLE_TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo';

/**
 * Google OAuth2 scopes for Workspace admin control:
 *
 * openid, email, profile — identity
 * admin.directory.user — manage Workspace users
 * admin.directory.group — manage Workspace groups
 * admin.directory.orgunit — manage org units
 * admin.directory.device.mobile — manage mobile devices
 * admin.directory.domain — manage domains
 * calendar — full calendar access
 * drive — full Drive access
 * gmail.modify — read/write Gmail
 * apps.groups.settings — manage group settings
 */
const WORKSPACE_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/admin.directory.user',
  'https://www.googleapis.com/auth/admin.directory.group',
  'https://www.googleapis.com/auth/admin.directory.orgunit',
  'https://www.googleapis.com/auth/admin.directory.device.mobile',
  'https://www.googleapis.com/auth/admin.directory.domain',
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/apps.groups.settings',
].join(' ');

/**
 * Build the Google OAuth2 authorization URL.
 * Sends the user to Google's consent screen.
 */
export function buildAuthorizationUrl(config: GoogleOAuthConfig, state: OAuthState): string {
  const params = new URLSearchParams({
    client_id: config.client_id,
    redirect_uri: config.redirect_uri,
    response_type: 'code',
    scope: WORKSPACE_SCOPES,
    access_type: 'offline',
    prompt: 'consent',
    state: JSON.stringify(state),
    hd: config.hosted_domain,
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

/**
 * Exchange the authorization code for tokens.
 * This is the server-side callback — Google sends the code, we POST to token endpoint.
 */
export async function exchangeCodeForTokens(
  config: GoogleOAuthConfig,
  code: string,
): Promise<GoogleTokenResponse> {
  const body = new URLSearchParams({
    code,
    client_id: config.client_id,
    client_secret: config.client_secret,
    redirect_uri: config.redirect_uri,
    grant_type: 'authorization_code',
  });

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Google token exchange failed (${res.status}): ${err}`);
  }

  return await res.json() as GoogleTokenResponse;
}

/**
 * Refresh an expired access token using the refresh token.
 */
export async function refreshAccessToken(
  config: GoogleOAuthConfig,
  refreshToken: string,
): Promise<GoogleTokenResponse> {
  const body = new URLSearchParams({
    client_id: config.client_id,
    client_secret: config.client_secret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Google token refresh failed (${res.status}): ${err}`);
  }

  return await res.json() as GoogleTokenResponse;
}

/**
 * Get user info from Google using the access token.
 */
export async function getUserInfo(accessToken: string): Promise<GoogleUserInfo> {
  const res = await fetch(GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Google userinfo failed (${res.status}): ${err}`);
  }

  return await res.json() as GoogleUserInfo;
}

/**
 * Validate that the user belongs to the configured hosted domain.
 * Rejects anyone outside your Google Workspace.
 */
export function validateWorkspaceDomain(
  userInfo: GoogleUserInfo,
  hostedDomain: string,
): boolean {
  if (!userInfo.email_verified) return false;
  if (!userInfo.hd) return false;
  return userInfo.hd.toLowerCase() === hostedDomain.toLowerCase();
}

/**
 * Verify an id_token directly with Google's tokeninfo endpoint.
 * Use this for stateless verification without local JWT parsing.
 */
export async function verifyIdToken(idToken: string): Promise<GoogleUserInfo> {
  const res = await fetch(`${GOOGLE_TOKENINFO_URL}?id_token=${encodeURIComponent(idToken)}`);

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Google id_token verification failed (${res.status}): ${err}`);
  }

  const data = await res.json() as Record<string, any>;
  return {
    sub: data.sub,
    email: data.email,
    email_verified: data.email_verified === 'true' || data.email_verified === true,
    hd: data.hd,
    name: data.name,
    picture: data.picture,
  };
}

/**
 * Revoke a token (access or refresh) with Google.
 */
export async function revokeToken(token: string): Promise<void> {
  const res = await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Google token revocation failed (${res.status}): ${err}`);
  }
}
