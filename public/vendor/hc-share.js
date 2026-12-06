/* Hatcharts — vídeo de compartilhar música ou álbum, com o disco girando.
   Painel com 3 abas: Música, Templates e Cores (6 modelos: Disco, iPhone, Vinil, Capa, Vinil enquadrado, Capa enquadrada). Os botões Prévia / Gravar / Som e a duração ficam numa coluna à esquerda do vídeo.
   O desenho é animado (o disco desliza pra fora da capa e gira) e leva um trecho da música (preview do Deezer, até 30 s),
   gravado junto na qualidade máxima (1080 de largura). Sai em MP4 quando o navegador sabe gravar MP4, senão em WebM.
   As músicas vêm de todo o histórico salvo; o álbum e a capa vêm do que o ListenBrainz guardou em cada escuta.
   Tudo é desenhado em canvas no navegador. O servidor só ajuda em duas rotas: /track-info (álbum, capa e trecho pelo Deezer)
   e /audio-preview (entrega o trecho pela mesma origem, senão o navegador não deixa gravar o áudio).
   Uso: HCShare.open({ user, monthName, monthLabel, tracks: [{artist, name, count}], theme: { fundo, destaque, texto } }). */
(function (root) {
  "use strict";
  var W = 1080, H = 1920;   // H acompanha a proporção do card (ver open)
  var D_R = 0.47, D_PEEK = 0.30;   // capa + disco: o disco (raio = 47% do lado da capa, quase a altura dela) fica quase todo dentro da capa e aparece só 30% do lado pela direita, como o vinil saindo do encarte
  var DISC_OUT = -0.2;               // quanto o disco sai de trás da capa (fração do raio): quanto menor, mais junto
  var MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
  var SANS = '"Inter", "Segoe UI", system-ui, -apple-system, Roboto, Helvetica, Arial, sans-serif';
  var BIG_LBL = 180 / 350;             // miolo com a capa do mesmo tamanho do disco do card animado
  var ROT = Math.PI * 2 * 0.45;      // voltas por segundo do disco (≈ 27 rpm, dá pra ver girar sem virar borrão)
  var LOOKUP_MAX = 50;               // quantas faixas (as mais ouvidas, sem álbum no ListenBrainz) são procuradas no Deezer

  /* ---------- utilidades ---------- */
  function mk(w, h) {
    if (root.__HC_MKCANVAS) return root.__HC_MKCANVAS(w, h);   // gancho só pra teste fora do navegador
    var c = document.createElement("canvas"); c.width = w; c.height = h; return c;
  }
  function loadImg(url) {
    if (root.__HC_LOADIMG) return root.__HC_LOADIMG(url);
    return new Promise(function (res) {
      if (!url) return res(null);
      var im = new Image(); im.onload = function () { res(im); }; im.onerror = function () { res(null); }; im.src = url;
    });
  }
  function enc(s) { return encodeURIComponent(s); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function norm(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }
  function slug(s) { return norm(s).replace(/ /g, "-").slice(0, 40) || "card"; }
  function tkey(t) { return norm(t.artist) + "|" + norm(t.name); }
  function mmss(sec) { sec = Math.max(0, Math.floor(sec)); return Math.floor(sec / 60) + ":" + (sec % 60 < 10 ? "0" : "") + (sec % 60); }
  function cleanTitle(t) {
    var c = String(t || "").replace(/\s*[\(\[][^)\]]*(remaster|remasteriz|deluxe|mono|stereo|bonus|version|edit)[^)\]]*[\)\]]\s*$/i, "").replace(/\s+-\s+[^-]*(remaster|remasteriz|mono|stereo)[^-]*$/i, "").trim();
    return c || String(t || "");
  }
  function plural(n, one, many) { return n === 1 ? one : many; }
  function parseTriplet(s, fallback) {
    var p = String(s || "").split(",").map(function (v) { return parseInt(v, 10); });
    return p.length === 3 && p.every(function (v) { return !isNaN(v); }) ? p : fallback;
  }
  function css(rgb, a) { return "rgba(" + Math.round(rgb[0]) + "," + Math.round(rgb[1]) + "," + Math.round(rgb[2]) + "," + (a == null ? 1 : a) + ")"; }
  function hsl(h, s, l) {   // h 0-360, s e l 0-1  →  [r,g,b]
    var c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2, r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
    return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
  }
  function toHue(rgb) {   // [r,g,b] → { h, s, l }
    var r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2, h = 0;
    var s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; }
    return { h: h, s: s, l: l };
  }
  function rrect(x, px, py, w, h, r) {
    x.beginPath(); x.moveTo(px + r, py); x.arcTo(px + w, py, px + w, py + h, r); x.arcTo(px + w, py + h, px, py + h, r);
    x.arcTo(px, py + h, px, py, r); x.arcTo(px, py, px + w, py, r); x.closePath();
  }
  function setLS(x, px) { if ("letterSpacing" in x) x.letterSpacing = px + "px"; }
  function saveBlob(blob, name) {
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }

  /* ---------- arrumar o arquivo gravado ----------
     O MediaRecorder do Chrome grava MP4 "fragmentado": o cabeçalho não tem a duração e o arquivo vem em pedaços de ~3 s. Apps de mensagem e redes
     sociais leem só o primeiro pedaço e mostram o vídeo com 3 segundos. Aqui o MP4 é remontado num MP4 comum (todas as amostras num moov só, com a
     duração certa e o moov na frente); o WebM ganha a duração no cabeçalho. Se algo no arquivo não for o esperado, devolve o original sem mexer. */
  var VF = (function () {
    function u32(b, o) { return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0; }
    function i32(b, o) { return (b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]; }
    function u64(b, o) { return u32(b, o) * 4294967296 + u32(b, o + 4); }
    function w32(n) { return new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]); }
    function cat(list) {
      var n = 0, o = 0, out;
      list.forEach(function (a) { n += a.length; });
      out = new Uint8Array(n); list.forEach(function (a) { out.set(a, o); o += a.length; });
      return out;
    }
    function box(type, parts) {
      var body = cat(parts), out = new Uint8Array(8 + body.length), i;
      out.set(w32(out.length), 0); for (i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
      out.set(body, 8);
      return out;
    }
    function full(type, ver, flags, parts) { return box(type, [new Uint8Array([ver, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255])].concat(parts)); }
    function kids(b, start, end) {   // caixas filhas de uma região
      var out = [], o = start, size, hdr;
      while (o + 8 <= end) {
        size = u32(b, o); hdr = 8;
        if (size === 1) { size = u64(b, o + 8); hdr = 16; } else if (size === 0) size = end - o;
        if (size < hdr || o + size > end) break;
        out.push({ type: String.fromCharCode(b[o + 4], b[o + 5], b[o + 6], b[o + 7]), start: o, body: o + hdr, end: o + size });
        o += size;
      }
      return out;
    }
    function find(list, type) { for (var i = 0; i < list.length; i++) if (list[i].type === type) return list[i]; return null; }

    function defrag(b, trim) {   // trim = segundos do começo a esconder (lista de edição): o pré-aquecimento do codificador, que sai granulado
      trim = trim > 0 ? trim : 0;
      var top = kids(b, 0, b.length), ftyp = find(top, "ftyp"), moov = find(top, "moov"), frags = top.filter(function (x) { return x.type === "moof"; });
      if (!ftyp || !moov || !frags.length) return null;   // já é um MP4 comum (ou não é MP4)
      var mk = kids(b, moov.body, moov.end), mvex = find(mk, "mvex"), mvhd = find(mk, "mvhd");
      if (!mvex || !mvhd) return null;
      var trex = {}, tracks = {};
      kids(b, mvex.body, mvex.end).forEach(function (t) {
        if (t.type === "trex") trex[u32(b, t.body + 4)] = { dur: u32(b, t.body + 12), size: u32(b, t.body + 16), flags: u32(b, t.body + 20) };
      });
      var order = [];   // pedaços de dados na ordem do arquivo original
      frags.forEach(function (mf) {
        var cursor = null;
        kids(b, mf.body, mf.end).forEach(function (tf) {
          if (tf.type !== "traf") return;
          var tk = kids(b, tf.body, tf.end), th = find(tk, "tfhd"), td = find(tk, "tfdt");
          if (!th) return;
          var tfl = u32(b, th.body) & 0xffffff, id = u32(b, th.body + 4), o = th.body + 8, base = mf.start, dd, ds, df, tr, ex = trex[id] || { dur: 0, size: 0, flags: 0 };
          if (tfl & 1) { base = u64(b, o); o += 8; }
          if (tfl & 2) o += 4;
          dd = tfl & 8 ? u32(b, o) : ex.dur; if (tfl & 8) o += 4;
          ds = tfl & 16 ? u32(b, o) : ex.size; if (tfl & 16) o += 4;
          df = tfl & 32 ? u32(b, o) : ex.flags;
          tr = tracks[id] || (tracks[id] = { id: id, samples: [], chunks: [], frags: [], dts0: null });
          var tdv = td ? (b[td.body] === 1 ? u64(b, td.body + 4) : u32(b, td.body + 4)) : null;
          if (tr.dts0 === null) tr.dts0 = tdv || 0;
          tr.frags.push({ t: tdv, i: tr.samples.length });
          if (cursor === null || (tfl & 1)) cursor = base;
          tk.forEach(function (tn) {
            if (tn.type !== "trun") return;
            var fl = u32(b, tn.body) & 0xffffff, ver = b[tn.body], n = u32(b, tn.body + 4), p = tn.body + 8, pos = cursor, fsf = null, i2, s, tot = 0;
            if (fl & 1) { pos = base + i32(b, p); p += 4; }
            if (fl & 4) { fsf = u32(b, p); p += 4; }
            var start = pos;
            for (i2 = 0; i2 < n; i2++) {
              s = { dur: dd, size: ds, flags: df, cts: 0 };
              if (fl & 0x100) { s.dur = u32(b, p); p += 4; }
              if (fl & 0x200) { s.size = u32(b, p); p += 4; }
              if (fl & 0x400) { s.flags = u32(b, p); p += 4; }
              if (fl & 0x800) { s.cts = ver === 1 ? i32(b, p) : u32(b, p); p += 4; }
              if (i2 === 0 && fsf !== null) s.flags = fsf;
              tr.samples.push(s); tot += s.size;
            }
            cursor = start + tot;
            if (start + tot > b.length) throw new Error("fragmento truncado");
            var ch = { tr: tr, src: start, len: tot, n: n, pos: 0 }; tr.chunks.push(ch); order.push(ch);
          });
        });
      });
      var ids = Object.keys(tracks); if (!ids.length) return null;
      var mTs = mvhd.body && (b[mvhd.body] === 1 ? u32(b, mvhd.body + 20) : u32(b, mvhd.body + 12)) || 1000;
      var cur = 0; order.forEach(function (c) { c.pos = cur; cur += c.len; });
      if (cur + 8 > 0xffffffff) return null;
      var info = {};   // por trilha: escala de tempo e duração
      var tks = mk.filter(function (x) { return x.type === "trak"; });
      tks.forEach(function (tk) {
        var tkh = find(kids(b, tk.body, tk.end), "tkhd"), mdia = find(kids(b, tk.body, tk.end), "mdia"), mdhd = mdia && find(kids(b, mdia.body, mdia.end), "mdhd");
        if (!tkh || !mdhd) return;
        var id = b[tkh.body] === 1 ? u32(b, tkh.body + 20) : u32(b, tkh.body + 12), ts = b[mdhd.body] === 1 ? u32(b, mdhd.body + 20) : u32(b, mdhd.body + 12);
        if (tracks[id]) info[id] = { ts: ts || 1 };
      });
      var minT = 1e18, dur = 0;
      ids.forEach(function (id) {
        var tr = tracks[id], inf = info[id], k, f0, f1, sum, i, want, last; if (!inf) throw new Error("trilha sem cabeçalho");
        for (k = 0; k + 1 < tr.frags.length; k++) {   // as durações do Chrome não fecham com o início do pedaço seguinte: a última amostra de cada pedaço absorve a diferença, assim cada amostra fica no tempo certo
          f0 = tr.frags[k]; f1 = tr.frags[k + 1]; if (f0.t === null || f1.t === null || f1.i <= f0.i) continue;
          for (sum = 0, i = f0.i; i < f1.i; i++) sum += tr.samples[i].dur;
          want = f1.t - f0.t; last = tr.samples[f1.i - 1];
          if (last.dur + want - sum > 0) last.dur += want - sum;
        }
        tr.total = 0; tr.samples.forEach(function (s) { tr.total += s.dur; });
        tr.t0 = tr.dts0 / inf.ts; minT = Math.min(minT, tr.t0);
      });
      ids.forEach(function (id) {
        var tr = tracks[id], inf = info[id], d0, ms = 0, sd;
        tr.delay = tr.t0 - minT; tr.secs = tr.total / inf.ts;
        d0 = tr.delay - trim; sd = tr.secs;
        if (d0 < 0) { ms = -d0; sd = tr.secs + d0; d0 = 0; }
        if (sd < 0.05) { d0 = tr.delay; ms = 0; sd = tr.secs; }   // o corte comeria a trilha toda: ignora
        tr.nd = d0; tr.ms = ms; tr.sd = sd; tr.ts = inf.ts;
        dur = Math.max(dur, d0 + sd);
      });

      function patch(bx, edits) {   // cópia da caixa com campos numéricos trocados: [offset a partir do corpo, valor, bytes]
        var out = new Uint8Array(b.subarray(bx.start, bx.end)), hdr = bx.body - bx.start;
        edits.forEach(function (e) { var o = hdr + e[0], v = e[1], k; if (e[2] === 8) { out.set(w32(Math.floor(v / 4294967296)), o); out.set(w32(v >>> 0), o + 4); } else for (k = 0; k < 4; k++) out[o + k] = w32(v)[k]; });
        return out;
      }
      function tables(tr, mdatAt) {
        var s = tr.samples, i, j, parts = [], runs, last, stts = [], ctts = [], stsc = [], stsz, stco = [], stss = [], anyCts = false, neg = false, allSync = true;
        for (i = 0; i < s.length; i++) {
          if (s[i].dur !== (i ? s[i - 1].dur : -1)) stts.push([1, s[i].dur]); else stts[stts.length - 1][0]++;
          if (s[i].cts) anyCts = true; if (s[i].cts < 0) neg = true;
          if (s[i].flags & 0x10000) allSync = false; else stss.push(i + 1);
        }
        var out = [];
        out.push(full("stts", 0, 0, [w32(stts.length)].concat(stts.map(function (r) { return cat([w32(r[0]), w32(r[1])]); }))));
        if (anyCts) {
          for (i = 0; i < s.length; i++) { if (i && s[i].cts === s[i - 1].cts) ctts[ctts.length - 1][0]++; else ctts.push([1, s[i].cts]); }
          out.push(full("ctts", neg ? 1 : 0, 0, [w32(ctts.length)].concat(ctts.map(function (r) { return cat([w32(r[0]), w32(r[1] >>> 0)]); }))));
        }
        for (i = 0, j = 0; i < tr.chunks.length; i++) { if (!i || tr.chunks[i].n !== tr.chunks[i - 1].n) stsc.push([i + 1, tr.chunks[i].n]); }
        out.push(full("stsc", 0, 0, [w32(stsc.length)].concat(stsc.map(function (r) { return cat([w32(r[0]), w32(r[1]), w32(1)]); }))));
        stsz = [w32(0), w32(s.length)]; for (i = 0; i < s.length; i++) stsz.push(w32(s[i].size));
        out.push(full("stsz", 0, 0, stsz));
        out.push(full("stco", 0, 0, [w32(tr.chunks.length)].concat(tr.chunks.map(function (c) { return w32(mdatAt + c.pos); }))));
        if (!allSync) out.push(full("stss", 0, 0, [w32(stss.length)].concat(stss.map(w32))));
        return out;
      }
      function build(mdatAt) {
        var parts = [];
        mk.forEach(function (c) {
          if (c.type === "mvex") return;
          if (c.type === "mvhd") { parts.push(b[c.body] === 1 ? patch(c, [[24, Math.round(dur * mTs), 8]]) : patch(c, [[16, Math.round(dur * mTs)]])); return; }
          if (c.type !== "trak") { parts.push(b.subarray(c.start, c.end)); return; }
          var tkids = kids(b, c.body, c.end), tkh = find(tkids, "tkhd"), id = b[tkh.body] === 1 ? u32(b, tkh.body + 20) : u32(b, tkh.body + 12), tr = tracks[id], tp = [];
          if (!tr) { parts.push(b.subarray(c.start, c.end)); return; }
          tkids.forEach(function (k) {
            if (k.type === "edts") return;
            if (k.type === "tkhd") {
              var d2 = Math.round((tr.nd + tr.sd) * mTs);
              tp.push(b[k.body] === 1 ? patch(k, [[28, d2, 8]]) : patch(k, [[20, d2]]));
              if (tr.nd > 0.001 || tr.ms > 0.001) {
                var ent = [];
                if (tr.nd > 0.001) ent.push(cat([w32(Math.round(tr.nd * mTs)), w32(0xffffffff), w32(0x10000)]));
                ent.push(cat([w32(Math.round(tr.sd * mTs)), w32(Math.round(tr.ms * tr.ts)), w32(0x10000)]));
                tp.push(box("edts", [full("elst", 0, 0, [w32(ent.length)].concat(ent))]));
              }
              return;
            }
            if (k.type !== "mdia") { tp.push(b.subarray(k.start, k.end)); return; }
            var mp = [];
            kids(b, k.body, k.end).forEach(function (m) {
              if (m.type === "mdhd") { mp.push(b[m.body] === 1 ? patch(m, [[24, tr.total, 8]]) : patch(m, [[16, tr.total]])); return; }
              if (m.type !== "minf") { mp.push(b.subarray(m.start, m.end)); return; }
              var np = [];
              kids(b, m.body, m.end).forEach(function (n) {
                if (n.type !== "stbl") { np.push(b.subarray(n.start, n.end)); return; }
                var sp = [];
                kids(b, n.body, n.end).forEach(function (q) { if (q.type === "stsd") sp.push(b.subarray(q.start, q.end)); });
                np.push(box("stbl", sp.concat(tables(tr, mdatAt))));
              });
              mp.push(box("minf", np));
            });
            tp.push(box("mdia", mp));
          });
          parts.push(box("trak", tp));
        });
        return box("moov", parts);
      }
      var ft = b.subarray(ftyp.start, ftyp.end), m0 = build(0), at = ft.length + m0.length + 8, m1 = build(at);
      var blobParts = [ft, m1, w32(cur + 8), new Uint8Array([109, 100, 97, 116])];
      order.forEach(function (c) { blobParts.push(b.subarray(c.src, c.src + c.len)); });
      return new Blob(blobParts, { type: "video/mp4" });
    }

    /* WebM: coloca a duração (que o Chrome não escreve) no Info */
    function eId(b, o) { var f = b[o], len = 1, m = 0x80, v, i; while (len <= 4 && !(f & m)) { len++; m >>= 1; } v = f; for (i = 1; i < len; i++) v = v * 256 + b[o + i]; return { len: len, id: v }; }
    function eSize(b, o) {
      var f = b[o], len = 1, m = 0x80, v, ones, i;
      while (len <= 8 && !(f & m)) { len++; m >>= 1; }
      v = f & (m - 1); ones = v === m - 1;
      for (i = 1; i < len; i++) { v = v * 256 + b[o + i]; if (b[o + i] !== 255) ones = false; }
      return { len: len, v: v, unk: ones };
    }
    function eEnc(v, len) { var out = new Uint8Array(len), i; for (i = len - 1; i >= 0; i--) { out[i] = v % 256; v = Math.floor(v / 256); } out[0] |= 0x80 >> (len - 1); return out; }
    function webmDuration(b, secs) {
      if (!(secs > 0)) return null;
      var o = 0, e = eId(b, o), s = eSize(b, o + e.len);
      o += e.len + s.len + s.v;   // pula o cabeçalho EBML
      e = eId(b, o); if (e.id !== 0x18538067) return null;
      var sg = eSize(b, o + e.len), segSizeAt = o + e.len, p = segSizeAt + sg.len, voidAt = -1, info = null;
      while (p + 2 < b.length) {
        e = eId(b, p); s = eSize(b, p + e.len);
        if (e.id === 0x1F43B675) break;   // chegou nos clusters
        if (e.id === 0x1C53BB6B) return null;   // tem Cues: as posições ficariam erradas
        if (e.id === 0x114D9B74) voidAt = p;
        if (e.id === 0x1549A966) { info = { at: p, idLen: e.len, szLen: s.len, v: s.v }; break; }
        if (s.unk) return null;
        p += e.len + s.len + s.v;
      }
      if (!info) return null;
      var body = info.at + info.idLen + info.szLen, end = body + info.v, q = body, hasDur = false, scale = 1000000, ce, cs;
      while (q < end) {
        ce = eId(b, q); cs = eSize(b, q + ce.len);
        if (ce.id === 0x2AD7B1) { scale = 0; for (var k = 0; k < cs.v; k++) scale = scale * 256 + b[q + ce.len + cs.len + k]; }
        if (ce.id === 0x4489) hasDur = true;
        q += ce.len + cs.len + cs.v;
      }
      if (hasDur) return null;
      var head = new Uint8Array(b.subarray(0, info.at + info.idLen));
      if (voidAt >= 0) {   // o índice (SeekHead) apontaria pra posições antigas: vira um Void do mesmo tamanho
        var se = eSize(head, voidAt + 4), bodyLen = se.v + 3;
        if (bodyLen >= Math.pow(2, 7 * se.len) - 1) return null;
        head[voidAt] = 0xEC; head.set(eEnc(bodyLen, se.len), voidAt + 1);
      }
      var newV = info.v + 11, nl = info.szLen; while (newV >= Math.pow(2, 7 * nl) - 1) nl++;
      if (!sg.unk) {   // Segment com tamanho conhecido: soma o que entrou
        var ns = sg.v + 11 + (nl - info.szLen); if (ns >= Math.pow(2, 7 * sg.len) - 1) return null;
        head.set(eEnc(ns, sg.len), segSizeAt);
      }
      var d = new DataView(new ArrayBuffer(8)); d.setFloat64(0, secs * 1e9 / scale);
      var dur = new Uint8Array(11); dur[0] = 0x44; dur[1] = 0x89; dur[2] = 0x88; dur.set(new Uint8Array(d.buffer), 3);
      return new Blob([head, eEnc(newV, nl), b.subarray(body, end), dur, b.subarray(end)], { type: "video/webm" });
    }

    return {
      fix: async function (blob, secs, trim) {
        try {
          var b = new Uint8Array(await blob.arrayBuffer()), out = null;
          if (b.length > 12 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) out = defrag(b, trim);
          else if (b[0] === 0x1A && b[1] === 0x45 && b[2] === 0xDF && b[3] === 0xA3) out = webmDuration(b, secs);
          return out || blob;
        } catch (e) { return blob; }   // qualquer coisa estranha: entrega o arquivo como saiu da gravação
      }
    };
  })();
  function fixVideo(blob, secs, trim) { return VF.fix(blob, secs, trim); }

  /* ---------- cores ---------- */
  // Cor dominante da capa (ignora branco, preto e cinza). null = capa sem cor (ex.: toda branca).
  function dominant(img) {
    try {
      var c = mk(24, 24), x = c.getContext("2d");
      x.drawImage(img, 0, 0, 24, 24);
      var d = x.getImageData(0, 0, 24, 24).data, R = 0, G = 0, B = 0, Wt = 0;
      for (var i = 0; i < d.length; i += 4) {
        var r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 510;
        var den = 255 - Math.abs(mx + mn - 255), s = den ? (mx - mn) / den : 0;
        if (l < 0.1 || l > 0.92 || s < 0.18) continue;
        var w = s * s * (1 - Math.abs(l - 0.5));
        R += r * w; G += g * w; B += b * w; Wt += w;
      }
      return Wt > 0.4 ? [R / Wt, G / Wt, B / Wt] : null;
    } catch (e) { return null; }   // canvas "sujo" (imagem de outra origem)
  }
  // Paleta do fundo: "cover" usa a cor da capa (como no exemplo, dourado de uma capa verde/branca); "card" usa as cores do card.
  function makePalette(mode, coverRgb, theme) {
    var th = theme || {}, fundo = parseTriplet(th.fundo, [44, 16, 5]), dest = parseTriplet(th.destaque, [149, 86, 55]);
    if (mode === "card" || !coverRgb) {
      if (mode !== "card") { fundo = [40, 40, 44]; dest = [150, 150, 160]; }
      var dk = function (k) { return [fundo[0] * k, fundo[1] * k, fundo[2] * k]; };
      return { top: dk(0.35), mid: dk(0.8), bot: [lerp(fundo[0], dest[0], 0.25), lerp(fundo[1], dest[1], 0.25), lerp(fundo[2], dest[2], 0.25)], glowA: dest, glowB: dest, ga: 0.3, accent: dest };
    }
    var hs = toHue(coverRgb), h = hs.h, s = clamp(hs.s, 0.3, 0.75);
    return { top: hsl(h, s * 0.55, 0.05), mid: hsl(h, s * 0.9, 0.14), bot: hsl(h, s, 0.2), glowA: hsl(h, s, 0.3), glowB: hsl(h, Math.min(1, s + 0.1), 0.38), ga: 0.55, accent: hsl(h, s, 0.72) };
  }

  /* ---------- camadas que não mudam entre os quadros (fundo, capa com sombra, textos) ---------- */
  function bakeBg(pal) {
    var c = mk(W, H), x = c.getContext("2d");
    var g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, css(pal.top)); g.addColorStop(0.5, css(pal.mid)); g.addColorStop(1, css(pal.bot));
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    function glow(cx, cy, r, rgb, a) {
      var rg = x.createRadialGradient(cx, cy, 0, cx, cy, r);
      rg.addColorStop(0, css(rgb, a)); rg.addColorStop(1, css(rgb, 0));
      x.fillStyle = rg; x.fillRect(0, 0, W, H);
    }
    glow(170, 390, 700, pal.glowA, pal.ga * 0.8);
    glow(1030, 1060, 760, pal.glowB, pal.ga);
    var seed = 7;   // poeirinha de fundo, sempre no mesmo lugar
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    for (var i = 0; i < 70; i++) {
      x.fillStyle = "rgba(255,255,255," + (0.04 + rnd() * 0.1).toFixed(3) + ")";
      x.beginPath(); x.arc(rnd() * W, rnd() * H, 0.8 + rnd() * 1.4, 0, 6.2832); x.fill();
    }
    return c;
  }
  function drawCoverFit(x, img, px, py, s) {   // recorta no centro, sem esticar
    var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, m = Math.min(iw, ih);
    x.drawImage(img, (iw - m) / 2, (ih - m) / 2, m, m, px, py, s, s);
  }
  function bakeCover(img, s, pal, initials) {
    var pad = 100, c = mk(s + pad * 2, s + pad * 2), x = c.getContext("2d"), rad = s * 0.057;
    x.save(); x.shadowColor = "rgba(0,0,0,0.55)"; x.shadowBlur = 70; x.shadowOffsetY = 34; x.fillStyle = "#000";
    rrect(x, pad, pad, s, s, rad); x.fill(); x.restore();
    x.save(); rrect(x, pad, pad, s, s, rad); x.clip();
    if (img) drawCoverFit(x, img, pad, pad, s);
    else {   // sem capa: quadrado com a cor do tema e a inicial
      var g = x.createLinearGradient(pad, pad, pad + s, pad + s);
      g.addColorStop(0, css(pal.accent, 0.9)); g.addColorStop(1, css(pal.mid, 1));
      x.fillStyle = g; x.fillRect(pad, pad, s, s);
      x.fillStyle = "rgba(255,255,255,0.85)"; x.font = "800 " + Math.round(s * 0.42) + "px " + SANS; x.textAlign = "center"; x.textBaseline = "middle";
      x.fillText(initials || "♪", pad + s / 2, pad + s / 2);
    }
    x.restore();
    return { canvas: c, pad: pad };
  }
  function wrapText(x, text, maxW, maxLines) {
    var words = [], lines = [], cur = "";
    String(text).split(/\s+/).forEach(function (w) {   // palavra maior que a linha é quebrada em pedaços
      while (w.length > 1 && x.measureText(w).width > maxW) {
        var n = w.length;
        while (n > 1 && x.measureText(w.slice(0, n)).width > maxW) n--;
        words.push(w.slice(0, n)); w = w.slice(n);
      }
      words.push(w);
    });
    for (var i = 0; i < words.length; i++) {
      var t = cur ? cur + " " + words[i] : words[i];
      if (x.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = words[i]; }
    }
    if (cur) lines.push(cur);
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      var last = lines[maxLines - 1];
      while (last.length > 1 && x.measureText(last + "…").width > maxW) last = last.slice(0, -1);
      lines[maxLines - 1] = last.replace(/\s+$/, "") + "…";
    }
    return lines;
  }
  function ellipsize(x, text, maxW) {
    if (x.measureText(text).width <= maxW) return text;
    while (text.length > 1 && x.measureText(text + "…").width > maxW) text = text.slice(0, -1);
    return text.replace(/\s+$/, "") + "…";
  }
  // Título grande: tenta em 1 linha do maior pro menor tamanho; se não couber, 2 linhas; no fim, corta com "…".
  function fitTitle(x, text, maxW, oneMax, twoMax, minSize) {
    function setF(sz) { x.font = "800 " + sz + "px " + SANS; setLS(x, -sz * 0.03); }
    var sz;
    for (sz = oneMax; sz >= twoMax; sz -= 4) { setF(sz); if (x.measureText(text).width <= maxW) return { size: sz, lines: [text] }; }
    for (sz = twoMax; sz >= minSize; sz -= 4) { setF(sz); var l2 = wrapText(x, text, maxW, 3); if (l2.length <= 2 && l2.every(function (l) { return x.measureText(l).width <= maxW; })) return { size: sz, lines: l2 }; }
    setF(minSize); return { size: minSize, lines: wrapText(x, text, maxW, 2) };
  }
  function bakeText(sc) {
    var c = mk(W, H), x = c.getContext("2d"), accent = sc.pal.accent, vid = sc.variant === "video";
    x.textBaseline = "alphabetic"; x.textAlign = "left";
    if (sc.label) {
      x.fillStyle = "rgba(255,255,255,0.88)"; x.font = "700 30px " + MONO; setLS(x, 7);
      x.fillText(sc.label, 90, sc.labelY); setLS(x, 0);
    }
    var f, y0, last;
    if (sc.kind === "song") {
      f = fitTitle(x, sc.title, 900, 150, 100, 64);
      y0 = (f.lines.length === 1 ? 1345 : 1290) + (H - 1920) + (sc.shift || 0);
      x.fillStyle = "#fff"; x.font = "800 " + f.size + "px " + SANS; setLS(x, -f.size * 0.03);
      f.lines.forEach(function (l, i) { x.fillText(l, 90, y0 + i * f.size * 1.02); });
      setLS(x, 0);
      last = y0 + (f.lines.length - 1) * f.size * 1.02;
      x.fillStyle = "rgba(255,255,255,0.72)"; x.font = "400 46px " + SANS;
      x.fillText(ellipsize(x, sc.artist, 900), 90, last + 105);
      x.fillStyle = "rgba(255,255,255,0.86)"; x.font = "700 44px " + SANS;
      if (sc.phrase) wrapText(x, sc.phrase, 900, 3).forEach(function (l, i) { x.fillText(l, 90, last + 213 + i * 54); });
    } else {
      var bottom = sc.geo.y + sc.geo.s;
      f = fitTitle(x, sc.title, 900, 112, 84, 60);
      y0 = bottom + (f.lines.length === 1 ? 130 : 118);
      x.fillStyle = "#fff"; x.font = "800 " + f.size + "px " + SANS; setLS(x, -f.size * 0.03);
      f.lines.forEach(function (l, i) { x.fillText(l, 90, y0 + i * f.size * 1.02); });
      setLS(x, 0);
      last = y0 + (f.lines.length - 1) * f.size * 1.02;
      x.fillStyle = "rgba(255,255,255,0.72)"; x.font = "400 42px " + SANS;
      x.fillText(ellipsize(x, sc.artist, 900), 90, last + 80);
      var top = last + 140;
      sc.rows.slice(0, 3).forEach(function (r, i) {
        var y = top + i * 96;
        x.fillStyle = css(accent); x.font = "700 34px " + MONO; x.fillText(String(i + 1), 90, y + 64);
        x.fillStyle = "#fff"; x.font = "700 44px " + SANS; x.fillText(ellipsize(x, r.name, 640), 150, y + 64);
        x.textAlign = "right"; x.font = "800 44px " + SANS; x.fillText(r.count + "×", 990, y + 64); x.textAlign = "left";
      });
      if (sc.phrase) { x.fillStyle = "rgba(255,255,255,0.78)"; x.font = "700 38px " + SANS;
        x.fillText(sc.phrase, 90, top + Math.min(3, sc.rows.length) * 96 + 70); }
    }
    // rodapé: três barrinhas + "last.month · @usuário"
    var fy = (vid ? 1870 : 1790) + (H - 1920);
    [[18, 0.95], [32, 0.75], [24, 0.55]].forEach(function (b, i) { x.fillStyle = css(accent, b[1]); rrect(x, 90 + i * 12, fy - b[0] - 2, 7, b[0], 3); x.fill(); });
    x.fillStyle = "rgba(255,255,255,0.6)"; x.font = "500 28px " + MONO; setLS(x, 3);
    x.fillText("last.month" + (sc.user ? "  ·  @" + sc.user : ""), 142, fy - 2); setLS(x, 0);
    return c;
  }

  /* ---------- o disco (redesenhado a cada quadro: é ele que gira) ---------- */
  function drawVinyl(x, cx, cy, r, ang, labelImg, pal, lbl) {
    var g = x.createRadialGradient(cx, cy, r * 0.2, cx, cy, r), flat = lbl === 0;   // flat = capa + disco: o disco liso tem a mesma textura (sulcos, brilho, borda) do disco do card animado
    g.addColorStop(0, "#1c1c1f"); g.addColorStop(0.6, "#121214"); g.addColorStop(1, "#0a0a0b");
    x.fillStyle = flat ? "#0c0c0e" : g; x.beginPath(); x.arc(cx, cy, r, 0, 6.2832); x.fill();
    x.lineWidth = 1.2;   // sulcos
    if (flat) {
      for (var r2 = r * 0.2, k2 = 0; r2 < r * 0.983; r2 += r * 9 / 350, k2++) {   // mesmos sulcos do card animado: mais espaçados e mais claros, pra aparecer até pequeno
        x.strokeStyle = "rgba(255,255,255," + (0.035 + 0.03 * (k2 % 3)).toFixed(3) + ")";
        x.beginPath(); x.arc(cx, cy, r2, 0, 6.2832); x.stroke();
      }
    } else for (var rr = r * 0.42, k = 0; rr < r * 0.97; rr += r * 0.018, k++) {
      x.strokeStyle = "rgba(255,255,255," + (0.022 + 0.026 * (k % 3) / 2).toFixed(3) + ")";
      x.beginPath(); x.arc(cx, cy, rr, 0, 6.2832); x.stroke();
    }
    if (x.createConicGradient) {   // reflexos que giram junto com o disco
      x.save(); x.beginPath(); x.arc(cx, cy, r * 0.985, 0, 6.2832); x.clip();
      var cg = x.createConicGradient(ang, cx, cy);
      cg.addColorStop(0, "rgba(255,255,255,0)"); cg.addColorStop(0.05, "rgba(255,255,255," + (flat ? 0.2 : 0.16) + ")"); cg.addColorStop(0.11, "rgba(255,255,255,0)");
      cg.addColorStop(0.5, "rgba(255,255,255,0)"); cg.addColorStop(0.55, "rgba(255,255,255," + (flat ? 0.2 : 0.16) + ")"); cg.addColorStop(0.61, "rgba(255,255,255,0)");
      cg.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = cg; x.fillRect(cx - r, cy - r, r * 2, r * 2); x.restore();
    }
    if (flat) { x.lineWidth = 2; x.strokeStyle = "rgba(255,255,255,0.14)"; x.beginPath(); x.arc(cx, cy, r - 1, 0, 6.2832); x.stroke(); }
    else { x.lineWidth = 3; x.strokeStyle = "rgba(255,255,255,0.08)"; x.beginPath(); x.arc(cx, cy, r - 1.5, 0, 6.2832); x.stroke(); }
    if (lbl === 0) { x.fillStyle = "#0c0c0d"; x.beginPath(); x.arc(cx, cy, r * 0.035, 0, 6.2832); x.fill(); return; }   // disco liso, sem miolo (capa + disco)
    var lr = r * (lbl || 0.36);   // miolo com a capa, gira
    x.save(); x.beginPath(); x.arc(cx, cy, lr, 0, 6.2832); x.clip();
    x.translate(cx, cy); x.rotate(ang);
    if (labelImg) drawCoverFit(x, labelImg, -lr, -lr, lr * 2);
    else { x.fillStyle = css(pal.accent, 0.9); x.fillRect(-lr, -lr, lr * 2, lr * 2); }
    x.fillStyle = "rgba(255,255,255,0.7)"; x.beginPath(); x.arc(lr * 0.72, 0, lr * 0.055, 0, 6.2832); x.fill();   // pontinho: deixa o giro bem visível
    x.restore();
    x.lineWidth = 2; x.strokeStyle = "rgba(0,0,0,0.4)"; x.beginPath(); x.arc(cx, cy, lr, 0, 6.2832); x.stroke();
    x.fillStyle = "#0c0c0d"; x.beginPath(); x.arc(cx, cy, r * 0.035, 0, 6.2832); x.fill();
  }
  /* ---------- templates (modelos do vídeo) ----------
     "Disco" é o desenho original (renderFrame). Os outros desenham numa camada fixa (sc.layer, feita uma vez por música) e,
     a cada quadro, só refazem o que se mexe: barra de tempo, números, ondinha, equalizador.
     p = { t, pos, total }: t = segundos de vídeo, pos = segundo da música em que o vídeo está, total = duração da música. */
  var TPL_KEY = "hatcharts-share-tpl-v1";
  var TPL_ORDER = ["disc", "ios", "vinyl", "capa", "dc", "cd"];
  var TPL_NAME = { disc: "Disco", ios: "iPhone", vinyl: "Vinil", capa: "Capa", dc: "Vinil enquadrado", cd: "Capa enquadrada" };
  var TPL_SUB = { disc: "Vinil girando", ios: "Player do iPhone, sem o volume", vinyl: "Disco girando e nome grande. Toque de novo pra mudar o tamanho", capa: "Capa com o disco girando ao lado e nome grande. Toque de novo pra mudar o tamanho",
    dc: "Disco girando, nome encaixado num retângulo. Toque de novo pra mudar o tamanho", cd: "Capa com o disco ao lado, nome encaixado num retângulo. Toque de novo pra mudar o tamanho" };
  function tplLoad() { try { var v = localStorage.getItem(TPL_KEY); if (TPL_ORDER.indexOf(v) >= 0) return v; } catch (e) { /* sem armazenamento */ } return "disc"; }

  function txt(x, s, px, py, font, col, align) { x.font = font; x.fillStyle = col; x.textAlign = align || "left"; x.fillText(s, px, py); x.textAlign = "left"; }
  // Texto numa linha só: do maior ao menor tamanho até caber; se nem o menor couber, corta com "…".
  function fit1(x, text, maxW, max, min, wt) {
    var sz, f; setLS(x, 0);
    for (sz = max; sz >= min; sz -= 2) { f = (wt || 800) + " " + sz + "px " + SANS; x.font = f; if (x.measureText(text).width <= maxW) return { size: sz, font: f, text: text }; }
    f = (wt || 800) + " " + min + "px " + SANS; x.font = f;
    return { size: min, font: f, text: ellipsize(x, text, maxW) };
  }
  function coverBox(x, img, px, py, s, rad, pal, initials) {   // capa quadrada de cantos redondos (sem capa: quadrado com a inicial)
    x.save(); rrect(x, px, py, s, s, rad); x.clip();
    if (img) drawCoverFit(x, img, px, py, s);
    else {
      var g = x.createLinearGradient(px, py, px + s, py + s);
      g.addColorStop(0, css(pal.accent, 0.9)); g.addColorStop(1, css(pal.mid, 1));
      x.fillStyle = g; x.fillRect(px, py, s, s);
      x.fillStyle = "rgba(255,255,255,0.85)"; x.font = "800 " + Math.round(s * 0.42) + "px " + SANS; x.textAlign = "center"; x.textBaseline = "middle";
      x.fillText(initials || "♪", px + s / 2, py + s / 2); x.textAlign = "left"; x.textBaseline = "alphabetic";
    }
    x.restore();
  }
  function shadowRect(x, px, py, w, h, r, fill, blur, oy, a) {
    x.save(); x.shadowColor = "rgba(0,0,0," + a + ")"; x.shadowBlur = blur; x.shadowOffsetY = oy; x.fillStyle = fill; rrect(x, px, py, w, h, r); x.fill(); x.restore();
  }
  // Fundo borrado com a capa. Reduz e amplia em etapas (o Safari não tem ctx.filter). Sem capa ou fora do modo "Cores do álbum", usa o fundo da paleta.
  function blurBg(sc, dark) {
    if (!sc.labelImg || sc.mode !== "cover") return sc.bg;
    var c = mk(W, H), x = c.getContext("2d"), cs = [mk(64, 64), mk(16, 16), mk(128, 128), mk(512, 512)], q = cs.map(function (k) {
      var g = k.getContext("2d"); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; return g;
    });
    drawCoverFit(q[0], sc.labelImg, 0, 0, 64);
    q[1].drawImage(cs[0], 0, 0, 16, 16); q[2].drawImage(cs[1], 0, 0, 128, 128); q[3].drawImage(cs[2], 0, 0, 512, 512);
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
    var sz = Math.max(W, H); x.drawImage(cs[3], (W - sz) / 2, (H - sz) / 2, sz, sz);
    x.fillStyle = "rgba(0,0,0," + dark + ")"; x.fillRect(0, 0, W, H);
    return c;
  }
  function prog(p) { return p.total > 0 ? clamp(p.pos / p.total, 0, 1) : 0; }
  function bar(x, px, py, w, h, p, track, fill, knob) {
    x.fillStyle = track; rrect(x, px, py, w, h, h / 2); x.fill();
    if (p > 0.002) { x.fillStyle = fill; rrect(x, px, py, Math.max(h, w * p), h, h / 2); x.fill(); }
    if (knob) { x.fillStyle = fill; x.beginPath(); x.arc(px + w * p, py + h / 2, knob, 0, 6.2832); x.fill(); }
  }
  /* ícones (tudo desenhado à mão, sem imagem nem fonte de ícones) */
  function tri(x, cx, cy, h, dir, col) {
    var w = h * 0.86;
    x.fillStyle = col; x.strokeStyle = col; x.lineJoin = "round"; x.lineWidth = h * 0.14;
    x.beginPath(); x.moveTo(cx - dir * w / 2, cy - h / 2); x.lineTo(cx + dir * w / 2, cy); x.lineTo(cx - dir * w / 2, cy + h / 2); x.closePath(); x.fill(); x.stroke();
  }
  function icoFF(x, cx, cy, h, dir, col) { tri(x, cx - dir * h * 0.4, cy, h, dir, col); tri(x, cx + dir * h * 0.4, cy, h, dir, col); }   // ⏩ / ⏪
  function icoPause(x, cx, cy, h, col) {
    var w = h * 0.3, g = h * 0.28; x.fillStyle = col;
    rrect(x, cx - g / 2 - w, cy - h / 2, w, h, w * 0.32); x.fill(); rrect(x, cx + g / 2, cy - h / 2, w, h, w * 0.32); x.fill();
  }
  function icoAirplay(x, cx, cy, s, col) {
    x.strokeStyle = col; x.fillStyle = col; x.lineWidth = s * 0.14; x.lineCap = "round"; x.lineJoin = "round";
    var a0 = Math.PI / 2 + 0.75, a1 = Math.PI * 2.5 - 0.75;
    x.beginPath(); x.arc(cx, cy - s * 0.1, s * 0.95, a0, a1); x.stroke();
    x.beginPath(); x.arc(cx, cy - s * 0.1, s * 0.52, a0, a1); x.stroke();
    x.beginPath(); x.arc(cx, cy - s * 0.1, s * 0.1, 0, 6.2832); x.fill();
    x.beginPath(); x.moveTo(cx - s * 0.5, cy + s * 0.95); x.lineTo(cx + s * 0.5, cy + s * 0.95); x.lineTo(cx, cy + s * 0.32); x.closePath(); x.fill(); x.stroke();
  }
  function eqBars(x, px, py, w, h, t, col) {   // equalizador que dança
    var n = 4, bw = w / (n * 1.6 - 0.6), i, hh;
    x.fillStyle = col;
    for (i = 0; i < n; i++) { hh = h * (0.3 + 0.7 * Math.abs(Math.sin(t * 3.4 + i * 1.9))); rrect(x, px + i * bw * 1.6, py + h - hh, bw, hh, bw / 2); x.fill(); }
  }
  function times(x, g, p, left, right) {
    txt(x, mmss(p.pos), g.x0, g.ty, "500 26px " + SANS, left);
    txt(x, right, g.x0 + g.w, g.ty, "500 26px " + SANS, left, "right");
  }

  var TPLS = {};

  /* iPhone: o player da central de controle (capa, nome, artista — álbum, barra, voltar / pausar / avançar), sem a barra de volume */
  TPLS.ios = {
    bake: function (sc) {
      var c = mk(W, H), x = c.getContext("2d"), pal = sc.pal;
      x.drawImage(blurBg(sc, 0.3), 0, 0);
      var pw = 920, ph = 1370, px = (W - pw) / 2, py = Math.round((H - ph) / 2), cs = 780, cx0 = px + 70, cy0 = py + 70;
      shadowRect(x, px, py, pw, ph, 92, "rgba(8,14,22,0.6)", 90, 34, 0.4);
      rrect(x, px, py, pw, ph, 92); x.lineWidth = 2; x.strokeStyle = "rgba(255,255,255,0.08)"; x.stroke();
      coverBox(x, sc.labelImg, cx0, cy0, cs, 34, pal, sc.initials);
      var yl = cy0 + cs + 70, yt = yl + 68, ys = yt + 58;
      txt(x, "iPhone", cx0, yl, "600 30px " + SANS, css(pal.accent, 0.95));
      var ft = fit1(x, sc.title, 690, 54, 40, 700); txt(x, ft.text, cx0, yt, ft.font, "#fff");
      x.font = "400 44px " + SANS; txt(x, ellipsize(x, sc.artist + (sc.album ? " — " + sc.album : ""), cs), cx0, ys, "400 44px " + SANS, "rgba(255,255,255,0.82)");   // a linha de baixo usa a largura toda; só a do título reserva o ícone
      icoAirplay(x, cx0 + cs - 38, yt - 14, 32, "rgba(255,255,255,0.8)");
      var by = ys + 58, ty = by + 58, cyy = ty + 102;
      icoFF(x, px + pw * 0.24, cyy, 70, -1, "#fff"); icoPause(x, px + pw / 2, cyy, 90, "#fff"); icoFF(x, px + pw * 0.76, cyy, 70, 1, "#fff");
      sc.g = { x0: cx0, w: cs, by: by, ty: ty }; sc.layer = c;
    },
    draw: function (x, sc, p) {
      var g = sc.g;
      x.drawImage(sc.layer, 0, 0, W, H);
      var q = { pos: p.el, total: p.len };   // a barra é a do trecho (30 s), andando junto com a música
      bar(x, g.x0, g.by, g.w, 12, prog(q), "rgba(255,255,255,0.26)", "#fff", 14);
      times(x, g, q, "rgba(255,255,255,0.55)", "-" + mmss(Math.max(0, q.total - q.pos)));
    }
  };

  /* Disco consistência: o mesmo modelo do card animado, sem número, posição, mês nem plays. Disco girando com a capa, o nome da música enorme
     encaixado num retângulo invisível (nunca quebra palavra; só nome único e comprido, tipo Radiohead, vira duas linhas; cada linha ganha a fonte que
     preenche a largura) e a banda embaixo com o equalizador.
     Toque de novo no modelo pra mudar o tamanho do disco (médio → grande → pequeno). */
  var DSZ = [["pequeno", 520], ["médio", 700], ["grande", 900]];
  var DSZ_KEY = "hatcharts-share-dsz-v1";
  function dszLoad() { try { var v = Math.round(+localStorage.getItem(DSZ_KEY)); if (v >= 1 && v <= 3) return v; } catch (e) { /* sem armazenamento */ } return 2; }
  function isDisc(id) { return id === "vinyl" || id === "capa" || id === "dc" || id === "cd"; }
  function easeBack(t) { var c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
  function lineLayouts(words) {   // todas as formas de quebrar o nome em 1, 2 ou 3 linhas
    var out = [[words.join(" ")]], i, j;
    for (i = 1; i < words.length; i++) out.push([words.slice(0, i).join(" "), words.slice(i).join(" ")]);
    for (i = 1; i < words.length; i++) for (j = i + 1; j < words.length; j++) out.push([words.slice(0, i).join(" "), words.slice(i, j).join(" "), words.slice(j).join(" ")]);
    return out;
  }
  function boxFit(x, name, maxW, maxH) {
    var words = String(name).toUpperCase().split(/\s+/).filter(Boolean), lays, best = null, CAP = 420;
    if (!words.length) words = ["?"];
    x.save(); x.font = "900 100px " + SANS; setLS(x, -2);
    function wd(t) { return x.measureText(t).width / 100; }
    if (words.length === 1) {
      var ch = Array.from(words[0]), n = ch.length, bi = -1, bd = 1e9, i;
      lays = [[words[0]]];
      if (n >= 8) {
        for (i = 3; i <= n - 3; i++) { var d = Math.abs(wd(ch.slice(0, i).join("")) - wd(ch.slice(i).join(""))); if (d < bd) { bd = d; bi = i; } }
        if (bi > 0) lays.push([ch.slice(0, bi).join(""), ch.slice(bi).join("")]);
      }
    } else lays = lineLayouts(words);
    lays.forEach(function (L) {
      var em = L.map(wd), sz = em.map(function (e) { return Math.min(CAP, maxW / Math.max(0.1, e)); });
      var hraw = sz.reduce(function (t, v) { return t + v * 0.92; }, 0), k = Math.min(1, maxH / hraw);
      sz = sz.map(function (v) { return v * k; });
      var ratio = Math.max.apply(null, sz) / Math.min.apply(null, sz), area = 0;
      sz.forEach(function (v, j) { area += v * v * em[j]; });
      var score = area * (ratio > 2.6 ? 0.5 : 1);
      if (!best || score > best.score) best = { score: score, L: L, sz: sz };
    });
    x.restore();
    var top = 0, rows = best.L.map(function (t, j) { var sz = Math.max(40, Math.floor(best.sz[j])), r = { t: t, s: sz, h: sz * 0.92, top: top }; top += r.h; return r; });
    return { rows: rows, h: top };
  }
  function discBack(sc) {   // fundo dos modelos de nome enorme
    var c = mk(W, H), x = c.getContext("2d");
    x.drawImage(blurBg(sc, 0.5), 0, 0);
    var gr = x.createLinearGradient(0, H * 0.35, 0, H); gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,0.6)");
    x.fillStyle = gr; x.fillRect(0, 0, W, H);
    return c;
  }
  // nome em letra normal (Vinil e Capa): a maior fonte que caiba em até 3 linhas, sem nunca partir palavra
  function plainFit(x, name, maxW, maxH) {
    var words = String(name).split(/\s+/).filter(Boolean), size, lines;
    if (!words.length) words = ["?"];
    x.save();
    for (size = 210; size > 40; size -= 4) {
      x.font = "900 " + size + "px " + SANS; setLS(x, -size * 0.02);
      lines = words.reduce(function (L, w) {
        var last = L.length ? L[L.length - 1] + " " + w : w;
        if (L.length && x.measureText(last).width <= maxW) L[L.length - 1] = last; else L.push(w);
        return L;
      }, []);
      if (lines.length <= 3 && lines.length * size <= maxH && lines.every(function (l) { return x.measureText(l).width <= maxW; })) break;
    }
    x.restore();
    return { plain: true, rows: lines.map(function (t, j) { return { t: t, s: size, h: size, top: size * j }; }), h: size * lines.length };
  }
  function nameFitFor(plain, name, maxW, maxH) { return (plain ? plainFit : boxFit)(mk(1, 1).getContext("2d"), name, maxW, maxH); }
  function discBake(sc, plain) {
    var mx = 70, maxW = W - 140, OV = 60, ART = 112, zt = 170, zb = H - 250, D0 = DSZ[S.dsz - 1][1];
    var room = zb - zt - ART + OV, os = D0 + 270 > room ? clamp((room - 270) / D0, 0.45, 1) : 1, D = D0 * os;
    var fit = nameFitFor(plain, String(sc.title || ""), maxW, Math.max(180, Math.min(H * 0.36, room - D)));
    var gh = D - OV + fit.h + ART, gt = zt + (zb - zt - gh) * 0.6, R = D / 2, cy = gt + R, nameTop = cy + R - OV;
    sc.layer = discBack(sc);
    sc.g = { fit: fit, cx: W / 2, cy: cy, R: R, mx: mx, boxW: maxW, nameTop: nameTop, ay: nameTop + fit.h + 84 };
  }
  /* Capa e disco: a capa quadrada com o disco saindo de leve pela direita (como no "Disco"), girando, e o nome enorme logo abaixo.
     Mesmos 3 tamanhos (aqui é o lado da capa). */
  var CSZ = [460, 600, 705];
  function coverDiscBake(sc, plain) {
    var mx = 70, maxW = W - 140, GAP = 44, ART = 112, zt = 170, zb = H - 250, s0 = CSZ[S.dsz - 1];
    var room = zb - zt - ART - GAP, side = Math.round(Math.min(s0, Math.max(300, room - 270)));
    var fit = nameFitFor(plain, String(sc.title || ""), maxW, Math.max(180, Math.min(H * 0.36, room - side)));
    var gh = side + GAP + fit.h + ART, top = Math.round(zt + (zb - zt - gh) * 0.6), nameTop = top + side + GAP;
    var geo = centered({ y: top, s: side });
    sc.layer = discBack(sc);
    sc.cover = bakeCover(sc.labelImg, side, sc.pal, sc.initials);
    sc.g = { fit: fit, px: geo.x, py: top, s: side, mx: mx, boxW: maxW, nameTop: nameTop, ay: nameTop + fit.h + 84 };
  }
  function coverDiscDraw(x, sc, p) {
    var g = sc.g, tt = p.animated ? p.t : 99, e = Math.max(0.001, easeBack(clamp(tt / 0.75, 0, 1)));
    var r = g.s * D_R, cr = g.px + g.s, xs = cr - g.s * 0.5, xo = cr + g.s * (D_PEEK - D_R), pull = easeOut(clamp((tt - 0.35) / 1.0, 0, 1));
    var mid = g.px + g.s * (1 + D_PEEK) / 2, cy = g.py + g.s / 2;
    x.drawImage(sc.layer, 0, 0, W, H);
    x.save(); x.translate(mid, cy); x.scale(e, e); x.translate(-mid, -cy);
    x.save(); x.shadowColor = "rgba(0,0,0,0.45)"; x.shadowBlur = 40; x.shadowOffsetY = 14;
    drawVinyl(x, lerp(xs, xo, pull), cy, r, p.t * ROT, null, sc.pal, 0);
    x.restore();
    x.drawImage(sc.cover.canvas, g.px - sc.cover.pad, g.py - sc.cover.pad);
    x.restore();
    drawName(x, sc, p, tt);
  }
  function discDraw(x, sc, p) {
    var g = sc.g, tt = p.animated ? p.t : 99, e = Math.max(0.001, easeBack(clamp(tt / 0.75, 0, 1)));
    x.drawImage(sc.layer, 0, 0, W, H);
    x.save(); x.translate(g.cx, g.cy); x.scale(e, e);
    x.shadowColor = "rgba(0,0,0,0.5)"; x.shadowBlur = 50; x.shadowOffsetY = 18;
    drawVinyl(x, 0, 0, g.R, p.t * ROT + (1 - easeOut(clamp(tt / 1.2, 0, 1))) * 5, sc.labelImg, sc.pal, BIG_LBL);
    x.restore();
    drawName(x, sc, p, tt);
  }
  // nome enorme, banda com o equalizador e a barra (igual nos dois modelos de nome enorme)
  function drawName(x, sc, p, tt) {
    var g = sc.g;
    x.textBaseline = "alphabetic"; x.textAlign = "left";
    g.fit.rows.forEach(function (r, k) {
      var q = easeOut(clamp((tt - 0.22 - 0.1 * k) / 0.55, 0, 1)), y0 = g.nameTop + r.top, plain = g.fit.plain, y = y0 + r.h * (plain ? 0.8 : 0.9);
      x.save(); x.beginPath(); x.rect(0, y0 - r.h * (plain ? 0.1 : 0.05), W, r.h * (plain ? 1.22 : 1.05)); x.clip();   // a letra normal tem perna (g, p, y): janela maior
      x.font = "900 " + r.s + "px " + SANS; setLS(x, -r.s * 0.02);
      x.fillStyle = "#fff"; x.shadowColor = "rgba(0,0,0,0.35)"; x.shadowBlur = 30;
      x.fillText(r.t, g.mx, y + (1 - q) * r.h * 1.1);
      x.restore();
    });
    setLS(x, 0);
    var al = easeOut(clamp((tt - 0.6) / 0.5, 0, 1));   // a banda aparece depois do nome, com o equalizador na frente
    x.save(); x.globalAlpha = al;
    var ind = g.fit.plain ? 0 : 64;
    if (ind) eqBars(x, g.mx, g.ay - 31, 44, 31, p.t, "rgba(255,255,255,0.92)");
    x.font = "600 40px " + SANS; x.fillStyle = "rgba(255,255,255,0.92)"; x.fillText(ellipsize(x, String(sc.artist || ""), g.boxW - ind), g.mx + ind, g.ay);
    x.restore();
  }
  TPLS.vinyl = { bake: function (sc) { discBake(sc, true); }, draw: discDraw };
  TPLS.capa = { bake: function (sc) { coverDiscBake(sc, true); }, draw: coverDiscDraw };
  TPLS.dc = { bake: function (sc) { discBake(sc, false); }, draw: discDraw };
  TPLS.cd = { bake: function (sc) { coverDiscBake(sc, false); }, draw: coverDiscDraw };

  // Um quadro. t = segundos desde o começo; opts: { animated, len }. Serve pra imagem (animated=false) e pro vídeo.
  function renderFrame(x, sc, t, opts) {
    if (sc.tpl && sc.tpl !== "disc" && TPLS[sc.tpl]) {   // templates novos (ver acima)
      var len = opts.len || (S && S.clipLen) || 30, s0 = x.canvas.width / W, total = opts.total > 0 ? opts.total : 210, pos = (opts.start || 0) + (opts.animated ? Math.min(t, opts.len || t) : 0);
      x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, x.canvas.width, x.canvas.height);
      x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
      x.save(); x.scale(s0, s0);
      TPLS[sc.tpl].draw(x, sc, { t: opts.animated ? t : 0, pos: Math.min(pos, total), total: total, animated: !!opts.animated, len: len, el: opts.animated ? Math.min(t, len) : 0 });
      x.restore();
      return;
    }
    var cw = x.canvas.width, ch = x.canvas.height, s = cw / W, geo = sc.geo;
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cw, ch);
    x.drawImage(sc.bg, 0, 0, cw, ch);
    x.save(); x.scale(s, s);
    var r = geo.s * D_R, cr = geo.x + geo.s, xs = cr - geo.s * 0.5, xo = cr + geo.s * (D_PEEK - D_R);   // o disco sai de trás da capa até aparecer 30% do lado
    var pull = opts.animated ? easeOut(clamp((t - 0.35) / 1.0, 0, 1)) : 1;   // no vídeo o disco desliza pra fora e gira; na imagem já fica na posição final
    drawVinyl(x, lerp(xs, xo, pull), geo.y + geo.s / 2, r, opts.animated ? t * ROT : 0, null, sc.pal, 0);
    x.drawImage(sc.cover.canvas, geo.x - sc.cover.pad, geo.y - sc.cover.pad);
    x.restore();
    x.drawImage(sc.text, 0, 0, cw, ch);
  }

  /* ---------- a janela ---------- */
  var STYLE_ID = "hcs-style";
  var STYLE = [
    ".hcs-ov{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.78);display:flex;align-items:center;justify-content:center;padding:18px;font-family:" + SANS + ";color:#fff}",
    ".hcs-box{display:flex;gap:16px;align-items:flex-start;max-width:100%;max-height:100%;overflow:auto}",
    ".hcs-prev{flex:none;background:#000;border-radius:14px;box-shadow:0 10px 40px rgba(0,0,0,.6);height:min(86vh,880px);aspect-ratio:9/16}",
    ".hcs-prev-embed{display:block;flex:1 1 0;min-width:0;width:100%;height:auto;aspect-ratio:auto;border-radius:36px;box-shadow:0 20px 40px rgba(0,0,0,.4)}",
    ".hcs-stage{display:flex;gap:10px;align-items:flex-start;width:100%;position:relative}",
    /* coluna de botões à esquerda do vídeo */
    ".hcs-rail{flex:none;width:50px;display:flex;flex-direction:column;align-items:center;gap:9px;position:relative;font-family:" + SANS + ";color:#fff}",
    ".hcs-rb{width:46px;border:0;border-radius:14px;background:rgba(255,255,255,.07);color:#fff;padding:9px 0 7px;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:4px;font:700 9px/1 " + MONO + ";letter-spacing:.08em;text-transform:uppercase;transition:background .15s}",
    ".hcs-rb svg{width:20px;height:20px;display:block}",
    ".hcs-rb:hover:not(:disabled){background:rgba(255,255,255,.15)}",
    ".hcs-rb.on{background:var(--hcs-a);color:#111}",
    ".hcs-rb.rec svg{color:#ff5a5f}.hcs-rb.rec.on{background:#ff5a5f;color:#fff}.hcs-rb.rec.on svg{color:#fff}",
    ".hcs-rb:disabled{opacity:.35;cursor:default}",
    ".hcs-dur{width:42px;padding:4px 0;margin-top:4px;white-space:nowrap;border-radius:999px;border:1px solid rgba(255,255,255,.14);background:transparent;color:rgba(255,255,255,.55);font:600 10px/1 " + MONO + ";cursor:pointer}",
    ".hcs-dur:hover:not(:disabled){color:#fff;border-color:rgba(255,255,255,.4)}.hcs-dur:disabled{opacity:.35;cursor:default}",
    ".hcs-pop{position:absolute;left:56px;bottom:0;width:244px;z-index:6;background:#17171a;border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:12px;box-shadow:0 14px 40px rgba(0,0,0,.55);display:none;flex-direction:column;gap:10px}",
    ".hcs-pop.open{display:flex}",
    ".hcs-chips{display:flex;gap:5px}",
    ".hcs-chip{flex:1;padding:6px 0;border-radius:8px;border:1px solid rgba(255,255,255,.14);background:transparent;color:#fff;font:700 11px/1 " + SANS + ";cursor:pointer}",
    ".hcs-chip.on{background:var(--hcs-a);color:#111;border-color:transparent}",
    ".hcs-trim{position:relative;height:36px;border-radius:9px;background:rgba(255,255,255,.08);touch-action:none;user-select:none}",
    ".hcs-wave{position:absolute;left:0;top:0;width:100%;height:100%;border-radius:9px;pointer-events:none}",
    ".hcs-win{position:absolute;top:0;bottom:0;box-sizing:border-box;border-radius:9px;border:2px solid var(--hcs-a);background:rgba(255,255,255,.14);cursor:grab}",
    ".hcs-win:active{cursor:grabbing}",
    ".hcs-pane .hcs-trim{height:84px}",
    ".hcs-head{position:absolute;top:0;bottom:0;width:2px;margin-left:-1px;background:#fff;box-shadow:0 0 6px rgba(0,0,0,.7);pointer-events:none;display:none}",
    ".hcs-big{flex:none;padding:15px 8px;font-size:13px}",
    ".hcs-drop.over{outline:2px dashed var(--hcs-a);outline-offset:4px;border-radius:10px}",
    ".hcs-note{font:500 11px/1.4 " + SANS + ";opacity:.6}",
    ".hcs-sec{padding:12px 9px 5px;font:800 10px/1 " + MONO + ";letter-spacing:.12em;text-transform:uppercase;opacity:.5}",
    ".hcs-read{font:600 11px/1.3 " + MONO + ";opacity:.7;text-align:center}",
    /* aba Templates */
    ".hcs-tpls{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}",
    ".hcs-tp{display:flex;flex-direction:column;gap:6px;align-items:stretch;padding:5px 5px 7px;border-radius:12px;border:1px solid rgba(255,255,255,.1);background:transparent;color:#fff;cursor:pointer;text-align:center;font:700 11px/1.2 " + SANS + "}",
    ".hcs-tp:hover:not(:disabled){background:rgba(255,255,255,.07)}.hcs-tp.on{border-color:var(--hcs-a);background:rgba(255,255,255,.09)}.hcs-tp:disabled{opacity:.45;cursor:default}",
    ".hcs-sz{display:block;min-height:12px;font-weight:600;font-size:10px;line-height:1.2;opacity:.65;margin-top:-3px}",
    ".hcs-tpth{width:100%;height:auto;border-radius:8px;background:#111;display:block}",
    /* painel à direita */
    ".hcs-side{width:340px;max-width:100%;background:#151517;border:1px solid rgba(255,255,255,.08);border-radius:14px;padding:16px;display:flex;flex-direction:column;gap:12px}",
    ".hcs-side.hcs-embed{width:auto;background:transparent;border:0;padding:0;gap:0}",
    ".hcs-h{display:flex;align-items:center;justify-content:space-between;font-weight:800;font-size:16px;margin-bottom:10px}",
    ".hcs-x{background:none;border:0;color:#fff;font-size:22px;cursor:pointer;opacity:.7;line-height:1}.hcs-x:hover{opacity:1}",
    ".hcs-tabs2{display:flex;gap:2px;border-bottom:1px solid rgba(255,255,255,.08)}",
    ".hcs-t2{flex:1 1 0;padding:9px 4px 10px;border:0;border-radius:10px 10px 0 0;background:transparent;color:rgba(255,255,255,.45);font:800 11px/1 " + SANS + ";letter-spacing:.3px;text-transform:uppercase;cursor:pointer;white-space:nowrap}",
    ".hcs-t2:hover:not(.on){color:rgba(255,255,255,.8)}.hcs-t2.on{background:rgba(255,255,255,.08);color:var(--hcs-a)}",
    ".hcs-pane{display:none;flex-direction:column;gap:10px;padding:14px 2px 6px}.hcs-pane.on{display:flex}",
    ".hcs-lb{font-size:11px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;opacity:.55;font-family:" + MONO + "}",
    ".hcs-lh{display:flex;align-items:center;justify-content:space-between;gap:8px}",
    ".hcs-lupa{width:30px;height:30px;border-radius:50%;border:0;background:rgba(255,255,255,.07);color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center}",
    ".hcs-lupa:hover,.hcs-lupa.on{background:rgba(255,255,255,.16)}.hcs-lupa svg{width:15px;height:15px}",
    ".hcs-find{width:100%;box-sizing:border-box;padding:10px 12px;border-radius:10px;border:0;outline:0;background:rgba(255,255,255,.08);color:#fff;font-size:13px;font-weight:600;display:none}",
    ".hcs-find.open{display:block}.hcs-find:focus{box-shadow:0 0 0 2px var(--hcs-a)}",
    ".hcs-list,.hcs-res{max-height:440px;overflow-y:auto;border-radius:10px;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.2) transparent}",
    ".hcs-res{display:none;background:rgba(0,0,0,.28)}",
    ".hcs-li{display:flex;align-items:center;gap:10px;width:100%;padding:7px 9px;border:0;border-radius:9px;background:transparent;color:#fff;text-align:left;cursor:pointer;position:relative}",
    ".hcs-li:hover{background:rgba(255,255,255,.08)}.hcs-li.on{background:rgba(255,255,255,.12);box-shadow:inset 3px 0 0 var(--hcs-a)}",
    ".hcs-th{flex:none;width:40px;height:40px;border-radius:6px;background:#26262a;overflow:hidden;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:15px;color:rgba(255,255,255,.4)}",
    ".hcs-th img{width:100%;height:100%;object-fit:cover;display:block}",
    ".hcs-li span.t{min-width:0;flex:1;display:flex;flex-direction:column;line-height:1.3}",
    ".hcs-li b{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".hcs-li i{font-style:normal;font-size:12px;opacity:.6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".hcs-n{flex:none;font:700 11px/1 " + MONO + ";opacity:.55}",
    ".hcs-vb{flex:none;padding:4px 6px;border-radius:6px;font:800 10px/1 " + MONO + ";letter-spacing:.3px;white-space:nowrap}",
    ".hcs-vb.ok{background:#2fbf71;color:#07210f}.hcs-vb.no{background:#e5484d;color:#fff}",
    ".hcs-rmsg{padding:10px 12px;font-size:12px;opacity:.7}",
    ".hcs-seg2{display:flex;gap:6px}",
    ".hcs-opt{flex:1;padding:9px 6px;border-radius:9px;border:1px solid rgba(255,255,255,.14);background:transparent;color:#fff;font:700 12px/1 " + SANS + ";cursor:pointer}",
    ".hcs-opt.on{background:var(--hcs-a);color:#111;border-color:transparent}",
    ".hcs-swatches{display:flex;flex-wrap:wrap;gap:8px}",
    ".hcs-st{font-size:12px;line-height:1.4;opacity:.75;min-height:18px;padding-top:6px}.hcs-st.err{color:#ff8a8f;opacity:1}",
    "@media (max-width:760px){.hcs-box{flex-direction:column;align-items:center}.hcs-prev{height:56vh}}"
  ].join("\n");

  function el(tag, props, kids) {
    var e = document.createElement(tag), k;
    for (k in (props || {})) {
      if (k === "text") e.textContent = props[k]; else if (k === "class") e.className = props[k]; else if (k === "html") e.innerHTML = props[k];
      else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), props[k]); else e.setAttribute(k, props[k]);
    }
    (kids || []).forEach(function (c) { if (c) e.appendChild(c); });
    return e;
  }
  var IC = {
    play: '<svg viewBox="0 0 24 24"><path d="M8 5l12 7-12 7z" fill="currentColor"/></svg>',
    stop: '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/></svg>',
    rec: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7" fill="currentColor"/></svg>',
    snd: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h4l5 4v-13l-5 4z" fill="currentColor"/><path d="M16.5 9a4.5 4.5 0 010 6M19 6.5a8 8 0 010 11"/></svg>',
    mute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h4l5 4v-13l-5 4z" fill="currentColor"/><path d="M17 9.5l4.5 5M21.5 9.5l-4.5 5"/></svg>',
    lupa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.8-4.8"/></svg>'
  };
  function railBtn(icon, label, cls, onclick, title) {
    var b = el("button", { class: "hcs-rb" + (cls ? " " + cls : ""), type: "button", title: title || label, "aria-label": title || label, onclick: onclick });
    b.innerHTML = icon + "<span></span>"; b.lastChild.textContent = label;
    b.setIcon = function (i) { b.firstChild.outerHTML = i; };
    b.setLabel = function (t) { b.lastChild.textContent = t; };
    return b;
  }

  var S = null;   // estado da janela (ou do bloco embutido) aberta
  var infoCache = {};   // faixa → dados do Deezer; sobrevive a fechar/abrir, pra não procurar tudo de novo ao trocar de modo

  /* O que a pessoa escolheu fica guardado enquanto o site está aberto (só na memória: recarregou, zera), pra trocar de aba sem perder. */
  var KEEP = null, KEEP_KEYS = ["clipStart", "clipLen", "muted", "local", "tab", "colorMode", "custom"];
  function keepSave() {
    var k = { user: S.user, sec: S.songSec, sel: S.songSel, picked: S.pickedSong, info: S.pickedSong ? S.info[tkey(S.pickedSong)] : null };
    KEEP_KEYS.forEach(function (n) { k[n] = S[n]; });
    KEEP = k;
  }
  function keepName() { return "share|" + (S ? S.user : ""); }
  function keepPersist() {   // guarda por 1 hora (o arquivo de música inteira não: só o resto)
    if (!S || S.closed || !window.HCKeep) return;
    try { keepSave(); var c = Object.assign({}, KEEP); c.local = null; HCKeep.put(keepName(), c); } catch (e) { /* ok */ }
  }
  setInterval(keepPersist, 2000);
  function keepLoad() {
    if ((!KEEP || KEEP.user !== S.user) && window.HCKeep) { var rk = HCKeep.get(keepName()); if (rk && rk.user === S.user) KEEP = rk; }
    var k = KEEP; if (!k || k.user !== S.user) return;
    KEEP_KEYS.forEach(function (n) { S[n] = k[n]; });
    if (k.picked) { S.pickedSong = k.picked; if (k.info) S.info[tkey(k.picked)] = k.info; return; }
    if (!k.sel) return;
    var key = tkey(k.sel), same = function (t) { return tkey(t) === key; };
    var m = S.mtracks.filter(same)[0], all = S.tracks.filter(same)[0];
    if (m && (k.sec === "m" || !all)) { S.songSel = m; S.songSec = "m"; }
    else if (all) { S.songSel = all; S.songSec = "a"; }
    else S.pickedSong = k.sel;   // saiu das listas (mudou o mês): continua escolhida, no topo
  }
  function open(o) {
    if (S) close();
    var th = o.theme || {}, emb = o.embed || null;
    H = o.ratio > 0 ? clamp(Math.round(W * o.ratio), 1700, 1920) : 1920;
    S = {
      o: o, embed: emb, user: o.user || "", tracks: (o.tracks || []).filter(function (t) { return t && t.name; }),
      info: Object.assign({}, infoCache), songSel: null, songSec: "m", mtracks: [], local: null, tab: "song", colorMode: "card", custom: null, tpl: tplLoad(), dsz: dszLoad(), lens: {}, dat: null, thumbRun: "", thumbDone: "",
      clipLen: 30, clipStart: 0, muted: false, scenes: {}, running: null, closed: false, lookupDone: 0, lookupTotal: 0, lookupFinished: false, coverTick: 0, listSig: "",
      accent: css(parseTriplet(th.destaque, [149, 86, 55]))
    };
    if (!S.tracks.length) { if (!emb) alert("Carregue um mês com músicas antes de compartilhar."); S = null; return false; }
    S.mtracks = monthTracksOf(S.tracks, o.monthTracks || []);
    S.songSec = S.mtracks.length ? "m" : "a";
    keepLoad();
    S.colorMode = "card"; S.custom = null; if (S.tab === "colors") S.tab = "song";   // sem aba Cores: o vídeo usa sempre as cores do card (guardado de antes não vale)
    if (!document.getElementById(STYLE_ID)) { var st = el("style", { id: STYLE_ID }); st.textContent = STYLE; document.head.appendChild(st); }
    buildUi();
    render();
    lookupAll();
    return true;
  }
  // Faixas do mês escolhido: pega o álbum/capa que o histórico já tem e troca a contagem pela do mês.
  function monthTracksOf(all, mon) {
    var by = {}; all.forEach(function (t) { by[tkey(t)] = t; });
    return (mon || []).filter(function (m) { return m && m.name && m.count > 0; }).map(function (m) {
      var base = by[tkey(m)];
      return base ? Object.assign({}, base, { count: m.count }) : { artist: m.artist, name: m.name, count: m.count };
    }).sort(function (a, b) { return b.count - a.count; });
  }
  function close() {
    if (!S) return;
    keepSave(); keepPersist();
    S.closed = true; stopClip(true); apStop(); try { if (AP.ac) AP.ac.close(); } catch (e) { /* ok */ } AP.ac = null; AP.buf = null; AP.key = "";
    if (S.ov && S.ov.parentNode) S.ov.parentNode.removeChild(S.ov);
    (S.mounted || []).forEach(function (n) { if (n && n.parentNode) n.parentNode.removeChild(n); });
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("mousedown", onDocDown, true);
    S = null;
  }
  function onKey(e) { if (e.key === "Escape") { e.stopPropagation(); close(); } }
  function onDocDown(e) { if (S && S.$ && S.$.pop.classList.contains("open") && !S.$.rail.contains(e.target)) S.$.pop.classList.remove("open"); }

  function hex2(rgb) { return "#" + rgb.map(function (v) { var h = clamp(Math.round(v), 0, 255).toString(16); return h.length < 2 ? "0" + h : h; }).join(""); }
  function unhex(h) { var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(h || ""); return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [0, 0, 0]; }
  function setCustom(fundo, dest) {   // cores escolhidas na aba Cores (mesmo formato das do card: "r, g, b")
    S.custom = { fundo: fundo.map(Math.round).join(","), destaque: dest.map(Math.round).join(",") };
    S.colorMode = "custom"; S.scenes = {};
    refresh(); if (!S.running) render();
  }

  function buildUi() {
    var $ = {};
    S.$ = $;
    $.cv = el("canvas", { class: "hcs-prev", width: "540", height: String(Math.round(540 * H / W)) });

    /* --- coluna de botões (à esquerda do vídeo) --- */
    $.play = railBtn(IC.play, "Prévia", "", function () { playClip(false); }, "Prévia: tocar / parar");
    $.rec = railBtn(IC.rec, "Gravar", "rec", function () { playClip(true); }, "Gravar o vídeo e baixar");
    $.snd = railBtn(IC.snd, "Som", "", function () { S.muted = !S.muted; refresh(); }, "Ligar / desligar o som do vídeo");
    $.dur = el("button", { class: "hcs-dur", type: "button", title: "Duração do vídeo: toque pra alternar entre 15 s e 30 s", onclick: function () { S.clipLen = S.clipLen === 30 ? 15 : 30; refresh(); } });
    $.at = el("button", { class: "hcs-dur", type: "button", title: "Onde o trecho começa na música (abre a aba Inserir)", onclick: function () { S.tab = "clip"; closeSearch(); refresh(); } });
    $.wave = el("canvas", { class: "hcs-wave", width: "480", height: "96" });
    $.win = el("div", { class: "hcs-win" });
    $.head = el("div", { class: "hcs-head" });   // risquinho que anda durante a prévia automática
    $.trim = el("div", { class: "hcs-trim" }, [$.wave, $.win, $.head]);
    $.read = el("div", { class: "hcs-read" });
    $.note = el("div", { class: "hcs-note" });
    $.file = el("input", { type: "file", accept: "audio/*", style: "display:none", onchange: function () { onLocalFile(); } });
    $.fileBtn = el("button", { class: "hcs-opt hcs-big", type: "button", onclick: function () { apUnlock(); $.file.click(); } });
    $.noLocal = el("button", { class: "hcs-opt", type: "button", text: "Voltar ao trecho do Deezer", onclick: function () { apStop(); S.local = null; S.clipStart = 0; refresh(); if (S.tpl !== "disc") scheduleRender(); apSchedule(); } });
    $.pop = el("div", { class: "hcs-pop" });   // não é mais mostrado (o controle do começo agora é a aba Inserir); fica só pra os outros trechos do código não quebrarem
    bindTrim();
    $.len15 = el("button", { class: "hcs-opt", type: "button", text: "15 s", onclick: function () { S.clipLen = 15; refresh(); apSchedule(); } });
    $.len30 = el("button", { class: "hcs-opt", type: "button", text: "30 s", onclick: function () { S.clipLen = 30; refresh(); apSchedule(); } });
    $.paneClip = el("div", { class: "hcs-pane hcs-drop" }, [
      el("div", { class: "hcs-lb", text: "Inserir música" }), $.fileBtn, $.noLocal, $.file,
      el("div", { class: "hcs-lb", text: "Onde o trecho começa" }), $.trim, $.read,
      el("div", { class: "hcs-seg2" }, [$.len15, $.len30]),
      el("div", { class: "hcs-note", text: "Arraste a janela (ou toque na barra) e solte: a prévia toca sozinha do ponto escolhido. Se mexer de novo, ela recomeça dali." }),
      $.note]);
    ["dragenter", "dragover"].forEach(function (ev) { $.paneClip.addEventListener(ev, function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") >= 0) { e.preventDefault(); $.paneClip.classList.add("over"); } }); });
    $.paneClip.addEventListener("dragleave", function () { $.paneClip.classList.remove("over"); });
    $.paneClip.addEventListener("drop", function (e) {
      $.paneClip.classList.remove("over");
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (!f) return;
      e.preventDefault(); apUnlock(); onLocalFile(f);
    });
    $.rail = el("div", { class: "hcs-rail" }, [$.play, $.rec, $.snd, $.dur, $.at]);

    /* --- abas: Música | Inserir | Templates (as cores do vídeo seguem as do card: escolha na aba Card) --- */
    $.tabs = [["song", "Música"], ["clip", "Inserir"], ["tpl", "Templates"]].map(function (p) {
      return el("button", { class: "hcs-t2", type: "button", text: p[1], onclick: function () {
        S.tab = p[0]; if (p[0] !== "song") closeSearch(); if (p[0] !== "clip") apStop(); refresh(); } });
    });
    $.lb = el("div", { class: "hcs-lb" });
    $.lupa = el("button", { class: "hcs-lupa", type: "button", title: "Buscar música", "aria-label": "Buscar música", onclick: toggleSearch });
    $.lupa.innerHTML = IC.lupa;
    $.find = el("input", { class: "hcs-find", type: "search", autocomplete: "off", oninput: onFind, onkeydown: function (e) { if (e.key === "Escape") { e.stopPropagation(); closeSearch(); } } });
    $.res = el("div", { class: "hcs-res" });
    $.list = el("div", { class: "hcs-list" });
    $.paneList = el("div", { class: "hcs-pane" }, [el("div", { class: "hcs-lh" }, [$.lb, $.lupa]), $.find, $.res, $.list]);

    /* --- aba Cores: as do álbum, as do card, ou as mesmas bolinhas e seletores da aba Cores do card --- */
    $.cmCover = el("button", { class: "hcs-opt", type: "button", text: "Cores do álbum", onclick: function () { S.colorMode = "cover"; S.scenes = {}; refresh(); if (!S.running) render(); } });
    $.cmCard = el("button", { class: "hcs-opt", type: "button", text: "Cores do card", onclick: function () { S.colorMode = "card"; S.scenes = {}; refresh(); if (!S.running) render(); } });
    $.swatches = el("div", { class: "hcs-swatches" });
    var seen = {};
    Array.prototype.forEach.call(document.querySelectorAll("#theme-presets .theme-swatch, #black-theme-presets .theme-swatch"), function (src) {
      var f = parseTriplet(src.getAttribute("data-fundo"), null), d = parseTriplet(src.getAttribute("data-destaque"), null);
      if (!f || !d || seen[f + "|" + d]) return; seen[f + "|" + d] = 1;
      var b = el("button", { type: "button", class: "theme-swatch", title: src.getAttribute("title") || "", onclick: function () { pickerSync(f, d); setCustom(f, d); } });
      b.setAttribute("style", src.getAttribute("style") || ""); b.dataset.f = f.join(","); b.dataset.d = d.join(",");
      $.swatches.appendChild(b);
    });
    var th0 = S.o.theme || {};
    $.inFundo = el("input", { type: "color", value: hex2(parseTriplet(th0.fundo, [44, 16, 5])), oninput: function () { setCustom(unhex($.inFundo.value), unhex($.inDest.value)); } });
    $.inDest = el("input", { type: "color", value: hex2(parseTriplet(th0.destaque, [149, 86, 55])), oninput: function () { setCustom(unhex($.inFundo.value), unhex($.inDest.value)); } });
    function pickerSync(f, d) { $.inFundo.value = hex2(f); $.inDest.value = hex2(d); }
    $.paneColors = el("div", { class: "hcs-pane" }, [
      el("div", { class: "hcs-lb", text: "Fundo do vídeo" }),
      el("div", { class: "hcs-seg2" }, [$.cmCover, $.cmCard]),
      $.swatches.childNodes.length ? el("div", { class: "hcs-lb", text: "Ou escolha as cores" }) : null,
      $.swatches,
      el("div", { class: "color-pickers" }, [
        el("label", { class: "color-picker-row" }, [el("span", { text: "Fundo" }), $.inFundo]),
        el("label", { class: "color-picker-row" }, [el("span", { text: "Destaque" }), $.inDest])
      ])
    ]);
    /* --- aba Templates: cada modelo aparece com a música de verdade (miniatura feita na hora) --- */
    $.tplCv = {}; $.tplBtn = {}; $.tplSz = {};
    var grid = el("div", { class: "hcs-tpls" });
    TPL_ORDER.forEach(function (id) {
      var cv = el("canvas", { class: "hcs-tpth", width: "150", height: String(Math.round(150 * H / W)) });
      var b = el("button", { class: "hcs-tp", type: "button", title: TPL_SUB[id], onclick: function () { pickTpl(id); } }, [cv, el("b", { text: TPL_NAME[id] }), $.tplSz[id] = el("small", { class: "hcs-sz" })]);
      $.tplCv[id] = cv; $.tplBtn[id] = b; grid.appendChild(b);
    });
    $.paneTpl = el("div", { class: "hcs-pane" }, [el("div", { class: "hcs-lb", text: "Modelo do vídeo" }), grid,
      el("div", { class: "hcs-note", text: "O Disco é o desenho de sempre. Só o iPhone tem barra de tempo (a do trecho). Em Vinil e Capa, enquadrados ou não, toque de novo no modelo pra trocar o tamanho (médio, grande, pequeno)." })]);
    $.st = el("div", { class: "hcs-st" });
    var side = el("div", { class: "hcs-side" }, [
      el("div", { class: "hcs-h" }, [el("span", { text: "Compartilhar" }), el("button", { class: "hcs-x", type: "button", text: "×", title: "Fechar (Esc)", onclick: close })]),
      el("div", { class: "hcs-tabs2" }, $.tabs), $.paneList, $.paneClip, $.paneTpl, $.st
    ]);
    document.addEventListener("mousedown", onDocDown, true);
    if (S.embed) {
      side.removeChild(side.firstChild);   // sem título nem ×
      side.classList.add("hcs-embed");
      side.style.setProperty("--hcs-a", "rgb(var(--color-destaque))");
      $.stage = el("div", { class: "hcs-stage" }, [$.rail, $.cv]);
      $.stage.style.setProperty("--hcs-a", "rgb(var(--color-destaque))");
      $.cv.classList.add("hcs-prev-embed");
      S.embed.stage.appendChild($.stage); S.embed.side.appendChild(side);
      S.mounted = [$.stage, side];
      refresh();
      return;
    }
    S.ov = el("div", { class: "hcs-ov", onmousedown: function (e) { if (e.target === S.ov) close(); } }, [el("div", { class: "hcs-box" }, [$.rail, $.cv, side])]);
    S.ov.style.setProperty("--hcs-a", S.accent);
    document.documentElement.appendChild(S.ov);   // fora do <body>, que tem zoom
    document.addEventListener("keydown", onKey, true);
    refresh();
  }

  /* ---------- onde o trecho começa (arrasta a janela; ou toca na barra) ---------- */
  function hasLocal() { var tr = clipTrack(); return !!(S.local && tr && S.local.key === tkey(tr)); }
  function trackTotal() { return hasLocal() ? Math.max(1, S.local.buf.duration) : 30; }   // música inteira (arquivo) ou os 30 s do Deezer
  function drawWave() {
    var $ = S.$, c = $.wave, x = c.getContext("2d"), loc = hasLocal(), key = loc ? S.local.key : "";
    if ($.waveKey === key) return; $.waveKey = key;
    x.clearRect(0, 0, c.width, c.height);
    if (!loc) return;
    var pk = S.local.peaks, bw = c.width / pk.length;
    x.fillStyle = "rgba(255,255,255,.4)";
    pk.forEach(function (v, i) { var h = Math.max(2, v * (c.height - 14)); x.fillRect(i * bw + 0.5, (c.height - h) / 2, Math.max(1, bw - 1), h); });
  }
  function drawTrim() {
    var $ = S.$, tot = trackTotal(), len = Math.min(S.clipLen, tot), loc = hasLocal();
    S.clipStart = clamp(Math.round(S.clipStart), 0, Math.max(0, Math.floor(tot - len)));
    $.win.style.left = (S.clipStart / tot * 100) + "%"; $.win.style.width = (len / tot * 100) + "%";
    $.read.textContent = mmss(S.clipStart) + " → " + mmss(S.clipStart + len) + "  ·  " + Math.round(len) + " s  ·  de " + mmss(tot);
    $.dur.textContent = S.clipLen + "s"; $.at.textContent = "▸" + mmss(S.clipStart);
    $.note.textContent = loc ? "Música inteira: " + S.local.name : "Sem arquivo, vale só o trecho de 30 s que o Deezer entrega. Pra escolher o começo na música inteira, insira o arquivo dela.";
    $.fileBtn.textContent = loc ? "Trocar a música" : "Inserir música";
    $.noLocal.style.display = loc ? "" : "none";
    drawWave();
  }
  function bindTrim() {
    var $ = S.$, drag = null;
    $.win.addEventListener("pointerdown", function (e) {
      if (S.running) return;
      apUnlock(); apStop();
      drag = { x: e.clientX, w: $.trim.clientWidth || 200, start: S.clipStart };
      try { $.win.setPointerCapture(e.pointerId); } catch (x) { /* ok */ }
      e.preventDefault();
    });
    $.win.addEventListener("pointermove", function (e) {
      if (!drag) return;
      S.clipStart = drag.start + (e.clientX - drag.x) / drag.w * trackTotal();
      drawTrim(); if (S.tpl !== "disc") scheduleRender();
      apSchedule();   // mexeu: para o som e recomeça do ponto novo quando parar
    });
    function end() { if (drag) apSchedule(); drag = null; }
    $.win.addEventListener("pointerup", end); $.win.addEventListener("pointercancel", end);
    $.trim.addEventListener("pointerdown", function (e) {   // tocar na barra leva a janela pra lá
      if (S.running || e.target === $.win) return;
      apUnlock();
      var r = $.trim.getBoundingClientRect(), tot = trackTotal();
      S.clipStart = (e.clientX - r.left) / (r.width || 1) * tot - Math.min(S.clipLen, tot) / 2;
      drawTrim(); if (S.tpl !== "disc") scheduleRender();
      apSchedule();
    });
  }
  /* ---------- prévia automática (só o som, a partir do ponto escolhido) ----------
     Mexeu na janela: o som para. Soltou e ficou ~0,35 s parado: toca do ponto escolhido (até o fim do trecho). Mexeu de novo: recomeça do novo ponto. */
  var AP = { ac: null, node: null, timer: 0, tok: 0, raf: 0, key: "", buf: null };
  var AP_WAIT = 350;
  function apUnlock() {   // o celular só libera o som dentro de um toque: cria e acorda o áudio já no toque
    var AC = root.AudioContext || root.webkitAudioContext; if (!AC) return;
    try { if (!AP.ac) AP.ac = new AC(); if (AP.ac.state === "suspended") AP.ac.resume(); } catch (e) { /* segue sem prévia */ }
  }
  function apStop() {
    clearTimeout(AP.timer); AP.tok++; cancelAnimationFrame(AP.raf);
    try { if (AP.node) { AP.node.onended = null; AP.node.stop(); } } catch (e) { /* já parou */ }
    AP.node = null;
    if (S && S.$ && S.$.head) S.$.head.style.display = "none";
  }
  function apSchedule() {
    if (!S || !S.$ || S.running || S.tab !== "clip") return;
    apStop(); AP.timer = setTimeout(apPlay, AP_WAIT);
  }
  async function apPlay() {
    var me = S; if (!me || !me.$ || me.running || me.tab !== "clip") return;
    var tok = ++AP.tok, tr = clipTrack(); if (!tr) return;
    if (me.muted) { setStatus("O som está desligado (botão Som). Ligue pra ouvir a prévia."); return; }
    apUnlock(); var ac = AP.ac; if (!ac) return;
    var buf = null;
    if (hasLocal()) buf = me.local.buf;
    else {
      var key = tkey(tr);
      if (AP.key === key && AP.buf) buf = AP.buf;
      else {
        try {
          setStatus("Carregando o trecho do Deezer…");
          var url = await previewUrlFor(tr);
          if (!S || S !== me || tok !== AP.tok) return;
          if (!url) { setStatus("O Deezer não tem trecho dessa música. Insira o arquivo dela pra ouvir.", true); return; }
          buf = await previewBuf(tr, ac, url);
          AP.key = key; AP.buf = buf;
        } catch (e) { if (S === me && tok === AP.tok) setStatus("Não consegui carregar o trecho pra prévia: " + (e && e.message || e), true); return; }
        if (!S || S !== me || tok !== AP.tok) return;
        setStatus("");
      }
    }
    if (me.tab !== "clip" || me.running) return;
    var len = Math.min(me.clipLen, buf.duration), start = clamp(me.clipStart, 0, Math.max(0, buf.duration - len)), tot = trackTotal();
    try { if (ac.state === "suspended") await ac.resume(); } catch (e) { /* segue */ }
    if (S !== me || tok !== AP.tok) return;
    var node = ac.createBufferSource(), g = ac.createGain(), t0 = ac.currentTime;
    node.buffer = buf; node.connect(g); g.connect(ac.destination);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(1, t0 + 0.04);   // entrada e saída suaves (sem estalo)
    g.gain.setValueAtTime(1, t0 + Math.max(0.05, len - 0.08)); g.gain.linearRampToValueAtTime(0, t0 + len);
    AP.node = node;
    node.onended = function () { if (AP.node === node) { AP.node = null; cancelAnimationFrame(AP.raf); if (S && S.$) S.$.head.style.display = "none"; } };
    node.start(0, start, len);
    var head = me.$.head; head.style.display = "block";
    (function tick() {
      if (AP.node !== node || !S || S !== me) return;
      var el0 = ac.currentTime - t0; head.style.left = ((start + el0) / tot * 100) + "%";
      AP.raf = requestAnimationFrame(tick);
    })();
  }
  // Arquivo da música inteira (do computador): é a única forma de escolher o começo na música toda.
  async function onLocalFile(dropped) {
    var $ = S.$, me = S, f = (dropped && dropped.name ? dropped : null) || ($.file.files && $.file.files[0]), tr = clipTrack();
    apStop();
    if (!f || !tr) return;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) { setStatus("Este navegador não abre arquivos de áudio.", true); return; }
    setStatus("Lendo “" + f.name + "”…");
    var ac = new AC();
    try {
      var buf = await ac.decodeAudioData(await f.arrayBuffer());
      if (S !== me) return;
      var ch = buf.getChannelData(0), N = 240, step = Math.max(1, Math.floor(ch.length / N)), pk = [], mx = 0, i, j;
      for (i = 0; i < N; i++) {
        var m = 0, a1 = Math.min(ch.length, i * step + step);
        for (j = i * step; j < a1; j += 8) { var v = Math.abs(ch[j]); if (v > m) m = v; }
        pk.push(m); if (m > mx) mx = m;
      }
      me.local = { key: tkey(tr), name: f.name.replace(/\.[^.]+$/, ""), buf: buf, peaks: pk.map(function (v) { return mx ? v / mx : 0; }) };
      me.clipStart = 0;
      setStatus("Música carregada (" + mmss(buf.duration) + "). Arraste a janela pra escolher onde o trecho começa.");
      refresh(); if (me.tpl !== "disc" && !me.running) scheduleRender();
      me.tab = "clip"; refresh(); apSchedule();
    } catch (e) { setStatus("Não consegui abrir esse arquivo de áudio.", true); }
    finally { try { ac.close(); } catch (e2) { /* ok */ } try { $.file.value = ""; } catch (e3) { /* ok */ } }
  }

  function curSong() { return S.pickedSong || S.songSel || S.mtracks[0] || S.tracks[0]; }
  function setStatus(t, err) { if (!S || !S.$) return; S.$.st.textContent = t || ""; S.$.st.className = "hcs-st" + (err ? " err" : ""); }

  /* ---------- lista de seleção ---------- */
  var LIST_MAX = 30;
  function caaUrl(t) { return t && t.caaId && t.caaMbid ? "https://coverartarchive.org/release/" + t.caaMbid + "/" + t.caaId + "-500.jpg" : ""; }
  function thumb(url, initial) {
    var th = el("div", { class: "hcs-th" }), sp = el("span", { text: initial || "♪" });
    th.appendChild(sp);
    if (url) {   // a imagem entra na tela escondida e só aparece quando carrega (senão fica a inicial)
      var im = el("img", { src: "/img?u=" + enc(url), alt: "" });
      im.style.display = "none"; im.onload = function () { sp.style.display = "none"; im.style.display = ""; };
      th.appendChild(im);
    }
    return th;
  }
  function vbEl(v, title, text) { return el("span", { class: "hcs-vb " + v, title: title, text: text }); }
  function pvMark(k, v, msg) { if (!S || !k) return; S.pv = S.pv || {}; S.pvMsg = S.pvMsg || {}; if (S.pv[k] === v && S.pvMsg[k] === (msg || "")) return; S.pv[k] = v; S.pvMsg[k] = msg || ""; S.pvN = (S.pvN || 0) + 1; if (S.$) refresh(); }
  function pvBadge(k) {   // OK = o Deezer tem trecho dessa música (confirmado quando já baixou); vermelho = não tem ou o download falhou
    var v = S.pv && S.pv[k], inf = S.info && S.info[k], derived = false;
    if (!v && inf && !inf._fail) { v = inf.preview ? "ok" : "no"; derived = true; }
    if (!v) return null;
    if (v === "ok") return vbEl("ok", derived ? "O Deezer tem trecho dessa música (ele é baixado quando você toca)" : "Trecho do Deezer carregado", "OK");
    if (v === "dl") return vbEl("no", "O trecho existe, mas o download falhou" + (S.pvMsg && S.pvMsg[k] ? " [" + S.pvMsg[k] + "]" : "") + ". Tente de novo", "falhou");
    return vbEl("no", "O Deezer não tem trecho dessa música. Insira o arquivo dela na aba Inserir pra ouvir", "sem prévia");
  }
  function listItem(url, initial, title, sub, count, on, onclick, badge) {
    return el("button", { class: "hcs-li" + (on ? " on" : ""), type: "button", onclick: onclick }, [
      thumb(url, initial), el("span", { class: "t" }, [el("b", { text: title }), el("i", { text: sub })]), count ? el("span", { class: "hcs-n", text: count + "×" }) : null, badge || null]);
  }
  function secHead(text) { return el("div", { class: "hcs-sec", text: text }); }
  function monthTitle() { var l = String(S.o.monthLabel || S.o.monthName || "").toLowerCase(); return l ? "Mais ouvidas de " + l : "Mais ouvidas do mês"; }
  function renderList() {
    var $ = S.$, box = $.list, cs = curSong();
    var sig = [cs ? tkey(cs) + "|" + cs.count : "", S.pickedSong ? 1 : 0, S.songSec, S.lookupDone, S.mtracks.length, S.pvN || 0].join("|");
    if (sig === S.listSig) return; S.listSig = sig;
    var keep = box.scrollTop; box.innerHTML = "";
    if (S.pickedSong) { var p = S.pickedSong, pinf = S.info[tkey(p)] || {};
      box.appendChild(listItem(pinf.cover, (p.name || "?").charAt(0).toUpperCase(), p.name, p.artist + " · buscada", p.count, true, function () {}, pvBadge(tkey(p)))); }
    var add = function (title, arr, sec) {
      if (!arr.length) return;
      box.appendChild(secHead(title));
      arr.slice(0, LIST_MAX).forEach(function (t) {
        var inf = S.info[tkey(t)] || {};
        box.appendChild(listItem(caaUrl(t) || inf.cover, (t.name || "?").charAt(0).toUpperCase(), t.name, t.artist, t.count, !S.pickedSong && cs === t, function () { if (S.running) return; S.songSel = t; S.songSec = sec; S.pickedSong = null; S.scenes = {}; setStatus(""); refresh(); render(); }, pvBadge(tkey(t))));
      });
    };
    add(monthTitle(), S.mtracks, "m");
    add("De todos os tempos", S.tracks, "a");
    box.scrollTop = keep;
  }

  // Atualiza botões, abas e textos.
  function refresh() {
    var $ = S.$, busy = !!S.running, tab = S.tab;
    $.tabs.forEach(function (b, i) { b.classList.toggle("on", ["song", "clip", "tpl"][i] === tab); });
    $.paneList.classList.toggle("on", tab === "song"); $.paneClip.classList.toggle("on", tab === "clip");
    $.len15.classList.toggle("on", S.clipLen === 15); $.len30.classList.toggle("on", S.clipLen === 30); $.len15.disabled = $.len30.disabled = busy; $.paneTpl.classList.toggle("on", tab === "tpl"); $.paneColors.classList.toggle("on", tab === "colors");
    TPL_ORDER.forEach(function (id) { $.tplBtn[id].classList.toggle("on", S.tpl === id); $.tplBtn[id].disabled = busy; $.tplSz[id].textContent = isDisc(id) && S.tpl === id ? DSZ[S.dsz - 1][0] : ""; });
    if (tab === "tpl") scheduleThumbs();
    $.lb.textContent = "Músicas";
    $.find.placeholder = "Buscar uma música…";
    $.cmCover.classList.toggle("on", S.colorMode === "cover"); $.cmCard.classList.toggle("on", S.colorMode === "card");
    var cu = S.colorMode === "custom" && S.custom ? S.custom : null;
    Array.prototype.forEach.call($.swatches.children, function (b) { b.classList.toggle("is-active", !!cu && b.dataset.f === cu.fundo && b.dataset.d === cu.destaque); });
    if (tab === "song") renderList();
    var recOn = !!(S.running && S.running.record), prevOn = !!(S.running && !S.running.record);
    $.play.setIcon(prevOn ? IC.stop : IC.play); $.play.setLabel(prevOn ? "Parar" : "Prévia"); $.play.classList.toggle("on", prevOn);
    $.rec.setIcon(recOn ? IC.stop : IC.rec); $.rec.setLabel(recOn ? "Parar" : "Gravar"); $.rec.classList.toggle("on", recOn);
    $.play.disabled = recOn; $.rec.disabled = prevOn;
    $.snd.setIcon(S.muted ? IC.mute : IC.snd); $.snd.setLabel(S.muted ? "Mudo" : "Som"); $.snd.disabled = busy;
    $.dur.disabled = busy; $.at.disabled = busy; if (busy) $.pop.classList.remove("open");
    $.find.disabled = busy;
    drawTrim();
  }

  /* ---------- lupa: buscar uma música ou álbum qualquer ---------- */
  var findTimer = null, findTok = 0;
  function toggleSearch() {
    var $ = S.$, on = !$.find.classList.contains("open");
    $.find.classList.toggle("open", on); $.lupa.classList.toggle("on", on);
    if (on) $.find.focus(); else closeSearch();
  }
  function closeSearch() {
    if (!S || !S.$) return;
    var $ = S.$; findTok++; clearTimeout(findTimer);
    $.find.value = ""; $.find.classList.remove("open"); $.lupa.classList.remove("on");
    showResults([], "");
  }
  function onFind() {
    clearTimeout(findTimer);
    var q = S.$.find.value.trim();
    if (q.length < 2) { findTok++; showResults([], ""); return; }
    findTimer = setTimeout(function () { runFind(q); }, 350);
  }
  async function runFind(q) {
    var tok = ++findTok, me = S;
    showResults([], "Buscando…");
    try {
      var r = await fetch("/track-search?q=" + enc(q)), j = r.ok ? await r.json() : null;
      if (!S || me !== S || tok !== findTok) return;
      var list = (j && j.tracks) || [];
      showResults(list.slice(0, 12), list.length ? "" : "Nenhuma música encontrada.");
    } catch (e) { if (S && me === S && tok === findTok) showResults([], "Não consegui buscar agora."); }
  }
  function showResults(list, msg) {
    var box = S.$.res; box.innerHTML = "";
    if (msg) box.appendChild(el("div", { class: "hcs-rmsg", text: msg }));
    list.forEach(function (a) {
      box.appendChild(listItem(a.cover, (a.title || "?").charAt(0).toUpperCase(), a.title, a.artist + (a.album ? " · " + a.album : ""), 0, false, function () { pickSong(a); }, vbEl(a.preview ? "ok" : "no", a.preview ? "O Deezer tem trecho dessa música" : "O Deezer não tem trecho dessa música", a.preview ? "OK" : "sem prévia")));
    });
    var showing = !!(list.length || msg);
    box.style.display = showing ? "block" : "none"; S.$.list.style.display = showing ? "none" : "";
  }
  function pickSong(a) {
    if (!S || S.running) return;
    var na = normName(a.artist), nt = looseTitle(a.title), count = 0;
    S.tracks.forEach(function (t) {
      if (sameArtist(normName(t.artist), na) && looseTitle(t.name) === nt) count += t.count;
    });
    S.pickedSong = { artist: a.artist, name: a.title, count: count };
    S.info[tkey(S.pickedSong)] = { album: a.album || "", albumId: a.albumId || 0, cover: a.cover || "", preview: a.preview || "" };
    closeSearch(); S.scenes = {};
    setStatus(count ? "" : "Essa música não está no histórico salvo (os últimos 13 meses).");
    refresh(); render();
  }
  // Comparações mais tolerantes: sem acento, sem (feat. …), sem (Remastered), sem pontuação, sem artigo no começo do nome.
  function normName(s) { return norm(s).replace(/^(the|os|as|o|a|los|las|el|la|le|les|der|die|das) /, "").replace(/ /g, ""); }
  function looseTitle(t) {
    var c = String(t || "").replace(/\s*[\(\[][^)\]]*[\)\]]/g, "").replace(/\s+[-–]\s+.*$/, "").replace(/\s+(feat|ft|featuring|with)\.?\s+.*$/i, "");
    return norm(c || t);
  }
  function sameArtist(a, b) { return !!a && !!b && (a === b || (a.length > 3 && b.length > 3 && (a.indexOf(b) >= 0 || b.indexOf(a) >= 0))); }

  /* ---------- procurar álbum, capa e trecho no Deezer ---------- */
  async function fetchInfo(track, wantPreview, bg, fresh) {
    for (var a = 0; a < 3; a++) {   // até 3 tentativas: o Deezer às vezes recusa ou demora
      try {
        var r = await fetch("/track-info?artist=" + enc(track.artist) + "&track=" + enc(track.name) + (wantPreview ? "&preview=1" : "") + (bg ? "&bg=1" : "") + (fresh ? "&fresh=1" : ""));
        if (r.ok) return await r.json();
      } catch (e) { /* tenta de novo */ }
      await new Promise(function (ok) { setTimeout(ok, 600 * (a + 1)); });
    }
    return null;
  }
  // Álbuns: primeiro o que o ListenBrainz guardou em cada escuta (nome + capa do Cover Art Archive), de TODO o histórico salvo;
  // as faixas sem álbum no ListenBrainz caem no Deezer (só as mais ouvidas, pra não pesar).
  var renderTimer = null;
  function scheduleRender() { clearTimeout(renderTimer); renderTimer = setTimeout(function () { if (S && !S.running) render(); }, 200); }
  async function lookupAll() {
    var me = S, seenT = {}, list = [], next = 0, failed = [];
    me.mtracks.slice(0, LIST_MAX).concat(me.tracks.slice(0, LOOKUP_MAX)).forEach(function (t) { var k = tkey(t); if (!seenT[k]) { seenT[k] = 1; list.push(t); } });
    var N = list.length;
    me.lookupTotal = N;
    async function worker() {
      while (next < N && !me.closed) {
        var i = next++, t = list[i], inf = me.info[tkey(t)] || await fetchInfo(t, false, true);
        if (inf) infoCache[tkey(t)] = inf;
        if (me.closed) return;
        me.info[tkey(t)] = inf || { album: "", cover: "", preview: "", _fail: 1 };   // _fail: a busca falhou (rede), então não dá pra dizer se tem trecho
        if (!inf) failed.push(t);
        me.lookupDone++;
        if (me.lookupDone % 4 === 0 || me.lookupDone === N) refresh();
        if (!me.running && curSong() && tkey(curSong()) === tkey(t)) { me.scenes = {}; scheduleRender(); }
      }
    }
    await Promise.all([worker(), worker(), worker()]);
    // as que falharam ganham mais uma chance no fim, uma por vez
    for (var fi = 0; fi < Math.min(failed.length, 20) && !me.closed; fi++) {
      await new Promise(function (ok) { setTimeout(ok, 800); });
      var again = await fetchInfo(failed[fi], false, true);
      if (again && !me.closed) { infoCache[tkey(failed[fi])] = again; me.info[tkey(failed[fi])] = again; }
    }
    if (!me.closed) { me.lookupFinished = true; refresh(); }
  }

  /* ---------- montar a cena (dados + imagens + camadas) ---------- */
  async function coverFor(urls) {   // tenta cada endereço na ordem (capa do ListenBrainz/CAA, depois a do Deezer)
    for (var i = 0; i < urls.length; i++) { if (!urls[i]) continue; var im = await loadImg("/img?u=" + enc(urls[i])); if (im) return im; }
    return null;   // sem capa: o desenho usa o quadrado com a inicial (a foto do artista não é a capa do álbum)
  }
  function sceneKey(variant) {
    return [(S.pickedSong ? "p" : "") + tkey(curSong()) + "|" + curSong().count, S.colorMode, S.custom ? S.custom.fundo + S.custom.destaque : "", variant, S.lookupDone, S.tpl, S.dsz].join("|");
  }
  // x da capa de modo que capa + disco (que sai pelo lado direito) fiquem juntos no centro da tela.
  function centered(g) { g.x = Math.round((W - g.s * (1 + D_PEEK)) / 2); return g; }
  // Dados da música atual (capa, álbum, cores). Servem a todos os templates, inclusive às miniaturas.
  async function getData() {
    var t = curSong(), theme0 = S.colorMode === "custom" && S.custom ? S.custom : S.o.theme;
    var key = tkey(t) + "|" + S.colorMode + "|" + (S.custom ? S.custom.fundo + S.custom.destaque : "") + "|" + S.lookupDone;
    if (S.dat && S.dat.key === key) return S.dat;
    var inf = S.info[tkey(t)] || (await fetchInfo(t, false)) || {};
    S.info[tkey(t)] = inf;
    var img = await coverFor([caaUrl(t), inf.cover]), dom = img ? dominant(img) : null, mode = S.colorMode === "custom" ? "card" : S.colorMode;
    var d = { key: key, title: cleanTitle(t.name), artist: t.artist, album: t.album || inf.album || "", img: img, initials: (t.name || "?").charAt(0).toUpperCase(), mode: mode, pal: makePalette(mode, dom, theme0) };
    S.dat = d;
    return d;
  }
  function buildScene(d, tplId, variant) {
    var vid = variant === "video", shift = -90;   // sem o texto de cima, o conjunto do disco sobe um pouco
    var geo = centered(vid ? { y: 540 + shift, s: 600 } : { y: 520 + shift, s: 600 });
    var sc = { kind: "song", tpl: tplId, variant: variant, geo: geo, pal: d.pal, mode: d.mode, user: S.user, label: "", labelY: 290, title: d.title, artist: d.artist, album: d.album, initials: d.initials, phrase: "", rows: [], labelImg: d.img, shift: shift };
    sc.bg = bakeBg(d.pal);
    if (tplId === "disc" || !TPLS[tplId]) { sc.tpl = "disc"; sc.cover = bakeCover(d.img, geo.s, d.pal, d.initials); sc.text = bakeText(sc); }
    else TPLS[tplId].bake(sc);
    return sc;
  }
  async function getScene(variant) {
    var key = sceneKey(variant);
    if (S.scenes[key]) return S.scenes[key];
    var sc = buildScene(await getData(), S.tpl, variant);
    S.scenes = {}; S.scenes[key] = sc;   // guarda só a última (cada cena tem ~25 MB de canvas)
    return sc;
  }

  /* ---------- duração da música (pra barra e os tempos dos templates) ---------- */
  function curTotal() {
    var tr = curSong(); if (!tr) return 210;
    if (hasLocal()) return S.local.buf.duration;
    var inf = S.info[tkey(tr)], k = tkey(tr);
    return inf && inf.duration > 0 ? inf.duration : (S.lens[k] > 0 ? S.lens[k] : 210);   // sem nenhuma fonte: 3:30
  }
  async function ensureLen(tr) {   // Deezer (/track-info) primeiro, depois o MusicBrainz (/track-length, em ms)
    if (!tr || !S) return;
    var me = S, k = tkey(tr), inf = me.info[k];
    if ((inf && inf.duration > 0) || me.lens[k] !== undefined) return;
    me.lens[k] = 0;
    var d = 0, i2 = await fetchInfo(tr, false);
    if (i2 && i2.duration > 0) d = i2.duration;
    if (!d) {
      try { var r = await fetch("/track-length?artist=" + enc(tr.artist) + "&track=" + enc(tr.name)), j = r.ok ? await r.json() : null; d = j && j.d > 0 ? (j.d > 3600 ? j.d / 1000 : j.d) : 0; } catch (e) { /* sem duração */ }
    }
    if (S !== me || me.closed || !d) return;
    me.lens[k] = d;
    if (!me.running && me.tpl !== "disc" && curSong() && tkey(curSong()) === k) scheduleRender();
  }

  /* ---------- aba Templates ---------- */
  function pickTpl(id) {
    if (!S || S.running) return;
    if (S.tpl === id) { if (!isDisc(id)) return; S.dsz = S.dsz === 2 ? 3 : S.dsz === 3 ? 1 : 2; }   // toque de novo no disco: médio → grande → pequeno
    else { S.tpl = id; S.dsz = 2; }   // ao ativar, começa no médio
    try { localStorage.setItem(TPL_KEY, id); localStorage.setItem(DSZ_KEY, String(S.dsz)); } catch (e) { /* sem armazenamento */ }
    refresh(); render();
  }
  var thumbTimer = null;
  function scheduleThumbs() { clearTimeout(thumbTimer); thumbTimer = setTimeout(drawThumbs, 350); }
  async function drawThumbs() {
    var me = S; if (!me || me.closed || me.tab !== "tpl" || me.running) return;
    var t = curSong(); if (!t) return;
    var inf = me.info[tkey(t)] || {};
    var sig = [tkey(t), me.colorMode, me.custom ? me.custom.fundo + me.custom.destaque : "", inf.cover || "", t.album || inf.album || "", H, me.tpl, me.dsz].join("|");
    if (me.thumbDone === sig || me.thumbRun === sig) return;
    me.thumbRun = sig;
    try {
      var d = await getData(), i, id, sc;
      for (i = 0; i < TPL_ORDER.length; i++) {
        if (S !== me || me.closed || me.tab !== "tpl" || me.thumbRun !== sig) return;
        id = TPL_ORDER[i]; var keepD = me.dsz; me.dsz = id === me.tpl ? keepD : 2;   // o disco ativo aparece no tamanho atual; os outros no que o toque dá (médio)
        try { sc = buildScene(d, id, "video"); } finally { me.dsz = keepD; }
        renderFrame(me.$.tplCv[id].getContext("2d"), sc, 0, { animated: false, start: me.clipStart, total: curTotal() });
        await new Promise(function (r) { setTimeout(r, 0); });
      }
      if (S === me) me.thumbDone = sig;
    } catch (e) { /* a miniatura é só enfeite */ }
    finally { if (S === me && me.thumbRun === sig) me.thumbRun = ""; }
  }

  var drawTok = 0;
  async function render() {
    var tok = ++drawTok;
    try {
      var sc = await getScene("video");
      if (!S || tok !== drawTok || S.running) return;
      var x = S.$.cv.getContext("2d");
      if (!sc) { var cw0 = x.canvas.width, ch0 = x.canvas.height; x.clearRect(0, 0, cw0, ch0); x.fillStyle = "#111"; x.fillRect(0, 0, cw0, ch0); x.fillStyle = "#aaa"; x.font = "600 22px " + SANS; x.textAlign = "center"; x.fillText("Procurando os álbuns…", cw0 / 2, ch0 / 2); x.textAlign = "left"; return; }
      renderFrame(x, sc, 0, { animated: false, start: S.clipStart, total: curTotal() });
      if (S.tpl !== "disc") ensureLen(curSong());
    } catch (e) { setStatus("Não consegui montar o vídeo: " + (e && e.message || e), true); }
  }

  /* ---------- trecho de áudio e vídeo ---------- */
  function clipTrack() {
    return curSong();
  }
  async function previewUrlFor(track) {
    var inf = await fetchInfo(track, true);
    return inf && inf.preview ? inf.preview : "";
  }
  async function previewBuf(track, ac, url0) {   // baixa e abre o trecho; se o endereço guardado venceu (403), pede um novo ao Deezer e tenta de novo
    var k = tkey(track);
    try { var b = await previewBuf0(track, ac, url0); if (b) pvMark(k, "ok"); return b; }
    catch (e) { pvMark(k, "dl", String(e && e.message || e).slice(0, 120)); throw e; }
  }
  async function previewBuf0(track, ac, url0) {
    var url = url0 || await previewUrlFor(track);
    if (!url) return null;
    try { return await ac.decodeAudioData(await getArrayBuffer(url)); }
    catch (e) {
      var inf = await fetchInfo(track, true, false, true), u2 = inf && inf.preview;
      if (!u2) throw e;
      return await ac.decodeAudioData(await getArrayBuffer(u2));
    }
  }
  async function getArrayBuffer(previewUrl) {
    var r;
    for (var a = 0; a < 2; a++) {
      try { r = await fetch("/audio-preview?url=" + enc(previewUrl)); if (r.ok) break; } catch (e) { r = null; }
      await new Promise(function (ok) { setTimeout(ok, 500 * (a + 1)); });
    }
    if (!r) throw new Error("sem resposta do servidor (o npm start ainda está rodando?)");
    if (!r.ok) {
      var tx = ""; try { tx = (await r.text()).slice(0, 200); } catch (e) { /* sem texto */ }
      try { var d = await fetch(previewUrl); if (d.ok) return await d.arrayBuffer(); } catch (e2) { /* o Deezer não libera acesso direto do navegador: segue o erro */ }   // última chance: o próprio navegador baixa
      throw new Error("servidor respondeu " + r.status + (tx ? ": " + tx : ""));
    }
    return await r.arrayBuffer();
  }
  function pickMime() {
    if (!root.MediaRecorder) return null;
    var list = [["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "mp4"], ["video/mp4", "mp4"], ["video/webm;codecs=vp9,opus", "webm"], ["video/webm;codecs=vp8,opus", "webm"], ["video/webm", "webm"]];
    for (var i = 0; i < list.length; i++) if (MediaRecorder.isTypeSupported(list[i][0])) return { type: list[i][0], ext: list[i][1] };
    return null;
  }
  function stopClip(silent) {
    var r = S && S.running;
    if (!r) return;
    r.cancel = true;   // parar no meio nunca baixa um vídeo pela metade
    r.stop();
  }

  async function playClip(record) {
    if (S.running) { stopClip(); return; }
    var tr = clipTrack();
    if (!tr) { setStatus("Ainda não achei nenhum álbum. Espere a busca terminar.", true); return; }
    apStop();
    var mime = null;
    if (record) {
      mime = pickMime();
      if (!mime) { setStatus("Este navegador não grava vídeo. Use o Chrome, o Edge ou o Safari mais novos.", true); return; }
    }
    var AC = root.AudioContext || root.webkitAudioContext, ac = null;
    if (AC) { ac = new AC(); try { ac.resume(); } catch (e) { /* segue */ } }   // criado já no clique, senão o navegador pode bloquear o som
    var run = { record: record, cancel: false, stop: function () { run.ended = true; } };
    S.running = run; refresh();
    var me = S;
    try {
      setStatus("Buscando o trecho de “" + tr.name + "”…");
      var buf = null, url = "";
      if (!me.muted && me.local && me.local.key === tkey(tr)) buf = me.local.buf;   // música inteira que a pessoa carregou
      else {
        url = me.muted ? "" : await previewUrlFor(tr);
        if (url && ac) {
          try { buf = await previewBuf(tr, ac, url); }
          catch (e) { setStatus("Não consegui carregar o trecho (" + (e && e.message || e) + "). O vídeo sai sem som.", true); }
        }
      }
      if (me.closed || run.ended) throw { quiet: true };
      if (!buf && !me.muted) {
        if (!url) setStatus("O Deezer não tem trecho dessa música. O vídeo sai sem som.", true);
        if (record && !confirm("Sem o trecho da música. Gravar o vídeo mesmo assim, sem som?")) throw { quiet: true };
      }
      if (me.closed || run.ended) throw { quiet: true };
      setStatus("Montando o vídeo…");
      if (me.tpl !== "disc") await ensureLen(tr);
      if (me.closed || run.ended) throw { quiet: true };
      var sc = await getScene("video");
      if (me.closed || run.ended) throw { quiet: true };
      if (!sc) throw new Error("ainda não achei o álbum");
      var total = curTotal();
      var start = 0, len = me.clipLen;
      if (buf) { len = Math.min(len, buf.duration); start = clamp(me.clipStart, 0, Math.max(0, buf.duration - len)); }
      var tw = record ? 1080 : 540, th = Math.round(tw * H / W / 2) * 2, target = record ? mk(tw, th) : me.$.cv, tx = target.getContext("2d");
      var rec = null, chunks = [], dest = null;
      var node = null, gain = null;
      if (buf) {
        node = ac.createBufferSource(); node.buffer = buf; gain = ac.createGain();
        node.connect(gain);
        if (record) { dest = ac.createMediaStreamDestination(); gain.connect(dest); } else gain.connect(ac.destination);
      }
      if (record) {
        var stream = target.captureStream(30);
        if (dest) dest.stream.getAudioTracks().forEach(function (a) { stream.addTrack(a); });
        rec = new MediaRecorder(stream, { mimeType: mime.type, videoBitsPerSecond: 12000000, audioBitsPerSecond: 192000 });
        rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      }
      var done = new Promise(function (res) {
        if (rec) rec.onstop = res; else run.finish = res;
      });
      var t0, raf;
      function frame() {
        var t = (performance.now() - t0) / 1000;
        renderFrame(tx, sc, t, { animated: true, len: len, start: start, total: total });
        if (record) { var pv = me.$.cv.getContext("2d"); pv.drawImage(target, 0, 0, me.$.cv.width, me.$.cv.height); }
        if (t >= len + 0.25 || run.ended) { run.sec = t; finish(); return; }
        raf = requestAnimationFrame(frame);
      }
      function finish() {
        cancelAnimationFrame(raf);
        try { if (node) node.stop(); } catch (e) { /* já parou */ }
        if (rec && rec.state !== "inactive") rec.stop(); else if (run.finish) run.finish();
      }
      run.stop = function () { run.ended = true; };
      setStatus(record ? "Gravando (" + len + " s)… deixe esta aba aberta e visível até acabar." : "Tocando a prévia…");
      if (rec) rec.start(250);
      var now = ac ? ac.currentTime : 0;
      if (node) {
        var t1 = now + 0.08;
        gain.gain.setValueAtTime(0, t1); gain.gain.linearRampToValueAtTime(1, t1 + 0.4);
        gain.gain.setValueAtTime(1, t1 + Math.max(0.4, len - 0.9)); gain.gain.linearRampToValueAtTime(0, t1 + len);
        node.start(t1, start, len);
      }
      t0 = performance.now() + 80;
      raf = requestAnimationFrame(frame);
      await done;
      if (record && !run.cancel) {
        setStatus("Ajustando a duração do vídeo…");
        var blob = await fixVideo(new Blob(chunks, { type: mime.type.split(";")[0] }), run.sec || len);   // o MP4 do Chrome sai em pedaços de ~3 s: remonta com a duração certa
        saveBlob(blob, slug(me.user) + "-" + "musica" + "-" + slug(sc.title) + "." + mime.ext);
        setStatus("Vídeo baixado (" + (blob.size / 1048576).toFixed(1) + " MB, " + tw + "×" + th + (buf ? "" : ", sem som") + (mime.ext === "webm" ? ", WebM — pra postar no Instagram ou WhatsApp pode precisar converter pra MP4" : ", MP4") + ").");
      } else setStatus(record ? "Gravação cancelada." : "");
    } catch (e) {
      if (me !== S) return;   // trocou de aba no meio: nada a avisar
      if (!(e && e.quiet)) setStatus("Não deu pra " + (record ? "gravar" : "tocar") + ": " + (e && e.message || e), true);
      else setStatus("");
    } finally {
      try { if (ac) ac.close(); } catch (e2) { /* ok */ }
      if (me === S) { S.running = null; refresh(); render(); }
    }
  }

  root.HCShare = { open: open, close: close, isOpen: function () { return !!S; }, busy: function () { return !!(S && S.running); } };
  // Peças que o modo "Card animado" (hc-anim.js) reaproveita: mesmo visual dos botões, mesma gravação, mesma busca de trecho.
  /* capas de álbum já achadas (artista|álbum -> endereço): uma só pro card e pro animado, guardada no navegador pra não buscar de novo ao recarregar */
  var ALBC = (function () {
    var o = {}, tm = 0, KEY = "hc-albcov-v1";
    try { o = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { o = {}; }
    function save() { try { var ks = Object.keys(o); if (ks.length > 800) ks.slice(0, ks.length - 800).forEach(function (k) { delete o[k]; }); localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* sem espaço: segue só na sessão */ } }
    return typeof Proxy === "function" ? new Proxy(o, { set: function (t, k, v) { delete t[k]; t[k] = v; clearTimeout(tm); tm = setTimeout(save, 800); return true; } }) : o;
  })();
  root.HCShare._u = {
    albCache: ALBC,
    el: el, IC: IC, railBtn: railBtn, pickMime: pickMime, saveBlob: saveBlob, fixVideo: fixVideo, fetchInfo: fetchInfo, getArrayBuffer: getArrayBuffer, loadImg: loadImg, mk: mk,
    ensureStyle: function () { if (!document.getElementById(STYLE_ID)) { var st = el("style", { id: STYLE_ID }); st.textContent = STYLE; document.head.appendChild(st); } },
    clamp: clamp, lerp: lerp, easeOut: easeOut, norm: norm, slug: slug, tkey: tkey, normName: normName, looseTitle: looseTitle, sameArtist: sameArtist,
    enc: enc, caaUrl: caaUrl, cleanTitle: cleanTitle, parseTriplet: parseTriplet, rrect: rrect, setLS: setLS, MONO: MONO, SANS: SANS
  };
  // pra teste fora do navegador (Node)
  if (typeof module !== "undefined" && module.exports) module.exports = { _t: { makePalette: makePalette, bakeBg: bakeBg, bakeCover: bakeCover, bakeText: bakeText, renderFrame: renderFrame, dominant: dominant, fitTitle: fitTitle, W: W, H: H } };
})(typeof window !== "undefined" ? window : globalThis);
