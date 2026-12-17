'use strict';
/* Імпорт виписки Приват24 з файлу (Excel .xlsx або CSV).
   Відкритого API для карток фізосіб у ПриватБанку немає, тому працюємо з файлом,
   який Приват24 віддає в розділі «Виписка». Розбір без сторонніх бібліотек. */

const Privat = (() => {
  class ImportError extends Error {}

  /* ---------- .xlsx: zip + XML ---------- */
  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') throw new ImportError('Браузер застарий для читання Excel. Збережи виписку як CSV.');
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function unzip(buf) {
    const u8 = new Uint8Array(buf);
    const dv = new DataView(buf);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new ImportError('Файл пошкоджений або це не Excel.');
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const files = {};
    const dec = new TextDecoder();
    for (let n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true);
      const csize = dv.getUint32(p + 20, true);
      const nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), commLen = dv.getUint16(p + 32, true);
      const local = dv.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen));
      const lNameLen = dv.getUint16(local + 26, true), lExtraLen = dv.getUint16(local + 28, true);
      const start = local + 30 + lNameLen + lExtraLen;
      files[name] = { method, data: u8.subarray(start, start + csize) };
      p += 46 + nameLen + extraLen + commLen;
    }
    return {
      has: (n) => !!files[n],
      names: () => Object.keys(files),
      async text(n) {
        const f = files[n];
        if (!f) return null;
        const raw = f.method === 0 ? f.data : await inflateRaw(f.data);
        return dec.decode(raw);
      },
    };
  }
  const colIndex = (ref) => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
  async function readXlsx(buf) {
    const zip = await unzip(buf);
    const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
    const shared = [];
    const ss = await zip.text('xl/sharedStrings.xml');
    if (ss) for (const si of xml(ss).getElementsByTagName('si')) shared.push([...si.getElementsByTagName('t')].map((t) => t.textContent).join(''));
    const sheetName = zip.names().filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => parseInt(a.match(/\d+/)) - parseInt(b.match(/\d+/)))[0];
    if (!sheetName) throw new ImportError('У файлі немає аркуша з даними.');
    const doc = xml(await zip.text(sheetName));
    const rows = [];
    for (const r of doc.getElementsByTagName('row')) {
      const row = [];
      for (const c of r.getElementsByTagName('c')) {
        const t = c.getAttribute('t');
        const v = c.getElementsByTagName('v')[0]?.textContent;
        let val;
        if (t === 's') val = shared[Number(v)];
        else if (t === 'inlineStr') val = [...c.getElementsByTagName('t')].map((x) => x.textContent).join('');
        else if (t === 'b') val = v === '1';
        else if (t === 'str' || t === 'e') val = v ?? '';
        else val = v === undefined ? '' : Number(v);
        row[colIndex(c.getAttribute('r') || '')] = val;
      }
      rows.push(Array.from(row, (x) => (x === undefined ? '' : x)));
    }
    return rows;
  }

  /* ---------- CSV (UTF-8 або Windows-1251) ---------- */
  function decodeText(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1251').decode(buf); }
  }
  function readCsv(text) {
    text = text.replace(/^\ufeff/, '');
    const first = text.split(/\r?\n/).slice(0, 10).join('\n');
    const delim = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0];
    const rows = [];
    let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  /* ---------- значення ---------- */
  function num(v) {
    if (typeof v === 'number') return v;
    const s = String(v ?? '').replace(/[\s\u00a0]/g, '').replace('−', '-').replace(',', '.').replace(/[^\d.\-]/g, '');
    const n = parseFloat(s);
    return isFinite(n) ? n : NaN;
  }
  function parseDateTime(dv, tv) {
    if (typeof dv === 'number' && dv > 20000) {
      // Серійна дата Excel (дні від 1899-12-30), час — дробова частина.
      const ms = Math.round((dv - 25569) * 86400000);
      const d = new Date(ms);
      return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds());
    }
    const s = `${dv ?? ''} ${typeof tv === 'number' ? '' : tv ?? ''}`.trim();
    let m = s.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (m) {
      const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
      const d = new Date(y, Number(m[2]) - 1, Number(m[1]), Number(m[4] || 0), Number(m[5] || 0), Number(m[6] || 0));
      if (typeof tv === 'number' && tv < 1) d.setSeconds(Math.round(tv * 86400));
      return d;
    }
    m = s.match(/(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] || 0), Number(m[5] || 0), Number(m[6] || 0));
    return null;
  }

  /* ---------- пошук колонок ---------- */
  const low = (v) => String(v ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  function findHeader(rows) {
    for (let i = 0; i < Math.min(rows.length, 30); i++) {
      const h = rows[i].map(low);
      const has = (re) => h.findIndex((x) => re.test(x));
      const date = has(/^дата|^date/);
      const amount = h.findIndex((x) => /сума|amount/.test(x) && /картк|card/.test(x));
      const anyAmount = has(/^сума|amount/);
      if (date >= 0 && (amount >= 0 || anyAmount >= 0)) {
        return {
          row: i,
          date,
          time: has(/^час$|^time$/),
          category: has(/категор|category/),
          card: h.findIndex((x) => /^картка|^card$|^номер картки/.test(x)),
          desc: has(/опис|призначення|description|деталі/),
          amount: amount >= 0 ? amount : anyAmount,
          currency: h.findIndex((x) => /валюта/.test(x) && /картк|card/.test(x)),
          balance: has(/залишок|balance/),
        };
      }
    }
    return null;
  }

  /* ---------- категорії ---------- */
  // Спершу назва продавця (для карти підписок це головне), потім категорія Привату.
  const BY_DESC = [
    [/openai|chatgpt|anthropic|claude|midjourney|cursor|perplexity|elevenlabs|runway|suno|poe\.com|character\.ai|deepl|grammarly|krea|leonardo|heygen|descript|ideogram|x\.ai|grok|mistral|replit|lovable|windsurf|codeium|higgsfield/i, 'e-subs-ai'],
    [/adobe|lightroom|photoshop|capture one|vsco|darkroom|dxo|luminar/i, 'e-photo-soft'],
    [/spotify|netflix|youtube|apple\.com|itunes|icloud|google|openai|chatgpt|anthropic|claude|notion|figma|github|canva|dropbox|megogo|sweet\.?tv|kyivstar ?tv|setanta|deezer|disney|hbo|prime video|amazon prime|patreon|telegram|discord|steam|playstation|xbox|microsoft|office ?365|1password|nordvpn|proton|duolingo|coursera|udemy|medium|twitch|boosty|midjourney|cursor|perplexity/i, 'e-subs'],
    [/uber|uklon|bolt|taxi|таксі/i, 'e-taxi'],
    [/glovo|bolt food|mcdonald|kfc|aroma|starbucks|кав|cafe|coffee|піца|pizza|сушi|суші/i, 'e-cafe'],
    [/атб|сільпо|novus|auchan|ашан|metro|фора|varus|еко ?маркет|silpo|rozetka/i, 'e-food'],
    [/київстар|kyivstar|vodafone|lifecell|воля|volia|triolan|ланет|lanet|datagroup/i, 'e-mobile'],
    [/аптек|apteka|pharm|доктор|клінік|clinic/i, 'e-health'],
  ];
  const BY_CAT = [
    [/підписк|інтернет-сервіс|цифров|онлайн-серв|софт|програм|ігри/, 'e-subs'],
    [/продукт|супермаркет|гіпермаркет/, 'e-food'],
    [/кафе|ресторан|фастфуд|бари/, 'e-cafe'],
    [/таксі/, 'e-taxi'],
    [/транспорт|проїзд|азс|пальне|паливо|авто|паркув/, 'e-transport'],
    [/комунал|дім|ремонт|меблі|будів/, 'e-home'],
    [/мобільн|зв.язок|інтернет|телебач/, 'e-mobile'],
    [/аптек|медиц|здоров|лікар/, 'e-health'],
    [/одяг|взуття/, 'e-clothes'],
    [/розваг|кіно|театр|спорт|відпочин|подорож|готел/, 'e-fun'],
    [/подарун|квіт|благодійн/, 'e-gifts'],
    [/освіт|навчан|книг/, 'e-study'],
    [/фото|відео/, 'e-photo-gear'],
    [/переказ/, 'e-p2p'],
  ];
  function guessCategory(desc, pcat, income) {
    if (income) {
      if (/кешбек|cashback|бонус/i.test(`${desc} ${pcat}`)) return 'i-cashback';
      if (/зарплат|заробітн|аванс/i.test(`${desc} ${pcat}`)) return 'i-salary';
      if (/переказ/i.test(`${desc} ${pcat}`)) return 'i-p2p';
      return 'i-other';
    }
    for (const [re, id] of BY_DESC) if (re.test(desc)) return id;
    const c = low(pcat);
    for (const [re, id] of BY_CAT) if (re.test(c)) return id;
    return 'e-other';
  }
  const isCash = (desc, pcat) => /зняття готівки|банкомат|atm|видача готівки/i.test(`${desc} ${pcat}`);

  // Стабільний ідентифікатор рядка: повторний імпорт того самого файлу не створить дублів.
  function hash(str) {
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 ^ c, 2246822519); }
    return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
  }

  /* ---------- головне ---------- */
  async function parseFile(file) {
    const buf = await file.arrayBuffer();
    const u8 = new Uint8Array(buf.slice(0, 8));
    let rows;
    if (u8[0] === 0x50 && u8[1] === 0x4b) rows = await readXlsx(buf);
    else if (u8[0] === 0xd0 && u8[1] === 0xcf) throw new ImportError('Це старий формат Excel (.xls). У Приват24 обери формат Excel (.xlsx) або CSV, або відкрий файл і збережи як .xlsx.');
    else if (u8[0] === 0x25 && u8[1] === 0x50) throw new ImportError('Це PDF. Для імпорту потрібна виписка у форматі Excel або CSV.');
    else rows = readCsv(decodeText(buf));
    const H = findHeader(rows);
    if (!H) throw new ImportError('Не знайшов у файлі колонок «Дата» і «Сума». Це точно виписка по картці?');
    const ops = [];
    const skipped = { currency: 0, bad: 0 };
    for (const r of rows.slice(H.row + 1)) {
      if (!r || r.every((x) => x === '' || x === undefined)) continue;
      const when = parseDateTime(r[H.date], H.time >= 0 ? r[H.time] : undefined);
      const amount = num(r[H.amount]);
      if (!when || !isFinite(amount) || amount === 0) { skipped.bad++; continue; }
      const cur = H.currency >= 0 ? String(r[H.currency] || '').trim().toUpperCase() : 'UAH';
      if (cur && !/^(UAH|ГРН|980)$/.test(cur)) { skipped.currency++; continue; }
      const card = H.card >= 0 ? String(r[H.card] || '').replace(/\D/g, '').slice(-4) : '';
      const desc = H.desc >= 0 ? String(r[H.desc] || '').replace(/\s+/g, ' ').trim() : '';
      const pcat = H.category >= 0 ? String(r[H.category] || '').trim() : '';
      const bal = H.balance >= 0 ? num(r[H.balance]) : NaN;
      const kop = Math.round(amount * 100);
      ops.push({
        id: 'p24-' + hash(`${card}|${when.getTime()}|${kop}|${desc}`),
        time: when.getTime(), card, desc, pcat, amount: kop,
        balance: isFinite(bal) ? Math.round(bal * 100) : null,
        cash: isCash(desc, pcat),
        categoryId: guessCategory(desc, pcat, kop > 0),
      });
    }
    // Однакові операції в одну секунду (напр. дві кави) отримують різні id.
    const seen = {};
    for (const o of ops) { seen[o.id] = (seen[o.id] || 0) + 1; if (seen[o.id] > 1) o.id += '-' + seen[o.id]; }
    if (!ops.length) throw new ImportError('У файлі не знайшлося гривневих операцій.');
    return { ops, skipped, cards: [...new Set(ops.map((o) => o.card))] };
  }

  return { parseFile, ImportError, guessCategory, _test: { readCsv, parseDateTime, findHeader, guessCategory, num } };
})();
