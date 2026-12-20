// Автооновлення: запускає Гаманець у безголовому браузері, бере дані з зашифрованого Gist,
// підтягує нові операції з Монобанку й зберігає назад. Запускається з GitHub Actions щогодини.
// Нічого з твоїх даних у журнал не виводиться.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const { MONO_TOKEN, GIST_TOKEN, SYNC_PASSWORD } = process.env;
if (!MONO_TOKEN || !GIST_TOKEN || !SYNC_PASSWORD) { console.log('Секрети не задані — пропускаю.'); process.exit(0); }

const root = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = http.createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '') || 'index.html';
  if (path.startsWith('..')) { res.writeHead(403).end(); return; }
  try { const body = await readFile(join(root, path)); res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }).end(body); }
  catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

const pw = await import('playwright').catch(() => import('playwright-core'));
const browser = await pw.chromium.launch(process.env.CI ? { channel: 'chrome' } : {});
let code = 0;
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  if (process.env.HAMANETS_MOCK) await (await import(process.env.HAMANETS_MOCK)).default(ctx);
  // Логотипи не потрібні.
  await ctx.route('https://www.google.com/**', (r) => r.abort());
  await ctx.addInitScript(({ g, p, m }) => {
    if (sessionStorage.getItem('init')) return;
    sessionStorage.setItem('init', '1');
    localStorage.clear();
    // Пароль додаємо лише після перевірки Gist, щоб застосунок сам не почав синхронізацію раніше.
    localStorage.setItem('hamanets.sync', JSON.stringify({ token: g }));
    localStorage.setItem('hamanets.mono', JSON.stringify({ token: m }));
    localStorage.setItem('hamanets.logos', 'off');
  }, { g: GIST_TOKEN, m: MONO_TOKEN });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { console.log('Помилка на сторінці:', e.message.slice(0, 200)); code = 1; });
  await page.goto(url);
  const result = await page.evaluate(async (pass) => {
    const idle = async () => { while (syncing) await new Promise((r) => setTimeout(r, 100)); };
    // 1. Gist має вже існувати: інакше скрипт створив би порожній.
    const r = await fetch('https://api.github.com/gists?per_page=100', { headers: { authorization: `Bearer ${Sync.cfg().token}`, accept: 'application/vnd.github+json' } });
    if (!r.ok) return { error: `GitHub не прийняв токен (${r.status}).` };
    const gist = (await r.json()).find((x) => x.files && x.files[Sync.FILE]);
    if (!gist) return { error: 'Не знайшов Gist Гаманця: спершу ввімкни синхронізацію в застосунку.' };
    Sync.setCfg({ gistId: gist.id, pass });
    // 2. Забрати дані.
    await idle();
    await doSync({ manual: true });
    if (ui.sync.state === 'error') return { error: 'Синхронізація: ' + ui.sync.msg };
    const linked = S.accounts.filter((a) => a.monoId && !a.archived).map((a) => a.monoId);
    if (!linked.length) return { error: 'У даних немає рахунків Монобанку: спершу підключи Монобанк у застосунку.' };
    Mono.setCfg({ selected: linked, known: linked });
    // 3. Монобанк → дані → Gist.
    const before = S.tx.length;
    await monoImport({ refresh: true });
    if (monoUi.msg) return { error: 'Монобанк: ' + monoUi.msg };
    await idle();
    await doSync({ manual: true });
    if (ui.sync.state === 'error') return { error: 'Синхронізація: ' + ui.sync.msg };
    return { ok: true, changed: S.tx.length !== before };
  }, SYNC_PASSWORD);
  if (result.error) { console.log(result.error); code = 1; }
  else console.log(result.changed ? 'Готово: є нові операції, збережено в Gist.' : 'Готово: нових операцій немає.');
} catch (e) {
  console.log('Збій:', String(e.message || e).slice(0, 200));
  code = 1;
} finally {
  await browser.close();
  server.close();
}
process.exit(code);
