// Builds the private trip/place packs from private/src/*.txt into private/packs/.
// Line format:  clue | answer | alt;alt | diff   under "## T | Category" (trips) or "## P | Category" (places).
// diff 9 or an answer of "x" = draft line, skipped.
const fs = require('fs'), path = require('path');
const X = require('../public/crossword.js');
const root = path.join(__dirname, '..'), src = path.join(root, 'private/src'), out = path.join(root, 'private/packs');
const slug = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const packs = {
  T: { id: 'my-trips', name: 'Our Trips', note: 'One category per trip we took together, from the travel log.', v: 1, questions: [] },
  P: { id: 'my-places', name: "Places We've Been", note: 'General questions about each place we visited. No overlap with Our Trips.', v: 1, questions: [] },
};
const warn = [];
for (const f of fs.readdirSync(src).filter(f => f.endsWith('.txt')).sort()) {
  let kind = null, cat = null;
  for (const [n, raw] of fs.readFileSync(path.join(src, f), 'utf8').split('\n').entries()) {
    const line = raw.trim(); if (!line) continue;
    const h = line.match(/^##\s*([TP])\s*\|\s*(.+)$/); if (h) { kind = h[1]; cat = h[2].trim(); continue }
    const [q, a, alt = '', d = '2'] = line.split('|').map(s => s.trim());
    const diff = Number(d);
    if (diff === 9 || !a || a === 'x') continue;
    if (![1, 2, 3].includes(diff)) { warn.push(`${f}:${n + 1} bad diff`); continue }
    const qq = { q, a, alt: alt ? alt.split(';').map(s => s.trim()).filter(Boolean) : [], cat, diff, tags: [kind === 'T' ? 'trip' : 'place'] };
    const p = packs[kind];
    qq.id = `${p.id}-${slug(cat)}-${slug(a)}`;
    if (p.questions.some(o => o.id === qq.id)) { warn.push(`${f}:${n + 1} duplicate ${qq.id}`); continue }
    if (!X.eligible(qq, 15)) warn.push(`${f}:${n + 1} not crossword-eligible: ${a}`);
    p.questions.push(qq);
  }
}
fs.mkdirSync(out, { recursive: true });
const index = [];
for (const p of Object.values(packs)) {
  fs.writeFileSync(path.join(out, p.id + '.json'), JSON.stringify(p, null, 1) + '\n');
  index.push({ id: p.id, name: p.name, note: p.note, v: p.v, n: p.questions.length, cats: [...new Set(p.questions.map(q => q.cat))].sort() });
}
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(index, null, 1) + '\n');
// Report: per category, how many answers fit and how full a Large crossword gets.
const rep = process.argv.includes('--report');
for (const p of Object.values(packs)) {
  const cats = [...new Set(p.questions.map(q => q.cat))];
  for (const c of cats) {
    const qs = p.questions.filter(q => q.cat === c);
    let tot = 0, min = 99; for (let s = 1; s <= 5; s++) { const g = X.generate(qs, { target: 18, max: 15, seed: s }); const w = g ? g.words.length : 0; tot += w; min = Math.min(min, w) }
    if (rep || min < 16) console.log(`${p.id} | ${c}: ${qs.length} qs, large avg ${tot / 5}, min ${min}`);
  }
  console.log(`${p.id}: ${p.questions.length} questions in ${cats.length} categories`);
}
// Same answer in two categories (either pack) = overlap to fix.
const seen = new Map();
if (process.argv.includes("--overlaps")) for (const p of Object.values(packs)) for (const q of p.questions) { const L = X.letters(q.a); if (seen.has(L)) warn.push(`overlap "${q.a}": ${seen.get(L)} / ${q.cat}`); else seen.set(L, q.cat) }
if (warn.length) console.log(warn.join('\n'));
