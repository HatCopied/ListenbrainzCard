const express = require('express');
const path = require('path');
const fs = require('fs');
const puppeteer = require('puppeteer');
const dns = require('dns').promises;
const net = require('net');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;
const htmlFile = path.join(__dirname, 'LastfmCard.html');

// Recebe o HTML atual do navegador para gerar a imagem exatamente como o usuário está vendo.
app.use('/download-image', express.text({ type: ['text/html', 'text/plain'], limit: '2mb' }));

// ---------------------------------------------------------------------------
// Mapa musical (/mapa)
// ---------------------------------------------------------------------------
app.use('/vendor', express.static(path.join(__dirname, 'public', 'vendor'), { maxAge: '7d', setHeaders: (res, f) => { if (f.endsWith('.js') || f.endsWith('.css')) res.setHeader('Cache-Control', 'no-cache'); } }));
// Fonte Inter (a mesma instalada no Docker pro Chromium do download do card): o navegador e o servidor desenham o card igual.
const FONTS_DIR = path.join(__dirname, 'fonts');
const FONT_FILES = new Set(['Inter-Light.ttf', 'Inter-SemiBold.ttf', 'Inter-Bold.ttf', 'Inter-ExtraBold.ttf', 'Inter-Black.ttf']);
app.get('/fonts.css', (req, res) => res.sendFile(path.join(__dirname, 'fonts.css')));
app.get('/fonts/:file', (req, res) => {
  if (!FONT_FILES.has(req.params.file)) return res.status(404).end();
  res.set('Cache-Control', 'public, max-age=604800');
  res.sendFile(path.join(FONTS_DIR, req.params.file));
});
app.get('/mapa', (req, res) => res.sendFile(path.join(__dirname, 'mapa.html')));

// País de origem do artista via MusicBrainz (o Last.fm não informa país).
// O MusicBrainz aceita ~1 requisição por segundo e exige um User-Agent
// identificável: troque o contato abaixo (ou use a variável MB_CONTACT).
const MB_UA = 'Hatcharts-MapaMusical/1.0 (' + (process.env.MB_CONTACT || 'uso pessoal') + ')';
const MB_GAP_MS = 1100;
const CACHE_DIR = process.env.CACHE_DIR || path.join(__dirname, 'cache');
const COUNTRY_FILE = path.join(CACHE_DIR, 'artist-countries.json');
const NULL_TTL_MS = 30 * 24 * 3600 * 1000; // "sem país" é reconsultado depois de 30 dias

let countryCache = {};
try { countryCache = JSON.parse(fs.readFileSync(COUNTRY_FILE, 'utf8')); } catch (e) { /* cache novo */ }
let saveTimer = null;
function saveCountryCache() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
      fs.writeFileSync(COUNTRY_FILE, JSON.stringify(countryCache));
    } catch (e) { /* sem disco gravável: segue só em memória */ }
  }, 1500);
}

let mbChain = Promise.resolve();
const mbPending = new Map();
function mbFetch(url) {
  const run = mbChain.then(async () => {
    let res = await fetch(url, { headers: { 'User-Agent': MB_UA, Accept: 'application/json' } });
    await new Promise((r) => setTimeout(r, MB_GAP_MS));
    if (res.status === 429 || res.status === 503) {   // limite do MusicBrainz: espera e tenta mais uma vez
      await new Promise((r) => setTimeout(r, 2500));
      res = await fetch(url, { headers: { 'User-Agent': MB_UA, Accept: 'application/json' } });
    }
    if (!res.ok) throw new Error('MusicBrainz HTTP ' + res.status);
    return res.json();
  });
  mbChain = run.catch(() => {});
  return run;
}

function pickCountry(a) {
  if (!a) return null;
  if (a.country) return a.country;
  const codes = a.area && a['iso-3166-1-codes'] ? a.area['iso-3166-1-codes'] : (a.area && a.area['iso-3166-1-codes']);
  return codes && codes[0] ? codes[0] : null;
}

// Nome sem acento, sem artigo no começo e sem pontuação: "Os Mutantes" e "Mutantes" ficam iguais.
function normName(t) {
  return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/^(the|os|as|o|a|los|las|el|la|le|les|der|die|das)\s+/, '').replace(/[^a-z0-9]/g, '');
}
function cand(x) { return { c: pickCountry(x), d: x.disambiguation || x.type || '' }; }
// Devolve { c, s, d, a }: país, como foi achado (m = pelo MBID, n = pelo nome, r = por nome parecido),
// observação do MusicBrainz e os outros países de artistas com o mesmo nome (pra revisar depois).
async function lookupCountry(name, mbid) {
  if (mbid) {
    try {
      const j = await mbFetch('https://musicbrainz.org/ws/2/artist/' + encodeURIComponent(mbid) + '?fmt=json');
      const c = pickCountry(j);
      if (c) return { c, s: 'm', d: j.disambiguation || '', a: [] };
    } catch (e) { /* tenta a busca por nome */ }
  }
  const nn = normName(name);
  const others = (list, c) => {
    const seen = new Set([c]), out = [];
    list.forEach((x) => { const k = cand(x); if (k.c && !seen.has(k.c)) { seen.add(k.c); out.push(k); } });
    return out;
  };
  const q = 'artist:"' + name.replace(/(["\\])/g, '\\$1') + '"';
  const j = await mbFetch('https://musicbrainz.org/ws/2/artist/?fmt=json&limit=8&query=' + encodeURIComponent(q));
  const list = (j.artists || []).filter((x) => (x.score || 0) >= 90 && pickCountry(x));
  // nome igual primeiro, depois a pontuação
  list.sort((x, y) => ((normName(y.name) === nn) - (normName(x.name) === nn)) || ((y.score || 0) - (x.score || 0)));
  if (list.length) { const k = cand(list[0]); return { c: k.c, s: 'n', d: k.d, a: others(list.slice(1), k.c) }; }
  // última tentativa: busca solta, aceitando só nome parecido (ignora artigo e acento)
  const j2 = await mbFetch('https://musicbrainz.org/ws/2/artist/?fmt=json&limit=8&query=' + encodeURIComponent(name));
  const l2 = (j2.artists || []).filter((x) => normName(x.name) === nn && pickCountry(x));
  if (l2.length) { const k = cand(l2[0]); return { c: k.c, s: 'r', d: k.d, a: others(l2.slice(1), k.c) }; }
  return { c: null, s: 'n', d: '', a: [] };
}

// Cópia em disco do que o navegador guarda (países achados, dúvidas já vistas e países que você confirmou).
// Assim, se o navegador perder o localStorage (outra porta, perfil novo, cota cheia), nada volta a ficar "em dúvida".
const STATE_FILE = path.join(CACHE_DIR, 'user-state.json');
app.get('/state', (req, res) => {
  try { res.json(JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))); } catch (e) { res.json({}); }
});
app.put('/state', express.json({ limit: '10mb' }), (req, res) => {
  try {
    const b = req.body || {};
    const st = { cmap: b.cmap || {}, dmap: b.dmap || {}, ovr: b.ovr || {} };
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    try { if (fs.existsSync(STATE_FILE)) fs.copyFileSync(STATE_FILE, STATE_FILE + '.bak'); } catch (e) { /* sem backup */ }
    fs.writeFileSync(STATE_FILE, JSON.stringify(st));
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: 'Não consegui gravar o estado.' }); }
});

// Cópia em disco dos saves (o navegador manda; se ele perder o localStorage, os dados voltam daqui).
const STORES_DIR = path.join(CACHE_DIR, 'stores');
const storeFile = (u) => path.join(STORES_DIR, encodeURIComponent(String(u || '').trim().toLowerCase()).replace(/%/g, '_') + '.json');
app.get('/store', (req, res) => {
  const users = {};
  try { fs.readdirSync(STORES_DIR).filter((f) => f.endsWith('.json')).forEach((f) => {
    try { const d = JSON.parse(fs.readFileSync(path.join(STORES_DIR, f), 'utf8')); if (d && d.user) users[d.user] = d; } catch (e) { /* arquivo ruim: ignora */ }
  }); } catch (e) { /* pasta ainda não existe */ }
  res.json({ users });
});
app.put('/store', express.json({ limit: '60mb' }), (req, res) => {
  try {
    const b = req.body || {};
    if (!b.user || !b.data || !b.data.months) return res.status(400).json({ error: 'Faltou user ou data.' });
    fs.mkdirSync(STORES_DIR, { recursive: true });
    const f = storeFile(b.user);
    try { if (fs.existsSync(f)) fs.copyFileSync(f, f + '.bak'); } catch (e) { /* sem backup */ }
    fs.writeFileSync(f, JSON.stringify(Object.assign({}, b.data, { user: String(b.user) })));
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: 'Não consegui gravar o save.' }); }
});
app.delete('/store', (req, res) => {
  try { const f = storeFile(req.query.user); [f, f + '.bak'].forEach((x) => { if (fs.existsSync(x)) fs.unlinkSync(x); }); } catch (e) { /* ok */ }
  res.json({ ok: true });
});

