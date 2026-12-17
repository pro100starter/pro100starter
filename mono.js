'use strict';
/* Імпорт операцій з API Монобанку (особистий токен з api.monobank.ua).
   Токен зберігається лише на цьому пристрої і не синхронізується.
   Обмеження API: виписка — 1 запит на 60 с, максимум 31 доба за запит, до 500 операцій у відповіді. */

const Mono = (() => {
  const KEY = 'hamanets.mono';
  const API = 'https://api.monobank.ua';
  const DAY = 86400;
  const WINDOW = 31 * DAY;
  const gap = () => (typeof window !== 'undefined' && window.__MONO_GAP__) ?? 61000;

  const cfg = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const setCfg = (patch) => { const c = { ...cfg(), ...patch }; localStorage.setItem(KEY, JSON.stringify(c)); return c; };
  const clear = () => localStorage.removeItem(KEY);
  const connected = () => !!cfg().token;

  class MonoError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

  const sleep = (ms, signal) => new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new MonoError('abort', 'Імпорт скасовано.'));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); reject(new MonoError('abort', 'Імпорт скасовано.')); }, { once: true });
  });

  let lastStatementCall = 0;
  async function call(path, { signal, onWait, statement = false } = {}) {
    for (let attempt = 0; attempt < 6; attempt++) {
      if (statement && lastStatementCall) {
        const wait = lastStatementCall + gap() - Date.now();
        if (wait > 0) { onWait?.(Date.now() + wait); await sleep(wait, signal); }
      }
      if (statement) lastStatementCall = Date.now();
      let res;
      try {
        res = await fetch(API + path, { headers: { 'X-Token': cfg().token }, signal, cache: 'no-store' });
      } catch {
        if (signal?.aborted) throw new MonoError('abort', 'Імпорт скасовано.');
        throw new MonoError('offline', 'Немає з\'єднання з Монобанком.');
      }
      if (res.status === 429) {
        // Ліміт запитів: чекаємо хвилину і пробуємо ще раз.
        lastStatementCall = Date.now();
        onWait?.(Date.now() + gap());
        await sleep(gap(), signal);
        lastStatementCall = 0;
        continue;
      }
      if (res.status === 401 || res.status === 403) throw new MonoError('token', 'Монобанк не прийняв токен. Перевір його на api.monobank.ua.');
      if (!res.ok) {
        let m = '';
        try { m = (await res.json()).errorDescription || ''; } catch { /* порожня відповідь */ }
        throw new MonoError('http', `Монобанк відповів помилкою${m ? ': ' + m : ' ' + res.status}.`);
      }
      return res.json();
    }
    throw new MonoError('limit', 'Монобанк обмежив запити. Спробуй за кілька хвилин.');
  }

  const clientInfo = (opts) => call('/personal/client-info', opts);

  // Виписка за вікно (≤31 доба). Якщо прийшло 500 операцій, догортаємо старіші.
  async function statement(accountId, from, to, opts) {
    const all = [];
    let t = to;
    for (let i = 0; i < 20; i++) {
      const items = await call(`/personal/statement/${accountId}/${from}/${t}`, { ...opts, statement: true });
      all.push(...items);
      if (items.length < 500) break;
      t = items[items.length - 1].time - 1;
      if (t <= from) break;
    }
    const seen = new Set();
    return all.filter((it) => !seen.has(it.id) && seen.add(it.id));
  }

  function windows(from, to) {
    const out = [];
    for (let a = from; a < to; a += WINDOW) out.push({ from: a, to: Math.min(to, a + WINDOW - 1) });
    return out;
  }

  /* ---------- категорії за MCC ---------- */
  const MCC = {
    'e-food': [5411, 5412, 5422, 5441, 5451, 5462, 5499, 5300, 5311, 5331, 5399],
    'e-cafe': [5811, 5812, 5813, 5814],
    'e-photo-gear': [5946, 7221, 7333, 7395],
    'e-transport': [4011, 4111, 4112, 4131, 4411, 4457, 4468, 4511, 4582, 4722, 4784, 4789, 5013, 5172, 5511, 5521, 5531, 5532, 5533, 5541, 5542, 5983, 7511, 7512, 7513, 7523, 7531, 7534, 7535, 7538, 7542, 7549, 3000, 3001],
    'e-taxi': [4121],
    'e-home': [4900, 5039, 5200, 5211, 5231, 5251, 5261, 5712, 5713, 5714, 5718, 5719, 5722, 5732, 6513, 7210, 7211, 7216, 7217, 7342, 7349, 1520, 1711, 1731, 1740, 1750, 1761, 1771],
    'e-mobile': [4812, 4813, 4814, 4816, 4821],
    'e-subs': [4899, 5815, 5816, 5817, 5818, 7372, 5734],
    'e-health': [4119, 5047, 5122, 5912, 5975, 5976, 8011, 8021, 8031, 8041, 8042, 8043, 8049, 8050, 8062, 8071, 8099, 7297, 7298],
    'e-clothes': [5137, 5139, 5611, 5621, 5631, 5641, 5651, 5655, 5661, 5681, 5691, 5697, 5698, 5699, 5931, 5948, 5949, 7230, 7251],
    'e-fun': [5733, 5735, 5945, 5940, 5941, 5970, 5971, 5972, 5973, 5994, 5995, 7032, 7033, 7829, 7832, 7841, 7911, 7922, 7929, 7932, 7933, 7941, 7991, 7992, 7993, 7994, 7995, 7996, 7997, 7998, 7999, 4722, 7011],
    'e-gifts': [5947, 5992, 5193, 8398, 8661],
    'e-study': [5942, 5943, 5111, 8211, 8220, 8241, 8244, 8249, 8299, 8351],
    'e-p2p': [4829, 6012, 6050, 6051, 6211, 6529, 6530, 6532, 6533, 6534, 6536, 6537, 6538, 6539, 6540],
  };
  const MCC_INDEX = {};
  for (const [catId, list] of Object.entries(MCC)) for (const m of list) if (!(m in MCC_INDEX)) MCC_INDEX[m] = catId;
  const mccCategory = (mcc) => MCC_INDEX[mcc] || 'e-other';
  const isCash = (mcc) => mcc === 6010 || mcc === 6011;

  const CARD_TYPES = { black: 'Чорна', white: 'Біла', platinum: 'Platinum', iron: 'Iron', fop: 'ФОП', yellow: 'Жовта', eAid: 'єПідтримка', madeInUkraine: 'Зроблено в Україні', rebuilding: 'Відновлення' };
  const cardName = (a) => `${CARD_TYPES[a.type] || 'Картка'}${a.maskedPan?.[0] ? ' ··' + a.maskedPan[0].slice(-4) : ''}`;
  const UAH = 980;

  return { cfg, setCfg, clear, connected, clientInfo, statement, windows, mccCategory, isCash, cardName, MonoError, UAH, DAY };
})();
