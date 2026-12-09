// Live game rooms: the TV hosts the game, phones join with a short code.
//   POST /api/room                      -> create a room, returns {code}
//   PUT  /api/room/CODE   {state}       -> TV publishes the game state (version goes up)
//   GET  /api/room/CODE?v=N             -> state if newer than version N, else just {v}
//   POST /api/room/CODE/events {event}  -> a phone sends an answer or command
//   GET  /api/room/CODE/events?after=ID -> the TV reads new events
// Rooms are short-lived and are cleared out after a day.
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O
const DAY = 864e5, MAX = 32 * 1024;

export async function onRequest({ request, env, params }) {
  const db = env.DB, method = request.method, url = new URL(request.url);
  const [code, sub] = (params.path || []).map(s => String(s).toUpperCase());
  const body = async () => { const t = await request.text(); if (t.length > MAX) throw new Error('Too large'); return t ? JSON.parse(t) : {} };

  if (!code && method === 'POST') {
    await db.batch([
      db.prepare('DELETE FROM rooms WHERE updated_at < ?').bind(Date.now() - DAY),
      db.prepare('DELETE FROM room_events WHERE at < ?').bind(Date.now() - DAY),
    ]);
    for (let tries = 0; tries < 8; tries++) {
      const c = Array.from(crypto.getRandomValues(new Uint8Array(4)), b => LETTERS[b % LETTERS.length]).join('');
      const r = await db.prepare('INSERT OR IGNORE INTO rooms (code, data, version, updated_at) VALUES (?, ?, 0, ?)').bind(c, '{}', Date.now()).run();
      if (r.meta.changes) return json({ code: c });
    }
    return json({ error: 'Could not make a room code, try again' }, 500);
  }
  if (!/^[A-Z]{4}$/.test(code || '')) return json({ error: 'Bad room code' }, 400);
  const room = await db.prepare('SELECT data, version FROM rooms WHERE code = ?').bind(code).first();
  if (!room) return json({ error: 'No game with that code' }, 404);

  try {
    if (!sub && method === 'GET') {
      const v = Number(url.searchParams.get('v') || -1);
      return json(room.version > v ? { v: room.version, state: JSON.parse(room.data) } : { v: room.version });
    }
    if (!sub && method === 'PUT') {
      const { state } = await body();
      const r = await db.prepare('UPDATE rooms SET data = ?, version = version + 1, updated_at = ? WHERE code = ? RETURNING version')
        .bind(JSON.stringify(state || {}), Date.now(), code).first();
      return json({ v: r.version });
    }
    if (sub === 'EVENTS' && method === 'POST') {
      const { event } = await body();
      if (!event || typeof event !== 'object') return json({ error: 'No event' }, 400);
      const r = await db.prepare('INSERT INTO room_events (code, data, at) VALUES (?, ?, ?) RETURNING id')
        .bind(code, JSON.stringify(event), Date.now()).first();
      return json({ id: r.id });
    }
    if (sub === 'EVENTS' && method === 'GET') {
      const after = Number(url.searchParams.get('after') || 0);
      const { results } = await db.prepare('SELECT id, data FROM room_events WHERE code = ? AND id > ? ORDER BY id LIMIT 100').bind(code, after).all();
      return json({ events: results.map(r => ({ id: r.id, ...JSON.parse(r.data) })) });
    }
  } catch (e) { return json({ error: e.message }, 400) }
  return json({ error: 'Not found' }, 404);
}
