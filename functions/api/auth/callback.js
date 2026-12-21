// zhome sends people back here with a 2-minute token (?t=). Swap it for zTrivia's own session cookie.
import { COOKIE, SESSION_DAYS, sign, verify, secretOf, safePath } from '../../../lib/sso.js';

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const secret = secretOf(env);
  const t = secret && (await verify(secret, 'ztrivia', url.searchParams.get('t')));
  if (!t) return new Response('That sign-in link didn\'t work or has expired. Go back to home.nalaspace.com and open zTrivia again.', { status: 401, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  const maxAge = SESSION_DAYS * 86400;
  const cookie = `${COOKIE}=${await sign(secret, 'ztrivia-session', maxAge, { u: t.u })}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${url.protocol === 'https:' ? '; Secure' : ''}`;
  return new Response(null, { status: 302, headers: { location: new URL(safePath(url.searchParams.get('r')), url).href, 'set-cookie': cookie, 'cache-control': 'no-store' } });
}
