// Run: node test/crossword.test.cjs  (builds crosswords from the starter deck and checks they follow crossword rules)
const X = require('../public/crossword.js');
const deck = require('../public/starter.json');
let pass = 0, failN = 0;
const ok = (c, m) => c ? pass++ : (failN++, console.log('FAIL', m));

function validate(p, label) {
  const grid = new Map(), K = (r, c) => r + ',' + c;
  for (const w of p.words) {
    for (let j = 0; j < w.ans.length; j++) {
      const r = w.r + (w.dir === 'd' ? j : 0), c = w.c + (w.dir === 'a' ? j : 0);
      ok(r >= 0 && c >= 0 && r < p.h && c < p.w, `${label} ${w.ans} inside grid`);
      const g = grid.get(K(r, c)) || { ch: w.ans[j], n: 0 };
      ok(g.ch === w.ans[j], `${label} letters agree at ${r},${c}`); g.n++; grid.set(K(r, c), g);
    }
  }
  // Every horizontal or vertical run of 2+ letters must be exactly one word (no accidental words from touching squares).
  const runs = new Set(p.words.map(w => `${w.dir}${w.r},${w.c},${w.ans}`));
  for (const dir of ['a', 'd']) for (let a = 0; a < (dir === 'a' ? p.h : p.w); a++) {
    let s = '', start = null;
    for (let b = 0; b <= (dir === 'a' ? p.w : p.h); b++) {
      const k = dir === 'a' ? K(a, b) : K(b, a), g = grid.get(k);
      if (g) { if (start === null) start = b; s += g.ch }
      else { if (s.length > 1) ok(runs.has(dir === 'a' ? `a${a},${start},${s}` : `d${start},${a},${s}`), `${label} run ${s} is a real word`); s = ''; start = null }
    }
  }
  // All words connected.
  const seen = new Set([0]), q = [0];
  while (q.length) { const i = q.pop(), wi = p.words[i];
    p.words.forEach((w, j) => { if (seen.has(j) || w.dir === wi.dir) return;
      const [A, D] = wi.dir === 'a' ? [wi, w] : [w, wi];
      if (D.c >= A.c && D.c < A.c + A.ans.length && A.r >= D.r && A.r < D.r + D.ans.length) { seen.add(j); q.push(j) } }) }
  ok(seen.size === p.words.length, `${label} all ${p.words.length} words connected (${seen.size})`);
  // Numbering: starts numbered 1..n in reading order.
  const nums = [...new Set(p.words.map(w => w.num))].sort((a, b) => a - b);
  ok(nums[0] === 1 && nums[nums.length - 1] === nums.length, `${label} numbering 1..n`);
  // Each word is a real question with a clue.
  for (const w of p.words) ok(deck.some(d => d.id === w.id && d.q === w.clue), `${label} clue for ${w.ans}`);
}

for (const [target, max] of [[8, 11], [12, 13], [18, 15]]) for (let seed = 1; seed <= 25; seed++) {
  const p = X.generate(deck, { target, max, seed });
  ok(p, `generate ${target}/${max} seed ${seed}`); if (!p) continue;
  ok(p.w <= max && p.h <= max, `size ${p.w}x${p.h} <= ${max}`);
  ok(p.words.length >= Math.min(target, 6), `seed ${seed} target ${target}: ${p.words.length} words`);
  validate(p, `seed ${seed}/${target}`);
}

// Eligibility: numbers and tiny answers are left out; enumeration counts words.
ok(!X.eligible({ a: '1989' }), 'numbers left out'); ok(!X.eligible({ a: 'W' }), 'one letter left out');
ok(X.eligible({ a: 'Frank Lloyd Wright', q: 'x' }, 20).en === '5,5,6', 'enumeration');
ok(X.eligible({ a: 'Mitochondrion (organelle)', q: 'x' }).ans === 'MITOCHONDRION', 'brackets dropped');
ok(X.eligible({ a: 'García Márquez', q: 'x' }).ans === 'GARCIAMARQUEZ', 'accents');
ok(!X.generate([{ id: 1, q: 'a', a: 'one' }]), 'too few answers -> null');

// Spoken commands and spelling.
const C = s => (X.command([s]) || {}).cmd, J = s => X.command([s]);
ok(C('hint') === 'hint' && C('give me a letter') === 'hint', 'hint'); ok(C('reveal') === 'reveal' && C('I give up') === 'reveal', 'reveal');
ok(C('skip') === 'skip' && C('next') === 'skip', 'skip'); ok(C('go back') === 'back', 'back'); ok(C('repeat') === 'repeat', 'repeat'); ok(C('pause') === 'pause', 'pause');
ok(J('5 down').num === 5 && J('5 down').dir === 'd', '5 down'); ok(J('twelve across').num === 12 && J('twelve across').dir === 'a', 'twelve across');
ok(J('across 3').num === 3, 'across 3'); ok(J('go to 7 across').num === 7, 'go to 7 across');
ok(C('nitrogen') === undefined, 'answer is not a command');
ok(X.spelled(['B A C H']) === 'BACH', 'spelled'); ok(X.spelled(['b-a-c-h']) === 'BACH', 'spelled dashes'); ok(X.spelled(['bach']) === null, 'not spelled');

// A clue that names another answer keeps the two out of the same grid.
const E = (q, a, alt) => X.eligible({ q, a, alt });
ok(X.clash(E("Which wolf swallows Odin at Ragnarök?", 'Fenrir'), E('Who rules the Norse gods?', 'Odin')), 'clue naming an answer clashes');
ok(X.clash(E('Which art movement do Dalí and Magritte belong to?', 'Surrealism'), E('Who painted The Son of Man?', 'René Magritte', ['Magritte'])), 'clue naming an accepted answer clashes');
ok(X.clash(E("Who is Odin's horse?", 'Sleipnir'), E('Who rules the Norse gods?', 'Odin')), "possessive still clashes");
ok(!X.clash(E('Which river flows through Paris?', 'Seine'), E('What is the capital of Kenya?', 'Nairobi')), 'unrelated clues do not clash');
ok(!X.clash(E('What sets the oven temperature?', 'Thermostat'), E('Which Egyptian god murdered Osiris?', 'Set')), 'part of a word does not clash');
const myth = [["Which wolf swallows Odin?", 'Fenrir'], ['Who rules the Norse gods?', 'Odin'], ['Who is the Norse god of thunder?', 'Thor'], ['What is the hall of slain warriors?', 'Valhalla'], ['Who is the trickster god?', 'Loki'], ['What is the world tree?', 'Yggdrasil']].map(([q, a], i) => ({ id: 'm' + i, q, a }));
for (let s = 1; s <= 20; s++) { const p = X.generate(myth, { target: 6, max: 13, seed: s }); ok(!p || !(p.words.some(w => w.ans === 'FENRIR') && p.words.some(w => w.ans === 'ODIN')), `seed ${s}: Fenrir and Odin never share a grid`) }

console.log(`${pass} passed, ${failN} failed`);
process.exit(failN ? 1 : 0);
