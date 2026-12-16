// Run: node test/speaker.test.cjs  (checks the voice features and matching logic; the model itself is checked in the browser)
const mem = {}; global.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = v } };
const Sp = require('../public/speaker.js');
let pass = 0, failN = 0; const t = (name, ok) => ok ? pass++ : (failN++, console.log('FAIL', name));
// Filterbank: one frame per 10 ms, 80 bins, and a 1 kHz tone lands in the right band.
const tone = new Float32Array(16000).map((_, i) => 0.5 * Math.sin(2 * Math.PI * 1000 * i / 16000));
const f = Sp.fbank(tone); t('frames', f.frames === 98); t('bins', f.data.length === 98 * 80);
const raw = Sp.fbank(new Float32Array(16000).map((_, i) => i < 8000 ? 0 : tone[i])); // mean-normalised, so compare a loud frame to the average
let best = 0; for (let m = 1; m < 80; m++) if (raw.data[90 * 80 + m] > raw.data[90 * 80 + best]) best = m;
const mel = x => 1127 * Math.log(1 + x / 700), band = Math.round((mel(1000) - mel(20)) / ((mel(8000) - mel(20)) / 81)) - 1;
t('1 kHz band ' + best + ' vs ' + band, Math.abs(best - band) <= 1);
// Voice activity: silence is dropped, speech-like sound is kept.
const half = new Float32Array(32000); half.set(tone, 16000); t('voiced', Math.abs(Sp.voiced(half).length - 16000) <= 800);
t('silence', Sp.voiced(new Float32Array(16000)).length === 0);
// Resampling 48 kHz to 16 kHz keeps a 1 kHz tone's level.
const hi = new Float32Array(48000).map((_, i) => 0.5 * Math.sin(2 * Math.PI * 1000 * i / 48000)), lo = Sp.resample(hi, 48000);
let rms = 0; for (let i = 1000; i < 15000; i++) rms += lo[i] * lo[i]; rms = Math.sqrt(rms / 14000);
t('resample length', lo.length === 16000); t('resample level ' + rms.toFixed(3), Math.abs(rms - 0.354) < 0.02);
// Matching: closest enrolled voice wins; too close to call is not confident; unenrolled players are ignored.
const unit = v => { const n = Math.hypot(...v); return v.map(x => x / n) }, rnd = s => unit(Array.from({ length: 512 }, (_, i) => Math.sin(i * s + s)));
const A = rnd(1.1), B = rnd(2.3), near = (v, w, k) => unit(v.map((x, i) => x + k * w[i]));
Sp.enroll('a', [A, near(A, B, 0.05)]); Sp.enroll('b', [B]);
let r = Sp.identify(near(A, rnd(5.7), 0.4), ['a', 'b', 'c']); t('picks a', r.pid === 'a' && r.confident); t('ignores unenrolled', r.scores.length === 2);
r = Sp.identify(unit(A.map((x, i) => x + B[i])), ['a', 'b']); t('ambiguous is not confident', !r.confident);
t('enrolled', Sp.enrolled('a') && !Sp.enrolled('c')); Sp.learn('a', A); t('learn keeps base', Sp._store.all().a.base.length === 2 && Sp._store.all().a.seen.length === 1);
Sp.forget('a'); t('forget', !Sp.enrolled('a'));
console.log(`${pass} passed, ${failN} failed`); if (failN) process.exit(1);
