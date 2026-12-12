// Sync API. One generic table of JSON records, last write wins per record.
//   GET  /api/sync?since=<ms>  -> rows changed after that server time (paged)
//   POST /api/sync {changes:[{kind,id,data,deleted}]} -> stores them with a server timestamp
const KINDS = new Set(['questions', 'players', 'cards', 'games', 'sets', 'reviews']);
const PAGE = 2000, MAX_CHANGES = 500, MAX_BYTES = 64 * 1024;
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestGet({ request, env }) {
  const since = Number(new URL(request.url).searchParams.get('since')) || 0;
  const { results } = await env.DB
    .prepare('SELECT kind, id, data, updated_at, deleted FROM records WHERE updated_at > ? ORDER BY updated_at LIMIT ?')
    .bind(since, PAGE).all();
  const rows = results.map(r => ({ kind: r.kind, id: r.id, updated_at: r.updated_at, deleted: !!r.deleted, data: r.deleted ? null : JSON.parse(r.data) }));
  return json({ rows, more: rows.length === PAGE, now: Date.now() });
}

export async function onRequestPost({ request, env }) {
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Bad JSON' }, 400); }
  const changes = Array.isArray(body?.changes) ? body.changes : null;
  if (!changes || changes.length > MAX_CHANGES) return json({ error: `Send 1 to ${MAX_CHANGES} changes` }, 400);
  const base = Date.now(), stmts = [];
  const sql = `INSERT INTO records (kind, id, data, updated_at, deleted) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (kind, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, deleted = excluded.deleted`;
  for (const [i, c] of changes.entries()) {
    if (!KINDS.has(c?.kind) || typeof c.id !== 'string' || !c.id || c.id.length > 120) return json({ error: `Bad change at ${i}` }, 400);
    const data = c.deleted ? null : JSON.stringify(c.data ?? {});
    if (data && data.length > MAX_BYTES) return json({ error: `Change ${i} is too large` }, 400);
    stmts.push(env.DB.prepare(sql).bind(c.kind, c.id, data, base + i, c.deleted ? 1 : 0));
  }
  for (let i = 0; i < stmts.length; i += 100) await env.DB.batch(stmts.slice(i, i + 100));
  return json({ ok: true, stored: stmts.length });
}
