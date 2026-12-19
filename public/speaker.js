// Speaker: tells players apart by their voice, entirely on this device.
// Each player records a few short phrases once. A small speaker-recognition model (CAM++, trained on VoxCeleb, run with
// onnxruntime-web) turns a stretch of speech into a 512-number "voiceprint". An answer heard during a game is matched
// to the closest enrolled voiceprint. Nothing is sent anywhere, and the model is only downloaded when it is first needed.
(() => {
  const RATE = 16000, ORT = '/vendor/ort/', MODEL = '/models/campplus-int8.onnx', KEY = 'ft-voices';
  const hasWin = typeof window !== 'undefined';
  const AC = hasWin && (window.AudioContext || window.webkitAudioContext);
  const supported = !!(hasWin && AC && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof WebAssembly === 'object');
  // Same settings for enrolling and for playing, so the voiceprints are comparable.
  const MIC = { audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: false } };

  // ---------- features: Kaldi-compatible 80-bin log mel filterbank (25 ms frames, 10 ms hop) ----------
  const FL = 400, FS = 160, NFFT = 512, NMEL = 80;
  const WIN = new Float32Array(FL).map((_, i) => Math.pow(0.5 - 0.5 * Math.cos(2 * Math.PI * i / (FL - 1)), 0.85)); // Povey window
  const mel = f => 1127 * Math.log(1 + f / 700);
  const BANKS = (() => {
    const lo = mel(20), hi = mel(RATE / 2), d = (hi - lo) / (NMEL + 1), out = [];
    for (let m = 0; m < NMEL; m++) {
      const l = lo + m * d, c = l + d, r = c + d; let start = -1; const w = [];
      for (let i = 0; i < NFFT / 2; i++) {
        const x = mel(i * RATE / NFFT);
        if (x > l && x < r) { if (start < 0) start = i; w.push(x <= c ? (x - l) / (c - l) : (r - x) / (r - c)) }
      }
      out.push({ start, w: Float32Array.from(w) });
    }
    return out;
  })();
  const REV = (() => { const r = new Uint16Array(NFFT); for (let i = 0, j = 0; i < NFFT; i++) { r[i] = j; let b = NFFT >> 1; while (j & b) { j ^= b; b >>= 1 } j |= b } return r })();
  const COS = new Float32Array(NFFT / 2).map((_, i) => Math.cos(-2 * Math.PI * i / NFFT)), SIN = new Float32Array(NFFT / 2).map((_, i) => Math.sin(-2 * Math.PI * i / NFFT));
  function powerSpectrum(frame, re, im, out) {
    for (let i = 0; i < NFFT; i++) { re[REV[i]] = i < FL ? frame[i] : 0; im[i] = 0 }
    for (let size = 2; size <= NFFT; size <<= 1) {
      const half = size >> 1, step = NFFT / size;
      for (let s = 0; s < NFFT; s += size) for (let k = 0; k < half; k++) {
        const a = s + k, b = a + half, c = COS[k * step], d = SIN[k * step];
        const tr = re[b] * c - im[b] * d, ti = re[b] * d + im[b] * c;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
    for (let i = 0; i < NFFT / 2; i++) out[i] = re[i] * re[i] + im[i] * im[i];
  }
  // samples: Float32Array at 16 kHz in [-1, 1]. Returns {data: Float32Array(T*80), frames: T}, mean-normalised per bin.
  function fbank(samples) {
    const T = samples.length < FL ? 0 : 1 + Math.floor((samples.length - FL) / FS);
    const data = new Float32Array(T * NMEL), frame = new Float32Array(FL), re = new Float32Array(NFFT), im = new Float32Array(NFFT), ps = new Float32Array(NFFT / 2);
    const EPS = 1.1920928955078125e-7;
    for (let t = 0; t < T; t++) {
      let mean = 0; for (let i = 0; i < FL; i++) { frame[i] = samples[t * FS + i]; mean += frame[i] } mean /= FL;
      for (let i = 0; i < FL; i++) frame[i] -= mean;
      for (let i = FL - 1; i > 0; i--) frame[i] -= 0.97 * frame[i - 1];
      frame[0] -= 0.97 * frame[0];
      for (let i = 0; i < FL; i++) frame[i] *= WIN[i];
      powerSpectrum(frame, re, im, ps);
      for (let m = 0; m < NMEL; m++) { const b = BANKS[m]; let e = 0; for (let k = 0; k < b.w.length; k++) e += b.w[k] * ps[b.start + k]; data[t * NMEL + m] = Math.log(Math.max(e, EPS)) }
    }
    for (let m = 0; m < NMEL; m++) { let s = 0; for (let t = 0; t < T; t++) s += data[t * NMEL + m]; s /= T || 1; for (let t = 0; t < T; t++) data[t * NMEL + m] -= s }
    return { data, frames: T };
  }

  // Keep only the 10 ms frames that hold speech: loud relative to both the loudest moment and the background.
  function voiced(samples) {
    const n = Math.floor(samples.length / FS), e = new Float32Array(n);
    for (let f = 0; f < n; f++) { let s = 0; for (let i = 0; i < FS; i++) { const v = samples[f * FS + i]; s += v * v } e[f] = 10 * Math.log10(s / FS + 1e-10) }
    if (!n) return new Float32Array(0);
    const sorted = Array.from(e).sort((a, b) => a - b), floor = sorted[Math.floor(n * 0.1)], peak = sorted[n - 1];
    // Little difference between loud and quiet means there's no real silence in it (or it's heavily compressed): keep it all.
    const th = peak - floor < 12 ? Math.max(floor - 1, -60) : Math.max(peak - 30, floor + 8, -60);
    const keep = []; for (let f = 0; f < n; f++) if (e[f] > th) keep.push(f);
    // Grow each kept frame by two frames either side so words aren't clipped.
    const mark = new Uint8Array(n); for (const f of keep) for (let k = Math.max(0, f - 2); k <= Math.min(n - 1, f + 2); k++) mark[k] = 1;
    let m = 0; for (let f = 0; f < n; f++) m += mark[f];
    const out = new Float32Array(m * FS); let o = 0;
    for (let f = 0; f < n; f++) if (mark[f]) { out.set(samples.subarray(f * FS, f * FS + FS), o); o += FS }
    return out;
  }

  // ---------- model ----------
  let session = null, loading = null;
  function addScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(s) }) }
  function load() {
    if (session) return Promise.resolve(session);
    if (!loading) loading = (async () => {
      const ort = api._ort || window.ort || (await addScript(ORT + 'ort.wasm.min.js'), window.ort); // tests pass their own in _ort
      if (hasWin) ort.env.wasm.wasmPaths = ORT;
      ort.env.wasm.numThreads = 1;
      api._ort = ort;
      session = await ort.InferenceSession.create(api.modelUrl, { executionProviders: ['wasm'] });
      return session;
    })().catch(e => { loading = null; throw e });
    return loading;
  }
  const MIN_SPEECH = 0.5 * RATE;
  // Voiceprint of a recording (16 kHz samples). Returns null if there's too little speech in it.
  async function embed(samples) {
    const v = voiced(samples);
    if (v.length < MIN_SPEECH) return null;
    const s = await load(), f = fbank(v), ort = api._ort;
    const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', f.data, [1, f.frames, NMEL]) });
    return unit(Array.from(out[s.outputNames[0]].data));
  }
  const unit = v => { const n = Math.hypot(...v) || 1; return v.map(x => x / n) };
  const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s };

  // ---------- microphone ----------
  // Start recording. Returns {track, stop()}; stop() resolves to 16 kHz Float32Array samples.
  // Pass `track` to the speech recogniser so both share one microphone (needed on Android).
  async function capture() {
    const stream = await navigator.mediaDevices.getUserMedia(MIC);
    const ctx = new AC(); try { await ctx.resume() } catch {}
    const src = ctx.createMediaStreamSource(stream), proc = ctx.createScriptProcessor(4096, 1, 1), chunks = [];
    proc.onaudioprocess = e => chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    src.connect(proc); proc.connect(ctx.destination);
    const track = stream.getAudioTracks()[0];
    let stopped = null;
    return {
      track,
      stop() {
        if (stopped) return stopped;
        return stopped = (async () => {
          try { proc.disconnect(); src.disconnect() } catch {}
          stream.getTracks().forEach(t => t.stop());
          const rate = ctx.sampleRate; try { await ctx.close() } catch {}
          let n = 0; for (const c of chunks) n += c.length;
          const all = new Float32Array(n); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length }
          return resample(all, rate);
        })();
      }
    };
  }
  // Linear-phase low-pass then decimate to 16 kHz (windowed-sinc, good enough for speaker features).
  function resample(x, rate) {
    if (rate === RATE) return x;
    const ratio = rate / RATE, n = Math.floor(x.length / ratio), out = new Float32Array(n), fc = 0.45 / ratio, H = 16;
    for (let i = 0; i < n; i++) {
      const c = i * ratio, j0 = Math.ceil(c - H * ratio), j1 = Math.floor(c + H * ratio); let s = 0, ws = 0;
      for (let j = Math.max(0, j0); j <= Math.min(x.length - 1, j1); j++) {
        const t = j - c, sinc = t === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * t) / (Math.PI * t), w = 0.5 + 0.5 * Math.cos(Math.PI * t / (H * ratio + 1));
        s += x[j] * sinc * w; ws += sinc * w;
      }
      out[i] = ws ? s / ws : 0;
    }
    return out;
  }
  async function record(ms) { const c = await capture(); await new Promise(r => setTimeout(r, ms)); return c.stop() }

  // ---------- enrolled voices (kept on this device only) ----------
  const store = {
    all() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') } catch { return {} } },
    save(v) { try { localStorage.setItem(KEY, JSON.stringify(v)) } catch {} }
  };
  const round = v => v.map(x => Math.round(x * 1e4) / 1e4);
  function enroll(pid, prints) { const v = store.all(); v[pid] = { base: prints.map(round), seen: [], at: Date.now() }; store.save(v) }
  function forget(pid) { const v = store.all(); delete v[pid]; store.save(v) }
  const enrolled = pid => { const p = store.all()[pid]; return !!(p && p.base && p.base.length) };
  // A confirmed in-game answer nudges that player's voiceprint toward how they sound at the table (kept to the last 8).
  function learn(pid, print) { const v = store.all(), p = v[pid]; if (!p || !print) return; p.seen = [...(p.seen || []), round(print)].slice(-8); store.save(v) }
  function centroid(p) { const all = [...p.base, ...(p.seen || [])], c = new Array(all[0].length).fill(0); for (const e of all) for (let i = 0; i < c.length; i++) c[i] += e[i]; return unit(c) }

  // Who is this? -> {pid, sim, margin, confident, scores:[{pid, sim}]}. Only players in `pids` who have enrolled are considered.
  const MIN_SIM = 0.3, MIN_MARGIN = 0.08;
  function identify(print, pids) {
    const v = store.all(), scores = pids.filter(id => v[id] && v[id].base && v[id].base.length).map(pid => ({ pid, sim: dot(print, centroid(v[pid])) })).sort((a, b) => b.sim - a.sim);
    if (!print || !scores.length) return { pid: null, confident: false, scores };
    const best = scores[0], margin = scores.length > 1 ? best.sim - scores[1].sim : best.sim;
    return { pid: best.pid, sim: best.sim, margin, confident: best.sim >= MIN_SIM && margin >= MIN_MARGIN, scores };
  }

  const api = { supported, RATE, MIC, modelUrl: MODEL, fbank, voiced, resample, load, embed, capture, record, enroll, forget, enrolled, learn, identify, dot, _store: store };
  if (hasWin) window.Speaker = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
