// FSRS-6 spaced-repetition scheduler (Free Spaced Repetition Scheduler, open-spaced-repetition).
// Each card tracks two numbers: stability (s, days until recall odds fall to 90%) and difficulty (df, 1-10).
// After each review the app schedules the card for the day its recall odds are predicted to drop to the
// target (90%). The formulas and default weights follow py-fsrs 6.x; test/fsrs.test.cjs checks them.
//
// Card: {st, s, df, step, last, d, r, l}
//   st: 0 new, 1 learning, 2 review, 3 relearning; last: ms of last review; d: ms when due;
//   r: number of reviews; l: lapses (times forgotten after being learned).
// Grades: 1 Again, 2 Hard, 3 Good, 4 Easy.
(() => {
  const W = [0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796,
    1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542];
  const DECAY = -W[20], FACTOR = 0.9 ** (1 / DECAY) - 1;
  const TARGET = 0.9, MAX_IV = 36500, MIN_S = 0.001;
  const MIN = 6e4, HOUR = 36e5, DAY = 864e5, ROLLOVER = 4; // a new day starts at 4 AM local time
  const LEARN = [10], RELEARN = [10]; // minutes

  const clampD = d => Math.min(10, Math.max(1, d));
  const clampS = s => Math.max(MIN_S, s);
  // Day number in local time with a 4 AM rollover, so late-night practice counts as the same day.
  const off = ms => new Date(ms).getTimezoneOffset() * MIN;
  const dayNum = ms => Math.floor((ms - off(ms) - ROLLOVER * HOUR) / DAY);
  const dayStart = n => { const t = n * DAY + ROLLOVER * HOUR; return t + off(t) };

  const R = (t, s) => (1 + FACTOR * t / s) ** DECAY;
  const interval = s => Math.min(MAX_IV, Math.max(1, Math.round(s / FACTOR * (TARGET ** (1 / DECAY) - 1))));
  const initS = g => clampS(W[g - 1]);
  const initDraw = g => W[4] - Math.exp(W[5] * (g - 1)) + 1;
  const initD = g => clampD(initDraw(g));
  const nextD = (d, g) => {
    const delta = -W[6] * (g - 3), d2 = d + (10 - d) * delta / 9;
    return clampD(W[7] * initDraw(4) + (1 - W[7]) * d2);
  };
  const shortS = (s, g) => {
    let inc = Math.exp(W[17] * (g - 3 + W[18])) * s ** -W[19];
    if (g >= 2) inc = Math.max(inc, 1);
    return clampS(s * inc);
  };
  const recallS = (d, s, r, g) => s * (1 + Math.exp(W[8]) * (11 - d) * s ** -W[9] * (Math.exp((1 - r) * W[10]) - 1)
    * (g === 2 ? W[15] : 1) * (g === 4 ? W[16] : 1));
  const forgetS = (d, s, r) => Math.min(
    W[11] * d ** -W[12] * ((s + 1) ** W[13] - 1) * Math.exp((1 - r) * W[14]),
    s / Math.exp(W[17] * W[18]));
  const nextS = (d, s, r, g) => clampS(g === 1 ? forgetS(d, s, r) : recallS(d, s, r, g));

  // Cards saved by the old SM-2 scheduler have {e, i, d, r, l}. Convert them once, keeping due dates.
  function migrate(c) {
    if (!c) return { st: 0, r: 0, l: 0, d: 0 };
    if (c.st != null) return c;
    const i = +c.i || 0, e = +c.e || 2.5, df = clampD(5 + (2.5 - e) * 5), d = +c.d || 0;
    const base = { r: c.r || 0, l: c.l || 0, d, df, step: null };
    if (c.r > 0 && i > 0) return { ...base, st: 2, s: Math.max(i, 0.5), last: d - i * DAY };
    return { ...base, st: 1, step: 0, s: W[0], last: d - 10 * MIN };
  }

  function review(card, g, now = Date.now(), opt = {}) {
    const c = { ...migrate(card) };
    const el = c.last != null ? dayNum(now) - dayNum(c.last) : null;
    if (c.st === 0 || c.s == null) { c.s = initS(g); c.df = initD(g); c.st = 1; c.step = 0 }
    else if (el < 1) { c.s = shortS(c.s, g); c.df = nextD(c.df, g) }
    else { c.s = nextS(c.df, c.s, R(el, c.s), g); c.df = nextD(c.df, g) }

    let due;
    const days = n => {
      if (opt.fuzz !== false && n >= 3) n = Math.max(1, Math.round(n * (0.95 + Math.random() * 0.1)));
      c.iv = n; return dayStart(dayNum(now) + n);
    };
    if (c.st === 2) {
      if (g === 1) { c.l++; c.st = 3; c.step = 0; due = now + RELEARN[0] * MIN; c.iv = 0 }
      else due = days(interval(c.s));
    } else { // learning or relearning
      const steps = c.st === 1 ? LEARN : RELEARN, step = c.step || 0;
      if (g === 1) { c.step = 0; due = now + steps[0] * MIN; c.iv = 0 }
      else if (g === 2 && step < steps.length) { due = now + (steps.length > 1 && step === 0 ? (steps[0] + steps[1]) / 2 : step === 0 ? steps[0] * 1.5 : steps[step]) * MIN; c.iv = 0 }
      else if (g === 3 && step + 1 < steps.length) { c.step = step + 1; due = now + steps[c.step] * MIN; c.iv = 0 }
      else { c.st = 2; c.step = null; due = days(interval(c.s)) }
    }
    c.d = due; c.last = now; c.r = (c.r || 0) + 1;
    return c;
  }

  // Predicted odds (0-1) of recalling the card at time `at`. Null for cards never reviewed.
  function recall(card, at = Date.now()) {
    const c = migrate(card);
    if (c.st === 0 || c.s == null || c.last == null) return null;
    return R(Math.max(0, (at - c.last) / DAY), c.s);
  }
  // A card counts as learned once it has graduated to day-long intervals.
  const learned = card => { const c = migrate(card); return c.st === 2 };
  // Due dates for each grade without fuzz, for the rating buttons.
  const preview = (card, now = Date.now()) => [1, 2, 3, 4].map(g => review(card, g, now, { fuzz: false }).d);
  const elapsedDays = (card, now = Date.now()) => { const c = migrate(card); return c.last != null && c.st !== 0 ? dayNum(now) - dayNum(c.last) : null };

  const api = { W, TARGET, review, recall, learned, preview, migrate, elapsedDays, dayNum, dayStart, interval,
    _: { R, initS, initD, nextD, shortS, recallS, forgetS } };
  if (typeof window !== 'undefined') window.FSRS = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
