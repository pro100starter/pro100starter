// Логотипи магазинів і сервісів: назва з виписки → домен сайту.
// Іконку браузер бере з сервісу фавіконок Google лише за доменом (без сум і будь-яких твоїх даних).
const Brands = (() => {
  // [ключові слова, домен]. Конкретніші — вище (YouTube раніше за Google, Bolt Food раніше за Bolt).
  const LIST = [
    // підписки й сервіси
    // ШІ-сервіси
    ['openai|chatgpt', 'openai.com'], ['anthropic|claude\\.ai|claude', 'claude.ai'], ['midjourney', 'midjourney.com'],
    ['perplexity', 'perplexity.ai'], ['cursor', 'cursor.com'], ['elevenlabs|eleven labs', 'elevenlabs.io'], ['runway', 'runwayml.com'],
    ['suno', 'suno.com'], ['poe\\.com', 'poe.com'], ['character\\.ai', 'character.ai'], ['deepl', 'deepl.com'], ['grammarly', 'grammarly.com'],
    ['krea', 'krea.ai'], ['leonardo\\.ai|leonardo ai', 'leonardo.ai'], ['heygen', 'heygen.com'], ['descript', 'descript.com'],
    ['ideogram', 'ideogram.ai'], ['x\\.ai|grok', 'x.ai'], ['mistral', 'mistral.ai'], ['replit', 'replit.com'], ['lovable', 'lovable.dev'],
    ['windsurf|codeium', 'windsurf.com'], ['higgsfield', 'higgsfield.ai'], ['freepik', 'freepik.com'], ['gamma\\.app', 'gamma.app'],
    ['youtube', 'youtube.com'], ['google one|google storage|google play|google \\*|google', 'google.com'],
    ['apple\\.com|itunes|apple', 'apple.com'], ['netflix', 'netflix.com'], ['spotify', 'spotify.com'],
    ['adobe|lightroom|photoshop', 'adobe.com'], 
    ['notion', 'notion.so'], ['figma', 'figma.com'], ['canva', 'canva.com'], ['github', 'github.com'],
    ['microsoft|xbox|office 365|msft', 'microsoft.com'], ['dropbox', 'dropbox.com'], ['megogo', 'megogo.net'],
    ['sweet\\.tv|sweet tv', 'sweet.tv'], ['telegram', 'telegram.org'], ['patreon', 'patreon.com'], ['twitch', 'twitch.tv'],
    ['discord', 'discord.com'], ['duolingo', 'duolingo.com'], ['steam|valve', 'steampowered.com'],
    ['playstation|sony interactive', 'playstation.com'], ['artlist', 'artlist.io'], ['epidemic sound', 'epidemicsound.com'],
    ['envato', 'envato.com'], ['shutterstock', 'shutterstock.com'], ['frame\\.io', 'frame.io'], ['capcut', 'capcut.com'],
    ['blackmagic', 'blackmagicdesign.com'], ['dji', 'dji.com'], ['b&h|bhphoto', 'bhphotovideo.com'],
    ['amazon|amzn', 'amazon.com'], ['aliexpress', 'aliexpress.com'], ['temu', 'temu.com'], ['shein', 'shein.com'], ['ebay', 'ebay.com'],
    ['booking\\.com|booking', 'booking.com'], ['airbnb', 'airbnb.com'], ['ryanair', 'ryanair.com'], ['wizz', 'wizzair.com'],
    ['portmone', 'portmone.com.ua'], ['liqpay', 'liqpay.ua'], ['monobank|монобанк', 'monobank.ua'], ['приват|privat', 'privatbank.ua'],
    // транспорт і доставка
    ['bolt', 'bolt.eu'], ['uber', 'uber.com'], ['uklon|уклон', 'uklon.com.ua'], ['glovo', 'glovoapp.com'],
    ['нова пошта|nova poshta|novaposhta|novapay', 'novaposhta.ua'], ['укрпошта|ukrposhta', 'ukrposhta.ua'], ['meest', 'meest.com'],
    ['укрзалізниця|ukrzaliznytsia|uz\\.gov', 'uz.gov.ua'],
    // АЗС
    ['wog', 'wog.ua'], ['okko|окко', 'okko.ua'], ['socar', 'socar.ua'], ['upg', 'upg.ua'], ['shell', 'shell.ua'],
    // продукти й побут
    ['сільпо|silpo', 'silpo.ua'], ['атб|atb', 'atbmarket.com'], ['novus|новус', 'novus.ua'], ['metro|метро кеш', 'metro.ua'],
    ['auchan|ашан', 'auchan.ua'], ['varus|варус', 'varus.ua'], ['фора|fora', 'fora.ua'], ['velmart|велмарт', 'velmart.ua'],
    ['eko market|еко маркет', 'ekomarket.ua'], ['mega market|мегамаркет', 'megamarket.ua'], ['lidl', 'lidl.com'], ['biedronka', 'biedronka.pl'],
    ['eva|єва', 'eva.ua'], ['watsons', 'watsons.ua'], ['prostor|простор', 'prostor.ua'], ['epicentr|епіцентр', 'epicentrk.ua'],
    ['jysk', 'jysk.ua'], ['ikea', 'ikea.com'], ['leroy', 'leroymerlin.ua'],
    // техніка й маркетплейси
    ['rozetka|розетка', 'rozetka.com.ua'], ['comfy|комфі', 'comfy.ua'], ['foxtrot|фокстрот', 'foxtrot.com.ua'],
    ['eldorado|ельдорадо', 'eldorado.ua'], ['allo|алло', 'allo.ua'], ['citrus|цитрус', 'citrus.ua'], ['moyo|мойо', 'moyo.ua'],
    ['ябко|jabko', 'jabko.ua'], ['prom\\.ua|prom', 'prom.ua'], ['olx', 'olx.ua'], ['kasta', 'kasta.ua'], ['makeup', 'makeup.com.ua'],
    // одяг
    ['zara', 'zara.com'], ['h&m|h & m|hm\\.com', 'hm.com'], ['reserved', 'reserved.com'], ['sinsay', 'sinsay.com'],
    ['intertop|інтертоп', 'intertop.ua'], ['answear', 'answear.ua'], ['nike', 'nike.com'], ['adidas', 'adidas.com'], ['uniqlo', 'uniqlo.com'],
    // кафе
    ["mcdonald'?s?|макдональдз|mcd", 'mcdonalds.com'], ['kfc', 'kfc.ua'], ['пузата хата|puzata', 'puzatahata.ua'],
    ['aroma kava|арома кава', 'aromakava.com'], ['lviv croissants|львівські круасани', 'lvivcroissants.com'], ['starbucks', 'starbucks.com'],
    ['domino', 'dominos.ua'], ['сушія|sushiya', 'sushiya.ua'],
    // звʼязок
    ['київстар|kyivstar', 'kyivstar.ua'], ['vodafone|водафон', 'vodafone.ua'], ['lifecell|лайфсел', 'lifecell.ua'],
    // здоровʼя
    ['аптека анц|anc', 'anc.ua'], ['доброго дня|add\\.ua', 'add.ua'], ['подорожник|podorozhnyk', 'podorozhnyk.ua'], ['911', 'apteka911.ua'],
    ['sport life|спорт лайф', 'sportlife.ua'],
    // кіно
    ['multiplex|мультиплекс', 'multiplex.ua'], ['planeta kino|планета кіно', 'planetakino.ua'],
  ];
  const L = '\\p{L}\\p{N}';
  const RULES = LIST.map(([k, d]) => [new RegExp(`(?<![${L}])(?:${k})(?![${L}])`, 'iu'), d]);
  const DOMAIN = /(?<![\p{L}\p{N}.-])((?:[a-z0-9-]+\.)+(?:com\.ua|com|ua|net|org|io|ai|app|tv|me|co|so|eu|pl|de|dev))(?![a-z0-9-])/i;
  const cache = new Map();

  function domainFor(text) {
    const s = String(text || '').trim();
    if (!s) return null;
    if (cache.has(s)) return cache.get(s);
    let d = null;
    for (const [re, dom] of RULES) if (re.test(s)) { d = dom; break; }
    if (!d) { const m = s.match(DOMAIN); if (m) d = m[1].toLowerCase().replace(/^www\./, ''); }
    cache.set(s, d);
    return d;
  }
  const iconUrl = (domain) => `https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(domain)}`;
  const AI = new Set(['openai.com', 'claude.ai', 'midjourney.com', 'perplexity.ai', 'cursor.com', 'elevenlabs.io', 'runwayml.com', 'suno.com', 'poe.com',
    'character.ai', 'deepl.com', 'grammarly.com', 'krea.ai', 'leonardo.ai', 'heygen.com', 'descript.com', 'ideogram.ai', 'x.ai', 'mistral.ai',
    'replit.com', 'lovable.dev', 'windsurf.com', 'higgsfield.ai', 'gamma.app']);
  const isAI = (text) => AI.has(domainFor(text));
  return { domainFor, iconUrl, isAI, _list: LIST };
})();