app.get('/artist-country', async (req, res) => {
  const name = (req.query.name || '').toString().trim();
  const mbid = (req.query.mbid || '').toString().trim();
  const refresh = req.query.refresh === '1';
  if (!name) return res.status(400).json({ error: 'Parâmetro "name" é obrigatório.' });

  const key = (mbid || name).toLowerCase();
  const out = (r) => ({ country: r.c, src: r.s, d: r.d || '', alts: r.a || [] });
  const hit = countryCache[key];
  // entradas antigas (sem "s") são consultadas de novo uma vez, pra guardar como o país foi achado
  if (!refresh && hit && hit.s && (hit.c || Date.now() - hit.t < NULL_TTL_MS)) return res.json(out(hit));

  try {
    const pk = key + (refresh ? '|r' : '');
    if (!mbPending.has(pk)) {
      mbPending.set(pk, lookupCountry(name, mbid).finally(() => mbPending.delete(pk)));
    }
    const r = await mbPending.get(pk);
    countryCache[key] = { c: r.c, t: Date.now(), s: r.s, d: r.d, a: r.a };
    saveCountryCache();
    res.json(out(r));
  } catch (err) {
    // Erro temporário: não vai pro cache, o navegador tenta de novo depois.
    res.status(502).json({ error: 'Falha ao consultar o MusicBrainz.' });
  }
});


// ---------------------------------------------------------------------------
// Proxy de imagens (/img?u=<url>)
// Algumas fotos não carregam direto no navegador (bloqueio de hotlink, CDN que
// trava). O servidor busca a imagem com cabeçalhos de navegador comum, guarda
// em cache em disco e entrega pro mapa. Só aceita imagens e recusa endereços
// da rede local, pra não virar porta de entrada pra dentro da sua máquina.
// ---------------------------------------------------------------------------
const IMG_DIR = path.join(CACHE_DIR, 'img');
const IMG_MAX_BYTES = 25 * 1024 * 1024;
const IMG_TIMEOUT_MS = 15000;
const IMG_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const imgPending = new Map();

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  }
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase();
    if (l === '::1' || l === '::') return true;
    if (l.startsWith('::ffff:')) return isPrivateIp(l.slice(7));
    return /^f[cd]/.test(l) || /^fe[89ab]/.test(l);
  }
  return true;
}

async function assertPublicHost(hostname) {
  if (net.isIP(hostname)) { if (isPrivateIp(hostname)) throw new Error('host privado'); return; }
  const list = await dns.lookup(hostname, { all: true });
  if (!list.length || list.some((x) => isPrivateIp(x.address))) throw new Error('host privado');
}

async function fetchImageOnce(startUrl, refererMode) {
  let url = startUrl;
  for (let hop = 0; hop < 5; hop++) {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) throw new Error('protocolo inválido');
    await assertPublicHost(u.hostname);
    const headers = {
      'User-Agent': IMG_UA,
      'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
      'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8'
    };
    if (refererMode === 'self') headers.Referer = u.origin + '/';
    else if (refererMode === 'lastfm') headers.Referer = 'https://www.last.fm/';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), IMG_TIMEOUT_MS);
    try {
      const r = await fetch(url, { headers, redirect: 'manual', signal: controller.signal });
      if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { url = new URL(r.headers.get('location'), url).toString(); continue; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!type.startsWith('image/')) throw new Error('não é imagem');
      const len = Number(r.headers.get('content-length') || 0);
      if (len > IMG_MAX_BYTES) throw new Error('imagem grande demais');
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > IMG_MAX_BYTES) throw new Error('imagem grande demais');
      return { buf, type };
    } finally { clearTimeout(timer); }
  }
  throw new Error('redirecionamentos demais');
}

async function fetchImage(url) {
  let last;
  // tenta com a própria origem como Referer, depois como Last.fm, depois sem Referer
  for (const mode of ['self', 'lastfm', 'none']) {
    try { return await fetchImageOnce(url, mode); } catch (e) { last = e; if (/privado|inválido/.test(e.message)) break; }
  }
  throw last;
}

app.get('/img', async (req, res) => {
  const raw = (req.query.u || '').toString();
  let url;
  try { url = new URL(raw); if (!/^https?:$/.test(url.protocol)) throw 0; } catch (e) { return res.status(400).send('URL inválida.'); }
  const key = crypto.createHash('sha1').update(url.toString()).digest('hex');
  const file = path.join(IMG_DIR, key);
  const send = (buf, type) => {
    res.set({
      'Content-Type': type,
      'Cache-Control': 'public, max-age=2592000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox"
    });
    res.send(buf);
  };
  try {
    const type = fs.readFileSync(file + '.type', 'utf8');
    return send(fs.readFileSync(file), type);
  } catch (e) { /* ainda não está em cache */ }
  try {
    if (!imgPending.has(key)) imgPending.set(key, fetchImage(url.toString()).finally(() => imgPending.delete(key)));
    const { buf, type } = await imgPending.get(key);
    try { fs.mkdirSync(IMG_DIR, { recursive: true }); fs.writeFileSync(file, buf); fs.writeFileSync(file + '.type', type); } catch (e) { /* segue sem cache em disco */ }
    send(buf, type);
  } catch (err) {
    res.status(502).send('Não foi possível buscar a imagem.');
  }
});

app.get('/', (req, res) => {
  res.sendFile(htmlFile);
});

app.get('/download', (req, res) => {
  res.download(htmlFile, 'LastfmCard.html', (err) => {
    if (err && !res.headersSent) res.status(500).send('Erro ao baixar o arquivo.');
  });
});

// Busca a galeria de fotos de um artista em last.fm/music/<Artista>/+images.
// Essa busca precisa acontecer aqui no servidor (e não no navegador) por
// causa de CORS: o site do Last.fm não libera esse tipo de acesso direto
// via fetch() do front-end.
const ARTIST_IMAGE_PAGE_LIMIT = 4; // quantas páginas da galeria buscar por padrão
const ARTIST_IMAGE_TIMEOUT_MS = 10000;
// Atualizado em 01/09/2026: o Last.fm trocou o CDN de
// "lastfm.freetls.fmstatic.com" para "lastfm-img.freetls.fastly.net", e as
// fotos da galeria (dentro de <ul class="image-list">) agora vêm na pasta
// "avatar170s", sem extensão no final da URL (ex: .../avatar170s/<hash>).
// Restringimos à pasta avatar170s de propósito: o mesmo domínio também serve
// avatares de "ouvintes" e de "artistas parecidos" em outras seções da
// página, e não queremos misturar essas fotos com a galeria do artista.
const ARTIST_IMAGE_REGEX = /https:\/\/lastfm-img\.freetls\.fastly\.net\/i\/u\/avatar170s\/[0-9a-f]{20,40}/gi;

function extractGalleryImages(html) {
  const found = new Map();
  const add = (host, hash) => { if (!found.has(hash)) found.set(hash, host + '/i/u/770x0/' + hash); };
  // 1) método que sempre funcionou: página inteira, só a pasta avatar170s (a mesma das versões antigas)
  let m;
  ARTIST_IMAGE_REGEX.lastIndex = 0;
  while ((m = ARTIST_IMAGE_REGEX.exec(html)) !== null) add('https://lastfm-img.freetls.fastly.net', m[0].split('/').pop());
  // 2) reserva, se o Last.fm mudar o layout: qualquer pasta/host do CDN dentro da lista da galeria (<ul class="image-list">)
  if (!found.size) {
    const i = html.search(/class="[^"]*image-list/);
    if (i >= 0) {
      const e = html.indexOf('</ul>', i), region = html.slice(i, e > 0 ? e : undefined);
      const re = /(https?:\/\/[a-z0-9.-]+)\/i\/u\/(?:[a-z0-9_]+\/)?([0-9a-f]{20,40})/gi;
      while ((m = re.exec(region)) !== null) add(m[1], m[2]);
    }
  }
  return Array.from(found.values());
}


