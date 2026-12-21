// Every request: only people signed in through zhome (or zhome's own server) get in. See lib/sso.js.
import { COOKIE, readCookie, verify, same, secretOf } from '../lib/sso.js';

// Open without sign-in: the sign-in round trip, and the app's own code (HTML, JS, CSS, icons, voice model).
// The code must stay open so phones still running the old passphrase version can install the update:
// its service worker downloads the new files without a session. The app then sends the person to
// zhome itself (loginView in app.js). The family's data (/api/*) and the question packs stay behind sign-in.
const OPEN = (p) => p.startsWith('/api/auth/') || (!p.startsWith('/api/') && !p.startsWith('/packs/'));

export async function onRequest(ctx) {
  const { request, env, data } = ctx;
  const url = new URL(request.url);
  if (OPEN(url.pathname)) return ctx.next();
  const secret = secretOf(env);
  if (!secret) return new Response('zTrivia is not linked to zhome yet: set the ZHOME_SSO_SECRET secret (run set-trivia-sso.cmd in zhome\'s folder), then redeploy.', { status: 500 });

  const auth = request.headers.get('authorization') || '';
  if (auth.startsWith('Bearer ') && same(auth.slice(7).trim(), secret)) { data.user = 'zhome'; return ctx.next(); }
  const s = await verify(secret, 'ztrivia-session', readCookie(request));
  if (s) { data.user = s.u; return ctx.next(); }

  if (url.pathname.startsWith('/api/')) {
    return new Response(JSON.stringify({ error: 'Please sign in' }), { status: 401, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  }
  // A page, not a 302, so the #hash (e.g. #flashcards/<player>) survives the trip to zhome and back.
  if (request.method === 'GET' && (request.headers.get('accept') || '').includes('text/html')) {
    return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>zTrivia</title><p>Signing you in through home.nalaspace.com…</p><script>location.replace('/api/auth/start?r='+encodeURIComponent(location.pathname+location.search+location.hash))</script>`,
      { status: 401, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  }
  return new Response('Please sign in', { status: 401, headers: { 'cache-control': 'no-store' } });
}
export { COOKIE };
