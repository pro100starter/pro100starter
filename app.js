'use strict';
/* Гаманець — особистий трекер витрат і заощаджень.
   Дані зберігаються локально (localStorage) і, за бажанням, синхронізуються
   через зашифрований GitHub Gist (див. sync.js). Суми — в копійках (цілі числа). */

const KEY = 'hamanets.v1';
const OLD_KEY = 'kyshenia.v1';
const CUR = '₴';
const MONTHS = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const MONTHS_GEN = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const MONTHS_LOC = ['січні', 'лютому', 'березні', 'квітні', 'травні', 'червні', 'липні', 'серпні', 'вересні', 'жовтні', 'листопаді', 'грудні'];
const MONTHS_SHORT = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const WEEK = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const PALETTE = ['#FF5A1F', '#111111', '#C9A27E', '#6B8F71', '#3D5A80', '#B5523B', '#E9B44C', '#2A9D8F', '#8C8170', '#D17A22', '#5C6B73', '#A44A3F', '#4F6D7A', '#9C6644'];
const ACC_TYPES = { card: 'Картка', jar: 'Банка', cash: 'Готівка' };
const TX_TYPES = { expense: 'Витрата', income: 'Дохід', transfer: 'Переказ' };
const FREQ = { week: 'щотижня', month: 'щомісяця', year: 'щороку' };
const COLLS = ['tx', 'accounts', 'categories', 'recurring', 'templates'];