// ---------------------------------------------------------------------------
// Acesso às páginas HTML do Last.fm (galeria de fotos)
// O Last.fm passou a recusar (HTTP 406/403) pedidos que não parecem de um navegador
// de verdade, e recusa mais ainda quando vêm vários seguidos. Por isso aqui:
//  - os pedidos entram numa fila, com intervalo entre eles;
//  - os cookies que o Last.fm manda são guardados e reenviados;
//  - os cabeçalhos imitam um Chrome atual;
//  - se mesmo assim ele recusar (ou devolver uma página sem galeria), a página é
//    aberta num Chromium de verdade (Puppeteer), que o Last.fm costuma aceitar;
//  - depois de uma recusa, para de insistir por um tempo (insistir piora o bloqueio).
// ---------------------------------------------------------------------------
const LFM_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';
const LFM_GAP_MS = 2000;                                   // intervalo mínimo entre dois pedidos ao Last.fm
const LFM_COOLDOWNS_MS = [90e3, 5 * 60e3, 15 * 60e3];      // pausa após recusa: cresce a cada recusa seguida
const LFM_MAX_QUEUE = 6;                                   // pedidos esperando na fila; acima disso, responde "ocupado" sem ir ao Last.fm
const LFM_BROWSER_PREF_MS = 30 * 60e3;                     // se só o Chromium passou, usa direto por um tempo (1 pedido por artista, não 2)
const LFM_GALLERY_RE = /image-list|\/i\/u\//;
const lfmCookies = new Map();
// Página "Client Challenge": o Last.fm devolve 200, mas com um teste de JavaScript no lugar da página.
// Um navegador de verdade resolve sozinho em alguns segundos e recarrega; um fetch() nunca resolve.
const isLogin = (html) => /<title[^>]*>\s*Login\s*\|\s*Last\.fm/i.test(html || '') || /rel="canonical"\s+href="https:\/\/www\.last\.fm\/login/i.test(html || '');
const isChallenge = (html) => /<title>\s*Client Challenge|_fs-ch-/i.test(html || '');
// Sessão do Last.fm (opcional): se o servidor for mandado pra tela de Login, cole aqui os cookies de uma sessão sua já logada,
// na variável LASTFM_COOKIE ou no arquivo lastfm-cookie.txt (ao lado do server.js), no formato  sessionid=...; csrftoken=...
let lfmSession = (process.env.LASTFM_COOKIE || '').trim();
if (!lfmSession) { try { lfmSession = fs.readFileSync(path.join(__dirname, 'lastfm-cookie.txt'), 'utf8').replace(/\s+/g, ' ').trim(); } catch (e) { /* sem sessão */ } }
const lfmSessionPairs = lfmSession.split(';').map((c) => { const i = c.indexOf('='); return i > 0 ? [c.slice(0, i).trim(), c.slice(i + 1).trim()] : null; }).filter(Boolean);
if (lfmSessionPairs.length) lfmSessionPairs.forEach(([k, v]) => lfmCookies.set(k, v));
let lfmChain = Promise.resolve();
let lfmCooldownUntil = 0, lfmCooldownStatus = 429, lfmBlocks = 0, lfmQueued = 0, lfmBrowserFirstUntil = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function lfmStoreCookies(res) {
  let list = [];
  try { list = res.headers.getSetCookie ? res.headers.getSetCookie() : []; } catch (e) { /* sem cookies */ }
  if (!list.length) { const one = res.headers.get('set-cookie'); if (one) list = one.split(/,(?=\s*[A-Za-z0-9_\-]+=)/); }
  list.forEach((c) => { const kv = c.split(';')[0]; const i = kv.indexOf('='); if (i > 0) lfmCookies.set(kv.slice(0, i).trim(), kv.slice(i + 1).trim()); });
}

async function lfmFetch(url) {
  const headers = {
    'User-Agent': LFM_UA,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
    'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
    'Referer': 'https://www.last.fm/',
    'Upgrade-Insecure-Requests': '1',
    'Sec-Fetch-Dest': 'document',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'same-origin',
    'Sec-Fetch-User': '?1',
    'Sec-CH-UA': '"Chromium";v="158", "Google Chrome";v="158", "Not_A Brand";v="99"',
    'Sec-CH-UA-Mobile': '?0',
    'Sec-CH-UA-Platform': '"Windows"'
  };
  if (lfmCookies.size) headers.Cookie = Array.from(lfmCookies, ([k, v]) => k + '=' + v).join('; ');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ARTIST_IMAGE_TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    lfmStoreCookies(res);
    const html = res.ok ? await res.text() : '';
    return { status: res.status, html };
  } catch (e) {
    return { status: 0, html: '' };
  } finally { clearTimeout(timer); }
}

let lfmBrowserP = null, lfmBrowserTimer = null;
function lfmBrowser() {
  if (!lfmBrowserP) {
    lfmBrowserP = require('./lfm-launch').lfmLaunch(true).catch((e) => { lfmBrowserP = null; throw e; });
  }
  clearTimeout(lfmBrowserTimer);
  // fica aberto 10 min parado: o cookie que o Last.fm dá depois do teste de navegador continua valendo nos próximos pedidos
  lfmBrowserTimer = setTimeout(async () => {
    const p = lfmBrowserP; lfmBrowserP = null;
    try { (await p).close(); } catch (e) { /* já fechado */ }
  }, 10 * 60e3);
  return lfmBrowserP;
}

async function lfmViaBrowser(url, selector) {
  const browser = await lfmBrowser();
  const page = await browser.newPage();
  try {
    // UA do próprio Chromium, só sem o "Headless" (um UA diferente do resto do navegador denuncia robô)
    const ua = (await browser.userAgent()).replace(/HeadlessChrome/, 'Chrome');
    await page.setUserAgent(ua);
    await page.setExtraHTTPHeaders({ 'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7' });
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
      Object.defineProperty(navigator, 'languages', { get: () => ['pt-BR', 'pt', 'en-US', 'en'] });
    });
    // só imagem e vídeo ficam de fora; CSS e fonte carregam como num navegador normal (o teste do Last.fm pode conferir isso)
    await page.setRequestInterception(true);
    page.on('request', (rq) => { ['image', 'media'].includes(rq.resourceType()) ? rq.abort() : rq.continue(); });
    if (lfmSessionPairs.length) await page.setCookie(...lfmSessionPairs.map(([name, value]) => ({ name, value, domain: '.last.fm', path: '/', secure: true }))).catch(() => {});
    const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
    const sel = selector || '.image-list';
    // espera a página de verdade aparecer; se vier o "Client Challenge", dá até 25 s pra ele resolver e recarregar
    await page.waitForFunction((q) => !!document.querySelector(q) || !/Client Challenge/i.test(document.title), { timeout: 25000 }, sel).catch(() => {});
    await page.waitForSelector(sel, { timeout: 6000 }).catch(() => {});
    let html = '';
    try { html = await page.content(); } catch (e) { await sleep(1500); html = await page.content().catch(() => ''); }
    try { (await page.cookies('https://www.last.fm')).forEach((c) => lfmCookies.set(c.name, c.value)); } catch (e) { /* sem cookies */ }
    return { status: resp ? resp.status() : 0, html, challenge: isChallenge(html), login: isLogin(html) };
  } finally { await page.close().catch(() => {}); }
}

// Devolve { status, html }. Um pedido por vez, com intervalo; nunca estoura exceção.
function lfmPage(url, firstPage, opts) {
  const okRe = (opts && opts.okRe) || LFM_GALLERY_RE, selector = opts && opts.selector;
  if (lfmQueued >= LFM_MAX_QUEUE) return Promise.resolve({ status: 429, html: '' });   // fila cheia: nem entra
  lfmQueued++;
  const run = lfmChain.then(async () => {
    if (Date.now() < lfmCooldownUntil) return { status: lfmCooldownStatus, html: '' };
    const viaBrowserOnly = Date.now() < lfmBrowserFirstUntil;
    let r = viaBrowserOnly ? { status: 0, html: '' } : await lfmFetch(url);
    const blocked = r.status === 406 || r.status === 403 || r.status === 429 || r.status === 503 || r.status === 0;
    const challenged = r.status === 200 && isChallenge(r.html);
    const noGallery = challenged || (firstPage && r.status === 200 && !okRe.test(r.html));   // só a 1ª página: nas seguintes, "sem fotos" é o fim normal da lista
    if (blocked || noGallery) {
      if (!viaBrowserOnly) await sleep(1500);
      try {
        const b = await lfmViaBrowser(url, selector);
        if (b.status === 200 && !b.challenge && okRe.test(b.html)) { r = b; if (blocked || challenged) lfmBrowserFirstUntil = Date.now() + LFM_BROWSER_PREF_MS; }
        else if (b.login) r = { status: 200, html: b.html, login: true };   // página de Login: precisa do login-lastfm.js
        else if (b.challenge || challenged) r = { status: 403, html: '', challenge: true };   // o teste do Last.fm não passou
        else if (blocked) r = b.status && b.status !== 200 ? b : (r.status ? r : { status: 406, html: '' });
      } catch (e) { console.error('Last.fm via Chromium falhou:', e.message); if (challenged) r = { status: 403, html: '', challenge: true }; }
    }
    if (r.status === 403 || r.status === 406) console.error('Last.fm ' + r.status + ' em ' + url + (r.challenge ? ' (Client Challenge)' : ''));
    if (!r.challenge && !(opts && opts.noCooldown) && (r.status === 406 || r.status === 403 || r.status === 429 || r.status === 503)) {
      const wait = LFM_COOLDOWNS_MS[Math.min(lfmBlocks, LFM_COOLDOWNS_MS.length - 1)];
      lfmBlocks++; lfmCooldownUntil = Date.now() + wait; lfmCooldownStatus = r.status;
      console.error('Last.fm recusou (' + r.status + '); sem novos pedidos por ' + Math.round(wait / 1000) + ' s.');
    } else if (r.status === 200) lfmBlocks = 0;   // voltou a funcionar: zera a escalada
    if (r.challenge) console.error('Last.fm: Client Challenge não passou nem pelo Chromium.');
    await sleep(LFM_GAP_MS + Math.floor(Math.random() * 600));
    return r;
  }).finally(() => { lfmQueued--; });
  lfmChain = run.catch(() => {});
  return run;
}

