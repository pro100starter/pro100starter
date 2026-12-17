'use strict';
/* Кишеня — особистий трекер витрат і заощаджень.
   Усі дані зберігаються локально (localStorage). Суми — в копійках (цілі числа). */

const KEY = 'kyshenia.v1';
const CUR = '₴';
const MONTHS = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const MONTHS_GEN = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const MONTHS_SHORT = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const WEEK = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const PALETTE = ['#FF5A1F', '#111111', '#C9A27E', '#6B8F71', '#3D5A80', '#B5523B', '#E9B44C', '#2A9D8F', '#8C8170', '#D17A22', '#5C6B73', '#A44A3F', '#4F6D7A', '#9C6644'];
const ACC_TYPES = { card: 'Картка', jar: 'Банка', cash: 'Готівка' };
const TX_TYPES = { expense: 'Витрата', income: 'Дохід', transfer: 'Переказ' };

/* ---------- утиліти ---------- */
const $ = (s, r = document) => r.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);
const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => isoDate(new Date());
const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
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
const monthName = (m) => MONTHS[Number(m.slice(5)) - 1];
const monthYear = (m) => m.slice(0, 4);
const daysInMonth = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo, 0).getDate(); };

function dayLabel(d) {
  if (d === today()) return 'Сьогодні';
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (d === isoDate(y)) return 'Вчора';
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

/* ---------- стан ---------- */
function defaults() {
  const c = (name, kind, color) => ({ id: uid(), name, kind, color });
  return {
    version: 1,
    accounts: [
      { id: 'card', name: 'Картка Монобанку', type: 'card', initial: 0 },
      { id: 'jar', name: 'Банка', type: 'jar', initial: 0, goal: 0 },
      { id: 'cash', name: 'Готівка', type: 'cash', initial: 0 },
    ],
    categories: [
      c('Продукти', 'expense', '#6B8F71'),
      c('Кафе й ресторани', 'expense', '#FF5A1F'),
      c('Транспорт', 'expense', '#3D5A80'),
      c('Таксі', 'expense', '#E9B44C'),
      c('Дім і комуналка', 'expense', '#9C6644'),
      c('Зв\'язок та інтернет', 'expense', '#4F6D7A'),
      c('Підписки', 'expense', '#111111'),
      c('Здоров\'я', 'expense', '#2A9D8F'),
      c('Одяг', 'expense', '#B5523B'),
      c('Розваги', 'expense', '#D17A22'),
      c('Подарунки', 'expense', '#A44A3F'),
      c('Навчання', 'expense', '#5C6B73'),
      c('Інше', 'expense', '#8C8170'),
      c('Зарплата', 'income', '#6B8F71'),
      c('Фриланс', 'income', '#FF5A1F'),
      c('Кешбек', 'income', '#E9B44C'),
      c('Подарунок', 'income', '#A44A3F'),
      c('Інше', 'income', '#8C8170'),
    ],
    tx: [], // {id, type, amount, accountId, toAccountId?, categoryId?, note, date, createdAt, source:'manual'|'mono', externalId?}
    budgets: { total: 0 }, // total + categoryId -> ліміт на місяць (копійки)
    settings: { lastAccount: 'card', monoToken: '' },
  };
}
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw);
      const base = defaults();
      return { ...base, ...d, budgets: { ...base.budgets, ...d.budgets }, settings: { ...base.settings, ...d.settings } };
    }
  } catch (e) { console.error(e); }
  return defaults();
}
let S = load();
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }

const ui = {
  view: 'home',
  month: today().slice(0, 7),
  filter: { q: '', type: 'all', account: 'all', category: 'all' },
  lastDeleted: null,
};

