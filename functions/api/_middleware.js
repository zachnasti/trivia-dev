// Every /api request: check the family passphrase, make sure the table exists.
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

let schemaReady = false;
async function ensureSchema(db) {
  if (schemaReady) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS records (
      kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT,
      updated_at INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (kind, id))`),
    db.prepare('CREATE INDEX IF NOT EXISTS records_updated ON records (updated_at)'),
    db.prepare('CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, data TEXT NOT NULL, version INTEGER NOT NULL, updated_at INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS room_events (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, data TEXT NOT NULL, at INTEGER NOT NULL)'),
    db.prepare('CREATE INDEX IF NOT EXISTS room_events_code ON room_events (code, id)'),
  ]);
  schemaReady = true;
}

// Constant-time comparison so the passphrase can't be guessed by timing.
function same(a, b) {
  const ea = new TextEncoder().encode(a), eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] || 0) ^ (eb[i] || 0);
  return diff === 0;
}

export async function onRequest(ctx) {
  const { request, env } = ctx;
  if (!env.DB) return json({ error: 'The database is not connected. Add a D1 binding named DB.' }, 500);
  if (!env.FAMILY_PASSPHRASE) return json({ error: 'Set the FAMILY_PASSPHRASE secret in Cloudflare.' }, 500);
  const header = request.headers.get('authorization') || '';
  const key = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!key || !same(key, env.FAMILY_PASSPHRASE)) {
    await new Promise(r => setTimeout(r, 400)); // slow down guessing
    return json({ error: 'Wrong passphrase' }, 401);
  }
  await ensureSchema(env.DB);
  return ctx.next();
}
export { json };