// Resultado de cada galeria fica guardado um tempo: evita repetir pedido ao Last.fm
// (inclusive o "tentar de novo" que o navegador faz quando vem vazio).
const GALLERY_FILE = path.join(CACHE_DIR, 'lastfm-galleries.json');
const GALLERY_OK_TTL = 24 * 3600 * 1000, GALLERY_EMPTY_TTL = 10 * 60 * 1000;
const galleryCache = new Map();
try {   // galerias achadas sobrevivem a reinício do servidor (menos pedido ao Last.fm)
  const saved = JSON.parse(fs.readFileSync(GALLERY_FILE, 'utf8'));
  Object.keys(saved).forEach((k) => { if (saved[k].until > Date.now()) galleryCache.set(k, saved[k]); });
} catch (e) { /* cache novo */ }
let galleryTimer = null;
function saveGalleryCache() {
  clearTimeout(galleryTimer);
  galleryTimer = setTimeout(() => {
    try {
      const o = {}; galleryCache.forEach((v, k) => { if (v.data.images.length && v.until > Date.now()) o[k] = v; });
      fs.mkdirSync(CACHE_DIR, { recursive: true }); fs.writeFileSync(GALLERY_FILE, JSON.stringify(o));
    } catch (e) { /* só em memória */ }
  }, 1500);
}

app.get('/artist-images', async (req, res) => {
  const artist = (req.query.artist || '').toString().trim();
  if (!artist) {
    return res.status(400).json({ error: 'Parâmetro "artist" é obrigatório.' });
  }

  // Segue exatamente o padrão da URL do site: espaços viram "+".
  const slug = encodeURIComponent(artist).replace(/%20/g, '+');
  const pages = Math.min(Math.max(parseInt(req.query.pages, 10) || ARTIST_IMAGE_PAGE_LIMIT, 1), 10);

  const cacheKey = slug + '|' + pages;
  const cached = galleryCache.get(cacheKey);
  if (cached && Date.now() < cached.until) { res.set('Cache-Control', 'no-store'); return res.json(cached.data); }

  try {
    const allImages = [];
    const seen = new Set();
    let note = '';

    for (let page = 1; page <= pages; page++) {
      const url = `https://www.last.fm/music/${slug}/+images${page > 1 ? `?page=${page}` : ''}`;
      const r = await lfmPage(url, page === 1);

      if (r.status === 404) { if (page === 1) note = 'empty'; break; }              // artista sem página no Last.fm
      if (r.status !== 200) { if (page === 1) note = 'http-' + r.status; break; }   // recusado (406, 403, 429...)

      const pageImages = extractGalleryImages(r.html).filter((img) => {
        if (seen.has(img)) return false;
        seen.add(img);
        return true;
      });

      if (!pageImages.length) { if (page === 1) note = LFM_GALLERY_RE.test(r.html) ? 'no-match' : 'empty'; break; } // acabaram as páginas com fotos novas
      allImages.push(...pageImages);
    }

    const data = { images: allImages, note: allImages.length ? '' : note };
    if (allImages.length) { galleryCache.set(cacheKey, { until: Date.now() + GALLERY_OK_TTL, data }); saveGalleryCache(); }
    else if (note === 'empty') galleryCache.set(cacheKey, { until: Date.now() + GALLERY_EMPTY_TTL, data });   // recusas (http-*) nunca ficam guardadas
    res.set('Cache-Control', 'no-store');
    res.json(data);
  } catch (err) {
    console.error('Erro ao buscar galeria do Last.fm:', err);
    res.status(502).json({ error: 'Não foi possível buscar a galeria no Last.fm.' });
  }
});

// ---------------------------------------------------------------------------
// Tops do usuário lidos das páginas públicas do Last.fm (/lastfm-top)
// Substitui a API do Last.fm (que passou a exigir conta Pro): em vez de chamar
// user.gettopartists / user.gettoptracks, o servidor abre
//   last.fm/user/<usuario>/library/artists?date_preset=...&page=N
//   last.fm/user/<usuario>/library/tracks?date_preset=...&page=N
// pela mesma fila das galerias (intervalo entre pedidos, cookies, Chromium de reserva
// e pausa depois de recusa). Cada chamada devolve UMA página (50 itens); o mapa pede
// as páginas em sequência e mostra o andamento.
// Resposta: { rows: [...], more: bool, note: '' }  —  note: no-user | empty | no-match | http-XXX
// ---------------------------------------------------------------------------
const LIB_PRESETS = { overall: 'ALL', '12month': 'LAST_365_DAYS', '6month': 'LAST_180_DAYS', '3month': 'LAST_90_DAYS', '1month': 'LAST_30_DAYS', '7day': 'LAST_7_DAYS' };
const LIB_OPTS = { okRe: /chartlist/, selector: '.chartlist', noCooldown: true };
const LIB_TTL = 30 * 60 * 1000;
const libCache = new Map();

function htmlDecode(t) {
  return String(t || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0*39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n)).replace(/&nbsp;/g, ' ');
}
const stripTags = (t) => htmlDecode(String(t || '').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
// nome de um link: prefere o atributo title (já limpo), senão o texto de dentro
function linkName(cell) {
  const m = String(cell || '').match(/<a\b[^>]*>([\s\S]*?)<\/a>/i);
  if (!m) return '';
  const t = m[0].match(/\btitle="([^"]*)"/i);
  return htmlDecode(t ? t[1] : stripTags(m[1])).trim();
}
function cellOf(row, cls) {
  const m = row.match(new RegExp('<td\\b[^>]*class="[^"]*' + cls + '[^"]*"[^>]*>([\\s\\S]*?)</td>', 'i'));
  return m ? m[1] : '';
}
function extractLibrary(html, kind) {
  const rows = [];
  const re = /<tr\b[^>]*class="[^"]*chartlist-row[^"]*"[^>]*>([\s\S]*?)<\/tr>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const row = m[1];
    const name = linkName(cellOf(row, 'chartlist-name'));
    if (!name) continue;
    // scrobbles: "1,234 scrobbles" / "1.234 scrobbles" — só os dígitos interessam
    const cm = row.match(/chartlist-count-bar-value[^>]*>\s*([\d.,\s\u00a0]+)/i);
    const plays = cm ? Number(cm[1].replace(/\D/g, '')) : 0;
    if (kind === 'tracks') {
      const artist = linkName(cellOf(row, 'chartlist-artist'));
      if (!artist) continue;
      rows.push({ name, artist, plays });
    } else rows.push({ name, plays });
  }
  return rows;
}

