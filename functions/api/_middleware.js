// Every /api request: make sure the database and tables exist. Sign-in is checked first, in functions/_middleware.js.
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

export async function onRequest(ctx) {
  const { request, env } = ctx;
  const url = new URL(request.url);
  if (url.pathname.startsWith('/api/auth/')) return ctx.next(); // sign-in round trip needs no database
  if (!env.DB) return json({ error: 'The database is not connected. Add a D1 binding named DB.' }, 500);
  await ensureSchema(env.DB);
  return ctx.next();
}
export { json };
