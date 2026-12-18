/**
 * Stateless Google OAuth 2.0 Token Exchange & Refresh Proxy for Budget Tracker PWA.
 *
 * Security & privacy model:
 * - Zero user financial data ever touches this worker.
 * - Only exchanges OAuth authorization codes + PKCE verifiers or refresh tokens
 *   against https://oauth2.googleapis.com/token using your Google Web Client Secret.
 * - Strict CORS allowlist via ALLOWED_ORIGINS secret/var.
 */

export interface Env {
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  /** Comma-separated allowed origins, e.g. "https://user.github.io,http://localhost:5173" */
  ALLOWED_ORIGINS?: string;
}

const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';

function parseAllowedOrigins(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

function corsHeaders(origin: string | null, env: Env): Record<string, string> {
  const allowed = parseAllowedOrigins(env.ALLOWED_ORIGINS);
  const allowOrigin =
    origin && (allowed.length === 0 || allowed.includes(origin))
      ? origin
      : allowed[0] ?? '';

  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (allowOrigin) {
    headers['Access-Control-Allow-Origin'] = allowOrigin;
  }
  return headers;
}

function isOriginAllowed(origin: string | null, env: Env): boolean {
  const allowed = parseAllowedOrigins(env.ALLOWED_ORIGINS);
  if (allowed.length === 0) return true;
  return Boolean(origin && allowed.includes(origin));
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  headers: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headers,
    },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin');
    const headers = corsHeaders(origin, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    if (!isOriginAllowed(origin, env)) {
      return jsonResponse({ error: 'Origin not allowed' }, 403, headers);
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed' }, 405, headers);
    }

    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      return jsonResponse({ error: 'Worker OAuth secrets not configured' }, 500, headers);
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');

    let payload: Record<string, unknown>;
    try {
      payload = (await request.json()) as Record<string, unknown>;
    } catch {
      return jsonResponse({ error: 'Invalid JSON body' }, 400, headers);
    }

    const form = new URLSearchParams();
    form.set('client_id', env.GOOGLE_CLIENT_ID);
    form.set('client_secret', env.GOOGLE_CLIENT_SECRET);

    if (path === '/oauth/exchange') {
      const code = typeof payload.code === 'string' ? payload.code.trim() : '';
      const redirectUri = typeof payload.redirectUri === 'string' ? payload.redirectUri.trim() : '';
      const codeVerifier = typeof payload.codeVerifier === 'string' ? payload.codeVerifier.trim() : '';
      if (!code || !redirectUri) {
        return jsonResponse({ error: 'Missing code or redirectUri' }, 400, headers);
      }
      form.set('grant_type', 'authorization_code');
      form.set('code', code);
      form.set('redirect_uri', redirectUri);
      if (codeVerifier) {
        form.set('code_verifier', codeVerifier);
      }
    } else if (path === '/oauth/refresh') {
      const refreshToken = typeof payload.refreshToken === 'string' ? payload.refreshToken.trim() : '';
      if (!refreshToken) {
        return jsonResponse({ error: 'Missing refreshToken' }, 400, headers);
      }
      form.set('grant_type', 'refresh_token');
      form.set('refresh_token', refreshToken);
    } else {
      return jsonResponse({ error: 'Not found' }, 404, headers);
    }

    const tokenRes = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });

    const raw = await tokenRes.text();
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return jsonResponse({ error: 'Invalid response from Google OAuth' }, 502, headers);
    }

    if (!tokenRes.ok) {
      return jsonResponse(
        {
          error: typeof parsed.error === 'string' ? parsed.error : 'oauth_error',
          error_description:
            typeof parsed.error_description === 'string'
              ? parsed.error_description
              : 'Google OAuth rejected the request',
        },
        tokenRes.status,
        headers,
      );
    }

    return jsonResponse(
      {
        access_token: parsed.access_token,
        expires_in: parsed.expires_in,
        refresh_token: parsed.refresh_token,
        scope: parsed.scope,
        token_type: parsed.token_type,
      },
      200,
      headers,
    );
  },
};
