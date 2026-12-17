'use strict';
/* Синхронізація Гаманця через приватний GitHub Gist.
   Дані шифруються в браузері (PBKDF2 → AES-GCM 256) до відправки.
   У Gist лежить лише шифротекст; без пароля його не прочитати. */

const Sync = (() => {
  const CFG_KEY = 'hamanets.sync';
  const FILE = 'hamanets.enc.json';
  const DESC = 'Гаманець — зашифровані дані (не видаляти)';
  const API = 'https://api.github.com';
  const ITER = 250000;
  const COLLS = ['tx', 'accounts', 'categories', 'recurring', 'templates'];

  /* ---------- конфіг (лише на цьому пристрої, не синхронізується) ---------- */
  const cfg = () => { try { return JSON.parse(localStorage.getItem(CFG_KEY)) || {}; } catch { return {}; } };
  const setCfg = (patch) => { const c = { ...cfg(), ...patch }; localStorage.setItem(CFG_KEY, JSON.stringify(c)); return c; };
  const clearCfg = () => localStorage.removeItem(CFG_KEY);
  const configured = () => { const c = cfg(); return !!(c.token && c.pass); };

  /* ---------- base64 ---------- */
  function b64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  /* ---------- шифрування ---------- */
  async function key(pass, salt) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function encrypt(obj, pass) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const k = await key(pass, salt);
    const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify(obj))));
    return JSON.stringify({ app: 'hamanets', v: 1, kdf: 'PBKDF2-SHA256', iter: ITER, salt: b64(salt), iv: b64(iv), data: b64(data) });
  }
  async function decrypt(text, pass) {
    const p = JSON.parse(text);
    if (p.app !== 'hamanets') throw new SyncError('format', 'У Gist лежить щось інше, не дані Гаманця.');
    const k = await key(pass, unb64(p.salt));
    try {
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(p.iv) }, k, unb64(p.data));
      return JSON.parse(new TextDecoder().decode(plain));
    } catch {
      throw new SyncError('password', 'Неправильний пароль шифрування.');
    }
  }

  class SyncError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

  /* ---------- GitHub Gist API ---------- */
  async function gh(path, { method = 'GET', body } = {}) {
    let res;
    try {
      res = await fetch(API + path, {
        method,
        headers: { Authorization: `Bearer ${cfg().token}`, Accept: 'application/vnd.github+json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        cache: 'no-store',
      });
    } catch {
      throw new SyncError('offline', 'Немає з\'єднання з GitHub.');
    }
    if (res.status === 401) throw new SyncError('token', 'GitHub не прийняв токен. Перевір його або створи новий.');
    if (res.status === 403 || res.status === 429) throw new SyncError('limit', 'GitHub тимчасово обмежив запити. Спробуй пізніше.');
    if (res.status === 404) throw new SyncError('notfound', 'Gist не знайдено.');
    if (!res.ok) throw new SyncError('http', `GitHub відповів помилкою ${res.status}.`);
    return res.json();
  }
  async function findGist() {
    for (let page = 1; page <= 10; page++) {
      const list = await gh(`/gists?per_page=100&page=${page}`);
      const g = list.find((x) => x.files && x.files[FILE]);
      if (g) return g.id;
      if (list.length < 100) break;
    }
    return null;
  }
  async function readGist(id) {
    const g = await gh(`/gists/${id}`);
    const f = g.files?.[FILE];
    if (!f) throw new SyncError('notfound', 'Gist не містить даних Гаманця.');
    if (f.truncated && f.raw_url) {
      const r = await fetch(f.raw_url, { cache: 'no-store' });
      return r.text();
    }
    return f.content;
  }
  const writeGist = (id, content) => gh(`/gists/${id}`, { method: 'PATCH', body: { files: { [FILE]: { content } } } });
  const createGist = (content) => gh('/gists', { method: 'POST', body: { description: DESC, public: false, files: { [FILE]: { content } } } });

  /* ---------- злиття: перемагає новіший запис, видалення через «надгробки» ---------- */
  function merge(a, b) {
    const deleted = { ...(a.deleted || {}) };
    for (const [id, ts] of Object.entries(b.deleted || {})) deleted[id] = Math.max(deleted[id] || 0, ts);
    const out = { ...a, deleted };
    for (const k of COLLS) {
      const m = new Map();
      for (const r of [...(a[k] || []), ...(b[k] || [])]) {
        const cur = m.get(r.id);
        if (!cur || (r.updatedAt || 0) > (cur.updatedAt || 0)) m.set(r.id, r);
      }
      out[k] = [...m.values()].filter((r) => !(deleted[r.id] >= (r.updatedAt || 0)));
    }
    if ((b.budgetsUpdatedAt || 0) > (a.budgetsUpdatedAt || 0)) {
      out.budgets = b.budgets;
      out.budgetsUpdatedAt = b.budgetsUpdatedAt;
    }
    return out;
  }
  // Порівнюємо лише синхронізовані частини, у стабільному порядку.
  function canon(s) {
    const o = { budgets: s.budgets, budgetsUpdatedAt: s.budgetsUpdatedAt || 0, deleted: Object.fromEntries(Object.entries(s.deleted || {}).sort()) };
    for (const k of COLLS) o[k] = [...(s[k] || [])].sort((x, y) => (x.id < y.id ? -1 : 1));
    return JSON.stringify(o);
  }
  const isFresh = (s) => !(s.tx || []).length;

  /* ---------- основний цикл ---------- */
  // getLocal() → стан; setLocal(стан) зберігає і перемальовує.
  async function run(getLocal, setLocal) {
    const c = cfg();
    if (!c.token || !c.pass) throw new SyncError('config', 'Синхронізацію не налаштовано.');
    let id = c.gistId;
    if (!id) { id = await findGist(); if (id) setCfg({ gistId: id }); }

    let remote = null;
    if (id) {
      try { remote = await decrypt(await readGist(id), c.pass); }
      catch (e) { if (e.code === 'notfound') { id = null; setCfg({ gistId: null }); } else throw e; }
    }
    const local = getLocal();
    // Новий пристрій без операцій: беремо хмару повністю, щоб не задублювати стартові записи.
    const merged = remote ? (isFresh(local) && !c.lastSync ? { ...local, ...remote, settings: local.settings } : merge(local, remote)) : local;

    if (canon(merged) !== canon(local)) setLocal(merged);
    if (!remote || canon(merged) !== canon(remote)) {
      const content = await encrypt(merged, c.pass);
      if (id) await writeGist(id, content);
      else { const g = await createGist(content); setCfg({ gistId: g.id }); }
    }
    setCfg({ lastSync: Date.now() });
    return { created: !id, changed: canon(merged) !== canon(local) };
  }

  return { cfg, setCfg, clearCfg, configured, run, merge, encrypt, decrypt, SyncError, FILE };
})();
