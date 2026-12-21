// Sign-in through zhome (home.nalaspace.com). zTrivia has no passwords of its own:
//   1. A signed-out visitor is sent to zhome's /sso/ztrivia (zhome makes them log in if needed).
//   2. zhome sends them back to /api/auth/callback with a short-lived token signed with ZHOME_SSO_SECRET.
//   3. zTrivia checks it and sets its own 30-day session cookie, signed with the same secret.
// zhome's server also reads /api/summary with "Authorization: Bearer <ZHOME_SSO_SECRET>".
// The secret is set in both Cloudflare projects by set-trivia-sso.cmd in zhome's folder.
export const COOKIE = 'zt_session';
export const SESSION_DAYS = 30;
const enc = new TextEncoder();

export const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

// Constant-time comparison so signatures and keys can't be guessed by timing.
export function same(a, b) {
  const ea = enc.encode(String(a)), eb = enc.encode(String(b));
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] || 0) ^ (eb[i] || 0);
  return diff === 0;
}

/** "<payload>.<signature>" for { ...claims, aud, exp }. */
export async function sign(secret, aud, seconds, claims) {
  const payload = b64url(enc.encode(JSON.stringify({ ...claims, aud, exp: Math.floor(Date.now() / 1000) + seconds })));
  return `${payload}.${await hmac(secret, payload)}`;
}

/** The claims if the token is genuine, for this audience and not expired; otherwise null. */
export async function verify(secret, aud, token) {
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig || !same(sig, await hmac(secret, payload))) return null;
  try {
    const c = JSON.parse(fromB64url(payload));
    return c.aud === aud && c.exp > Date.now() / 1000 && c.u ? c : null;
  } catch {
    return null;
  }
}

export const secretOf = (env) => String(env.ZHOME_SSO_SECRET || '').trim();
export const zhomeUrl = (env) => String(env.ZHOME_URL || 'https://home.nalaspace.com').replace(/\/+$/, '');

export function readCookie(request) {
  const m = (request.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return m ? m[1] : null;
}

/** Only same-site paths, so the sign-in round trip can't be used to redirect somewhere else. */
export const safePath = (r) => (typeof r === 'string' && r.startsWith('/') && !r.startsWith('//') && !r.includes('\\') ? r : '/');
