// Read-only summary for other family apps (zhome's Virtue page shows it).
//   GET /api/summary -> { players: [{ id, name, color, due, learned, cards, reviewsToday, reviews7d }],
//                         lastGame, questions, now }
// zhome's server reads it with "Authorization: Bearer <ZHOME_SSO_SECRET>" (functions/_middleware.js). Counts only cards whose question
// still exists, like the app's own "due" numbers.
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const DAY = 864e5;

export async function onRequestGet({ env }) {
  const now = Date.now();
  const db = env.DB;
  const [players, cards, reviews, game, questions] = await db.batch([
    db.prepare(`SELECT id, data FROM records WHERE kind = 'players' AND deleted = 0`),
    // A card's id is "<player id>~<question id>". Learned = graduated to day-long intervals (FSRS state 2),
    // or an old SM-2 card that has been reviewed and has an interval (fsrs.js migrate() treats those as state 2).
    db.prepare(`SELECT json_extract(c.data, '$.pid') AS pid,
        COUNT(*) AS cards,
        SUM(CASE WHEN json_extract(c.data, '$.d') <= ?1 THEN 1 ELSE 0 END) AS due,
        SUM(CASE WHEN json_extract(c.data, '$.st') = 2
                   OR (json_extract(c.data, '$.st') IS NULL AND json_extract(c.data, '$.r') > 0 AND json_extract(c.data, '$.i') > 0)
                 THEN 1 ELSE 0 END) AS learned
      FROM records c
      JOIN records q ON q.kind = 'questions' AND q.deleted = 0 AND q.id = json_extract(c.data, '$.qid')
      WHERE c.kind = 'cards' AND c.deleted = 0
      GROUP BY pid`).bind(now),
    db.prepare(`SELECT json_extract(data, '$.pid') AS pid,
        SUM(CASE WHEN json_extract(data, '$.at') >= ?1 THEN 1 ELSE 0 END) AS today,
        COUNT(*) AS week
      FROM records WHERE kind = 'reviews' AND deleted = 0 AND json_extract(data, '$.at') >= ?2
      GROUP BY pid`).bind(now - DAY, now - 7 * DAY),
    db.prepare(`SELECT data FROM records WHERE kind = 'games' AND deleted = 0
      ORDER BY json_extract(data, '$.at') DESC LIMIT 1`),
    db.prepare(`SELECT COUNT(*) AS n FROM records WHERE kind = 'questions' AND deleted = 0`),
  ]);

  const byPid = (rows) => new Map(rows.results.map((r) => [r.pid, r]));
  const c = byPid(cards), rv = byPid(reviews);
  const list = players.results.map((p) => {
    const d = JSON.parse(p.data || '{}'), cs = c.get(p.id) || {}, r = rv.get(p.id) || {};
    return {
      id: p.id, name: d.name || 'Player', color: d.color || null,
      due: cs.due || 0, learned: cs.learned || 0, cards: cs.cards || 0,
      reviewsToday: r.today || 0, reviews7d: r.week || 0,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));

  let lastGame = null;
  const g = game.results[0] && JSON.parse(game.results[0].data || 'null');
  if (g) lastGame = { at: g.at, players: (g.players || []).map((x) => ({ name: x.name, score: x.score })) };

  return json({ players: list, lastGame, questions: questions.results[0]?.n || 0, now });
}