app.get('/lastfm-top', async (req, res) => {
  const user = (req.query.user || '').toString().trim();
  const kind = req.query.type === 'tracks' ? 'tracks' : 'artists';
  const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v));
  const from = (req.query.from || '').toString(), to = (req.query.to || '').toString();
  // intervalo de datas (o card usa o mês) tem prioridade sobre o período pronto (o mapa)
  const range = isDay(from) && isDay(to) ? 'from=' + from + '&to=' + to : '';
  const preset = LIB_PRESETS[(req.query.period || 'overall').toString()] || 'ALL';
  const page = Math.min(Math.max(parseInt(req.query.page, 10) || 1, 1), 40);
  res.set('Cache-Control', 'no-store');
  if (!/^[A-Za-z0-9_.\-]{2,40}$/.test(user)) return res.status(400).json({ error: 'Usuário do Last.fm inválido.' });

  const cacheKey = [user.toLowerCase(), kind, range || preset, page].join('|');
  const hit = libCache.get(cacheKey);
  if (hit && Date.now() < hit.until) return res.json(hit.data);

  try {
    const url = 'https://www.last.fm/user/' + encodeURIComponent(user) + '/library/' + kind + '?' + (range || 'date_preset=' + preset) + (page > 1 ? '&page=' + page : '');
    const r = await lfmPage(url, page === 1, LIB_OPTS);
    if (r.status === 404) return res.json({ rows: [], more: false, note: 'no-user' });
    if (r.status !== 200) return res.json({ rows: [], more: false, note: 'http-' + r.status });   // recusas nunca ficam em cache
    if (r.login || isLogin(r.html)) return res.json({ rows: [], more: false, note: 'login' });   // Last.fm mandou pro Login: não é "sem atividade"
    const rows = extractLibrary(r.html, kind);
    const hasPager = /pagination/i.test(r.html);
    const more = /pagination-next/i.test(r.html) || (!hasPager && rows.length >= 50);
    const data = { rows, more: rows.length ? more : false, note: rows.length ? '' : (/chartlist/.test(r.html) ? 'no-match' : 'empty') };
    if (rows.length) libCache.set(cacheKey, { until: Date.now() + LIB_TTL, data });
    res.json(data);
  } catch (err) {
    console.error('Erro ao ler a biblioteca do Last.fm:', err);
    res.status(502).json({ error: 'Não foi possível buscar seus dados no Last.fm.' });
  }
});

// ---------------------------------------------------------------------------
// Foto de artista pelo Deezer (/artist-photo?name=...)
// A API pública do Deezer devolve a foto do artista em 1000x1000 (campo picture_xl), sem chave.
// O navegador não pode chamar a API direto (sem CORS), então a busca passa por aqui e fica em cache.
// ---------------------------------------------------------------------------
const DZ_FILE = path.join(CACHE_DIR, 'deezer-artists.json');
const DZ_OK_TTL_MS = 30 * 24 * 3600 * 1000, DZ_NULL_TTL_MS = 3 * 24 * 3600 * 1000;
let dzCache = {};
try { dzCache = JSON.parse(fs.readFileSync(DZ_FILE, 'utf8')); } catch (e) { /* cache novo */ }
let dzTimer = null;
function saveDz() {
  clearTimeout(dzTimer);
  dzTimer = setTimeout(() => {
    try { fs.mkdirSync(CACHE_DIR, { recursive: true }); fs.writeFileSync(DZ_FILE, JSON.stringify(dzCache)); } catch (e) { /* só em memória */ }
  }, 1500);
}
const dzPending = new Map();
async function deezerArtist(name) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  let j;
  try {
    const r = await fetch('https://api.deezer.com/search/artist?limit=10&q=' + encodeURIComponent(name), { headers: { Accept: 'application/json' }, signal: controller.signal });
    if (!r.ok) throw new Error('Deezer HTTP ' + r.status);
    j = await r.json();
  } finally { clearTimeout(timer); }
  if (j && j.error) throw new Error('Deezer: ' + (j.error.message || 'erro'));
  const nn = normName(name);
  // só aceita artista de nome igual (sem acento/artigo) e com foto de verdade (artista sem foto vem com o hash vazio)
  const list = ((j && j.data) || []).filter((x) => normName(x.name) === nn && /\/images\/artist\/[0-9a-f]{16,}\//.test(x.picture_xl || ''));
  list.sort((a, b) => (b.nb_fan || 0) - (a.nb_fan || 0));
  return list.length ? { u: list[0].picture_xl, n: list[0].name } : { u: null, n: '' };
}
app.get('/artist-photo', async (req, res) => {
  const name = (req.query.name || '').toString().trim();
  if (!name) return res.status(400).json({ error: 'Parâmetro "name" é obrigatório.' });
  const key = normName(name) || name.toLowerCase();
  const hit = dzCache[key];
  if (hit && Date.now() - hit.t < (hit.u ? DZ_OK_TTL_MS : DZ_NULL_TTL_MS)) return res.json({ url: hit.u, name: hit.n });
  try {
    if (!dzPending.has(key)) dzPending.set(key, deezerArtist(name).finally(() => dzPending.delete(key)));
    const r = await dzPending.get(key);
    dzCache[key] = { u: r.u, n: r.n, t: Date.now() };
    saveDz();
    res.json({ url: r.u, name: r.n });
  } catch (err) {
    res.status(502).json({ error: 'Falha ao consultar o Deezer.' }); // não vai pro cache: tenta de novo depois
  }
});

