/* Hatcharts — versão celular (v196): só comportamento. O visual está em hc-mobile.css.
   Liga com <html class="hc-m"> (o <head> decide). Em celular de verdade a classe vem sozinha; no computador, pelo botão
   "Versão celular" da tela de saves (guarda hc-m-force no navegador) ou por ?m=1 / ?m=0 no endereço. */
(function () {
  "use strict";
  var H = document.documentElement;
  var on = H.classList.contains("hc-m"), sim = H.classList.contains("hc-m-sim");
  var KEY_FORCE = "hc-m-force", KEY_SHEET = "hc-m-sheet";
  function $(s, r) { return (r || document).querySelector(s); }
  function mk(tag, cls) { var e = document.createElement(tag); if (cls) e.className = cls; return e; }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* sem storage */ } }

  /* ---------- botão da tela de saves + saída da moldura ---------- */
  function setForce(v) { lsSet(KEY_FORCE, v ? "1" : "0"); location.reload(); }
  /* (o botão da tela de saves agora é só um link pro mapa: não liga mais o modo celular) */
  if (on && sim) {
    var ex = mk("button", "hc-m-exit"); ex.type = "button"; ex.textContent = "✕ Sair do modo celular";
    ex.addEventListener("click", function () { setForce(false); });
    H.appendChild(ex);   // fora do <body> (que vira a "tela" da moldura)
  }

  /* ---------- invólucros do card (sempre existem; só mexem no layout no modo celular) ---------- */
  var card = $(".card-container"), col = $(".card-column");
  if (card && col && !card.closest(".hc-fit")) {
    var fit = mk("div", "hc-fit"), inn = mk("div", "hc-fit-in");
    card.parentNode.insertBefore(fit, card); fit.appendChild(inn); inn.appendChild(card);
  }
  if (!on) return;

  var pw = $(".page-wrapper"), panel = $("#control-panel"), stage = $("#video-stage");
  var raf = 0;
  var lastVar = {};
  function setVar(name, val) { if (lastVar[name] === val) return; lastVar[name] = val; H.style.setProperty(name, val); }   // só escreve a variável CSS se mudou (evita refazer o layout à toa e tremer)
  function later(fn) { return function () { if (raf) return; raf = requestAnimationFrame(function () { raf = 0; fn(); }); }; }

  /* ---------- prévia do card: encolhe pra caber na área que sobra ---------- */
  function fitCard() {
    var c = $(".card-container"), hdr = $(".top-search-row");
    if (!col || !c || col.classList.contains("is-video")) return;
    var cw = col.clientWidth, ch = col.clientHeight - (hdr ? hdr.offsetHeight : 0), nh = c.offsetHeight;
    if (!nh || cw < 80 || ch < 60) return;
    var s = Math.max(0.12, Math.min((cw - 20) / 420, (ch - 18) / nh, 1));
    setVar("--hc-fit-s", s.toFixed(4));
    setVar("--hc-fit-w", Math.round(420 * s) + "px");
    setVar("--hc-fit-h", Math.round(nh * s) + "px");
  }

  /* ---------- prévia do vídeo/animado: o quadro cabe na área, com os botões ao lado ---------- */
  function fitVideo() {
    if (!stage || !col || !col.classList.contains("is-video")) return;
    var cv = stage.querySelector("canvas.hcs-prev-embed"); if (!cv || !cv.width) return;
    var rail = stage.querySelector(".hcs-rail"), st = stage.querySelector(".hcs-stage");
    var w = stage.clientWidth - 20, h = stage.clientHeight - 16;
    var rw = rail ? rail.offsetWidth + 8 : 0, ratio = cv.height / cv.width;
    if (w < 60 || h < 60) return;
    var cwid = Math.max(40, Math.min(w - rw, h / ratio)), chei = cwid * ratio;
    var vw = Math.round(cwid) + "px", vh = Math.round(chei) + "px", sh = Math.round(Math.min(h, chei)) + "px";
    if (cv.style.getPropertyValue("width") !== vw) cv.style.setProperty("width", vw, "important");
    if (cv.style.getPropertyValue("height") !== vh) cv.style.setProperty("height", vh, "important");
    if (st && st.style.getPropertyValue("height") !== sh) st.style.setProperty("height", sh);
  }
  var refit = later(function () { fitCard(); fitVideo(); });
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(refit);
    if (col) ro.observe(col);
    var c0 = $(".card-container"); if (c0) ro.observe(c0);
    if (stage) ro.observe(stage);
  }
  if (col) new MutationObserver(refit).observe(col, { attributes: true, attributeFilter: ["class"] });
  if (stage) new MutationObserver(refit).observe(stage, { childList: true, subtree: true, attributes: true, attributeFilter: ["width", "height"] });

  /* ---------- folha de baixo: 3 alturas (baixa / média / alta), arrasta ou toca na alça ---------- */
  var handle = null, sheetState = lsGet(KEY_SHEET);
  if (["low", "mid", "high"].indexOf(sheetState) < 0) sheetState = "mid";
  function contentH() {
    var cs = pw ? getComputedStyle(pw) : null;
    return (pw ? pw.clientHeight : window.innerHeight) - (cs ? parseFloat(cs.paddingTop) || 0 : 0);
  }
  function navH() { var n = panel && $(".mode-switch", panel); return n ? n.offsetHeight : 64; }
  function sheetPx(st) {
    var t = contentH(), low = Math.min(t * 0.5, navH() + 24 + 150);
    if (st === "low") return Math.round(low);
    if (st === "high") return Math.round(Math.max(low + 60, t * 0.72));
    return Math.round(Math.max(low + 40, t * 0.52));
  }
  function applySheet() { setVar("--hc-sheet-h", sheetPx(sheetState) + "px"); refit(); }
  if (panel) {
    handle = mk("div", "hc-m-handle"); handle.setAttribute("role", "button"); handle.setAttribute("aria-label", "Ajustar a altura do painel");
    panel.insertBefore(handle, panel.firstChild);
    var d = null;
    handle.addEventListener("pointerdown", function (e) {
      d = { y: e.clientY, h: panel.offsetHeight, moved: false };
      try { handle.setPointerCapture(e.pointerId); } catch (x) { /* ok */ }
      H.classList.add("hc-m-drag");
    });
    handle.addEventListener("pointermove", function (e) {
      if (!d) return;
      var dy = e.clientY - d.y; if (Math.abs(dy) > 5) d.moved = true;
      if (!d.moved) return;
      var lo = sheetPx("low"), hi = sheetPx("high"), h = Math.max(lo, Math.min(hi, d.h - dy));
      setVar("--hc-sheet-h", Math.round(h) + "px"); refit();
    });
    function end() {
      if (!d) return; var was = d; d = null; H.classList.remove("hc-m-drag");
      if (!was.moved) { sheetState = sheetState === "mid" ? "high" : sheetState === "high" ? "low" : "mid"; }
      else {
        var cur = panel.offsetHeight, best = "mid", bd = 1e9;
        ["low", "mid", "high"].forEach(function (s) { var dd = Math.abs(sheetPx(s) - cur); if (dd < bd) { bd = dd; best = s; } });
        sheetState = best;
      }
      lsSet(KEY_SHEET, sheetState); applySheet();
    }
    handle.addEventListener("pointerup", end); handle.addEventListener("pointercancel", end);
  }

  /* ---------- tamanho da tela (barra do navegador, teclado, giro) ---------- */
  var baseH = 0, baseW = 0;
  function onViewport() {
    var vv = window.visualViewport, h = vv ? vv.height : window.innerHeight, w = vv ? vv.width : window.innerWidth;
    if (!sim) {
      // Altura REAL visível (sem a barra do navegador nem o teclado). O CSS já usa 100dvh; isto afina no iOS e com teclado.
      setVar("--hc-h", Math.round(h) + "px");
      setVar("--hc-top", Math.round(vv ? vv.offsetTop : 0) + "px");
    }
    if (Math.abs(w - baseW) > 60) { baseW = w; baseH = 0; }   // girou o aparelho
    baseH = Math.max(baseH, h);
    var a = document.activeElement, typing = !!a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && !/^(range|color|checkbox|radio|button|file)$/i.test(a.type || "");
    H.classList.toggle("hc-m-kb", !sim && typing && baseH - h > 150);
    applySheet();
  }
  var onVP = later(onViewport);
  window.addEventListener("resize", onVP);
  window.addEventListener("orientationchange", function () { setTimeout(onVP, 250); });
  if (window.visualViewport) { window.visualViewport.addEventListener("resize", onVP); window.visualViewport.addEventListener("scroll", onVP); }
  document.addEventListener("focusin", function () { setTimeout(onVP, 350); });
  document.addEventListener("focusout", function () { setTimeout(onVP, 350); });
  // o iOS rola a página sozinho ao abrir o teclado: volta pro topo
  window.addEventListener("scroll", function () { if (window.scrollY || window.scrollX) window.scrollTo(0, 0); }, { passive: true });
  onViewport();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(refit);
  window.addEventListener("load", refit);

  /* ---------- cor da barra do navegador acompanha o tema ---------- */
  var meta = $('meta[name="theme-color"]');
  function syncTheme() {
    if (!meta) return;
    var cs = getComputedStyle(H), intro = document.body.classList.contains("lm-state--intro");
    var v = (cs.getPropertyValue(intro ? "--color-destaque" : "--color-fundo") || "").trim();
    if (/^\d+\s*,\s*\d+\s*,\s*\d+$/.test(v)) meta.setAttribute("content", "rgb(" + v + ")");
  }
  new MutationObserver(syncTheme).observe(H, { attributes: true, attributeFilter: ["style"] });
  new MutationObserver(syncTheme).observe(document.body, { attributes: true, attributeFilter: ["class", "style"] });
  syncTheme();

  /* ---------- arrastar a foto do banner com o dedo (o app original só entende mouse) ---------- */
  var bn = $(".banner-container");
  if (bn) {
    var tdrag = false;
    function fire(target, type, t) {
      target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window, clientX: t.clientX, clientY: t.clientY, button: 0 }));
    }
    bn.addEventListener("touchstart", function (e) { if (e.touches.length !== 1) return; tdrag = true; fire(bn, "mousedown", e.touches[0]); }, { passive: true });
    bn.addEventListener("touchmove", function (e) { if (!tdrag || e.touches.length !== 1) return; e.preventDefault(); fire(window, "mousemove", e.touches[0]); }, { passive: false });
    function tend(e) { if (!tdrag) return; tdrag = false; var t = (e.changedTouches && e.changedTouches[0]) || { clientX: 0, clientY: 0 }; fire(window, "mouseup", t); }
    bn.addEventListener("touchend", tend); bn.addEventListener("touchcancel", tend);
  }
})();
