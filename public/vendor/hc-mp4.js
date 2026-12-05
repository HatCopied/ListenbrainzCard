/* Vídeo quadro a quadro (WebCodecs) + montagem do MP4.
   Em vez de filmar a tela em tempo real (que perde quadros quando o computador não acompanha), cada quadro é desenhado,
   entregue ao codificador e só então vem o próximo. O resultado sai sempre com todos os quadros, no tempo exato,
   sem ensaio no começo e sem precisar de corte. O MP4 já sai comum (índice no início, duração certa). */
(function (root) {
  "use strict";
  var RATE = 48000;

  /* ---------- caixas do MP4 ---------- */
  function u8(a) { return new Uint8Array(a); }
  function w16(n) { return u8([(n >>> 8) & 255, n & 255]); }
  function w32(n) { return u8([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]); }
  function str(s) { var o = new Uint8Array(s.length), i; for (i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; }
  function zero(n) { return new Uint8Array(n); }
  function cat(list) {
    var n = 0, o = 0, out;
    list.forEach(function (a) { n += a.length; });
    out = new Uint8Array(n); list.forEach(function (a) { out.set(a, o); o += a.length; });
    return out;
  }
  function box(type) { var body = cat(Array.prototype.slice.call(arguments, 1)); return cat([w32(body.length + 8), str(type), body]); }
  function full(type, ver, flags) { return box.apply(null, [type, u8([ver, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255])].concat(Array.prototype.slice.call(arguments, 3))); }
  var MATRIX = cat([w32(0x10000), w32(0), w32(0), w32(0), w32(0x10000), w32(0), w32(0), w32(0), w32(0x40000000)]);
  function table(rows) { return cat(rows.map(function (r) { return cat(r.map(function (v) { return w32(v >>> 0); })); })); }
  function runs(values) { var out = []; values.forEach(function (v) { var l = out[out.length - 1]; if (l && l[1] === v) l[0]++; else out.push([1, v]); }); return out; }

  function colr(cs) {   // diz ao player que cores o codificador usou
    if (!cs || !cs.primaries || !cs.matrix) return zero(0);
    var P = { bt709: 1, bt470bg: 5, smpte170m: 6 }, T = { bt709: 1, smpte170m: 6, "iec61966-2-1": 13 }, M = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 };
    return box("colr", str("nclx"), w16(P[cs.primaries] || 1), w16(T[cs.transfer] || 1), w16(M[cs.matrix] == null ? 1 : M[cs.matrix]), u8([cs.fullRange ? 0x80 : 0]));
  }
  function videoEntry(v) {
    return box("avc1", zero(6), w16(1), zero(16), w16(v.width), w16(v.height), w32(0x480000), w32(0x480000), w32(0), w16(1), zero(32), w16(24), w16(0xffff),
      box("avcC", v.description), colr(v.colorSpace));
  }
  function descr(tag, body) { return cat([u8([tag, body.length]), body]); }
  function audioEntry(a) {
    var head = cat([zero(6), w16(1), zero(8), w16(a.channels), w16(16), zero(4), w32(a.rate * 65536)]);
    if (a.codec === "opus") {
      var d = a.description, pre = d && d.length >= 12 ? d[10] | (d[11] << 8) : 312;
      return box("Opus", head, box("dOps", u8([0, a.channels]), w16(pre), w32(a.rate), w16(0), u8([0])));
    }
    var asc = a.description || u8([0x11, 0x90]);   // AAC-LC, 48 kHz, estéreo
    var dec = descr(4, cat([u8([0x40, 0x15, 0, 0, 0]), w32(a.bitrate), w32(a.bitrate), descr(5, asc)]));
    return box("mp4a", head, full("esds", 0, 0, descr(3, cat([w16(0), u8([0]), dec, descr(6, u8([2]))]))));
  }

  function trak(id, tr, offsets, movieScale) {
    var isV = tr.kind === "video", s = tr.samples, dur = 0;
    s.forEach(function (x) { dur += x.dur; });
    var movieDur = Math.round(dur / tr.scale * movieScale);
    var tkhd = full("tkhd", 0, 3, w32(0), w32(0), w32(id), w32(0), w32(movieDur), zero(8), w16(0), w16(0), w16(isV ? 0 : 0x100), w16(0), MATRIX,
      w32(isV ? tr.width * 65536 : 0), w32(isV ? tr.height * 65536 : 0));
    var st = [full("stsd", 0, 0, w32(1), isV ? videoEntry(tr) : audioEntry(tr))];
    var stts = runs(s.map(function (x) { return x.dur; }));
    st.push(full("stts", 0, 0, w32(stts.length), table(stts)));
    if (s.some(function (x) { return x.cts; })) {
      var ctts = runs(s.map(function (x) { return x.cts; }));
      st.push(full("ctts", 1, 0, w32(ctts.length), table(ctts)));
    }
    if (isV) {
      var keys = [];
      s.forEach(function (x, i) { if (x.key) keys.push([i + 1]); });
      st.push(full("stss", 0, 0, w32(keys.length), table(keys)));
    }
    var stsc = [];
    tr.chunks.forEach(function (c, i) { if (!i || c.length !== tr.chunks[i - 1].length) stsc.push([i + 1, c.length, 1]); });
    st.push(full("stsc", 0, 0, w32(stsc.length), table(stsc)));
    st.push(full("stsz", 0, 0, w32(0), w32(s.length), table(s.map(function (x) { return [x.data.length]; }))));
    st.push(full("stco", 0, 0, w32(offsets.length), table(offsets.map(function (o) { return [o]; }))));
    return box("trak", tkhd, box("mdia",
      full("mdhd", 0, 0, w32(0), w32(0), w32(tr.scale), w32(dur), w16(0x55c4), w16(0)),
      full("hdlr", 0, 0, w32(0), str(isV ? "vide" : "soun"), zero(12), str(isV ? "Video\0" : "Audio\0")),
      box("minf", isV ? full("vmhd", 0, 1, zero(8)) : full("smhd", 0, 0, zero(4)),
        box("dinf", full("dref", 0, 0, w32(1), full("url ", 0, 1))),
        box.apply(null, ["stbl"].concat(st)))));
  }

  function mux(tracks) {
    var MS = 1000, order = [];
    tracks.forEach(function (tr) {   // pedaços de ~0,5 s, intercalados no tempo (o player lê vídeo e som juntos)
      var cur = null, curAt = 0, t = 0;
      tr.chunks = [];
      tr.samples.forEach(function (s) {
        if (!cur || t - curAt >= tr.scale / 2) { cur = []; curAt = t; tr.chunks.push(cur); order.push({ tr: tr, list: cur, at: t / tr.scale }); }
        cur.push(s); t += s.dur;
      });
      tr.secs = t / tr.scale;
    });
    order.sort(function (a, b) { return a.at - b.at; });
    var ftyp = box("ftyp", str("isom"), w32(512), str("isom"), str("iso2"), str("avc1"), str("mp41"));
    var secs = Math.max.apply(null, tracks.map(function (t) { return t.secs; }));
    function moov(base) {
      var pos = base, off = tracks.map(function () { return []; });
      order.forEach(function (c) { off[tracks.indexOf(c.tr)].push(pos); c.list.forEach(function (s) { pos += s.data.length; }); });
      var mvhd = full("mvhd", 0, 0, w32(0), w32(0), w32(MS), w32(Math.round(secs * MS)), w32(0x10000), w16(0x100), zero(10), MATRIX, zero(24), w32(tracks.length + 1));
      return box.apply(null, ["moov", mvhd].concat(tracks.map(function (tr, i) { return trak(i + 1, tr, off[i], MS); })));
    }
    var size = 0, parts = [];
    order.forEach(function (c) { c.list.forEach(function (s) { size += s.data.length; parts.push(s.data); }); });
    var head = moov(ftyp.length + moov(0).length + 8);
    return new Blob([ftyp, head, w32(size + 8), str("mdat")].concat(parts), { type: "video/mp4" });
  }

  /* ---------- codificadores ---------- */
  async function videoConfig(width, height, fps, bitrate) {
    var codecs = ["avc1.640033", "avc1.4d0033", "avc1.420033"], hw = ["no-preference", "prefer-software"], out = [], i, j;
    for (j = 0; j < hw.length; j++) for (i = 0; i < codecs.length; i++) {
      var c = { codec: codecs[i], width: width, height: height, bitrate: bitrate, framerate: fps, latencyMode: "quality", hardwareAcceleration: hw[j], avc: { format: "avc" } };
      try { if ((await root.VideoEncoder.isConfigSupported(c)).supported) { out.push(c); break; } } catch (e) { /* tenta o próximo */ }
    }
    return out;   // no máximo dois: o do computador (placa de vídeo, se houver) e o reserva por software
  }
  async function audioConfig(channels) {
    var list = ["mp4a.40.2", "opus"], i;
    if (!root.AudioEncoder) return null;
    for (i = 0; i < list.length; i++) {
      var c = { codec: list[i], sampleRate: RATE, numberOfChannels: channels, bitrate: 192000 };
      try { if ((await root.AudioEncoder.isConfigSupported(c)).supported) return c; } catch (e) { /* tenta o próximo */ }
    }
    return null;
  }
  function bytes(chunk) { var d = new Uint8Array(chunk.byteLength); chunk.copyTo(d); return d; }
  function copyDesc(d) { return d ? new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0)) : null; }
  function pause() { return new Promise(function (r) { var c = new MessageChannel(); c.port1.onmessage = function () { c.port1.close(); r(); }; c.port2.postMessage(0); }); }   // devolve a vez pra tela sem depender de relógio (aba em segundo plano não atrasa)
  function drain(enc, max) {
    return new Promise(function (res) {
      (function check() {
        if (enc.state !== "configured" || enc.encodeQueueSize <= max) return res();
        var done = false, next = function () { if (done) return; done = true; clearTimeout(to); enc.removeEventListener("dequeue", next); check(); };
        var to = setTimeout(next, 100); enc.addEventListener("dequeue", next);
      })();
    });
  }

  async function encodeAudio(buf, from, count, cfg) {
    var out = [], meta = null, err = null, ch = cfg.numberOfChannels;
    var enc = new root.AudioEncoder({
      output: function (chunk, m) { if (m && m.decoderConfig) meta = m.decoderConfig; out.push({ data: bytes(chunk), ts: chunk.timestamp, d: chunk.duration }); },
      error: function (e) { err = e; }
    });
    enc.configure(cfg);
    var STEP = 4800, p, c;
    for (p = 0; p < count && !err; p += STEP) {
      var n = Math.min(STEP, count - p), data = new Float32Array(n * ch);
      for (c = 0; c < ch; c++) data.set(buf.getChannelData(Math.min(c, buf.numberOfChannels - 1)).subarray(from + p, from + p + n), c * n);
      var ad = new root.AudioData({ format: "f32-planar", sampleRate: RATE, numberOfFrames: n, numberOfChannels: ch, timestamp: Math.round(p / RATE * 1e6), data: data });
      enc.encode(ad); ad.close();
      await drain(enc, 20);
    }
    if (!err) await enc.flush();
    if (enc.state !== "closed") enc.close();
    if (err || !out.length) throw err || new Error("o som não foi codificado");
    var samples = out.map(function (s, i) {
      var us = i + 1 < out.length ? out[i + 1].ts - s.ts : s.d || (cfg.codec === "opus" ? 20000 : 1024 / RATE * 1e6);
      return { data: s.data, dur: Math.round(us * RATE / 1e6), cts: 0, key: true };
    });
    return { kind: "audio", codec: cfg.codec, scale: RATE, rate: RATE, channels: ch, bitrate: cfg.bitrate, description: copyDesc(meta && meta.description), samples: samples };
  }

  async function encodeVideo(o, cfg) {
    var out = [], meta = null, err = null, fps = o.fps, canvas = o.canvas, i;
    var enc = new root.VideoEncoder({
      output: function (chunk, m) { if (m && m.decoderConfig) meta = m.decoderConfig; out.push({ data: bytes(chunk), ts: chunk.timestamp, key: chunk.type === "key" }); },
      error: function (e) { err = e; }
    });
    try {
      enc.configure(cfg);
      for (i = 0; i < o.frames; i++) {
        if (err) throw err;
        if (o.cancelled()) return null;
        o.draw(i / fps, i);
        var fr = new root.VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps), alpha: "discard" });
        enc.encode(fr, { keyFrame: i % (fps * 2) === 0 }); fr.close();
        await drain(enc, 6);
        if (i % 4 === 0) { if (o.progress) o.progress((i + 1) / o.frames); await pause(); }
      }
      await enc.flush();
      if (err) throw err;
    } finally { if (enc.state !== "closed") enc.close(); }
    if (out.length !== o.frames || !meta || !meta.description) throw new Error("o codificador devolveu " + out.length + " de " + o.frames + " quadros");
    var SC = fps * 1000, pts = out.map(function (s) { return Math.round(s.ts * SC / 1e6 / 1000) * 1000; }), dts = pts.slice().sort(function (a, b) { return a - b; });
    var samples = out.map(function (s, k) { return { data: s.data, dur: 1000, cts: pts[k] - dts[k], key: s.key }; });
    return { kind: "video", scale: SC, width: cfg.width, height: cfg.height, description: copyDesc(meta.description), colorSpace: meta.colorSpace, samples: samples };
  }

  /* o = { canvas, fps, frames, bitrate, draw(t, i), progress(0..1), cancelled(), audio: AudioBuffer|null, audioFrom, audioCount }
     Devolve o MP4 (Blob) ou null se foi cancelado. Dá erro se o navegador não der conta: quem chamou usa a gravação comum. */
  async function encode(o) {
    if (!root.VideoEncoder || !root.VideoFrame) throw new Error("sem WebCodecs");
    var cfgs = await videoConfig(o.canvas.width, o.canvas.height, o.fps, o.bitrate), acfg = null;
    if (!cfgs.length) throw new Error("sem codificador H.264");
    if (o.audio) { acfg = await audioConfig(2); if (!acfg) throw new Error("sem codificador de som"); }
    var audio = o.audio ? await encodeAudio(o.audio, o.audioFrom, o.audioCount, acfg) : null, video = null, i, last;
    for (i = 0; i < cfgs.length && !video; i++) {
      try { video = await encodeVideo(o, cfgs[i]); if (!video) return null; }
      catch (e) { last = e; }
    }
    if (!video) throw last;
    if (o.cancelled()) return null;
    return mux(audio ? [video, audio] : [video]);
  }

  root.HCMp4 = { encode: encode, RATE: RATE };
})(typeof window !== "undefined" ? window : globalThis);
