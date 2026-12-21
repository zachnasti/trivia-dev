// Local-first data store: everything lives in IndexedDB on the device and syncs
// with the family's Cloudflare D1 database through /api/sync. Last write wins per record.
(() => {
  const KINDS = ['questions', 'players', 'cards', 'games', 'sets', 'reviews'];
  const KEY = 'ft-passphrase';
  const ls = { get: k => { try { return localStorage.getItem(k) } catch { return null } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch {} } };

  // --- tiny IndexedDB wrapper ---
  let dbp;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('family-trivia', 1);
    r.onupgradeneeded = () => { const d = r.result; for (const s of ['rec', 'out', 'meta']) d.createObjectStore(s) };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (store, mode, fn) => { const d = await open(); return new Promise((res, rej) => {
    const t = d.transaction(store, mode), req = fn(t.objectStore(store));
    t.oncomplete = () => res(req && 'result' in req ? req.result : undefined); t.onerror = () => rej(t.error);
  }) };
  const idb = {
    all: s => tx(s, 'readonly', st => st.getAll()),
    get: (s, k) => tx(s, 'readonly', st => st.get(k)),
    put: (s, k, v) => tx(s, 'readwrite', st => st.put(v, k)),
    del: (s, k) => tx(s, 'readwrite', st => st.delete(k)),
    putMany: (s, list) => tx(s, 'readwrite', st => { for (const [k, v] of list) st.put(v, k) }),
    delMany: (s, keys) => tx(s, 'readwrite', st => { for (const k of keys) st.delete(k) }),
    clear: s => tx(s, 'readwrite', st => st.clear()),
  };

  const mem = Object.fromEntries(KINDS.map(k => [k, new Map()]));
  const seen = Object.fromEntries(KINDS.map(k => [k, new Set()])); // ids ever seen, tombstones included
  const outbox = new Map(); // "kind/id" -> {kind,id,data,deleted,seq}
  let since = 0, seq = 0, timer = null, syncing = null, listeners = [];
  const status = { state: 'idle', text: '', needsLogin: false, lastSync: 0, pending: 0 };

  const emit = () => { status.pending = outbox.size; for (const fn of listeners) fn(status) };
  const setStatus = (state, text) => { status.state = state; status.text = text; emit() };
  const applyLocal = (kind, id, data, deleted) => { seen[kind].add(id); deleted ? mem[kind].delete(id) : mem[kind].set(id, data) };

  async function load() {
    try {
      for (const r of await idb.all('rec')) applyLocal(r.kind, r.id, r.data, r.deleted);
      for (const o of await idb.all('out')) { outbox.set(o.kind + '/' + o.id, o); seq = Math.max(seq, o.seq || 0) }
      since = (await idb.get('meta', 'since')) || 0;
    } catch (e) { console.warn('Local storage unavailable', e); setStatus('error', 'This browser is not saving data') }
  }

  function write(kind, id, data, deleted = false) {
    if (!KINDS.includes(kind)) throw new Error('Unknown kind ' + kind);
    const rec = { kind, id, data: deleted ? null : data, deleted, updated_at: Date.now() };
    applyLocal(kind, id, rec.data, deleted);
    const o = { kind, id, data: rec.data, deleted, seq: ++seq };
    outbox.set(kind + '/' + id, o);
    idb.put('rec', kind + '/' + id, rec).catch(() => {});
    idb.put('out', kind + '/' + id, o).catch(() => {});
    emit(); schedule(800);
  }
  const remove = (kind, id) => write(kind, id, null, true);
  // Many records at once ([[kind, id, data]]): one change notice and one IndexedDB transaction, so loading thousands of questions stays quick.
  function writeMany(list) {
    const now = Date.now(), recs = [], outs = [];
    for (const [kind, id, data] of list) {
      if (!KINDS.includes(kind)) throw new Error('Unknown kind ' + kind);
      applyLocal(kind, id, data, false);
      const k = kind + '/' + id, o = { kind, id, data, deleted: false, seq: ++seq };
      outbox.set(k, o); recs.push([k, { kind, id, data, deleted: false, updated_at: now }]); outs.push([k, o]);
    }
    idb.putMany('rec', recs).catch(() => {}); idb.putMany('out', outs).catch(() => {});
    emit(); schedule(800);
  }

  function schedule(ms) { clearTimeout(timer); timer = setTimeout(() => sync(), ms) }

  async function api(method, path, body) {
    const key = ls.get(KEY);
    if (!key) { status.needsLogin = true; throw Object.assign(new Error('login'), { code: 401 }) }
    const res = await fetch(path, { method, headers: { 'authorization': 'Bearer ' + key, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    if (res.status === 401) { status.needsLogin = true; throw Object.assign(new Error('login'), { code: 401 }) }
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(j.error || 'Server error ' + res.status), { code: res.status });
    return j;
  }

  async function push() {
    while (outbox.size) {
      const batch = [...outbox.values()].slice(0, 200);
      await api('POST', '/api/sync', { changes: batch.map(({ kind, id, data, deleted }) => ({ kind, id, data, deleted })) });
      const done = [];
      for (const o of batch) { const k = o.kind + '/' + o.id; if (outbox.get(k)?.seq === o.seq) { outbox.delete(k); done.push(k) } }
      idb.delMany('out', done).catch(() => {}); emit();
    }
  }

  async function pull() {
    let changed = false, cursor = Math.max(0, since - 5000); // small overlap; merging is idempotent
    for (let from = cursor; ;) {
      const { rows, more } = await api('GET', '/api/sync?since=' + from);
      const puts = [];
      for (const r of rows) {
        cursor = Math.max(cursor, r.updated_at);
        if (!KINDS.includes(r.kind) || outbox.has(r.kind + '/' + r.id)) continue; // our unsent edit wins
        applyLocal(r.kind, r.id, r.data, r.deleted); puts.push([r.kind + '/' + r.id, r]); changed = true;
      }
      if (puts.length) await idb.putMany('rec', puts).catch(() => {});
      if (!more) break;
      // Several rows can share one server time, and a page can end in the middle of them, so the next page
      // starts just before the last time seen (re-reading a few rows is harmless).
      from = cursor - 1 > from ? cursor - 1 : cursor;
    }
    since = Math.max(since, cursor); idb.put('meta', 'since', since).catch(() => {});
    return changed;
  }

  function sync() {
    if (syncing) return syncing;
    syncing = (async () => {
      if (!navigator.onLine) { setStatus('offline', 'Offline · saved on this device'); return }
      setStatus('syncing', 'Syncing…');
      try {
        await push(); const changed = await pull();
        status.needsLogin = false; status.lastSync = Date.now();
        setStatus('ok', 'Synced');
        if (changed) emit();
      } catch (e) {
        if (e.code === 401) setStatus('login', 'Sign in to sync');
        else if (!navigator.onLine || e instanceof TypeError) setStatus('offline', 'Offline · saved on this device');
        else setStatus('error', 'Sync problem: ' + e.message);
      }
    })().finally(() => { syncing = null; if (outbox.size && status.state === 'ok') schedule(500) });
    return syncing;
  }

  async function login(passphrase) {
    const prev = ls.get(KEY); ls.set(KEY, passphrase);
    try { await api('GET', '/api/ping'); status.needsLogin = false; await sync(); return true }
    catch (e) { ls.set(KEY, prev); if (e.code === 401) return false; throw e }
  }
  async function forget() {
    ls.set(KEY, null);
    for (const s of ['rec', 'out', 'meta']) await idb.clear(s).catch(() => {});
    for (const k of KINDS) { mem[k].clear(); seen[k].clear() }
    outbox.clear(); since = 0; status.needsLogin = true; emit();
  }
  function exportAll() {
    const out = { app: 'family-trivia', exported: new Date().toISOString() };
    for (const k of KINDS) out[k] = [...mem[k]].map(([id, data]) => ({ id, ...data }));
    return out;
  }

  addEventListener('online', () => sync());
  addEventListener('offline', () => setStatus('offline', 'Offline · saved on this device'));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync() });
  setInterval(() => { if (document.visibilityState === 'visible') sync() }, 60000);

  window.Store = {
    mem, seen, status, load, write, writeMany, remove, sync, login, forget, exportAll,
    get: path => api('GET', path), // signed-in GET, for the family-only question sets
    hasKey: () => !!ls.get(KEY),
    on: fn => listeners.push(fn),
  };
})();
