// Run: TZ=UTC node test/fsrs.test.cjs  (checks public/fsrs.js against reference runs of py-fsrs 6.x)
process.env.TZ = process.env.TZ || 'UTC';
const F = require('../public/fsrs.js');
const ref = require('./fsrs-ref.json'); // made with py-fsrs: 0.9 retention, 10 min learning/relearning steps, no fuzz
let pass = 0, failN = 0;
const ok = (cond, msg) => cond ? pass++ : (failN++, console.log('FAIL', msg));
const close = (a, b) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b));
ref.forEach((seq, si) => {
  let c = null;
  seq.forEach((r, i) => {
    c = F.review(c, r.g, r.t, { fuzz: false });
    const at = `seq ${si} step ${i}`;
    ok(close(c.s, r.s), `${at} stability ${c.s} vs ${r.s}`);
    ok(close(c.df, r.d), `${at} difficulty ${c.df} vs ${r.d}`);
    ok(c.st === r.state, `${at} state ${c.st} vs ${r.state}`);
    const minutes = r.due - r.t < 864e5;
    ok(minutes ? c.d === r.due : F.dayNum(c.d) === F.dayNum(r.due), `${at} due ${new Date(c.d).toISOString()} vs ${new Date(r.due).toISOString()}`);
  });
});
// Old SM-2 cards convert without losing their due date.
const old = { e: 2.5, i: 12, d: Date.UTC(2026, 5, 1), r: 4, l: 1 };
const m = F.migrate(old);
ok(m.st === 2 && m.s === 12 && m.d === old.d && m.l === 1, 'migrate review card');
ok(F.migrate({ e: 2.5, i: 0, d: 5, r: 0, l: 0 }).st === 1, 'migrate learning card');
ok(F.recall(m, m.last + 12 * 864e5) > 0.89 && F.recall(m, m.last + 12 * 864e5) < 0.91, 'recall at stability is about 90%');
ok(F.recall(null) === null, 'new card has no recall estimate');
// A 4 AM rollover: a review at 11 PM and one at 1 AM are the same day.
ok(F.dayNum(Date.UTC(2026, 0, 1, 23)) === F.dayNum(Date.UTC(2026, 0, 2, 1)), 'rollover at 4 AM');
console.log(`${pass} passed, ${failN} failed`);
process.exit(failN ? 1 : 0);