// ---------------------------------------------------------------------------
// Compartilhar (card de música / álbum / vídeo): /track-info e /audio-preview
// /track-info?artist=...&track=...[&preview=1] procura a faixa no Deezer (sem chave) e devolve o álbum, a capa em alta
// e o trecho de 30 s (preview). O endereço do trecho tem prazo de validade, por isso só fica em cache por algumas
// horas; o álbum e a capa ficam em cache por 30 dias.
// /audio-preview?url=... entrega o trecho pela própria origem (o navegador só consegue gravar o áudio no vídeo assim).
// ---------------------------------------------------------------------------
const TI_FILE = path.join(CACHE_DIR, 'deezer-tracks.json');
const TI_OK_TTL_MS = 30 * 24 * 3600 * 1000, TI_NULL_TTL_MS = 12 * 3600 * 1000, TI_PREV_TTL_MS = 6 * 3600 * 1000;
let tiCache = {};
try { tiCache = JSON.parse(fs.readFileSync(TI_FILE, 'utf8')); } catch (e) { /* cache novo */ }
let tiTimer = null;
function saveTi() {
  clearTimeout(tiTimer);
  tiTimer = setTimeout(() => {
    try { fs.mkdirSync(CACHE_DIR, { recursive: true }); fs.writeFileSync(TI_FILE, JSON.stringify(tiCache)); } catch (e) { /* só em memória */ }
  }, 1500);
}
const tiPending = new Map();
// título sem "(Remastered)", "- Live", "[Deluxe]" etc., pra comparar com o que o Last.fm escreveu
function normTitle(t) { return normName(String(t || '').replace(/\([^)]*\)|\[[^\]]*\]|\s-\s.*$/g, '')); }
const COMPILATION_RE = /greatest|best of|hits|collection|essential|anthology|karaoke|tribute|playlist|compilation|remix|sessions?$/i;
function deezerPick(list, artist, track, loose) {
  const na = normName(artist), nt = normTitle(track);
  const same = (n) => n === na || (loose && na.length > 3 && (n.includes(na) || na.includes(n)));
  const cand = (list || []).filter((x) => x && x.artist && same(normName(x.artist.name)) && x.album);
  // pontua: título igual vale mais; álbum que parece coletânea/ao vivo vale menos (o álbum "de verdade" costuma ser o que a pessoa quer)
  const scored = cand.map((x, i) => {
    let sc = 0;
    const tt = normTitle(x.title_short || x.title);
    if (tt === nt) sc += 10; else if (nt && (tt.includes(nt) || nt.includes(tt))) sc += 3; else sc -= 20;
    if (COMPILATION_RE.test(x.album.title || '')) sc -= 5;
    if (/live|ao vivo|acoustic|acustico/i.test(x.title || '')) sc -= 4;
    if (!(x.album.cover_xl || x.album.cover_big)) sc -= 6;   // sem capa vale menos que um álbum com capa
    return { x, sc: sc - i * 0.01 };
  }).filter((o) => o.sc > -10).sort((a, b) => b.sc - a.sc);
  if (!scored.length) return null;
  const x = scored[0].x;
  // se a melhor não tem trecho, usa o trecho de outra versão da mesma música (só o áudio; álbum e capa continuam os da melhor)
  const alt = x.preview ? null : scored.find((o) => o.x.preview && o.sc >= scored[0].sc - 6);
  return { a: x.album.title || '', id: x.album.id || 0, c: x.album.cover_xl || x.album.cover_big || x.album.cover_medium || '', p: x.preview || (alt ? alt.x.preview : ''), tid: x.id || 0, title: x.title_short || x.title || '', d: x.duration || 0 };
}
async function deezerTrack(artist, track, prio) {
  // 1) busca precisa (campos artist/track); 2) se não achar, busca solta pelo texto, aceitando nome de artista parecido.
  // Antes, quando a 1ª falhava, o card usava a foto do artista no lugar da capa do álbum.
  const q1 = 'artist:"' + artist.replace(/"/g, ' ') + '" track:"' + track.replace(/"/g, ' ') + '"';
  const j1 = await deezerJson('https://api.deezer.com/search?limit=25&q=' + encodeURIComponent(q1), prio);
  let r = deezerPick(j1 && j1.data, artist, track, false);
  if (!r || !r.c) {
    const j2 = await deezerJson('https://api.deezer.com/search?limit=25&q=' + encodeURIComponent(artist + ' ' + normTitle(track)), prio);
    const r2 = deezerPick(j2 && j2.data, artist, track, true);
    if (r2 && (!r || r2.c)) r = r2;
  }
  // achou a faixa mas veio sem trecho: pergunta direto pela faixa (a página da faixa às vezes traz o trecho que a busca não trouxe)
  if (r && !r.p && r.tid) {
    try { const jt = await deezerJson('https://api.deezer.com/track/' + r.tid, prio); if (jt && jt.preview) r.p = jt.preview; } catch (e) { /* segue sem trecho */ }
  }
  return r || { a: '', id: 0, c: '', p: '', title: '', d: 0 };
}
// Busca de música pro card/vídeo: /track-search?q=...
app.get('/track-search', async (req, res) => {
  const q = (req.query.q || '').toString().trim().slice(0, 100);
  if (q.length < 2) return res.json({ tracks: [] });
  try {
    const j = await deezerJson('https://api.deezer.com/search?limit=15&q=' + encodeURIComponent(q), true);
    const seen = new Set();
    const tracks = ((j && j.data) || []).filter((x) => x && x.id && x.title && x.artist).map((x) => ({
      id: x.id, title: x.title_short || x.title, artist: x.artist.name || '', album: (x.album && x.album.title) || '', albumId: (x.album && x.album.id) || 0,
      cover: (x.album && (x.album.cover_xl || x.album.cover_big || x.album.cover_medium)) || '', preview: x.preview || ''
    })).filter((x) => { const k = normName(x.artist) + '|' + normTitle(x.title); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 8);
    res.json({ tracks });
  } catch (err) {
    res.status(502).json({ error: 'Falha ao consultar o Deezer.' });
  }
});
app.get('/track-info', async (req, res) => {
  const artist = (req.query.artist || '').toString().trim(), track = (req.query.track || '').toString().trim();
  if (!artist || !track) return res.status(400).json({ error: 'Parâmetros "artist" e "track" são obrigatórios.' });
  const wantPrev = req.query.preview === '1';
  const key = normName(artist) + '|' + normTitle(track);
  const out = (h) => ({ album: h.a, albumId: h.id, cover: h.c, preview: h.p, title: h.title, duration: h.d });
  const now = Date.now();
  const force = req.query.fresh === '1';   // o navegador pede \"fresh\" quando o endereço do trecho guardado deu 403 (venceu)
  const hit = force ? null : tiCache[key];
  if (hit && now - hit.t < (hit.a && hit.c ? TI_OK_TTL_MS : TI_NULL_TTL_MS) && (!wantPrev || !hit.a || now - (hit.pt || 0) < TI_PREV_TTL_MS)) return res.json(out(hit));
  try {
    if (!tiPending.has(key)) tiPending.set(key, deezerTrack(artist, track, req.query.bg !== '1').finally(() => tiPending.delete(key)));
    const r = await tiPending.get(key);
    tiCache[key] = Object.assign({}, r, { t: now, pt: now });
    saveTi();
    res.json(out(tiCache[key]));
  } catch (err) {
    res.status(502).json({ error: 'Falha ao consultar o Deezer.' });   // erro não vai pro cache
  }
});
app.get('/audio-preview', async (req, res) => {
  let url;
  try { url = new URL((req.query.url || '').toString()); } catch (e) { return res.status(400).send('URL inválida.'); }
  // só trechos do próprio Deezer (nada de servir de proxy aberto)
  if (url.protocol !== 'https:' || !/(^|\.)dzcdn\.net$/i.test(url.hostname)) return res.status(400).send('Só trechos do Deezer (' + url.hostname + ').');
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
  // 3 jeitos de pedir, do mais simples ao mais "navegador": o 1º é o de sempre (era o que funcionava), os outros só entram se o Deezer recusar
  const variants = [
    ['simples', {}],
    ['navegador', { 'User-Agent': UA, Accept: 'audio/mpeg,audio/*;q=0.9,*/*;q=0.5' }],
    ['navegador+origem', { 'User-Agent': UA, Accept: '*/*', Referer: 'https://www.deezer.com/', Origin: 'https://www.deezer.com' }]
  ];
  const msgs = [];
  for (let a = 0; a < variants.length; a++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const r = await fetch(url.toString(), { signal: controller.signal, headers: variants[a][1] });
      if (!r.ok) { msgs.push(variants[a][0] + ': HTTP ' + r.status); continue; }
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 6 * 1024 * 1024) { msgs.push('arquivo grande demais'); break; }
      if (buf.length < 2000) { msgs.push(variants[a][0] + ': resposta pequena (' + buf.length + ' bytes)'); continue; }
      res.set({ 'Content-Type': 'audio/mpeg', 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
      return res.send(buf);
    } catch (err) {
      msgs.push(variants[a][0] + ': ' + ((err && err.name === 'AbortError') ? 'demorou mais de 15 s' : 'rede ' + (err && (err.cause && err.cause.code || err.message) || err)));
    } finally { clearTimeout(timer); }
  }
  const lastMsg = 'Deezer em ' + url.hostname + ' recusou (' + msgs.join(' | ') + ')';
  console.error('[audio-preview] falhou:', lastMsg);
  res.status(502).send(lastMsg);
});

// ---------------------------------------------------------------------------
// Busca de álbum pro card/vídeo de álbum: /album-search?q=... e /album-tracks?id=...
// O Deezer (sem chave) acha o álbum e devolve as faixas; quem cruza com o que a pessoa ouviu é o navegador.
// ---------------------------------------------------------------------------
const albCache = new Map();   // id -> { t, data }
// Deezer recusa rajadas ("Quota limit exceeded") e às vezes demora: pedidos com intervalo mínimo e até 4 tentativas.
// Antes, uma recusa virava erro na hora e a música ficava sem capa/trecho até recarregar.
let dzSlot = 0;
// prio=true (o que você clicou) não espera na fila do que corre de fundo (lista de álbuns, pré-carga); só o de fundo é espaçado.
async function deezerJson(url, prio) {
  let lastErr;
  for (let a = 0; a < 4; a++) {
    if (!prio) {
      const slot = Math.max(Date.now(), dzSlot + 150); dzSlot = slot;
      if (slot > Date.now()) await new Promise((r) => setTimeout(r, slot - Date.now()));
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const r = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
      if (!r.ok) { const e = new Error('Deezer HTTP ' + r.status); e.retry = r.status === 429 || r.status >= 500; throw e; }
      const j = await r.json();
      if (j && j.error) { const m = String(j.error.message || 'erro'); const e = new Error('Deezer: ' + m); e.retry = j.error.code === 4 || /quota|limit/i.test(m); throw e; }
      return j;
    } catch (e) {
      lastErr = e;
      if (e.retry === false || a === 3) break;
      await new Promise((r) => setTimeout(r, 700 * (a + 1)));
    } finally { clearTimeout(timer); }
  }
  throw lastErr;
}
app.get('/album-search', async (req, res) => {
  const q = (req.query.q || '').toString().trim().slice(0, 100);
  if (q.length < 2) return res.json({ albums: [] });
  try {
    const j = await deezerJson('https://api.deezer.com/search/album?limit=12&q=' + encodeURIComponent(q));
    const seen = new Set();
    const albums = ((j && j.data) || []).filter((x) => x && x.id && x.title && x.artist).map((x) => ({
      id: x.id, title: x.title, artist: x.artist.name || '', cover: x.cover_xl || x.cover_big || x.cover_medium || x.cover || ''
    })).filter((x) => { const k = normName(x.artist) + '|' + normTitle(x.title); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 8);
    if (albums.length < 3) {   // Deezer achou pouco: completa com o MusicBrainz (a "Wikipédia" de música; não precisa de chave)
      try {
        const mb = await mbFetch('https://musicbrainz.org/ws/2/release-group?fmt=json&limit=8&query=' + encodeURIComponent(q));
        ((mb && mb['release-group']) || []).forEach((g) => {
          const artist = (g['artist-credit'] && g['artist-credit'][0] && g['artist-credit'][0].name) || '';
          if (!g.id || !g.title || !artist) return;
          const k = normName(artist) + '|' + normTitle(g.title);
          if (seen.has(k)) return; seen.add(k);
          albums.push({ id: 'mb:' + g.id, title: g.title, artist, cover: 'https://coverartarchive.org/release-group/' + g.id + '/front-500' });
        });
      } catch (e) { /* segue só com o Deezer */ }
    }
    res.json({ albums: albums.slice(0, 8) });
  } catch (err) {
    res.status(502).json({ error: 'Falha ao consultar o Deezer.' });
  }
});
app.get('/album-tracks', async (req, res) => {
  const rawId = (req.query.id || '').toString();
  if (/^mb:[0-9a-f-]{36}$/i.test(rawId)) {   // álbum que veio do MusicBrainz: junta as faixas das edições (padrão, deluxe...)
    const rg = rawId.slice(3), hit0 = albCache.get(rawId);
    if (hit0 && Date.now() - hit0.t < 6 * 3600 * 1000) return res.json(hit0.data);
    try {
      const j = await mbFetch('https://musicbrainz.org/ws/2/release?fmt=json&limit=4&inc=recordings+artist-credits&release-group=' + rg);
      const names = [], seenN = new Set();
      let artist = (req.query.artist || '').toString();
      (j.releases || []).forEach((r) => {
        if (!artist && r['artist-credit'] && r['artist-credit'][0]) artist = r['artist-credit'][0].name || '';
        (r.media || []).forEach((m) => (m.tracks || []).forEach((t) => { const n = t.title; if (n && !seenN.has(n)) { seenN.add(n); names.push(n); } }));
      });
      if (!names.length) return res.status(404).json({ error: 'O MusicBrainz não tem as faixas desse álbum.' });
      const data = { id: rawId, title: (req.query.title || '').toString(), artist, cover: 'https://coverartarchive.org/release-group/' + rg + '/front-500', tracks: names };
      albCache.set(rawId, { t: Date.now(), data });
      return res.json(data);
    } catch (err) { return res.status(502).json({ error: 'Falha ao consultar o MusicBrainz.' }); }
  }
  const id = parseInt(rawId, 10);
  if (!id || id < 0) return res.status(400).json({ error: 'Álbum inválido.' });
  const hit = albCache.get(id);
  if (hit && Date.now() - hit.t < 6 * 3600 * 1000) return res.json(hit.data);
  try {
    const [al, tr] = await Promise.all([deezerJson('https://api.deezer.com/album/' + id), deezerJson('https://api.deezer.com/album/' + id + '/tracks?limit=100')]);
    const data = {
      id, title: al.title || '', artist: (al.artist && al.artist.name) || '',
      cover: al.cover_xl || al.cover_big || al.cover_medium || al.cover || '',
      tracks: ((tr && tr.data) || []).map((x) => x.title_short || x.title).filter(Boolean)
    };
    albCache.set(id, { t: Date.now(), data });
    res.json(data);
  } catch (err) {
    res.status(502).json({ error: 'Falha ao consultar o Deezer.' });
  }
});

// Capa de um álbum pelo nome: /album-lookup?artist=...&album=... (Deezer primeiro; se não achar, MusicBrainz + Cover Art Archive).
// Usado quando o ListenBrainz guardou o nome do álbum mas não a capa.
const alkCache = new Map();   // "artista|álbum" -> { t, data }
function pickAlbumMatch(list, artist, album, loose) {
  const na = normName(artist), nal = normTitle(album);
  const sameA = (n) => n === na || (loose && na.length > 3 && n.length > 3 && (n.includes(na) || na.includes(n)));
  const cand = (list || []).filter((x) => x && x.artist && sameA(normName(x.artist.name)) && (normTitle(x.title) === nal || (loose && nal.length > 5 && (normTitle(x.title).includes(nal) || nal.includes(normTitle(x.title))))));
  cand.sort((a, b) => ((b.cover_xl ? 1 : 0) - (a.cover_xl ? 1 : 0)) || ((normTitle(b.title) === nal) - (normTitle(a.title) === nal)));
  return cand[0] || null;
}
app.get('/album-lookup', async (req, res) => {
  const artist = (req.query.artist || '').toString().trim().slice(0, 120), album = (req.query.album || '').toString().trim().slice(0, 160);
  if (!artist || !album) return res.status(400).json({ error: 'Parâmetros "artist" e "album" são obrigatórios.' });
  const key = normName(artist) + '|' + normTitle(album), hit = alkCache.get(key);
  if (hit && Date.now() - hit.t < (hit.data.cover ? 7 * 24 : 6) * 3600 * 1000) return res.json(hit.data);
  let data = { cover: '', id: 0, title: '', source: '' };
  try {
    const q1 = 'artist:"' + artist.replace(/"/g, ' ') + '" album:"' + album.replace(/"/g, ' ') + '"';
    let j = await deezerJson('https://api.deezer.com/search/album?limit=10&q=' + encodeURIComponent(q1));
    let b = pickAlbumMatch(j && j.data, artist, album, false);
    if (!b) { j = await deezerJson('https://api.deezer.com/search/album?limit=15&q=' + encodeURIComponent(artist + ' ' + normTitle(album))); b = pickAlbumMatch(j && j.data, artist, album, true); }
    if (b) data = { cover: b.cover_xl || b.cover_big || b.cover_medium || b.cover || '', id: b.id, title: b.title, source: 'deezer' };
  } catch (e) { /* tenta o MusicBrainz */ }
  if (!data.cover) {
    try {
      const mb = await mbFetch('https://musicbrainz.org/ws/2/release-group?fmt=json&limit=5&query=' + encodeURIComponent('releasegroup:"' + album.replace(/"/g, ' ') + '" AND artist:"' + artist.replace(/"/g, ' ') + '"'));
      const g = ((mb && mb['release-group']) || []).find((x) => x.id && Number(x.score || 0) >= 85 && normTitle(x.title) === normTitle(album));
      if (g) data = { cover: 'https://coverartarchive.org/release-group/' + g.id + '/front-500', id: 0, title: g.title, source: 'musicbrainz' };
    } catch (e) { /* sem capa */ }
  }
  alkCache.set(key, { t: Date.now(), data });
  res.json(data);
});

// ---------------------------------------------------------------------------
// Diagnóstico: /lastfm-debug?user=NICK&type=artists|tracks[&from=AAAA-MM-DD&to=AAAA-MM-DD]
// Abre a mesma página que o /lastfm-top abriria (pela mesma fila, cookies e Chromium de reserva) e mostra
// o que o servidor recebeu: status, se achou a lista, quantas linhas leu e um trecho do HTML.
// Serve pra descobrir se o problema é bloqueio do Last.fm ou mudança no layout.
// ---------------------------------------------------------------------------
app.get('/lastfm-debug', async (req, res) => {
  const user = (req.query.user || '').toString().trim();
  const kind = req.query.type === 'tracks' ? 'tracks' : 'artists';
  const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);
  const from = (req.query.from || '').toString(), to = (req.query.to || '').toString();
  if (!/^[A-Za-z0-9_.\-]{2,40}$/.test(user)) return res.status(400).json({ error: 'Passe ?user=SEU_NICK' });
  const qs = isDay(from) && isDay(to) ? 'from=' + from + '&to=' + to : 'date_preset=ALL';
  const url = 'https://www.last.fm/user/' + encodeURIComponent(user) + '/library/' + kind + '?' + qs;
  try {
    const r = await lfmPage(url, true, LIB_OPTS);
    const html = r.html || '';
    const rows = extractLibrary(html, kind);
    const at = html.indexOf('chartlist');
    res.set('Cache-Control', 'no-store').json({
      url, status: r.status, loginPage: isLogin(html) || !!r.login, perfilSalvo: fs.existsSync(require('./lfm-launch').PROFILE_DIR), challenge: !!r.challenge || isChallenge(html), htmlLength: html.length,
      title: (html.match(/<title>([^<]*)/i) || [])[1] || null,
      hasChartlist: at >= 0, hasPagination: /pagination/i.test(html), hasNext: /pagination-next/i.test(html),
      rowsFound: rows.length, sampleRows: rows.slice(0, 3),
      htmlStart: html.slice(0, 500),
      aroundChartlist: at >= 0 ? html.slice(Math.max(0, at - 200), at + 1200) : null
    });
  } catch (err) {
    res.status(502).json({ url, error: String(err && err.message || err) });
  }
});

// ---------------------------------------------------------------------------
// Duração de uma faixa pelo MusicBrainz (/track-length?artist=...&track=...)
// Substitui o track.getinfo do Last.fm (o card soma os minutos do mês com isso).
// Devolve { d: duração em milissegundos, 0 se não achou }. Usa a mesma fila do país dos artistas
// (1 consulta por ~1,1 s, exigência do MusicBrainz) e guarda tudo em cache em disco:
// a 2ª vez que alguém pedir a mesma faixa é instantâneo.
// ---------------------------------------------------------------------------
const TL_FILE = path.join(CACHE_DIR, 'track-lengths.json');
const TL_OK_TTL_MS = 180 * 24 * 3600 * 1000, TL_NULL_TTL_MS = 14 * 24 * 3600 * 1000;
let tlCache = {};
try { tlCache = JSON.parse(fs.readFileSync(TL_FILE, 'utf8')); } catch (e) { /* cache novo */ }
let tlTimer = null;
function saveTl() {
  clearTimeout(tlTimer);
  tlTimer = setTimeout(() => {
    try { fs.mkdirSync(CACHE_DIR, { recursive: true }); fs.writeFileSync(TL_FILE, JSON.stringify(tlCache)); } catch (e) { /* só em memória */ }
  }, 1500);
}
const tlPending = new Map();
async function mbTrackLength(artist, track) {
  const clean = (t) => t.replace(/["\\]/g, ' ');
  const q = 'recording:"' + clean(track) + '" AND artist:"' + clean(artist) + '"';
  const j = await mbFetch('https://musicbrainz.org/ws/2/recording?fmt=json&limit=10&query=' + encodeURIComponent(q));
  const na = normName(artist), nt = normName(track);
  const list = ((j && j.recordings) || []).filter((x) => x.length > 0 &&
    (x['artist-credit'] || []).some((c) => normName((c.artist && c.artist.name) || c.name) === na));
  // título igual primeiro; senão um título parecido do mesmo artista (ex.: "Song - Remastered")
  const best = list.find((x) => normName(x.title) === nt) || list.find((x) => nt && normName(x.title).includes(nt));
  return best ? best.length : 0;
}
app.get('/track-length', async (req, res) => {
  const artist = (req.query.artist || '').toString().trim(), track = (req.query.track || '').toString().trim();
  if (!artist || !track) return res.status(400).json({ error: 'Parâmetros "artist" e "track" são obrigatórios.' });
  const key = normName(artist) + '|' + normName(track);
  const hit = tlCache[key];
  if (hit && Date.now() - hit.t < (hit.d ? TL_OK_TTL_MS : TL_NULL_TTL_MS)) return res.json({ d: hit.d });
  try {
    if (!tlPending.has(key)) tlPending.set(key, mbTrackLength(artist, track).finally(() => tlPending.delete(key)));
    const d = await tlPending.get(key);
    tlCache[key] = { d, t: Date.now() };
    saveTl();
    res.json({ d });
  } catch (err) {
    console.error('MusicBrainz (duração):', err && err.message);
    res.status(502).json({ error: 'Falha ao consultar o MusicBrainz.', detail: String(err && err.message || err) });   // erro não vai pro cache
  }
});

app.post('/download-image', async (req, res) => {
  if (!req.body || typeof req.body !== 'string') {
    return res.status(400).send('HTML do card não recebido.');
  }

  // Tempo máximo (ms) que esperamos por CADA imagem do card (ex: fotos
  // escolhidas na galeria do Last.fm, que precisam ser baixadas de novo
  // pelo Chromium headless, sem o cache do navegador do usuário).
  // Se o CDN do Last.fm travar/atrasar em uma única foto, a gente desiste
  // só dela e segue com o restante — antes, uma imagem "engasgada" travava
  // o download inteiro até o Puppeteer estourar o protocolTimeout.
  const PER_IMAGE_TIMEOUT_MS = 8000;

  let browser;
  try {
    browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
      // Rede de segurança: mesmo com o timeout por imagem abaixo, deixamos
      // uma margem maior aqui para qualquer outra chamada de protocolo
      // (renderização de fontes, screenshot em alta resolução etc.) não
      // esbarrar no timeout padrão do Puppeteer (30s).
      protocolTimeout: 120000
    });

    const page = await browser.newPage();
    await page.setViewport({ width: 1600, height: 1200, deviceScaleFactor: 4 });

    // Alguns CDNs (como o do Last.fm) tratam requisições sem User-Agent/Referer
    // de forma diferente (throttle, bloqueio silencioso). Isso reduz a chance
    // de uma imagem nunca disparar nem "load" nem "error".
    await page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
    );
    await page.setExtraHTTPHeaders({ 'Referer': 'https://www.last.fm/' });

    // O navegador cliente envia uma cópia do DOM já preenchida.
    // Os scripts são removidos para não disparar uma nova busca no Last.fm.
    const safeHtml = req.body.replace(/<script[\s\S]*?<\/script>/gi, '');
    await page.setContent(safeHtml, { waitUntil: 'domcontentloaded', timeout: 30000 });

    await page.evaluate(async (perImageTimeout) => {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const images = Array.from(document.images);
      await Promise.all(images.map(img => {
        if (img.complete) return Promise.resolve();
        return new Promise(resolve => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve();
          };
          // Se a imagem nunca disparar load/error (ex: CDN travado),
          // desistimos dela sozinha em vez de travar o card inteiro.
          const timer = setTimeout(finish, perImageTimeout);
          img.addEventListener('load', finish, { once: true });
          img.addEventListener('error', finish, { once: true });
        });
      }));
    }, PER_IMAGE_TIMEOUT_MS);

    const card = await page.$('.card-container');
    if (!card) return res.status(400).send('Card não encontrado.');

    const png = await card.screenshot({ type: 'png' });
    const username = await page.$eval('.username', el =>
      (el.textContent || 'last-month').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
    ).catch(() => 'last-month');

    res.set({
      'Content-Type': 'image/png',
      'Content-Disposition': `attachment; filename="${username || 'last-month'}-rewind.png"`,
      'Cache-Control': 'no-store'
    });
    res.send(png);
  } catch (err) {
    console.error('Erro ao gerar PNG:', err);
    if (!res.headersSent) res.status(500).send('Não foi possível gerar a imagem.');
  } finally {
    if (browser) await browser.close();
  }
});