const acc = (id) => S.accounts.find((a) => a.id === id);
const cat = (id) => S.categories.find((c) => c.id === id);
const activeAccounts = () => S.accounts.filter((a) => !a.archived);
const catsOf = (kind) => S.categories.filter((c) => c.kind === kind && !c.archived);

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
function monthStats(m) {
  let exp = 0, inc = 0, saved = 0, cash = 0;
  const byCat = {};
  const byDay = {};
  for (const t of S.tx) {
    if (!t.date.startsWith(m)) continue;
    if (t.type === 'expense') {
      exp += t.amount;
      byCat[t.categoryId] = (byCat[t.categoryId] || 0) + t.amount;
      byDay[t.date] = (byDay[t.date] || 0) + t.amount;
    } else if (t.type === 'income') inc += t.amount;
    else {
      saved += savedDelta(t);
      if (acc(t.toAccountId)?.type === 'cash' && acc(t.accountId)?.type !== 'cash') cash += t.amount;
    }
  }
  return { exp, inc, saved, cash, byCat, byDay };
}
const sortTx = (list) => [...list].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || 0) - (a.createdAt || 0)));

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
};
const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]}</svg>`;

/* ---------- спільні шматки розмітки ---------- */
function tile(name, color, cls = '') {
  return `<span class="tile ${cls}" style="--c:${color};--t:${textOn(color)}">${esc(mono(name))}</span>`;
}
function accTile(a) {
  const color = { card: '#111111', jar: '#FF5A1F', cash: '#6B8F71' }[a.type] || '#8C8170';
  return tile(a.name, color);
}
function txTile(t) {
  if (t.type === 'transfer') return `<span class="tile tile-transfer">${icon('arrow')}</span>`;
  const c = cat(t.categoryId);
  return tile(c?.name || '?', c?.color || '#8C8170');
}
function txTitle(t) {
  if (t.type === 'transfer') {
    const from = acc(t.accountId), to = acc(t.toAccountId);
    if (to?.type === 'cash' && from?.type === 'card') return 'Зняття готівки';
    if (to?.type === 'jar' && from?.type !== 'jar') return 'Поповнення банки';
    if (from?.type === 'jar' && to?.type !== 'jar') return 'Зняття з банки';
    return 'Переказ';
  }
  return cat(t.categoryId)?.name || 'Без категорії';
}
function txSub(t) {
  const parts = [];
  if (t.type === 'transfer') parts.push(`${acc(t.accountId)?.name || '?'} → ${acc(t.toAccountId)?.name || '?'}`);
  else parts.push(acc(t.accountId)?.name || '?');
  if (t.note) parts.push(t.note);
  return parts.map(esc).join(' · ');
}
function txRow(t) {
  const cls = t.type === 'income' ? 'pos' : t.type === 'transfer' ? 'neutral' : '';
  const amt = t.type === 'expense' ? money(-t.amount) : t.type === 'income' ? money(t.amount, { sign: true }) : money(t.amount);
  return `<button class="tx" data-action="edit-tx" data-id="${t.id}">
    ${txTile(t)}
    <span class="tx-main"><span class="tx-title">${esc(txTitle(t))}</span><span class="tx-sub">${txSub(t)}</span></span>
    <span class="tx-amt ${cls}">${amt}</span>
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
function monthSwitch() {
  const isNow = ui.month === today().slice(0, 7);
  return `<div class="month">
    <button class="icon-btn" data-action="month" data-d="-1" aria-label="Попередній місяць">${icon('left')}</button>
    <button class="month-name" data-action="month-now" ${isNow ? 'disabled' : ''}>
      <span class="month-word">${monthName(ui.month)}</span><span class="month-year">${monthYear(ui.month)}</span>
    </button>
    <button class="icon-btn" data-action="month" data-d="1" aria-label="Наступний місяць">${icon('right')}</button>
  </div>`;
}
function progress(value, limit, { inverse = false } = {}) {
  const pct = limit ? Math.min(100, Math.round((value / limit) * 100)) : 0;
  const over = !inverse && limit && value > limit;
  return `<div class="bar ${over ? 'over' : ''} ${inverse ? 'goal' : ''}"><i style="width:${pct}%"></i></div>`;
}
const empty = (title, text, action = '') => `<div class="empty"><p class="empty-title">${title}</p><p>${text}</p>${action}</div>`;