/* ---------- утиліти ---------- */
const $ = (s, r = document) => r.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);
const now = () => Date.now();
const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => isoDate(new Date());
const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
function weekStartOf(d) { const x = parseDate(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return isoDate(x); }
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function money(k, { sign = false, short = false } = {}) {
  const neg = k < 0;
  const a = Math.abs(k);
  const frac = !short && a % 100 ? 2 : 0;
  const s = (a / 100).toLocaleString('uk-UA', { minimumFractionDigits: frac, maximumFractionDigits: frac });
  return (neg ? '−' : sign && k > 0 ? '+' : '') + s + '\u00a0' + CUR;
}
function parseAmount(str, { allowNegative = false } = {}) {
  const clean = String(str ?? '').replace(/[\s\u00a0]/g, '').replace(',', '.').replace('−', '-');
  const n = parseFloat(clean);
  if (!isFinite(n)) return 0;
  if (!allowNegative && n <= 0) return 0;
  return Math.round(n * 100);
}
const amountInput = (k) => (k ? String(k / 100).replace('.', ',') : '');

function shiftMonth(m, d) {
  const [y, mo] = m.split('-').map(Number);
  const dt = new Date(y, mo - 1 + d, 1);
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}`;
}
const monthIdx = (m) => Number(m.slice(5)) - 1;
const daysInMonth = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo, 0).getDate(); };
function advance(date, freq, day) {
  const d = parseDate(date);
  if (freq === 'week') { d.setDate(d.getDate() + 7); return isoDate(d); }
  const m = d.getMonth() + (freq === 'year' ? 12 : 1);
  const last = new Date(d.getFullYear(), m + 1, 0).getDate();
  return isoDate(new Date(d.getFullYear(), m, Math.min(day || d.getDate(), last)));
}
function dayLabel(d) {
  if (d === today()) return 'Сьогодні';
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (d === isoDate(y)) return 'Вчора';
  const t = new Date(); t.setDate(t.getDate() + 1);
  if (d === isoDate(t)) return 'Завтра';
  const dt = parseDate(d);
  const yr = dt.getFullYear() !== new Date().getFullYear() ? ' ' + dt.getFullYear() : '';
  return `${dt.getDate()} ${MONTHS_GEN[dt.getMonth()]}${yr}, ${WEEK[dt.getDay()]}`;
}
function textOn(hex) {
  const n = parseInt(hex.slice(1), 16);
  const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.6 ? '#111111' : '#EFE6D8';
}
const mono = (name) => {
  const w = String(name).trim().split(/\s+/);
  return (w.length > 1 ? w[0][0] + w[1][0] : w[0].slice(0, 2)).toUpperCase();
};
const timeAgo = (ts) => {
  if (!ts) return 'ще не було';
  const s = Math.round((now() - ts) / 1000);
  if (s < 60) return 'щойно';
  if (s < 3600) return `${Math.round(s / 60)} хв тому`;
  const d = new Date(ts);
  return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]} о ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/* ---------- стан ---------- */
function defaults() {
  // Стартові id фіксовані, щоб на різних пристроях вони збігалися під час синхронізації.
  const c = (id, name, kind, color) => ({ id, name, kind, color, updatedAt: 0 });
  const sub = (id, name, parentId, color) => ({ id, name, kind: 'expense', color, parentId, updatedAt: 0 });
  return {
    version: 2,
    accounts: [
      { id: 'card', name: 'Картка Монобанку', type: 'card', initial: 0, updatedAt: 0 },
      { id: 'jar', name: 'Банка', type: 'jar', initial: 0, goal: 0, updatedAt: 0 },
      { id: 'cash', name: 'Готівка', type: 'cash', initial: 0, updatedAt: 0 },
    ],
    categories: [
      c('e-food', 'Продукти', 'expense', '#6B8F71'),
      c('e-cafe', 'Кафе й ресторани', 'expense', '#FF5A1F'),
      c('e-transport', 'Транспорт', 'expense', '#3D5A80'),
      c('e-taxi', 'Таксі', 'expense', '#E9B44C'),
      c('e-home', 'Дім і комуналка', 'expense', '#9C6644'),
      c('e-mobile', 'Зв\'язок та інтернет', 'expense', '#4F6D7A'),
      c('e-subs', 'Підписки', 'expense', '#111111'),
      sub('e-subs-ai', 'ШІ-сервіси', 'e-subs', '#111111'),
      c('e-health', 'Здоров\'я', 'expense', '#2A9D8F'),
      c('e-clothes', 'Одяг', 'expense', '#B5523B'),
      c('e-fun', 'Розваги', 'expense', '#D17A22'),
      c('e-gifts', 'Подарунки', 'expense', '#A44A3F'),
      c('e-study', 'Навчання', 'expense', '#5C6B73'),
      c('e-p2p', 'Перекази людям', 'expense', '#C9A27E'),
      c('e-photo', 'Фото й відео', 'expense', '#264653'),
      sub('e-photo-gear', 'Обладнання', 'e-photo', '#264653'),
      sub('e-photo-soft', 'Софт і сервіси', 'e-photo', '#3E6474'),
      sub('e-photo-shoot', 'Зйомки й поїздки', 'e-photo', '#5A8090'),
      c('e-other', 'Інше', 'expense', '#8C8170'),
      c('i-salary', 'Зарплата', 'income', '#6B8F71'),
      c('i-freelance', 'Фриланс', 'income', '#FF5A1F'),
      c('i-cashback', 'Кешбек', 'income', '#E9B44C'),
      c('i-gift', 'Подарунок', 'income', '#A44A3F'),
      c('i-p2p', 'Перекази від людей', 'income', '#3D5A80'),
      c('i-other', 'Інше', 'income', '#8C8170'),
    ],
    tx: [], // {id, type, amount, accountId, toAccountId?, categoryId?, note, date, createdAt, updatedAt, source:'manual'|'recurring'|'template'|'mono', externalId?, ruleId?}
    recurring: [], // {id, type, amount, accountId, toAccountId?, categoryId?, note, freq, day, nextDate, auto, updatedAt}
    templates: [], // {id, type, amount, accountId, toAccountId?, categoryId?, note, updatedAt}
    budgets: { total: 0 },
    budgetsUpdatedAt: 0,
    deleted: {}, // id -> час видалення (для синхронізації)
    settings: { lastAccount: 'card' },
  };
}
function normalize(d) {
  const base = defaults();
  const s = { ...base, ...d, version: 2 };
  for (const k of COLLS) s[k] = Array.isArray(d[k]) ? d[k] : base[k];
  s.budgets = { ...base.budgets, ...(d.budgets || {}) };
  s.settings = { ...base.settings, ...(d.settings || {}) };
  s.deleted = d.deleted || {};
  delete s.settings.monoToken;
  // Нові стартові категорії з'являються і в старих даних (якщо їх не видаляли).
  for (const c of base.categories) if (!s.categories.some((x) => x.id === c.id) && !s.deleted[c.id]) s.categories.push(c);
  for (const t of s.tx) {
    if (t.source === 'mono' && t.place === undefined && !t.edited) {
      const [pl, ...rest] = String(t.note || '').split(' · ');
      t.place = pl; t.note = rest.join(' · ');
    }
    // ШІ-сервіси, які раніше потрапили в «Підписки», переносимо в нову підкатегорію (крім виправлених тобою).
    if (t.categoryId === 'e-subs' && ['mono', 'p24', 'sms'].includes(t.source) && !(t.edited && !t.merged)
      && s.categories.some((c) => c.id === 'e-subs-ai') && Brands.isAI(t.place || t.note)) { t.categoryId = 'e-subs-ai'; t.updatedAt = Date.now(); }
  }
  return s;
}
function load() {
  try {
    const raw = localStorage.getItem(KEY) || localStorage.getItem(OLD_KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch (e) { console.error(e); }
  return defaults();
}
let S = load();
function persist() { localStorage.setItem(KEY, JSON.stringify(S)); }
function save() { persist(); scheduleSync(); }

// Усі зміни записів ідуть через ці функції: вони ставлять мітки часу для синхронізації.
function upsert(coll, rec) {
  rec.updatedAt = now();
  const arr = S[coll];
  const i = arr.findIndex((x) => x.id === rec.id);
  if (i >= 0) arr[i] = rec; else arr.push(rec);
  delete S.deleted[rec.id];
  return rec;
}
function removeRec(coll, id) {
  const rec = S[coll].find((x) => x.id === id);
  S[coll] = S[coll].filter((x) => x.id !== id);
  S.deleted[id] = now();
  return rec;
}
const touchBudgets = () => { S.budgetsUpdatedAt = now(); };

const ui = {
  view: 'home',
  month: today().slice(0, 7),
  year: new Date().getFullYear(),
  statsMode: 'month',
  week: weekStartOf(today()),
  range: { preset: '90d' },
  filter: { q: '', type: 'all', account: 'all', category: 'all', tag: 'all' },
  undo: null,
  sync: { state: 'idle', msg: '' },
};

const acc = (id) => S.accounts.find((a) => a.id === id);
const cat = (id) => S.categories.find((c) => c.id === id);
const activeAccounts = () => S.accounts.filter((a) => !a.archived);
const catsOf = (kind) => S.categories.filter((c) => c.kind === kind && !c.archived);
const parentOf = (c) => (c?.parentId ? cat(c.parentId) || null : null);
const topOf = (id) => { const c = cat(id); return parentOf(c) || c; };
const topId = (id) => topOf(id)?.id || id;
const childrenOf = (id) => S.categories.filter((c) => c.parentId === id && !c.archived);
const topCatsOf = (kind) => catsOf(kind).filter((c) => !parentOf(c) || parentOf(c).archived);
const catPath = (id) => { const c = cat(id); if (!c) return 'Без категорії'; const p = parentOf(c); return p ? `${p.name} › ${c.name}` : c.name; };
const inCat = (catId, filterId) => catId === filterId || cat(catId)?.parentId === filterId;
const normTags = (v) => [...new Set(String(v || '').split(/[,#]/).map((x) => x.trim().toLowerCase().replace(/\s+/g, '-')).filter(Boolean))].slice(0, 8);
function tagStats() {
  const m = {};
  for (const t of S.tx) for (const g of t.tags || []) m[g] = (m[g] || 0) + 1;
  return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([g]) => g);
}

function balance(id) {
  let b = acc(id)?.initial || 0;
  for (const t of S.tx) {
    if (t.type === 'expense' && t.accountId === id) b -= t.amount;
    else if (t.type === 'income' && t.accountId === id) b += t.amount;
    else if (t.type === 'transfer') {
      if (t.accountId === id) b -= t.amount;
      if (t.toAccountId === id) b += t.amount;
    }
  }
  return b;
}
const isJar = (id) => acc(id)?.type === 'jar';
function savedDelta(t) {
  if (t.type !== 'transfer') return 0;
  if (isJar(t.toAccountId) && !isJar(t.accountId)) return t.amount;
  if (isJar(t.accountId) && !isJar(t.toAccountId)) return -t.amount;
  return 0;
}
const periodStats = (prefix) => statsWhere((t) => t.date.startsWith(prefix));
function statsWhere(pred) {
  let exp = 0, inc = 0, saved = 0, cash = 0, count = 0;
  const byCat = {};
  const byTop = {};
  const byTag = {};
  const byDay = {};
  for (const t of S.tx) {
    if (!pred(t)) continue;
    count++;
    if (t.type === 'expense') {
      exp += t.amount;
      byCat[t.categoryId] = (byCat[t.categoryId] || 0) + t.amount;
      const tp = topId(t.categoryId);
      byTop[tp] = (byTop[tp] || 0) + t.amount;
      for (const g of t.tags || []) byTag[g] = (byTag[g] || 0) + t.amount;
      byDay[t.date] = (byDay[t.date] || 0) + t.amount;
    } else if (t.type === 'income') inc += t.amount;
    else {
      saved += savedDelta(t);
      if (acc(t.toAccountId)?.type === 'cash' && acc(t.accountId)?.type !== 'cash') cash += t.amount;
    }
  }
  return { exp, inc, saved, cash, count, byCat, byTop, byTag, byDay };
}
const monthStats = periodStats;
const sortTx = (list) => [...list].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || 0) - (a.createdAt || 0)));

/* ---------- регулярні платежі ---------- */
function txFromRule(r, date) {
  return {
    id: `${r.id}-${date}`, // однаковий id на всіх пристроях: синхронізація не створить дублів
    type: r.type, amount: r.amount, accountId: r.accountId, toAccountId: r.toAccountId, categoryId: r.categoryId,
    note: r.note || '', date, createdAt: now(), source: 'recurring', ruleId: r.id,
  };
}
function processRecurring() {
  const t = today();
  let changed = false;
  for (const r of S.recurring) {
    let guard = 0;
    while (r.auto && r.nextDate <= t && guard++ < 120) {
      const tx = txFromRule(r, r.nextDate);
      if (!S.tx.some((x) => x.id === tx.id) && !S.deleted[tx.id]) upsert('tx', tx);
      r.nextDate = advance(r.nextDate, r.freq, r.day);
      r.updatedAt = now();
      changed = true;
    }
  }
  if (changed) save();
}
const dueRules = () => S.recurring.filter((r) => !r.auto && r.nextDate <= today()).sort((a, b) => (a.nextDate < b.nextDate ? -1 : 1));
function ruleTitle(r) {
  if (r.place) return r.place;
  if (r.note) return r.note;
  if (r.type === 'transfer') return txTitle(r);
  return cat(r.categoryId)?.name || 'Платіж';
}
function freqLabel(r) {
  const d = parseDate(r.nextDate);
  if (r.freq === 'week') return `щотижня, ${WEEK[d.getDay()]}`;
  if (r.freq === 'year') return `щороку, ${r.day} ${MONTHS_GEN[d.getMonth()]}`;
  return `щомісяця, ${r.day} числа`;
}

/* ---------- шаблони й підказки ---------- */
const tplName = (tp) => tp.place || tp.note || (tp.type === 'transfer' ? txTitle(tp) : cat(tp.categoryId)?.name) || 'Шаблон';
const noteStats = () => fieldStats('note');
function fieldStats(field) {
  const m = new Map();
  for (const t of sortTx(S.tx)) {
    const n = (t[field] || '').trim();
    if (!n || t.type === 'transfer') continue;
    const k = n.toLowerCase();
    const cur = m.get(k);
    if (cur) cur.count++;
    else m.set(k, { note: n, count: 1, last: t });
  }
  return [...m.values()].sort((a, b) => b.count - a.count);
}

/* ---------- іконки ---------- */
const I = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  chart: '<path d="M3 3v18h18"/><path d="M8 16v-4M13 16V8M18 16v-7"/>',
  jar: '<path d="M8 3h8M9 3v3a5 5 0 0 0-4 5v7a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3v-7a5 5 0 0 0-4-5V3"/><path d="M9 14h6"/>',
  gear: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="M15 18l-6-6 6-6"/>',
  right: '<path d="M9 18l6-6-6-6"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  cloud: '<path d="M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
};
const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]}</svg>`;

/* ---------- значки категорій і рахунків ---------- */
// Власні лінійні значки 24×24 (stroke), у стилі решти інтерфейсу.
const CI = {
  cart: '<path d="M3 4h2l2.4 10.2a1.5 1.5 0 0 0 1.5 1.1h8.6a1.5 1.5 0 0 0 1.4-1.1L21 8H6.2"/><circle cx="9.5" cy="19.5" r="1.5"/><circle cx="17" cy="19.5" r="1.5"/>',
  cup: '<path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17"/><path d="M8 3v3M12 3v3"/>',
  bus: '<rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16M8 18v3M16 18v3"/><circle cx="8" cy="14.5" r=".8"/><circle cx="16" cy="14.5" r=".8"/>',
  car: '<path d="M5 16V11l2-5h10l2 5v5"/><path d="M3 11h18v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><circle cx="7.5" cy="14" r=".8"/><circle cx="16.5" cy="14" r=".8"/><path d="M6 17v2M18 17v2"/>',
  house: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
  play: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9.5v5l4.5-2.5z"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/><path d="M8 12h2l1-2 2 4 1-2h2"/>',
  shirt: '<path d="M8 3l-5 3 2 4 2-1v12h10V9l2 1 2-4-5-3a4 4 0 0 1-8 0z"/>',
  ticket: '<path d="M3 8a2 2 0 0 0 0 4v0a2 2 0 0 0 0 4v1a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-1a2 2 0 0 1 0-4 2 2 0 0 1 0-4V7a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1z" transform="translate(0 0)"/><path d="M15 6v12" stroke-dasharray="2 2"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12"/><path d="M12 8C10 4 6.5 4 6.5 6.2S9 8 12 8zM12 8c2-4 5.5-4 5.5-1.8S15 8 12 8z"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z"/><path d="M4 20a2 2 0 0 0 2 2h13v-4"/><path d="M9 7h6"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 20a6.5 6.5 0 0 0-2.5-5.2"/>',
  camera: '<path d="M3 8a2 2 0 0 1 2-2h2.5L9 4h6l1.5 2H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="4"/>',
  lens: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/><path d="M12 3v5.5M20.5 9.5l-5.2 1.5M17.5 19l-3-4.5M6.5 19l3-4.5M3.5 9.5l5.2 1.5"/>',
  laptop: '<rect x="4" y="4" width="16" height="11" rx="2"/><path d="M2 19h20"/>',
  pin: '<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  dots: '<circle cx="5.5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18.5" cy="12" r="1.5"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
  percent: '<path d="M19 5L5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
  coins: '<ellipse cx="9" cy="7" rx="6" ry="3"/><path d="M3 7v5c0 1.7 2.7 3 6 3s6-1.3 6-3V7"/><path d="M9 15v2c0 1.7 2.7 3 6 3s6-1.3 6-3v-5c0-1.7-2.7-3-6-3"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6 15h4"/>',
  jar: '<path d="M7 3h10M8 3v2.5C5.6 6.5 5 8 5 10v8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3v-8c0-2-.6-3.5-3-4.5V3"/><path d="M9.5 13.5h5"/>',
  cash: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9.5v5M18 9.5v5"/>',
  plane: '<path d="M10.5 13.5L3 11l1.5-1.5 8 .5 4.5-4.5a2 2 0 0 1 3 3L15.5 13l.5 8-1.5 1.5-2.5-7.5-3 3V20l-1.5 1.5-1-3.5-3.5-1L4 15.5h2l3-3"/>',
  fuel: '<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M4 10h10"/><path d="M14 8h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V9l-3-3"/>',
  paw: '<circle cx="5.5" cy="11" r="1.8"/><circle cx="9" cy="6.5" r="1.8"/><circle cx="15" cy="6.5" r="1.8"/><circle cx="18.5" cy="11" r="1.8"/><path d="M12 12c-3 0-5.5 4-5.5 6a2.5 2.5 0 0 0 3.5 2.2c1.3-.6 2.7-.6 4 0A2.5 2.5 0 0 0 17.5 18c0-2-2.5-6-5.5-6z"/>',
  baby: '<circle cx="12" cy="12" r="9"/><path d="M9 10h.01M15 10h.01"/><path d="M9.5 15a3.5 3.5 0 0 0 5 0"/><path d="M12 3a3 3 0 0 0 3 3"/>',
  dumbbell: '<path d="M6 7v10M18 7v10M3 9.5v5M21 9.5v5M6 12h12"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  film: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 8h4M3 16h4M17 8h4M17 16h4M3 12h18"/>',
  wrench: '<path d="M14.5 6.5a4.5 4.5 0 0 0 5.8 5.8L13 19.6a2.1 2.1 0 0 1-3-3l7.3-7.3"/><path d="M14.5 6.5L17 4l3 3-2.5 2.5" /><path d="M4 20l3.5-3.5"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
  piggy: '<path d="M19 10.5c0-3.6-3.6-6-8-6s-8 2.4-8 6c0 2 1 3.7 2.7 4.8L5 19h3l.8-2.2a11 11 0 0 0 4.4 0L14 19h3l-.5-3.4c1.3-.8 2.2-1.9 2.5-3.1h1.5v-3h-1.5"/><path d="M15 8.5h.01M8 6.5c1-.4 2.2-.5 3.5-.3"/>',
  sofa: '<path d="M4 11V8a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v3"/><path d="M2 13a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z"/><path d="M5 19v2M19 19v2"/>',
  wifi: '<path d="M2 9a15 15 0 0 1 20 0M5.5 12.5a10 10 0 0 1 13 0M9 16a5 5 0 0 1 6 0"/><circle cx="12" cy="19.5" r=".8"/>',
  zap: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  drop: '<path d="M12 3s-6 6.5-6 11a6 6 0 0 0 12 0c0-4.5-6-11-6-11z"/>',
  leaf: '<path d="M5 19c0-9 6-14 15-14 0 9-5 15-14 15"/><path d="M5 19l8-8"/>',
  wine: '<path d="M8 3h8l-.5 5a3.5 3.5 0 0 1-7 0z"/><path d="M12 11.5V20M8 21h8"/>',
  pill: '<rect x="3" y="8.5" width="18" height="7" rx="3.5" transform="rotate(-45 12 12)"/><path d="M9.5 9.5l5 5"/>',
  scissors: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><path d="M8 7.5L20 18M8 16.5L20 6"/>',
  tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9z"/>',
  bank: '<path d="M3 10l9-6 9 6M5 10v8M10 10v8M14 10v8M19 10v8M3 21h18"/>',
  shield: '<path d="M12 3l8 3v6c0 4.5-3.5 8-8 9-4.5-1-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  'jar-in': '<path d="M7 3h10M8 3v2.5C5.6 6.5 5 8 5 10v8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3v-8c0-2-.6-3.5-3-4.5V3"/><path d="M12 9.5v6.5M9.3 13.3l2.7 2.7 2.7-2.7"/>',
  'jar-out': '<path d="M7 3h10M8 3v2.5C5.6 6.5 5 8 5 10v8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3v-8c0-2-.6-3.5-3-4.5V3"/><path d="M12 16.5V10M9.3 12.7L12 10l2.7 2.7"/>',
  'cash-out': '<path d="M3 4h18"/><path d="M7 4v10.5h10V4"/><circle cx="12" cy="9.3" r="2"/><path d="M12 17v4.5M9.8 19.3l2.2 2.2 2.2-2.2"/>',
  'cash-in': '<rect x="2.5" y="9" width="19" height="12" rx="2.5"/><path d="M2.5 13.5h19M6.5 17.5h3"/><path d="M12 2v5M9.5 4.5L12 7l2.5-2.5"/>',
  swap: '<path d="M4 8h15M15 4l4 4-4 4"/><path d="M20 16H5M9 12l-4 4 4 4"/>',
  game: '<path d="M7 7h10a4 4 0 0 1 4 4v3.5a2.5 2.5 0 0 1-4.6 1.4L15 14H9l-1.4 1.9A2.5 2.5 0 0 1 3 14.5V11a4 4 0 0 1 4-4z"/><path d="M8 9.5v3M6.5 11h3M15.5 10h.01M17.5 12h.01"/>',
  bag: '<path d="M5 8h14l-1 13H6z"/><path d="M9 10V6a3 3 0 0 1 6 0v4"/>',
  child: '<circle cx="12" cy="5" r="2.5"/><path d="M8 21v-6l-2-3 3-3h6l3 3-2 3v6M12 15v6"/>',
};
const ICON_NAMES = Object.keys(CI);
const DEFAULT_ICON = {
  'e-food': 'cart', 'e-cafe': 'cup', 'e-transport': 'bus', 'e-taxi': 'car', 'e-home': 'house', 'e-mobile': 'phone',
  'e-subs': 'play', 'e-subs-ai': 'sparkle', 'e-health': 'heart', 'e-clothes': 'shirt', 'e-fun': 'ticket', 'e-gifts': 'gift', 'e-study': 'book',
  'e-p2p': 'users', 'e-photo': 'camera', 'e-photo-gear': 'lens', 'e-photo-soft': 'laptop', 'e-photo-shoot': 'pin', 'e-other': 'dots',
  'i-salary': 'briefcase', 'i-freelance': 'laptop', 'i-cashback': 'percent', 'i-gift': 'gift', 'i-p2p': 'users', 'i-other': 'coins',
};
// Підказка значка для нової категорії за назвою.
const ICON_WORDS = [
  [/подорож|відпуст|авіа|квитк/i, 'plane'], [/пальн|бензин|азс|заправ/i, 'fuel'], [/кіт|пес|собак|тварин|ветерин/i, 'paw'],
  [/діт|дитин|малюк/i, 'child'], [/спорт|зал|фітнес|трену/i, 'dumbbell'], [/музик|концерт/i, 'music'], [/кіно|фільм|серіал/i, 'film'],
  [/ремонт|майстер|сервіс авто/i, 'wrench'], [/краса|косметик|догляд/i, 'sparkle'], [/заощадж|накопич|скарбничк/i, 'piggy'],
  [/меблі|інтерʼєр|інтер'єр/i, 'sofa'], [/інтернет|wifi/i, 'wifi'], [/світло|електр|комунал/i, 'zap'], [/вода/i, 'drop'],
  [/рослин|сад|квіт/i, 'leaf'], [/алко|вино|пиво|бар/i, 'wine'], [/ліки|аптек/i, 'pill'], [/стрижк|перукар|барбер/i, 'scissors'],
  [/гр[аи]|ігри|playstation|steam/i, 'game'], [/страху/i, 'shield'], [/кредит|банк|комісі/i, 'bank'], [/покупк|шопінг|маркетплейс/i, 'bag'],
  [/продукт|їжа/i, 'cart'], [/кав|каф|ресторан/i, 'cup'], [/транспорт/i, 'bus'], [/таксі|авто|машин/i, 'car'], [/житло|оренд|дім/i, 'house'],
  [/звʼязок|зв'язок|телефон|мобільн/i, 'phone'], [/підписк/i, 'play'], [/здоровʼя|здоров'я|лікар/i, 'heart'], [/одяг|взутт/i, 'shirt'],
  [/розваг/i, 'ticket'], [/подарун/i, 'gift'], [/навчан|курс|книг/i, 'book'], [/фото|камер|відео/i, 'camera'],
  [/зарплат|робот/i, 'briefcase'], [/фриланс|проєкт|проект/i, 'laptop'], [/кешбек|відсот/i, 'percent'],
];
const guessIcon = (name) => ICON_WORDS.find(([re]) => re.test(name))?.[1] || null;
const catIcon = (c) => (c && (c.icon || DEFAULT_ICON[c.id] || DEFAULT_ICON[c.parentId])) || null;
const svgIcon = (n) => `<svg class="ic ci" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CI[n]}</svg>`;
function catTile(c, cls = '') {
  const color = c?.color || '#8C8170';
  const ic = catIcon(c);
  if (!ic || !CI[ic]) return tile(c?.name || '?', color, cls);
  return `<span class="tile ${cls}" style="--c:${color};--t:${textOn(color)}">${svgIcon(ic)}</span>`;
}

/* ---------- спільні шматки розмітки ---------- */
function tile(name, color, cls = '') {
  return `<span class="tile ${cls}" style="--c:${color};--t:${textOn(color)}">${esc(mono(name))}</span>`;
}
function accTile(a) {
  const color = { card: '#111111', jar: '#FF5A1F', cash: '#6B8F71' }[a.type] || '#8C8170';
  const ic = { card: 'card', jar: 'jar', cash: 'cash' }[a.type];
  return ic ? `<span class="tile" style="--c:${color};--t:${textOn(color)}">${svgIcon(ic)}</span>` : tile(a.name, color);
}
const logosOn = () => localStorage.getItem('hamanets.logos') !== 'off';
// Монограма з назви місця: «Google *YouTube» → «GY», «Сільпо» → «СІ».
const placeMono = (p) => mono(String(p).replace(/['’ʼ`]/g, '').replace(/[^\p{L}\p{N}\s]+/gu, ' ').trim() || '?');
function txTile(t, cls = '') {
  if (t.type === 'transfer') { const k = transferKind(t); return `<span class="tile tile-transfer ${k.cls} ${cls}">${svgIcon(k.ic)}</span>`; }
  const c = cat(t.categoryId);
  const color = c?.color || '#8C8170';
  const place = t.place || '';
  const domain = logosOn() && Brands.domainFor(place || t.note);
  if (domain) {
    return `<span class="tile tile-logo ${cls}" style="--c:${color};--t:${textOn(color)}" title="${esc(domain)}">${esc(catIcon(c) ? '' : place ? placeMono(place) : mono(c?.name || '?'))}${catIcon(c) && CI[catIcon(c)] ? svgIcon(catIcon(c)) : ''}<img class="logo" src="${Brands.iconUrl(domain)}" alt="" loading="lazy" referrerpolicy="no-referrer"><i class="tile-dot"></i></span>`;
  }
  return catTile(c, cls);
}
// Логотип не завантажився або сервіс віддав заглушку (16px) → лишається монограма.
document.addEventListener('load', (e) => { const img = e.target; if (img.classList?.contains('logo')) { if (img.naturalWidth < 24) img.remove(); else img.parentElement.classList.add('has-logo'); } }, true);
document.addEventListener('error', (e) => { if (e.target.classList?.contains('logo')) e.target.remove(); }, true);
// Вид переказу: від нього залежать назва рядка і значок.
function transferKind(t) {
  const from = acc(t.accountId)?.type, to = acc(t.toAccountId)?.type;
  if (to === 'cash' && from !== 'cash') return { title: 'Зняття готівки', ic: 'cash-out', cls: 'tr-cash' };
  if (from === 'cash' && to !== 'cash') return to === 'jar' ? { title: 'Поповнення банки', ic: 'jar-in', cls: 'tr-jar' } : { title: 'Внесення готівки', ic: 'cash-in', cls: 'tr-cash' };
  if (to === 'jar' && from !== 'jar') return { title: 'Поповнення банки', ic: 'jar-in', cls: 'tr-jar' };
  if (from === 'jar' && to !== 'jar') return { title: 'Зняття з банки', ic: 'jar-out', cls: 'tr-jarout' };
  return { title: 'Переказ між рахунками', ic: 'swap', cls: '' };
}
function txTitle(t) {
  if (t.type === 'transfer') return transferKind(t).title;
  return cat(t.categoryId)?.name || 'Без категорії';
}
// Заголовок рядка: де витратив (якщо відомо), інакше категорія.
const rowTitle = (t) => (t.type !== 'transfer' && t.place ? t.place : txTitle(t));
function txSub(t) {
  const parts = [];
  if (t.type === 'transfer') parts.push(`${acc(t.accountId)?.name || '?'} → ${acc(t.toAccountId)?.name || '?'}`);
  else if (t.place) parts.push(catPath(t.categoryId));
  else if (parentOf(cat(t.categoryId))) parts.push(parentOf(cat(t.categoryId)).name);
  if (t.note) parts.push(t.note);
  if (t.tags?.length) parts.push(t.tags.map((g) => '#' + g).join(' '));
  if (t.type !== 'transfer') parts.push(acc(t.accountId)?.name || '?');
  return parts.map(esc).join(' · ');
}
const txAmount = (t) => (t.type === 'expense' ? money(-t.amount) : t.type === 'income' ? money(t.amount, { sign: true }) : money(t.amount));
const amtCls = (t) => (t.type === 'income' ? 'pos' : t.type === 'transfer' ? 'neutral' : '');
function txRow(t) {
  return `<button class="tx" data-action="edit-tx" data-id="${t.id}">
    ${txTile(t)}
    <span class="tx-main"><span class="tx-title">${esc(rowTitle(t))}${t.ruleId ? ` ${icon('repeat', 'ic-inline')}` : ''}</span><span class="tx-sub">${txSub(t)}</span></span>
    <span class="tx-amt ${amtCls(t)}">${txAmount(t)}</span>
  </button>`;
}
function txGroups(list) {
  if (!list.length) return '';
  const groups = [];
  for (const t of sortTx(list)) {
    let g = groups[groups.length - 1];
    if (!g || g.date !== t.date) { g = { date: t.date, items: [], total: 0 }; groups.push(g); }
    g.items.push(t);
    if (t.type === 'expense') g.total += t.amount;
  }
  return groups.map((g) => `<section class="day">
    <header class="day-head"><span>${dayLabel(g.date)}</span>${g.total ? `<span>${money(-g.total)}</span>` : ''}</header>
    <div class="card list">${g.items.map(txRow).join('')}</div>
  </section>`).join('');
}
function periodSwitch(word, sub, action, isNow) {
  return `<div class="month">
    <button class="icon-btn" data-action="${action}" data-d="-1" aria-label="Назад">${icon('left')}</button>
    <button class="month-name" data-action="${action}-now" ${isNow ? 'disabled' : ''}>
      <span class="month-word">${word}</span>${sub ? `<span class="month-year">${sub}</span>` : ''}
    </button>
    <button class="icon-btn" data-action="${action}" data-d="1" aria-label="Вперед">${icon('right')}</button>
  </div>`;
}
const monthSwitch = () => periodSwitch(MONTHS[monthIdx(ui.month)], ui.month.slice(0, 4), 'month', ui.month === today().slice(0, 7));
const yearSwitch = () => periodSwitch(String(ui.year), '', 'year', ui.year === new Date().getFullYear());
function progress(value, limit, { inverse = false } = {}) {
  const pct = limit ? Math.max(0, Math.min(100, Math.round((value / limit) * 100))) : 0;
  const over = !inverse && limit && value > limit;
  return `<div class="bar ${over ? 'over' : ''} ${inverse ? 'goal' : ''}"><i style="width:${pct}%"></i></div>`;
}
const empty = (title, text, action = '') => `<div class="empty"><p class="empty-title">${title}</p><p>${text}</p>${action}</div>`;
// Розбивка верхньої категорії на підкатегорії (byCat — суми за точними категоріями).
function subRows(id, byCat, render) {
  const kids = S.categories.filter((c) => c.parentId === id && byCat[c.id]);
  if (!kids.length) return '';
  const rows = kids.map((c) => [c.id, c.name, byCat[c.id]]);
  if (byCat[id]) rows.push([id, 'без підкатегорії', byCat[id]]);
  return rows.sort((a, b) => b[2] - a[2]).map(render).join('');
}
function catBars(entries, total, maxV, byCat = null) {
  return `<div class="card pad cats">${entries.map(([id, v]) => {
    const c = cat(id) || { name: '?', color: '#8C8170' };
    return `<div class="cat-row">${catTile(c, 'sm')}<div class="cat-body"><div class="cat-line"><span>${esc(c.name)}</span><b>${money(v, { short: true })}${total ? ` <em>${Math.round((v / total) * 100)}%</em>` : ''}</b></div>
      <div class="bar thin"><i style="width:${Math.round((v / maxV) * 100)}%;background:${c.color}"></i></div>
      ${byCat ? subRows(id, byCat, ([, name, sv]) => `<div class="cat-line sub"><span>${esc(name)}</span><b>${money(sv, { short: true })}</b></div>`) : ''}</div></div>`;
  }).join('')}</div>`;
}
function tagCard(byTag, clickable) {
  const list = Object.entries(byTag).sort((a, b) => b[1] - a[1]);
  if (!list.length) return '';
  return `<header class="sec-head"><h2>Теги</h2><span class="muted small">витрати з тегом</span></header>
    <div class="card list">${list.map(([g, v]) => `<${clickable ? `button data-action="tag-tx" data-tag="${esc(g)}"` : 'div'} class="tx"><span class="tile tile-tag">#</span><span class="tx-main"><span class="tx-title">#${esc(g)}</span></span><span class="tx-amt">${money(v, { short: true })}</span></${clickable ? 'button' : 'div'}>`).join('')}</div>`;
}

/* ---------- тиждень і аналітика за період ---------- */
const WD_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
const WD_LOC = ['у понеділок', 'у вівторок', 'у середу', 'у четвер', 'у пʼятницю', 'у суботу', 'у неділю'];
const addDays = (d, n) => { const x = parseDate(d); x.setDate(x.getDate() + n); return isoDate(x); };
const wdIdx = (d) => (parseDate(d).getDay() + 6) % 7; // 0 = понеділок
const weekStart = weekStartOf;
const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86400000) + 1;
function rangeLabel(from, to) {
  const a = parseDate(from), b = parseDate(to);
  if (a.getFullYear() !== b.getFullYear()) return `${a.getDate()} ${MONTHS_SHORT[a.getMonth()]} ${a.getFullYear()} – ${b.getDate()} ${MONTHS_SHORT[b.getMonth()]} ${b.getFullYear()}`;
  if (a.getMonth() !== b.getMonth()) return `${a.getDate()} ${MONTHS_SHORT[a.getMonth()]} – ${b.getDate()} ${MONTHS_SHORT[b.getMonth()]}`;
  return `${a.getDate()}–${b.getDate()} ${MONTHS_GEN[a.getMonth()]}`;
}
const placeName = (t) => (t.place ? niceName(t.place) : t.note || cat(t.categoryId)?.name || '—');
// Статистика за проміжок дат (включно) з додатковими зрізами для аналітики.
function rangeStats(from, to) {
  const st = statsWhere((t) => t.date >= from && t.date <= to);
  const byPlace = {}, byWd = [0, 0, 0, 0, 0, 0, 0];
  const big = [];
  for (const t of S.tx) {
    if (t.type !== 'expense' || t.date < from || t.date > to) continue;
    const k = (subKey(t)?.key) || 'cat:' + topId(t.categoryId);
    const p = (byPlace[k] ||= { sum: 0, n: 0, t });
    p.sum += t.amount; p.n++;
    if (t.date > p.t.date) p.t = t;
    byWd[wdIdx(t.date)] += t.amount;
    big.push(t);
  }
  st.byPlace = byPlace;
  st.byWd = byWd;
  st.big = big.sort((a, b) => b.amount - a.amount).slice(0, 8);
  st.days = daysBetween(from, to);
  return st;
}
// Скільки разів кожен день тижня трапляється в проміжку (для середніх).
function wdCounts(from, to) {
  const n = [0, 0, 0, 0, 0, 0, 0];
  for (let d = from, i = 0; d <= to && i < 4000; d = addDays(d, 1), i++) n[wdIdx(d)]++;
  return n;
}
const pctDelta = (cur, prev) => (prev ? Math.round(((cur - prev) / prev) * 100) : null);
const deltaHtml = (cur, prev, { invert = false } = {}) => {
  const p = pctDelta(cur, prev);
  if (p === null) return '<b>—</b>';
  const bad = invert ? p < 0 : p > 0;
  return `<b class="${p === 0 ? '' : bad ? 'neg' : 'pos'}">${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p)}%</b>`;
};
function placesCard(byPlace, limit = 8) {
  const list = Object.values(byPlace).sort((a, b) => b.sum - a.sum).slice(0, limit);
  if (!list.length) return '';
  return `<header class="sec-head"><h2>Де витрачав найбільше</h2></header>
    <div class="card list">${list.map((p) => `<div class="tx">${txTile(p.t)}<span class="tx-main"><span class="tx-title">${esc(placeName(p.t))}</span><span class="tx-sub">${p.n} ${plural(p.n, 'раз', 'рази', 'разів')}${p.n > 1 ? ' · середній чек ' + money(Math.round(p.sum / p.n), { short: true }) : ''}</span></span><span class="tx-amt">${money(p.sum, { short: true })}</span></div>`).join('')}</div>`;
}
const plural = (n, one, few, many) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many; };
function wdBars(byWd, counts, { avg = false, hi = -1 } = {}) {
  const vals = byWd.map((v, i) => (avg ? (counts[i] ? Math.round(v / counts[i]) : 0) : v));
  const max = Math.max(1, ...vals);
  return `<div class="wdays">${vals.map((v, i) => `<div class="wday ${i === hi ? 'now' : ''}"><em>${v ? money(v, { short: true }).replace(/\s?₴/, '') : ''}</em><div class="wbar"><i style="height:${v ? Math.max(4, (v / max) * 100) : 0}%"></i></div><span>${WD_SHORT[i]}</span></div>`).join('')}</div>`;
}

function viewWeek() {
  const from = ui.week, to = addDays(from, 6);
  const td = today();
  const isNow = from === weekStart(td);
  const st = rangeStats(from, to);
  const prev = rangeStats(addDays(from, -7), addDays(from, -1));
  // Середній тиждень — за 8 повних тижнів перед цим.
  const past = Array.from({ length: 8 }, (_, i) => rangeStats(addDays(from, -7 * (i + 1)), addDays(from, -7 * i - 1)).exp);
  const started = past.filter((v, i) => S.tx.some((t) => t.date <= addDays(from, -7 * i - 1)));
  const avgWeek = started.length ? Math.round(started.reduce((a, b) => a + b, 0) / started.length) : 0;
  const entries = Object.entries(st.byTop).sort((a, b) => b[1] - a[1]);
  const weeks = Array.from({ length: 12 }, (_, i) => addDays(from, -7 * (11 - i)));
  const wst = weeks.map((w) => ({ w, exp: rangeStats(w, addDays(w, 6)).exp }));
  const wmax = Math.max(1, ...wst.map((x) => x.exp));
  const list = S.tx.filter((t) => t.date >= from && t.date <= to);
  const passed = isNow ? wdIdx(td) + 1 : 7;
  return `
  ${statsTabs()}
  ${periodSwitch(rangeLabel(from, to), isNow ? 'цей тиждень' : '', 'week', isNow).replace('class="month"', 'class="month month-week"')}
  <section class="hero">
    <p class="hero-label">Витрачено за тиждень</p>
    <p class="hero-num">${money(st.exp, { short: true })}</p>
    <div class="hero-row">
      <div><span>Минулий тиждень</span><b>${money(prev.exp, { short: true })}</b></div>
      <div><span>Різниця</span>${deltaHtml(st.exp, prev.exp)}</div>
      <div><span>Звичайний тиждень</span><b>${avgWeek ? money(avgWeek, { short: true }) : '—'}</b></div>
    </div>
  </section>
  <div class="grid-2">
    <section>
      <header class="sec-head"><h2>По днях тижня</h2><span class="muted">${st.exp ? 'у середньому ' + money(Math.round(st.exp / passed), { short: true }) + ' на день' : ''}</span></header>
      <div class="card pad">${wdBars(st.byWd, null, { hi: isNow ? wdIdx(td) : -1 })}</div>
      <header class="sec-head"><h2>Категорії</h2>${st.inc ? `<span class="muted">дохід ${money(st.inc, { short: true })}</span>` : ''}</header>
      ${entries.length ? catBars(entries, st.exp, entries[0][1], st.byCat) : empty('Витрат немає', isNow ? 'Цього тижня ще нічого не витрачено.' : 'За цей тиждень витрат не записано.')}
      ${placesCard(st.byPlace, 6)}
    </section>
    <section>
      <header class="sec-head"><h2>12 тижнів</h2><span class="muted">${avgWeek ? 'звичайний ' + money(avgWeek, { short: true }) : ''}</span></header>
      <div class="card pad"><div class="weeks">${wst.map((x) => `<button class="wcol ${x.w === from ? 'on' : ''}" data-action="goto-week" data-w="${x.w}" title="${rangeLabel(x.w, addDays(x.w, 6))}: ${money(x.exp)}">
        <div class="wbar"><i style="height:${x.exp ? Math.max(3, (x.exp / wmax) * 100) : 0}%"></i>${avgWeek ? `<b class="avg-line" style="bottom:${Math.min(100, (avgWeek / wmax) * 100)}%"></b>` : ''}</div>
        <span>${parseDate(x.w).getDate()}.${pad(parseDate(x.w).getMonth() + 1)}</span></button>`).join('')}</div></div>
      ${tagCard(st.byTag, true)}
      ${list.length ? `<header class="sec-head"><h2>Операції</h2><span class="muted">${list.length}</span></header>${txGroups(list)}` : ''}
    </section>
  </div>`;
}

const RANGE_PRESETS = [['30d', '30 днів'], ['90d', '3 місяці'], ['6m', 'Пів року'], ['12m', 'Рік'], ['all', 'Весь час'], ['custom', 'Свій період']];
function rangeDates() {
  const td = today(), r = ui.range;
  if (r.preset === 'custom') return [r.from || addDays(td, -29), r.to || td];
  if (r.preset === 'all') return [S.tx.reduce((m, t) => (t.date < m ? t.date : m), td), td];
  const days = { '30d': 30, '90d': 90, '6m': 182, '12m': 365 }[r.preset] || 30;
  return [addDays(td, -(days - 1)), td];
}
function viewRange() {
  const [from, to] = rangeDates();
  const st = rangeStats(from, to);
  const len = st.days;
  const pFrom = addDays(from, -len), pTo = addDays(from, -1);
  const prev = rangeStats(pFrom, pTo);
  const hasPrev = S.tx.some((t) => t.date <= pTo);
  const left = st.inc - st.exp;
  const perDay = Math.round(st.exp / len);
  const entries = Object.entries(st.byTop).sort((a, b) => b[1] - a[1]);
  const counts = wdCounts(from, to);
  const avgWd = st.byWd.map((v, i) => (counts[i] ? v / counts[i] : 0));
  const topWd = avgWd.indexOf(Math.max(...avgWd));
  const lowWd = avgWd.indexOf(Math.min(...avgWd));
  const nExp = S.tx.filter((t) => t.type === 'expense' && t.date >= from && t.date <= to).length;

  // Тренд: по місяцях для довгих періодів, по тижнях для коротких.
  let trend = [];
  if (len > 92) {
    for (let m = from.slice(0, 7); m <= to.slice(0, 7) && trend.length < 60; m = shiftMonth(m, 1)) { const s = periodStats(m); trend.push({ k: m, label: MONTHS_SHORT[monthIdx(m)], exp: s.exp, inc: s.inc, act: 'goto-month', arg: `data-m="${m}"` }); }
  } else {
    for (let w = weekStart(from); w <= to; w = addDays(w, 7)) { const s = rangeStats(w, addDays(w, 6)); trend.push({ k: w, label: `${parseDate(w).getDate()}.${pad(parseDate(w).getMonth() + 1)}`, exp: s.exp, inc: s.inc, act: 'goto-week', arg: `data-w="${w}"` }); }
  }
  const weekly = len <= 92;
  const tmax = Math.max(1, ...trend.map((x) => (weekly ? x.exp : Math.max(x.exp, x.inc))));

  // Висновки, які варто помітити.
  const notes = [];
  if (entries.length) notes.push(`Найбільше пішло на <b>${esc(cat(entries[0][0])?.name || '?')}</b>: ${Math.round((entries[0][1] / st.exp) * 100)}% усіх витрат.`);
  if (hasPrev) {
    const grow = Object.entries(st.byTop).map(([id, v]) => [id, v, prev.byTop[id] || 0]).filter(([, v, p]) => v - p >= 50000 && (!p || v / p >= 1.25)).sort((a, b) => (b[1] - b[2]) - (a[1] - a[2])).slice(0, 2);
    for (const [id, v, p] of grow) notes.push(`<b>${esc(cat(id)?.name || '?')}</b>: ${p ? '+' + Math.round(((v - p) / p) * 100) + '%' : 'нова стаття'} (+${money(v - p, { short: true })}) порівняно з попереднім періодом.`);
    const fall = Object.entries(prev.byTop).map(([id, p]) => [id, st.byTop[id] || 0, p]).filter(([, v, p]) => p - v >= 50000 && v / p <= 0.75).sort((a, b) => (b[2] - b[1]) - (a[2] - a[1]))[0];
    if (fall) notes.push(`На <b>${esc(cat(fall[0])?.name || '?')}</b> пішло на ${money(fall[2] - fall[1], { short: true })} менше, ніж у попередньому періоді.`);
  }
  if (nExp >= 14 && avgWd[topWd] > 0) notes.push(`Найбільше витрачаєш ${WD_LOC[topWd]} (у середньому ${money(Math.round(avgWd[topWd]), { short: true })}), найменше — ${WD_LOC[lowWd]}.`);
  if (st.inc) notes.push(st.saved > 0 ? `Відкладено ${money(st.saved, { short: true })}: ${Math.round((st.saved / st.inc) * 100)}% доходу.` : left < 0 ? `Витрати перевищили дохід на ${money(-left, { short: true })}.` : `Залишилось ${money(left, { short: true })} від доходу, у банки нічого не відкладено.`);

  // Капітал: сума на всіх рахунках на кінець кожного місяця.
  const startAll = S.accounts.reduce((s, a) => s + (a.initial || 0), 0);
  const capMonths = Array.from({ length: 12 }, (_, i) => shiftMonth(today().slice(0, 7), i - 11));
  const cap = capMonths.map((m) => {
    const end = `${m}-${pad(daysInMonth(m))}`;
    let v = startAll;
    for (const t of S.tx) if (t.date <= end) { if (t.type === 'income') v += t.amount; else if (t.type === 'expense') v -= t.amount; }
    return { m, v };
  });
  const firstTx = S.tx.reduce((m, t) => (t.date < m ? t.date : m), today());
  const capShown = cap.filter((x) => x.m >= firstTx.slice(0, 7));
  const cmax = Math.max(1, ...capShown.map((x) => Math.abs(x.v)));
  const capDelta = capShown.length > 1 ? capShown[capShown.length - 1].v - capShown[0].v : 0;

  const catRows = entries.map(([id, v]) => {
    const c = cat(id) || { name: '?', color: '#8C8170' };
    return `<button class="cat-row" data-action="cat-tx" data-id="${id}">${catTile(c, 'sm')}<div class="cat-body"><div class="cat-line"><span>${esc(c.name)}</span><b>${money(v, { short: true })} <em>${Math.round((v / st.exp) * 100)}%</em></b></div>
      <div class="bar thin"><i style="width:${Math.round((v / entries[0][1]) * 100)}%;background:${c.color}"></i></div>
      ${hasPrev ? `<div class="cat-line sub"><span>було ${money(prev.byTop[id] || 0, { short: true })}</span>${deltaHtml(v, prev.byTop[id] || 0)}</div>` : ''}</div></button>`;
  }).join('');

  return `
  ${statsTabs()}
  <div class="range-bar">
    <div class="chips">${RANGE_PRESETS.map(([k, l]) => `<button class="chip ${ui.range.preset === k ? 'on' : ''}" data-action="range-preset" data-v="${k}">${l}</button>`).join('')}</div>
    ${ui.range.preset === 'custom' ? `<div class="range-dates"><label class="field"><span>З</span><input type="date" id="range-from" value="${from}" max="${to}"></label><label class="field"><span>По</span><input type="date" id="range-to" value="${to}" min="${from}"></label></div>` : ''}
  </div>
  <section class="hero">
    <p class="hero-label">Витрачено · ${rangeLabel(from, to)}</p>
    <p class="hero-num">${money(st.exp, { short: true })}</p>
    <div class="hero-row hero-row-4">
      <div><span>Дохід</span><b>${money(st.inc, { short: true })}</b></div>
      <div><span>Різниця</span><b class="${left < 0 ? 'neg' : ''}">${money(left, { sign: true, short: true })}</b></div>
      <div><span>${len > 62 ? 'Середнє за місяць' : 'Середнє за день'}</span><b>${money(len > 62 ? Math.round((st.exp / len) * 30.44) : perDay, { short: true })}</b></div>
      <div><span>Зміна до попереднього</span>${hasPrev ? deltaHtml(st.exp, prev.exp) : '<b>—</b>'}</div>
    </div>
  </section>
  ${st.count ? `
  ${notes.length ? `<div class="card pad insights">${notes.map((n) => `<p>${n}</p>`).join('')}</div>` : ''}
  <div class="grid-2">
    <section>
      <header class="sec-head"><h2>${weekly ? 'Витрати по тижнях' : 'По місяцях'}</h2>${weekly ? '' : '<span class="legend-inline"><i class="sw-exp"></i>витрати <i class="sw-inc"></i>дохід</span>'}</header>
      <div class="card pad"><div class="trend" style="--n:${trend.length}">${trend.map((x) => `<button class="mcol" data-action="${x.act}" ${x.arg} title="${money(x.exp)}">
        <div class="mbars"><i class="e" style="height:${(x.exp / tmax) * 100}%"></i>${weekly ? '' : `<i class="n" style="height:${(x.inc / tmax) * 100}%"></i>`}</div><span>${x.label}</span></button>`).join('')}</div></div>
      <header class="sec-head"><h2>Категорії</h2>${hasPrev ? `<span class="muted small">до ${rangeLabel(pFrom, pTo)}</span>` : ''}</header>
      <div class="card pad cats">${catRows || '<p class="muted">Витрат немає.</p>'}</div>
      <header class="sec-head"><h2>Дні тижня</h2><span class="muted">у середньому за день</span></header>
      <div class="card pad">${wdBars(st.byWd, counts, { avg: true, hi: topWd })}</div>
    </section>
    <section>
      ${placesCard(st.byPlace)}
      ${st.big.length ? `<header class="sec-head"><h2>Найбільші витрати</h2></header><div class="card list">${st.big.map(txRow).join('')}</div>` : ''}
      ${capShown.length > 1 ? `<header class="sec-head"><h2>Капітал</h2><span class="muted">${capDelta >= 0 ? '+' : '−'}${money(Math.abs(capDelta), { short: true })} за ${capShown.length} міс.</span></header>
      <div class="card pad"><div class="trend" style="--n:${capShown.length}">${capShown.map((x) => `<div class="mcol" title="${MONTHS[monthIdx(x.m)]}: ${money(x.v)}"><div class="mbars"><i class="c ${x.v < 0 ? 'neg' : ''}" style="height:${Math.max(2, (Math.abs(x.v) / cmax) * 100)}%"></i></div><span>${MONTHS_SHORT[monthIdx(x.m)]}</span></div>`).join('')}</div>
      <p class="muted small cap-note">Гроші на всіх рахунках на кінець місяця: картки, банки й готівка разом.</p></div>` : ''}
      ${tagCard(st.byTag, true)}
    </section>
  </div>` : empty('Операцій немає', 'За цей період нічого не записано. Обери інший період.')}`;
}

/* ---------- екрани ---------- */
function viewHome() {
  const st = monthStats(ui.month);
  const total = activeAccounts().reduce((s, a) => s + balance(a.id), 0);
  const left = st.inc - st.exp;
  const budget = S.budgets.total || 0;
  const recent = sortTx(S.tx.filter((t) => t.date.startsWith(ui.month))).slice(0, 7);
  const topCats = Object.entries(st.byTop).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const due = dueRules();
  const isNow = ui.month === today().slice(0, 7);

  return `
  ${monthSwitch()}
  <section class="hero">
    <p class="hero-label">Витрачено в ${MONTHS_LOC[monthIdx(ui.month)]}</p>
    <p class="hero-num">${money(st.exp, { short: true })}</p>
    ${budget ? `<div class="hero-budget">${progress(st.exp, budget)}<p>${st.exp > budget ? `Перевищено на ${money(st.exp - budget, { short: true })}` : `Лишилось ${money(budget - st.exp, { short: true })} з ${money(budget, { short: true })}`}</p></div>` : ''}
    <div class="hero-row">
      <div><span>Дохід</span><b>${money(st.inc, { short: true })}</b></div>
      <div><span>Відкладено</span><b>${money(st.saved, { short: true })}</b></div>
      <div><span>Різниця</span><b class="${left < 0 ? 'neg' : ''}">${money(left, { sign: true, short: true })}</b></div>
    </div>
  </section>

  <div class="quick">
    <button class="q q-main" data-action="add" data-type="expense">${icon('plus')}Витрата</button>
    <button class="q" data-action="add" data-type="income">${svgIcon('coins')}Дохід</button>
    <button class="q" data-action="add" data-type="transfer" data-preset="withdraw">${svgIcon('cash-out')}Зняти готівку</button>
    <button class="q" data-action="add" data-type="transfer" data-preset="save">${svgIcon('jar-in')}У банку</button>
  </div>

  ${monoUi.state === 'importing' ? `<div class="card pad">${monoProgressHtml(true)}</div>` : ''}

  ${Mono.connected() ? monoNewBanner('on-home') : ''}
  ${isNow ? homeSubsCard() : ''}

  ${S.templates.length ? `<section class="tpl-wrap">
    <p class="label">${icon('bolt', 'ic-inline')} Швидко, одним дотиком</p>
    <div class="quick tpls">${S.templates.map((tp) => `<button class="tpl" data-action="use-template" data-id="${tp.id}">${txTile(tp, 'sm')}<span>${esc(tplName(tp))}</span><b>${money(tp.amount, { short: true })}</b></button>`).join('')}</div>
  </section>` : ''}

  ${due.length && isNow ? `<section class="due">
    <header class="sec-head"><h2>Час платити</h2><span class="muted">${due.length}</span></header>
    <div class="card list">${due.map((r) => `<div class="tx due-row">
      ${txTile(r)}
      <span class="tx-main"><span class="tx-title">${esc(ruleTitle(r))}</span><span class="tx-sub">${dayLabel(r.nextDate)} · ${esc(acc(r.accountId)?.name || '')}</span></span>
      <span class="tx-amt ${amtCls(r)}">${txAmount(r)}</span>
      <span class="due-actions"><button class="btn sm" data-action="rule-confirm" data-id="${r.id}" aria-label="Додати">${icon('check')}</button><button class="btn sm ghost" data-action="rule-skip" data-id="${r.id}">Пропустити</button></span>
    </div>`).join('')}</div>
  </section>` : ''}

  <div class="grid-2">
    <section>
      <header class="sec-head"><h2>Рахунки</h2><span class="muted">${money(total)}</span></header>
      <div class="accounts">
        ${activeAccounts().map((a) => {
          const b = balance(a.id);
          const goal = a.type === 'jar' && a.goal ? `<div class="acc-goal">${progress(b, a.goal, { inverse: true })}<span>${Math.max(0, Math.min(100, Math.round((b / a.goal) * 100)))}% від ${money(a.goal, { short: true })}</span></div>` : '';
          return `<button class="acc acc-${a.type}" data-action="edit-account" data-id="${a.id}">
            <span class="acc-type">${ACC_TYPES[a.type]}</span>
            <span class="acc-name">${esc(a.name)}</span>
            <span class="acc-bal ${b < 0 ? 'neg' : ''}">${money(b)}</span>${goal}
          </button>`;
        }).join('')}
      </div>

      <header class="sec-head"><h2>Куди пішли гроші</h2><a class="link" href="#stats">Уся статистика</a></header>
      ${topCats.length ? catBars(topCats, 0, topCats[0][1]) : empty('Поки тихо', 'Цього місяця ще немає витрат.')}
    </section>

    <section>
      <header class="sec-head"><h2>Останні операції</h2><a class="link" href="#tx">Усі</a></header>
      ${recent.length ? `<div class="card list">${recent.map(txRow).join('')}</div>` : empty('Жодної операції', 'Додай першу витрату кнопкою «+».', '<button class="btn" data-action="add" data-type="expense">Додати витрату</button>')}
    </section>
  </div>`;
}

function viewTx() {
  const f = ui.filter;
  const apos = (x) => x.replace(/[’ʼ`]/g, "'");
  const q = apos(f.q.trim().toLowerCase());
  const list = S.tx.filter((t) => {
    if (!t.date.startsWith(ui.month)) return false;
    if (f.type !== 'all' && t.type !== f.type) return false;
    if (f.account !== 'all' && t.accountId !== f.account && t.toAccountId !== f.account) return false;
    if (f.category !== 'all' && !inCat(t.categoryId, f.category)) return false;
    if (f.tag && f.tag !== 'all' && !(t.tags || []).includes(f.tag)) return false;
    if (q) {
      const hay = [t.place, t.note, (t.tags || []).map((g) => '#' + g).join(' '), catPath(t.categoryId), acc(t.accountId)?.name, acc(t.toAccountId)?.name, txTitle(t), String(t.amount / 100)].join(' ').toLowerCase();
      if (!apos(hay).includes(q)) return false;
    }
    return true;
  });
  const exp = list.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const inc = list.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const typeChip = (v, l) => `<button class="chip ${f.type === v ? 'on' : ''}" data-action="filter-type" data-v="${v}">${l}</button>`;

  return `
  ${monthSwitch()}
  <div class="filters">
    <label class="search">${icon('search')}<input type="search" id="q" placeholder="Пошук: кава, АТБ, 250…" value="${esc(f.q)}"></label>
    <div class="chips">${typeChip('all', 'Усі')}${typeChip('expense', 'Витрати')}${typeChip('income', 'Доходи')}${typeChip('transfer', 'Перекази')}</div>
    <div class="selects">
      <select id="f-account" aria-label="Рахунок"><option value="all">Усі рахунки</option>${S.accounts.map((a) => `<option value="${a.id}" ${f.account === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
      <select id="f-category" aria-label="Категорія"><option value="all">Усі категорії</option>${['expense', 'income'].map((k) => topCatsOf(k).map((c) => `<option value="${c.id}" ${f.category === c.id ? 'selected' : ''}>${esc(c.name)}${k === 'income' ? ' (дохід)' : ''}</option>${childrenOf(c.id).map((s) => `<option value="${s.id}" ${f.category === s.id ? 'selected' : ''}>   › ${esc(s.name)}</option>`).join('')}`).join('')).join('')}</select>
      ${tagStats().length ? `<select id="f-tag" aria-label="Тег"><option value="all">Усі теги</option>${tagStats().map((g) => `<option value="${esc(g)}" ${f.tag === g ? 'selected' : ''}>#${esc(g)}</option>`).join('')}</select>` : ''}
    </div>
  </div>
  <div class="summary-line"><span>${list.length} операцій</span><span>${money(-exp, { short: true })}</span><span class="pos">${money(inc, { sign: true, short: true })}</span></div>
  <div id="tx-list">${list.length ? txGroups(list) : empty('Нічого не знайдено', 'Зміни фільтри або місяць.')}</div>`;
}

function donut(entries, total) {
  const R = 70, C = 2 * Math.PI * R;
  let off = 0;
  const segs = entries.map(([id, v]) => {
    const c = cat(id) || { color: '#8C8170' };
    const len = (v / total) * C;
    const gap = entries.length > 1 ? Math.min(2, len / 3) : 0;
    const s = `<circle r="${R}" cx="90" cy="90" fill="none" stroke="${c.color}" stroke-width="26" stroke-dasharray="${Math.max(0, len - gap)} ${C}" stroke-dashoffset="${-off}" />`;
    off += len;
    return s;
  }).join('');
  return `<svg class="donut" viewBox="0 0 180 180" role="img" aria-label="Витрати за категоріями"><g transform="rotate(-90 90 90)">${segs}</g></svg>`;
}
const statsTabs = () => `<div class="seg seg-tabs">${[['week', 'Тиждень'], ['month', 'Місяць'], ['year', 'Рік'], ['range', 'Аналітика'], ['subs', 'Підписки']].map(([k, l]) => `<button class="${ui.statsMode === k ? 'on' : ''}" data-action="stats-mode" data-v="${k}">${l}</button>`).join('')}</div>`;

function viewStats() { return ({ week: viewWeek, year: viewYear, range: viewRange, subs: viewSubs })[ui.statsMode]?.() || viewMonthStats(); }

function viewMonthStats() {
  const st = monthStats(ui.month);
  const prevM = shiftMonth(ui.month, -1);
  const prev = monthStats(prevM);
  const entries = Object.entries(st.byTop).sort((a, b) => b[1] - a[1]);
  const diff = st.exp - prev.exp;
  const days = daysInMonth(ui.month);
  const isNow = ui.month === today().slice(0, 7);
  const passed = isNow ? new Date().getDate() : days;
  const avg = passed ? Math.round(st.exp / passed) : 0;
  // Прогноз: регулярні витрати (підписки, оренда) рахуються один раз, решта — за поточним темпом.
  const fixedIds = new Set(S.tx.filter((t) => t.ruleId || t.source === 'recurring').map((t) => t.id));
  const varExp = S.tx.filter((t) => t.type === 'expense' && t.date.startsWith(ui.month) && !fixedIds.has(t.id)).reduce((x, t) => x + t.amount, 0);
  const forecast = Math.round(st.exp - varExp + (varExp / passed) * days);
  const maxDay = Math.max(0, ...Object.values(st.byDay));
  const bars = Array.from({ length: days }, (_, i) => {
    const d = `${ui.month}-${pad(i + 1)}`;
    const v = st.byDay[d] || 0;
    return `<div class="dbar ${d === today() ? 'now' : ''}" title="${i + 1}: ${money(v)}"><i style="height:${v ? Math.max(3, (v / maxDay) * 100) : 0}%"></i>${(i + 1) % 5 === 0 || i === 0 ? `<span>${i + 1}</span>` : ''}</div>`;
  }).join('');

  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(ui.month, i - 5));
  const mstats = months.map((m) => ({ m, ...monthStats(m) }));
  const mmax = Math.max(1, ...mstats.map((x) => Math.max(x.exp, x.inc)));

  const budgetRows = catsOf('expense').filter((c) => S.budgets[c.id]).map((c) => {
    const v = (parentOf(c) ? st.byCat[c.id] : st.byTop[c.id]) || 0, lim = S.budgets[c.id];
    return `<div class="cat-row">${catTile(c, 'sm')}<div class="cat-body"><div class="cat-line"><span>${esc(c.name)}</span><b class="${v > lim ? 'neg' : ''}">${money(v, { short: true })} / ${money(lim, { short: true })}</b></div>${progress(v, lim)}</div></div>`;
  }).join('');

  return `
  ${statsTabs()}
  ${monthSwitch()}
  <div class="grid-2">
    <section>
      <div class="card pad">
        <div class="stat-top">
          <div class="donut-wrap">${entries.length ? donut(entries, st.exp) : '<div class="donut-empty"></div>'}
            <div class="donut-center"><span>витрати</span><b>${money(st.exp, { short: true })}</b></div></div>
          <div class="kpis">
            <div><span>Дохід</span><b class="pos">${money(st.inc, { short: true })}</b></div>
            <div><span>Відкладено</span><b>${money(st.saved, { short: true })}</b></div>
            <div><span>Готівки знято</span><b>${money(st.cash, { short: true })}</b></div>
            <div><span>У середньому за день</span><b>${money(avg, { short: true })}</b></div>
            ${isNow && passed < days ? `<div><span>Прогноз на місяць</span><b class="${S.budgets.total && forecast > S.budgets.total ? 'neg' : ''}">≈ ${money(forecast, { short: true })}</b></div>` : ''}
            <div><span>Порівняно з ${MONTHS_LOC[monthIdx(prevM)]}</span><b class="${diff > 0 ? 'neg' : 'pos'}">${prev.exp ? (diff > 0 ? '+' : '−') + Math.abs(Math.round((diff / prev.exp) * 100)) + '%' : '—'}</b></div>
          </div>
        </div>
        ${entries.length ? `<div class="legend">${entries.map(([id, v]) => {
          const c = cat(id) || { name: '?', color: '#8C8170' };
          return `<button class="legend-row" data-action="cat-tx" data-id="${id}">${catTile(c, 'xs')}<span>${esc(c.name)}</span><em>${Math.round((v / st.exp) * 100)}%</em><b>${money(v, { short: true })}</b></button>`
            + subRows(id, st.byCat, ([sid, name, sv]) => `<button class="legend-row sub" data-action="cat-tx" data-id="${sid}"><i></i><span>${esc(name)}</span><em>${Math.round((sv / st.exp) * 100)}%</em><b>${money(sv, { short: true })}</b></button>`);
        }).join('')}</div>` : '<p class="muted center">Цього місяця витрат немає.</p>'}
      </div>
      ${tagCard(st.byTag, true)}
    </section>
    <section>
      <header class="sec-head"><h2>По днях</h2><span class="muted">${maxDay ? 'макс. ' + money(maxDay, { short: true }) : ''}</span></header>
      <div class="card pad"><div class="days">${bars}</div></div>

      <header class="sec-head"><h2>Півроку</h2><span class="legend-inline"><i class="sw-exp"></i>витрати <i class="sw-inc"></i>дохід</span></header>
      <div class="card pad"><div class="months">${mstats.map((x) => `<button class="mcol ${x.m === ui.month ? 'on' : ''}" data-action="goto-month" data-m="${x.m}">
        <div class="mbars"><i class="e" style="height:${(x.exp / mmax) * 100}%"></i><i class="n" style="height:${(x.inc / mmax) * 100}%"></i></div>
        <span>${MONTHS_SHORT[monthIdx(x.m)]}</span></button>`).join('')}</div></div>

      <header class="sec-head"><h2>Ліміти</h2><a class="link" href="#settings">Налаштувати</a></header>
      ${budgetRows || S.budgets.total ? `<div class="card pad cats">
        ${S.budgets.total ? `<div class="cat-row"><span class="tile sm tile-total">Σ</span><div class="cat-body"><div class="cat-line"><span>Увесь місяць</span><b class="${st.exp > S.budgets.total ? 'neg' : ''}">${money(st.exp, { short: true })} / ${money(S.budgets.total, { short: true })}</b></div>${progress(st.exp, S.budgets.total)}</div></div>` : ''}
        ${budgetRows}</div>` : empty('Лімітів немає', 'Постав місячний ліміт на весь бюджет чи окремі категорії в налаштуваннях.')}
    </section>
  </div>`;
}

function viewYear() {
  const y = String(ui.year);
  const st = periodStats(y + '-');
  const months = Array.from({ length: 12 }, (_, i) => `${y}-${pad(i + 1)}`);
  const ms = months.map((m) => ({ m, ...monthStats(m) }));
  const curM = today().slice(0, 7);
  const elapsed = ui.year < new Date().getFullYear() ? 12 : ui.year > new Date().getFullYear() ? 0 : monthIdx(curM) + 1;
  const firstActive = ms.findIndex((x) => x.count);
  const activeMonths = firstActive < 0 ? 0 : Math.max(1, elapsed - firstActive);
  const avg = activeMonths ? Math.round(st.exp / activeMonths) : 0;
  const withExp = ms.filter((x) => x.exp);
  const maxM = withExp.reduce((a, b) => (b.exp > (a?.exp || 0) ? b : a), null);
  const minM = withExp.filter((x) => x.m !== curM || ui.year !== new Date().getFullYear()).reduce((a, b) => (!a || b.exp < a.exp ? b : a), null);
  const mmax = Math.max(1, ...ms.map((x) => Math.max(x.exp, x.inc)));
  const entries = Object.entries(st.byTop).sort((a, b) => b[1] - a[1]);
  const left = st.inc - st.exp;
  const rate = st.inc ? Math.round((st.saved / st.inc) * 100) : 0;

  return `
  ${statsTabs()}
  ${yearSwitch()}
  <section class="hero">
    <p class="hero-label">Витрачено за ${y} рік</p>
    <p class="hero-num">${money(st.exp, { short: true })}</p>
    <div class="hero-row">
      <div><span>Дохід</span><b>${money(st.inc, { short: true })}</b></div>
      <div><span>Відкладено</span><b>${money(st.saved, { short: true })}</b></div>
      <div><span>Різниця</span><b class="${left < 0 ? 'neg' : ''}">${money(left, { sign: true, short: true })}</b></div>
    </div>
  </section>
  ${st.count ? `
  <div class="grid-2">
    <section>
      <div class="card pad kpis kpis-year">
        <div><span>У середньому за місяць</span><b>${money(avg, { short: true })}</b></div>
        <div><span>Відкладаєш від доходу</span><b>${st.inc ? rate + '%' : '—'}</b></div>
        <div><span>Найдорожчий місяць</span><b>${maxM ? `${MONTHS[monthIdx(maxM.m)]}` : '—'}</b><em>${maxM ? money(maxM.exp, { short: true }) : ''}</em></div>
        <div><span>Найекономніший</span><b>${minM ? `${MONTHS[monthIdx(minM.m)]}` : '—'}</b><em>${minM ? money(minM.exp, { short: true }) : ''}</em></div>
        <div><span>Готівки знято</span><b>${money(st.cash, { short: true })}</b></div>
        <div><span>Операцій</span><b>${st.count}</b></div>
      </div>
      <header class="sec-head"><h2>По місяцях</h2><span class="legend-inline"><i class="sw-exp"></i>витрати <i class="sw-inc"></i>дохід</span></header>
      <div class="card pad"><div class="months months-12">${ms.map((x) => `<button class="mcol" data-action="goto-month" data-m="${x.m}" title="${MONTHS[monthIdx(x.m)]}: ${money(x.exp)}">
        <div class="mbars"><i class="e" style="height:${(x.exp / mmax) * 100}%"></i><i class="n" style="height:${(x.inc / mmax) * 100}%"></i></div>
        <span>${MONTHS_SHORT[monthIdx(x.m)].slice(0, 1).toUpperCase() + MONTHS_SHORT[monthIdx(x.m)].slice(1, 3)}</span></button>`).join('')}</div></div>
    </section>
    <section>
      <header class="sec-head"><h2>Категорії за рік</h2></header>
      ${entries.length ? catBars(entries, st.exp, entries[0][1], st.byCat) : empty('Витрат немає', 'За цей рік витрат не записано.')}
      ${tagCard(st.byTag, false)}
    </section>
  </div>` : empty('Порожній рік', `За ${y} рік операцій немає.`)}`;
}

function viewSavings() {
  const jars = activeAccounts().filter((a) => a.type === 'jar');
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(today().slice(0, 7), i - 5));
  const ms = months.map((m) => ({ m, v: monthStats(m).saved }));
  const mmax = Math.max(1, ...ms.map((x) => Math.abs(x.v)));
  const totalSaved = jars.reduce((s, a) => s + balance(a.id), 0);
  const history = sortTx(S.tx.filter((t) => t.type === 'transfer' && (isJar(t.accountId) || isJar(t.toAccountId)))).slice(0, 30);

  return `
  <section class="hero hero-orange">
    <p class="hero-label">Усього в банках</p>
    <p class="hero-num">${money(totalSaved, { short: true })}</p>
    <div class="hero-row"><div><span>Цього місяця</span><b>${money(ms[5].v, { sign: true, short: true })}</b></div><div><span>За пів року</span><b>${money(ms.reduce((s, x) => s + x.v, 0), { sign: true, short: true })}</b></div></div>
  </section>
  <div class="grid-2">
    <section>
      <header class="sec-head"><h2>Банки й цілі</h2><button class="link" data-action="new-account" data-type="jar">+ Нова банка</button></header>
      <div class="jars">${jars.map((a) => {
        const b = balance(a.id);
        const pct = a.goal ? Math.max(0, Math.min(100, Math.round((b / a.goal) * 100))) : 0;
        return `<article class="card pad jar">
          <div class="jar-top"><div><p class="acc-type">Банка</p><h3>${esc(a.name)}</h3></div><button class="link" data-action="edit-account" data-id="${a.id}">Змінити</button></div>
          <p class="jar-bal">${money(b)}</p>
          ${a.goal ? `${progress(b, a.goal, { inverse: true })}<p class="muted">${pct}% від цілі ${money(a.goal, { short: true })} · лишилось ${money(Math.max(0, a.goal - b), { short: true })}</p>` : '<p class="muted">Ціль ще не встановлено. Натисни «Змінити», щоб додати.</p>'}
          <div class="jar-actions"><button class="btn" data-action="add" data-type="transfer" data-preset="save" data-to="${a.id}">${svgIcon('jar-in')}Поповнити</button><button class="btn ghost" data-action="add" data-type="transfer" data-preset="unsave" data-from="${a.id}">${svgIcon('jar-out')}Взяти з банки</button></div>
        </article>`;
      }).join('') || empty('Банок немає', 'Створи банку, щоб відкладати гроші.')}</div>
    </section>
    <section>
      <header class="sec-head"><h2>Відкладено по місяцях</h2></header>
      <div class="card pad"><div class="months">${ms.map((x) => `<div class="mcol"><div class="mbars"><i class="${x.v < 0 ? 'e' : 's'}" style="height:${(Math.abs(x.v) / mmax) * 100}%"></i></div><b>${x.v ? money(x.v, { short: true }).replace('\u00a0₴', '') : '0'}</b><span>${MONTHS_SHORT[monthIdx(x.m)]}</span></div>`).join('')}</div></div>
      <header class="sec-head"><h2>Історія</h2></header>
      ${history.length ? `<div class="card list">${history.map(txRow).join('')}</div>` : empty('Поки порожньо', 'Тут будуть поповнення і зняття з банок.')}
    </section>
  </div>`;
}

function syncCard() {
  if (!Sync.configured()) {
    return `<div class="card pad sync">
      <p>Дані шифруються паролем прямо на пристрої й зберігаються в приватному Gist на твоєму GitHub. Без пароля їх не прочитає ніхто, навіть GitHub.</p>
      <ol class="steps">
        <li>Створи токен GitHub лише з доступом <b>gist</b>: <a class="link" href="https://github.com/settings/tokens/new?scopes=gist&description=%D0%93%D0%B0%D0%BC%D0%B0%D0%BD%D0%B5%D1%86%D1%8C" target="_blank" rel="noopener">відкрити GitHub</a>. Термін дії: «No expiration» або рік.</li>
        <li>Придумай пароль шифрування. Запиши його: відновити пароль неможливо.</li>
        <li>Введи ті самі токен і пароль на телефоні й ноутбуці.</li>
      </ol>
      <form id="sync-form" class="txform" autocomplete="off">
        <label class="field"><span>Токен GitHub</span><input name="token" placeholder="ghp_…" required spellcheck="false" autocapitalize="off"></label>
        <label class="field"><span>Пароль шифрування</span><input name="pass" type="password" autocomplete="new-password" minlength="8" required placeholder="мінімум 8 символів"></label>
        <p class="form-error" ${ui.sync.state === 'error' && ui.sync.connect ? '' : 'hidden'}>${esc(ui.sync.msg)}</p>
        <button class="btn big" ${ui.sync.state === 'busy' ? 'disabled' : ''}>${ui.sync.state === 'busy' ? 'Підключаю…' : 'Підключити'}</button>
      </form>
    </div>`;
  }
  const c = Sync.cfg();
  const st = ui.sync.state;
  const status = st === 'busy' ? 'Синхронізую…' : st === 'error' ? ui.sync.msg : `Синхронізовано: ${timeAgo(c.lastSync)}`;
  return `<div class="card pad sync">
    <p class="sync-status sync-${st}">${icon('cloud')}<span>${esc(status)}</span></p>
    <p class="muted small">Зміни надсилаються автоматично за кілька секунд після редагування, а також під час відкриття застосунку.</p>
    <div class="btn-row">
      <button class="btn" data-action="sync-now" ${st === 'busy' ? 'disabled' : ''}>Синхронізувати зараз</button>
      <button class="btn ghost" data-action="sync-off">Відключити на цьому пристрої</button>
    </div>
  </div>`;
}

function catGrid(kind) {
  const chip = (c, cls = '') => `<button class="cat-chip ${cls}" data-action="edit-category" data-id="${c.id}">${catTile(c, 'sm')}<span>${esc(c.name)}</span></button>`;
  return topCatsOf(kind).map((c) => {
    const kids = childrenOf(c.id);
    return kids.length ? `<div class="cat-group">${chip(c)}${kids.map((s) => chip(s, 'sub')).join('')}</div>` : chip(c);
  }).join('');
}
function viewSettings() {
  const budgetRow = (id, name, color, isSub = false) => `<label class="budget-row ${isSub ? 'sub' : ''}">${color ? catTile(cat(id), 'sm') : '<span class="tile sm tile-total">Σ</span>'}<span>${esc(name)}</span>
    <span class="money-input"><input inputmode="decimal" data-budget="${id}" value="${amountInput(S.budgets[id] || 0)}" placeholder="без ліміту"><em>${CUR}</em></span></label>`;
  const rules = [...S.recurring].sort((a, b) => (a.nextDate < b.nextDate ? -1 : 1));
  return `
  <h1 class="page-title">Налаштування</h1>
  <div class="grid-2">
    <section>
      <header class="sec-head"><h2>Синхронізація</h2>${Sync.configured() ? '<span class="pill">увімкнено</span>' : ''}</header>
      ${syncCard()}

      <header class="sec-head"><h2>Регулярні платежі</h2><button class="link" data-action="new-rule">+ Додати</button></header>
      ${rules.length ? `<div class="card list">${rules.map((r) => `<button class="tx" data-action="edit-rule" data-id="${r.id}">${txTile(r)}<span class="tx-main"><span class="tx-title">${esc(ruleTitle(r))}</span><span class="tx-sub">${freqLabel(r)} · наступний ${dayLabel(r.nextDate).toLowerCase()}${r.auto ? ' · авто' : ''}</span></span><span class="tx-amt ${amtCls(r)}">${txAmount(r)}</span></button>`).join('')}</div>`
        : empty('Немає регулярних', 'Підписки, оренда, зарплата: застосунок нагадає або сам додасть їх у потрібний день.')}

      <header class="sec-head"><h2>Шаблони</h2><span class="muted small">для швидкого введення</span></header>
      ${S.templates.length ? `<div class="card list">${S.templates.map((tp) => `<div class="tx">${txTile(tp)}<span class="tx-main"><span class="tx-title">${esc(tplName(tp))}</span><span class="tx-sub">${txSub(tp)}</span></span><span class="tx-amt ${amtCls(tp)}">${money(tp.amount)}</span><button class="icon-btn sm" data-action="delete-template" data-id="${tp.id}" aria-label="Видалити шаблон">${icon('close')}</button></div>`).join('')}</div>`
        : empty('Шаблонів немає', 'Під час додавання операції постав галочку «Зберегти як шаблон». Шаблон з\'явиться на головній і додаватиметься одним дотиком.')}

      <header class="sec-head"><h2>Рахунки</h2><button class="link" data-action="new-account">+ Додати</button></header>
      <div class="card list">${S.accounts.map((a) => `<button class="tx" data-action="edit-account" data-id="${a.id}">${accTile(a)}<span class="tx-main"><span class="tx-title">${esc(a.name)}${a.archived ? ' <em class="muted">(архів)</em>' : ''}</span><span class="tx-sub">${ACC_TYPES[a.type]}${a.goal ? ' · ціль ' + money(a.goal, { short: true }) : ''}</span></span><span class="tx-amt neutral">${money(balance(a.id))}</span></button>`).join('')}</div>

      <header class="sec-head"><h2>Категорії витрат</h2><button class="link" data-action="new-category" data-kind="expense">+ Додати</button></header>
      <div class="cat-grid">${catGrid('expense')}</div>
      <header class="sec-head"><h2>Категорії доходів</h2><button class="link" data-action="new-category" data-kind="income">+ Додати</button></header>
      <div class="cat-grid">${catGrid('income')}</div>
    </section>
    <section>
      <header class="sec-head" id="mono"><h2>Монобанк</h2>${Mono.connected() && Mono.cfg().selected ? '<span class="pill">підключено</span>' : ''}</header>
      ${monoCard()}

      <header class="sec-head" id="p24"><h2>Приват24</h2>${S.accounts.some((a) => a.p24Card !== undefined) ? '<span class="pill">підключено</span>' : ''}</header>
      ${p24Card()}

      <header class="sec-head" id="budgets"><h2>Місячні ліміти</h2></header>
      <div class="card pad budgets">${budgetRow('total', 'Увесь місяць')}${topCatsOf('expense').map((c) => budgetRow(c.id, c.name, c.color) + childrenOf(c.id).map((s) => budgetRow(s.id, s.name, s.color, true)).join('')).join('')}</div>

      <header class="sec-head"><h2>Дані</h2></header>
      <div class="card pad data">
        <p class="muted">${Sync.configured() ? 'Дані зберігаються на пристрої та в зашифрованому Gist.' : 'Поки синхронізацію не ввімкнено, дані зберігаються лише в цьому браузері.'} Резервна копія не завадить.</p>
        <div class="btn-row">
          <button class="btn" data-action="export-json">Резервна копія (JSON)</button>
          <button class="btn ghost" data-action="import-json">Відновити з копії</button>
          <button class="btn ghost" data-action="export-csv">Експорт у CSV</button>
        </div>
        <label class="check logos-toggle"><input type="checkbox" id="logos-toggle" ${logosOn() ? 'checked' : ''}><span>Логотипи магазинів і сервісів<em>Значки надає Google: він бачить лише адресу сайту (напр. silpo.ua), без сум і твоїх даних.</em></span></label>
        <div class="btn-row">
          ${S.tx.length ? '' : '<button class="btn ghost" data-action="demo">Заповнити демо-даними</button>'}
          <button class="btn danger" data-action="reset">Стерти все</button>
        </div>
        <p class="muted small">${S.tx.length} операцій · версія даних ${S.version}</p>
      </div>
    </section>
  </div>`;
}

/* ---------- оболонка ---------- */
const NAV = [
  ['home', 'Огляд', 'home'],
  ['tx', 'Операції', 'list'],
  ['stats', 'Статистика', 'chart'],
  ['savings', 'Банки', 'jar'],
  ['settings', 'Більше', 'gear'],
];
function renderShell() {
  $('#app').innerHTML = `
  <div class="layout">
    <nav class="nav" aria-label="Розділи">
      <a class="brand" href="#home"><span class="brand-mark">₴</span><span>Гаманець</span></a>
      ${NAV.map(([id, l, ic]) => `<a class="nav-link" href="#${id}" data-view="${id}">${icon(ic)}<span>${l}</span></a>`).join('')}
      <button class="btn nav-add" data-action="add" data-type="expense">${icon('plus')}Додати операцію</button>
    </nav>
    <main id="main" tabindex="-1"></main>
    <button class="fab" data-action="add" data-type="expense" aria-label="Додати операцію">${icon('plus')}</button>
  </div>`;
}
function render() {
  const views = { home: viewHome, tx: viewTx, stats: viewStats, savings: viewSavings, settings: viewSettings };
  const fn = views[ui.view] || viewHome;
  const main = $('#main');
  const focusQ = document.activeElement?.id === 'q';
  const caret = focusQ ? document.activeElement.selectionStart : 0;
  main.innerHTML = `<div class="view view-${ui.view}">${fn()}</div>`;
  document.querySelectorAll('.nav-link').forEach((a) => a.classList.toggle('on', a.dataset.view === ui.view));
  const gear = $('.nav-link[data-view=settings]');
  if (gear) gear.dataset.sync = Sync.configured() ? ui.sync.state : '';
  const q = focusQ && $('#q');
  if (q) { q.focus(); q.setSelectionRange(caret, caret); }
  monoEta();
}
function route() {
  // Посилання з команди iPhone: #sms=<текст SMS>.
  if (location.hash.startsWith('#sms=')) {
    let text = '';
    try { text = decodeURIComponent(location.hash.slice(5).replace(/\+/g, ' ')); } catch { text = location.hash.slice(5); }
    history.replaceState(null, '', location.pathname + location.search + '#home');
    ui.view = 'home'; render();
    if (text.trim()) smsIncoming(text);
    return;
  }
  const v = location.hash.slice(1) || 'home';
  ui.view = NAV.some((n) => n[0] === v) ? v : 'home';
  render();
  window.scrollTo(0, 0);
}

/* ---------- синхронізація ---------- */
let syncing = false, syncAgain = false, syncTimer;
function scheduleSync(delay = 2500) {
  if (!Sync.configured()) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => doSync(), delay);
}
function syncChanged() {
  // Не перемальовуємо налаштування, поки користувач щось вводить у формі.
  if (document.activeElement?.closest?.('#sync-form, .budgets')) return;
  render();
}
async function doSync({ manual = false, connect = false } = {}) {
  if (!Sync.configured()) return;
  if (syncing) { syncAgain = true; return; }
  syncing = true;
  ui.sync = { state: 'busy', msg: '' };
  syncChanged();
  try {
    await Sync.run(() => S, (merged) => { S = normalize(merged); persist(); processRecurring(); });
    ui.sync = { state: 'ok', msg: '' };
    if (connect) toast('Синхронізацію ввімкнено');
    else if (manual) toast('Синхронізовано');
  } catch (e) {
    console.warn(e);
    ui.sync = { state: 'error', msg: e.message || 'Помилка синхронізації', code: e.code, connect };
    if (connect && (e.code === 'token' || e.code === 'password' || e.code === 'format')) {
      Sync.clearCfg();
      if (e.code === 'password') ui.sync.msg = 'У тебе вже є дані Гаманця з іншим паролем. Введи той пароль, яким їх зашифровано.';
    }
    if (manual || (!connect && e.code !== 'offline')) toast(ui.sync.msg);
  } finally {
    syncing = false;
    syncChanged();
    if (syncAgain) { syncAgain = false; scheduleSync(500); }
  }
}

/* ---------- шторка (bottom sheet) ---------- */
function openSheet(html, onMount) {
  const root = $('#sheet-root');
  root.innerHTML = `<div class="backdrop" data-action="close-sheet"></div><div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  root.classList.add('open');
  document.body.classList.add('locked');
  onMount?.(root.querySelector('.sheet'));
}
function closeSheet() {
  const root = $('#sheet-root');
  root.classList.remove('open');
  root.innerHTML = '';
  document.body.classList.remove('locked');
}
const sheetHead = (title) => `<header class="sheet-head"><h2>${title}</h2><button type="button" class="icon-btn" data-action="close-sheet" aria-label="Закрити">${icon('close')}</button></header>`;

/* Форма операції. Режими: нова операція, редагування операції, регулярний платіж (opts.rule). */
function txSheet(t, opts = {}) {
  const isRule = !!opts.rule;
  const src = isRule ? (opts.rule.id ? opts.rule : null) : t;
  const editing = !!src;
  const type = src?.type || opts.type || 'expense';
  const cards = activeAccounts();
  const firstOf = (tp) => cards.find((a) => a.type === tp)?.id;
  let from = src?.accountId || S.settings.lastAccount || 'card';
  if (!acc(from)) from = cards[0]?.id;
  let to = src?.toAccountId;
  if (!editing && type === 'transfer') {
    if (opts.preset === 'withdraw') { from = firstOf('card'); to = firstOf('cash'); }
    if (opts.preset === 'save') { from = firstOf('card'); to = opts.to || firstOf('jar'); }
    if (opts.preset === 'unsave') { from = opts.from || firstOf('jar'); to = firstOf('card'); }
  }
  if (!to) to = cards.find((a) => a.id !== from)?.id;
  const catId = src?.categoryId;
  const accChips = cards.map((a) => `<label class="pick"><input type="radio" name="account" value="${a.id}" ${a.id === from ? 'checked' : ''}><span>${accTile(a)}${esc(a.name)}</span></label>`).join('');
  const selTop = catId ? topId(catId) : null;
  const pick = (c, kind, label = c.name) => `<label class="pick pick-cat" data-cat="${c.id}"><input type="radio" name="cat-${kind}" value="${c.id}" ${catId === c.id ? 'checked' : ''}><span>${catTile(c, 'sm')}${esc(label)}</span></label>`;
  const catChips = (kind) => {
    const tops = topCatsOf(kind);
    return `<div class="picks picks-cats">${tops.map((c) => pick(c, kind, c.name + (childrenOf(c.id).length ? ' ›' : ''))).join('')}</div>
      ${tops.filter((c) => childrenOf(c.id).length).map((c) => `<div class="subpicks" data-parent="${c.id}" ${selTop === c.id ? '' : 'hidden'}>
        <p class="label">${esc(c.name)} › уточни</p><div class="picks">${childrenOf(c.id).map((s) => pick(s, kind)).join('')}</div></div>`).join('')}`;
  };
  const places = fieldStats('place');
  const popularTags = tagStats().slice(0, 12);
  const opt = (sel) => cards.map((a) => `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${esc(a.name)} · ${money(balance(a.id), { short: true })}</option>`).join('');
  const notes = noteStats();
  const freqSel = (sel) => `<select name="freq">${Object.entries(FREQ).map(([k, l]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${l[0].toUpperCase() + l.slice(1)}</option>`).join('')}</select>`;
  const title = isRule ? (editing ? 'Регулярний платіж' : 'Новий регулярний платіж') : editing ? 'Операція' : 'Нова операція';
  const rule = t?.ruleId ? S.recurring.find((r) => r.id === t.ruleId) : null;

  openSheet(`
  <form class="txform" data-type="${type}" novalidate>
    ${sheetHead(title)}
    <div class="seg" role="tablist">${Object.entries(TX_TYPES).map(([k, l]) => `<label><input type="radio" name="type" value="${k}" ${k === type ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
    <label class="amount"><input name="amount" inputmode="decimal" autocomplete="off" placeholder="0" value="${amountInput(src?.amount)}" aria-label="Сума"><span>${CUR}</span></label>
    <div class="only-transfer presets">
      <button type="button" class="chip" data-preset-from="${firstOf('card') || ''}" data-preset-to="${firstOf('cash') || ''}">${svgIcon('cash-out')}Зняти готівку</button>
      <button type="button" class="chip" data-preset-from="${firstOf('card') || ''}" data-preset-to="${firstOf('jar') || ''}">${svgIcon('jar-in')}Картка → банка</button>
      <button type="button" class="chip" data-preset-from="${firstOf('jar') || ''}" data-preset-to="${firstOf('card') || ''}">${svgIcon('jar-out')}Банка → картка</button>
      <button type="button" class="chip" data-preset-from="${firstOf('cash') || ''}" data-preset-to="${firstOf('card') || ''}">${svgIcon('cash-in')}Готівку на картку</button>
    </div>
    <div class="only-transfer transfer">
      <label class="field"><span>Звідки</span><select name="from">${opt(from)}</select></label>
      <span class="transfer-arrow">${icon('arrow')}</span>
      <label class="field"><span>Куди</span><select name="to">${opt(to)}</select></label>
    </div>
    <div class="not-transfer"><p class="label">Рахунок</p><div class="picks">${accChips}</div></div>
    <div class="only-expense"><p class="label">Категорія</p>${catChips('expense')}</div>
    <div class="only-income"><p class="label">Категорія</p>${catChips('income')}</div>
    <div class="row-2">
      <label class="field"><span>${isRule ? 'Наступна дата' : 'Дата'}</span><input type="date" name="date" value="${(isRule ? src?.nextDate : src?.date) || today()}" max="2100-12-31"></label>
      <label class="field not-transfer"><span>Де</span><input name="place" maxlength="60" placeholder="магазин, сервіс, людина" value="${esc(src?.place)}" list="places-dl" autocomplete="off"></label>
    </div>
    <label class="field"><span>Що саме</span><input name="note" maxlength="120" placeholder="напр. об'єктив 50 мм, кава з друзями" value="${esc(src?.note)}" list="notes-dl" autocomplete="off"></label>
    <label class="field"><span>Теги</span><input name="tags" maxlength="120" placeholder="через кому: камера, поїздка-львів" value="${esc((src?.tags || []).join(', '))}" autocomplete="off"></label>
    ${popularTags.length ? `<div class="tag-suggest">${popularTags.map((g) => `<button type="button" class="chip sm" data-tag="${esc(g)}">#${esc(g)}</button>`).join('')}</div>` : ''}
    <datalist id="notes-dl">${notes.slice(0, 40).map((n) => `<option value="${esc(n.note)}"></option>`).join('')}</datalist>
    <datalist id="places-dl">${places.slice(0, 60).map((n) => `<option value="${esc(n.note)}"></option>`).join('')}</datalist>
    ${isRule ? `
      <div class="row-2"><label class="field"><span>Як часто</span>${freqSel(src?.freq || 'month')}</label>
      <label class="check check-box"><input type="checkbox" name="auto" ${src?.auto ? 'checked' : ''}><span>Додавати автоматично</span></label></div>
      <p class="muted small">Без автододавання платіж з'явиться на головній у розділі «Час платити», і ти підтвердиш його одним дотиком.</p>`
    : editing ? (rule ? `<p class="muted small">${icon('repeat', 'ic-inline')} Створено з регулярного платежу «${esc(ruleTitle(rule))}». <button type="button" class="link" data-action="edit-rule" data-id="${rule.id}">Змінити правило</button></p>` : '')
    : `<div class="extras">
        <label class="check"><input type="checkbox" name="repeat"><span>${icon('repeat', 'ic-inline')} Повторювати</span></label>
        <span class="repeat-freq">${freqSel('month')}</span>
        <label class="check"><input type="checkbox" name="template"><span>${icon('bolt', 'ic-inline')} Зберегти як шаблон</span></label>
      </div>`}
    <p class="form-error" hidden></p>
    <div class="sheet-actions">
      ${editing ? `<button type="button" class="btn danger ghost" data-action="${isRule ? 'delete-rule' : 'delete-tx'}" data-id="${src.id}">Видалити</button>` : ''}
      <button type="submit" class="btn big">${editing ? 'Зберегти' : isRule ? 'Створити' : 'Додати'}</button>
    </div>
  </form>`, (sheet) => {
    const form = sheet.querySelector('form');
    const amount = form.amount;
    // Підкатегорії показуємо під обраною категорією; батьківська лишається підсвіченою.
    const syncSubs = () => {
      for (const kind of ['expense', 'income']) {
        const box = form.querySelector(`.only-${kind}`);
        const checked = box.querySelector(`input[name=cat-${kind}]:checked`);
        const top = checked ? topId(checked.value) : null;
        box.querySelectorAll('.subpicks').forEach((el) => { el.hidden = el.dataset.parent !== top; });
        box.querySelectorAll('.picks-cats .pick').forEach((el) => el.classList.toggle('parent-on', !!checked && el.dataset.cat === top && checked.value !== top));
      }
    };
    syncSubs();
    // Підказка: для відомого місця чи коментаря підставляємо категорію, суму й теги з минулого разу.
    const autofill = (list, value) => {
      const tp = form.type.value;
      const hit = list.find((n) => n.note.toLowerCase() === value.trim().toLowerCase() && n.last.type === tp);
      if (!hit) return;
      const radio = form.querySelector(`input[name=cat-${tp}][value="${hit.last.categoryId}"]`);
      if (radio && !form.querySelector(`input[name=cat-${tp}]:checked`)) radio.checked = true;
      if (!parseAmount(amount.value)) amount.value = amountInput(hit.last.amount);
      if (!form.tags.value.trim() && hit.last.tags?.length) form.tags.value = hit.last.tags.join(', ');
      syncSubs();
    };
    form.addEventListener('change', (e) => {
      if (e.target.name === 'type') { form.dataset.type = e.target.value; syncSubs(); }
      if (e.target.name === 'repeat') form.classList.toggle('repeating', e.target.checked);
      if (e.target.name?.startsWith('cat-')) syncSubs();
      if (e.target.name === 'note') autofill(notes, e.target.value);
      if (e.target.name === 'place') autofill(places, e.target.value);
    });
    form.querySelectorAll('[data-tag]').forEach((b) => b.addEventListener('click', () => {
      const cur = normTags(form.tags.value);
      if (!cur.includes(b.dataset.tag)) form.tags.value = [...cur, b.dataset.tag].join(', ');
    }));
    form.querySelectorAll('[data-preset-from]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.presetFrom) form.from.value = b.dataset.presetFrom;
      if (b.dataset.presetTo) form.to.value = b.dataset.presetTo;
    }));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const tp = form.type.value;
      const amt = parseAmount(amount.value);
      const err = (m) => { const p = form.querySelector('.form-error'); p.textContent = m; p.hidden = false; };
      if (!amt) return err('Вкажи суму більше нуля.');
      const base = { type: tp, amount: amt, note: form.note.value.trim(), place: tp === 'transfer' ? '' : form.place.value.trim(), tags: normTags(form.tags.value) };
      if (tp === 'transfer') {
        base.accountId = form.from.value; base.toAccountId = form.to.value;
        if (base.accountId === base.toAccountId) return err('Рахунки «звідки» і «куди» мають відрізнятися.');
      } else {
        const a = form.querySelector('input[name=account]:checked');
        const c = form.querySelector(`input[name=cat-${tp}]:checked`);
        if (!a) return err('Обери рахунок.');
        if (!c) return err('Обери категорію.');
        base.accountId = a.value; base.categoryId = c.value;
        S.settings.lastAccount = a.value;
      }
      const date = form.date.value || today();

      if (isRule) {
        upsert('recurring', { ...base, id: src?.id || uid(), freq: form.freq.value, day: parseDate(date).getDate(), nextDate: date, auto: form.auto.checked });
        processRecurring();
        save(); closeSheet(); render();
        return toast(editing ? 'Збережено' : 'Регулярний платіж створено');
      }

      const rec = { ...base, id: src?.id || uid(), date, createdAt: src?.createdAt || now(), source: src?.source || 'manual' };
      for (const k of ['externalId', 'ruleId', 'mcc', 'fx']) if (src?.[k]) rec[k] = src[k];
      if (['mono', 'p24', 'sms'].includes(src?.source)) rec.edited = true;
      upsert('tx', rec);
      const extra = [];
      if (!editing && form.repeat?.checked) {
        const freq = form.freq.value;
        upsert('recurring', { ...base, id: uid(), freq, day: parseDate(date).getDate(), nextDate: advance(date, freq, parseDate(date).getDate()), auto: false });
        extra.push('повторюватиметься');
      }
      if (!editing && form.template?.checked) {
        upsert('templates', { ...base, id: uid() });
        extra.push('шаблон збережено');
      }
      save(); closeSheet(); render();
      toast(editing ? 'Збережено' : `${TX_TYPES[tp]}: ${money(amt)}${extra.length ? ' · ' + extra.join(', ') : ''}`);
    });
    if (!editing && matchMedia('(pointer:fine)').matches) amount.focus();
    else if (!editing) setTimeout(() => amount.focus(), 250);
  });
}

function accountSheet(a, presetType) {
  const editing = !!a;
  const type = a?.type || presetType || 'card';
  const used = editing && S.tx.some((t) => t.accountId === a.id || t.toAccountId === a.id);
  openSheet(`
  <form class="txform" data-acctype="${type}">
    ${sheetHead(editing ? 'Рахунок' : 'Новий рахунок')}
    ${editing ? '' : `<div class="seg">${Object.entries(ACC_TYPES).map(([k, l]) => `<label><input type="radio" name="type" value="${k}" ${k === type ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`}
    <label class="field"><span>Назва</span><input name="name" required maxlength="40" value="${esc(a?.name || '')}" placeholder="Напр. «Банка на відпустку»"></label>
    <label class="field"><span>Початковий залишок, ${CUR}</span><input name="initial" inputmode="decimal" value="${amountInput(a?.initial || 0)}" placeholder="0"></label>
    <p class="muted small">Скільки грошей було на рахунку до початку обліку. Поточний баланс: ${editing ? money(balance(a.id)) : money(0)}.</p>
    <label class="field only-jar"><span>Ціль накопичення, ${CUR}</span><input name="goal" inputmode="decimal" value="${amountInput(a?.goal || 0)}" placeholder="без цілі"></label>
    <div class="sheet-actions">
      ${editing ? (used
        ? `<button type="button" class="btn ghost" data-action="archive-account" data-id="${a.id}">${a.archived ? 'Повернути з архіву' : 'В архів'}</button>`
        : `<button type="button" class="btn danger ghost" data-action="delete-account" data-id="${a.id}">Видалити</button>`) : ''}
      <button class="btn big">${editing ? 'Зберегти' : 'Створити'}</button>
    </div>
  </form>`, (sheet) => {
    const form = sheet.querySelector('form');
    form.addEventListener('change', (e) => { if (e.target.name === 'type') form.dataset.acctype = e.target.value; });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = form.name.value.trim();
      if (!name) return form.name.focus();
      const tp = editing ? a.type : form.type.value;
      const rec = { ...(a || { id: uid() }), name, type: tp, initial: parseAmount(form.initial.value, { allowNegative: true }) };
      if (tp === 'jar') rec.goal = parseAmount(form.goal.value);
      upsert('accounts', rec);
      save(); closeSheet(); render(); toast('Збережено');
    });
  });
}

function categorySheet(c, kind, parentId) {
  const editing = !!c;
  const k = c?.kind || kind || 'expense';
  const color = c?.color || (parentId && cat(parentId)?.color) || PALETTE[S.categories.length % PALETTE.length];
  const kids = c ? childrenOf(c.id) : [];
  const curParent = c?.parentId || parentId || '';
  const parents = topCatsOf(k).filter((x) => x.id !== c?.id);
  const curIcon = catIcon(c) || (parentId && catIcon(cat(parentId))) || '';
  openSheet(`
  <form class="txform">
    ${sheetHead(editing ? 'Категорія' : k === 'income' ? 'Нова категорія доходу' : 'Нова категорія витрат')}
    <label class="field"><span>Назва</span><input name="name" required maxlength="30" value="${esc(c?.name || '')}"></label>
    ${kids.length ? `<p class="muted small">Підкатегорії: ${kids.map((x) => esc(x.name)).join(', ')}.</p>`
      : `<label class="field"><span>Входить до</span><select name="parent"><option value="">— основна категорія —</option>${parents.map((x) => `<option value="${x.id}" ${x.id === curParent ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>`}
    ${editing && !c.parentId ? `<button type="button" class="link" data-action="new-subcategory" data-id="${c.id}">+ Додати підкатегорію</button>` : ''}
    <p class="label">Значок</p>
    <div class="icon-picks">${ICON_NAMES.map((n) => `<label><input type="radio" name="icon" value="${n}" ${n === curIcon ? 'checked' : ''}><i style="--c:${color};--t:${textOn(color)}">${svgIcon(n)}</i></label>`).join('')}</div>
    <p class="label">Колір</p>
    <div class="swatches">${PALETTE.map((p) => `<label><input type="radio" name="color" value="${p}" ${p === color ? 'checked' : ''}><i style="background:${p}"></i></label>`).join('')}</div>
    <div class="sheet-actions">
      ${editing ? `<button type="button" class="btn danger ghost" data-action="delete-category" data-id="${c.id}">Видалити</button>` : ''}
      <button class="btn big">${editing ? 'Зберегти' : 'Створити'}</button>
    </div>
  </form>`, (sheet) => {
    const form = sheet.querySelector('form');
    const paint = () => { const col = form.color.value; form.querySelectorAll('.icon-picks i').forEach((i) => { i.style.setProperty('--c', col); i.style.setProperty('--t', textOn(col)); }); };
    form.addEventListener('change', (e) => { if (e.target.name === 'color') paint(); });
    // Нова категорія: значок підбирається за назвою, доки не обрав сам.
    let picked = !!curIcon;
    form.addEventListener('click', (e) => { if (e.target.closest('.icon-picks label')) picked = true; });
    const reveal = () => form.querySelector('input[name=icon]:checked')?.parentElement.scrollIntoView({ block: 'nearest' });
    reveal();
    form.name.addEventListener('input', () => { if (picked) return; const g = guessIcon(form.name.value); form.querySelectorAll('input[name=icon]').forEach((r) => { r.checked = r.value === g; }); reveal(); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = form.name.value.trim();
      if (!name) return form.name.focus();
      const rec = { ...(c || { id: uid(), kind: k }), name, color: form.color.value };
      const ic = form.querySelector('input[name=icon]:checked')?.value || guessIcon(name);
      if (ic) rec.icon = ic; else delete rec.icon;
      const pid = form.parent?.value || '';
      if (pid && !kids.length) rec.parentId = pid; else delete rec.parentId;
      upsert('categories', rec);
      save(); closeSheet(); render(); toast('Збережено');
    });
  });
}

/* ---------- тост з «Скасувати» ---------- */
let toastTimer;
function toast(msg, undo) {
  const el = $('#toast');
  ui.undo = undo || null;
  el.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button data-action="undo">Скасувати</button>' : ''}`;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.classList.remove('show'); ui.undo = null; }, undo || msg.length > 60 ? 6000 : 2400);
}

/* ---------- дані: експорт / імпорт ---------- */
function download(name, text, type) {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function exportCSV() {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Дата', 'Тип', 'Сума', 'Рахунок', 'На рахунок', 'Категорія', 'Підкатегорія', 'Де', 'Що', 'Теги'].map(q).join(';')];
  for (const t of sortTx(S.tx)) {
    const c = cat(t.categoryId), p = parentOf(c);
    rows.push([t.date, TX_TYPES[t.type], (t.type === 'expense' ? -t.amount : t.amount) / 100, acc(t.accountId)?.name, acc(t.toAccountId)?.name || '', (p || c)?.name || '', p ? c.name : '', t.place || '', t.note || '', (t.tags || []).join(', ')].map((v, i) => (i === 2 ? String(v).replace('.', ',') : q(v))).join(';'));
  }
  download(`hamanets-${today()}.csv`, '\ufeff' + rows.join('\n'), 'text/csv;charset=utf-8');
}
// Позначає поточні записи видаленими, а нові — свіжими, щоб синхронізація прийняла заміну.
function replaceState(next) {
  const t = now();
  const deleted = { ...S.deleted };
  for (const k of COLLS) for (const r of S[k]) deleted[r.id] = t;
  for (const k of COLLS) for (const r of next[k]) { r.updatedAt = t + 1; delete deleted[r.id]; }
  next.deleted = { ...(next.deleted || {}), ...deleted };
  next.budgetsUpdatedAt = t + 1;
  S = next;
  save();
}
function importJSON() {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'application/json,.json';
  inp.onchange = async () => {
    try {
      const d = JSON.parse(await inp.files[0].text());
      if (!Array.isArray(d.tx) || !Array.isArray(d.accounts) || !Array.isArray(d.categories)) throw new Error('bad');
      if (!confirm(`Замінити поточні дані копією (${d.tx.length} операцій)?${Sync.configured() ? ' Заміна потрапить і на інші пристрої.' : ''}`)) return;
      replaceState(normalize(d)); render(); toast('Дані відновлено');
    } catch { toast('Це не схоже на резервну копію Гаманця'); }
  };
  inp.click();
}
function demoData() {
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const spend = [
    ['e-food', 150, 900, ['АТБ', 'Сільпо', 'Novus', '']],
    ['e-cafe', 90, 600, ['кава', 'обід', 'з друзями', '']],
    ['e-transport', 8, 30, ['метро', 'маршрутка']],
    ['e-taxi', 120, 350, ['Uklon', 'Bolt']],
    ['e-fun', 200, 700, ['кіно', 'концерт']],
    ['e-subs', 99, 299, ['Spotify', 'iCloud', 'YouTube']],
  ];
  const d0 = new Date();
  const card = acc('card'), cash = acc('cash'), jar = acc('jar');
  if (card) upsert('accounts', { ...card, initial: 1240000 });
  if (cash) upsert('accounts', { ...cash, initial: 80000 });
  if (jar) upsert('accounts', { ...jar, name: 'Банка на ноутбук', goal: 4500000, initial: 600000 });
  const add = (r) => upsert('tx', { id: uid(), note: '', createdAt: now(), source: 'manual', ...r });
  for (let i = 0; i < 400; i++) {
    const d = new Date(d0); d.setDate(d.getDate() - i);
    const date = isoDate(d);
    const n = Math.floor(Math.random() * 3);
    for (let j = 0; j < n; j++) {
      const [c, lo, hi, notes] = pick(spend);
      add({ type: 'expense', amount: Math.round(lo + Math.random() * (hi - lo)) * 100, accountId: Math.random() < 0.8 ? 'card' : 'cash', categoryId: c, note: pick(notes), date });
    }
    if (d.getDate() === 5) add({ type: 'income', amount: 3500000, accountId: 'card', categoryId: 'i-salary', date });
    if (d.getDate() === 6) add({ type: 'transfer', amount: 500000, accountId: 'card', toAccountId: 'jar', date });
    if (d.getDate() === 15) add({ type: 'transfer', amount: 100000, accountId: 'card', toAccountId: 'cash', note: 'банкомат', date });
  }
  S.budgets.total = 2500000;
  S.budgets['e-cafe'] = 300000;
  S.budgets['e-taxi'] = 150000;
  touchBudgets();
  const nm = shiftMonth(today().slice(0, 7), 1);
  upsert('recurring', { id: uid(), type: 'expense', amount: 29900, accountId: 'card', categoryId: 'e-subs', note: 'Spotify', freq: 'month', day: 3, nextDate: `${nm}-03`, auto: true });
  upsert('recurring', { id: uid(), type: 'expense', amount: 25000, accountId: 'card', categoryId: 'e-mobile', note: 'Київстар', freq: 'month', day: 10, nextDate: today(), auto: false });
  upsert('templates', { id: uid(), type: 'expense', amount: 8500, accountId: 'card', categoryId: 'e-cafe', note: 'кава' });
  upsert('templates', { id: uid(), type: 'expense', amount: 1500, accountId: 'card', categoryId: 'e-transport', note: 'метро' });
  save();
}

/* ---------- Монобанк ---------- */
const monoUi = { state: 'idle', msg: '', progress: null, abort: null, summary: null, choose: false };
let wakeLock = null;
const UAH_ONLY = (x) => x.currencyCode === Mono.UAH;

function slimInfo(info) {
  return {
    name: info.name,
    accounts: (info.accounts || []).map(({ id, type, currencyCode, balance, creditLimit, maskedPan }) => ({ id, type, currencyCode, balance, creditLimit, maskedPan })),
    jars: (info.jars || []).map(({ id, title, currencyCode, balance, goal }) => ({ id, title, currencyCode, balance, goal })),
  };
}
function monoAccLabel(info, id) {
  const card = info.accounts.find((a) => a.id === id);
  if (card) return Mono.cardName(card);
  return (info.jars || []).find((j) => j.id === id)?.title || 'Рахунок';
}
function ensureCashAccount() {
  let a = S.accounts.find((x) => x.type === 'cash' && !x.archived) || S.accounts.find((x) => x.type === 'cash');
  if (!a) a = upsert('accounts', { id: uid(), name: 'Готівка', type: 'cash', initial: 0 });
  return a.id;
}
// Прив'язка рахунків Монобанку до рахунків Гаманця (за monoId; вільні стартові рахунки використовуються повторно).
function monoLinkAccounts(info, ids) {
  const links = {};
  const cardCount = ids.filter((id) => info.accounts.some((a) => a.id === id)).length;
  for (const id of ids) {
    const card = info.accounts.find((a) => a.id === id);
    const jar = (info.jars || []).find((j) => j.id === id);
    let a = S.accounts.find((x) => x.monoId === id);
    a = a ? { ...a } : null;
    if (!a) {
      const used = (x) => S.tx.some((t) => t.accountId === x.id || t.toAccountId === x.id);
      if (card) {
        const free = S.accounts.find((x) => x.type === 'card' && !x.monoId);
        a = free ? { ...free } : { id: uid(), type: 'card', initial: 0 };
        if (!free || cardCount > 1) a.name = `Монобанк ${Mono.cardName(card)}`;
      } else {
        const free = S.accounts.find((x) => x.type === 'jar' && !x.monoId && !used(x));
        a = free ? { ...free } : { id: uid(), type: 'jar', initial: 0 };
        a.name = jar.title;
      }
      a.monoId = id;
    }
    if (jar && jar.goal) a.goal = jar.goal;
    a.archived = false;
    upsert('accounts', a);
    links[id] = a.id;
  }
  return links;
}
function monoTx(it, extra) {
  return {
    id: 'mono-' + it.id, externalId: it.id, source: 'mono', mcc: it.mcc,
    amount: Math.abs(it.amount),
    place: String(it.description || '').replace(/\s+/g, ' ').trim().slice(0, 60),
    note: String(it.comment || '').replace(/\s+/g, ' ').trim().slice(0, 120),
    date: isoDate(new Date(it.time * 1000)), createdAt: it.time * 1000,
    ...extra,
  };
}
const BANK_SOURCES = ['mono', 'p24'];
const isBank = (t) => BANK_SOURCES.includes(t.source);
// Вивчені категорії: останній вибір для такого самого місця чи опису.
// Спершу те, що обрав ти (ручні та виправлені записи), потім автоматичні.
function learnedCategories() {
  const learned = new Map();
  const sorted = sortTx(S.tx);
  const human = (t) => (!isBank(t) && t.source !== 'sms') || (t.edited && !t.merged);
  for (const t of [...sorted.filter(human), ...sorted.filter((x) => !human(x))]) {
    const k = `${t.type}|${(t.place || t.note || '').toLowerCase()}`;
    if ((t.place || t.note) && t.categoryId && cat(t.categoryId) && !cat(t.categoryId).archived && !learned.has(k)) learned.set(k, t.categoryId);
  }
  return learned;
}
const okCat = (id, kind) => (cat(id) && !cat(id).archived ? id : catsOf(kind).find((c) => c.id === `${kind[0]}-other`)?.id || catsOf(kind)[0]?.id);
// Витрата на одній своїй картці + такий самий дохід на іншій у межах 10 хв = переказ між картками.
function linkOwnTransfers(recs) {
  let n = 0;
  for (const r of recs) {
    const cur = S.tx.find((t) => t.id === r.id);
    if (!cur || cur.type === 'transfer') continue;
    const other = S.tx.find((t) => t.id !== cur.id && isBank(t) && t.type !== 'transfer' && t.type !== cur.type && t.amount === cur.amount
      && t.accountId !== cur.accountId && Math.abs((t.createdAt || 0) - (cur.createdAt || 0)) <= 10 * 60000
      && ['card', 'jar'].includes(acc(t.accountId)?.type) && ['card', 'jar'].includes(acc(cur.accountId)?.type));
    if (!other) continue;
    const exp = cur.type === 'expense' ? cur : other;
    const inc = cur.type === 'expense' ? other : cur;
    const tr = { ...exp, type: 'transfer', toAccountId: inc.accountId, edited: true };
    delete tr.categoryId;
    upsert('tx', tr);
    removeRec('tx', inc.id);
    n++;
  }
  return n;
}
function monoConvert(byMono, links) {
  const all = [];
  for (const [mid, items] of Object.entries(byMono)) for (const it of items) all.push({ ...it, acc: links[mid] });
  all.sort((a, b) => a.time - b.time);
  const learned = learnedCategories();
  const used = new Set();
  const out = [];
  // Перекази між власними рахунками: −X на одному і +X на іншому в межах 5 хвилин.
  for (const a of all) {
    if (used.has(a.id) || a.amount >= 0) continue;
    const b = all.find((x) => !used.has(x.id) && x.acc !== a.acc && x.amount === -a.amount && Math.abs(x.time - a.time) <= 300);
    if (b) { used.add(a.id); used.add(b.id); out.push(monoTx(a, { type: 'transfer', accountId: a.acc, toAccountId: b.acc })); }
  }
  let cashId = null;
  for (const it of all) {
    if (used.has(it.id)) continue;
    const base = monoTx(it, {});
    const key = (type) => learned.get(`${type}|${(base.place || base.note).toLowerCase()}`);
    if (Mono.isCash(it.mcc)) {
      cashId = cashId || ensureCashAccount();
      out.push({ ...base, type: 'transfer', accountId: it.amount < 0 ? it.acc : cashId, toAccountId: it.amount < 0 ? cashId : it.acc });
    } else if (it.amount < 0) {
      out.push({ ...base, type: 'expense', accountId: it.acc, categoryId: okCat(key('expense') || aiCat(base.place) || Mono.mccCategory(it.mcc), 'expense') });
    } else {
      const d = `${base.place} ${base.note}`.toLowerCase();
      const c = /кешбек|cashback|кешбэк/.test(d) ? 'i-cashback'
        : /зарплат|заробітн|аванс|salary/.test(d) ? 'i-salary'
        : key('income') || (Mono.mccCategory(it.mcc) === 'e-p2p' ? 'i-p2p' : 'i-other');
      out.push({ ...base, type: 'income', accountId: it.acc, categoryId: okCat(c, 'income') });
    }
  }
  return out;
}
function bankApply(list) {
  const res = { added: 0, updated: 0, merged: 0, recs: [] };
  const manual = S.tx.filter((t) => !isBank(t));
  const matched = new Set();
  for (const r of list) {
    if (S.deleted[r.id]) continue;
    const ex = S.tx.find((t) => t.id === r.id);
    if (ex) {
      if (!ex.edited && (ex.amount !== r.amount || ex.date !== r.date)) { upsert('tx', { ...ex, amount: r.amount, date: r.date }); res.updated++; }
      continue;
    }
    // Ручний запис тієї ж операції замінюємо імпортованим, зберігаючи категорію й коментар.
    const dup = manual.find((t) => !matched.has(t.id) && t.type === r.type && t.amount === r.amount && t.accountId === r.accountId
      && (r.type !== 'transfer' || t.toAccountId === r.toAccountId) && Math.abs(parseDate(t.date) - parseDate(r.date)) <= 86400000);
    if (dup) {
      matched.add(dup.id);
      removeRec('tx', dup.id);
      if (dup.categoryId && r.type !== 'transfer') r.categoryId = dup.categoryId;
      if (dup.note) r.note = dup.note;
      if (dup.place) r.place = dup.place;
      if (dup.tags?.length) r.tags = dup.tags;
      r.edited = true;
      r.merged = true;
      res.merged++;
    }
    upsert('tx', r);
    res.added++;
    res.recs.push(r);
  }
  return res;
}
// Баланс у Гаманці = реальний баланс у Монобанку (власні кошти, без кредитного ліміту).
function monoAlign(info, links) {
  for (const [mid, accId] of Object.entries(links)) {
    const src = info.accounts.find((a) => a.id === mid) || (info.jars || []).find((j) => j.id === mid);
    const a = acc(accId);
    if (!src || !a) continue;
    const target = (src.balance || 0) - (src.creditLimit || 0);
    const effect = balance(accId) - (a.initial || 0);
    if (a.initial !== target - effect) upsert('accounts', { ...a, initial: target - effect });
  }
}
function monoRefreshUi() {
  if (document.activeElement?.closest?.('#mono-form, #mono-choose, .budgets, #sync-form')) return;
  if (ui.view === 'settings' || ui.view === 'home') render();
}
const fmtRange = (w) => {
  const a = new Date(w.from * 1000), b = new Date(w.to * 1000);
  return `${a.getDate()} ${MONTHS_GEN[a.getMonth()]} – ${b.getDate()} ${MONTHS_GEN[b.getMonth()]}`;
};
function monthsAgoStart(months) {
  const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); d.setMonth(d.getMonth() - (months - 1));
  return Math.floor(d.getTime() / 1000);
}
async function monoConnect(token) {
  Mono.setCfg({ token, info: null, selected: null, lastImport: null, lastTo: null });
  monoUi.state = 'connecting'; monoUi.msg = '';
  monoRefreshUi();
  try {
    const info = await Mono.clientInfo();
    Mono.setCfg({ info: slimInfo(info) });
    monoUi.state = 'idle'; monoUi.choose = true;
  } catch (e) {
    Mono.clear();
    monoUi.state = 'idle'; monoUi.msg = e.message;
  }
  render();
}
// Нові гривневі картки й банки, яких ще не було, коли ти обирав рахунки.
function monoNewIds(info, c = Mono.cfg()) {
  if (!info || !c.selected) return [];
  const known = new Set(c.known || c.selected);
  return [...info.accounts.filter(UAH_ONLY), ...(info.jars || []).filter(UAH_ONLY)].map((x) => x.id).filter((id) => !known.has(id));
}
const monoAllIds = (info) => [...info.accounts.filter(UAH_ONLY), ...(info.jars || []).filter(UAH_ONLY)].map((x) => x.id);
function monoNewLabel(info, ids) {
  return ids.map((id) => { const a = info.accounts.find((x) => x.id === id); return a ? `картка ${Mono.cardName(a)}` : `банка «${monoAccLabel(info, id)}»`; }).join(', ');
}
function monoNewBanner(where) {
  const c = Mono.cfg();
  const ids = monoNewIds(c.info, c);
  if (!ids.length || monoUi.state === 'importing') return '';
  return `<div class="card pad mono-new ${where}">
    <p><b>У Монобанку з'явилась ${esc(monoNewLabel(c.info, ids))}.</b> Додати в Гаманець і підтягнути її операції за 4 місяці?</p>
    <div class="btn-row"><button class="btn" data-action="mono-add-new">Додати</button><button class="btn ghost" data-action="mono-skip-new">Не треба</button></div>
  </div>`;
}
async function monoImport({ months, refresh = false, only = null } = {}) {
  if (monoUi.state === 'importing' || !Mono.connected()) return;
  const ctl = new AbortController();
  Object.assign(monoUi, { state: 'importing', msg: '', abort: ctl, choose: false, progress: { step: 0, total: 1, label: 'Отримую рахунки…' } });
  monoRefreshUi();
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { wakeLock = null; }
  const opts = { signal: ctl.signal, onWait: (until) => { monoUi.progress.waitUntil = until; monoRefreshUi(); } };
  try {
    const info = slimInfo(await Mono.clientInfo(opts));
    Mono.setCfg({ info });
    const c = Mono.cfg();
    const ids = (only || c.selected || []).filter((id) => info.accounts.some((a) => a.id === id) || info.jars.some((j) => j.id === id));
    const fresh = monoNewIds(info, c);
    if (fresh.length && !only) toast(`У Монобанку нова ${monoNewLabel(info, fresh)}. Додати можна в «Більше → Монобанк».`);
    if (!ids.length) throw new Mono.MonoError('none', 'Не обрано жодного рахунку Монобанку.');
    const links = monoLinkAccounts(info, ids);
    save();
    const to = Math.floor(Date.now() / 1000);
    // Звідки оновлювати: з минулого імпорту на цьому пристрої, інакше з найсвіжішої операції Монобанку в даних.
    const lastMono = Math.floor(Math.max(0, ...S.tx.filter((t) => t.source === 'mono').map((t) => t.createdAt || 0)) / 1000);
    const lastTo = c.lastTo || (lastMono > Date.now() / 1000 - 31 * Mono.DAY ? lastMono : 0);
    const from = refresh && lastTo && !only ? lastTo - 2 * Mono.DAY : monthsAgoStart(months || 4);
    const wins = Mono.windows(from, to);
    const total = wins.length * ids.length;
    const sum = { added: 0, updated: 0, merged: 0 };

    let step = 0;
    for (const w of wins) {
      const byMono = {};
      for (const id of ids) {
        monoUi.progress = { step, total, label: `${monoAccLabel(info, id)} · ${fmtRange(w)}` };
        monoRefreshUi();
        byMono[id] = await Mono.statement(id, w.from, w.to, opts);
        step++;
      }
      const r = bankApply(monoConvert(byMono, links));
      linkOwnTransfers(r.recs);
      for (const k in sum) sum[k] += r[k];
      save();
    }
    monoAlign(info, links);
    save();
    // Імпорт лише нових рахунків не оновлює дату для решти, щоб не лишилось пропуску.
    if (!only) Mono.setCfg({ lastImport: Date.now(), lastTo: to, firstFrom: Math.min(c.firstFrom || from, from) });
    monoUi.summary = sum;
    if (!refresh || sum.added) toast(`Монобанк: додано ${sum.added} операцій${sum.merged ? `, ${sum.merged} ручних замінено` : ''}`);
  } catch (e) {
    console.warn(e);
    if (e.code !== 'abort') { monoUi.msg = e.message; if (!refresh || e.code === 'token') toast(e.message); }
    else toast('Імпорт зупинено. Уже завантажене збережено.');
  } finally {
    monoUi.state = 'idle'; monoUi.abort = null; monoUi.progress = null;
    try { await wakeLock?.release(); } catch { /* ок */ }
    wakeLock = null;
    render();
  }
}
function monoAutoRefresh() {
  const c = Mono.cfg();
  if (!c.token || !c.selected?.length || !c.lastImport || monoUi.state !== 'idle' || !navigator.onLine) return;
  if (Date.now() - c.lastImport > 55 * 60 * 1000) monoImport({ refresh: true });
}
setInterval(() => {
  const el = document.getElementById('mono-wait');
  const until = monoUi.progress?.waitUntil;
  if (el && until) { const s = Math.max(0, Math.ceil((until - Date.now()) / 1000)); el.textContent = s ? `наступний запит через ${s} с (ліміт Монобанку)` : ''; }
}, 1000);

function monoProgressHtml(compact = false) {
  const p = monoUi.progress || { step: 0, total: 1, label: '' };
  const wait = p.waitUntil && p.waitUntil > Date.now() ? `наступний запит через ${Math.ceil((p.waitUntil - Date.now()) / 1000)} с (ліміт Монобанку)` : '';
  return `<div class="mono-progress ${compact ? 'compact' : ''}">
    <div class="mono-progress-top"><b>Імпорт з Монобанку</b><span>${p.step} з ${p.total}</span></div>
    ${progress(p.step, p.total, { inverse: true })}
    <p class="small">${esc(p.label)}</p>
    <p class="small muted" id="mono-wait">${wait}</p>
    ${compact ? '' : `<p class="small muted">Не закривай застосунок до кінця імпорту. Уже завантажене зберігається одразу.</p>`}
    <button class="btn ghost sm" data-action="mono-cancel">Зупинити</button>
  </div>`;
}
function monoEta() {
  const f = document.getElementById('mono-choose');
  const el = document.getElementById('mono-eta');
  if (!f || !el) return;
  const n = f.querySelectorAll('input[name=acc]:checked').length;
  const from = monthsAgoStart(Number(f.months.value));
  const req = Mono.windows(from, Math.floor(Date.now() / 1000)).length * n;
  el.textContent = n ? `Запитів до Монобанку: ${req}. Займе приблизно ${Math.max(1, req)} хв, бо банк дозволяє один запит на хвилину.` : '';
}
/* ---------- SMS Привату: миттєвий запис операцій ---------- */
const SMS_URL = () => location.origin + location.pathname + '#sms=';
const aiCat = (text) => (Brands.isAI(text) && cat('e-subs-ai') && !cat('e-subs-ai').archived ? 'e-subs-ai' : null);
// Підганяє початковий залишок так, щоб баланс рахунку дорівнював банківському.
function alignBalance(accId, bankBalance) {
  const a = acc(accId);
  if (!a || bankBalance == null) return;
  const effect = balance(accId) - (a.initial || 0);
  if (a.initial !== bankBalance - effect) upsert('accounts', { ...a, initial: bankBalance - effect });
}
function smsAccount(card) {
  if (card) return p24Accounts([card])[card];
  const p24 = S.accounts.find((a) => a.p24Card !== undefined && !a.archived);
  return p24 ? p24.id : p24Accounts([''])[''];
}
// SMS → чернетка операції (ще не збережена).
function smsDraft(text) {
  const r = Sms.parse(text);
  if (!r.amount && !r.fx) return { r, rec: null };
  const accountId = smsAccount(r.card);
  let amount = r.amount || null;
  // Оплата у валюті: суму в гривнях беремо з різниці залишків, якщо вона правдоподібна.
  if (!amount && r.fx && r.balance != null) {
    const diff = r.type === 'income' ? r.balance - balance(accountId) : balance(accountId) - r.balance;
    if (diff > r.fx.amount * 25 && diff < r.fx.amount * 70) amount = diff;
  }
  const base = { id: 'sms-' + r.hash, source: 'sms', amount, date: today(), createdAt: now(), note: '' };
  if (r.fx) base.fx = r.fx;
  let rec;
  if (r.cash) {
    const cashId = ensureCashAccount();
    rec = { ...base, type: 'transfer', accountId: r.type === 'income' ? cashId : accountId, toAccountId: r.type === 'income' ? accountId : cashId };
  } else {
    const type = r.type;
    const place = r.merchant || '';
    const known = learnedCategories().get(`${type}|${place.toLowerCase()}`);
    rec = { ...base, type, accountId, place, categoryId: okCat(known || (type === 'expense' && aiCat(place)) || Privat.guessCategory(place, '', type === 'income'), type) };
  }
  return { r, rec };
}
function smsImport(text) {
  const { r, rec } = smsDraft(text);
  if (!rec) { toast('Не схоже на SMS про операцію: не знайшов суму.'); return null; }
  if (S.tx.some((t) => t.id === rec.id) || S.deleted[rec.id]) { toast('Цю SMS уже додано'); return null; }
  // Без суми в гривнях (валюта, а залишку немає) — просимо уточнити.
  if (!rec.amount) { txSheet(rec); toast('Уточни суму в гривнях'); return rec; }
  upsert('tx', rec);
  if (r.balance != null) alignBalance(rec.type === 'transfer' && r.type === 'income' ? rec.toAccountId : rec.accountId, r.balance);
  persist();
  if (Sync.configured()) doSync(); 
  render();
  const what = rec.type === 'transfer' ? txTitle(rec) : niceName(rec.place) || cat(rec.categoryId)?.name;
  toast(`Приват24: ${what} ${rec.type === 'income' ? '+' : '−'}${money(rec.amount)}`);
  return rec;
}
function smsIncoming(text) {
  const rec = smsImport(text);
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (rec && !standalone && !Sync.configured() && /iPhone|iPad/.test(navigator.userAgent)) {
    openSheet(`${sheetHead('Операцію додано в Safari')}
      <div class="txform"><p>Команда відкрила Гаманець у Safari, а в iPhone дані Safari й застосунку на головному екрані окремі.</p>
      <p>Щоб SMS потрапляли в застосунок, увімкни тут синхронізацію з тими самими токеном і паролем: «Більше → Синхронізація».</p>
      <div class="sheet-actions"><button type="button" class="btn big" data-action="close-sheet">Зрозуміло</button></div></div>`);
  }
}
function smsTestSheet() {
  openSheet(`${sheetHead('Перевірити SMS')}
    <div class="txform">
      <label class="field"><span>Текст SMS від Привату</span><textarea id="sms-text" rows="4" placeholder="Встав сюди SMS про списання"></textarea></label>
      <div id="sms-preview" class="sms-preview muted small">Тут буде видно, як Гаманець зрозумів SMS.</div>
      <div class="sheet-actions"><button type="button" class="btn ghost" data-action="close-sheet">Закрити</button><button type="button" class="btn big" id="sms-add" disabled>Додати операцію</button></div>
    </div>`, (sheet) => {
    const ta = sheet.querySelector('#sms-text'), out = sheet.querySelector('#sms-preview'), add = sheet.querySelector('#sms-add');
    ta.addEventListener('input', () => {
      const text = ta.value.trim();
      if (!text) { out.textContent = 'Тут буде видно, як Гаманець зрозумів SMS.'; add.disabled = true; return; }
      const r = Sms.parse(text);
      const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
      const fx = r.fx ? `${(r.fx.amount / 100).toFixed(2)} ${r.fx.cur}` : '';
      out.innerHTML = `<dl>
        ${row('Тип', r.cash ? 'Зняття готівки' : r.type === 'income' ? 'Зарахування' : 'Списання')}
        ${row('Сума', r.amount ? money(r.amount) + (fx ? ` (${fx})` : '') : fx ? `${fx}, у гривнях — з різниці залишку` : '<b class="neg">не знайдено</b>')}
        ${row('Де', esc(r.merchant || '—'))}
        ${r.cash ? '' : row('Категорія', esc(catPath(okCat(aiCat(r.merchant) || Privat.guessCategory(r.merchant || '', '', r.type === 'income'), r.type))))}
        ${row('Картка', r.card ? '··' + r.card : '—')}
        ${row('Залишок', r.balance != null ? money(r.balance) : '—')}
      </dl>${r.issues.length ? `<p class="form-error">${r.issues.map(esc).join(' ')}</p>` : ''}`;
      add.disabled = !(r.amount || r.fx);
    });
    add.addEventListener('click', () => { closeSheet(); smsImport(ta.value.trim()); });
    ta.focus();
  });
}
function smsCard() {
  return `<div class="sms-box">
    <p class="label">Миттєво з SMS</p>
    <p>Кожна SMS Привату про списання одразу стає операцією з точною сумою, а баланс картки звіряється з банком. Налаштовується один раз у застосунку «Команди» на iPhone:</p>
    <ol class="steps">
      <li>«Команди» → «Автоматизація» → «+» → «Повідомлення» (Message).</li>
      <li>Обери відправника SMS Привату (або умову «Повідомлення містить» зі словом, яке є в кожній їхній SMS) і ввімкни «Запускати одразу» (Run Immediately).</li>
      <li>Додай дію «URL» з адресою нижче і встав у кінець змінну «Вміст повідомлення», закодовану через «Кодувати URL» (URL Encode).</li>
      <li>Додай дію «Відкрити URL-адреси» (Open URLs).</li>
    </ol>
    <div class="copy-row"><code>${esc(SMS_URL())}</code><button type="button" class="btn sm ghost" data-action="sms-copy">Копіювати</button></div>
    <p class="muted small">Команда відкриває Гаманець у Safari. Щоб операції потрапляли в застосунок на головному екрані, увімкни в Safari синхронізацію з тими самими токеном і паролем. Пізніше виписка з Приват24 не продублює ці операції, а лише уточнить їх.</p>
    <div class="btn-row"><button type="button" class="btn ghost" data-action="sms-test">Перевірити SMS</button></div>
  </div>`;
}

/* ---------- підписки: автоматичне виявлення ---------- */
const SUBS_HIDDEN = 'hamanets.subs.hidden';
const subsHidden = () => { try { return JSON.parse(localStorage.getItem(SUBS_HIDDEN)) || []; } catch { return []; } };
const SUBS_CATS = ['e-subs', 'e-photo-soft'];
const isSubsCat = (id) => SUBS_CATS.some((c) => inCat(id, c));
const BRAND_NAMES = {
  'openai.com': 'ChatGPT', 'claude.ai': 'Claude', 'midjourney.com': 'Midjourney', 'perplexity.ai': 'Perplexity', 'cursor.com': 'Cursor',
  'elevenlabs.io': 'ElevenLabs', 'runwayml.com': 'Runway', 'x.ai': 'Grok', 'youtube.com': 'YouTube', 'spotify.com': 'Spotify', 'netflix.com': 'Netflix',
  'adobe.com': 'Adobe', 'apple.com': 'Apple', 'google.com': 'Google', 'notion.so': 'Notion', 'figma.com': 'Figma', 'canva.com': 'Canva',
  'github.com': 'GitHub', 'megogo.net': 'MEGOGO', 'sweet.tv': 'SWEET.TV', 'dropbox.com': 'Dropbox', 'microsoft.com': 'Microsoft',
  'kyivstar.ua': 'Київстар', 'vodafone.ua': 'Vodafone', 'lifecell.ua': 'lifecell', 'duolingo.com': 'Duolingo', 'patreon.com': 'Patreon',
};
const CADENCE = { week: { lo: 6, hi: 8, perMonth: 52 / 12, grace: 4, label: 'щотижня' }, month: { lo: 26, hi: 35, perMonth: 1, grace: 10, label: 'щомісяця' }, year: { lo: 350, hi: 380, perMonth: 1 / 12, grace: 25, label: 'щороку' } };
const niceName = (place) => BRAND_NAMES[Brands.domainFor(place)] || String(place || '').slice(0, 28);
function subKey(t) {
  const text = t.place || t.note || '';
  const d = Brands.domainFor(text);
  if (d) return { key: d, domain: d };
  const k = text.toLowerCase().replace(/['’ʼ`]/g, '').replace(/[^\p{L}\s]+/gu, ' ').trim().split(/\s+/).slice(0, 3).join(' ');
  return k.length >= 3 ? { key: k } : null;
}
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const DAY_MS = 86400000;
function detectSubs() {
  const since = isoDate(new Date(Date.now() - 400 * DAY_MS));
  const groups = new Map();
  for (const t of S.tx) {
    if (t.type !== 'expense' || t.date < since || inCat(t.categoryId, 'e-p2p')) continue;
    const k = subKey(t);
    if (!k) continue;
    if (!groups.has(k.key)) groups.set(k.key, { ...k, list: [] });
    groups.get(k.key).list.push(t);
  }
  const hidden = new Set(subsHidden());
  const td = today();
  const out = [];
  for (const g of groups.values()) {
    // Різні тарифи в одного сервісу (кілька підписок Apple чи Google) — окремі підписки.
    const clusters = [];
    for (const t of [...g.list].sort((a, b) => a.amount - b.amount)) {
      const c = clusters.find((x) => t.amount <= x.base * 1.5);
      if (c) c.items.push(t); else clusters.push({ base: t.amount, items: [t] });
    }
    clusters.forEach((cl, i) => {
      const items = sortTx(cl.items).reverse();
      const subsCat = items.some((t) => isSubsCat(t.categoryId));
      const gaps = items.slice(1).map((t, j) => Math.round((parseDate(t.date) - parseDate(items[j].date)) / DAY_MS)).filter((x) => x > 2);
      const med = gaps.length ? median(gaps) : null;
      let cad = med ? Object.keys(CADENCE).find((k) => med >= CADENCE[k].lo && med <= CADENCE[k].hi) : null;
      if (!cad) {
        if (!subsCat || (med && med > 35 && med < 350)) return;
        cad = 'month';
      }
      if (!subsCat) {
        // Поза категорією «Підписки» — лише справді регулярні платежі з майже однаковою сумою.
        const ok = gaps.filter((x) => x >= CADENCE[cad].lo && x <= CADENCE[cad].hi).length;
        const amts = items.map((t) => t.amount);
        if (items.length < 3 || ok / gaps.length < 0.7 || Math.max(...amts) > Math.min(...amts) * 1.15) return;
      }
      const last = items[items.length - 1], prev = items[items.length - 2];
      const C = CADENCE[cad];
      const next = advance(last.date, cad, parseDate(last.date).getDate());
      const stopped = td > isoDate(new Date(parseDate(next).getTime() + C.grace * DAY_MS));
      const recent = items.slice(-3);
      const avg = Math.round(recent.reduce((s, t) => s + t.amount, 0) / recent.length);
      let change = 0;
      if (prev) {
        const [a, b] = last.fx && prev.fx && last.fx.cur === prev.fx.cur ? [last.fx.amount, prev.fx.amount] : [last.amount, prev.amount];
        change = b ? (a - b) / b : 0;
      }
      const id = g.key + (clusters.length > 1 ? '#' + cl.base : '');
      out.push({
        id, items, last, prev, cad, next, stopped, change,
        name: (g.domain && BRAND_NAMES[g.domain]) || last.place || last.note || g.key,
        monthly: Math.round(avg * C.perMonth),
        ai: (g.domain && Brands.isAI(g.domain)) || inCat(last.categoryId, 'e-subs-ai'),
        hidden: hidden.has(id),
      });
    });
  }
  return out.sort((a, b) => b.monthly - a.monthly);
}
const fxLabel = (fx) => (fx ? `${(fx.amount / 100).toFixed(2).replace('.', ',')} ${{ USD: '$', EUR: '€' }[fx.cur] || fx.cur}` : '');
const shortDate = (d) => { const x = parseDate(d); return `${x.getDate()} ${MONTHS_GEN[x.getMonth()]}`; };
function subRow(s) {
  const sub = s.stopped ? `не списувалось з ${shortDate(s.next)}` : `${CADENCE[s.cad].label} · ${s.next === today() ? 'сьогодні' : s.next < today() ? 'мало бути ' + shortDate(s.next) : 'наступне ' + shortDate(s.next)}`;
  const extra = [acc(s.last.accountId)?.name, s.last.fx ? fxLabel(s.last.fx) : ''].filter(Boolean).join(' · ');
  return `<button class="tx" data-action="sub-open" data-id="${esc(s.id)}">${txTile(s.last)}
    <span class="tx-main"><span class="tx-title">${esc(s.name)}${s.change >= 0.08 && !s.stopped ? ' <em class="badge-up">+' + Math.round(s.change * 100) + '%</em>' : ''}</span><span class="tx-sub">${esc(sub)}${extra ? ' · ' + esc(extra) : ''}</span></span>
    <span class="tx-amt ${s.stopped ? 'neutral' : ''}">${money(s.last.amount)}${s.cad !== 'month' ? `<em class="per">${s.cad === 'year' ? '/рік' : '/тижд'}</em>` : ''}</span>
  </button>`;
}
function viewSubs() {
  const all = detectSubs();
  const vis = all.filter((s) => !s.hidden);
  const active = vis.filter((s) => !s.stopped);
  const stopped = vis.filter((s) => s.stopped);
  const monthly = active.reduce((x, s) => x + s.monthly, 0);
  const aiM = active.filter((s) => s.ai).reduce((x, s) => x + s.monthly, 0);
  const td = today();
  const in30 = isoDate(new Date(Date.now() + 30 * DAY_MS)), in14 = isoDate(new Date(Date.now() + 14 * DAY_MS));
  const upcoming = active.filter((s) => s.next <= in30).sort((a, b) => (a.next < b.next ? -1 : 1));
  // Попередження: подорожчання і нестача грошей на картці до найближчих списань.
  const warn = [];
  for (const s of active) if (s.change >= 0.08 && s.last.date >= isoDate(new Date(Date.now() - 45 * DAY_MS))) warn.push(`<b>${esc(s.name)}</b> подорожчав на ${Math.round(s.change * 100)}%: ${money(s.prev.amount)} → ${money(s.last.amount)}.`);
  const byAcc = {};
  for (const s of active) if (s.next <= in14) (byAcc[s.last.accountId] ||= []).push(s);
  for (const [id, list] of Object.entries(byAcc)) {
    const need = list.reduce((x, s) => x + s.last.amount, 0), have = balance(id);
    if (acc(id) && have < need) warn.push(`На «${esc(acc(id).name)}» ${money(have)}, а до ${shortDate(list[list.length - 1].next)} спишеться ${money(need)}. Поповни картку на ${money(need - have)}.`);
  }
  for (const s of stopped) if (s.next >= isoDate(new Date(Date.now() - 60 * DAY_MS))) warn.push(`<b>${esc(s.name)}</b> не списувався з ${shortDate(s.next)}. Якщо скасував — усе добре, інакше перевір картку.`);
  const groups = [['ШІ-сервіси', active.filter((s) => s.ai)], ['Інші підписки', active.filter((s) => !s.ai)]].filter(([, l]) => l.length);
  const hiddenN = all.filter((s) => s.hidden).length;
  return `
  ${statsTabs()}
  ${vis.length ? `<section class="hero">
    <p class="hero-label">Підписки на місяць</p>
    <p class="hero-num">${money(monthly, { short: true })}</p>
    <div class="hero-row"><div><span>На рік</span><b>${money(monthly * 12, { short: true })}</b></div><div><span>З них ШІ</span><b>${money(aiM, { short: true })}</b></div><div><span>Активних</span><b>${active.length}</b></div></div>
  </section>
  ${warn.length ? `<div class="card pad sub-warn">${warn.map((w) => `<p>${w}</p>`).join('')}</div>` : ''}
  <div class="grid-2">
    <section>
      ${upcoming.length ? `<header class="sec-head"><h2>Найближчі списання</h2><span class="muted">30 днів</span></header>
      <div class="card list">${upcoming.map((s) => `<div class="tx">${txTile(s.last)}<span class="tx-main"><span class="tx-title">${esc(s.name)}</span><span class="tx-sub">${s.next === td ? 'сьогодні' : s.next < td ? 'мало бути ' + shortDate(s.next) : dayLabel(s.next)} · ${esc(acc(s.last.accountId)?.name || '')}</span></span><span class="tx-amt">≈ ${money(s.last.amount)}</span></div>`).join('')}</div>` : ''}
    </section>
    <section>
      ${groups.map(([title, list]) => `<header class="sec-head"><h2>${title}</h2><span class="muted">${money(list.reduce((x, s) => x + s.monthly, 0), { short: true })}/міс</span></header>
      <div class="card list">${list.map(subRow).join('')}</div>`).join('')}
      ${stopped.length ? `<header class="sec-head"><h2>Більше не списуються</h2></header><div class="card list">${stopped.map(subRow).join('')}</div>` : ''}
      ${hiddenN ? `<p class="muted small sub-hidden">Приховано: ${hiddenN}. <button class="link" data-action="subs-unhide">Показати знову</button></p>` : ''}
    </section>
  </div>
  <p class="muted small">Підписки визначаються автоматично: категорія «Підписки» або однакові платежі щотижня, щомісяця чи щороку. Тапни на підписку, щоб побачити історію або прибрати її зі списку.</p>`
  : empty('Підписок поки не видно', 'Щойно з картки спишеться сервіс із категорії «Підписки» або повториться однаковий платіж, він з\'явиться тут. Швидше за все — через SMS чи виписку Приват24.')}`;
}
function subSheet(id) {
  const s = detectSubs().find((x) => x.id === id);
  if (!s) return;
  const year = s.items.filter((t) => t.date >= isoDate(new Date(Date.now() - 365 * DAY_MS))).reduce((x, t) => x + t.amount, 0);
  openSheet(`${sheetHead(s.name)}
    <div class="txform">
      <div class="card pad kpis">
        <div><span>Як часто</span><b>${CADENCE[s.cad].label}</b></div>
        <div><span>${s.stopped ? 'Мало бути' : 'Наступне'}</span><b>${shortDate(s.next)}</b></div>
        <div><span>На місяць</span><b>${money(s.monthly, { short: true })}</b></div>
        <div><span>За рік заплачено</span><b>${money(year, { short: true })}</b></div>
      </div>
      <p class="label">Списання</p>
      <div class="card list">${sortTx(s.items).slice(0, 12).map(txRow).join('')}</div>
      <div class="sheet-actions">
        <button type="button" class="btn ghost" data-action="sub-hide" data-id="${esc(s.id)}">Це не підписка</button>
        <button type="button" class="btn big" data-action="close-sheet">Готово</button>
      </div>
    </div>`);
}
function homeSubsCard() {
  const active = detectSubs().filter((s) => !s.hidden && !s.stopped);
  if (!active.length) return '';
  const next = [...active].sort((a, b) => (a.next < b.next ? -1 : 1))[0];
  return `<button class="card pad subs-strip" data-action="goto-subs">
    <span class="tile sm" style="--c:#111111;--t:#EFE6D8">${svgIcon('play')}</span>
    <span class="tx-main"><span class="tx-title">Підписки · ${money(active.reduce((x, s) => x + s.monthly, 0), { short: true })}/міс</span><span class="tx-sub">далі ${esc(next.name)}, ${next.next === today() ? 'сьогодні' : shortDate(next.next)} · ${money(next.last.amount, { short: true })}</span></span>
    ${icon('right')}
  </button>`;
}

/* ---------- Приват24 (імпорт файлу виписки) ---------- */
const P24_KEY = 'hamanets.p24';
const p24Cfg = () => { try { return JSON.parse(localStorage.getItem(P24_KEY)) || {}; } catch { return {}; } };
const p24SetCfg = (patch) => localStorage.setItem(P24_KEY, JSON.stringify({ ...p24Cfg(), ...patch }));

function p24Accounts(cards) {
  const links = {};
  for (const card of cards) {
    let a = S.accounts.find((x) => x.p24Card === card);
    if (!a) a = upsert('accounts', { id: uid(), name: card ? `Приват24 ··${card}` : 'Приват24', type: 'card', initial: 0, p24Card: card });
    else if (a.archived) upsert('accounts', { ...a, archived: false });
    links[card] = a.id;
  }
  return links;
}
function p24Convert(ops, links) {
  const learned = learnedCategories();
  let cashId = null;
  return ops.map((o) => {
    const accountId = links[o.card];
    const base = { id: o.id, externalId: o.id, source: 'p24', date: isoDate(new Date(o.time)), createdAt: o.time, amount: Math.abs(o.amount), place: o.desc.slice(0, 60), note: '' };
    if (o.cash) {
      cashId = cashId || ensureCashAccount();
      return { ...base, type: 'transfer', accountId: o.amount < 0 ? accountId : cashId, toAccountId: o.amount < 0 ? cashId : accountId };
    }
    const type = o.amount < 0 ? 'expense' : 'income';
    const known = learned.get(`${type}|${base.place.toLowerCase()}`);
    return { ...base, type, accountId, categoryId: okCat(known || (type === 'expense' && aiCat(base.place)) || o.categoryId, type) };
  });
}
// Баланс картки = залишок з найсвіжішого рядка виписки (якщо файл охоплює останні операції).
function p24Align(ops, links) {
  for (const [card, accId] of Object.entries(links)) {
    const last = ops.filter((o) => o.card === card && o.balance !== null).sort((a, b) => b.time - a.time)[0];
    if (!last) continue;
    const newest = Math.max(0, ...S.tx.filter((t) => t.accountId === accId || t.toAccountId === accId).map((t) => t.createdAt || 0));
    if (last.time < newest) continue;
    const a = acc(accId);
    const effect = balance(accId) - (a.initial || 0);
    if (a.initial !== last.balance - effect) upsert('accounts', { ...a, initial: last.balance - effect });
  }
}
function p24PickFile() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.xlsx,.csv,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv';
  inp.onchange = async () => {
    const file = inp.files[0];
    if (!file) return;
    try {
      const parsed = await Privat.parseFile(file);
      p24Preview(parsed, file.name);
    } catch (e) {
      console.warn(e);
      toast(e instanceof Privat.ImportError ? e.message : 'Не вдалося прочитати файл. Спробуй інший формат (Excel або CSV).');
    }
  };
  inp.click();
}
function p24Preview(parsed, name) {
  const { ops, skipped, cards } = parsed;
  const fresh = ops.filter((o) => !S.tx.some((t) => t.id === o.id) && !S.deleted[o.id]);
  const times = ops.map((o) => o.time);
  const from = new Date(Math.min(...times)), to = new Date(Math.max(...times));
  const exp = fresh.filter((o) => o.amount < 0 && !o.cash).reduce((s, o) => s - o.amount, 0);
  const byCat = {};
  for (const o of fresh) if (o.amount < 0 && !o.cash) byCat[o.categoryId] = (byCat[o.categoryId] || 0) + -o.amount;
  const top = Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 4);
  openSheet(`
    ${sheetHead('Виписка Приват24')}
    <div class="txform">
      <p class="muted small">${esc(name)}</p>
      <div class="card pad kpis">
        <div><span>Період</span><b>${from.getDate()} ${MONTHS_GEN[from.getMonth()]} – ${to.getDate()} ${MONTHS_GEN[to.getMonth()]}</b></div>
        <div><span>Картки</span><b>${cards.map((c) => (c ? '··' + c : '—')).join(', ')}</b></div>
        <div><span>Нових операцій</span><b>${fresh.length}</b></div>
        <div><span>Вже були</span><b>${ops.length - fresh.length}</b></div>
      </div>
      ${fresh.length ? `<p class="small">Нові витрати: <b>${money(exp)}</b>${top.length ? ' · найбільше: ' + top.map(([id, v]) => `${esc(catPath(id))} ${money(v, { short: true })}`).join(', ') : ''}</p>` : '<p>Усі операції з цього файлу вже імпортовано.</p>'}
      ${skipped.currency ? `<p class="muted small">Пропущено валютних операцій: ${skipped.currency}.</p>` : ''}
      <p class="muted small">Поповнення з власних карток (напр. з Монобанку) стануть переказами, а операції, які ти уже вносив вручну, не продублюються.</p>
      <div class="sheet-actions">
        <button type="button" class="btn ghost" data-action="close-sheet">Скасувати</button>
        ${fresh.length ? '<button type="button" class="btn big" id="p24-go">Імпортувати</button>' : ''}
      </div>
    </div>`, (sheet) => {
    sheet.querySelector('#p24-go')?.addEventListener('click', () => {
      const links = p24Accounts(cards);
      const res = bankApply(p24Convert(ops, links));
      const linked = linkOwnTransfers(res.recs);
      p24Align(ops, links);
      save();
      p24SetCfg({ lastImport: Date.now(), lastTo: Math.max(p24Cfg().lastTo || 0, to.getTime()) });
      closeSheet(); render();
      toast(`Приват24: додано ${res.added}${res.merged ? `, замінено ручних ${res.merged}` : ''}${linked ? `, переказів між картками ${linked}` : ''}`);
    });
  });
}
function p24Card() {
  const c = p24Cfg();
  const accs = S.accounts.filter((a) => a.p24Card !== undefined);
  const last = c.lastTo ? new Date(c.lastTo) : null;
  return `<div class="card pad mono">
    <p>У ПриватБанку немає відкритого API для карток фізосіб, тому імпорт іде через файл виписки.</p>
    <ol class="steps">
      <li>У Приват24 відкрий картку → «Виписка» (або «Усі послуги» → «Створити довідку» → «Виписка»).</li>
      <li>Обери період${last ? ` з <b>${last.getDate()} ${MONTHS_GEN[last.getMonth()]}</b> (тут закінчилася попередня виписка)` : ''} і формат <b>Excel</b> або <b>CSV</b>.</li>
      <li>Натисни «Обрати файл» і вибери завантажену виписку.</li>
    </ol>
    ${accs.length ? `<p class="muted small">Рахунки: ${accs.map((a) => esc(a.name)).join(', ')}. Останній імпорт: ${timeAgo(c.lastImport)}.</p>` : ''}
    <div class="btn-row"><button class="btn" data-action="p24-file">Обрати файл виписки</button></div>
    ${smsCard()}
  </div>`;
}

function autoUpdateHelp() {
  return `<details class="auto-help"><summary>Оновлення щогодини, навіть коли застосунок закритий</summary>
    <p>iPhone не дає вебзастосункам працювати у фоні, тому це робить GitHub: щогодини запускає Гаманець на своєму сервері, підтягує Монобанк і зберігає дані в твій зашифрований Gist. Коли відкриваєш застосунок, усе вже на місці.</p>
    <ol class="steps">
      <li>Синхронізація має бути ввімкнена («Більше → Синхронізація»).</li>
      <li>Відкрий <a class="link" href="https://github.com/pro100starter/pro100starter/settings/secrets/actions" target="_blank" rel="noopener">секрети репозиторію</a> і додай три: <b>MONO_TOKEN</b> — токен Монобанку, <b>GIST_TOKEN</b> — токен GitHub із синхронізації, <b>SYNC_PASSWORD</b> — пароль шифрування.</li>
      <li>Готово. Перевірити можна у вкладці Actions → «Автооновлення з Монобанку» → Run workflow.</li>
    </ol>
    <p class="muted small">Секрети GitHub зберігає зашифрованими, у журналах вони не показуються, а скрипт не виводить жодних твоїх даних. Токен Монобанку дає доступ лише на читання. Розклад GitHub приблизний: запуск буває на 10–20 хв пізніше.</p>
  </details>`;
}
function monoCard() {
  const c = Mono.cfg();
  if (monoUi.state === 'importing') return `<div class="card pad mono">${monoProgressHtml()}</div>`;
  if (!c.token || monoUi.state === 'connecting') {
    return `<div class="card pad mono">
      <p>Імпорт операцій з картки й банок. Токен зберігається лише на цьому пристрої, і Гаманець може тільки читати виписку: переказувати гроші токен не дозволяє.</p>
      <ol class="steps">
        <li>Відкрий <a class="link" href="https://api.monobank.ua/" target="_blank" rel="noopener">api.monobank.ua</a> і відскануй QR-код застосунком Монобанку.</li>
        <li>Скопіюй токен і встав сюди.</li>
      </ol>
      <form id="mono-form" class="txform" autocomplete="off">
        <label class="field"><span>Токен Монобанку</span><input name="token" required spellcheck="false" autocapitalize="off" placeholder="uXyZ…"></label>
        <p class="form-error" ${monoUi.msg ? '' : 'hidden'}>${esc(monoUi.msg)}</p>
        <button class="btn big" ${monoUi.state === 'connecting' ? 'disabled' : ''}>${monoUi.state === 'connecting' ? 'Перевіряю…' : 'Підключити'}</button>
      </form>
    </div>`;
  }
  const info = c.info || { accounts: [], jars: [] };
  if (monoUi.choose || !c.selected) {
    const cards = info.accounts.filter(UAH_ONLY);
    const jars = (info.jars || []).filter(UAH_ONLY);
    const foreign = info.accounts.length - cards.length;
    const sel = new Set(c.selected ? [...c.selected, ...monoNewIds(info, c)] : [...cards.map((a) => a.id), ...jars.map((j) => j.id)]);
    const row = (id, label, bal) => `<label class="check mono-acc"><input type="checkbox" name="acc" value="${id}" ${sel.has(id) ? 'checked' : ''}><span>${esc(label)}</span><b>${money(bal)}</b></label>`;
    return `<div class="card pad mono">
      <p>Підключено${info.name ? `: <b>${esc(info.name)}</b>` : ''}. Обери рахунки та період.</p>
      <form id="mono-choose" class="txform">
        <div class="mono-accs">
          ${cards.map((a) => row(a.id, `Картка ${Mono.cardName(a)}`, (a.balance || 0) - (a.creditLimit || 0))).join('')}
          ${jars.map((j) => row(j.id, `Банка «${j.title}»`, j.balance || 0)).join('')}
        </div>
        ${foreign ? `<p class="muted small">Валютних рахунків: ${foreign}. Їх поки не імпортую.</p>` : ''}
        <label class="field"><span>Період</span><select name="months">${[1, 2, 3, 4, 6, 12].map((m) => `<option value="${m}" ${m === 4 ? 'selected' : ''}>${m === 1 ? 'Цей місяць' : `${m} міс., з 1 ${MONTHS_GEN[new Date(monthsAgoStart(m) * 1000).getMonth()]}`}</option>`).join('')}</select></label>
        <p class="muted small" id="mono-eta"></p>
        <p class="form-error" ${monoUi.msg ? '' : 'hidden'}>${esc(monoUi.msg)}</p>
        <div class="btn-row"><button class="btn big">Імпортувати</button>${c.selected ? '<button type="button" class="btn ghost" data-action="mono-choose-cancel">Назад</button>' : ''}</div>
      </form>
    </div>`;
  }
  const linked = S.accounts.filter((a) => a.monoId && c.selected.includes(a.monoId));
  const s = monoUi.summary;
  return `${monoNewBanner('in-settings')}<div class="card pad mono">
    <p class="sync-status ${monoUi.msg ? 'sync-error' : 'sync-ok'}">${icon(monoUi.msg ? 'close' : 'check')}<span>${monoUi.msg ? esc(monoUi.msg) : `Оновлено: ${timeAgo(c.lastImport)}`}</span></p>
    ${s ? `<p class="small">Останній імпорт: додано ${s.added}${s.updated ? `, оновлено ${s.updated}` : ''}${s.merged ? `, замінено ручних ${s.merged}` : ''}.</p>` : ''}
    <p class="muted small">Рахунки: ${linked.map((a) => esc(a.name)).join(', ') || '—'}. Нові операції підтягуються самі щогодини, поки застосунок відкритий, і щоразу, коли ти до нього повертаєшся.</p>
    ${autoUpdateHelp()}
    <div class="btn-row">
      <button class="btn" data-action="mono-refresh">Оновити зараз</button>
      <button class="btn ghost" data-action="mono-choose">Рахунки й період</button>
      <button class="btn ghost" data-action="mono-off">Відключити</button>
    </div>
  </div>`;
}

/* ---------- події ---------- */
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const { action, id } = el.dataset;
  switch (action) {
    case 'close-sheet': closeSheet(); break;
    case 'month': ui.month = shiftMonth(ui.month, Number(el.dataset.d)); render(); break;
    case 'month-now': ui.month = today().slice(0, 7); render(); break;
    case 'week': ui.week = addDays(ui.week, 7 * Number(el.dataset.d)); render(); break;
    case 'week-now': ui.week = weekStart(today()); render(); break;
    case 'goto-week': ui.week = el.dataset.w; ui.statsMode = 'week'; if (location.hash === '#stats') render(); else location.hash = 'stats'; break;
    case 'range-preset': ui.range = { ...ui.range, preset: el.dataset.v }; render(); break;
    case 'year': ui.year += Number(el.dataset.d); render(); break;
    case 'year-now': ui.year = new Date().getFullYear(); render(); break;
    case 'stats-mode':
      ui.statsMode = el.dataset.v;
      if (ui.statsMode === 'year') ui.year = Number(ui.month.slice(0, 4));
      render(); break;
    case 'goto-month': ui.month = el.dataset.m; ui.statsMode = 'month'; render(); break;
    case 'add': txSheet(null, { type: el.dataset.type, preset: el.dataset.preset, to: el.dataset.to, from: el.dataset.from }); break;
    case 'edit-tx': txSheet(S.tx.find((t) => t.id === id)); break;
    case 'delete-tx': {
      const rec = removeRec('tx', id);
      save(); closeSheet(); render();
      toast('Операцію видалено', () => { upsert('tx', rec); save(); render(); });
      break;
    }
    case 'undo': {
      const fn = ui.undo; ui.undo = null;
      if (fn) { fn(); toast('Повернуто'); }
      break;
    }
    case 'use-template': {
      const tp = S.templates.find((x) => x.id === id);
      if (!tp) break;
      const { id: _i, updatedAt: _u, ...base } = tp;
      const rec = upsert('tx', { ...base, id: uid(), date: today(), createdAt: now(), source: 'template' });
      save(); render();
      toast(`${tplName(tp)}: ${money(tp.amount)}`, () => { removeRec('tx', rec.id); save(); render(); });
      break;
    }
    case 'delete-template': {
      const rec = removeRec('templates', id);
      save(); render();
      toast('Шаблон видалено', () => { upsert('templates', rec); save(); render(); });
      break;
    }
    case 'new-rule': txSheet(null, { rule: {}, type: 'expense' }); break;
    case 'edit-rule': txSheet(null, { rule: S.recurring.find((r) => r.id === id) }); break;
    case 'delete-rule': {
      const rec = removeRec('recurring', id);
      save(); closeSheet(); render();
      toast('Регулярний платіж видалено', () => { upsert('recurring', rec); save(); render(); });
      break;
    }
    case 'rule-confirm':
    case 'rule-skip': {
      const r = S.recurring.find((x) => x.id === id);
      if (!r) break;
      const prevNext = r.nextDate;
      let txId = null;
      if (action === 'rule-confirm') { const tx = txFromRule(r, r.nextDate); txId = tx.id; upsert('tx', tx); }
      upsert('recurring', { ...r, nextDate: advance(r.nextDate, r.freq, r.day) });
      save(); render();
      toast(action === 'rule-confirm' ? `${ruleTitle(r)}: ${money(r.amount)}` : 'Пропущено', () => {
        if (txId) removeRec('tx', txId);
        const cur = S.recurring.find((x) => x.id === id);
        if (cur) upsert('recurring', { ...cur, nextDate: prevNext });
        save(); render();
      });
      break;
    }
    case 'filter-type': ui.filter.type = el.dataset.v; render(); break;
    case 'cat-tx': ui.filter = { q: '', type: 'all', account: 'all', category: id, tag: 'all' }; location.hash = 'tx'; break;
    case 'edit-account': accountSheet(acc(id)); break;
    case 'new-account': accountSheet(null, el.dataset.type); break;
    case 'archive-account': { const a = acc(id); upsert('accounts', { ...a, archived: !a.archived }); save(); closeSheet(); render(); break; }
    case 'delete-account':
      if (S.accounts.length <= 1) return toast('Потрібен хоча б один рахунок');
      removeRec('accounts', id); save(); closeSheet(); render(); toast('Рахунок видалено');
      break;
    case 'edit-category': categorySheet(cat(id)); break;
    case 'new-category': categorySheet(null, el.dataset.kind); break;
    case 'new-subcategory': closeSheet(); categorySheet(null, cat(id)?.kind, id); break;
    case 'tag-tx': ui.filter = { q: '', type: 'all', account: 'all', category: 'all', tag: el.dataset.tag }; location.hash = 'tx'; break;
    case 'delete-category': {
      for (const k of childrenOf(id)) { const r = { ...k }; delete r.parentId; upsert('categories', r); }
      if (S.tx.some((t) => t.categoryId === id)) { upsert('categories', { ...cat(id), archived: true }); toast('Категорію сховано, старі операції лишилися'); }
      else { removeRec('categories', id); if (S.budgets[id]) { delete S.budgets[id]; touchBudgets(); } toast('Категорію видалено'); }
      save(); closeSheet(); render();
      break;
    }
    case 'sync-now': doSync({ manual: true }); break;
    case 'p24-file': p24PickFile(); break;
    case 'sms-test': smsTestSheet(); break;
    case 'sms-copy': navigator.clipboard?.writeText(SMS_URL()).then(() => toast('Адресу скопійовано'), () => toast('Не вдалося скопіювати')); break;
    case 'sub-open': subSheet(id); break;
    case 'sub-hide': localStorage.setItem(SUBS_HIDDEN, JSON.stringify([...new Set([...subsHidden(), id])])); closeSheet(); render(); toast('Прибрано зі списку підписок'); break;
    case 'subs-unhide': localStorage.removeItem(SUBS_HIDDEN); render(); break;
    case 'goto-subs': ui.statsMode = 'subs'; if (location.hash === '#stats') render(); else location.hash = 'stats'; break;
    case 'mono-cancel': monoUi.abort?.abort(); break;
    case 'mono-refresh': monoUi.msg = ''; monoImport({ refresh: true }); break;
    case 'mono-choose':
      monoUi.choose = true; monoUi.msg = ''; render();
      // Свіжий список рахунків, щоб побачити нові картки (ліміт Монобанку — раз на хвилину).
      Mono.clientInfo().then((info) => { Mono.setCfg({ info: slimInfo(info) }); if (monoUi.choose) render(); }).catch(() => {});
      break;
    case 'mono-add-new': {
      const c = Mono.cfg(), ids = monoNewIds(c.info, c);
      Mono.setCfg({ selected: [...new Set([...(c.selected || []), ...ids])], known: monoAllIds(c.info) });
      monoImport({ months: 4, only: ids });
      break;
    }
    case 'mono-skip-new': { const c = Mono.cfg(); Mono.setCfg({ known: [...new Set([...(c.known || c.selected || []), ...monoAllIds(c.info)])] }); render(); break; }
    case 'mono-choose-cancel': monoUi.choose = false; render(); break;
    case 'mono-off':
      if (confirm('Відключити Монобанк на цьому пристрої? Імпортовані операції залишаться.')) { monoUi.abort?.abort(); Mono.clear(); Object.assign(monoUi, { msg: '', summary: null, choose: false }); render(); toast('Монобанк відключено'); }
      break;
    case 'sync-off':
      if (confirm('Відключити синхронізацію на цьому пристрої? Дані на пристрої та в Gist залишаться.')) { Sync.clearCfg(); ui.sync = { state: 'idle', msg: '' }; render(); toast('Синхронізацію вимкнено'); }
      break;
    case 'export-json': download(`hamanets-backup-${today()}.json`, JSON.stringify(S, null, 2), 'application/json'); break;
    case 'import-json': importJSON(); break;
    case 'export-csv': exportCSV(); break;
    case 'demo': demoData(); render(); toast('Демо-дані додано'); break;
    case 'reset':
      if (confirm(`Стерти всі операції, рахунки й налаштування?${Sync.configured() ? ' Дані зітруться і на інших пристроях.' : ''} Цю дію не можна скасувати.`)) { replaceState(defaults()); render(); toast('Усе стерто'); }
      break;
  }
});
document.addEventListener('submit', (e) => {
  if (e.target.id === 'mono-form') {
    e.preventDefault();
    const token = e.target.token.value.trim();
    if (!token) return;
    document.activeElement?.blur?.();
    monoConnect(token);
    return;
  }
  if (e.target.id === 'mono-choose') {
    e.preventDefault();
    const f = e.target;
    const selected = [...f.querySelectorAll('input[name=acc]:checked')].map((x) => x.value);
    if (!selected.length) { const p = f.querySelector('.form-error'); p.textContent = 'Обери хоча б один рахунок.'; p.hidden = false; return; }
    Mono.setCfg({ selected, known: monoAllIds(Mono.cfg().info) });
    document.activeElement?.blur?.();
    monoImport({ months: Number(f.months.value) });
    return;
  }
  if (e.target.id !== 'sync-form') return;
  e.preventDefault();
  const f = e.target;
  const token = f.token.value.trim(), pass = f.pass.value;
  if (!token || pass.length < 8) { const p = f.querySelector('.form-error'); p.textContent = 'Потрібні токен і пароль від 8 символів.'; p.hidden = false; return; }
  Sync.setCfg({ token, pass, gistId: null, lastSync: null });
  document.activeElement?.blur?.();
  doSync({ connect: true });
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'q') { ui.filter.q = e.target.value; render(); }
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'range-from' || t.id === 'range-to') {
    const f = $('#range-from').value, to = $('#range-to').value;
    if (f && to) { ui.range = { preset: 'custom', from: f <= to ? f : to, to: f <= to ? to : f }; render(); }
  }
  if (t.id === 'f-account') { ui.filter.account = t.value; render(); }
  if (t.id === 'f-category') { ui.filter.category = t.value; render(); }
  if (t.id === 'f-tag') { ui.filter.tag = t.value; render(); }
  if (t.closest?.('#mono-choose')) monoEta();
  if (t.id === 'logos-toggle') { localStorage.setItem('hamanets.logos', t.checked ? 'on' : 'off'); toast(t.checked ? 'Логотипи увімкнено' : 'Логотипи вимкнено'); }
  if (t.dataset.budget) {
    const v = parseAmount(t.value);
    if (v) S.budgets[t.dataset.budget] = v; else delete S.budgets[t.dataset.budget];
    if (t.dataset.budget === 'total' && !v) S.budgets.total = 0;
    touchBudgets();
    save(); t.value = amountInput(v); toast('Ліміт збережено');
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('#sheet-root').classList.contains('open')) closeSheet();
  const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName);
  if (!typing && !e.metaKey && !e.ctrlKey && !$('#sheet-root').classList.contains('open') && (e.key === 'n' || e.key === 'т')) { e.preventDefault(); txSheet(null, { type: 'expense' }); }
});
window.addEventListener('hashchange', route);
// Інша вкладка змінила дані
window.addEventListener('storage', (e) => { if (e.key === KEY) { S = load(); render(); } });
// Повернення до застосунку: нові регулярні платежі + синхронізація
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  processRecurring();
  render();
  scheduleSync(300);
  setTimeout(monoAutoRefresh, 4000);
});
window.addEventListener('online', () => scheduleSync(300));
// Поки застосунок відкритий: щогодини Монобанк і регулярна синхронізація.
setInterval(() => { if (document.visibilityState === 'visible') { monoAutoRefresh(); scheduleSync(300); } }, 5 * 60 * 1000);

processRecurring();
renderShell();
route();
scheduleSync(300);
setTimeout(monoAutoRefresh, 4000);

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
