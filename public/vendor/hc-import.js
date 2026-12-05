/* Hatcharts — fonte de dados dos saves (card e mapa): ListenBrainz (token).
   Lê as escutas direto da API, que já pode trazer a duração, e guarda no cache do navegador, mês a mês.
   Atualizar = revisar o que já está salvo (datas) e puxar de novo só o que falta ou ficou incompleto. */
(function () {
  "use strict";
  var PFX = "hatcharts-import-v1-", TOKEN_PFX = "hatcharts-lb-token-v1-", LAST_LB = "hatcharts-lb-last-user";
  var NMONTHS = 12;   // mês atual + 12 anteriores
  var DATA_V = 2;     // v2: guarda o álbum e a capa que o ListenBrainz manda em cada escuta, e 1000 músicas por mês (antes 400)
  var TRK_MAX = 1000;
  var LB = "https://api.listenbrainz.org/1";
  var MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function kp(u) { return encodeURIComponent(String(u || "").trim().toLowerCase()); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { /* sem storage */ } }

  /* ---------- armazenamento ---------- */
  function load(user) { try { var r = lsGet(PFX + kp(user)); return r ? JSON.parse(r) : null; } catch (e) { return null; } }
  function store(user, s) { return lsSet(PFX + kp(user), JSON.stringify(s)); }
  function has(user) { var s = load(user); return !!(s && s.months && Object.keys(s.months).length); }
  function forget(user) { lsDel(PFX + kp(user)); lsDel(TOKEN_PFX + kp(user)); diskDel(user); }

  /* ---------- cópia em disco (cache/stores/ no servidor) ----------
     O navegador pode perder o localStorage (outra porta ou endereço, limpeza de dados, pouco espaço). Cada save vai também pro disco
     e volta sozinho se sumir daqui. Sem servidor (ou se falhar), tudo segue só no navegador como antes. */
  var diskTimers = {};
  function diskPut(user, s) {
    clearTimeout(diskTimers[user]);
    diskTimers[user] = setTimeout(function () {
      try { fetch("/store", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user: user, data: s }) }).catch(function () {}); } catch (e) { /* ok */ }
    }, 800);
  }
  function diskDel(user) {
    clearTimeout(diskTimers[user]);
    try { fetch("/store?user=" + encodeURIComponent(user), { method: "DELETE" }).catch(function () {}); } catch (e) { /* ok */ }
  }
  (async function boot() {
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {}); } catch (e) { /* ok */ }
    try {
      var r = await fetch("/store"); if (!r.ok) return;
      var j = await r.json(), users = (j && j.users) || {}, restored = [];
      Object.keys(users).forEach(function (n) {
        var d = users[n], nick = (d && d.user) || n;
        if (d && d.months && !has(nick) && store(nick, d)) restored.push(nick);
      });
      if (!restored.length) return;
      var SK = "lastmonth-slots-v1", arr = [];
      try { arr = JSON.parse(lsGet(SK)) || []; } catch (e) { arr = []; }
      arr = [0, 1, 2, 3].map(function (i) { return arr[i] && arr[i].nick ? arr[i] : null; });
      restored.forEach(function (nick) {
        if (arr.some(function (x) { return x && x.nick.toLowerCase() === nick.toLowerCase(); })) return;
        var i = arr.findIndex(function (x) { return !x; }); if (i >= 0) arr[i] = { nick: nick, total: 0, at: Date.now() };
      });
      lsSet(SK, JSON.stringify(arr));
      if (!sessionStorage.getItem("hc-restored")) { sessionStorage.setItem("hc-restored", "1"); location.reload(); }
    } catch (e) { /* sem servidor: segue só com o navegador */ }
  })();

  function monthList(n) {
    var d = new Date(), out = [];
    for (var b = 0; b <= n; b++) {
      var x = new Date(d.getFullYear(), d.getMonth() - b, 1);
      out.push({ key: x.getFullYear() + "-" + pad(x.getMonth() + 1), y: x.getFullYear(), m: x.getMonth(), start: x.getTime(), end: new Date(x.getFullYear(), x.getMonth() + 1, 1).getTime() });
    }
    return out;   // do mês atual pro mais antigo
  }
  // Revisão do que já está salvo: "ok" = salvo depois do mês acabar (definitivo); "parcial" = salvo com o mês em andamento;
  // "falta" = nunca salvo. Só o que não está "ok" precisa ser puxado de novo.
  function review(user) {
    var s = load(user);
    return monthList(NMONTHS).map(function (mo) {
      var e = s && s.months && s.months[mo.key];
      var state = !e ? "falta" : (e.v !== DATA_V ? "antigo" : (e.saved >= mo.end ? "ok" : "parcial"));
      return { key: mo.key, y: mo.y, m: mo.m, start: mo.start, end: mo.end, state: state, saved: e ? e.saved : 0, sc: e ? e.sc : 0 };
    });
  }
  function needKeys(user) { return review(user).filter(function (r) { return r.state !== "ok"; }).map(function (r) { return r.key; }); }
  function info(user) {
    var s = load(user); if (!s || !s.months) return null;
    var total = 0; Object.keys(s.months).forEach(function (k) { total += Number(s.months[k].sc) || 0; });
    return { src: s.src || "", updated: s.updated || 0, total: total };
  }

  // trk: [artista, nome, plays, ms, índice na tabela alb]; alb: [[álbum, caa_id, caa_release_mbid]]
  function finishMonth(art, trk, sc, saved, alb) {
    art.sort(function (a, b) { return b[1] - a[1]; });
    trk.sort(function (a, b) { return b[2] - a[2]; });
    return { v: DATA_V, saved: saved, sc: sc, art: art.slice(0, 800), trk: trk.slice(0, TRK_MAX), alb: alb || [] };
  }
  // months: { "YYYY-MM": { saved, sc, art:[[nome,plays]], trk:[[artista,nome,plays,ms]] } }
  function merge(user, src, months) {
    var s = load(user) || { v: 1, user: user, months: {} };
    s.src = src; s.updated = Date.now(); s.user = user;
    Object.keys(months).forEach(function (k) { s.months[k] = months[k]; });
    var ok = store(user, s);
    if (ok) diskPut(user, s);
    // o card relê só os meses que mudaram (antes apagava todos, e por isso os minutos "resetavam")
    if (ok && window.lmCard && window.lmCard.forgetUser) { try { window.lmCard.forgetUser(user, Object.keys(months)); } catch (e) { /* ok */ } }
    return ok;
  }

  /* ---------- leitura pro card/mapa (mesmo formato do /lastfm-top) ---------- */
  function resp(obj) { return { ok: true, status: 200, json: function () { return Promise.resolve(obj); } }; }
  function keysFor(p, s) {
    var all = Object.keys(s.months).sort().reverse();
    var from = p.get("from"), to = p.get("to");
    if (from && to) return all.filter(function (k) { return k >= from.slice(0, 7) && k <= to.slice(0, 7); });
    var n = { overall: 99, "12month": 12, "6month": 6, "3month": 3, "1month": 1, "7day": 1 }[p.get("period") || "overall"] || 99;
    var cur = monthList(Math.min(n, 99) - 1).map(function (m) { return m.key; });   // os n meses mais recentes, contando o atual
    return n === 99 ? all : all.filter(function (k) { return cur.indexOf(k) >= 0; });
  }
  // Devolve null se não há dados importados desse usuário (aí o app segue o caminho antigo).
  function top(qs) {
    var p = new URLSearchParams(qs), user = p.get("user"), s = load(user);
    if (!s || !s.months || !Object.keys(s.months).length) return null;
    var kind = p.get("type") === "tracks" ? "tracks" : "artists", page = parseInt(p.get("page"), 10) || 1;
    if (page > 1) return resp({ rows: [], more: false, note: "" });
    var acc = {}, rows = [];
    keysFor(p, s).forEach(function (k) {
      var mo = s.months[k];
      (kind === "tracks" ? mo.trk : mo.art).forEach(function (x) {
        var name = kind === "tracks" ? x[1] : x[0], artist = kind === "tracks" ? x[0] : "", plays = kind === "tracks" ? x[2] : x[1], ms = kind === "tracks" ? (x[3] || 0) : 0;
        var id = (artist + "\u0001" + name).toLowerCase(), e = acc[id];
        if (!e) { e = acc[id] = { name: name, plays: 0 }; if (kind === "tracks") { e.artist = artist; e.ms = 0; } rows.push(e); }
        e.plays += plays; if (ms > e.ms) e.ms = ms;
      });
    });
    rows.sort(function (a, b) { return b.plays - a.plays; });
    if (kind !== "tracks") rows.forEach(function (r) { delete r.ms; });
    return resp({ rows: rows, more: false, note: rows.length ? "" : "empty" });
  }

  /* ---------- ListenBrainz ---------- */
  async function lbFetch(path, token) {
    var h = token ? { Authorization: "Token " + token } : {}, last;
    for (var a = 0; a < 4; a++) {
      try { last = await fetch(LB + path, { headers: h }); }
      catch (e) { throw new Error("Não consegui falar com o ListenBrainz. Confira a internet e tente de novo."); }
      if (last.status === 429) { await sleep(3000 * (a + 1)); continue; }
      return last;
    }
    return last;
  }
  async function lbValidate(token) {
    var r = await lbFetch("/validate-token", token), j = await r.json().catch(function () { return {}; });
    return j && j.valid ? String(j.user_name || "") : "";
  }
  // Puxa as escutas de trás pra frente (da mais nova até o início do mês mais antigo que precisa) e agrupa por mês.
  async function lbPull(user, token, keys, onProg) {
    var need = {}, got = {}; keys.forEach(function (k) { need[k] = 1; });
    var months = monthList(NMONTHS).filter(function (m) { return need[m.key]; });
    if (!months.length) return { months: {}, listens: 0, withMs: 0 };
    var startTs = Math.floor(Math.min.apply(null, months.map(function (m) { return m.start; })) / 1000);
    months.forEach(function (m) { got[m.key] = { sc: 0, art: {}, trk: {} }; });
    var maxTs = 0, pages = 0, listens = 0, withMs = 0;
    for (;;) {
      var r = await lbFetch("/user/" + encodeURIComponent(user) + "/listens?count=1000" + (maxTs ? "&max_ts=" + maxTs : ""), token);
      if (r.status === 404) throw new Error("O ListenBrainz não achou o usuário \"" + user + "\".");
      if (r.status === 401) throw new Error("O ListenBrainz recusou o token.");
      if (!r.ok) throw new Error("O ListenBrainz respondeu " + r.status + ". Tente de novo em instantes.");
      var j = await r.json(), ls = (j.payload && j.payload.listens) || [];
      if (!ls.length) break;
      ls.forEach(function (l) {
        var ts = l.listened_at, tm = l.track_metadata || {};
        if (!ts || ts < startTs || !tm.artist_name || !tm.track_name) return;
        var d = new Date(ts * 1000), g = got[d.getFullYear() + "-" + pad(d.getMonth() + 1)];
        if (!g) return;
        var inf = tm.additional_info || {}, ms = Number(inf.duration_ms) || (Number(inf.duration) ? Number(inf.duration) * 1000 : 0);
        if (ms < 10000 || ms > 3600000) ms = 0;
        var an = tm.artist_name, id = (an + "\u0001" + tm.track_name).toLowerCase();
        g.sc++; listens++; if (ms) withMs++;
        g.art[an] = (g.art[an] || 0) + 1;
        var t = g.trk[id] || (g.trk[id] = { a: an, n: tm.track_name, c: 0, ms: 0, al: {} });
        t.c++; if (ms > t.ms) t.ms = ms;
        var mp = tm.mbid_mapping || {}, alName = String(tm.release_name || "").trim();
        if (alName) {   // álbum que o próprio app de scrobble mandou; a capa vem do mapeamento do ListenBrainz (Cover Art Archive)
          var ak = alName + "\u0002" + (mp.caa_id || 0) + "\u0002" + (mp.caa_release_mbid || "");
          t.al[ak] = (t.al[ak] || 0) + 1;
        }
      });
      pages++; if (onProg) onProg(listens, pages);
      var oldest = ls[ls.length - 1].listened_at;
      if (!oldest || oldest <= startTs || (maxTs && oldest >= maxTs)) break;
      maxTs = oldest;
      await sleep(120);
    }
    var out = {}, now = Date.now();
    Object.keys(got).forEach(function (k) {
      var g = got[k];
      var table = [], seen = {};
      out[k] = finishMonth(Object.keys(g.art).map(function (n) { return [n, g.art[n]]; }),
        Object.keys(g.trk).map(function (i) {
          var t = g.trk[i], best = "", bn = 0, idx = -1;
          Object.keys(t.al).forEach(function (ak) { if (t.al[ak] > bn) { bn = t.al[ak]; best = ak; } });
          if (best) {
            if (seen[best] === undefined) { var p = best.split("\u0002"); seen[best] = table.length; table.push([p[0], Number(p[1]) || 0, p[2] || ""]); }
            idx = seen[best];
          }
          return idx < 0 ? [t.a, t.n, t.c, t.ms] : [t.a, t.n, t.c, t.ms, idx];
        }), g.sc, now, table);
    });
    return { months: out, listens: listens, withMs: withMs };
  }

  // Só o token: descobre o usuário, puxa os meses e devolve o nome (o save fica no nome dele).
  async function connectToken(token, onProg) {
    token = String(token || "").trim();
    var user = await lbValidate(token);
    if (!user) throw new Error("O ListenBrainz disse que esse token não vale. Copie de novo em listenbrainz.org/settings.");
    var keys = has(user) ? needKeys(user) : monthList(NMONTHS).map(function (m) { return m.key; });
    if (onProg) onProg("Token de " + user + " ok. Puxando as escutas…");
    var res = await lbPull(user, token, keys, function (n) { if (onProg) onProg("Puxando as escutas de " + user + "… " + fmtN(n)); });
    if (!res.listens && !has(user)) throw new Error("Não veio nenhuma escuta de " + user + " nos últimos 12 meses. O ListenBrainz só tem o que foi escroblado nele.");
    if (!merge(user, "lb", res.months)) throw new Error("O navegador não tem espaço pra guardar. Apague um save ou limpe dados do site.");
    lsSet(TOKEN_PFX + kp(user), token); lsSet(LAST_LB, user);
    return user;
  }

  // Só o nome de usuário: as escutas do ListenBrainz são públicas, então não precisa de token.
  // Se esse usuário já tinha um token guardado neste navegador (save antigo), ele continua sendo usado.
  async function connectUser(user, onProg) {
    user = String(user || "").trim();
    if (user.length < 2) throw new Error("Escreva o nome de usuário do ListenBrainz.");
    var token = lsGet(TOKEN_PFX + kp(user)) || "";
    var keys = has(user) ? needKeys(user) : monthList(NMONTHS).map(function (m) { return m.key; });
    if (onProg) onProg("Puxando as escutas de " + user + "…");
    var res = await lbPull(user, token, keys, function (n) { if (onProg) onProg("Puxando as escutas de " + user + "… " + fmtN(n)); });
    if (!res.listens && !has(user)) throw new Error("Não veio nenhuma escuta de " + user + " nos últimos 12 meses. O ListenBrainz só tem o que foi escroblado nele.");
    if (!merge(user, "lb", res.months)) throw new Error("O navegador não tem espaço pra guardar. Apague um save ou limpe dados do site.");
    lsSet(LAST_LB, user);
    return user;
  }

  /* ---------- janela de conexão ---------- */
  var css = false;
  function injectCss() {
    if (css) return; css = true;
    var st = document.createElement("style");
    st.textContent = ".hci-ov{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.62);display:flex;align-items:center;justify-content:center;padding:16px;font:14px/1.45 system-ui,sans-serif}" +
      ".hci-box{width:520px;max-width:100%;max-height:92vh;overflow:auto;background:#14171f;color:#e8ebf3;border-radius:16px;padding:20px;box-shadow:0 20px 60px rgba(0,0,0,.5);display:flex;flex-direction:column;gap:10px}" +
      ".hci-box h3{margin:0;font-size:17px}.hci-dim{color:#a8afc4}.hci-box a{color:#7db4ff}" +
      ".hci-tabs{display:flex;gap:6px}.hci-tabs button{flex:1;padding:8px;border:0;border-radius:10px;background:#262b3a;color:#e8ebf3;font:inherit;font-weight:600;cursor:pointer}.hci-tabs button.on{background:#ff5a5f;color:#fff}" +
      ".hci-box input[type=text],.hci-box textarea{padding:10px 12px;border-radius:10px;border:1px solid #2c3242;background:#0d1017;color:#e8ebf3;font:inherit;width:100%;box-sizing:border-box}" +
      ".hci-box textarea{height:84px;resize:vertical;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px}" +
      ".hci-row{display:flex;gap:8px;flex-wrap:wrap}.hci-btn{padding:10px 14px;border:0;border-radius:10px;background:#262b3a;color:#e8ebf3;font:inherit;cursor:pointer}.hci-btn.main{background:#ff5a5f;color:#fff;font-weight:700;flex:1}.hci-btn:disabled{opacity:.5;cursor:default}" +
      ".hci-msg{min-height:20px;font-weight:600}.hci-rev{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:6px}" +
      ".hci-m{padding:6px 8px;border-radius:8px;background:#0d1017;border:1px solid #2c3242;font-size:12px}.hci-m b{display:block;font-size:13px}.hci-m.ok{border-color:#2f7a4b}.hci-m.parcial,.hci-m.antigo{border-color:#b8892b}.hci-m.falta{border-color:#8a3a3f}" +
      ".hci-steps{margin:0;padding-left:18px}.hci-steps li{margin:2px 0}";
    document.head.appendChild(st);
  }
  function el(tag, props, kids) {
    var e = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) { if (k === "text") e.textContent = props[k]; else if (k === "html") e.innerHTML = props[k]; else if (k.slice(0, 2) === "on") e[k] = props[k]; else e.setAttribute(k, props[k]); });
    (kids || []).forEach(function (c) { if (c) e.appendChild(c); });
    return e;
  }
  function fmtN(n) { return Number(n || 0).toLocaleString("pt-BR"); }
  function fmtD(t) { var d = new Date(t); return pad(d.getDate()) + "/" + pad(d.getMonth() + 1); }
  function copyText(t) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).catch(function () { return legacyCopy(t); });
    return Promise.resolve(legacyCopy(t));
  }
  function legacyCopy(t) { var ta = document.createElement("textarea"); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); } catch (e) { /* ok */ } ta.remove(); }

  var HCI = { defaults: {} };
  // opts: { nick, onImported(nick) }
  HCI.openModal = function (opts) {
    opts = Object.assign({}, HCI.defaults, opts || {});
    if (document.getElementById("hci-modal")) return;
    injectCss();
    var ov = el("div", { id: "hci-modal", class: "hci-ov" }), box = el("div", { class: "hci-box" });
    ov.appendChild(box); document.body.appendChild(ov);
    var close = function () { ov.remove(); };
    ov.addEventListener("mousedown", function (e) { if (e.target === ov) close(); });
    var busy = false;

    function msg(box2, t, err) { box2.textContent = t || ""; box2.style.color = err ? "#ff7a7f" : "#7be0a0"; }
    function reviewGrid(nick) {
      var rv = review(nick), g = el("div", { class: "hci-rev" });
      rv.forEach(function (r) {
        var lbl = r.state === "ok" ? "ok · " + fmtN(r.sc) : r.state === "parcial" ? "refazer · salvo " + fmtD(r.saved) : r.state === "antigo" ? "refazer · álbuns novos" : "falta";
        g.appendChild(el("div", { class: "hci-m " + r.state }, [el("b", { text: MES[r.m] + "/" + r.y }), el("span", { class: "hci-dim", text: lbl })]));
      });
      return g;
    }
    function done(nick) { close(); if (opts.onImported) opts.onImported(nick); }

    function render() {
      box.innerHTML = "";
      box.appendChild(el("h3", { text: opts.nick ? "Atualizar " + opts.nick : "Conectar o ListenBrainz" }));
      if (opts.nick) {
        box.appendChild(el("div", { class: "hci-dim", text: "O que já está salvo (últimos 12 meses). Só o que está em “refazer” ou “falta” é puxado de novo:" }));
        box.appendChild(reviewGrid(opts.nick));
      }
      lbPane();
      var foot = el("div", { class: "hci-row" });
      foot.appendChild(el("button", { type: "button", class: "hci-btn", text: "Fechar", onclick: function () { if (!busy) close(); } }));
      box.appendChild(foot);
    }

    function lbPane() {
      var savedUser = opts.nick || lsGet(LAST_LB) || "";
      var tokIn = el("input", { type: "text", autocomplete: "off", spellcheck: "false", placeholder: "token do ListenBrainz", value: savedUser ? (lsGet(TOKEN_PFX + kp(savedUser)) || "") : "" });
      var userIn = el("input", { type: "text", autocomplete: "off", spellcheck: "false", placeholder: "usuário do ListenBrainz (o token já descobre sozinho)", value: savedUser });
      var out = el("div", { class: "hci-msg" });
      var go = el("button", { type: "button", class: "hci-btn main", text: opts.nick ? "Atualizar agora" : "Conectar e puxar" });
      box.appendChild(el("div", { class: "hci-dim", html: "Pegue o token em <a href=\"https://listenbrainz.org/settings/\" target=\"_blank\" rel=\"noopener\">listenbrainz.org/settings</a>. Ele fica só neste navegador. As escutas vêm direto da API, com a duração quando o app que escrobla enviou." }));
      box.appendChild(tokIn); box.appendChild(userIn); box.appendChild(out);
      box.appendChild(el("div", { class: "hci-row" }, [go]));
      go.onclick = async function () {
        if (busy) return;
        var token = tokIn.value.trim(), user = userIn.value.trim();
        busy = true; go.disabled = true;
        try {
          if (token) {
            msg(out, "Conferindo o token…", false);
            var name = await lbValidate(token);
            if (!name) throw new Error("O ListenBrainz disse que esse token não vale. Copie de novo em listenbrainz.org/settings.");
            user = name; userIn.value = name;
          }
          if (!user) throw new Error("Coloque o token ou o usuário do ListenBrainz.");
          var keys = has(user) ? needKeys(user) : monthList(NMONTHS).map(function (m) { return m.key; });
          msg(out, "Puxando as escutas de " + user + "…", false);
          var res = await lbPull(user, token, keys, function (n, p) { msg(out, "Puxando as escutas de " + user + "… " + fmtN(n) + " (página " + p + ")", false); });
          if (!res.listens) throw new Error("Não veio nenhuma escuta de " + user + " nos últimos 12 meses. O ListenBrainz só tem o que foi escroblado nele.");
          if (!merge(user, "lb", res.months)) throw new Error("O navegador não tem espaço pra guardar. Apague um save ou limpe dados do site.");
          if (token) lsSet(TOKEN_PFX + kp(user), token);
          lsSet(LAST_LB, user);
          msg(out, "Pronto: " + fmtN(res.listens) + " escutas, " + Math.round(100 * res.withMs / res.listens) + "% já com duração.", false);
          setTimeout(function () { done(user); }, 900);
        } catch (e) { msg(out, e.message, true); busy = false; go.disabled = false; }
      };
    }

    render();
  };

  // Todas as músicas de todos os meses salvos, somadas: [{ artist, name, count }], mais ouvidas primeiro.
  // Cada linha traz também o álbum que o ListenBrainz informou (o mais frequente entre os meses): album, caaId, caaMbid.
  HCI.allTracks = function (user) {
    var st = load(user), acc = {}, rows = [];
    if (!st || !st.months) return rows;
    Object.keys(st.months).forEach(function (k) {
      var mo = st.months[k], tb = mo.alb || [];
      (mo.trk || []).forEach(function (x) {
        var id = (x[0] + "\u0001" + x[1]).toLowerCase(), e = acc[id];
        if (!e) { e = acc[id] = { artist: x[0], name: x[1], count: 0, _al: {} }; rows.push(e); }
        e.count += x[2];
        var a = x[4] != null ? tb[x[4]] : null;
        if (a && a[0]) { var ak = a.join("\u0002"); e._al[ak] = (e._al[ak] || 0) + x[2]; }
      });
    });
    rows.forEach(function (e) {
      var best = "", bn = 0;
      Object.keys(e._al).forEach(function (ak) { if (e._al[ak] > bn) { bn = e._al[ak]; best = ak; } });
      if (best) { var p = best.split("\u0002"); e.album = p[0]; e.caaId = Number(p[1]) || 0; e.caaMbid = p[2] || ""; }
      delete e._al;
    });
    rows.sort(function (a, b) { return b.count - a.count; });
    return rows;
  };
  // Pré-carrega no servidor (cache em disco) álbum, capa e trecho das 3 músicas mais ouvidas de cada mês, do mês atual pro mais antigo,
  // uma por vez e de fundo. Quem já foi aquecida nas últimas 5 h pula (o endereço do trecho do Deezer vence em ~6 h).
  var warming = "";
  HCI.warmTracks = async function (user) {
    var s = load(user); if (!s || !s.months || warming === kp(user)) return;
    warming = kp(user);
    var WK = "hatcharts-warm-v1", done = {};
    try { done = JSON.parse(lsGet(WK)) || {}; } catch (e) { done = {}; }
    try {
      var keys = Object.keys(s.months).sort().reverse();
      for (var i = 0; i < keys.length; i++) {
        var trk = (s.months[keys[i]].trk || []).slice(0, 3);
        for (var j = 0; j < trk.length; j++) {
          var id = (trk[j][0] + "\u0001" + trk[j][1]).toLowerCase();
          if (done[id] && Date.now() - done[id] < 5 * 3600 * 1000) continue;
          try {
            var r = await fetch("/track-info?artist=" + encodeURIComponent(trk[j][0]) + "&track=" + encodeURIComponent(trk[j][1]) + "&preview=1&bg=1");
            if (r.ok) { done[id] = Date.now(); lsSet(WK, JSON.stringify(done)); }
          } catch (e) { /* tenta na próxima abertura */ }
          await sleep(350);
        }
      }
    } finally { warming = ""; }
  };
  HCI.connectToken = connectToken; HCI.connectUser = connectUser; HCI.has = has; HCI.top = top; HCI.info = info; HCI.review = review; HCI.forget = forget;
  HCI._t = { lbPull: lbPull, merge: merge, load: load, monthList: monthList };
  window.HCI = HCI;
})();
