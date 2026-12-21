// Forgets this device's zTrivia session. (Still signed in to zhome, the next visit signs straight back in.)
import { COOKIE } from '../../../lib/sso.js';

export const onRequestPost = () => new Response('{"ok":true}', {
  headers: { 'content-type': 'application/json', 'set-cookie': `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure` },
});
