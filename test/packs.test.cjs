// Run: node test/packs.test.cjs  (checks the built-in sets in public/packs: index, ids, answers, and that they make good crosswords)
// pk-* sets were written for crosswords, so every answer must fit a grid. jx-* sets are imported Jeopardy! clues (tools/jeopardy_import.py).
const fs = require('fs'), path = require('path');
const X = require('../public/crossword.js');
const V = require('../public/voice.js');
const dir = path.join(__dirname, '../public/packs');
const index = require(path.join(dir, 'index.json'));
let pass = 0, failN = 0;
const ok = (c, m) => c ? pass++ : (failN++, console.log('FAIL', m));

const files = fs.readdirSync(dir).filter(f => f !== 'index.json' && f.endsWith('.json'));
ok(files.length === index.length, 'every pack file is listed in index.json');
const allIds = new Set();
for (const entry of index) {
  const file = path.join(dir, entry.id + '.json');
  ok(fs.existsSync(file), `${entry.id}.json exists`);
  const p = require(file), qs = p.questions;
  ok(/^(pk|jx)-[a-z]+$/.test(p.id) && p.id === entry.id, `${entry.id} id`);
  const written = p.id.startsWith('pk-');
  let fit = 0;
  ok(p.name === entry.name && p.v === entry.v && qs.length === entry.n, `${entry.id} index entry matches the pack`);
  ok(JSON.stringify([...new Set(qs.map(q => q.cat))].sort()) === JSON.stringify(entry.cats), `${entry.id} categories match`);
  const answers = new Set();
  for (const q of qs) {
    ok(q.id.startsWith(p.id + '-') && !allIds.has(q.id), `${q.id} unique and prefixed`); allIds.add(q.id);
    ok(q.q && q.a && q.cat && [1, 2, 3].includes(q.diff) && Array.isArray(q.alt) && Array.isArray(q.tags), `${q.id} fields`);
    ok(!q.wrong && !/^(true|false)$/i.test(q.a), `${q.id} is free recall`);
    // Written for crosswords: every answer must fit at least the large grid.
    if (X.eligible(q, 15)) fit++; else if (written) ok(false, `${q.id} "${q.a}" fits a crossword`);
    const L = X.letters(q.a) + (written ? '' : '|' + q.q); ok(!answers.has(L), `${q.id} "${q.a}" not repeated in its set`); answers.add(L);
    ok(!/\\"|\\'/.test(q.q + q.a), `${q.id} has no leftover escapes`);
    for (const a of [q.a, ...q.alt]) ok(V.match(q, [a]).ok, `${q.id} accepts "${a}"`);
  }
  ok(fit / qs.length >= (written ? 1 : 0.8), `${entry.id}: ${fit} of ${qs.length} answers fit a crossword`);
  // Each set, and each category in it, should make a full-size medium crossword most of the time.
  let words = 0;
  for (let s = 1; s <= 5; s++) words += X.generate(qs, { target: 12, max: 13, seed: s }).words.length;
  ok(words / 5 >= 10, `${entry.id} medium crosswords average ${words / 5} clues`);
  for (const c of entry.cats) { const g = X.generate(qs.filter(q => q.cat === c), { target: 8, max: 11, seed: 7 }); ok(g && g.words.length >= 6, `${entry.id} / ${c} makes a small crossword`) }
}
console.log(`${pass} passed, ${failN} failed`);
if (failN) process.exit(1);