/* ---------- екрани ---------- */
function viewHome() {
  const st = monthStats(ui.month);
  const total = activeAccounts().reduce((s, a) => s + balance(a.id), 0);
  const left = st.inc - st.exp;
  const budget = S.budgets.total || 0;
  const recent = sortTx(S.tx.filter((t) => t.date.startsWith(ui.month))).slice(0, 7);
  const topCats = Object.entries(st.byCat).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const maxCat = topCats[0]?.[1] || 1;

  return `
  ${monthSwitch()}
  <section class="hero">
    <p class="hero-label">Витрачено за ${MONTHS_GEN[Number(ui.month.slice(5)) - 1]}</p>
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
    <button class="q" data-action="add" data-type="income">Дохід</button>
    <button class="q" data-action="add" data-type="transfer" data-preset="withdraw">Зняти готівку</button>
    <button class="q" data-action="add" data-type="transfer" data-preset="save">У банку</button>
  </div>

  <div class="grid-2">
    <section>
      <header class="sec-head"><h2>Рахунки</h2><span class="muted">${money(total)}</span></header>
      <div class="accounts">
        ${activeAccounts().map((a) => {
          const b = balance(a.id);
          const goal = a.type === 'jar' && a.goal ? `<div class="acc-goal">${progress(b, a.goal, { inverse: true })}<span>${Math.min(100, Math.round((b / a.goal) * 100))}% від ${money(a.goal, { short: true })}</span></div>` : '';
          return `<button class="acc acc-${a.type}" data-action="edit-account" data-id="${a.id}">
            <span class="acc-type">${ACC_TYPES[a.type]}</span>
            <span class="acc-name">${esc(a.name)}</span>
            <span class="acc-bal ${b < 0 ? 'neg' : ''}">${money(b)}</span>${goal}
          </button>`;
        }).join('')}
      </div>

      <header class="sec-head"><h2>Куди пішли гроші</h2><a class="link" href="#stats">Уся статистика</a></header>
      ${topCats.length ? `<div class="card pad cats">${topCats.map(([id, v]) => {
        const c = cat(id) || { name: '?', color: '#8C8170' };
        const lim = S.budgets[id];
        return `<div class="cat-row">${tile(c.name, c.color, 'sm')}<div class="cat-body"><div class="cat-line"><span>${esc(c.name)}</span><b>${money(v, { short: true })}</b></div>
          <div class="bar thin"><i style="width:${Math.round((v / (lim || maxCat)) * 100)}%;background:${c.color}"></i></div></div></div>`;
      }).join('')}</div>` : empty('Поки тихо', 'Цього місяця ще немає витрат.')}
    </section>

    <section>
      <header class="sec-head"><h2>Останні операції</h2><a class="link" href="#tx">Усі</a></header>
      ${recent.length ? `<div class="card list">${recent.map(txRow).join('')}</div>` : empty('Жодної операції', 'Додай першу витрату кнопкою «+».', '<button class="btn" data-action="add" data-type="expense">Додати витрату</button>')}
    </section>
  </div>`;
}

