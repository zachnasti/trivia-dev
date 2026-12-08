// Voice: reads questions aloud (speechSynthesis), listens for answers (SpeechRecognition)
// and decides whether a spoken answer matches. Everything runs in the browser, with no server of ours.
(() => {
  const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
  const canSpeak = !!(synth && window.SpeechSynthesisUtterance);
  const canListen = !!SR;
  const lang = () => (typeof navigator !== 'undefined' && navigator.language) || 'en-US';

  // ---------- speaking ----------
  let voice = null;
  function pickVoice() {
    const vs = synth.getVoices(), l = lang(), base = l.slice(0, 2);
    voice = vs.find(v => v.lang === l && /enhanced|premium|natural|neural/i.test(v.name))
      || vs.find(v => v.lang === l && v.localService) || vs.find(v => v.lang === l)
      || vs.find(v => v.lang && v.lang.startsWith(base)) || null;
  }
  if (canSpeak) { pickVoice(); synth.addEventListener?.('voiceschanged', pickVoice) }

  function speak(text, rate = 1) {
    return new Promise(res => {
      if (!canSpeak || !text) return res();
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      if (voice) u.voice = voice;
      u.lang = voice?.lang || lang(); u.rate = rate;
      let done = false; const fin = () => { if (!done) { done = true; clearTimeout(t); res() } };
      u.onend = fin; u.onerror = fin;
      const t = setTimeout(fin, 2500 + text.length * 110); // some browsers never fire onend
      synth.speak(u);
    });
  }

  // ---------- listening ----------
  let current = null;
  function listen(ms = 8000, onInterim) {
    return new Promise(res => {
      if (!SR) return res({ alts: [], error: 'unsupported' });
      const r = new SR(); current = r;
      r.lang = lang(); r.interimResults = true; r.maxAlternatives = 5; r.continuous = false;
      let alts = [], interim = '', done = false;
      const fin = error => {
        if (done) return; done = true; clearTimeout(t); current = null;
        try { r.abort() } catch {}
        if (!alts.length && interim) alts = [interim];
        res({ alts, error: alts.length ? null : error || 'no-speech' });
      };
      r.onresult = e => {
        const last = e.results[e.results.length - 1];
        if (last.isFinal) { alts = Array.from(last, a => a.transcript.trim()).filter(Boolean); fin() }
        else { interim = last[0].transcript.trim(); onInterim && onInterim(interim) }
      };
      r.onerror = e => fin(e.error);
      r.onend = () => setTimeout(() => fin('no-speech'), 50);
      const t = setTimeout(() => { try { r.stop() } catch {} setTimeout(() => fin('timeout'), 900) }, ms);
      try { r.start() } catch { fin('start-failed') }
    });
  }
  function stop() { try { synth && synth.cancel() } catch {} try { current && current.abort() } catch {} current = null }

  // ---------- normalising what was said ----------
  const ONES = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
    twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  const SCALE = { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9 };
  const isNum = t => /^\d+(\.\d+)?$/.test(t);

  function wordsToNums(tokens) {
    const out = []; let cur = null, total = 0;
    const flush = () => { if (cur !== null) { out.push(String(total + cur)); cur = null; total = 0 } };
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t in ONES) {
        const v = ONES[t];
        if (cur === null || cur === 0) cur = (cur || 0) + v;
        else if (cur >= 10 && v >= 10 && total === 0 && cur % 100 !== 0) cur = cur * 100 + v; // "nineteen sixty" = 1960
        else if (cur % 10 === 0 && cur !== 0 && v < 10 || cur % 100 === 0 && cur !== 0) cur += v;
        else { flush(); cur = v }
      } else if (t in SCALE && cur !== null) {
        if (SCALE[t] === 100) cur *= 100; else { total += cur * SCALE[t]; cur = 0 }
      } else if (t === 'and' && cur !== null && tokens[i + 1] in ONES) continue;
      else { flush(); out.push(t) }
    }
    flush();
    // "3 point 1 4" -> "3.14"
    const merged = [];
    for (let i = 0; i < out.length; i++) {
      if (out[i] === 'point' && merged.length && isNum(merged[merged.length - 1]) && isNum(out[i + 1] || '')) {
        let dec = ''; while (i + 1 < out.length && /^\d$/.test(out[i + 1])) dec += out[++i];
        merged[merged.length - 1] += '.' + dec;
      } else merged.push(out[i]);
    }
    return merged;
  }

  const FILLER = new Set(['the', 'a', 'an', 'um', 'uh', 'er', 'erm', 'hmm', 'like']);
  function norm(s) {
    s = String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/&/g, ' and ').replace(/(\d)\.(\d)/g, '$1§$2')
      .replace(/['’]/g, '').replace(/[^a-z0-9§]+/g, ' ').replace(/§/g, '.').trim();
    return wordsToNums(s.split(/\s+/).filter(Boolean)).filter(t => !FILLER.has(t)).join(' ');
  }

  function lev(a, b) {
    if (a === b) return 0; if (!a.length) return b.length; if (!b.length) return a.length;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  const ratio = (a, b) => 1 - lev(a, b) / Math.max(a.length, b.length, 1);

  // How well does what was heard match one target? 1 = exact, 0.95 = contained, else fuzzy.
  function sim(heard, target, partial) {
    if (!heard || !target) return 0;
    if (heard === target) return 1;
    const h = heard.split(' '), t = target.split(' ');
    for (let i = 0; i + t.length <= h.length; i++) if (h.slice(i, i + t.length).join(' ') === target) return 0.95;
    // In multiple choice, part of an option is enough ("da Vinci", "365 days").
    if (partial && heard.replace(/ /g, '').length >= 4) for (let i = 0; i + h.length <= t.length; i++) if (t.slice(i, i + h.length).join(' ') === heard) return 0.85;
    if (/\d/.test(target)) return 0; // numbers must match exactly
    let best = ratio(heard.replace(/ /g, ''), target.replace(/ /g, ''));
    for (let i = 0; i + t.length <= h.length; i++) best = Math.max(best, ratio(h.slice(i, i + t.length).join(''), target.replace(/ /g, '')) - 0.03);
    return target.replace(/ /g, '').length < 4 ? (best === 1 ? 1 : 0) : best;
  }

  // Accepted forms of an answer: itself, without (brackets), the bracket text, extra "also accept" answers,
  // and a person's surname ("Shakespeare" for "William Shakespeare").
  function variants(answer, alt = []) {
    const raw = String(answer || ''), out = new Set([norm(raw), norm(raw.replace(/\(.*?\)/g, ' '))]);
    for (const m of raw.matchAll(/\(([^)]+)\)/g)) out.add(norm(m[1]));
    for (const a of alt || []) out.add(norm(a));
    const words = raw.replace(/\(.*?\)/g, '').trim().split(/\s+/);
    if (words.length >= 2 && words.length <= 3 && words.every(w => /^[A-Z]/.test(w))) out.add(norm(words[words.length - 1]));
    out.delete(''); return [...out];
  }
  const score = (alts, answer, alt, partial) => Math.max(0, ...alts.map(norm).flatMap(h => variants(answer, alt).map(v => sim(h, v, partial))));

  const LETTERS = { a: 0, ay: 0, eh: 0, b: 1, bee: 1, be: 1, c: 2, see: 2, sea: 2, si: 2, d: 3, dee: 3,
    first: 0, second: 1, third: 2, fourth: 3, forth: 3, '1': 0, '2': 1, '3': 2, '4': 3 };
  function letterOf(said) {
    const s = String(said).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
      .replace(/^(is it|its|it is|i think|i say|i will say|ill say|my answer is|answer|option|letter|number|choice|the)\s+/g, '')
      .replace(/^(answer|option|letter|number|choice|the)\s+/, '').replace(/\s+(one|please)$/, '');
    return s in LETTERS ? LETTERS[s] : (/^(one|two|three|four)$/.test(s) ? { one: 0, two: 1, three: 2, four: 3 }[s] : -1);
  }

  const YES = /\b(true|yes|yeah|yep|correct|right|thats true|its true)\b/, NO = /\b(false|no|nope|wrong|incorrect|not true|untrue)\b/;

  // q: {type, a, alt, opts}; alts: recogniser alternatives. -> {ok, index, unclear}
  function match(q, alts) {
    alts = (alts || []).filter(Boolean);
    if (!alts.length) return { ok: false, unclear: true, index: -1 };
    if (q.type === 'tf') {
      for (const a of alts) {
        const s = a.toLowerCase().replace(/[^a-z ]/g, ' ');
        const no = NO.test(s) || /\bnot\b/.test(s), yes = YES.test(s) && !/\bnot true\b/.test(s);
        if (no && !yes) return { ok: q.a === 'False', index: 1, said: 'False' };
        if (yes && !no) return { ok: q.a === 'True', index: 0, said: 'True' };
      }
      return { ok: false, unclear: true, index: -1 };
    }
    if (q.opts && q.opts.length) {
      for (const a of alts) { const k = letterOf(a); if (k >= 0 && k < q.opts.length) return { ok: q.opts[k] === q.a, index: k } }
      const scores = q.opts.map(o => score(alts, o, o === q.a ? q.alt : [], true));
      const order = scores.map((s, k) => [s, k]).sort((x, y) => y[0] - x[0]);
      const [best, k] = order[0], second = order[1] ? order[1][0] : 0;
      if (best >= 0.72 && best - second >= 0.06) return { ok: q.opts[k] === q.a, index: k };
      return { ok: false, unclear: true, index: -1 };
    }
    const s = score(alts, q.a, q.alt);
    return { ok: s >= 0.75, index: -1, score: s };
  }

  // Spoken commands that are not answers.
  function command(alts) {
    for (const a of alts || []) {
      const s = a.toLowerCase().replace(/[^a-z ]/g, '').trim();
      if (/^(repeat|say (that|it) again|again|what|pardon|come again|repeat (that|the question)|one more time)$/.test(s)) return 'repeat';
      if (/^(skip|pass|next|i dont know|no idea|dont know|i give up)$/.test(s)) return 'skip';
      if (/^(pause|stop|wait|hold on|stop listening)$/.test(s)) return 'pause';
    }
    return null;
  }
  // Flashcard self-rating words.
  function rating(alts) {
    for (const a of alts || []) {
      const s = a.toLowerCase();
      if (/\bagain\b|\bforgot\b|\bdidnt know\b/.test(s)) return 0;
      if (/\bhard\b|\bdifficult\b/.test(s)) return 1;
      if (/\beasy\b|\btoo easy\b/.test(s)) return 3;
      if (/\bgood\b|\bok(ay)?\b|\bfine\b|\bnext\b|\bgot it\b/.test(s)) return 2;
    }
    return -1;
  }

  const api = { canSpeak, canListen, speak, listen, stop, match, command, rating, norm, variants };
  if (typeof window !== 'undefined') window.Voice = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
