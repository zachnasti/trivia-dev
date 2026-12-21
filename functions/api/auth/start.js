// Sends a signed-out visitor to zhome to sign in. ?r= is where to land afterwards (a path, may include #hash).
import { zhomeUrl, safePath } from '../../../lib/sso.js';

export const onRequestGet = ({ request, env }) => {
  const r = safePath(new URL(request.url).searchParams.get('r'));
  return Response.redirect(`${zhomeUrl(env)}/sso/ztrivia?r=${encodeURIComponent(r)}`, 302);
};
