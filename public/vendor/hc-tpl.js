/* Hatcharts — modelos de card: Clássico e Replay (duas fotos em disco, com sombra universal e sem degradê por foto) e fotos misturadas + posicionar foto arrastando.
   Usa window.HCT, exposto pelo script principal. */
(function () {
  "use strict";
  var T = window.HCT; if (!T) return;
  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  var card = T.card, S = { tpl: "replay5", sz: 0, cut: "1", bal: 2, mix: "one", slots: [{ on: true, ai: 0, url: "", x: 50, y: 50 }, { on: true, ai: 1, url: "", x: 50, y: 50 }, { on: true, ai: 2, url: "" }, { on: true, ai: 3, url: "" }] };

  /* ---------- estilo ---------- */
  var css = document.createElement("style");
  css.textContent = [
    /* painel */
    ".hct-tpls{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}",
    ".hct-tp{display:flex;flex-direction:column;gap:6px;align-items:stretch;padding:5px 5px 7px;border-radius:12px;border:1px solid rgba(255,255,255,.1);background:transparent;color:#fff;cursor:pointer;text-align:center;font:700 11px/1.2 Inter,sans-serif}",
    ".hct-tp:hover{background:rgba(255,255,255,.07)}.hct-tp.on{border-color:rgb(var(--color-destaque));background:rgba(255,255,255,.09)}.hct-tp canvas{width:100%;height:auto;border-radius:8px;background:#111;display:block}",
    ".hct-seg{display:flex;flex-wrap:wrap;gap:8px}.hct-seg button{flex:1 1 30%;padding:12px 8px;border-radius:12px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#fff;font:600 14px Inter,sans-serif}",
    ".hct-seg button.on{background:rgb(var(--color-destaque));color:rgb(var(--color-fundo));border-color:transparent}",
    ".hct-btn{padding:11px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);color:#fff;font:600 14px Inter,sans-serif}",
    ".hct-btn.pri{background:rgb(var(--color-destaque));color:rgb(var(--color-fundo));border:0}",
    ".banner-position-box,[data-size-control=gradient]{display:none!important}",
    ".hct-blk{border:1px solid rgba(255,255,255,.1);border-top:3px solid rgb(var(--color-destaque));border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:12px;background:rgba(255,255,255,.03)}",
    ".hct-bh{display:flex;align-items:center;flex-wrap:wrap;gap:8px}.hct-num{background:rgb(var(--color-destaque));color:rgb(var(--color-fundo));border-radius:6px;padding:5px 9px;font:800 11px/1 ui-monospace,monospace}",
    ".hct-bh select{flex:1 1 120px;min-width:0;background:transparent;border:0;color:#fff;font:700 14px Inter,sans-serif;padding:6px 0;cursor:pointer}.hct-bh select option{background:#222;color:#fff}",
    ".hct-bh .hct-btn{padding:8px 11px;border-radius:9px;font-size:11px;font-weight:700}",
    "html.hc-m .hct-bh select{flex-basis:70%}html.hc-m .hct-bh .hct-btn{flex:1}",
    ".hct-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(74px,1fr));gap:8px}",
    ".hct-ph{position:relative;aspect-ratio:3/4;border-radius:7px;overflow:hidden;border:2px solid transparent;padding:0;background:#26262a;cursor:pointer}",
    ".hct-ph img{width:100%;height:100%;object-fit:cover;display:block;opacity:.55}.hct-ph:hover img{opacity:.85}.hct-ph.on{border-color:rgb(var(--color-destaque))}.hct-ph.on img{opacity:1}",
    ".hct-ph i{display:none;position:absolute;left:3px;top:3px;min-width:16px;height:16px;border-radius:8px;background:rgb(var(--color-destaque));color:rgb(var(--color-fundo));font:800 10px/16px ui-monospace,monospace;font-style:normal;text-align:center}.hct-ph.on i{display:block}",
    ".hct-hint{grid-column:1/-1;font-size:12.5px;opacity:.65;color:#fff}",
    ".hct-btn:disabled{opacity:.4}",
    ".banner-position-box,[data-size-control=gradient]{display:none!important}",
    /* tela de posicionar */
    ".hct-ov{position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;padding:12px;font-family:Inter,Arial,sans-serif;color:#fff}",
    ".hct-box{width:min(860px,100%);max-height:100%;overflow:auto;background:#151517;border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:14px;display:flex;flex-direction:column;gap:12px}",
    ".hct-pt{display:flex;justify-content:space-between;align-items:center;font-weight:800;font-size:15px}",
    ".hct-body{display:flex;flex-wrap:wrap;gap:14px;align-items:flex-start}",
    ".hct-stage{position:relative;flex:1 1 320px;min-width:0;height:min(440px,48vh);overflow:hidden;border-radius:12px;background:#0e0e10;touch-action:none;cursor:grab}.hct-stage img{pointer-events:none;user-select:none}",
    ".hct-win{position:absolute;overflow:hidden;background:#000}.hct-line{position:absolute;border:1.5px solid #fff;pointer-events:none;box-sizing:content-box;margin:-1.5px}",
    ".hct-side{flex:1 1 220px;max-width:100%;display:flex;flex-direction:column;gap:12px}.hct-side label{display:flex;flex-direction:column;gap:6px;font-size:12px;font-weight:700}.hct-side input{width:100%;accent-color:rgb(var(--color-destaque))}",
    ".hct-line3{display:flex;gap:8px}.hct-line3 .hct-btn{flex:1;font-size:12px;padding:9px 6px}",
    ".hct-foot{display:flex;gap:8px;justify-content:flex-end}",
    /* editor das fotos */
    ".hct-box.hct-boxw{width:min(1060px,100%)}",
    ".hct-ed-stage{position:relative;flex:1 1 360px;min-width:0;height:min(680px,66vh);display:flex;align-items:center;justify-content:center;overflow:hidden;border-radius:12px;background:#0e0e10}",
    ".hct-ed-hold{position:relative;flex:none}.hct-ed-wrap{position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none}",
    ".hct-ed-in{position:absolute;inset:-50%;touch-action:none;cursor:crosshair}.hct-ed-in.mv{cursor:grab}",
    ".hct-ed-ring{position:absolute;border:1.5px solid #fff;border-radius:50%;pointer-events:none;box-shadow:0 0 0 1px rgba(0,0,0,.65);display:none}",
    ".hct-s2{display:flex;flex-wrap:wrap;gap:6px}.hct-s2 button{flex:1 1 28%;padding:9px 6px;border-radius:9px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#fff;font:700 12px Inter,sans-serif}",
    ".hct-s2 button.on{background:rgb(var(--color-destaque));color:rgb(var(--color-fundo));border-color:transparent}",
    ".hct-sec{font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;opacity:.6;margin-top:6px}",
    ".hct-gp{display:flex;flex-direction:column;gap:12px}",
    ".hct-boxw .hct-foot{position:sticky;bottom:-14px;background:#151517;padding:10px 0 2px;z-index:2}",
    ".hct-ed-fr{position:absolute;border:1.5px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.6);pointer-events:none;box-sizing:border-box}.hct-ed-fr:not(.sel){opacity:.4;border-style:dashed}.hct-ed-fr:not(.sel) i{display:none}",
    ".hct-ed-fr i{position:absolute;width:13px;height:13px;background:#fff;border:1px solid #000;border-radius:3px;transform:translate(-50%,-50%)}",
    ".hct-s2.s4 button{flex:1 1 21%}",
    ".hct-tr{display:flex;align-items:center;gap:6px}.hct-ur{padding:4px 11px;font-size:17px;line-height:1}.hct-ur:disabled{opacity:.35;cursor:default}.hct-rrow{display:flex;align-items:flex-end;gap:10px}.hct-rrow label{flex:1;min-width:0}.hct-mir{flex:none;width:40px;height:34px;padding:0;font-size:17px;line-height:1}",
    ".hct-fmts{display:flex;gap:8px}.hct-fm{flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:center;gap:6px;padding:9px 4px 8px;border-radius:12px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.04);color:#fff;font:700 12px Inter,sans-serif}",
    ".hct-fm canvas{width:100%;max-width:84px;aspect-ratio:1;display:block;border-radius:8px;background:rgba(255,255,255,.04)}",
    ".hct-fm.on{background:rgb(var(--color-destaque));color:rgb(var(--color-fundo));border-color:transparent}.hct-fm.on canvas{background:rgba(0,0,0,.18)}",
    "html.hc-m .hct-ed-stage{height:44vh}html.hc-m .hct-ed-fr i{width:22px;height:22px;border-radius:5px}html.hc-m .hct-ur{padding:8px 14px}html.hc-m .hct-mir{width:44px;height:40px}"
  ].join("");
  document.head.appendChild(css);

  var dims = {};
  function natural(u) { if (!dims[u]) dims[u] = new Promise(function (res) { var im = new Image(); im.onload = function () { res({ w: im.naturalWidth, h: im.naturalHeight }); }; im.onerror = function () { delete dims[u]; res(null); }; im.src = u; }); return dims[u]; }
  var ADJ_KEY = "hct-adj", ADJ = {};
  try { ADJ = JSON.parse(localStorage.getItem(ADJ_KEY)) || {}; } catch (e) { /* sem storage */ }
  function zero() { return { x: 0, y: 0, s: 1, r: 0, m: 0 }; }
  function adjOf(i, u) { var v = ADJ[i + "|" + u]; return v ? { x: v.x, y: v.y, s: v.s, r: v.r, m: v.m } : zero(); }
  /* encaixa a foto num quadro w x h: cobre o quadro e aplica o ajuste (x, y em % do quadro) */
  function place(img, n, w, h, a, ox, oy) {
    var k = Math.max(w / n.w, h / n.h) * a.s, iw = n.w * k, ih = n.h * k;
    img.style.cssText = "position:absolute;max-width:none;display:block;object-fit:fill;width:" + iw + "px;height:" + ih + "px;left:" + ((ox || 0) + (w - iw) / 2 + a.x / 100 * w) + "px;top:" + ((oy || 0) + (h - ih) / 2 + a.y / 100 * h) + "px;transform:rotate(" + a.r + "deg) scaleX(" + (a.m ? -1 : 1) + ")";
  }
  var pend = 0;
  function render() { pend = 0; mixUpdate(); fit(); }
  /* nomes longos: corta numa palavra inteira e fecha com "...", em vez de quebrar no meio da frase */
  function fitOne(li, max) {
    var full = li.dataset.hcFull, cur = li.textContent;
    if (full == null || (cur !== full && cur !== li.dataset.hcCut)) { full = cur; li.dataset.hcFull = full; }
    var out = full;
    if (max > 0 && full) {
      var col = li.closest(".stat-column"), grid = col && col.parentNode, ul = li.parentNode;
      var mw = col ? getComputedStyle(col).maxWidth : "none", gw = grid ? grid.clientWidth : 0;
      var avail = /%$/.test(mw) ? gw * parseFloat(mw) / 100 : (parseFloat(mw) || gw) || ul.clientWidth;
      var pr = li.cloneNode(false); pr.removeAttribute("id"); pr.style.cssText = "position:absolute;visibility:hidden;left:0;top:0;width:" + avail + "px;height:auto;min-height:0;counter-increment:none;animation:none";
      ul.appendChild(pr);
      var lh = parseFloat(getComputedStyle(li).lineHeight) || 26;
      var lines = function (t) { pr.textContent = t; return Math.round(pr.getBoundingClientRect().height / lh); };
      if (lines(full) > max) {
        var w = full.split(/\s+/), k = w.length - 1; out = null;
        while (k > 0) { var t = w.slice(0, k).join(" ").replace(/[,;:\-–&+]+$/, "") + "..."; if (lines(t) <= max) { out = t; break; } k--; }
        if (out === null) out = w[0] + "...";
      }
      ul.removeChild(pr);
    }
    li.dataset.hcCut = out; if (li.textContent !== out) li.textContent = out;
  }
  function fit() {
    mo.disconnect();
    try {
      var max = isRp() ? +S.cut : 0;
      Array.prototype.forEach.call(card.querySelectorAll("#artists-list .stat-item,#tracks-list .stat-item"), function (li) { fitOne(li, max); });
    } catch (e) { /* sem corte */ }
    obs();
  }
  function later() { if (!pend) pend = requestAnimationFrame(render); }
  var mo = new MutationObserver(later), moIds = ["primary-metric-value", "metrics-label", "artists-list", "tracks-list"];
  function obs() { moIds.forEach(function (id) { var n = document.getElementById(id); if (n) mo.observe(n, { childList: true, characterData: true, subtree: true }); }); }
  obs();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(later);

  function apply() {
    rpUpdate();
    var v = byId(VARS, S.tpl), variant = S.tpl !== "classic";
    card.classList.toggle("hcv", variant); card.classList.toggle("hcv-rp", isRp()); card.classList.toggle("hcv-lc", isRp()); card.classList.toggle("hcv-num", isRp());
    card.classList.toggle("hcv-sz1", isRp() && S.sz === 1); card.classList.toggle("hcv-sz2", isRp() && S.sz === 2);
    VARS.forEach(function (o) { card.classList.toggle("hcv-" + o[0], variant && o[0] === S.tpl); });
    look.gt = v[2]; look.gb = cells().length && !isRp() ? Math.max(v[3], 0.99) : v[3]; T.refresh(); sync(); mixUpdate(); later();
  }

  /* ---------- variantes do Clássico ---------- */
  var VARS = [["classic", "Clássico", 0.2, 0.95], ["replay5", "Moderno", 0.1, 0.55]];
  /* células das fotos misturadas, em fração do banner (x, y) */
  function box4(x, y, w, h) { return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]; }
  var MIXES = [["one", "1 foto", []],
    ["two", "2 fotos", [box4(0, 0, .5, 1), box4(.5, 0, .5, 1)]],
    ["three", "3 faixas", [box4(0, 0, 1 / 3, 1), box4(1 / 3, 0, 1 / 3, 1), box4(2 / 3, 0, 1 / 3, 1)]],
    ["diag", "3 diagonais", [[[0, 0], [.44, 0], [.24, 1], [0, 1]], [[.44, 0], [.77, 0], [.57, 1], [.24, 1]], [[.77, 0], [1, 0], [1, 1], [.57, 1]]]],
    ["hero", "1 + 2", [box4(0, 0, 1, .52), box4(0, .52, .5, .48), box4(.5, .52, .5, .48)]],
    ["grid", "4 em grade", [box4(0, 0, .5, .5), box4(.5, 0, .5, .5), box4(0, .5, .5, .5), box4(.5, .5, .5, .5)]],
    /* Replay: fotos à direita, texto à esquerda. As medidas vêm de rpUpdate (Ideias de fotos ou Editor das fotos). */
    ["replay5", "Moderno", [box4(.21, 0, .79, .58), box4(.23, .35, .77, .57)]]];
  function isRp() { return /^replay/.test(S.tpl); }
  var PRE = [["eq", "Equilibrado"], ["top", "Cima em destaque"], ["bot", "Baixo em destaque"]], PREV = { eq: 0, top: -2, bot: 2 };
  /* Replay: medidas das duas fotos. Vêm das "Ideias de fotos" (bal) ou do Editor das fotos (ED.g, escolhido à mão). Por padrão são dois discos (foto redonda), o de baixo na frente.
     ED.front: qual foto fica na frente (1 = a de baixo, 0 = a de cima). ED.fmt[i]: formato. ED.shOut: sombra que a foto de cima joga na de baixo (vale pras duas; a sombra interna é sempre 100%). */
  var MW = 420, MH = 718, ED = { g: null, fmt: [null, null], front: 1, shOut: 0, blk: [null, null], ver: 0 };
  function edReset() { ED.g = null; ED.fmt = [null, null]; ED.front = 1; ED.shOut = 0; ED.blk = [null, null]; ED.ver++; }
  function baseGeom() {
    var t = -S.bal, c0 = [0.705, 0.276], c1 = [0.717, 0.631], d0 = 0.99 * (1 + 0.07 * t), d1 = 0.966 * (1 - 0.07 * t);
    function R(c, d) { var h = d * MW / MH; return { x: c[0] - d / 2, y: c[1] - h / 2, w: d, h: h }; }
    return { r: [R(c0, d0), R(c1, d1)] };
  }
  function geom() { return ED.g || baseGeom(); }
  function rpUpdate() { var m = byId(MIXES, "replay5"); m[2] = geom().r.map(function (q) { return box4(q.x, q.y, q.w, q.h); }); }
  function curMix() { return isRp() ? S.tpl : S.mix; }
  function byId(list, id) { return list.filter(function (v) { return v[0] === id; })[0]; }
  function cells() { return byId(MIXES, curMix())[2]; }
  function nSlots() { return cells().length; }
  function bbox(poly) { var xs = poly.map(function (p) { return p[0]; }), ys = poly.map(function (p) { return p[1]; }), x = Math.min.apply(null, xs), y = Math.min.apply(null, ys); return { x: x, y: y, w: Math.max.apply(null, xs) - x, h: Math.max.apply(null, ys) - y }; }
  var vc = document.createElement("style");
  var L = ".card-container.hcv", C = " .card-content";
  vc.textContent = [
    L + "{height:718px;min-height:718px}",
    L + " .avatar-stack," + L + ".hide-identity .username{display:none}",
    L + C + "{height:686px;padding-top:30px}",
    L + " .username{margin:0 0 12px;text-align:left}",
    L + " .stats-grid-two-col{margin-bottom:26px}",
    /* replay: fotos atrás do texto, nomes em maiúsculo; artistas em cima e faixas mais embaixo, perto dos minutos */
    ".card-container.hcv-rp .banner-container{height:100%!important}",
    ".hcv-rp .username{order:-2}.hcv-rp .stats-grid-two-col{order:-1;display:flex;flex-direction:column;justify-content:space-between;flex:1 1 auto;min-height:0;gap:0;max-width:64%;margin-bottom:24px}",
    ".hcv-rp .scrobbles-section{margin:0 0 24px}.hcv-rp .stat-column h3{font-size:10px;margin-bottom:6px}.hcv-rp .stat-list{gap:3px}.hcv-rp .stat-item{text-transform:uppercase;text-shadow:0 2px 10px rgba(0,0,0,.45)}",
    ".hcv-rp #artists-list .stat-item{font-size:21px;line-height:26px;font-weight:900;letter-spacing:-.6px}",
    ".hcv-rp #tracks-list .stat-item{font-size:14px;line-height:20px;font-weight:700;letter-spacing:-.2px}",
    /* o texto de cima desce um pouco e as faixas ficam do mesmo tamanho e formato dos artistas */
    ".hcv-rp .stats-grid-two-col{max-width:86%;margin-top:24px;padding-bottom:52px}",
    ".hcv-rp #tracks-list .stat-item{font-size:21px;line-height:26px;font-weight:900;letter-spacing:-.6px}",
    ".hcv-rp .stat-item{white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere}",
    ".hcv-rp.hcv-sz1 #artists-list .stat-item,.hcv-rp.hcv-sz1 #tracks-list .stat-item{font-size:24px;line-height:29px}.hcv-rp.hcv-sz1 .stat-column h3{font-size:11px}",
    ".hcv-rp.hcv-sz2 #artists-list .stat-item,.hcv-rp.hcv-sz2 #tracks-list .stat-item{font-size:27px;line-height:32px}.hcv-rp.hcv-sz2 .stat-column h3{font-size:12px}",
    /* só a 1ª letra de cada palavra em maiúscula */
    ".hcv-rp.hcv-lc .stat-item{text-transform:capitalize;letter-spacing:-.5px}",
    /* numeração 1 a 5 */
    ".hcv-rp.hcv-num .stat-list{counter-reset:hcn}.hcv-rp.hcv-num .stat-item{counter-increment:hcn}.hcv-rp.hcv-num .stat-item::before{content:counter(hcn);display:inline-block;min-width:.9em;margin-right:8px;color:rgb(var(--color-destaque));font-size:.7em;font-weight:900;vertical-align:.12em;letter-spacing:0}",
    /* 4º e 5º da lista um pouco mais escuros que o 1º ao 3º (5%, mistura com preto): número e letra */
    ".hcv-rp.hcv-num #artists-list .stat-item:nth-child(n+4)::before,.hcv-rp.hcv-num #tracks-list .stat-item:nth-child(n+4)::before{color:color-mix(in srgb,rgb(var(--color-destaque)) 95%,#000 5%)}",
    ".hcv-rp #artists-list .stat-item:nth-child(n+4),.hcv-rp #tracks-list .stat-item:nth-child(n+4){color:color-mix(in srgb,currentColor 95%,#000 5%)}",
    ".card-container.hcv-mix .banner-container{pointer-events:none}"
  ].join("");
  document.head.appendChild(vc);

  /* fotos misturadas: viram uma imagem só no banner, então o download e o final do animado saem iguais */
  var look = window.HCTLook = { url: null, gt: 0.2, gb: 0.95, src: null, parts: function () {   // Moderno: as duas fotos separadas (trás, frente) em PNG transparente, com o centro de cada uma (fração do banner)
    var r = look.src; if (!r || !isRp()) return null;
    if (!r.c) { try { r.c = compose(r.W, r.H, 1.5, r.list, r.ims, r.fundo, true).map(function (cv, pos) { var q = r.rects[r.order[pos]]; return { u: cv.toDataURL("image/png"), cx: q.cx, cy: q.cy }; }); } catch (e) { r.c = null; } }
    return r.c;
  } }, mixKey = "", mixTok = 0;
  function loadImg(u) { return new Promise(function (res) { if (!u) return res(null); var im = new Image(); im.onload = function () { res(im); }; im.onerror = function () { res(null); }; im.src = /^(data:|blob:|\/)/.test(u) ? u : "/img?u=" + encodeURIComponent(u); }); }
  /* ---------- formatos das fotos: quadrada ("photo"), disco ("round": foto com sulcos e furo), redonda ("circle": só o círculo) e álbum (capa + disco liso) ---------- */
  var FMT0 = { k: "photo", out: 0.32 }, FMT_DEF = { k: "round", out: 0.32 }, BLK0 = { r: 0, m: 0 };   // BLK: giro (graus) e espelho do bloco inteiro
  function fmtOf(i) { return isRp() ? (ED.fmt[i] || FMT_DEF) : FMT0; }
  function blkOf(i) { return ED.blk[i] || BLK0; }
  function drawImg(x, im, a, bx, by, bw, bh) {   // a imagem cobre o quadro (bx, by, bw, bh) com o ajuste a (x, y em % do quadro, zoom, giro, espelho)
    var z = Math.max(bw / im.naturalWidth, bh / im.naturalHeight) * a.s, iw = im.naturalWidth * z, ih = im.naturalHeight * z;
    x.save(); x.translate(bx + bw / 2 + a.x / 100 * bw, by + bh / 2 + a.y / 100 * bh); x.rotate(a.r * Math.PI / 180); if (a.m) x.scale(-1, 1); x.drawImage(im, -iw / 2, -ih / 2, iw, ih); x.restore();
  }
  function circ(x, cx, cy, r) { x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); }
  function sheen(x, cx, cy, R, al) {   // reflexo do vinil (dois feixes de luz opostos)
    if (!x.createConicGradient) return;
    var g = x.createConicGradient(-0.7, cx, cy), w = "rgba(255,255,255,", z = w + "0)";
    g.addColorStop(0, z); g.addColorStop(0.07, w + al + ")"); g.addColorStop(0.15, z); g.addColorStop(0.5, z); g.addColorStop(0.57, w + al * 0.8 + ")"); g.addColorStop(0.65, z); g.addColorStop(1, z);
    x.fillStyle = g; circ(x, cx, cy, R); x.fill();
  }
  function vinylFlat(x, cx, cy, R) {   // disco liso (sem foto): mesmos sulcos, brilho e borda do disco do "Capa + disco" da aba Música, com o miolo um pouco mais escuro e mais fundo
    x.save(); circ(x, cx, cy, R); x.clip();
    x.fillStyle = "#0c0c0e"; x.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    x.lineWidth = Math.max(0.5, R * 0.007);
    for (var r = R * 0.2, n = 0; r < R * 0.983; r += R * 9 / 350, n++) { x.strokeStyle = "rgba(255,255,255," + (0.035 + 0.03 * (n % 3)).toFixed(3) + ")"; circ(x, cx, cy, r); x.stroke(); }
    sheen(x, cx, cy, R, 0.2);
    var cr = R * 0.3, g = x.createRadialGradient(cx, cy, 0, cx, cy, cr);   // miolo mais escuro, afundado
    g.addColorStop(0, "rgba(0,0,0,.78)"); g.addColorStop(0.8, "rgba(0,0,0,.6)"); g.addColorStop(1, "rgba(0,0,0,.45)");
    x.fillStyle = g; circ(x, cx, cy, cr); x.fill();
    x.strokeStyle = "rgba(0,0,0,.7)"; x.lineWidth = Math.max(1, R * 0.018); circ(x, cx, cy, cr); x.stroke();   // sombra da borda do miolo (dá a sensação de estar mais pra dentro)
    x.strokeStyle = "rgba(255,255,255,.07)"; x.lineWidth = Math.max(0.6, R * 0.008); circ(x, cx, cy, cr + R * 0.014); x.stroke();
    x.restore();
    x.strokeStyle = "rgba(255,255,255,.14)"; x.lineWidth = Math.max(1, R * 0.011); circ(x, cx, cy, R - R * 0.006); x.stroke();
    x.fillStyle = "#0c0c0d"; circ(x, cx, cy, Math.max(1.5, R * 0.035)); x.fill();
  }
  function roundPhoto(x, im, a, cx, cy, R) {   // a foto inteira virando disco, com sulcos leves e o furo no meio
    x.save(); circ(x, cx, cy, R); x.clip();
    if (im) drawImg(x, im, a, cx - R, cy - R, 2 * R, 2 * R); else { x.fillStyle = "#35353a"; x.fillRect(cx - R, cy - R, 2 * R, 2 * R); }
    x.lineWidth = Math.max(0.5, R * 0.005); for (var r = R * 0.3; r < R * 0.98; r += R * 0.03) { x.strokeStyle = "rgba(0,0,0,.1)"; circ(x, cx, cy, r); x.stroke(); }
    sheen(x, cx, cy, R, 0.12); x.restore();
    x.strokeStyle = "rgba(255,255,255,.3)"; x.lineWidth = Math.max(1, R * 0.012); circ(x, cx, cy, R * 0.1); x.stroke();
    x.save(); x.globalCompositeOperation = "destination-out"; circ(x, cx, cy, Math.max(1.5, R * 0.04)); x.fill(); x.restore();
  }
  function drawShape(x, im, a, f, X, Y, w, h) {   // desenha dentro do quadro (X, Y, w, h)
    if (f.k === "round") roundPhoto(x, im, a, X + w / 2, Y + h / 2, Math.min(w, h) / 2);
    else if (f.k === "circle") {
      var R = Math.min(w, h) / 2; x.save(); circ(x, X + w / 2, Y + h / 2, R); x.clip();
      if (im) drawImg(x, im, a, X + w / 2 - R, Y + h / 2 - R, 2 * R, 2 * R); else { x.fillStyle = "#35353a"; x.fillRect(X, Y, w, h); }
      x.restore();
    }
    else if (f.k === "album") {
      var dd = 0.94, s = Math.min(h, w / (1 + dd * f.out)), tw = s * (1 + dd * f.out), x0 = X + (w - tw) / 2, y0 = Y + (h - s) / 2, R2 = dd * s / 2;
      vinylFlat(x, x0 + tw - R2, y0 + s / 2, R2);
      x.save(); x.shadowColor = "rgba(0,0,0,.55)"; x.shadowBlur = s * 0.05; x.shadowOffsetX = s * 0.012; x.fillStyle = "#000"; x.fillRect(x0, y0, s, s); x.restore();
      x.save(); x.beginPath(); x.rect(x0, y0, s, s); x.clip();
      if (im) drawImg(x, im, a, x0, y0, s, s); else { x.fillStyle = "#35353a"; x.fillRect(x0, y0, s, s); }
      var g = x.createLinearGradient(x0, y0, x0 + s, y0 + s); g.addColorStop(0, "rgba(255,255,255,.16)"); g.addColorStop(0.4, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(x0, y0, s, s); x.restore();
      x.strokeStyle = "rgba(255,255,255,.16)"; x.lineWidth = 1; x.strokeRect(x0 + 0.5, y0 + 0.5, s - 1, s - 1);
    }
  }
  function mixList() { return cells().map(function (c, i) { var s = S.slots[i]; return { u: s.on ? s.url : "", a: adjOf(i, s.url), c: c }; }); }
  function wave(g, W, H, rgb, side, amt) {   // sombra em onda: o teto escurece mais à esquerda e o chão mais à direita (amt = intensidade)
    for (var c = 0; c < W; c += 1) {
      var u = c / W, ph = side ? 2.4 : 0.4, wv = Math.sin(u * Math.PI * 2.3 + ph) * 0.035 + Math.sin(u * Math.PI * 4.6 + ph * 2.1) * 0.012, wg = 0.4 + 0.6 * (side ? u : 1 - u);
      var y0 = side ? H : 0, y1 = (side ? 0.6 + wv : 0.3 + wv) * H, gr = g.createLinearGradient(0, y0, 0, y1), a = (side ? 0.92 : 0.88) * wg * amt;
      gr.addColorStop(0, "rgba(" + rgb + "," + a + ")"); gr.addColorStop(0.55, "rgba(" + rgb + "," + a * 0.42 + ")"); gr.addColorStop(1, "rgba(" + rgb + ",0)");
      g.fillStyle = gr; if (side) g.fillRect(c, y1, 1.5, H - y1); else g.fillRect(c, 0, 1.5, y1);
    }
  }
  /* junta as fotos num canvas W x H (k = nitidez). Serve pro card e pro Editor das fotos.
     Replay: cada foto numa camada (formato, degradê e sombra interna), a camada da frente é pintada por último e projeta sombra na de trás. */
  function compose(W, H, k, list, ims, fundo, sep) {   // sep (só no Moderno): devolve cada foto numa camada transparente, de trás pra frente, pro animado mexer uma por uma
    var cv = document.createElement("canvas"); cv.width = Math.round(W * k); cv.height = Math.round(H * k);
    var x = cv.getContext("2d"); x.scale(k, k); x.fillStyle = fundo; if (!(sep && isRp())) x.fillRect(0, 0, W, H);
    var outs = sep && isRp() ? [] : null;
    function path(c, g) { g.beginPath(); c.forEach(function (p, j) { g[j ? "lineTo" : "moveTo"](p[0] * W, p[1] * H); }); g.closePath(); }
    if (!isRp()) {
      list.forEach(function (l, i) { if (!ims[i]) return; var b = bbox(l.c); x.save(); path(l.c, x); x.clip(); drawImg(x, ims[i], l.a, b.x * W, b.y * H, b.w * W, b.h * H); x.restore(); });
      x.strokeStyle = fundo; x.lineWidth = 3; list.forEach(function (l) { path(l.c, x); x.stroke(); });
      return cv;
    }
    var rgb = (fundo.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).join(","), ord = ED.front === 0 ? [1, 0] : [0, 1];   // a última da lista fica na frente
    ord.forEach(function (i, pos) {
      var l = list[i], im = ims[i], f = fmtOf(i), b = bbox(l.c), X = b.x * W, Y = b.y * H, w = b.w * W, h = b.h * H;
      if (outs) { var oc = document.createElement("canvas"); oc.width = cv.width; oc.height = cv.height; x = oc.getContext("2d"); x.scale(k, k); outs.push(oc); }
      var layer = document.createElement("canvas"); layer.width = cv.width; layer.height = cv.height;
      var g = layer.getContext("2d"); g.scale(k, k);
      var bk = blkOf(i); g.save();
      if (bk.r || bk.m) { g.translate(X + w / 2, Y + h / 2); g.rotate(bk.r * Math.PI / 180); if (bk.m) g.scale(-1, 1); g.translate(-(X + w / 2), -(Y + h / 2)); }
      if (f.k === "photo") { if (im) { g.save(); path(l.c, g); g.clip(); drawImg(g, im, l.a, X, Y, w, h); g.restore(); } }
      else drawShape(g, im, l.a, f, X, Y, w, h);
      g.restore();
      { g.globalCompositeOperation = "source-atop"; wave(g, W, H, rgb, i, 1); g.globalCompositeOperation = "source-over"; }   // sombra interna: só onde tem foto
      if (pos > 0 && ED.shOut > 0) {   // sombra sobre a outra foto (a que está atrás): desenha só a sombra, com a imagem fora da tela
        var OF = 3000; x.save(); x.shadowColor = "rgba(0,0,0," + Math.min(1, ED.shOut) + ")"; x.shadowBlur = (8 + 30 * ED.shOut) * k; x.shadowOffsetX = OF - 2 * k; x.shadowOffsetY = 5 * k;
        x.drawImage(layer, -OF / k, 0, W, H); x.drawImage(layer, -OF / k, 0, W, H); x.restore();
      }
      x.drawImage(layer, 0, 0, W, H);
    });
    return outs || cv;
  }
  /* ---------- prévias dos quadradinhos de template (Clássico, Moderno e Editar) ---------- */
  var TW = 150, TH = Math.round(150 * 718 / 420), tsig = "", tt = 0;
  function thumbs() { clearTimeout(tt); tt = setTimeout(drawThumbs, 280); }
  function tri(n) { return "rgb(" + (getComputedStyle(card).getPropertyValue("--color-" + n) || "").trim() + ")"; }
  function bars(g, x, y, w, list, col, a) { g.save(); g.globalAlpha = a; g.fillStyle = col; list.forEach(function (q) { g.beginPath(); g.roundRect ? g.roundRect(x, y + q[0], w * q[1], q[2], q[2] / 2) : g.rect(x, y + q[0], w * q[1], q[2]); g.fill(); }); g.restore(); }
  async function drawThumbs() {
    var box = $("#hct-tpl"); if (!box) return;
    var cvs = box.querySelectorAll("canvas"); if (cvs.length < 3) return;
    var fundo = tri("fundo"), dest = tri("destaque"), s0 = S.slots[0], s1 = S.slots[1], bu = "";
    try { bu = T.banner.url() || ""; } catch (e) { /* sem banner */ }
    var sig = [fundo, dest, bu, s0.on, s0.url, s1.on, s1.url, ED.ver, ED.front].join("|"); if (sig === tsig) return; tsig = sig;
    var W = 420, H = 718, k = TW / W;
    var ims = await Promise.all([cimg(bu), cimg(s0.on ? s0.url : ""), cimg(s1.on ? s1.url : "")]); if (sig !== tsig) return;
    function frame(g) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, TW, TH); g.fillStyle = fundo; g.fillRect(0, 0, TW, TH); g.save(); g.scale(k, k); }
    function fade(g, h, a0, a1) { var gr = g.createLinearGradient(0, 0, 0, h), m = (fundo.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).join(","); gr.addColorStop(0, "rgba(" + m + "," + a0 + ")"); gr.addColorStop(1, "rgba(" + m + "," + a1 + ")"); g.fillStyle = gr; g.fillRect(0, 0, W, h); }
    /* Clássico: foto no alto, esmaecendo, e o texto embaixo */
    var g0 = cvs[0].getContext("2d"); frame(g0);
    if (ims[0]) drawImg(g0, ims[0], { x: 0, y: 0, s: 1, r: 0, m: 0 }, 0, 0, W, 512); fade(g0, 512, 0.2, 0.95);
    bars(g0, 28, 400, 364, [[0, 0.34, 26]], dest, 0.95); bars(g0, 28, 450, 364, [[0, 0.36, 12], [24, 0.28, 12], [48, 0.32, 12], [72, 0.24, 12]], "#fff", 0.8); bars(g0, 220, 450, 364, [[0, 0.3, 12], [24, 0.4, 12], [48, 0.26, 12], [72, 0.34, 12]], "#fff", 0.8);
    g0.restore();
    /* Moderno: as duas fotos (como estão na edição) à direita e o texto à esquerda */
    var g1 = cvs[1].getContext("2d"); frame(g1);
    var keep = S.tpl; S.tpl = "replay5";
    try { var cv = compose(W, H, k * 1.6, mixList(), [ims[1], ims[2]], fundo); g1.drawImage(cv, 0, 0, W, H); } catch (e) { /* sem fotos ainda */ }
    S.tpl = keep; fade(g1, H, 0.1, 0.55);
    bars(g1, 28, 40, 364, [[0, 0.3, 14]], dest, 0.95); bars(g1, 28, 100, 364, [[0, 0.22, 34]], "#fff", 0.9);
    bars(g1, 28, 190, 364, [[0, 0.3, 18], [44, 0.26, 18], [88, 0.32, 18], [132, 0.22, 18], [176, 0.28, 18]], "#fff", 0.85);
    bars(g1, 28, 460, 364, [[0, 0.3, 14], [34, 0.26, 14], [68, 0.3, 14], [102, 0.2, 14], [136, 0.26, 14]], "#fff", 0.6);
    g1.restore();
    /* Editar: sem foto, só um ícone de ajustes */
    var g2 = cvs[2].getContext("2d"); g2.setTransform(1, 0, 0, 1, 0, 0); g2.clearRect(0, 0, TW, TH); g2.fillStyle = "#1b1b1f"; g2.fillRect(0, 0, TW, TH);
    g2.strokeStyle = dest; g2.fillStyle = dest; g2.lineWidth = 5; g2.lineCap = "round";
    [[0.3, 0.35], [0.5, 0.68], [0.7, 0.45]].forEach(function (r) { var y = TH * r[0], x0 = TW * 0.22, x1 = TW * 0.78; g2.globalAlpha = 0.5; g2.beginPath(); g2.moveTo(x0, y); g2.lineTo(x1, y); g2.stroke(); g2.globalAlpha = 1; g2.beginPath(); g2.arc(x0 + (x1 - x0) * r[1], y, 9, 0, Math.PI * 2); g2.fill(); });
  }
  function mixUpdate() {
    thumbs();
    var cl = cells(), bn = $(".banner-container", card);
    card.classList.toggle("hcv-mix", !!cl.length);
    if (!cl.length) { mixKey = ""; mixTok++; if (look.url) { look.url = null; T.refresh(); } return; }
    var W = bn.offsetWidth || 420, H = bn.offsetHeight || 512, fundo = "rgb(" + getComputedStyle(card).getPropertyValue("--color-fundo").trim() + ")";
    var list = mixList();
    var key = JSON.stringify([curMix(), W, H, fundo, cl, list.map(function (l) { return [l.u, l.a]; }), S.bal, ED.ver]);
    if (key === mixKey) return;
    mixKey = key; var tok = ++mixTok;
    Promise.all(list.map(function (l) { return loadImg(l.u); })).then(function (ims) {
      if (tok !== mixTok) return;
      try { look.url = compose(W, H, 2, list, ims, fundo).toDataURL("image/jpeg", 0.86); } catch (e) { mixKey = ""; return; }
      look.src = isRp() ? { key: key, W: W, H: H, list: list, ims: ims, fundo: fundo, order: ED.front === 0 ? [1, 0] : [0, 1], rects: geom().r.map(function (q) { return { cx: q.x + q.w / 2, cy: q.y + q.h / 2 }; }), c: null } : null;
      T.refresh();
    });
  }
  var mixWait = 0;
  new MutationObserver(function () { clearTimeout(mixWait); mixWait = setTimeout(later, 350); }).observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });

  /* ---------- aba Templates (do card) ---------- */
  function pane(id, title, html) { var p = document.createElement("div"); p.className = "step-pane"; p.id = "step-pane-" + id; p.innerHTML = '<div class="search-panel-label">' + title + "</div>" + html; return p; }
  var tabs = $(".step-tabs"), first = $("#step-pane-galeria"); if (!tabs || !first) return;
  function tab(id, label, before) { var b = document.createElement("button"); b.type = "button"; b.className = "step-tab"; b.dataset.tab = id; b.setAttribute("role", "tab"); b.textContent = label; tabs.insertBefore(b, before || null); return b; }
  tab("modelo", "Templates", tabs.firstChild); tab("fotos", "Fotos", $('[data-tab="galeria"]'));
  function seg(id, list) { return '<div class="hct-seg" id="' + id + '">' + list.map(function (v) { return '<button data-v="' + v[0] + '">' + v[1] + "</button>"; }).join("") + "</div>"; }
  function sub(t) { return '<div class="search-panel-label" style="margin:14px 0 10px">' + t + "</div>"; }
  first.parentNode.insertBefore(pane("modelo", "Templates do card",
    '<div class="hct-tpls" id="hct-tpl">' + VARS.map(function (v) { return '<button type="button" class="hct-tp" data-v="' + v[0] + '"><canvas width="' + TW + '" height="' + TH + '"></canvas><b>' + v[1] + "</b></button>"; }).join("") +
    '<button type="button" class="hct-tp" data-v="edit" title="Editar as duas fotos do Moderno"><canvas width="' + TW + '" height="' + TH + '"></canvas><b class="hct-edlab">Editar</b></button></div>'), first);
  first.parentNode.insertBefore(pane("fotos", "Fotos do card", '<div id="hct-edwrap" style="display:none"><button type="button" class="hct-btn pri hct-edbtn" style="width:100%">Editor das fotos: tamanho, discos e sombra</button></div><div id="hct-fh" class="hct-hint"></div><div id="hct-one" style="display:none"></div><div id="hct-blocks" style="display:flex;flex-direction:column;gap:18px"></div>'), $("#step-pane-galeria"));
  (function () {   // a aba Galeria não existe mais: as fotos dela passam pra aba Fotos (Clássico = 1 foto; Replay = 2)
    var g = $("#step-pane-galeria"), one = $("#hct-one"), gt = $('[data-tab="galeria"]');
    while (g.firstChild) { var n0 = g.firstChild; if (n0.nodeType === 1 && n0.classList.contains("search-panel-label")) { g.removeChild(n0); continue; } one.appendChild(n0); }
    g.remove(); if (gt) gt.remove();
  })();
  (function () {   // abre em Templates (a aba Banner não existe mais)
    Array.prototype.forEach.call(document.querySelectorAll(".step-tab,.step-pane"), function (x) { x.classList.remove("is-active"); });
    $('[data-tab="modelo"]').classList.add("is-active"); $("#step-pane-modelo").classList.add("is-active");
  })();

  var dirtySlots = false;
  function sync() {
    var n = nSlots();
    $("#hct-fh").style.display = "none"; $("#hct-fh").textContent = "Com 1 foto no fundo, escolha a foto na aba Galeria e ajuste a posição e o degradê aqui. Para misturar fotos, escolha outra opção em Templates (o Replay já usa 2 fotos).";
    $("#hct-one").style.display = "none";
    $("#hct-blocks").style.display = "flex";
    Array.prototype.forEach.call($("#hct-blocks").children, function (b, i) { b.style.display = i < (n || 1) ? "" : "none"; });
    if (n) { if (dirtySlots) { dirtySlots = false; S.slots.forEach(function (x, k) { showSlot(k); }); } } else showBanner();
    $("#hct-edwrap").style.display = isRp() ? "" : "none";
    Array.prototype.forEach.call($("#hct-tpl").children, function (b) { b.classList.toggle("on", b.dataset.v === S.tpl); }); thumbs();
  }
  $("#hct-tpl").onclick = function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.dataset.v === "edit") { if (!isRp()) { S.tpl = "replay5"; S.sz = 0; S.cut = "1"; ED.ver++; apply(); } openEd(); return; }   // Editar: abre a edição do Moderno (troca pra ele se precisar)
    S.tpl = b.dataset.v; S.sz = 0; S.cut = "1"; ED.ver++; apply(); };
  /* ---------- fotos: dois blocos iguais (mesmo desenho da aba Fotos do Animado) ---------- */
  function mk(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (tag === "button") e.type = "button"; return e; }
  var blocks = [0, 1, 2, 3].map(function (i) {
    var s = S.slots[i], blk = mk("div", "hct-blk"), head = mk("div", "hct-bh"), sel = mk("select"), pos = mk("button", "hct-btn pri", "Posicionar foto"), more = mk("button", "hct-btn", "Buscar mais"), grid = mk("div", "hct-grid");
    blk.dataset.i = i; sel.setAttribute("aria-label", "Artista da foto " + (i + 1));
    head.append(mk("span", "hct-num", "0" + (i + 1)), sel, pos, more); blk.append(head, grid); $("#hct-blocks").appendChild(blk);
    sel.onchange = function () { if (bm()) { T.selectArtist(+sel.value); showBanner(); return; } s.ai = +sel.value; s.url = ""; s.on = true; showSlot(i); };
    pos.onclick = function () { openPos(bm() ? "banner" : i); };
    more.onclick = async function () {
      var ai = bm() ? T.artistIndex() : s.ai, c = T.cands()[ai]; if (!c) return;
      more.disabled = true; more.textContent = "Buscando…";
      try { await imgs(ai); await T.more(c); more.textContent = "Buscar mais"; } catch (e) { more.textContent = "Não achei, tentar de novo"; }
      more.disabled = false; if (bm()) showBanner(); else S.slots.forEach(function (x, k) { showSlot(k); });
    };
    return { sel: sel, pos: pos, more: more, grid: grid };
  });
  async function imgs(ai) { var c = T.cands()[ai]; if (!c) return []; if (!Array.isArray(c.images)) { try { c.images = await T.getImages(c.name); } catch (e) { c.images = []; } } if (!c.galOn && T.gallery) { var g = T.gallery(c.name); if (Array.isArray(g)) { c.galOn = 1; g.forEach(function (u) { if (u && c.images.indexOf(u) < 0) c.images.push(u); }); } }
    covAdd(c); return c.images; }
  /* capas dos álbuns do artista (as que a pessoa escutou), como no card animado: do histórico (Cover Art Archive), do Deezer e da busca de álbum do servidor.
     Entram na galeria logo depois da foto principal (a 1ª continua sendo a de sempre); as que demoram chegam depois e a galeria se refaz sozinha. */
  var ALBC = {};   // se o hc-share não estiver carregado, vale só na sessão
  function covAdd(c) {
    if (c.cvOn) return;
    var U = window.HCShare && window.HCShare._u, ctx = typeof window.lmShareContext === "function" ? window.lmShareContext() : null; if (!U || !ctx) return;
    c.cvOn = 1; c.cvList = [];
    var AC = U.albCache || ALBC, na = U.normName(c.name), map = {}, order = [], i;
    var tr = (ctx.tracks || []).filter(function (t) { return U.sameArtist(U.normName(t.artist), na); }).sort(function (x, y) { return y.count - x.count; });
    function add(title, cover, count) {
      if (!title) return; var k = U.looseTitle(title) || title, e = map[k];
      if (!e) { e = map[k] = { key: k, title: title, cover: AC[na + "|" + k] || "", plays: 0 }; order.push(e); }
      e.plays += count || 0; if (cover && !e.cover) e.cover = cover;
    }
    function push() {
      var cov = order.filter(function (e) { return e.cover; }).sort(function (x, y) { return y.plays - x.plays; }).map(function (e) { return e.cover; });
      var cur = Array.isArray(c.images) ? c.images : [], rest = cur.filter(function (u) { return c.cvList.indexOf(u) < 0; }), add2 = cov.filter(function (u) { return rest.indexOf(u) < 0; });
      if (add2.join("|") === c.cvList.join("|")) return false;
      c.cvList = add2; c.images = rest.slice(0, 1).concat(add2, rest.slice(1)); return true;
    }
    function redo() { if (bm()) showBanner(); else S.slots.forEach(function (x, k) { showSlot(k); }); }
    tr.forEach(function (t) { add(t.album, U.caaUrl(t), t.count); }); push();
    (async function () {
      try {
        var noAlb = tr.filter(function (t) { return !t.album; }).slice(0, 6);
        for (i = 0; i < noAlb.length; i++) {   // faixa sem álbum no histórico: o que o Deezer disse fica guardado (não busca de novo)
          var tk = "\u0002t|" + na + "|" + (U.looseTitle(noAlb[i].name) || noAlb[i].name), hit = AC[tk];
          if (hit) { var pp = String(hit).split("\u0001"); add(pp[0], pp[1], noAlb[i].count); continue; }
          var inf = await U.fetchInfo(noAlb[i], false);
          if (inf && inf.album) { AC[tk] = inf.album + "\u0001" + (inf.cover || ""); add(inf.album, inf.cover, noAlb[i].count); }
        }
        var ch = push();
        var miss = order.filter(function (e) { return !e.cover; }).slice(0, 10);
        for (i = 0; i < miss.length; i++) {
          var url = ""; try { var r = await fetch("/album-lookup?artist=" + U.enc(c.name) + "&album=" + U.enc(miss[i].title)), j = r.ok ? await r.json() : null; url = (j && j.cover) || ""; } catch (e) { /* segue sem capa */ }
          if (url) { miss[i].cover = url; AC[na + "|" + miss[i].key] = url; }
        }
        if (push() || ch) redo();
      } catch (e) { /* fica com o que já tem */ }
    })();
  }
  function bm() { return !nSlots(); }   // Clássico com 1 foto: o bloco 01 mexe no banner de verdade
  async function showBanner() {
    var b = blocks[0], all = T.cands(), ai = T.artistIndex(), c = all[ai];
    dirtySlots = true;
    b.sel.innerHTML = all.map(function (a, k) { return '<option value="' + k + '">' + esc(a.name) + "</option>"; }).join("") || "<option>—</option>";
    b.sel.disabled = !all.length; if (ai >= 0) b.sel.value = String(ai); b.pos.disabled = true; b.more.disabled = !c;
    if (!c) { b.grid.innerHTML = '<div class="hct-hint">Gere o card pra ver as fotos.</div>'; return; }
    if (!Array.isArray(c.images)) b.grid.innerHTML = '<div class="hct-hint">Procurando fotos…</div>';
    var list = await imgs(ai); if (!bm() || T.cands()[ai] !== c || T.artistIndex() !== ai) return;
    b.pos.disabled = !list.length;
    b.grid.innerHTML = list.length ? "" : '<div class="hct-hint">Sem fotos pra esse artista.</div>';
    var ts = [];
    list.forEach(function (u, k) {
      var t = mk("button", "hct-ph" + (k === T.photoIndex() ? " on" : "")), im = mk("img");
      im.src = u; im.alt = ""; im.loading = "lazy"; im.onerror = function () { t.remove(); };
      t.append(im, mk("i", "", "1")); ts.push(t);
      t.onclick = function () { T.selectPhoto(k); ts.forEach(function (x, j) { x.classList.toggle("on", j === k); }); };
      b.grid.appendChild(t);
    });
  }
  (function () {   // o banner muda de artista/fotos por fora (card novo, fotos chegando): o bloco 01 acompanha
    var w = 0; function go() { clearTimeout(w); w = setTimeout(function () { if (bm()) showBanner(); }, 150); }
    ["banner-artist-title", "banner-photo-grid"].forEach(function (id) { var n = document.getElementById(id); if (n) new MutationObserver(go).observe(n, { childList: true, characterData: true, subtree: id === "banner-artist-title" }); });
  })();
  async function showSlot(i) {
    if (bm()) { if (i === 0) showBanner(); else dirtySlots = true; return; }
    var s = S.slots[i], b = blocks[i], all = T.cands(), c = all[s.ai];
    b.sel.innerHTML = all.map(function (a, k) { return '<option value="' + k + '">' + esc(a.name) + "</option>"; }).join("") || "<option>—</option>";
    b.sel.value = String(s.ai); b.sel.disabled = !all.length; b.pos.disabled = true; b.more.disabled = !c;
    if (!c) { b.grid.innerHTML = '<div class="hct-hint">Gere o card pra ver as fotos.</div>'; return; }
    if (!Array.isArray(c.images)) b.grid.innerHTML = '<div class="hct-hint">Procurando fotos…</div>';
    var list = await imgs(s.ai); if (T.cands()[s.ai] !== c) return;
    if (s.on && list.indexOf(s.url) < 0) s.url = list[0] || "";
    b.pos.disabled = !(s.on && s.url);
    b.grid.innerHTML = list.length ? "" : '<div class="hct-hint">Sem fotos pra esse artista.</div>';
    list.forEach(function (u) {
      var on = s.on && u === s.url, t = mk("button", "hct-ph" + (on ? " on" : "")), im = mk("img");
      im.src = u; im.alt = ""; im.loading = "lazy"; im.onerror = function () { t.remove(); };
      t.append(im, mk("i", "", String(i + 1)));
      t.onclick = function () { if (on) s.on = false; else { s.on = true; s.url = u; } showSlot(i); };   // tocar na marcada tira a foto do card
      b.grid.appendChild(t);
    });
    later();
  }
  var sig = "";
  function names() { return T.cands().map(function (c) { return c.name; }).join("\u0001"); }
  function reset() { sig = names(); S.sz = 0; S.cut = "1"; edReset(); apply(); var n = T.cands().length; S.slots.forEach(function (s, i) { s.ai = Math.min(i, Math.max(0, n - 1)); s.url = ""; s.on = true; showSlot(i); }); }
  new MutationObserver(function () { setTimeout(function () { if (names() !== sig) reset(); }, 60); }).observe($("#artists-list"), { childList: true });   // o corte de nomes longos mexe na lista só pra medir; isso não é troca de artistas e não pode apagar as fotos escolhidas

  /* ---------- tela de posicionar (fotos dos templates e banner do clássico) ---------- */
  var PP = null;
  function openPos(i) {
    if (PP) return;
    var banner = i === "banner", s = banner ? null : S.slots[i], url = banner ? T.banner.url() : s.url; if (!url) return;
    var cell = !banner ? cells()[i] : null, bn = $(".banner-container", card), w, h, clip = "";
    if (cell) {
      var bb = bbox(cell); w = bb.w * bn.offsetWidth; h = bb.h * bn.offsetHeight;
      clip = "polygon(" + cell.map(function (p) { return (p[0] - bb.x) / bb.w * 100 + "% " + (p[1] - bb.y) / bb.h * 100 + "%"; }).join(",") + ")";
    } else {
      w = bn.offsetWidth; h = bn.offsetHeight;
    }
    if (!w || !h) return;
    natural(url).then(function (n) {
      if (!n || PP) return;
      var start = banner ? T.banner.get() : adjOf(i, url), grad0 = banner ? T.grad.get() : 0;
      PP = { a: banner ? { x: start.x, y: start.y } : adjOf(i, url) };
      var ov = mk("div", "hct-ov"), box = mk("div", "hct-box"), top = mk("div", "hct-pt"), body = mk("div", "hct-body"), stage = mk("div", "hct-stage"), side = mk("div", "hct-side"), foot = mk("div", "hct-foot");
      var ghost = mk("img"), win = mk("div", "hct-win"), img = mk("img"), shade = mk("div"), line = mk("div", "hct-line");
      ghost.src = img.src = url; ghost.alt = img.alt = ""; shade.style.cssText = "position:absolute;inset:0";
      if (clip) { win.style.clipPath = clip; if (curMix() === "diag" || isRp()) line.style.display = "none"; }
      win.append(img, shade); stage.append(ghost, win, line);
      var x = mk("button", "hct-btn", "×"); x.setAttribute("aria-label", "Fechar");
      top.append(mk("span", "", banner ? "Posicionar foto do banner" : "Posicionar foto " + (i + 1)), x);
      var F = 1, zr = null, rr = null, gr = null;
      function draw() {
        var a = PP.a, sw = stage.clientWidth, sh = stage.clientHeight;
        F = Math.min(sw * 0.8 / w, sh * 0.8 / h);
        var fw = w * F, fh = h * F, fx = (sw - fw) / 2, fy = (sh - fh) / 2;
        win.style.left = line.style.left = fx + "px"; win.style.top = line.style.top = fy + "px"; win.style.width = line.style.width = fw + "px"; win.style.height = line.style.height = fh + "px";
        if (banner) {
          var k = Math.max(fw / n.w, fh / n.h), iw = n.w * k, ih = n.h * k, l = (fw - iw) * a.x / 100, t = (fh - ih) * a.y / 100;
          var css = "position:absolute;max-width:none;width:" + iw + "px;height:" + ih + "px;";
          img.style.cssText = css + "left:" + l + "px;top:" + t + "px"; ghost.style.cssText = css + "opacity:.28;left:" + (fx + l) + "px;top:" + (fy + t) + "px";
          var g = T.grad.get() / 100;
          shade.style.background = "linear-gradient(rgba(var(--color-fundo)," + 0.2 * g + "),rgba(var(--color-fundo)," + 0.95 * g + "))";
        } else {
          place(img, n, fw, fh, a); place(ghost, n, fw, fh, a, fx, fy); ghost.style.opacity = ".28";
          zr.value = a.s; rr.value = a.r;
        }
      }
      function change() { if (banner) T.banner.set(PP.a.x, PP.a.y); else { ADJ[i + "|" + url] = PP.a; later(); } draw(); }
      function range(label, min, max, step, value, fn) { var l = mk("label", "", label), r = mk("input"); r.type = "range"; r.min = min; r.max = max; r.step = step; r.value = value; r.oninput = function () { fn(+r.value); }; l.appendChild(r); side.appendChild(l); return r; }
      function buttons(list) { var d = mk("div", "hct-line3"); list.forEach(function (it) { var b = mk("button", "hct-btn", it[0]); b.onclick = it[1]; d.appendChild(b); }); side.appendChild(d); }
      function turn(d) { PP.a.r = ((PP.a.r + d + 180) % 360 + 360) % 360 - 180; change(); }
      if (banner) {
        gr = range("Degradê", T.grad.min, T.grad.max, 5, grad0, function (v) { T.grad.set(v); draw(); });
        buttons([["Centralizar", function () { PP.a = { x: 50, y: 50 }; change(); }]]);
      } else {
        zr = range("Zoom", 0.3, 4, 0.01, PP.a.s, function (v) { PP.a.s = v; change(); });
        rr = range("Giro", -180, 180, 1, PP.a.r, function (v) { PP.a.r = v; change(); });
        buttons([["⟲ 90°", function () { turn(-90); }], ["⟳ 90°", function () { turn(90); }], ["⇋ Espelhar", function () { PP.a.m = PP.a.m ? 0 : 1; change(); }]]);
        buttons([["Foto inteira", function () { PP.a = zero(); PP.a.s = Math.min(w / n.w, h / n.h) / Math.max(w / n.w, h / n.h); change(); }], ["Centralizar", function () { PP.a = zero(); change(); }]]);
      }
      side.appendChild(mk("div", "hct-hint", banner ? "Arraste a foto." : "Arraste a foto. Zoom com a roda do mouse ou com dois dedos."));
      var no = mk("button", "hct-btn", "Cancelar"), yes = mk("button", "hct-btn pri", "Salvar");
      foot.append(no, yes); body.append(stage, side); box.append(top, body, foot); ov.appendChild(box); document.documentElement.appendChild(ov);

      /* arrastar, pinça e roda */
      var pts = {}, base = null;
      function snap() { var ids = Object.keys(pts); if (!ids.length) { base = null; return; } var p = pts[ids[0]], q = pts[ids[1]]; base = { x: p.x, y: p.y, d: q ? Math.hypot(p.x - q.x, p.y - q.y) : 0, a: { x: PP.a.x, y: PP.a.y, s: PP.a.s } }; }
      stage.onpointerdown = function (e) { pts[e.pointerId] = { x: e.clientX, y: e.clientY }; stage.setPointerCapture(e.pointerId); snap(); e.preventDefault(); };
      stage.onpointermove = function (e) {
        if (!pts[e.pointerId] || !base) return; pts[e.pointerId] = { x: e.clientX, y: e.clientY };
        var ids = Object.keys(pts), p = pts[ids[0]], q = pts[ids[1]];
        if (q && base.d && !banner) { PP.a.s = Math.max(0.3, Math.min(4, base.a.s * Math.hypot(p.x - q.x, p.y - q.y) / base.d)); change(); return; }
        var dx = e.clientX - base.x, dy = e.clientY - base.y; if (ids.length > 1) return;
        if (banner) {
          var k = Math.max(w * F / n.w, h * F / n.h), ox = n.w * k - w * F, oy = n.h * k - h * F;
          if (ox > 1) PP.a.x = Math.max(0, Math.min(100, base.a.x - dx / ox * 100));
          if (oy > 1) PP.a.y = Math.max(0, Math.min(100, base.a.y - dy / oy * 100));
        } else { PP.a.x = Math.max(-200, Math.min(200, base.a.x + dx / (w * F) * 100)); PP.a.y = Math.max(-200, Math.min(200, base.a.y + dy / (h * F) * 100)); }
        change();
      };
      stage.onpointerup = stage.onpointercancel = function (e) { delete pts[e.pointerId]; snap(); };
      stage.addEventListener("wheel", function (e) { e.preventDefault(); if (banner) return; PP.a.s = Math.max(0.3, Math.min(4, PP.a.s * (e.deltaY > 0 ? 0.92 : 1.08))); change(); }, { passive: false });

      var had = !banner && ADJ[i + "|" + url];
      function close(save) {
        if (!save) {
          if (banner) { T.banner.set(start.x, start.y); T.grad.set(grad0); }
          else if (had) ADJ[i + "|" + url] = had; else delete ADJ[i + "|" + url];
        } else if (!banner) { try { localStorage.setItem(ADJ_KEY, JSON.stringify(ADJ)); } catch (e) { /* sem espaço */ } }
        document.removeEventListener("keydown", key, true); window.removeEventListener("resize", draw); ov.remove(); PP = null; later();
      }
      function key(e) { if (e.key === "Escape") { e.stopPropagation(); close(false); } }
      document.addEventListener("keydown", key, true); window.addEventListener("resize", draw);
      x.onclick = no.onclick = function () { close(false); }; yes.onclick = function () { close(true); };
      draw();
    });
  }

  /* botão "Posicionar foto e degradê" do fundo com 1 foto (aba Fotos) */
  var pb = document.createElement("button"); pb.type = "button"; pb.className = "hct-btn pri"; pb.textContent = "Posicionar foto e degradê";
  pb.onclick = function () { openPos("banner"); };
  $("#hct-one").appendChild(pb);


  /* ---------- editor das fotos (Replay): as duas fotos juntas, quadros livres, formatos, quem fica na frente, degradê e sombra por foto ---------- */
  var ICACHE = {}, EP = false;
  function cimg(u) { if (!u) return Promise.resolve(null); return ICACHE[u] || (ICACHE[u] = loadImg(u).then(function (im) { if (!im) delete ICACHE[u]; return im; })); }
  function jclone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  var EDTXT = "Editor das fotos: tamanho, discos e sombra";
  function flash(t) { var bs = document.querySelectorAll(".hct-edbtn,.hct-edlab"); Array.prototype.forEach.call(bs, function (b) { b.textContent = t; }); setTimeout(function () { Array.prototype.forEach.call(bs, function (b) { b.textContent = b.classList.contains("hct-edlab") ? "Editar" : EDTXT; }); }, 2600); }
  Array.prototype.forEach.call(document.querySelectorAll(".hct-edbtn"), function (b) { b.textContent = EDTXT; });
  function openEd() {
    if (EP || PP || !isRp()) return;
    var s0 = S.slots[0], s1 = S.slots[1];
    if (!(s0.on && s0.url && s1.on && s1.url)) { flash("Escolha as duas fotos primeiro (aba Fotos)"); return; }
    EP = true;
    Promise.all([cimg(s0.url), cimg(s1.url)]).then(function (ims) { if (!ims[0] || !ims[1]) { EP = false; flash("Não consegui abrir as fotos, tente de novo"); return; } buildEd(ims); });
  }
  function buildEd(ims) {
    var bn = $(".banner-container", card), W = bn.offsetWidth || 420, H = bn.offsetHeight || 718, cw = card.offsetWidth, ch = card.offsetHeight;
    var fundo = "rgb(" + getComputedStyle(card).getPropertyValue("--color-fundo").trim() + ")";
    var snap = { g: jclone(ED.g), fmt: jclone(ED.fmt), front: ED.front, shOut: ED.shOut, blk: jclone(ED.blk), adj: [0, 1].map(function (i) { var v = ADJ[i + "|" + S.slots[i].url]; return v ? Object.assign({}, v) : null; }) };
    var sel = 1, drag = "frame", syncers = [];
    function url(i) { return S.slots[i].url; }
    function getA(i) { return adjOf(i, url(i)); }
    function setA(i, a) { ADJ[i + "|" + url(i)] = a; }
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function RC(i) { return geom().r[i]; }
    function fitRect(q) { var w = clamp(q.w, 0.08, 1.5), h = clamp(q.h, 0.08, 1.5); return { x: clamp(q.x, -w + 0.1, 0.9), y: clamp(q.y, -h + 0.1, 0.9), w: w, h: h }; }
    function setRect(i, q) { var g = jclone(geom()); g.r[i] = fitRect(q); ED.g = g; rpUpdate(); ED.ver++; paint(true); }
    function scaleRect(q, k) { var w = q.w * k, h = q.h * k; return { x: q.x + (q.w - w) / 2, y: q.y + (q.h - h) / 2, w: w, h: h }; }
    function F() { return ED.fmt[sel] || FMT_DEF; }
    function setF(patch) { ED.fmt[sel] = Object.assign({}, F(), patch); ED.ver++; paint(true); }
    function setSO(v) { ED.shOut = v; ED.ver++; paint(true); }
    /* histórico: cada mudança vira um passo (arrastar ou mexer num slider conta como um só); Ctrl+Z volta, Ctrl+Y avança */
    var hist = [], hi = -1, rec = 0, restoring = false, ub, rb;
    function stNow() { return JSON.stringify({ g: ED.g, fmt: ED.fmt, front: ED.front, so: ED.shOut, blk: ED.blk, adj: [0, 1].map(function (i) { return ADJ[i + "|" + url(i)] || null; }) }); }
    function updUR() { if (!ub) return; ub.disabled = hi <= 0 && !rec; rb.disabled = !!rec || hi >= hist.length - 1; }
    function flushRec() { clearTimeout(rec); rec = 0; var st = stNow(); if (st !== hist[hi]) { hist.length = hi + 1; hist.push(st); hi = hist.length - 1; if (hist.length > 120) { hist.shift(); hi--; } } updUR(); }
    function touch() { if (restoring) return; clearTimeout(rec); rec = setTimeout(flushRec, 350); updUR(); }
    function jump(n) {
      flushRec(); if (n < 0 || n >= hist.length) return; hi = n; var st = JSON.parse(hist[n]); restoring = true;
      ED.g = st.g; ED.fmt = st.fmt; ED.front = st.front; ED.shOut = st.so; ED.blk = st.blk;
      [0, 1].forEach(function (i) { var k = i + "|" + url(i); if (st.adj[i]) ADJ[k] = st.adj[i]; else delete ADJ[k]; });
      ED.ver++; rpUpdate(); paint(false); restoring = false; syncAll(); updUR();
    }
    function undo() { jump(hi - 1); } function redo() { jump(hi + 1); }

    /* palco: uma cópia do card (com o texto) e a foto pintada ao vivo no lugar do banner */
    var ov = mk("div", "hct-ov"), box = mk("div", "hct-box hct-boxw"), top = mk("div", "hct-pt"), body = mk("div", "hct-body"), stage = mk("div", "hct-ed-stage"), hold = mk("div", "hct-ed-hold"), wrap = mk("div", "hct-ed-wrap"), ei = mk("div", "hct-ed-in mv"), side = mk("div", "hct-side"), foot = mk("div", "hct-foot");
    var cl = card.cloneNode(true); cl.style.cssText = "position:relative;margin:0;transform:none;pointer-events:none;width:" + cw + "px;height:" + ch + "px";
    var cb = cl.querySelector(".banner-container"), pc = document.createElement("canvas"), pctx = pc.getContext("2d"), gd = document.createElement("div"), gf = T.grad.get() / 100;
    cb.style.cssText = "background:none!important"; pc.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%";
    gd.style.cssText = "position:absolute;inset:0;background:linear-gradient(rgba(var(--color-fundo)," + (look.gt * gf).toFixed(3) + "),rgba(var(--color-fundo)," + (look.gb * gf).toFixed(3) + "))"; cb.append(pc, gd);
    var HP = { nw: [0, 0], n: [50, 0], ne: [100, 0], e: [100, 50], se: [100, 100], s: [50, 100], sw: [0, 100], w: [0, 50] };
    var frs = [0, 1].map(function () { var f = mk("div", "hct-ed-fr"); Object.keys(HP).forEach(function (h) { var d = mk("i"); d.style.left = HP[h][0] + "%"; d.style.top = HP[h][1] + "%"; f.appendChild(d); }); return f; });
    wrap.appendChild(cl); hold.append(wrap, frs[0], frs[1], ei); stage.appendChild(hold);
    function drawFrames() {
      frs.forEach(function (f, i) { var q = RC(i); f.classList.toggle("sel", i === sel); f.style.left = q.x * 100 + "%"; f.style.top = q.y * 100 + "%"; f.style.width = q.w * 100 + "%"; f.style.height = q.h * 100 + "%"; f.style.zIndex = i === sel ? 2 : 1; });
    }
    var raf = 0, hq = 0;
    function paintNow(k) { var cv = compose(W, H, k, mixList(), ims, fundo); pc.width = cv.width; pc.height = cv.height; pctx.drawImage(cv, 0, 0); if (typeof drawPrev === "function") drawPrev(); }
    function paint(fast) { touch(); drawFrames(); if (!raf) raf = requestAnimationFrame(function () { raf = 0; paintNow(fast ? 1 : 2); }); if (fast) { clearTimeout(hq); hq = setTimeout(function () { paintNow(2); }, 240); } }
    function layout() { var sc = Math.max(0.1, Math.min((stage.clientWidth - 16) / cw, (stage.clientHeight - 16) / ch)); hold.style.width = cw * sc + "px"; hold.style.height = ch * sc + "px"; wrap.style.transform = "scale(" + sc + ")"; }

    /* painel de controles */
    function sec(parent, t) { parent.appendChild(mk("div", "hct-sec", t)); }
    function seg2(parent, list, get, set, cls) {
      var d = mk("div", "hct-s2" + (cls ? " " + cls : "")), bs = list.map(function (it) { var b = mk("button", "", it[1]); b.dataset.v = String(it[0]); b.onclick = function () { set(it[0]); syncAll(); }; d.appendChild(b); return b; });
      syncers.push(function () { bs.forEach(function (b) { b.classList.toggle("on", String(get()) === b.dataset.v); }); }); parent.appendChild(d); return d;
    }
    function rng(parent, label, min, max, step, get, set, fmt) {
      var l = mk("label"), t = mk("span"), r = mk("input"); r.type = "range";
      function show() { r.min = typeof min === "function" ? min() : min; r.max = typeof max === "function" ? max() : max; r.step = typeof step === "function" ? step() : step; r.value = get(); t.textContent = label + ": " + (fmt ? fmt(+r.value) : Math.round(+r.value)); }
      r.oninput = function () { set(+r.value); show(); }; syncers.push(show); l.append(t, r); parent.appendChild(l); return l;
    }
    function btns(parent, list) { var d = mk("div", "hct-line3"); list.forEach(function (it) { var b = mk("button", "hct-btn", it[0]); b.onclick = function () { it[1](); syncAll(); }; d.appendChild(b); }); parent.appendChild(d); }
    function pct(v) { return Math.round(v * 100) + "%"; }
    var rOut;
    sec(side, "Foto");
    var fRow = mk("div", "hct-s2"), fbs = [0, 1].map(function (i) {   // clicar na foto já escolhida (que está atrás) traz ela pra cima
      var b = mk("button"); b.onclick = function () { if (sel === i && ED.front !== i) { ED.front = i; ED.ver++; paint(true); } else sel = i; syncAll(); }; fRow.appendChild(b); return b;
    });
    syncers.push(function () { fbs.forEach(function (b, i) { b.textContent = "Foto " + (i + 1) + (ED.front === i ? " · Por cima" : ""); b.classList.toggle("on", sel === i); }); });
    side.appendChild(fRow);
    sec(side, "Formato da foto");
    var FMTS = [["photo", "Quadrada"], ["round", "Disco"], ["circle", "Redonda"], ["album", "Álbum"]], pvs = [];
    var pvRow = mk("div", "hct-fmts");
    FMTS.forEach(function (it) {
      var b = mk("button", "hct-fm"), c = mk("canvas"); c.width = c.height = 176; b.dataset.v = it[0]; b.append(c, mk("span", "", it[1]));
      b.onclick = function () { setF({ k: it[0] }); syncAll(); }; pvRow.appendChild(b); pvs.push([b, c, it[0]]);
    });
    side.appendChild(pvRow);
    syncers.push(function () { pvs.forEach(function (v) { v[0].classList.toggle("on", F().k === v[2]); }); });
    function drawPrev() {   // prévia de cada formato: só a foto escolhida, sozinha
      var im = ims[sel], a = getA(sel);
      pvs.forEach(function (v) {
        var c = v[1], g = c.getContext("2d"), S2 = c.width, f = Object.assign({}, F(), { k: v[2] }); g.clearRect(0, 0, S2, S2); g.save();
        if (v[2] === "photo") { var m = S2 * 0.08; g.beginPath(); g.rect(m, m, S2 - 2 * m, S2 - 2 * m); g.clip(); drawImg(g, im, a, m, m, S2 - 2 * m, S2 - 2 * m); }
        else drawShape(g, im, a, f, S2 * 0.04, S2 * 0.04, S2 * 0.92, S2 * 0.92);
        g.restore();
      });
    }
    rOut = rng(side, "Disco saindo do álbum", 0, 1, 0.01, function () { return F().out; }, function (v) { setF({ out: v }); }, pct);
    sec(side, "Configurações");
    seg2(side, [["frame", "Bloco"], ["img", "Imagem"]], function () { return drag; }, function (v) { drag = v; });
    var blk = function () { return drag === "frame"; };
    rng(side, "Tamanho da foto", function () { return blk() ? 0.1 : 0.3; }, function () { return blk() ? 1.5 : 4; }, function () { return blk() ? 0.005 : 0.01; },
      function () { return blk() ? RC(sel).w : getA(sel).s; },
      function (v) { if (blk()) { var q = RC(sel); setRect(sel, scaleRect(q, v / q.w)); } else { var a = getA(sel); a.s = v; setA(sel, a); paint(true); } }, pct);
    var gRow = mk("div", "hct-rrow"); side.appendChild(gRow);
    rng(gRow, "Giro", -180, 180, 1,
      function () { return blk() ? blkOf(sel).r : getA(sel).r; },
      function (v) { if (blk()) { ED.blk[sel] = Object.assign({}, blkOf(sel), { r: v }); ED.ver++; paint(true); } else { var a = getA(sel); a.r = v; setA(sel, a); paint(true); } }, function (v) { return v + "°"; });
    var mb = mk("button", "hct-btn hct-mir", "⇋"); mb.title = "Espelhar"; mb.setAttribute("aria-label", "Espelhar");
    mb.onclick = function () { if (blk()) { ED.blk[sel] = Object.assign({}, blkOf(sel), { m: blkOf(sel).m ? 0 : 1 }); ED.ver++; paint(true); } else { var a = getA(sel); a.m = a.m ? 0 : 1; setA(sel, a); paint(true); } };
    gRow.appendChild(mb);
    rng(side, "Sombra sobre a outra foto", 0, 1, 0.01, function () { return ED.shOut; }, setSO, pct);
    function syncAll() {
      syncers.forEach(function (f) { f(); });
      rOut.style.display = F().k === "album" ? "" : "none"; drawPrev();
      drawFrames();
    }
    var no = mk("button", "hct-btn", "Cancelar"), yes = mk("button", "hct-btn pri", "Salvar"), x = mk("button", "hct-btn", "×"); x.setAttribute("aria-label", "Fechar");
    ub = mk("button", "hct-btn hct-ur", "↶"); ub.title = "Voltar (Ctrl+Z)"; ub.setAttribute("aria-label", "Voltar"); ub.onclick = undo;
    rb = mk("button", "hct-btn hct-ur", "↷"); rb.title = "Avançar (Ctrl+Y)"; rb.setAttribute("aria-label", "Avançar"); rb.onclick = redo;
    var tr = mk("div", "hct-tr"); tr.append(ub, rb, x);
    top.append(mk("span", "", "Editor das fotos"), tr); foot.append(no, yes); body.append(stage, side); box.append(top, body, foot); ov.appendChild(box); document.documentElement.appendChild(ov);

    /* mouse e toque */
    var ptr = {}, base = null, mode = null;
    function norm(e) { var r = hold.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; }
    function inRect(i, n) { var q = RC(i); return n[0] >= q.x && n[0] <= q.x + q.w && n[1] >= q.y && n[1] <= q.y + q.h; }
    function pick(n, fb) { var back = ED.front === 0 ? [1, 0] : [0, 1]; for (var j = 1; j >= 0; j--) if (inRect(back[j], n)) return back[j]; return fb; }   // a da frente é testada primeiro
    function hitHandle(e) {
      var q = RC(sel), r = hold.getBoundingClientRect(), l = r.left + q.x * r.width, t = r.top + q.y * r.height, w = q.w * r.width, h = q.h * r.height, tol = e.pointerType === "touch" ? 22 : 12;
      var pts = { nw: [l, t], n: [l + w / 2, t], ne: [l + w, t], e: [l + w, t + h / 2], se: [l + w, t + h], s: [l + w / 2, t + h], sw: [l, t + h], w: [l, t + h / 2] };
      for (var k in pts) if (Math.hypot(e.clientX - pts[k][0], e.clientY - pts[k][1]) <= tol) return k; return null;
    }
    function snapMove() { var ids = Object.keys(ptr); if (!ids.length) { base = null; return; } var p = ptr[ids[0]], q = ptr[ids[1]]; base = { x: p.x, y: p.y, d: q ? Math.hypot(p.x - q.x, p.y - q.y) : 0, a: Object.assign({}, getA(sel)), r: Object.assign({}, RC(sel)) }; }
    ei.onpointerdown = function (e) {
      ei.setPointerCapture(e.pointerId); ptr[e.pointerId] = { x: e.clientX, y: e.clientY }; var n = norm(e), cnt = Object.keys(ptr).length; e.preventDefault();
      if (cnt === 1) {
        if (drag === "frame") { var hh = hitHandle(e); if (hh) mode = "size:" + hh; else if (inRect(sel, n)) mode = "move"; else { var s2 = pick(n, -1); if (s2 < 0) mode = null; else { sel = s2; syncAll(); mode = "move"; } } }
        else { sel = pick(n, sel); syncAll(); mode = "img"; }
      }
      snapMove();
    };
    ei.onpointermove = function (e) {
      if (!ptr[e.pointerId]) return; ptr[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (!base) return; var ids = Object.keys(ptr), p = ptr[ids[0]], q = ptr[ids[1]], r = hold.getBoundingClientRect(), dx = (p.x - base.x) / r.width, dy = (p.y - base.y) / r.height;
      if (q && base.d) {
        var kk = Math.hypot(p.x - q.x, p.y - q.y) / base.d;
        if (drag === "frame") setRect(sel, scaleRect(base.r, kk)); else { var a2 = Object.assign({}, base.a); a2.s = clamp(base.a.s * kk, 0.3, 4); setA(sel, a2); paint(true); }
      } else if (ids.length === 1 && mode) {
        if (mode === "img") { var bb = base.r, a = Object.assign({}, base.a); a.x = clamp(base.a.x + dx / bb.w * 100, -200, 200); a.y = clamp(base.a.y + dy / bb.h * 100, -200, 200); setA(sel, a); paint(true); }
        else if (mode === "move") setRect(sel, { x: base.r.x + dx, y: base.r.y + dy, w: base.r.w, h: base.r.h });
        else if (mode.indexOf("size:") === 0) {
          /* todos os pontos (cantos e meios) mexem o quadro de forma proporcional, como um zoom: o lado/canto oposto fica parado */
          var hd = mode.slice(5), b0 = base.r, hx = hd.indexOf("w") >= 0 ? -1 : hd.indexOf("e") >= 0 ? 1 : 0, hy = hd.indexOf("n") >= 0 ? -1 : hd.indexOf("s") >= 0 ? 1 : 0;
          var kx = hx ? (b0.w + hx * dx) / b0.w : null, ky = hy ? (b0.h + hy * dy) / b0.h : null;
          var kk2 = kx == null ? ky : ky == null ? kx : (Math.abs(kx - 1) >= Math.abs(ky - 1) ? kx : ky);
          kk2 = clamp(kk2, Math.max(0.08 / b0.w, 0.08 / b0.h), Math.min(1.5 / b0.w, 1.5 / b0.h));
          var nw2 = b0.w * kk2, nh2 = b0.h * kk2;
          setRect(sel, { x: hx < 0 ? b0.x + b0.w - nw2 : hx > 0 ? b0.x : b0.x + (b0.w - nw2) / 2, y: hy < 0 ? b0.y + b0.h - nh2 : hy > 0 ? b0.y : b0.y + (b0.h - nh2) / 2, w: nw2, h: nh2 });
        }
        syncAll();
      }
    };
    ei.onpointerup = ei.onpointercancel = function (e) { delete ptr[e.pointerId]; snapMove(); };
    ei.addEventListener("wheel", function (e) {
      e.preventDefault(); var kk = e.deltaY > 0 ? 0.94 : 1.06;
      if (drag === "frame") setRect(sel, scaleRect(RC(sel), kk)); else { var a = getA(sel); a.s = clamp(a.s * kk, 0.3, 4); setA(sel, a); paint(true); }
      syncAll();
    }, { passive: false });

    function close(save) {
      if (!save) { ED.g = snap.g; ED.fmt = snap.fmt; ED.front = snap.front; ED.shOut = snap.shOut; ED.blk = snap.blk; [0, 1].forEach(function (i) { var k = i + "|" + url(i); if (snap.adj[i]) ADJ[k] = snap.adj[i]; else delete ADJ[k]; }); }
      else { try { localStorage.setItem(ADJ_KEY, JSON.stringify(ADJ)); } catch (e) { /* sem espaço */ } }
      ED.ver++; rpUpdate(); document.removeEventListener("keydown", key, true); window.removeEventListener("resize", layout); clearTimeout(hq); clearTimeout(rec); cancelAnimationFrame(raf); ov.remove(); EP = false; later();
    }
    function key(e) {
      if (e.key === "Escape") { e.stopPropagation(); close(false); return; }
      var kk = (e.key || "").toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        if (kk === "z" && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); undo(); }
        else if (kk === "y" || (kk === "z" && e.shiftKey)) { e.preventDefault(); e.stopPropagation(); redo(); }
      }
    }
    document.addEventListener("keydown", key, true); window.addEventListener("resize", layout);
    x.onclick = no.onclick = function () { close(false); }; yes.onclick = function () { close(true); };
    layout(); syncAll(); paintNow(2); hist = [stNow()]; hi = 0; updUR();
  }
  Array.prototype.forEach.call(document.querySelectorAll(".hct-edbtn"), function (b) { b.onclick = openEd; });

  apply(); setTimeout(reset, 300);
})();