function viewTx() {
  const f = ui.filter;
  const q = f.q.trim().toLowerCase();
  const list = S.tx.filter((t) => {
    if (!t.date.startsWith(ui.month)) return false;
    if (f.type !== 'all' && t.type !== f.type) return false;
    if (f.account !== 'all' && t.accountId !== f.account && t.toAccountId !== f.account) return false;
    if (f.category !== 'all' && t.categoryId !== f.category) return false;
    if (q) {
      const hay = [t.note, cat(t.categoryId)?.name, acc(t.accountId)?.name, acc(t.toAccountId)?.name, txTitle(t), String(t.amount / 100)].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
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
      <select id="f-category" aria-label="Категорія"><option value="all">Усі категорії</option>${S.categories.map((c) => `<option value="${c.id}" ${f.category === c.id ? 'selected' : ''}>${esc(c.name)}${c.kind === 'income' ? ' (дохід)' : ''}</option>`).join('')}</select>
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

function viewStats() {
  const st = monthStats(ui.month);
  const prev = monthStats(shiftMonth(ui.month, -1));
  const entries = Object.entries(st.byCat).sort((a, b) => b[1] - a[1]);
  const diff = st.exp - prev.exp;
  const days = daysInMonth(ui.month);
  const isNow = ui.month === today().slice(0, 7);
  const passed = isNow ? new Date().getDate() : days;
  const avg = passed ? Math.round(st.exp / passed) : 0;
  const maxDay = Math.max(1, ...Object.values(st.byDay));
  const bars = Array.from({ length: days }, (_, i) => {
    const d = `${ui.month}-${pad(i + 1)}`;
    const v = st.byDay[d] || 0;
    return `<div class="dbar ${d === today() ? 'now' : ''}" title="${i + 1}: ${money(v)}"><i style="height:${v ? Math.max(3, (v / maxDay) * 100) : 0}%"></i>${(i + 1) % 5 === 0 || i === 0 ? `<span>${i + 1}</span>` : ''}</div>`;
  }).join('');

  // 6 місяців
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(ui.month, i - 5));
  const mstats = months.map((m) => ({ m, ...monthStats(m) }));
  const mmax = Math.max(1, ...mstats.map((x) => Math.max(x.exp, x.inc)));

  const budgetRows = catsOf('expense').filter((c) => S.budgets[c.id]).map((c) => {
    const v = st.byCat[c.id] || 0, lim = S.budgets[c.id];
    return `<div class="cat-row">${tile(c.name, c.color, 'sm')}<div class="cat-body"><div class="cat-line"><span>${esc(c.name)}</span><b class="${v > lim ? 'neg' : ''}">${money(v, { short: true })} / ${money(lim, { short: true })}</b></div>${progress(v, lim)}</div></div>`;
  }).join('');

  return `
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
            <div><span>Порівняно з ${MONTHS_SHORT[Number(shiftMonth(ui.month, -1).slice(5)) - 1]}</span><b class="${diff > 0 ? 'neg' : 'pos'}">${prev.exp ? (diff > 0 ? '+' : '−') + Math.abs(Math.round((diff / prev.exp) * 100)) + '%' : '—'}</b></div>
          </div>
        </div>
        ${entries.length ? `<div class="legend">${entries.map(([id, v]) => {
          const c = cat(id) || { name: '?', color: '#8C8170' };
          return `<button class="legend-row" data-action="cat-tx" data-id="${id}"><i style="background:${c.color}"></i><span>${esc(c.name)}</span><em>${Math.round((v / st.exp) * 100)}%</em><b>${money(v, { short: true })}</b></button>`;
        }).join('')}</div>` : '<p class="muted center">Цього місяця витрат немає.</p>'}
      </div>
    </section>
    <section>
      <header class="sec-head"><h2>По днях</h2><span class="muted">макс. ${money(maxDay === 1 ? 0 : maxDay, { short: true })}</span></header>
      <div class="card pad"><div class="days">${bars}</div></div>

      <header class="sec-head"><h2>Півроку</h2><span class="legend-inline"><i class="sw-exp"></i>витрати <i class="sw-inc"></i>дохід</span></header>
      <div class="card pad"><div class="months">${mstats.map((x) => `<button class="mcol ${x.m === ui.month ? 'on' : ''}" data-action="goto-month" data-m="${x.m}">
        <div class="mbars"><i class="e" style="height:${(x.exp / mmax) * 100}%"></i><i class="n" style="height:${(x.inc / mmax) * 100}%"></i></div>
        <span>${MONTHS_SHORT[Number(x.m.slice(5)) - 1]}</span></button>`).join('')}</div></div>

      <header class="sec-head"><h2>Ліміти</h2><a class="link" href="#settings" data-scroll="budgets">Налаштувати</a></header>
      ${budgetRows || S.budgets.total ? `<div class="card pad cats">
        ${S.budgets.total ? `<div class="cat-row"><span class="tile sm tile-total">Σ</span><div class="cat-body"><div class="cat-line"><span>Увесь місяць</span><b class="${st.exp > S.budgets.total ? 'neg' : ''}">${money(st.exp, { short: true })} / ${money(S.budgets.total, { short: true })}</b></div>${progress(st.exp, S.budgets.total)}</div></div>` : ''}
        ${budgetRows}</div>` : empty('Лімітів немає', 'Постав місячний ліміт на весь бюджет чи окремі категорії в налаштуваннях.')}
    </section>
  </div>`;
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
        const pct = a.goal ? Math.min(100, Math.round((b / a.goal) * 100)) : 0;
        return `<article class="card pad jar">
          <div class="jar-top"><div><p class="acc-type">Банка</p><h3>${esc(a.name)}</h3></div><button class="link" data-action="edit-account" data-id="${a.id}">Змінити</button></div>
          <p class="jar-bal">${money(b)}</p>
          ${a.goal ? `${progress(b, a.goal, { inverse: true })}<p class="muted">${pct}% від цілі ${money(a.goal, { short: true })} · лишилось ${money(Math.max(0, a.goal - b), { short: true })}</p>` : '<p class="muted">Ціль не задана. Натисни «Змінити», щоб додати.</p>'}
          <div class="jar-actions"><button class="btn" data-action="add" data-type="transfer" data-preset="save" data-to="${a.id}">Поповнити</button><button class="btn ghost" data-action="add" data-type="transfer" data-preset="unsave" data-from="${a.id}">Взяти з банки</button></div>
        </article>`;
      }).join('') || empty('Банок немає', 'Створи банку, щоб відкладати гроші.')}</div>
    </section>
    <section>
      <header class="sec-head"><h2>Відкладено по місяцях</h2></header>
      <div class="card pad"><div class="months">${ms.map((x) => `<div class="mcol"><div class="mbars"><i class="${x.v < 0 ? 'e' : 's'}" style="height:${(Math.abs(x.v) / mmax) * 100}%"></i></div><b>${x.v ? money(x.v, { short: true }).replace('\u00a0₴', '') : '0'}</b><span>${MONTHS_SHORT[Number(x.m.slice(5)) - 1]}</span></div>`).join('')}</div></div>
      <header class="sec-head"><h2>Історія</h2></header>
      ${history.length ? `<div class="card list">${history.map(txRow).join('')}</div>` : empty('Поки порожньо', 'Тут будуть поповнення і зняття з банок.')}
    </section>
  </div>`;
}

function viewSettings() {
  const budgetRow = (id, name, color) => `<label class="budget-row">${color ? tile(name, color, 'sm') : '<span class="tile sm tile-total">Σ</span>'}<span>${esc(name)}</span>
    <span class="money-input"><input inputmode="decimal" data-budget="${id}" value="${amountInput(S.budgets[id] || 0)}" placeholder="без ліміту"><em>${CUR}</em></span></label>`;
  return `
  <h1 class="page-title">Налаштування</h1>
  <div class="grid-2">
    <section>
      <header class="sec-head"><h2>Рахунки</h2><button class="link" data-action="new-account">+ Додати</button></header>
      <div class="card list">${S.accounts.map((a) => `<button class="tx" data-action="edit-account" data-id="${a.id}">${accTile(a)}<span class="tx-main"><span class="tx-title">${esc(a.name)}${a.archived ? ' <em class="muted">(архів)</em>' : ''}</span><span class="tx-sub">${ACC_TYPES[a.type]}${a.goal ? ' · ціль ' + money(a.goal, { short: true }) : ''}</span></span><span class="tx-amt neutral">${money(balance(a.id))}</span></button>`).join('')}</div>

      <header class="sec-head"><h2>Категорії витрат</h2><button class="link" data-action="new-category" data-kind="expense">+ Додати</button></header>
      <div class="cat-grid">${catsOf('expense').map((c) => `<button class="cat-chip" data-action="edit-category" data-id="${c.id}">${tile(c.name, c.color, 'sm')}<span>${esc(c.name)}</span></button>`).join('')}</div>
      <header class="sec-head"><h2>Категорії доходів</h2><button class="link" data-action="new-category" data-kind="income">+ Додати</button></header>
      <div class="cat-grid">${catsOf('income').map((c) => `<button class="cat-chip" data-action="edit-category" data-id="${c.id}">${tile(c.name, c.color, 'sm')}<span>${esc(c.name)}</span></button>`).join('')}</div>
    </section>
    <section>
      <header class="sec-head" id="budgets"><h2>Місячні ліміти</h2></header>
      <div class="card pad budgets">${budgetRow('total', 'Увесь місяць')}${catsOf('expense').map((c) => budgetRow(c.id, c.name, c.color)).join('')}</div>

      <header class="sec-head"><h2>Монобанк</h2><span class="pill">скоро</span></header>
      <div class="card pad mono">
        <p>Автоматичний імпорт операцій з картки й банки через <b>API Монобанку</b> (особистий токен з api.monobank.ua). Поки що операції вносяться вручну. Структура даних уже готова: кожна операція має джерело і зовнішній ID, тож імпорт не створить дублів.</p>
      </div>

      <header class="sec-head"><h2>Дані</h2></header>
      <div class="card pad data">
        <p class="muted">Усе зберігається лише в цьому браузері. Роби резервну копію і переносом файлу синхронізуй телефон з ноутбуком.</p>
        <div class="btn-row">
          <button class="btn" data-action="export-json">Резервна копія (JSON)</button>
          <button class="btn ghost" data-action="import-json">Відновити з копії</button>
          <button class="btn ghost" data-action="export-csv">Експорт у CSV</button>
        </div>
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
      <a class="brand" href="#home"><span class="brand-mark">₴</span><span>Кишеня</span></a>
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
  if (focusQ) { const q = $('#q'); q.focus(); q.setSelectionRange(caret, caret); }
}
function route() {
  const v = location.hash.slice(1) || 'home';
  ui.view = NAV.some((n) => n[0] === v) ? v : 'home';
  render();
  window.scrollTo(0, 0);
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

function txSheet(t, opts = {}) {
  const editing = !!t;
  const type = t?.type || opts.type || 'expense';
  const cards = activeAccounts();
  const firstOf = (tp) => cards.find((a) => a.type === tp)?.id;
  let from = t?.accountId || S.settings.lastAccount || 'card';
  if (!acc(from)) from = cards[0]?.id;
  let to = t?.toAccountId;
  if (!editing && type === 'transfer') {
    if (opts.preset === 'withdraw') { from = firstOf('card'); to = firstOf('cash'); }
    if (opts.preset === 'save') { from = firstOf('card'); to = opts.to || firstOf('jar'); }
    if (opts.preset === 'unsave') { from = opts.from || firstOf('jar'); to = firstOf('card'); }
  }
  if (!to) to = cards.find((a) => a.id !== from)?.id;
  const catId = t?.categoryId;
  const accChips = cards.map((a) => `<label class="pick"><input type="radio" name="account" value="${a.id}" ${a.id === from ? 'checked' : ''}><span>${accTile(a)}${esc(a.name)}</span></label>`).join('');
  const catChips = (kind) => catsOf(kind).map((c, i) => `<label class="pick pick-cat"><input type="radio" name="cat-${kind}" value="${c.id}" ${(catId ? catId === c.id : false) ? 'checked' : ''}><span>${tile(c.name, c.color, 'sm')}${esc(c.name)}</span></label>`).join('');
  const opt = (sel) => cards.map((a) => `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${esc(a.name)} · ${money(balance(a.id), { short: true })}</option>`).join('');

  openSheet(`
  <form class="txform" data-type="${type}" novalidate>
    ${sheetHead(editing ? 'Операція' : 'Нова операція')}
    <div class="seg" role="tablist">${Object.entries(TX_TYPES).map(([k, l]) => `<label><input type="radio" name="type" value="${k}" ${k === type ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
    <label class="amount"><input name="amount" inputmode="decimal" autocomplete="off" placeholder="0" value="${amountInput(t?.amount)}" aria-label="Сума"><span>${CUR}</span></label>
    <div class="only-transfer presets">
      <button type="button" class="chip" data-preset-from="${firstOf('card') || ''}" data-preset-to="${firstOf('cash') || ''}">Зняти готівку</button>
      <button type="button" class="chip" data-preset-from="${firstOf('card') || ''}" data-preset-to="${firstOf('jar') || ''}">Картка → банка</button>
      <button type="button" class="chip" data-preset-from="${firstOf('jar') || ''}" data-preset-to="${firstOf('card') || ''}">Банка → картка</button>
      <button type="button" class="chip" data-preset-from="${firstOf('cash') || ''}" data-preset-to="${firstOf('card') || ''}">Готівку на картку</button>
    </div>
    <div class="only-transfer transfer">
      <label class="field"><span>Звідки</span><select name="from">${opt(from)}</select></label>
      <span class="transfer-arrow">${icon('arrow')}</span>
      <label class="field"><span>Куди</span><select name="to">${opt(to)}</select></label>
    </div>
    <div class="not-transfer"><p class="label">Рахунок</p><div class="picks">${accChips}</div></div>
    <div class="only-expense"><p class="label">Категорія</p><div class="picks picks-cats">${catChips('expense')}</div></div>
    <div class="only-income"><p class="label">Категорія</p><div class="picks picks-cats">${catChips('income')}</div></div>
    <div class="row-2">
      <label class="field"><span>Дата</span><input type="date" name="date" value="${t?.date || today()}" max="2100-12-31"></label>
      <label class="field"><span>Коментар</span><input name="note" maxlength="120" placeholder="необов'язково" value="${esc(t?.note)}"></label>
    </div>
    <p class="form-error" hidden></p>
    <div class="sheet-actions">
      ${editing ? `<button type="button" class="btn danger ghost" data-action="delete-tx" data-id="${t.id}">Видалити</button>` : ''}
      <button type="submit" class="btn big">${editing ? 'Зберегти' : 'Додати'}</button>
    </div>
  </form>`, (sheet) => {
    const form = sheet.querySelector('form');
    const amount = form.amount;
    form.addEventListener('change', (e) => { if (e.target.name === 'type') form.dataset.type = e.target.value; });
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
      const rec = { id: t?.id || uid(), type: tp, amount: amt, date: form.date.value || today(), note: form.note.value.trim(), createdAt: t?.createdAt || Date.now(), source: t?.source || 'manual' };
      if (t?.externalId) rec.externalId = t.externalId;
      if (tp === 'transfer') {
        rec.accountId = form.from.value; rec.toAccountId = form.to.value;
        if (rec.accountId === rec.toAccountId) return err('Рахунки «звідки» і «куди» мають відрізнятися.');
      } else {
        const a = form.querySelector('input[name=account]:checked');
        const c = form.querySelector(`input[name=cat-${tp}]:checked`);
        if (!a) return err('Обери рахунок.');
        if (!c) return err('Обери категорію.');
        rec.accountId = a.value; rec.categoryId = c.value;
        S.settings.lastAccount = a.value;
      }
      if (editing) S.tx[S.tx.findIndex((x) => x.id === t.id)] = rec;
      else S.tx.push(rec);
      save(); closeSheet(); render();
      toast(editing ? 'Збережено' : `${TX_TYPES[tp]}: ${money(amt)}`);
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
      if (editing) S.accounts[S.accounts.findIndex((x) => x.id === a.id)] = rec; else S.accounts.push(rec);
      save(); closeSheet(); render(); toast('Збережено');
    });
  });
}

function categorySheet(c, kind) {
  const editing = !!c;
  const k = c?.kind || kind || 'expense';
  const color = c?.color || PALETTE[S.categories.length % PALETTE.length];
  openSheet(`
  <form class="txform">
    ${sheetHead(editing ? 'Категорія' : k === 'income' ? 'Нова категорія доходу' : 'Нова категорія витрат')}
    <label class="field"><span>Назва</span><input name="name" required maxlength="30" value="${esc(c?.name || '')}"></label>
    <p class="label">Колір</p>
    <div class="swatches">${PALETTE.map((p) => `<label><input type="radio" name="color" value="${p}" ${p === color ? 'checked' : ''}><i style="background:${p}"></i></label>`).join('')}</div>
    <div class="sheet-actions">
      ${editing ? `<button type="button" class="btn danger ghost" data-action="delete-category" data-id="${c.id}">Видалити</button>` : ''}
      <button class="btn big">${editing ? 'Зберегти' : 'Створити'}</button>
    </div>
  </form>`, (sheet) => {
    const form = sheet.querySelector('form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = form.name.value.trim();
      if (!name) return form.name.focus();
      const rec = { ...(c || { id: uid(), kind: k }), name, color: form.color.value };
      if (editing) S.categories[S.categories.findIndex((x) => x.id === c.id)] = rec; else S.categories.push(rec);
      save(); closeSheet(); render(); toast('Збережено');
    });
  });
}

/* ---------- тост з «Скасувати» ---------- */
let toastTimer;
function toast(msg, undo) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button data-action="undo">Скасувати</button>' : ''}`;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), undo ? 5000 : 2200);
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
  const rows = [['Дата', 'Тип', 'Сума', 'Рахунок', 'На рахунок', 'Категорія', 'Коментар'].map(q).join(';')];
  for (const t of sortTx(S.tx)) {
    rows.push([t.date, TX_TYPES[t.type], (t.type === 'expense' ? -t.amount : t.amount) / 100, acc(t.accountId)?.name, acc(t.toAccountId)?.name || '', cat(t.categoryId)?.name || '', t.note].map((v, i) => (i === 2 ? String(v).replace('.', ',') : q(v))).join(';'));
  }
  download(`kyshenia-${today()}.csv`, '\ufeff' + rows.join('\n'), 'text/csv;charset=utf-8');
}
function importJSON() {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'application/json,.json';
  inp.onchange = async () => {
    try {
      const d = JSON.parse(await inp.files[0].text());
      if (!Array.isArray(d.tx) || !Array.isArray(d.accounts) || !Array.isArray(d.categories)) throw new Error('bad');
      if (!confirm(`Замінити поточні дані копією (${d.tx.length} операцій)?`)) return;
      localStorage.setItem(KEY, JSON.stringify(d));
      S = load(); render(); toast('Дані відновлено');
    } catch { toast('Це не схоже на резервну копію Кишені'); }
  };
  inp.click();
}
function demoData() {
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const byName = (n, k = 'expense') => S.categories.find((c) => c.name === n && c.kind === k)?.id;
  const spend = [
    ['Продукти', 150, 900, ['АТБ', 'Сільпо', 'Novus', '']],
    ['Кафе й ресторани', 90, 600, ['кава', 'обід', 'з друзями', '']],
    ['Транспорт', 8, 30, ['метро', 'маршрутка']],
    ['Таксі', 120, 350, ['Uklon', 'Bolt']],
    ['Розваги', 200, 700, ['кіно', 'концерт']],
    ['Підписки', 99, 299, ['Spotify', 'iCloud', 'YouTube']],
  ];
  const now = new Date();
  S.accounts.find((a) => a.id === 'card').initial = 1240000;
  S.accounts.find((a) => a.id === 'cash').initial = 80000;
  const jar = S.accounts.find((a) => a.id === 'jar'); jar.name = 'Банка на ноутбук'; jar.goal = 4500000; jar.initial = 600000;
  for (let i = 0; i < 120; i++) {
    const d = new Date(now); d.setDate(d.getDate() - i);
    const date = isoDate(d);
    const n = Math.floor(Math.random() * 3);
    for (let j = 0; j < n; j++) {
      const [c, lo, hi, notes] = pick(spend);
      S.tx.push({ id: uid(), type: 'expense', amount: Math.round(lo + Math.random() * (hi - lo)) * 100, accountId: Math.random() < 0.8 ? 'card' : 'cash', categoryId: byName(c), note: pick(notes), date, createdAt: Date.now() - i * 1e6 + j, source: 'manual' });
    }
    if (d.getDate() === 5) S.tx.push({ id: uid(), type: 'income', amount: 3500000, accountId: 'card', categoryId: byName('Зарплата', 'income'), note: '', date, createdAt: Date.now() - i * 1e6, source: 'manual' });
    if (d.getDate() === 6) S.tx.push({ id: uid(), type: 'transfer', amount: 500000, accountId: 'card', toAccountId: 'jar', note: '', date, createdAt: Date.now() - i * 1e6, source: 'manual' });
    if (d.getDate() === 15) S.tx.push({ id: uid(), type: 'transfer', amount: 100000, accountId: 'card', toAccountId: 'cash', note: 'банкомат', date, createdAt: Date.now() - i * 1e6, source: 'manual' });
  }
  S.budgets.total = 2500000;
  S.budgets[byName('Кафе й ресторани')] = 300000;
  S.budgets[byName('Таксі')] = 150000;
  save();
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
    case 'goto-month': ui.month = el.dataset.m; render(); break;
    case 'add': txSheet(null, { type: el.dataset.type, preset: el.dataset.preset, to: el.dataset.to, from: el.dataset.from }); break;
    case 'edit-tx': txSheet(S.tx.find((t) => t.id === id)); break;
    case 'delete-tx': {
      const i = S.tx.findIndex((t) => t.id === id);
      ui.lastDeleted = S.tx.splice(i, 1)[0];
      save(); closeSheet(); render(); toast('Операцію видалено', true);
      break;
    }
    case 'undo':
      if (ui.lastDeleted) { S.tx.push(ui.lastDeleted); ui.lastDeleted = null; save(); render(); toast('Повернуто'); }
      break;
    case 'filter-type': ui.filter.type = el.dataset.v; render(); break;
    case 'cat-tx': ui.filter = { q: '', type: 'all', account: 'all', category: id }; location.hash = 'tx'; break;
    case 'edit-account': accountSheet(acc(id)); break;
    case 'new-account': accountSheet(null, el.dataset.type); break;
    case 'archive-account': { const a = acc(id); a.archived = !a.archived; save(); closeSheet(); render(); break; }
    case 'delete-account':
      if (S.accounts.length <= 1) return toast('Потрібен хоча б один рахунок');
      S.accounts = S.accounts.filter((a) => a.id !== id); save(); closeSheet(); render(); toast('Рахунок видалено');
      break;
    case 'edit-category': categorySheet(cat(id)); break;
    case 'new-category': categorySheet(null, el.dataset.kind); break;
    case 'delete-category': {
      if (S.tx.some((t) => t.categoryId === id)) { cat(id).archived = true; toast('Категорію сховано, старі операції лишилися'); }
      else { S.categories = S.categories.filter((c) => c.id !== id); delete S.budgets[id]; toast('Категорію видалено'); }
      save(); closeSheet(); render();
      break;
    }
    case 'export-json': download(`kyshenia-backup-${today()}.json`, JSON.stringify(S, null, 2), 'application/json'); break;
    case 'import-json': importJSON(); break;
    case 'export-csv': exportCSV(); break;
    case 'demo': demoData(); render(); toast('Демо-дані додано'); break;
    case 'reset':
      if (confirm('Стерти всі операції, рахунки й налаштування? Цю дію не скасувати.')) { S = defaults(); save(); render(); toast('Усе стерто'); }
      break;
  }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'q') { ui.filter.q = e.target.value; render(); }
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'f-account') { ui.filter.account = t.value; render(); }
  if (t.id === 'f-category') { ui.filter.category = t.value; render(); }
  if (t.dataset.budget) {
    const v = parseAmount(t.value);
    if (v) S.budgets[t.dataset.budget] = v; else delete S.budgets[t.dataset.budget];
    if (t.dataset.budget === 'total' && !v) S.budgets.total = 0;
    save(); t.value = amountInput(v); toast('Ліміт збережено');
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('#sheet-root').classList.contains('open')) closeSheet();
  const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName);
  if (!typing && !$('#sheet-root').classList.contains('open') && (e.key === 'n' || e.key === 'т')) { e.preventDefault(); txSheet(null, { type: 'expense' }); }
});
window.addEventListener('hashchange', route);
// Синхронізація між вкладками
window.addEventListener('storage', (e) => { if (e.key === KEY) { S = load(); render(); } });

renderShell();
route();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