// Baixar uma área do mapa (/download-map): o navegador manda o SVG já recortado na área escolhida
// e o Chromium (Puppeteer) gera o PNG em alta resolução, do mesmo jeito do card.
app.post('/download-map', express.json({ limit: '150mb' }), async (req, res) => {
  const b = req.body || {};
  const W = Math.round(+b.w), H = Math.round(+b.h);
  const TW = Math.max(0, Math.min(3000, Math.round(+b.tw || 0))), CH = TW ? Math.max(H, Math.min(6000, Math.round(+b.ch || H))) : H;   // tabela ao lado do mapa (opcional)
  if (typeof b.html !== 'string' || !(W >= 20 && H >= 20 && W <= 6000 && H <= 6000)) return res.status(400).send('Dados da área inválidos.');
  const host = (req.get('host') || '').toString();
  if (!/^[a-z0-9.\-:\[\]]+$/i.test(host)) return res.status(400).send('Host inválido.');
  const dsf = Math.max(1, Math.min(4, 12000 / Math.max(W + TW, CH)));   // melhor qualidade possível sem estourar o limite de textura
  let browser;
  try {
    browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'], protocolTimeout: 300000 });
    const page = await browser.newPage();
    await page.setViewport({ width: W + TW, height: CH, deviceScaleFactor: dsf });
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36');
    const safe = b.html.replace(/<script[\s\S]*?<\/script>/gi, '').replace('<head>', '<head><base href="' + req.protocol + '://' + host + '/">');
    await page.setContent(safe, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForNetworkIdle({ idleTime: 1500, timeout: 120000 }).catch(() => {});   // fotos, bandeiras e fontes
    await page.evaluate(async () => { if (document.fonts && document.fonts.ready) await document.fonts.ready; });
    await new Promise((r) => setTimeout(r, 500));
    const el = (await page.$('#cap')) || (await page.$('#map'));   // #cap = imagem com blocos dentro do mapa
    if (!el) return res.status(400).send('Mapa não encontrado.');
    const png = await el.screenshot({ type: 'png' });
    res.set({ 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
    res.send(png);
  } catch (err) {
    console.error('Erro ao gerar PNG do mapa:', err);
    if (!res.headersSent) res.status(500).send('Não foi possível gerar a imagem do mapa.');
  } finally {
    if (browser) await browser.close();
  }
});

app.listen(PORT, () => {
  console.log(`Servidor rodando em http://localhost:${PORT}`);
});
