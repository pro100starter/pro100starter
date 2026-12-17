// Розбір SMS ПриватБанку про списання й зарахування.
// Точного формату банк не публікує, тому розбір гнучкий: шукаємо суму з валютою,
// залишок («Бал.»), останні цифри картки і назву продавця, а решту тексту відкидаємо.
const Sms = (() => {
  const CUR = { UAH: 'UAH', 'ГРН': 'UAH', '₴': 'UAH', USD: 'USD', '$': 'USD', EUR: 'EUR', '€': 'EUR', PLN: 'PLN', GBP: 'GBP' };
  const NUM = '(-?\\d{1,3}(?:[ \\u00a0]?\\d{3})*(?:[.,]\\d{1,2})?|-?\\d+(?:[.,]\\d{1,2})?)';
  const CURS = '(UAH|USD|EUR|PLN|GBP|грн\\.?|₴|\\$|€)';
  const AMT = new RegExp(`${NUM}\\s?${CURS}|${CURS}\\s?${NUM}`, 'giu');
  const BAL = /(?:бал(?:анс)?|bal(?:ance)?|залишок|доступно|дост\.?)\s*[.:]?\s*/iu;
  const DEBIT = /спис|оплат|покупк|платіж|платеж|сплат|зняття|видача|утрим|комісі|резерв|переказ з (?:вашої|картки)|debit|purchase|payment/iu;
  const CREDIT = /зарахув|поповн|надходж|поверн|відшкод|кешбек|cashback|отрима|переказ на (?:вашу|картку)|credit|refund/iu;
  const NOISE = /^(?:списання|оплата|покупка|платіж|платеж|сплата|зарахування|поповнення|надходження|повернення|переказ|послуг\S*|успішн\S*|операці\S*|картк\S*|карт\S*|рахун\S*|privat\S*|приват\S*|бал\S*|bal\S*|дата|час|сума|в|на|з|із|за|до|від)$/iu;

  const num = (s) => Math.round(parseFloat(String(s).replace(/[ \u00a0]/g, '').replace(',', '.')) * 100);
  const cur = (s) => CUR[String(s).toUpperCase().replace(/\.$/, '')] || 'UAH';

  function parse(raw) {
    const text = String(raw || '').replace(/\s+/g, ' ').trim();
    const res = { raw: text, issues: [] };
    if (!text) { res.issues.push('Порожній текст.'); return res; }

    // Усі суми з валютою, з позицією в тексті.
    const amounts = [];
    for (const m of text.matchAll(AMT)) {
      const n = m[1] ?? m[4], c = m[2] ?? m[3];
      if (n === undefined) continue;
      const before = text.slice(Math.max(0, m.index - 14), m.index);
      amounts.push({ v: num(n), cur: cur(c), at: m.index, end: m.index + m[0].length, isBal: BAL.test(before) && /(?:бал|bal|залиш|дост)[^\d]*$/iu.test(before) });
    }
    const bal = amounts.find((a) => a.isBal);
    if (bal) res.balance = bal.cur === 'UAH' ? bal.v : null;
    const ops = amounts.filter((a) => !a.isBal);
    const uah = ops.find((a) => a.cur === 'UAH');
    const foreign = ops.find((a) => a.cur !== 'UAH');
    if (foreign) res.fx = { amount: Math.abs(foreign.v), cur: foreign.cur };
    if (uah) res.amount = Math.abs(uah.v);
    if (!ops.length) res.issues.push('Не знайшов суму операції.');

    // Тип: за ключовими словами, інакше за знаком суми.
    // Перше ключове слово в тексті вирішує: «Зарахування… Переказ з картки…» — це зарахування.
    const first = ops[0];
    const d = text.search(DEBIT), c = text.search(CREDIT);
    if (c >= 0 && (d < 0 || c < d)) res.type = 'income';
    else if (d >= 0) res.type = 'expense';
    else if (first && /^\+/.test(text.slice(first.at).trim())) res.type = 'income';
    else res.type = 'expense';
    res.cash = /зняття готівки|видача готівки|банкомат|atm/iu.test(text);

    // Картка: 5*1234, *1234, **1234, «картка 1234».
    const card = text.match(/\d\*{1,}(\d{4})\b/) || text.match(/\*{1,}(\d{4})\b/) || text.match(/(?:картк\S*|карт\S*|card)\s*(?:№\s*)?\D{0,3}(\d{4})\b/iu);
    if (card) res.card = card[1];

    // Продавець: текст без сум, картки, дат, часу і службових слів.
    let rest = text;
    for (const a of [...amounts].sort((x, y) => y.at - x.at)) rest = rest.slice(0, a.at) + ' | ' + rest.slice(a.end);
    rest = rest
      .replace(/\d{0,6}\*+\d{4}/g, ' | ')
      .replace(/\b\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?\b/g, ' | ')
      .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' | ')
      .replace(/(?:бал(?:анс)?|bal(?:ance)?|залишок|доступно)\s*[.:]?/giu, ' | ')
      .replace(/\b(?:курс|rate)\b[^|]*/giu, ' | ');
    const parts = rest.split(/[|;\n]+|\.(?=\s|$)|\s[-–—]\s/).map((p) => p.trim().replace(/^[,:()\s]+|[,:()\s]+$/g, ''))
      .map((p) => p.split(/\s+/).filter((w) => !NOISE.test(w.replace(/[:,]+$/, ''))).join(' ').trim())
      .filter((p) => /[\p{L}]{2,}/u.test(p) && !/^\d+$/.test(p));
    res.merchant = (parts.sort((a, b) => b.length - a.length)[0] || '').slice(0, 60);
    if (!res.merchant && !res.cash) res.issues.push('Не знайшов назву продавця.');

    res.hash = hash(text);
    return res;
  }
  function hash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  }
  return { parse };
})();
