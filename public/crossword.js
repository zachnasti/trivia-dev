// Crossword: builds a crossword from the current question set (each question is a clue, its answer goes in the grid),
// lets you solve it by typing on the grid or by voice, and has a hands-free audio mode that reads each clue aloud
// with spoken cues (number, direction, length, letters already in place) and short tones that say when to speak.
(() => {
  /* ---------- generator (pure; also used by test/crossword.test.cjs) ---------- */
  const letters = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z]/g, '');
  const answerForm = a => String(a || '').replace(/\(.*?\)/g, ' ').replace(/\s+/g, ' ').trim();
  // Word lengths shown after a clue, as in "(5,5,6)" for Frank Lloyd Wright, or "(4-2-4)" for hyphens.
  const enumOf = a => answerForm(a).split(' ').map(w => w.split('-').map(p => letters(p).length).filter(Boolean).join('-')).filter(Boolean).join(',');

  // A question can go in a crossword when its answer is 3 to maxLen letters, at most four words, and has no digits.
  function eligible(q, maxLen = 13) {
    const f = answerForm(q && q.a);
    if (!f || /\d/.test(f) || f.split(' ').length > 4) return null;
    const ans = letters(f);
    if (ans.length < 3 || ans.length > maxLen) return null;
    return { id: q.id, ans, clue: q.q, en: enumOf(q.a), a: q.a, alt: q.alt || [], note: q.note || '', cat: q.cat || '' };
  }

  // Two answers can't share a grid when one's clue names the other ("Which wolf swallows Odin?" next to ODIN gives it away).
  // Text becomes " WORD WORD " so a whole-word search is a plain substring search.
  const words = s => ' ' + String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().split(/[^A-Z]+/).filter(Boolean).join(' ') + ' ';
  const NAMES = new WeakMap();
  function namesOf(w) {
    let n = NAMES.get(w);
    if (!n) {
      n = { clue: words(w.clue), forms: [w.a, ...w.alt].map((f, i) => words(answerForm(f)).replace(/^ (THE|A|AN) /, ' ')).filter((f, i) => f.length > (i ? 5 : 4)) };
      NAMES.set(w, n);
    }
    return n;
  }
  const clash = (x, y) => { const a = namesOf(x), b = namesOf(y); return a.forms.some(f => b.clue.includes(f)) || b.forms.some(f => a.clue.includes(f)) };

  function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296 } }

  // One attempt: place the longest words first, each new word must cross a word already in the grid,
  // and no two words may touch side by side (standard crossword rules).
  function attempt(cands, target, max, rand) {
    const cells = new Map(), byLetter = new Map(), placed = [];
    const K = (r, c) => r + ',' + c;
    let minR = 0, maxR = 0, minC = 0, maxC = 0, crossings = 0;
    const order = cands.map(w => [w, w.ans.length + rand() * 5]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
    function fits(w, r, c, dir) {
      const dr = dir === 'd' ? 1 : 0, dc = dir === 'a' ? 1 : 0, L = w.length, r2 = r + dr * (L - 1), c2 = c + dc * (L - 1);
      if (placed.length && (Math.max(maxR, r2) - Math.min(minR, r) + 1 > max || Math.max(maxC, c2) - Math.min(minC, c) + 1 > max)) return -1;
      if (cells.has(K(r - dr, c - dc)) || cells.has(K(r2 + dr, c2 + dc))) return -1;
      let x = 0;
      for (let i = 0; i < L; i++) {
        const rr = r + dr * i, cc = c + dc * i, cell = cells.get(K(rr, cc));
        if (cell) { if (cell.ch !== w[i] || cell[dir] != null) return -1; x++ }
        else if (cells.has(K(rr + dc, cc + dr)) || cells.has(K(rr - dc, cc - dr))) return -1;
      }
      return x < L ? x : -1;
    }
    function put(w, r, c, dir) {
      const dr = dir === 'd' ? 1 : 0, dc = dir === 'a' ? 1 : 0, idx = placed.length;
      for (let i = 0; i < w.ans.length; i++) {
        const rr = r + dr * i, cc = c + dc * i, k = K(rr, cc);
        let cell = cells.get(k);
        if (!cell) { cell = { ch: w.ans[i], r: rr, c: cc, a: null, d: null }; cells.set(k, cell); (byLetter.get(cell.ch) || byLetter.set(cell.ch, []).get(cell.ch)).push(cell) }
        cell[dir] = idx;
      }
      placed.push({ ...w, r, c, dir });
      minR = Math.min(minR, r); minC = Math.min(minC, c); maxR = Math.max(maxR, r + dr * (w.ans.length - 1)); maxC = Math.max(maxC, c + dc * (w.ans.length - 1));
    }
    const skipped = [];
    for (const w of order) {
      if (placed.length >= target) break;
      if (w.ans.length > max || placed.some(p => clash(w, p))) continue;
      if (!placed.length) { put(w, 0, 0, rand() < 0.5 ? 'a' : 'd'); continue }
      let best = null, bs = -Infinity;
      for (let i = 0; i < w.ans.length; i++) for (const cell of byLetter.get(w.ans[i]) || []) {
        const dir = cell.a == null ? 'a' : cell.d == null ? 'd' : null; if (!dir) continue;
        const r = dir === 'd' ? cell.r - i : cell.r, c = dir === 'a' ? cell.c - i : cell.c, x = fits(w.ans, r, c, dir);
        if (x < 1) continue;
        const r2 = dir === 'd' ? r + w.ans.length - 1 : r, c2 = dir === 'a' ? c + w.ans.length - 1 : c;
        const area = (Math.max(maxR, r2) - Math.min(minR, r) + 1) * (Math.max(maxC, c2) - Math.min(minC, c) + 1);
        const s = x * 12 - area * 0.15 + rand() * 3;
        if (s > bs) { bs = s; best = [r, c, dir, x] }
      }
      if (best) { put(w, best[0], best[1], best[2]); crossings += best[3] } else skipped.push(w);
    }
    // A second pass gives skipped words a chance to cross words placed after them.
    for (const w of skipped) {
      if (placed.length >= target) break;
      if (placed.some(p => clash(w, p))) continue;
      let best = null, bs = -Infinity;
      for (let i = 0; i < w.ans.length; i++) for (const cell of byLetter.get(w.ans[i]) || []) {
        const dir = cell.a == null ? 'a' : cell.d == null ? 'd' : null; if (!dir) continue;
        const r = dir === 'd' ? cell.r - i : cell.r, c = dir === 'a' ? cell.c - i : cell.c, x = fits(w.ans, r, c, dir);
        if (x >= 1 && x * 10 + rand() > bs) { bs = x * 10 + rand(); best = [r, c, dir, x] }
      }
      if (best) { put(w, best[0], best[1], best[2]); crossings += best[3] }
    }
    const h = maxR - minR + 1, wd = maxC - minC + 1;
    return { placed, minR, minC, h, w: wd, crossings, score: placed.length * 100 + crossings * 15 - h * wd * 0.4 - Math.abs(h - wd) * 3 };
  }

  // questions -> {w, h, words:[{id, ans, clue, en, a, alt, note, r, c, dir:'a'|'d', num}]} or null when too few answers fit.
  function generate(questions, { target = 12, max = 13, seed = Date.now(), tries = 60 } = {}) {
    const rand = rng(seed), seen = new Set(), pool = [];
    for (const q of questions) { const e = eligible(q, max); if (e && !seen.has(e.ans)) { seen.add(e.ans); pool.push(e) } }
    if (pool.length < 2) return null;
    let best = null;
    for (let t = 0; t < tries; t++) {
      // Each try draws a fresh sample, so a big set gives varied puzzles.
      const sample = pool.map(x => [x, rand()]).sort((a, b) => a[1] - b[1]).map(x => x[0]).slice(0, Math.max(target * 3, 30));
      const a = attempt(sample, target, max, rand);
      if (!best || a.score > best.score) best = a;
    }
    if (!best || best.placed.length < Math.min(4, pool.length)) return null;
    const words = best.placed.map(w => ({ ...w, r: w.r - best.minR, c: w.c - best.minC }));
    // Number the grid the usual way: left to right, top to bottom, one number per starting square.
    const starts = new Map();
    for (const w of words) starts.set(w.r * 1000 + w.c, 0);
    let n = 0;
    for (const k of [...starts.keys()].sort((a, b) => a - b)) starts.set(k, ++n);
    for (const w of words) w.num = starts.get(w.r * 1000 + w.c);
    words.sort((a, b) => (a.dir === b.dir ? a.num - b.num : a.dir === 'a' ? -1 : 1));
    return { w: best.w, h: best.h, words, seed };
  }

  // Spoken commands during audio mode. -> {cmd, num?, dir?} or null
  const ORD = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14,
    fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, to: 2, too: 2, for: 4, ate: 8 };
  function command(alts) {
    for (const raw of alts || []) {
      const s = String(raw).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(please |ok |okay )/, '').replace(/ please$/, '');
      const j = s.match(/^(?:go to |jump to |number |clue )?(\w+) (across|down|dow|crossed)$/) || s.match(/^(across|down) (?:number )?(\w+)$/);
      if (j) {
        const [numS, dirS] = /^(across|down)$/.test(j[1]) ? [j[2], j[1]] : [j[1], j[2]];
        const num = /^\d+$/.test(numS) ? +numS : ORD[numS];
        if (num) return { cmd: 'jump', num, dir: /^d/.test(dirS) ? 'd' : 'a' };
      }
      if (/^(hint|a hint|give me a hint|letter|a letter|give me a letter|another letter|one letter|help|help me)$/.test(s)) return { cmd: 'hint' };
      if (/^(reveal|reveal it|reveal the answer|tell me|just tell me|tell me the answer|show me|show the answer|what is it|whats the answer|give up|i give up)$/.test(s)) return { cmd: 'reveal' };
      if (/^(back|go back|previous|previous clue|last clue|last one)$/.test(s)) return { cmd: 'back' };
      if (/^(skip|skip it|pass|next|next clue|next one|i dont know|dont know|no idea|come back to it|later)$/.test(s)) return { cmd: 'skip' };
      if (/^(repeat|repeat that|repeat the clue|say (that|it) again|again|what|pardon|come again|one more time|read it again|how many letters)$/.test(s)) return { cmd: 'repeat' };
      if (/^(pause|stop|wait|hold on|stop listening)$/.test(s)) return { cmd: 'pause' };
    }
    return null;
  }
  // "B A C H" or "b-a-c-h" spelled out letter by letter -> "BACH"; otherwise null.
  function spelled(alts) {
    for (const raw of alts || []) {
      const t = String(raw).toUpperCase().replace(/[^A-Z ]/g, ' ').split(/\s+/).filter(Boolean);
      if (t.length >= 3 && t.every(x => x.length === 1)) return t.join('');
    }
    return null;
  }

  const core = { letters, enumOf, eligible, clash, generate, command, spelled };
  if (typeof module !== 'undefined') module.exports = core;
  if (typeof window === 'undefined') return;

  /* ---------- the screen ---------- */
  const $ = s => document.querySelector(s);
  const SIZES = { s: { label: 'Small', target: 8, max: 11 }, m: { label: 'Medium', target: 12, max: 13 }, l: { label: 'Large', target: 18, max: 15 } };
  const DIRN = { a: 'Across', d: 'Down' };
  const KEY = 'ft-xw';
  const ls = { get(k) { try { return localStorage.getItem(k) } catch (e) { return null } }, set(k, v) { try { localStorage.setItem(k, v) } catch (e) { } }, del(k) { try { localStorage.removeItem(k) } catch (e) { } } };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const cfg = { cat: '', size: ls.get('ft-xw-size') || 'm', audio: ls.get('ft-xw-audio') === '1', pids: [] };
  let X = null, cellMap = null, tok = 0;
  try { X = JSON.parse(ls.get(KEY) || 'null'); if (X && (!X.puz || !Array.isArray(X.st))) X = null } catch (e) { X = null }
  if (X) X.paused = true; // never start talking on page load; Resume needs a tap
  const live = t => t === tok;
  const save = () => X ? ls.set(KEY, JSON.stringify(X)) : ls.del(KEY);
  const K = (r, c) => r + ',' + c;
  const ZT = () => window.ZT;
  const esc = v => ZT().esc(v);

  function index() {
    cellMap = new Map();
    X.puz.words.forEach((w, i) => { for (let j = 0; j < w.ans.length; j++) { const k = w.dir === 'a' ? K(w.r, w.c + j) : K(w.r + j, w.c); const m = cellMap.get(k) || { ch: w.ans[j], a: null, d: null }; m[w.dir] = i; cellMap.set(k, m) } });
  }
  const cellsOf = w => Array.from(w.ans, (_, j) => w.dir === 'a' ? K(w.r, w.c + j) : K(w.r + j, w.c));
  const curWordIdx = () => { const m = cellMap.get(K(X.cur.r, X.cur.c)); return m ? (m[X.cur.dir] ?? m[X.cur.dir === 'a' ? 'd' : 'a']) : 0 };
  const curWord = () => X.puz.words[curWordIdx()];
  const isDone = i => !!X.st[i].s;
  const allDone = () => X.st.every(s => s.s);
  const solvedCount = () => X.st.filter(s => s.s === 'ok' || s.s === 'help').length;

  function start() {
    const z = ZT(), S = z.S, sz = SIZES[cfg.size] || SIZES.m;
    const qs = S.qs.filter(q => !cfg.cat || q.cat === cfg.cat);
    const puz = generate(qs, { target: sz.target, max: sz.max });
    if (!puz) { z.note('Not enough answers in this set fit a crossword. Answers need 3 or more letters and no numbers.'); return }
    z.note('');
    const w0 = puz.words[0];
    X = { v: 1, puz, fill: {}, lock: {}, wrong: {}, st: puz.words.map(() => ({ s: '', h: 0 })), set: S.set, setName: z.setName(S.set), cat: cfg.cat,
      pids: cfg.pids.filter(id => S.players.some(p => p.id === id)), audio: cfg.audio && z.Voice.canSpeak, cur: { r: w0.r, c: w0.c, dir: w0.dir }, paused: false, at: Date.now() };
    index(); save(); render();
    if (X.audio) audioLoop(); else focusInput();
  }

  function view() {
    if (X) { if (!cellMap) index(); return render() }
    const z = ZT(), S = z.S, sz = SIZES[cfg.size] || SIZES.m;
    if (cfg.cat && !z.cats().includes(cfg.cat)) cfg.cat = '';
    cfg.pids = cfg.pids.filter(id => S.players.some(p => p.id === id));
    const n = new Set(S.qs.filter(q => !cfg.cat || q.cat === cfg.cat).map(q => eligible(q, sz.max)).filter(Boolean).map(e => e.ans)).size;
    const chips = S.players.map(p => `<button class="chip" data-act="xwp" data-id="${esc(p.id)}" aria-pressed="${cfg.pids.includes(p.id)}">${z.pName(p)}</button>`).join('');
    const V = z.Voice;
    z.main.innerHTML = `<section class="band blue"><div class="narrow"><h1>Crossword</h1><p style="color:#e3e8ff">A crossword built from your questions. Each question is a clue and its answer goes in the grid. Type on the grid, say the answer, or play hands-free with every clue read aloud.</p></div></section>
    <section class="band"><div class="narrow form panel">
    <div class="fg">${z.setBar()}<label class="f">Category<select id="xcat"><option value="">All categories</option>${z.cats().map(c => `<option ${c === cfg.cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label></div>
    <div><h3>Size</h3><div class="row" style="margin-top:10px">${Object.entries(SIZES).map(([k, v]) => `<button class="chip" data-act="xwsize" data-v="${k}" aria-pressed="${k === cfg.size}">${v.label}, about ${v.target} clues</button>`).join('')}</div></div>
    <div><h3>Who's solving? <span class="mut small" style="font-weight:600">(optional)</span></h3><div class="row" style="margin-top:10px">${chips || '<span class="mut">Add players on the Players tab to send missed clues to their flashcards.</span>'}</div>
    ${chips ? '<p class="mut small" style="margin:8px 0 0">Clues you reveal or need letters for go into each solver\'s flashcards.</p>' : ''}</div>
    ${V.canSpeak ? `<div><h3>How to solve</h3><div class="row" style="margin-top:10px"><button class="chip" data-act="xwaudio" data-v="0" aria-pressed="${!cfg.audio}">On the grid</button><button class="chip" data-act="xwaudio" data-v="1" aria-pressed="${cfg.audio}">Audio, hands-free</button></div>
    <p class="mut small" style="margin:8px 0 0">${cfg.audio ? (V.canListen ? 'Each clue is read aloud with its number, length and any letters already in place. After the rising tone, say the answer, or spell it letter by letter. You can also say "hint" for a letter, "reveal", "skip", "back", "repeat", "pause", or a clue like "5 down". Allow the microphone when asked.' : 'This browser can read clues aloud but can\'t listen, so you\'ll type the answers on the grid.') : `Tap a square and type. Tap it again to switch between across and down.${V.canListen ? ' The microphone button lets you say an answer instead.' : ''}`}</p></div>` : ''}
    <p class="mut small" style="margin:0">${n} answers in ${cfg.cat ? esc(cfg.cat) : 'this set'} fit a crossword. Answers with numbers, or under 3 letters, are left out. For more puzzles, <a href="#questions">add a ready-made set</a> on the Questions page.</p>
    <button class="btn big pink" data-act="xwstart" ${n < 4 ? 'disabled' : ''}>${n < 4 ? 'Not enough answers yet' : 'Make a crossword'}</button></div></section>`;
  }

  function render() {
    const z = ZT(), P = X.puz;
    const cells = [];
    for (let r = 0; r < P.h; r++) for (let c = 0; c < P.w; c++) {
      const k = K(r, c), m = cellMap.get(k);
      if (!m) { cells.push('<div class="xc x0"></div>'); continue }
      const num = P.words.find(w => w.r === r && w.c === c);
      cells.push(`<div class="xc" data-k="${k}" data-act="xwcell">${num ? `<small>${num.num}</small>` : ''}<b></b></div>`);
    }
    const listOf = d => P.words.map((w, i) => w.dir === d ? `<li data-act="xwclue" data-i="${i}" id="xl${i}"><b>${w.num}</b> <span>${esc(w.clue)}</span> <span class="mut">(${esc(w.en)})</span></li>` : '').join('');
    const V = z.Voice;
    z.main.innerHTML = `<section class="band xwband"><div class="xwrap">
    <div class="row" style="justify-content:space-between"><span class="turn" style="margin:0">Crossword · ${esc(X.setName || '')}${X.cat ? ' · ' + esc(X.cat) : ''}</span><span class="mut" id="xcount"></span></div>
    <div class="xmain"><div class="xleft">
      <div id="xclue" class="xclue"></div>
      ${X.audio ? `<div id="xvs" class="vs"><i></i><span></span>${V.canListen ? '<button class="btn small" data-act="xwlisten">Listen</button>' : ''}<button class="btn small" data-act="xwpause"></button></div>` : ''}
      <div class="xboard"><div id="xgrid" class="xgrid" style="--w:${P.w};--h:${P.h}">${cells.join('')}</div>
      <input id="xin" class="xin" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" aria-label="Type letters into the crossword" value=" "></div>
      <div id="xmsg"></div>
      <div class="row xtools">${!X.audio && V.canListen ? '<button class="btn sun" data-act="xwsay">🎤 Say it</button>' : ''}<button class="btn" data-act="xwhint">Hint: a letter</button><button class="btn" data-act="xwreveal">Reveal word</button><button class="btn" data-act="xwcheck">Check puzzle</button>
      ${V.canSpeak && !X.audio ? '<button class="btn" data-act="xwread">Read clue aloud</button>' : ''}</div>
    </div>
    <div class="xlists"><div><h3>Across</h3><ol>${listOf('a')}</ol></div><div><h3>Down</h3><ol>${listOf('d')}</ol></div></div></div>
    <div class="row" style="margin-top:22px"><button class="btn small" data-act="xwrevealall">Reveal the whole puzzle</button><button class="btn small" data-act="xwquit">Stop and start a new one</button></div>
    </div></section>`;
    paint();
    if (allDone()) finish();
  }

  function paint() {
    if (!X || !$('#xgrid')) return;
    const w = curWord(), cur = new Set(cellsOf(w)), ck = K(X.cur.r, X.cur.c);
    for (const el of document.querySelectorAll('#xgrid .xc[data-k]')) {
      const k = el.dataset.k;
      el.querySelector('b').textContent = X.fill[k] || '';
      el.className = 'xc' + (cur.has(k) ? ' word' : '') + (k === ck ? ' cur' : '') + (X.lock[k] ? ' lock' : '') + (X.wrong[k] ? ' bad' : '');
    }
    const i = curWordIdx(), st = X.st[i];
    $('#xclue').innerHTML = `<button class="btn" data-act="xwprev" aria-label="Previous clue">‹</button><div><b>${w.num} ${DIRN[w.dir]}</b> <span class="mut">(${esc(w.en)})</span>${st.s ? ` <span class="tag xtag ${st.s}">${st.s === 'ok' ? 'Solved' : st.s === 'help' ? 'Solved with help' : 'Revealed'}</span>` : ''}<p>${esc(w.clue)}</p></div><button class="btn" data-act="xwnext" aria-label="Next clue">›</button>`;
    for (const [j, s] of X.st.entries()) { const li = $('#xl' + j); if (li) { li.className = (j === i ? 'on ' : '') + (s.s ? 'done ' + s.s : '') } }
    const c = $('#xcount'); if (c) c.textContent = `${X.st.filter(s => s.s).length} of ${X.st.length} done`;
    const pb = document.querySelector('[data-act="xwpause"]'); if (pb) pb.textContent = X.paused ? 'Resume' : 'Pause';
  }
  function msg(html) { const el = $('#xmsg'); if (el) el.innerHTML = html ? `<div class="fb xfb">${html}</div>` : '' }
  function vstate(text, cls) { const el = $('#xvs'); if (el) { el.className = 'vs ' + (cls || ''); el.querySelector('span').textContent = text } }
  function focusInput() { if (X && !X.audio) { const i = $('#xin'); if (i) { i.focus({ preventScroll: true }); i.value = ' ' } } }

  /* ----- moving around ----- */
  function select(i, toFirstEmpty = true) {
    const w = X.puz.words[i], cs = cellsOf(w);
    let j = toFirstEmpty ? cs.findIndex(k => !X.fill[k]) : 0; if (j < 0) j = 0;
    const [r, c] = cs[j].split(',').map(Number);
    X.cur = { r, c, dir: w.dir }; save(); paint();
    $('#xl' + i)?.scrollIntoView?.({ block: 'nearest' });
  }
  // Next word that still needs solving, in clue order (across, then down), wrapping round.
  function nextOpen(from, step = 1) {
    const n = X.puz.words.length;
    for (let s = 1; s <= n; s++) { const j = ((from + step * s) % n + n) % n; if (!isDone(j)) return j }
    return -1;
  }
  function tapCell(k) {
    const m = cellMap.get(k); if (!m) return;
    const [r, c] = k.split(',').map(Number);
    if (r === X.cur.r && c === X.cur.c) { const o = X.cur.dir === 'a' ? 'd' : 'a'; if (m[o] != null) X.cur.dir = o }
    else { X.cur.r = r; X.cur.c = c; if (m[X.cur.dir] == null) X.cur.dir = X.cur.dir === 'a' ? 'd' : 'a' }
    save(); paint();
  }
  function step(d) { // move one square along the current word
    const w = curWord(), cs = cellsOf(w), j = cs.indexOf(K(X.cur.r, X.cur.c)) + d;
    if (j < 0 || j >= cs.length) return false;
    const [r, c] = cs[j].split(',').map(Number); X.cur.r = r; X.cur.c = c; return true;
  }
  function arrow(dr, dc) {
    const dir = dr ? 'd' : 'a', m = cellMap.get(K(X.cur.r, X.cur.c));
    if (X.cur.dir !== dir && m && m[dir] != null) { X.cur.dir = dir; return paint() }
    let r = X.cur.r + dr, c = X.cur.c + dc;
    while (r >= 0 && c >= 0 && r < X.puz.h && c < X.puz.w) { const n = cellMap.get(K(r, c)); if (n) { X.cur.r = r; X.cur.c = c; if (n[X.cur.dir] == null) X.cur.dir = dir; break } r += dr; c += dc }
    save(); paint();
  }

  /* ----- filling in ----- */
  function typeLetter(ch) {
    const k = K(X.cur.r, X.cur.c);
    if (!X.lock[k]) { X.fill[k] = ch; delete X.wrong[k] }
    const before = curWordIdx(), solved = checkAround(k);
    if (solved.includes(before)) { afterSolve(before); return }
    // advance to the next square of the word that isn't locked
    const cs = cellsOf(curWord()); let j = cs.indexOf(k);
    while (++j < cs.length) { if (!X.lock[cs[j]]) { const [r, c] = cs[j].split(',').map(Number); X.cur.r = r; X.cur.c = c; break } }
    save(); paint();
  }
  function backspace() {
    const k = K(X.cur.r, X.cur.c);
    if (X.fill[k] && !X.lock[k]) { delete X.fill[k]; delete X.wrong[k] }
    else if (step(-1)) { const k2 = K(X.cur.r, X.cur.c); if (!X.lock[k2]) { delete X.fill[k2]; delete X.wrong[k2] } }
    save(); paint();
  }
  // After a square changes, see whether either word through it is now complete and right. Returns the words just solved.
  function checkAround(k) {
    const m = cellMap.get(k), out = [];
    for (const d of ['a', 'd']) { const i = m[d]; if (i == null || isDone(i)) continue;
      const w = X.puz.words[i], cs = cellsOf(w);
      if (cs.every((c, j) => X.fill[c] === w.ans[j])) { X.st[i].s = X.st[i].h ? 'help' : 'ok'; cs.forEach(c => { X.lock[c] = 1; delete X.wrong[c] }); out.push(i) } }
    return out;
  }
  function fillWord(i, how) { // how: 'ok' | 'help' | 'rev'
    const w = X.puz.words[i], cs = cellsOf(w);
    cs.forEach((c, j) => { X.fill[c] = w.ans[j]; X.lock[c] = 1; delete X.wrong[c] });
    X.st[i].s = how;
    for (const c of cs) checkAround(c); // completing this word can complete crossing ones
    save();
  }
  function noteHtml(w, lead) { return `${lead} <b>${esc(w.a)}</b>${w.note ? `<p style="margin:6px 0 0;font-weight:600">${esc(w.note)}</p>` : ''}` }
  function afterSolve(i, lead = '✓') {
    const w = X.puz.words[i];
    msg(noteHtml(w, lead));
    if (allDone()) { save(); paint(); return finish() }
    const n = nextOpen(i); if (n >= 0) select(n); else paint();
    if (X.audio && !X.paused) audioLoop();
  }
  function hint(i = curWordIdx()) {
    const w = X.puz.words[i], cs = cellsOf(w), j = cs.findIndex((c, jj) => X.fill[c] !== w.ans[jj]);
    if (j < 0 || isDone(i)) return null;
    X.st[i].h++; X.fill[cs[j]] = w.ans[j]; X.lock[cs[j]] = 1; delete X.wrong[cs[j]];
    const solved = checkAround(cs[j]);
    save(); return { j, ch: w.ans[j], solved: solved.includes(i) };
  }
  function check() {
    let bad = 0;
    for (const [k, v] of Object.entries(X.fill)) if (!X.lock[k] && v !== cellMap.get(k).ch) { X.wrong[k] = 1; bad++ }
    save(); paint();
    msg(bad ? `${bad} ${bad === 1 ? 'square is' : 'squares are'} wrong (marked in red).` : 'Everything filled in so far is right.');
  }

  // A spoken (or dictated) answer for word i. -> {ok, heard, spelledFill?}
  function judgeSpoken(i, alts) {
    const w = X.puz.words[i], sp = spelled(alts);
    if (sp) return { ok: sp === w.ans, heard: alts[0], sp };
    const m = ZT().Voice.match({ a: w.a, alt: w.alt }, alts);
    return { ok: !!m.ok, heard: alts[0] || '' };
  }

  /* ----- results ----- */
  function finish() {
    stop();
    const z = ZT();
    if (!X.saved) { X.saved = 1; for (const pid of X.pids) X.puz.words.forEach((w, i) => z.crosswordReview(pid, w.id, X.st[i].s === 'ok')); save() }
    const ok = X.st.filter(s => s.s === 'ok').length, help = X.st.filter(s => s.s === 'help').length, rev = X.st.filter(s => s.s === 'rev').length;
    const names = X.pids.map(id => z.S.players.find(p => p.id === id)).filter(Boolean).map(p => p.name);
    const box = `<div class="panel xdone"><h2>${rev === X.st.length ? 'Puzzle revealed' : ok === X.st.length ? 'Solved, every clue on your own!' : 'Puzzle complete'}</h2>
      <p style="margin:6px 0 0">${ok} of ${X.st.length} clues solved on your own${help ? `, ${help} with a letter hint` : ''}${rev ? `, ${rev} revealed` : ''}.</p>
      ${names.length && ok < X.st.length ? `<p class="mut small" style="margin:6px 0 0">${X.st.length - ok === 1 ? 'The clue you needed help with is' : `The ${X.st.length - ok} clues you needed help with are`} now in ${esc(names.join(' and '))}'s flashcards.</p>` : ''}
      <div class="row" style="margin-top:14px"><button class="btn big pink" data-act="xwagain">New crossword</button><button class="btn big" data-act="xwquit">Change setup</button></div></div>`;
    vstate('Puzzle complete', ''); document.querySelectorAll('#xvs .btn').forEach(b => b.hidden = true);
    msg(''); const el = $('#xmsg'); if (el) el.innerHTML = box;
    if (X.audio && !X.saidEnd) { X.saidEnd = 1; save(); z.Voice.speak(`Puzzle complete. ${ok} of ${X.st.length} on your own.`) }
  }

  /* ----- audio: spoken cues, tones, listening ----- */
  let ac = null;
  function tone(kind) {
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume();
      const seq = { listen: [[660, .09], [880, .13]], ok: [[523, .08], [659, .08], [784, .18]], no: [[262, .12], [196, .22]], hint: [[740, .07], [740, .07]] }[kind];
      let t = ac.currentTime + .02;
      for (const [f, d] of seq) { const o = ac.createOscillator(), g = ac.createGain(); o.type = kind === 'no' ? 'triangle' : 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.2, t + .012); g.gain.exponentialRampToValueAtTime(.001, t + d);
        o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + d + .03); t += d }
      return wait((t - ac.currentTime) * 1000 + 60);
    } catch (e) { return Promise.resolve() }
  }
  const ORDS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth'];
  // "Letters so far: second letter R, fifth letter E." built from squares already locked in by solved words and hints.
  function pattern(w) {
    const got = cellsOf(w).map((c, j) => X.lock[c] ? [j, w.ans[j]] : null).filter(Boolean);
    if (!got.length) return '';
    if (got.length === w.ans.length) return '';
    return 'Letters so far: ' + got.map(([j, ch]) => `${ORDS[j] || 'letter ' + (j + 1)}, ${ch}`).join('; ') + '.';
  }
  function cue(w) {
    const parts = w.en.split(/[,-]/);
    const len = parts.length > 1 ? `${parts.length} words: ${parts.join(', ')} letters.` : `${w.ans.length} letters.`;
    return `${w.num} ${DIRN[w.dir]}. ${len} ${pattern(w)} ${w.clue}`;
  }
  async function say(t, text) { vstate('Reading…', 'talk'); await ZT().Voice.speak(text); return live(t) }

  async function audioLoop() {
    const V = ZT().Voice, t = ++tok; V.stop();
    if (!X || X.paused || allDone()) return;
    let i = curWordIdx(); if (isDone(i)) { const n = nextOpen(i); if (n < 0) return finish(); select(n); i = n }
    let w = X.puz.words[i];
    if (!(await say(t, cue(w)))) return;
    if (!V.canListen) { vstate('Type the answer on the grid', ''); return }
    let wrong = 0, quiet = 0;
    for (;;) {
      await tone('listen'); if (!live(t)) return;
      vstate('Listening… say the answer', 'on');
      const r = await V.listen(9000, s => live(t) && vstate('“' + s + '”', 'on')); if (!live(t)) return;
      if (['not-allowed', 'service-not-allowed', 'start-failed', 'audio-capture'].includes(r.error)) { X.paused = true; paint(); vstate('The microphone is off. Allow it, then tap Resume. You can also type on the grid.', ''); return }
      if (!r.alts.length) {
        if (++quiet >= 2) { X.paused = true; save(); paint(); vstate('Paused: didn\'t hear anything. Tap Resume when you\'re ready.', ''); return }
        if (!(await say(t, 'I didn\'t catch that.'))) return; continue;
      }
      quiet = 0;
      const c = command(r.alts) || (V.command(r.alts) === 'pause' ? { cmd: 'pause' } : null);
      if (c) {
        if (c.cmd === 'repeat') { if (!(await say(t, cue(w)))) return; continue }
        if (c.cmd === 'pause') { X.paused = true; save(); paint(); vstate('Paused. Tap Resume when you\'re ready.', ''); return }
        if (c.cmd === 'skip' || c.cmd === 'back') { const n = nextOpen(i, c.cmd === 'back' ? -1 : 1); if (n >= 0 && n !== i) { select(n); return audioLoop() } if (!(await say(t, 'That\'s the only clue left.'))) return; continue }
        if (c.cmd === 'jump') { const n = X.puz.words.findIndex(x => x.num === c.num && x.dir === c.dir); if (n < 0) { if (!(await say(t, `There's no ${c.num} ${DIRN[c.dir]}.`))) return; continue }
          select(n); return audioLoop() }
        if (c.cmd === 'hint') { const h = hint(i); paint(); if (!h) continue; await tone('hint'); if (!live(t)) return;
          if (h.solved) { msg(noteHtml(w, 'With hints:')); if (!(await say(t, `That fills it in. It's ${w.a}.`))) return; return advance(t, i) }
          if (!(await say(t, `The ${ORDS[h.j] || 'next'} letter is ${h.ch}. ${pattern(w)}`))) return; continue }
        if (c.cmd === 'reveal') { fillWord(i, 'rev'); paint(); msg(noteHtml(w, 'The answer:')); await tone('no'); if (!live(t)) return;
          if (!(await say(t, `It's ${w.a}. ${short(w.note)}`))) return; return advance(t, i) }
      }
      const j = judgeSpoken(i, r.alts);
      if (j.ok) { fillWord(i, X.st[i].h ? 'help' : 'ok'); paint(); msg(noteHtml(w, `✓ Heard “${esc(j.heard)}”.`)); await tone('ok'); if (!live(t)) return;
        if (!(await say(t, `Yes! ${w.a}. ${short(w.note)}`))) return; return advance(t, i) }
      X.last = { i, heard: j.heard }; wrong++;
      msg(`Heard “${esc(j.heard)}”. Not a match for ${w.num} ${DIRN[w.dir]}. <button class="btn small" data-act="xwoverride">Count it as right</button>`);
      await tone('no'); if (!live(t)) return;
      if (wrong >= 3) { if (!(await say(t, 'Not quite. Let\'s come back to that one.'))) return; const n = nextOpen(i); if (n >= 0 && n !== i) { select(n); return audioLoop() } wrong = 0; continue }
      if (!(await say(t, wrong === 2 ? 'Not quite. Say hint for a letter, reveal for the answer, or skip.' : 'Not quite. Try again.'))) return;
    }
  }
  const short = s => s && s.length <= 180 ? s : '';
  async function advance(t, i) {
    if (allDone()) { paint(); return finish() }
    const n = nextOpen(i); if (n >= 0) select(n);
    await wait(500); if (live(t) && !X.paused) audioLoop();
  }

  // One spoken answer on the grid screen (the microphone button, outside audio mode).
  async function sayOnce() {
    const V = ZT().Voice, t = ++tok, i = curWordIdx(), w = X.puz.words[i];
    if (isDone(i)) return;
    msg('🎤 Listening… say the answer, or spell it.'); await tone('listen'); if (!live(t)) return;
    const r = await V.listen(8000, s => live(t) && msg('🎤 “' + esc(s) + '”')); if (!live(t)) return;
    if (!r.alts.length) return msg(['not-allowed', 'service-not-allowed'].includes(r.error) ? 'The microphone is blocked for this site. Allow it in the browser settings.' : 'Didn\'t hear anything. Tap Say it to try again.');
    const j = judgeSpoken(i, r.alts);
    if (j.ok) { fillWord(i, X.st[i].h ? 'help' : 'ok'); tone('ok'); return afterSolve(i, `✓ Heard “${esc(j.heard)}”.`) }
    if (j.sp && j.sp.length === w.ans.length) { // spelled out but not right: put the letters in so they can be fixed by hand
      cellsOf(w).forEach((c, k) => { if (!X.lock[c]) X.fill[c] = j.sp[k] }); save(); paint(); tone('no');
      return msg(`Heard “${esc(j.heard)}” and filled it in. Some letters aren't right yet.`) }
    tone('no'); X.last = { i, heard: j.heard };
    msg(`Heard “${esc(j.heard)}”. Not a match. <button class="btn small" data-act="xwoverride">Count it as right</button>`);
  }

  function stop() { tok++; try { ZT() && ZT().Voice.stop() } catch (e) { } }
  const active = () => !!X;

  /* ----- events ----- */
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act^="xw"]'); if (!b) return;
    const a = b.dataset.act, z = ZT();
    switch (a) {
      case 'xwp': { const id = b.dataset.id; cfg.pids = cfg.pids.includes(id) ? cfg.pids.filter(x => x !== id) : [...cfg.pids, id]; view(); break }
      case 'xwsize': cfg.size = b.dataset.v; ls.set('ft-xw-size', cfg.size); view(); break;
      case 'xwaudio': cfg.audio = b.dataset.v === '1'; ls.set('ft-xw-audio', b.dataset.v); view(); break;
      case 'xwstart': start(); break;
      case 'xwagain': { const pids = X ? X.pids : []; stop(); cfg.pids = pids; X = null; save(); start(); break }
      case 'xwquit': if (X && !allDone() && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again to stop this puzzle'; break }
        stop(); X = null; cellMap = null; save(); view(); break;
      case 'xwcell': { const k = b.dataset.k; tapCell(k); if (X.audio) { if (!X.paused) audioLoop(); if (!z.Voice.canListen) focusInput() } else focusInput(); break }
      case 'xwclue': select(+b.dataset.i); if (X.audio) { if (!X.paused) audioLoop() } else focusInput(); break;
      case 'xwprev': case 'xwnext': { const n = nextOpen(curWordIdx(), a === 'xwprev' ? -1 : 1); if (n >= 0) select(n); if (X.audio) { if (!X.paused) audioLoop() } else focusInput(); break }
      case 'xwhint': { const i = curWordIdx(), h = hint(i); paint(); if (h && h.solved) afterSolve(i, 'With hints:'); else if (X.audio && !X.paused) audioLoop(); else focusInput(); break }
      case 'xwreveal': { const i = curWordIdx(); if (isDone(i)) break; stop(); fillWord(i, 'rev'); paint(); afterSolve(i, 'The answer:'); break }
      case 'xwcheck': check(); break;
      case 'xwrevealall': if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again to reveal everything'; break }
        stop(); X.puz.words.forEach((w, i) => { if (!isDone(i)) fillWord(i, 'rev') }); paint(); finish(); break;
      case 'xwsay': sayOnce(); break;
      case 'xwread': z.Voice.speak(cue(curWord())); break;
      case 'xwoverride': { const L = X.last; if (!L || isDone(L.i)) break; stop(); X.last = null; fillWord(L.i, X.st[L.i].h ? 'help' : 'ok'); paint(); afterSolve(L.i, `✓ Counted “${esc(L.heard)}” as right.`); break }
      case 'xwpause': X.paused = !X.paused; save(); paint(); if (X.paused) { stop(); vstate('Paused. Tap Resume when you\'re ready.', '') } else audioLoop(); break;
      case 'xwlisten': X.paused = false; save(); paint(); audioLoop(); break;
    }
  });
  document.addEventListener('change', e => { if (e.target.id === 'xcat') { cfg.cat = e.target.value; view() } });
  // The grid keyboard: one invisible input keeps the phone keyboard open. It always holds a single space, so
  // a backspace on Android (which sends no key name) shows up as the space disappearing.
  document.addEventListener('keydown', e => {
    if (e.target.id !== 'xin' || !X) return;
    const k = e.key;
    if (k === 'Backspace') { e.preventDefault(); backspace(); return }
    if (/^[a-zA-Z]$/.test(k) && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); typeLetter(k.toUpperCase()); return }
    const arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (arrows[k]) { e.preventDefault(); arrow(...arrows[k]); return }
    if (k === 'Tab' || k === 'Enter') { e.preventDefault(); const n = nextOpen(curWordIdx(), e.shiftKey ? -1 : 1); if (n >= 0) select(n); return }
    if (k === ' ') { e.preventDefault(); tapCell(K(X.cur.r, X.cur.c)) }
  });
  document.addEventListener('input', e => {
    if (e.target.id !== 'xin' || !X) return;
    const v = e.target.value;
    if (!v.length) backspace();
    else { const ch = letters(v.replace(/^ /, '')).slice(-1); if (ch) typeLetter(ch) }
    e.target.value = ' ';
  });

  window.Crossword = { view, stop, active: () => active() && !!$('#xgrid'), ...core };
})();
