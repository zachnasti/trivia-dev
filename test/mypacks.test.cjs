// Run: node test/mypacks.test.cjs  (checks the family-only sets in private/packs: Our Trips and Places We've Been)
// Rebuild them from private/src with: node tools/build_my_packs.cjs
const fs = require('fs'), path = require('path');
const X = require('../public/crossword.js');
const V = require('../public/voice.js');
const dir = path.join(__dirname, '../private/packs');
const index = require(path.join(dir, 'index.json'));
let pass = 0, failN = 0;
const ok = (c, m) => c ? pass++ : (failN++, console.log('FAIL', m));

ok(JSON.stringify(index.map(e => e.id)) === '["my-trips","my-places"]', 'index lists the two family sets');
// The personal sets must never be served as public files.
ok(!fs.existsSync(path.join(__dirname, '../public/packs/my-trips.json')) && !fs.existsSync(path.join(__dirname, '../public/packs/my-places.json')), 'family sets are not in public/');
const fn = fs.readFileSync(path.join(__dirname, '../functions/api/packs/[[path]].js'), 'utf8');
ok(index.every(e => fn.includes(`private/packs/${e.id}.json`)), 'the /api/packs function serves every set in the index');
const ids = new Set(), byCat = new Map();
for (const entry of index) {
  const p = require(path.join(dir, entry.id + '.json')), qs = p.questions;
  ok(p.name === entry.name && p.v === entry.v && qs.length === entry.n, `${entry.id} index entry matches`);
  ok(JSON.stringify([...new Set(qs.map(q => q.cat))].sort()) === JSON.stringify(entry.cats), `${entry.id} categories match`);
  let fit = 0;
  for (const q of qs) {
    ok(q.id.startsWith(p.id + '-') && !ids.has(q.id), `${q.id} unique and prefixed`); ids.add(q.id);
    ok(q.q && q.a && q.cat && [1, 2, 3].includes(q.diff) && Array.isArray(q.alt) && Array.isArray(q.tags), `${q.id} fields`);
    ok(!q.wrong && !/^(true|false)$/i.test(q.a), `${q.id} is free recall`);
    ok(!q.q.includes('___ |') && !/\?\s*(No\b|skip)|\.\.\.\s*no\b|\bNo:/i.test(q.q), `${q.id} has no draft text`);
    for (const a of [q.a, ...q.alt]) ok(V.match(q, [a]).ok, `${q.id} accepts "${a}"`);
    if (X.eligible(q, 15)) fit++;
    const k = entry.id + '|' + q.cat; (byCat.get(k) || byCat.set(k, []).get(k)).push(q);
  }
  ok(fit / qs.length >= 0.9, `${entry.id}: ${fit} of ${qs.length} answers fit a crossword`);
}
// Each trip and each place is its own crossword category, and a Large one should fill up (18 clues).
for (const [k, qs] of byCat) {
  const L = new Set(); for (const q of qs) { const a = X.letters(q.a); ok(!L.has(a), `${k} "${q.a}" not repeated`); L.add(a) }
  let words = 0; for (let s = 1; s <= 3; s++) words += X.generate(qs, { target: 18, max: 15, seed: s }).words.length;
  ok(words / 3 >= 16, `${k}: large crosswords average ${(words / 3).toFixed(1)} clues`);
}
console.log(`${pass} passed, ${failN} failed`);
if (failN) process.exit(1);
