/* Hatcharts — modo "Card animado": o card do mês, só que em vídeo.
   Abertura: sempre os 3 artistas mais ouvidos, um por vez, do 3º até o 1º (aí vem o card), com o nome enorme e as fotos atrás; cada um toca um trecho
   pontual de uma música (por padrão a mais tocada dele; dá pra trocar na aba Música). Depois o card abre igual ao da tela (lido direto do que está na tela) e fica parado,
   mexendo de leve, enquanto toca a música escolhida.
   Tudo é desenhado em canvas (1080 de largura) e gravado na qualidade máxima, como o vídeo de música (hc-share.js).
   As fontes não são configuráveis (usa a mesma do card). Depende de hc-share.js (carrega antes): usa HCShare._u.
   Uso: HCAnim.open({ user, monthLabel, theme, ratio, snap, artists:[{name,count}], tracks, monthTracks, photos(name), morePhotos(name), embed:{stage,side} }). */
(function (root) {
  "use strict";
  var U = null, el, IC, clamp, lerp, easeOut, tkey, enc, MONO, SANS, setLS, rrect;
  var W = 1080;
  var STORE = "hc-anim-set-v1", STORE_SEL = "hc-anim-sel-v1-", STORE_ADJ = "hc-anim-adj-v1-";
/* FX-ENGINE-START */
/* Som da abertura (aba Som): 9 perfis e uma intensidade que vale pra todos.
   As músicas dos artistas passam pelo perfil escolhido; a última (a do card) entra limpa, sem filtro.
   Cada perfil tem também o seu próprio som de troca entre as músicas (sintonia, canal, microfonia, fita parando, agulha, chime...). */
var FX_MODES = [["off", "Normal", "Som original, sem efeito."],
  ["am", "Rádio AM", "Rádio AM antigo: som estreito e de caixa, que sobe e desce, com estática. A troca é o botão de sintonia passando por estações."],
  ["crt", "TV de Tubo", "TV de tubo (CRT): chuvisco, zumbido de rede e apito agudo. A troca é mudança de canal: estalo, chuvisco e imagem rolando."],
  ["pa", "Megafone", "Megafone / P.A.: faixa média gritante, distorcida, com eco de rua. A troca é batida de microfone e microfonia."],
  ["tape", "Fita Cassete", "Fita cassete gasta: abafada, oscilando, com chiado e falhas. A troca é a fita parando e voltando a rodar."],
  ["lofi", "Lo-Fi / Vinil", "Lo-Fi com estalinhos de disco, poucos bits e ronco do prato. A troca é a agulha riscando e caindo no disco."],
  ["phone", "Telefone 90s", "Telefone dos anos 90: faixa estreita, poucos bits e chiado de linha. A troca é clique de linha e bipes de tecla."],
  ["super", "Supermercado", "Alto-falante de teto de supermercado: som de caixa numa sala grande. A troca é o \"ding-dong\" do aviso."],
  ["walkie", "Walkie-Talkie", "Rádio policial: faixa bem estreita, estourada, com chiado. A troca é fim de fala com bipe e o squelch abrindo."]];
var FX_OLD = { radio: "am", tv: "crt", far: "super", phone: "phone", tape: "tape", vinyl: "lofi", wall: "super" };   // nomes dos modos antigos
function fxEngine(ac, master, nodes, k) {   // k = intensidade, de 0 a 1
  k = isNaN(k) ? 0.6 : Math.max(0, Math.min(1, k));
  var count = 0, B = {};
  function L(a, b) { return a + (b - a) * k; }
  function R(a, b) { return a + Math.random() * (b - a); }
  function gn(v) { var g = ac.createGain(); g.gain.value = v; return g; }
  function bq(type, f, q, gain) { var n = ac.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q != null) n.Q.value = q; if (gain != null) n.gain.value = gain; return n; }
  function shaper(c) { var s = ac.createWaveShaper(); s.curve = c; return s; }
  function tanhCurve(kk) {
    var key = "t" + kk.toFixed(2); if (B[key]) return B[key];
    var n = 2048, c = new Float32Array(n), i, x; for (i = 0; i < n; i++) { x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(kk * x) / Math.tanh(kk); }
    return (B[key] = c);
  }
  function crushCurve(levels) {   // escada: poucos níveis de volume, como áudio de 6 a 8 bits
    var key = "c" + levels; if (B[key]) return B[key];
    var n = 4096, c = new Float32Array(n), i, x; for (i = 0; i < n; i++) { x = i / (n - 1) * 2 - 1; c[i] = Math.round(x * levels) / levels; }
    return (B[key] = c);
  }
  function white() {
    if (B.w) return B.w;
    var n = Math.floor(ac.sampleRate * 3), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0), i;
    for (i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * 0.9;
    return (B.w = b);
  }
  function crackle() {   // chiado baixo + estalinhos de disco
    if (B.c) return B.c;
    var n = Math.floor(ac.sampleRate * 4), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0), i, j, a, dec, p = 9 / ac.sampleRate;
    for (i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * 0.03;
    for (i = 0; i < n; i++) if (Math.random() < p) {
      a = (Math.random() < 0.5 ? -1 : 1) * (0.25 + Math.random() * 0.75); dec = 8 + Math.random() * 40;
      for (j = 0; j < 160 && i + j < n; j++) d[i + j] += a * Math.exp(-j / dec) * (Math.random() * 0.6 + 0.4);
    }
    return (B.c = b);
  }
  function ir(sec, pow) {   // eco de sala grande
    var key = "ir" + sec + "_" + pow; if (B[key]) return B[key];
    var len = Math.floor(ac.sampleRate * sec), b = ac.createBuffer(2, len, ac.sampleRate), c, i, d;
    for (c = 0; c < 2; c++) { d = b.getChannelData(c); for (i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, pow); }
    return (B[key] = b);
  }
  function comp(th, ratio, att, rel) { var c = ac.createDynamicsCompressor(); c.threshold.value = th; c.knee.value = 6; c.ratio.value = ratio; c.attack.value = att || 0.004; c.release.value = rel || 0.2; return c; }
  function T(x) { return Math.max(x, ac.currentTime + 0.005); }   // nada começa no passado
  function add(n, a, b, off) { if (off != null) n.start(a, off); else n.start(a); if (b != null) n.stop(b); nodes.push(n); return n; }

  /* ---- peças de som ---- */
  function bed(buf, filt, vol, at, len) {   // um fundo contínuo (chiado, estalos) durante a música
    var s = ac.createBufferSource(), g = gn(0); s.buffer = buf; s.loop = true;
    if (filt) { s.connect(filt); filt.connect(g); } else s.connect(g);
    g.connect(master); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.2);
    g.gain.setValueAtTime(vol, Math.max(at + 0.2, at + len - 0.2)); g.gain.linearRampToValueAtTime(0, at + len);
    add(s, at, at + len + 0.05, Math.random() * 1.5);
  }
  function tone(type, f, vol, at, len) {
    if (vol <= 0) return;
    var o = ac.createOscillator(), g = gn(0); o.type = type; o.frequency.value = f; o.connect(g); g.connect(master);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.15); g.gain.setValueAtTime(vol, Math.max(at + 0.15, at + len - 0.15)); g.gain.linearRampToValueAtTime(0, at + len);
    add(o, at, at + len + 0.05);
  }
  function lfo(f, depth, param, at, len) { var o = ac.createOscillator(), g = gn(depth); o.frequency.value = f; o.connect(g); g.connect(param); add(o, at, at + len + 0.05); }
  function burst(t, len, ftype, ff, fq, vol) {   // um pedaço curto de chiado
    var s = ac.createBufferSource(), f = bq(ftype, ff, fq), g = gn(0.0001), t0 = T(t);
    s.buffer = white(); s.connect(f); f.connect(g); g.connect(master);
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.004, len / 3)); g.gain.exponentialRampToValueAtTime(0.0005, t0 + len);
    nodes.push(s); s.start(t0, Math.random() * 1.5, len + 0.02);
  }
  function sweep(t, len, f0, f1, vol, type, to) {   // apito que sobe ou desce
    var o = ac.createOscillator(), g = gn(0.0001), t0 = T(t);
    o.type = type || "sine"; o.connect(g); g.connect(to || master);
    o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f1, t0 + len);
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(vol, t0 + len * 0.3); g.gain.exponentialRampToValueAtTime(0.0005, t0 + len);
    add(o, t0, t0 + len + 0.05);
  }
  function nz(ftype, f0, f1, ts, tp, th, te, peak, q, f2) {   // chiado com filtro que anda: sobe até tp, segura até th, some em te
    var s = ac.createBufferSource(), f = bq(ftype, f0, q || 0.7), g = gn(0.0001);
    ts = T(ts); tp = Math.max(T(tp), ts + 0.004); th = Math.max(T(th), tp); te = Math.max(T(te), th + 0.01);
    s.buffer = white(); s.connect(f); f.connect(g); g.connect(master);
    f.frequency.setValueAtTime(f0, ts); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, tp); if (f2) f.frequency.exponentialRampToValueAtTime(f2, te);
    g.gain.setValueAtTime(0.0001, ts); g.gain.linearRampToValueAtTime(peak, tp); g.gain.setValueAtTime(peak, th); g.gain.exponentialRampToValueAtTime(0.0008, te);
    nodes.push(s); s.start(ts, Math.random() * 1.5, te - ts + 0.05);
  }
  function each(rate, at, len, fn) {   // eventos aleatórios ao longo da música (rate = média por segundo)
    if (rate <= 0) return;
    var t = at + R(0.3, 1.2), n = 0;
    while (t < at + len - 0.2 && n++ < 200) { fn(t); t += -Math.log(1 - Math.random()) / rate; }
  }

  /* ---- uma música dos artistas passando pelo perfil: at = quando começa, off/len = pedaço do trecho ---- */
  function song(mode, buf, at, off, len, o) {
    o = o || {};
    var src = ac.createBufferSource(), g = gn(0), tEnd = at + len, mk = 1, cur = src;
    src.buffer = buf; count++;
    function chain(n) { cur.connect(n); cur = n; return n; }
    function twice(type, f, q) { chain(bq(type, f, q)); chain(bq(type, f, q)); }
    function bd(b, filt, vol) { bed(b, filt, vol, at, len); }
    function tn(type, f, vol) { tone(type, f, vol, at, len); }
    function lf(f, d, p) { lfo(f, d, p, at, len); }
    function ev(rate, fn) { each(rate, at, len, fn); }
    if (mode !== "tape") {   // todos os perfis entram "pegando velocidade", como a fita (mais leve que a fita: 90% no fraco, 65% no forte, em 0,3 s)
      src.playbackRate.setValueAtTime(L(0.9, 0.65), at); src.playbackRate.linearRampToValueAtTime(1, at + 0.3);
    }

    if (mode === "am") {                 // Rádio AM antigo: estreito, de caixa, sobe e desce, estática
      chain(bq("highpass", L(150, 380), 0.7)); chain(bq("lowpass", L(5500, 2600), 0.7)); chain(bq("peaking", 1100, 0.9, L(0, 5)));
      chain(shaper(tanhCurve(L(1.2, 3.2))));
      var wb = chain(gn(1)); lf(0.19, L(0.02, 0.16), wb.gain); lf(0.07, L(0.01, 0.08), wb.gain);   // o sinal sobe e desce
      mk = 0.4;
      bd(white(), bq("bandpass", 2400, 0.5), L(0.006, 0.05));
      tn("sine", 120, L(0, 0.012));
      ev(L(0.08, 0.55), function (t) { burst(t, R(0.02, 0.09), "bandpass", R(1800, 4200), 0.7, L(0.04, 0.2) * R(0.4, 1)); });   // estalos de estática
      ev(L(0.01, 0.05), function (t) { var f = R(900, 2200); sweep(t, R(0.5, 1.1), f, f * R(0.6, 1.5), L(0.004, 0.02)); });       // assobio de estação vizinha
    } else if (mode === "crt") {         // TV de tubo: chuvisco, zumbido de rede, apito agudo, estalos
      chain(bq("highpass", L(80, 180), 0.7)); chain(bq("lowpass", L(9500, 4200), 0.7)); chain(bq("peaking", 2400, 1, L(0, 4)));
      mk = 0.9;
      bd(white(), bq("highpass", 3500, 0.7), L(0.004, 0.03));
      tn("sine", 60, L(0.002, 0.018)); tn("sine", 120, L(0.001, 0.008)); tn("sine", 15734, L(0.0008, 0.006));
      ev(L(0.04, 0.12), function (t) { sweep(t, R(0.25, 0.45), 130, 90, L(0.01, 0.05), "sawtooth"); });                         // imagem rolando
      ev(L(0.05, 0.25), function (t) { burst(t, 0.006, "highpass", 2500, 0.7, L(0.02, 0.1)); });                                // estalo do tubo
    } else if (mode === "pa") {          // Megafone: faixa média gritante, distorção, eco de rua
      chain(bq("highpass", L(250, 600), 0.7)); chain(bq("lowpass", L(5500, 3000), 0.7)); chain(bq("peaking", 1800, 1.2, L(3, 10)));
      chain(shaper(tanhCurve(L(2, 7)))); chain(comp(-28, 12));
      var dl = ac.createDelay(1), fb = gn(L(0.15, 0.4)), dlp = bq("lowpass", 2200, 0.6), ew = gn(L(0.2, 0.55));
      dl.delayTime.value = 0.16; cur.connect(dl); dl.connect(dlp); dlp.connect(fb); fb.connect(dl); dlp.connect(ew); ew.connect(g);   // eco que bate nos prédios
      mk = 0.55;
      bd(white(), bq("bandpass", 1800, 0.6), L(0.003, 0.02));
      ev(L(0, 0.04), function (t) { sweep(t, R(0.5, 0.9), 2400, 2750, 0.015); });                                               // microfonia rara
    } else if (mode === "tape") {        // Fita cassete: abafada, saturada, oscila, chiado, falhas
      src.playbackRate.setValueAtTime(L(0.8, 0.5), at); src.playbackRate.linearRampToValueAtTime(1, at + 0.3);                   // a fita pega velocidade
      src.playbackRate.setValueAtTime(1, tEnd - 0.32); src.playbackRate.linearRampToValueAtTime(L(0.75, 0.35), tEnd - 0.02);       // e desacelera no fim
      chain(bq("highpass", 50, 0.7)); chain(bq("lowshelf", 200, 0.7, L(0, 3))); chain(bq("highshelf", 3500, 0.7, -L(0, 5)));
      chain(bq("lowpass", L(14000, 5500), 0.7)); chain(shaper(tanhCurve(L(1.1, 2.2))));
      var del = ac.createDelay(0.1); del.delayTime.value = 0.025; chain(del);
      lf(0.55, L(0.0004, 0.0028), del.delayTime); lf(6.8, L(0.00008, 0.0006), del.delayTime); lf(0.12, L(0.0002, 0.0015), del.delayTime);   // wow e flutter
      var dg = chain(gn(1)), lastEnd = 0;
      ev(L(0.02, 0.16), function (t) {   // a fita falha por um instante
        if (t < lastEnd || t > tEnd - 0.8) return; var l = R(0.05, 0.25), d = R(0.25, 0.6); lastEnd = t + l + 0.1;
        dg.gain.setValueAtTime(1, t); dg.gain.linearRampToValueAtTime(d, t + 0.03); dg.gain.setValueAtTime(d, t + l); dg.gain.linearRampToValueAtTime(1, t + l + 0.06);
      });
      bd(white(), bq("highpass", 5500, 0.7), L(0.004, 0.03));
      mk = 0.6;
    } else if (mode === "lofi") {        // Lo-Fi / Vinil: poucos bits, filtro, estalinhos, ronco, oscilação leve
      chain(bq("highpass", 60, 0.7)); chain(bq("lowpass", L(11000, 4500), 0.7));
      chain(gn(0.9)); chain(shaper(crushCurve(Math.round(L(96, 14))))); chain(bq("lowpass", L(12000, 6500), 0.7)); chain(shaper(tanhCurve(L(1.1, 1.8))));
      var d2 = ac.createDelay(0.1); d2.delayTime.value = 0.02; chain(d2); lf(0.6, L(0.0002, 0.0016), d2.delayTime);
      mk = 0.7;
      bd(crackle(), bq("bandpass", 3200, 0.5), L(0.12, 0.6));
      bd(white(), bq("lowpass", 80, 0.7), L(0.01, 0.05));
      ev(L(0.1, 0.6), function (t) { burst(t, R(0.003, 0.012), "bandpass", R(1500, 5000), 0.8, L(0.05, 0.25) * R(0.3, 1)); });
    } else if (mode === "phone") {       // Telefone anos 90: faixa estreita (300 a 3400), poucos bits, chiado de linha
      twice("highpass", L(250, 420), 0.7); twice("lowpass", L(4200, 3000), 0.7); chain(bq("peaking", 1200, 1, L(1, 4)));
      chain(gn(0.9)); chain(shaper(crushCurve(Math.round(L(160, 40))))); chain(shaper(tanhCurve(L(1, 2.6)))); chain(comp(-24, 8));
      mk = 0.75;
      bd(white(), bq("bandpass", 1500, 0.6), L(0.004, 0.03));
      tn("sine", 60, L(0, 0.006));
      ev(L(0.02, 0.1), function (t) { burst(t, 0.004, "bandpass", 2500, 1, L(0.03, 0.12)); });
    } else if (mode === "super") {       // Alto-falante de supermercado: caixa de teto, sala grande
      chain(bq("highpass", 180, 0.7)); chain(bq("lowpass", L(7500, 3800), 0.7)); chain(bq("peaking", 900, 0.7, L(1, 5))); chain(bq("peaking", 3200, 1, -2));
      mk = 1.2;
      var dry = gn(L(0.7, 0.55) * mk), pre = ac.createDelay(0.2), wlp = bq("lowpass", L(5000, 2800), 0.7), cv = ac.createConvolver(), wet = gn(L(0.25, 0.8) * mk);
      pre.delayTime.value = 0.035; cv.buffer = ir(2.4, 2.6);
      cur.connect(dry); dry.connect(g); cur.connect(pre); pre.connect(wlp); wlp.connect(cv); cv.connect(wet); wet.connect(g); cur = null;
      bd(white(), bq("bandpass", 3000, 0.6), L(0.002, 0.012));
      tn("sine", 60, L(0.001, 0.007));
    } else if (mode === "walkie") {      // Rádio policial: faixa bem estreita, estourada
      twice("highpass", L(350, 650), 0.7); chain(bq("lowpass", L(3800, 2600), 0.7)); chain(bq("lowpass", L(3800, 2600), 0.7));
      chain(bq("peaking", 1500, 1.5, L(3, 9))); chain(shaper(tanhCurve(L(3, 10)))); chain(bq("lowpass", 3000, 0.7)); chain(comp(-35, 20, 0.002, 0.1));
      mk = 0.92;
      bd(white(), bq("bandpass", 1800, 0.7), L(0.012, 0.06));
      ev(L(0.08, 0.4), function (t) { burst(t, R(0.03, 0.15), "bandpass", R(1500, 3500), 0.6, L(0.03, 0.12)); });                // rajadas de estática
    }
    if (cur) { var og = gn(mk); cur.connect(og); og.connect(g); }
    g.connect(master);
    var fi = o.fi || 0.3, fo = o.fo || 0.22, fo0 = Math.max(at + fi, tEnd - fo), dk = o.duck;   // a música sai e entra "por baixo" do som de troca; dk = abaixar sem parar (Roleta)
    g.gain.setValueAtTime(0.1, at); g.gain.linearRampToValueAtTime(1, at + fi);
    if (dk && dk.at > at + fi && dk.at + dk.dur < fo0) { g.gain.setValueAtTime(1, dk.at); g.gain.linearRampToValueAtTime(dk.v, dk.at + dk.dur); g.gain.setValueAtTime(dk.v, fo0); }
    else g.gain.setValueAtTime(1, fo0);
    g.gain.linearRampToValueAtTime(0.06, tEnd - 0.02); g.gain.setValueAtTime(0, tEnd);
    add(src, at, tEnd + 0.05, off);
    return src;
  }

  /* ---- o som da troca de música, de 0,3 s antes até uns 0,5 s depois de t.
     kind 0 = entre duas músicas com efeito, 1 = só a entrada (1ª música), 2 = só a saída (passagem pra música limpa, que entra sem ruído) ---- */
  function seam(mode, t, kind) {
    var O = kind !== 1, I = kind !== 2, a = (kind === 0 ? 1 : 0.8) * (0.55 + 0.7 * k), t0 = O ? t - 0.3 : t - 0.02, tE = I ? t + 0.5 : t + 0.1;
    if (mode === "am") {                 // o botão de sintonia passando por estações
      nz("bandpass", O ? 700 : 3500, 3500, t0, O ? t - 0.04 : t0 + 0.01, t + 0.08, tE, 0.2 * a, 0.6, 1200);
      if (O) sweep(t0, 0.36, 2800, 420, 0.035 * a);
      if (I) sweep(t - 0.02 + (O ? 0 : 0.02), 0.3, 300, 2100, 0.018 * a);
      [-0.12, 0.04, 0.2].forEach(function (d) { if ((d < 0 && O) || (d >= 0 && I)) burst(t + d, R(0.02, 0.06), "bandpass", R(2000, 4200), 0.7, 0.18 * a * R(0.5, 1)); });
    } else if (mode === "crt") {         // mudança de canal: estalo, chuvisco, imagem rolando
      if (O) { burst(t - 0.05, 0.012, "highpass", 3000, 0.7, 0.28 * a); sweep(t - 0.05, 0.22, 95, 38, 0.32 * a); }
      nz("highpass", 900, 900, t - 0.03, t - 0.01, t + 0.1, tE, 0.2 * a, 0.7);
      nz("highpass", 3500, 3500, t + 0.05, t + 0.1, t + 0.2, tE + 0.05, 0.07 * a, 0.7);
      var lp = bq("lowpass", 1100, 0.7); lp.connect(master); sweep(t0, 0.5, 130, 100, 0.04 * a, "sawtooth", lp);
      if (I) sweep(t + 0.04, 0.3, 8000, 2500, 0.015 * a);
      if (kind === 1) sweep(t, 0.9, 52, 30, L(0.08, 0.25));   // ligando a TV: o "bwoong" da desmagnetização
    } else if (mode === "pa") {          // batida de microfone e microfonia
      if (O) { sweep(t - 0.28, 0.42, 1700, 3100, 0.045 * a); nz("bandpass", 1800, 1800, t - 0.2, t - 0.15, t - 0.05, t + 0.1, 0.12 * a, 0.6); }
      burst(t - 0.04, 0.006, "highpass", 2500, 0.7, 0.3 * a); sweep(t - 0.04, 0.16, 120, 55, 0.28 * a);
      if (I) { burst(t + 0.02, 0.01, "bandpass", 600, 0.8, 0.25 * a); nz("bandpass", 1800, 1800, t + 0.04, t + 0.08, t + 0.15, tE, 0.09 * a, 0.6); }
    } else if (mode === "tape") {        // fita parando e voltando a rodar (a música já desacelera e acelera sozinha)
      if (O) { nz("bandpass", 500, 4500, t - 0.28, t - 0.1, t - 0.08, t - 0.02, 0.12 * a, 0.8); burst(t - 0.02, 0.02, "lowpass", 400, 0.7, 0.3 * a); burst(t - 0.02, 0.006, "highpass", 2000, 0.7, 0.2 * a); }
      if (I) { burst(t + 0.03, 0.02, "lowpass", 400, 0.7, 0.3 * a); nz("highpass", 5500, 5500, t + 0.02, t + 0.05, t + 0.2, tE, 0.09 * a, 0.7); }
    } else if (mode === "lofi") {        // a agulha riscando e caindo no disco
      if (O) { nz("highpass", 1200, 6500, t - 0.12, t - 0.02, t, t + 0.06, 0.28 * a, 0.7); burst(t - 0.02, 0.01, "bandpass", 2500, 0.8, 0.3 * a); }
      if (I) { sweep(t + 0.03, 0.18, 75, 40, 0.3 * a); burst(t + 0.12, 0.01, "bandpass", 3000, 0.8, 0.3 * a); burst(t + 0.25, 0.008, "bandpass", 2000, 0.8, 0.22 * a); }
    } else if (mode === "phone") {       // clique de linha e bipes de tecla
      var tk = bq("lowpass", 3400, 0.7), th2 = bq("highpass", 300, 0.7); tk.connect(th2); th2.connect(master);
      function dtmf(tt, f1, f2) { sweep(tt, 0.08, f1, f1 * 1.001, 0.05 * a, "sine", tk); sweep(tt, 0.08, f2, f2 * 1.001, 0.05 * a, "sine", tk); }
      if (O) burst(t - 0.04, 0.005, "bandpass", 2500, 1, 0.35 * a);
      if (I) { dtmf(t + 0.03, 697, 1209); dtmf(t + 0.15, 770, 1336); nz("bandpass", 1500, 1500, t, t + 0.03, t + 0.15, tE, 0.1 * a, 0.6); }
      else nz("bandpass", 1500, 1500, t - 0.05, t - 0.02, t, tE, 0.08 * a, 0.6);
    } else if (mode === "super") {       // "ding-dong" do aviso, com eco da sala
      var bus = gn(1), blp = bq("lowpass", 4800, 0.7), bdry = gn(0.6), bcv = ac.createConvolver(), bwet = gn(0.7);
      bcv.buffer = ir(2.4, 2.6); bus.connect(blp); blp.connect(bdry); bdry.connect(master); blp.connect(bcv); bcv.connect(bwet); bwet.connect(master);
      function bell(tt, f, vol) {
        [[1, 1], [2, 0.35], [3.01, 0.12]].forEach(function (p) {
          var o = ac.createOscillator(), og = gn(0.0001), t1 = T(tt); o.frequency.value = f * p[0]; o.connect(og); og.connect(bus);
          og.gain.setValueAtTime(0.0001, t1); og.gain.linearRampToValueAtTime(vol * p[1], t1 + 0.01); og.gain.exponentialRampToValueAtTime(0.0005, t1 + 1.1); add(o, t1, t1 + 1.15);
        });
      }
      var o0 = kind === 1 ? 0.08 : 0;
      burst(t - 0.08 + o0, 0.01, "bandpass", 1000, 0.8, 0.18 * a);
      bell(t - 0.06 + o0, 659.3, 0.13 * a); bell(t + 0.22 + o0, 523.3, 0.13 * a);
    } else if (mode === "walkie") {      // fim de fala com bipe e o squelch abrindo
      if (O) { sweep(t - 0.3, 0.1, 1200, 1180, 0.1 * a); nz("bandpass", 2200, 2200, t - 0.2, t - 0.18, t - 0.1, t + 0.05, 0.2 * a, 0.6); }
      if (I) { burst(t + 0.02, 0.006, "highpass", 2000, 0.7, 0.3 * a); nz("bandpass", 2200, 2200, t + 0.03, t + 0.05, t + 0.15, t + 0.3, 0.22 * a, 0.6); }
    }
  }
  return { song: song, seam: seam, count: function () { return count; } };
}
/* FX-ENGINE-END */
/* Transições entre as cenas (aba Som → Transição): Cortina (a de sempre), Sintonizando (procurando estação no rádio), Chuvisco (TV sem sinal) e Glitch.
   Cada uma tem a imagem (desenhada em renderAt) e o som (aqui). A última coluna é quanto tempo a troca dura, em segundos. */
var TRANS = [["curtain", "Cortina", "A cena nova sobe por cima da anterior, e o vídeo começa direto na primeira cena. O som da troca é o do perfil escolhido acima.", 0.5],
  ["cs1", "Cortina + sintonia", "A cortina sobe com um fio de chiado na borda e o som do rádio procurando estação, no mesmo tempo da cortina (0,5 s). O vídeo começa como quem liga o rádio (uns 1,5 s a mais).", 0.5],
  ["cs2", "Cortina + chuvisco", "O padrão. A cena nova sobe saindo do chuvisco, com dois saltinhos rápidos do rádio, no tempo da cortina. O vídeo também começa saindo do chuvisco (uns 1,1 s a mais).", 0.5],
  ["scan", "Sintonizando", "Procurando estação no rádio: chiado, pedaços de emissoras e apitos, com o dial na tela, até a música entrar. Cada troca dura uns 1,7 s e o vídeo fica um pouco mais longo. O vídeo também começa na sintonia.", 1.7],
  ["roll", "Roleta", "Uma roleta de fotos dos seus artistas mais ouvidos gira (cada vez mais devagar, com som de roleta) e para no sorteado, e o círculo se abre na cena nova. Gira pouco pro 2º e mais pro 1º. Pro card ela nem aparece: só o som de sucesso e o círculo abrindo, de uma vez. A música não corta: abaixa aos poucos por trás da roleta e a próxima sobe quando ela trava. O vídeo também começa na roleta, até o 3º lugar, e fica uns 12 s mais longo. O dado (aba Música) sorteia outros artistas.", 3.4],];
var OPENS = [["scan", "Sintonizando", "O vídeo começa como quem acaba de ligar o rádio: chiado e pedaços de emissoras, a imagem aparecendo do chuvisco e a música entrando. Dura uns 1,5 s a mais.", 1.5],
  ["static", "Chuvisco", "O vídeo começa em TV sem sinal e a imagem surge do chuvisco. Dura uns 1,1 s a mais.", 1.1],
  ["glitch", "Glitch", "O vídeo começa com a imagem falhando e se firmando. Dura uns 0,8 s a mais.", 0.8],
  ["none", "Nenhuma", "O vídeo começa direto na primeira cena.", 0]];
var TUNE_URL = "/vendor/hc-tune.mp3", TUNE_AB = null;
function loadTune(ac) {   // gravação real de alguém girando o dial do rádio (hc-tune.mp3); se não carregar, a troca usa o som sintético
  var p = TUNE_AB || (TUNE_AB = fetch(TUNE_URL).then(function (r) { return r.ok ? r.arrayBuffer() : null; }).catch(function () { return null; }));
  return p.then(function (ab) { return ab ? ac.decodeAudioData(ab.slice(0)) : null; }).catch(function () { return null; });
}
/* ---------- Roleta: tempos e sons ---------- */
var ROLL_LEN = { open: 3.0, second: 3.4, first: 5.6, card: 0.6 };   // duração da troca (s) na abertura (até o 3º), pro 2º, pro 1º (a giragem mais longa) e pro card; o vídeo cresce o que passar da cortina (0,5 s)
function rollFlips(T, i0, iF) {   // instantes (0..T) em que a roleta troca de foto: bem rápido no começo e cada vez mais devagar, parando na sorteada em T
  var g = Math.log(iF / i0) / T, ts = [], t = 0, n = 0;
  while (t < T - 0.1 && n++ < 600) { ts.push(t); t += i0 * Math.exp(g * t); }
  ts.push(T); return ts;
}
function rollTimes(L, card) {   // a roleta gira de a até b dentro da troca; depois vêm a trava (0,3 s) e o círculo abrindo a cena nova (0,5 s)
  if (card) return { a: 0, b: 0, T: 0, times: [0] };   // pro card nem aparece a roleta: o som de sucesso e o círculo abrindo saem juntos, de uma vez
  var a = 0.18, b = Math.max(a + 0.8, L - 0.8), T = b - a;
  return { a: a, b: b, T: T, times: rollFlips(T, card ? 0.05 : 0.04, card ? 0.15 : 0.34) };
}
var ROLL_URLS = { tick: "/vendor/roleta-clique.wav", settle: "/vendor/roleta-parada.wav", win: "/vendor/roleta-sucesso.mp3" }, ROLL_AB = null;
function loadRoll(ac) {   // clique e parada da roleta (da gravação enviada) e o som de sucesso do final; se algum não carregar, entra um som sintético
  var ks = Object.keys(ROLL_URLS);
  var p = ROLL_AB || (ROLL_AB = Promise.all(ks.map(function (k) { return fetch(ROLL_URLS[k]).then(function (r) { return r.ok ? r.arrayBuffer() : null; }).catch(function () { return null; }); })));
  return p.then(function (abs) {
    return Promise.all(abs.map(function (ab) { return ab ? ac.decodeAudioData(ab.slice(0)).catch(function () { return null; }) : null; })).then(function (bs) { var o = {}; ks.forEach(function (k, i) { o[k] = bs[i]; }); return o; });
  }).catch(function () { return null; });
}

function trEngine(ac, master, nodes, k, tune, roll) {
  var WB = null;
  function R(a, b) { return a + Math.random() * (b - a); }
  function T(t) { return Math.max(t, ac.currentTime + 0.003); }
  function gn(v) { var g = ac.createGain(); g.gain.value = v; return g; }
  function bq(type, f, q) { var n = ac.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; }
  function white() {
    if (WB) return WB;
    var n = Math.floor(ac.sampleRate * 2), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0), i;
    for (i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return (WB = b);
  }
  function env(g, at, dur, peak, fin, fout) {
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(peak, at + fin);
    g.gain.setValueAtTime(peak, at + Math.max(fin, dur - fout)); g.gain.linearRampToValueAtTime(0.0001, at + dur);
  }
  function noise(at, dur, ftype, f0, f1, q, peak, fin, fout) {   // ruído filtrado, com a frequência andando de f0 até f1
    var s = ac.createBufferSource(), f = bq(ftype, f0, q), g = gn(0.0001);
    at = T(at); s.buffer = white(); s.loop = true; s.connect(f); f.connect(g); g.connect(master);
    f.frequency.setValueAtTime(f0, at); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, at + dur);
    env(g, at, dur, peak, fin, fout); s.start(at, R(0, 1.5)); s.stop(at + dur + 0.05); nodes.push(s);
  }
  function hop(at, dur, peak, lo, hi) {   // chiado que pula de estação em estação
    var s = ac.createBufferSource(), f = bq("bandpass", 1500, 1.3), g = gn(0.0001), tt;
    at = T(at); s.buffer = white(); s.loop = true; s.connect(f); f.connect(g); g.connect(master);
    for (tt = at; tt < at + dur; tt += R(0.06, 0.2)) { f.frequency.setValueAtTime(R(lo, hi), tt); g.gain.setValueAtTime(peak * R(0.25, 1), tt); }
    g.gain.setValueAtTime(peak * 0.5, at + dur - 0.06); g.gain.linearRampToValueAtTime(0.0001, at + dur);
    s.start(at, R(0, 1.5)); s.stop(at + dur + 0.05); nodes.push(s);
  }
  function tone(type, at, dur, f0, f1, peak) {
    var o = ac.createOscillator(), g = gn(0.0001);
    at = T(at); o.type = type; o.frequency.setValueAtTime(f0, at); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, at + dur);
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(peak, at + Math.min(0.01, dur / 3)); g.gain.exponentialRampToValueAtTime(0.0005, at + dur);
    o.connect(g); g.connect(master); o.start(at); o.stop(at + dur + 0.03); nodes.push(o);
  }
  function sample(at, dur, peak) {   // um pedaço qualquer da gravação do dial
    var s = ac.createBufferSource(), g = gn(0.0001);
    at = T(at); s.buffer = tune; s.connect(g); g.connect(master);
    env(g, at, dur, peak, 0.06, Math.min(0.45, dur * 0.4)); s.start(at, R(0, Math.max(0, tune.duration - dur - 0.1)), dur); nodes.push(s);
  }
  function fast(kind, t) {   // sintonia rápida, no tempo da cortina (0,5 s)
    var v = 0.5 + 0.5 * k, i;
    if (kind === "cs1") {
      if (tune) sample(t - 0.12, 0.62, Math.min(0.9, 0.5 + 0.45 * k));
      else { hop(t - 0.12, 0.62, 0.2 * v, 700, 5200); tone("sine", t - 0.05, 0.4, 2400, 600, 0.04 * v); }
    } else if (kind === "cs2") {
      if (tune) { sample(t - 0.1, 0.3, Math.min(0.9, 0.5 + 0.45 * k)); sample(t + 0.15, 0.3, Math.min(0.85, 0.45 + 0.4 * k)); }
      else { hop(t - 0.1, 0.55, 0.2 * v, 700, 5200); noise(t - 0.1, 0.5, "highpass", 3000, 3000, 0.7, 0.05 * v, 0.05, 0.2); }
    }
  }
  var RB = roll || null;
  function rb(buf, at, gain, rate) {   // toca um som já carregado
    if (!buf) return false;
    var sr = ac.createBufferSource(), g = gn(gain); sr.buffer = buf; sr.playbackRate.value = rate || 1; sr.connect(g); g.connect(master); sr.start(T(at)); nodes.push(sr); return true;
  }
  function rollSound(t, L, entry, seg) {
    var card = !!(seg && seg.type === "card"), rp;
    rp = rollTimes(L, card);
    if (!card) // um clique a cada troca de foto (mesmos instantes da imagem), mais fortes conforme a roleta desacelera
    rp.times.forEach(function (x, j) {
      if (j === rp.times.length - 1 && RB && RB.settle) return;
      if (!rb(RB && RB.tick, t + rp.a + x, 0.7 * (0.5 + 0.5 * Math.pow(x / rp.T, 0.7)) * R(0.86, 1), R(0.94, 1.08))) tone("square", t + rp.a + x, 0.012, 1800, 900, 0.07);
    });
    if (!card && !rb(RB && RB.settle, t + rp.b, 1, 1)) tone("sine", t + rp.b, 0.35, 880, 660, 0.15);
    if (card) { if (!rb(RB && RB.win, t + rp.b, 0.95, 1)) { tone("sine", t + rp.b, 0.5, 660, 660, 0.12); tone("sine", t + rp.b + 0.18, 0.5, 880, 880, 0.12); tone("sine", t + rp.b + 0.36, 0.7, 1320, 1320, 0.12); } }
  }
  function play(kind, t, L, entry, seg) {
    if (kind === "roll") { rollSound(t, L, entry, seg); return; }
    if (kind.indexOf("cs") === 0) { fast(kind, t); return; }   // t = onde a troca começa (a cena nova), L = duração dela; entry = a abertura do vídeo (só uma entradinha)
    var a = entry ? t : t - 0.22, e = t + L - 0.1, d = e - a, v = 0.5 + 0.5 * k, i;
    if (kind === "scan") {
      if (tune) sample(a, d, Math.min(0.95, 0.45 + 0.55 * k) * (entry ? 0.85 : 1));
      else {
        hop(a, d, 0.2 * v, 700, 5200); noise(a, d, "highpass", 3500, 3500, 0.7, 0.04 * v, 0.1, 0.3);
        if (!entry) { tone("sine", a + 0.1, 0.55, 2400, 420, 0.05 * v); tone("sine", a + 0.5, 0.6, 500, 2100, 0.04 * v); tone("sine", a + 0.95, 0.4, 1700, 900, 0.03 * v); }
      }
    } else if (kind === "static") {
      noise(a, d, "highpass", 1400, 1400, 0.7, (0.14 + 0.2 * k), 0.05, 0.35);
      noise(a, d, "bandpass", 4500, 4500, 0.6, 0.06 * v, 0.1, 0.3);
      if (!entry) { tone("sine", t - 0.02, 0.4, 95, 38, 0.3 * v); noise(t + 0.15, 0.3, "lowpass", 300, 120, 0.7, 0.12 * v, 0.02, 0.2); }
    } else if (kind === "glitch") {
      var n = Math.max(3, Math.round(d / 0.07));
      for (i = 0; i < n; i++) {
        var tt = a + i * (d / n) + R(0, 0.03), r = Math.random();
        if (r < 0.4) noise(tt, R(0.025, 0.07), "highpass", R(1800, 4500), R(1800, 4500), 0.7, 0.22 * v, 0.004, 0.02);
        else if (r < 0.75) tone("square", tt, R(0.04, 0.09), R(200, 2400), R(200, 2400), 0.06 * v);
        else tone("sawtooth", tt, R(0.05, 0.12), R(1500, 3500), R(120, 400), 0.07 * v);
      }
      if (!entry) tone("square", t, 0.14, 3000, 150, 0.08 * v);
    }
  }
  return { play: play };
}

  var DEF = { sec: 4, cardSec: 25, start: 0, openMute: false, tpl: "classic", mode: "off", fxk: 60, trans: "cs2", tv: 2 };
  var N_OPEN = 3;          // artistas na abertura: sempre 3
  var SEC_CYCLE = [4, 5, 6];   // o botão de segundos anda 4 → 5 → 6 → 4
  var SLOT_COL = ["#f5c518", "#c7ced8", "#cd7f32"];   // amarelo, prata, bronze: 1º, 2º e 3º artista (o card é branco)
  var WIPE = 0.5;          // segundos da cortina entre uma cena e a próxima
  var PREV_AT = 5;         // de onde, dentro dos 30 s do Deezer, saem os trechos pontuais dos artistas
  var MAX_STRIPS = 4;
  var VL = 360;            // etiqueta do disco / miolo de cada foto: lado do quadrado onde a foto é posicionada (escala sozinho nos outros tamanhos)
  var TEMPLATES = [["classic", "Clássico", "Fotos em faixas"], ["classicC", "Clássico consistência", "Fotos centralizadas, com o nome encaixado num retângulo"],
    ["vinyl", "Disco", "Disco girando, nome junto. Toque de novo pra mudar o tamanho"], ["vinylC", "Disco consistência", "Igual ao Disco, com o nome encaixado num retângulo. Toque de novo pra mudar o tamanho"],
    ["circle", "Círculo", "Foto dentro do círculo, nome junto"], ["circleC", "Círculo consistência", "Círculo com o nome encaixado num retângulo. Toque de novo pra mudar o tamanho"]];
  /* templates "de forma": uma forma no meio (disco ou círculo) com o nome colado embaixo e o fundo desfocado sempre ligado; sem configurações.
     up/down: quanto a forma ocupa acima e abaixo do centro dela (px do vídeo, antes de qualquer redução) */
  var FRONT = { vinyl: { k: "vinyl" }, vinylC: { k: "vinyl", box: 1 },
    circle: { k: "circle", R: 320, up: 344, down: 344 }, circleC: { k: "circle", box: 1, sized: 1 } };
  var DSZ = [["pequeno", 520], ["médio", 700], ["grande", 900]];   // tamanhos do disco: S.set.dsz 1, 2, 3 (cada toque no template passa pro próximo: médio → grande → pequeno)
  function selMax() { return FRONT[S.set.tpl] ? 2 : MAX_STRIPS; }   // nos templates de forma: 1 foto no meio e 1 atrás
  function isSized(t) { var c = FRONT[t]; return !!c && (c.k === "vinyl" || !!c.sized); }   // modelos com 3 tamanhos
  function frontCfg(t) {
    var c = FRONT[t]; if (!c || !isSized(t)) return c;
    var D = DSZ[S.set.dsz - 1][1];
    return c.k === "vinyl" ? { k: "vinyl", box: c.box, D: D, up: D / 2, down: D / 2 } : { k: "circle", box: 1, R: D / 2 - 16, up: D / 2 + 8, down: D / 2 + 8 };
  }
  var NAME_OV = 60;        // o nome sobe esse tanto por cima da borda de baixo da forma: bem junto
  var S = null;
  var KEEP = null;   // músicas e opções escolhidas: ficam na memória enquanto o site está aberto (trocar de aba não perde)
  var infoCache = {}, bufCache = {}, albCache = {};

  function init() {
    U = root.HCShare && root.HCShare._u;
    if (!U) return false;
    if (U.albCache) albCache = U.albCache;   // a mesma cache de capas do card (guardada no navegador)
    el = U.el; IC = U.IC; clamp = U.clamp; lerp = U.lerp; easeOut = U.easeOut; tkey = U.tkey; enc = U.enc; MONO = U.MONO; SANS = U.SANS; setLS = U.setLS; rrect = U.rrect;
    return true;
  }
  function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeBack(t) { var c = 1.70158; t = clamp(t, 0, 1) - 1; return 1 + (c + 1) * t * t * t + c * t * t; }
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sem storage: segue só na sessão */ } }
  function rgbOf(s, fb) { var p = String(s || "").split(",").map(function (v) { return parseInt(v, 10); }); return p.length === 3 && p.every(function (v) { return !isNaN(v); }) ? p : fb; }
  function rgba(c, a) { return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")"; }
  function mmss(sec) { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ":" + (sec % 60 < 10 ? "0" : "") + (sec % 60); }

  /* ---------- imagens ---------- */
  function imgUrl(u) { return !u ? "" : (/^(data:|blob:|\/)/.test(u) ? u : "/img?u=" + enc(u)); }
  function imgFor(u) {
    if (!u) return Promise.resolve(null);
    if (!S.imgs[u]) S.imgs[u] = U.loadImg(imgUrl(u)).then(function (im) { S.got[u] = im; return im; });
    return S.imgs[u];
  }
  function got(u) { return (S && S.got[u]) || null; }
  function drawCover(x, img, dx, dy, dw, dh, zoom, px, py) {   // como o "background-size: cover", com zoom e âncora (0 a 1)
    var ir = img.width / img.height, dr = dw / dh, sw, sh;
    if (ir > dr) { sh = img.height; sw = sh * dr; } else { sw = img.width; sh = sw / dr; }
    sw /= zoom; sh /= zoom;
    x.drawImage(img, (img.width - sw) * px, (img.height - sh) * py, sw, sh, dx, dy, dw, dh);
  }

  /* posição de uma foto dentro da faixa (tl = tamanho da faixa, n = tamanho da foto): zoom s, deslocamento x/y (em %), giro r, espelho m */
  function adjGeom(ad, tl, n) {
    var k = Math.max(tl.w / n.w, tl.h / n.h) * ad.s, w = n.w * k, h = n.h * k, mx = (w - tl.w) / 2, my = (h - tl.h) / 2;
    var rx = Math.max(mx, tl.w * 0.5), ry = Math.max(my, tl.h * 0.5);
    return { w: w, h: h, mx: mx, my: my, rx: rx, ry: ry, x: -mx + ad.x / 100 * rx, y: -my + ad.y / 100 * ry };
  }
  function adDefault(tl, n, px, py, z) {   // o enquadramento padrão (âncoras e zoom) escrito como posição, pra começar a editar de onde a cena já está
    var g = adjGeom({ x: 0, y: 0, s: z }, tl, n);
    return { x: g.rx ? clamp(100 * g.mx * (1 - 2 * px) / g.rx, -200, 200) : 0, y: g.ry ? clamp(100 * g.my * (1 - 2 * py) / g.ry, -200, 200) : 0, s: z, r: 0, m: 0 };
  }
  function adjKey(u) { var t = S.set.tpl; return (/^(classic|classicC|slide)$/.test(t) ? "" : t.replace(/C$/, "") + "|") + u; }   // os dois Clássicos e o Deslizar usam as mesmas faixas, então dividem os ajustes de foto
  function tileGeom(n) {
    var c = FRONT[S.set.tpl]; if (!c) return { w: W / n, h: S.H };
    return c.k === "circle" ? { w: 640, h: 640 } : { w: VL, h: VL };
  }
  function autoAdj(tl, n, px, py, z) { return adDefault(tl, n, px, py, z); }
  var blurCache = {}, blurN = 0;
  function blurFill(img, w, h) {   // a própria foto desfocada, pra preencher o que a foto menor não cobre (como no mapa)
    var key = (img.src || "") + "|" + Math.round(w) + "x" + Math.round(h);
    if (blurCache[key]) return blurCache[key];
    if (blurN > 24) { blurCache = {}; blurN = 0; }
    var a = document.createElement("canvas"); a.width = Math.max(8, Math.round(w / 14)); a.height = Math.max(8, Math.round(h / 14));
    var ax = a.getContext("2d"); ax.imageSmoothingQuality = "high"; drawCover(ax, img, 0, 0, a.width, a.height, 1.15, 0.5, 0.5);
    var b = document.createElement("canvas"); b.width = Math.max(8, Math.round(w / 3)); b.height = Math.max(8, Math.round(h / 3));
    var bx = b.getContext("2d"); bx.imageSmoothingQuality = "high"; bx.drawImage(a, 0, 0, b.width, b.height);
    bx.fillStyle = "rgba(0,0,0,0.22)"; bx.fillRect(0, 0, b.width, b.height);
    blurN++; return (blurCache[key] = b);
  }
  function drawAdj(x, img, l, w, h, ad, prog) {
    var g = adjGeom(ad, { w: w, h: h }, { w: img.width, h: img.height }), bz = 1 + 0.05 * (1 - easeOut(prog));
    x.save(); x.translate(l + w / 2, h / 2); x.scale(bz, bz); x.translate(-(l + w / 2), -h / 2);
    x.drawImage(blurFill(img, w, h), l, 0, w, h);
    x.translate(l + g.x + g.w / 2, g.y + g.h / 2); x.rotate((ad.r || 0) * Math.PI / 180); if (ad.m) x.scale(-1, 1);
    x.drawImage(img, -g.w / 2, -g.h / 2, g.w, g.h); x.restore();
  }

  /* ---------- tempo: quem aparece quando ---------- */
  function trFull(k) { return k === "scan" || k === "static" || k === "glitch" || k === "roll"; }   // as que trocam a cortina por outra coisa
  function curtainFx(cx, kind, p, e, H, tl) {   // enfeites da cortina das variantes "Cortina + …": tudo reto, na altura da borda da cortina
    var edge = H * (1 - e), tile = noiseTiles(Math.round(120 * H / W))[0], I = Math.sin(Math.PI * p);
    cx.save(); cx.imageSmoothingEnabled = false;
    if (kind === "cs1") {   // faixa reta de chiado na borda da cortina
      var bh = H * 0.1 * (0.4 + I) + 4; cx.beginPath(); cx.rect(0, edge - bh * 0.5, W, bh); cx.clip(); cx.globalAlpha = 0.9;
      nz(cx, tile, tl, W, H);
    } else if (kind === "cs2") {   // a cena nova sai do chuvisco
      cx.beginPath(); cx.rect(0, edge, W, H - edge + 1); cx.clip(); cx.globalAlpha = 0.85 * (1 - sstep(0, 0.9, p)); nz(cx, tile, tl, W, H);
      cx.restore(); cx.save(); cx.imageSmoothingEnabled = false; cx.beginPath(); cx.rect(0, edge - H * 0.025, W, H * 0.05); cx.clip(); cx.globalAlpha = 0.9 * (1 - p * 0.5); nz(cx, tile, tl, W, H);
    }
    cx.restore();
  }
  function trKind() { return TRANS.some(function (x) { return x[0] === S.set.trans; }) ? S.set.trans : "curtain"; }
  var OP_OF = { curtain: "none", cs1: "scan", cs2: "static", scan: "scan", roll: "roll" };   // a abertura do vídeo acompanha o tipo de transição escolhido (um tipo só pra tudo)
  var OP_LEN = { none: 0, scan: 1.5, static: 1.1, roll: ROLL_LEN.open };
  function opKind() { return OP_OF[trKind()] || "none"; }
  function opLen() { return OP_LEN[opKind()] || 0; }
  function trLen() { return TRANS.filter(function (x) { return x[0] === trKind(); })[0][3]; }
  function nOpen() { return Math.min(N_OPEN, S.artists.length); }
  function monthEntry(name) { var na = U.normName(name), l = S.allArtists || [], i; for (i = 0; i < l.length; i++) if (U.sameArtist(U.normName(l[i].name), na)) return { e: l[i], rank: i + 1 }; return null; }
  function rankTxt(a) { return a.rank ? (a.rank < 10 ? "0" : "") + a.rank : "–"; }   // posição do artista no mês (pode passar de 5); sem posição se não tocou no mês
  function mkArtist(name, count) {   // artista de uma vaga: a posição na abertura é o lugar dele em S.artists (cor e ordem); "rank" é o lugar dele no mês
    var m = monthEntry(name), nm = m ? m.e.name : name;
    var ar = { name: nm, count: m ? Number(m.e.count) || 0 : (Number(count) || 0), rank: m ? m.rank : 0, photos: [], base: [], albums: [], sel: [], loading: true, adj: lsGet(STORE_ADJ + U.norm(nm)) || {} };
    ar.track = topTrackOf(nm); return ar;
  }
  function keepSlots() { if (KEEP && S) { KEEP.slots = S.artists.slice(0, N_OPEN).map(function (a) { return a.name; }); KEEP.month = S.o.monthLabel || ""; } }
  function artAt(i) { return nOpen() - 1 - i; }   // cena i da abertura ↔ posição do artista (serve nos dois sentidos): começa no 3º e termina no 1º
  function seamL(si, card) {   // duração da troca que ENTRA na cena si (a roleta tem tempos próprios: pro 2º, pro 1º e pro card)
    if (trKind() !== "roll") return trLen();
    return card ? ROLL_LEN.card : (artAt(si) === 0 ? ROLL_LEN.first : ROLL_LEN.second);
  }
  function plan() {
    var st = S.set, n = nOpen(), segs = [], t = 0, i, e, OL = opLen(), roll = trKind() === "roll", oroll = opKind() === "roll", Li, Lc, exc;   // e = tempo a mais que a transição escolhida toma de cada cena (0 na Cortina)
    for (i = 0; i < n; i++) { Li = i > 0 ? seamL(i, false) : 0; e = i > 0 ? Li - WIPE : (oroll ? OL - WIPE : OL); segs.push({ type: "intro", i: artAt(i), start: t, dur: st.sec + e, extra: e, lead: i > 0 || oroll ? 0 : OL, wipe: i > 0 ? Li : OL, shift: roll && (i > 0 || oroll) ? e : 0, music: true }); t += st.sec + e; }
    Lc = seamL(n, true); exc = Lc - WIPE;
    segs.push({ type: "card", start: t, dur: st.cardSec + exc, extra: exc, wipe: Lc, shift: roll ? exc : 0 });
    return { segs: segs, total: t + st.cardSec + exc, mainStart: t, cardStart: t };
  }
  function segAt(p, t) {
    for (var i = p.segs.length - 1; i >= 0; i--) if (t >= p.segs[i].start) return i;
    return 0;
  }

  /* ---------- cena: abertura de um artista ---------- */
  function lineLayouts(words) {   // todas as formas de quebrar o nome em 1, 2 ou 3 linhas
    var out = [words.join(" ")].map(function (l) { return [l]; }), i, j;
    for (i = 1; i < words.length; i++) out.push([words.slice(0, i).join(" "), words.slice(i).join(" ")]);
    for (i = 1; i < words.length; i++) for (j = i + 1; j < words.length; j++) out.push([words.slice(0, i).join(" "), words.slice(i, j).join(" "), words.slice(j).join(" ")]);
    return out;
  }
  function fitName(x, name, maxW, maxH) {
    var key = name + "|" + maxW + "|" + maxH;
    if (S.nameFit[key]) return S.nameFit[key];
    var words = String(name).toUpperCase().split(/\s+/).filter(Boolean), best = null;
    x.save(); x.font = "900 100px " + S.fam; setLS(x, -2);
    lineLayouts(words).forEach(function (L) {
      var wmax = 0; L.forEach(function (l) { wmax = Math.max(wmax, x.measureText(l).width); });
      var size = Math.min(300, maxW / Math.max(1, wmax) * 100, maxH / (L.length * 0.92));
      if (!best || size > best.size * 1.06 || (size > best.size * 0.94 && L.length < best.lines.length)) best = { size: size, lines: L };
    });
    x.restore();
    best.size = Math.max(60, Math.floor(best.size)); best.h = best.size * 0.92 * best.lines.length;
    S.nameFit[key] = best;
    return best;
  }
  /* nome encaixado num retângulo invisível (maxW × maxH): nunca quebra palavra (só nome único e comprido, tipo Radiohead, vira duas linhas);
     cada linha ganha a fonte que preenche a largura, então a linha curta fica maior e a comprida menor */
  function fitBox(x, name, maxW, maxH) {
    var key = "B|" + name + "|" + maxW + "|" + maxH;
    if (S.nameFit[key]) return S.nameFit[key];
    var words = String(name).toUpperCase().split(/\s+/).filter(Boolean), lays, best = null, CAP = 420;
    x.save(); x.font = "900 100px " + S.fam; setLS(x, -2);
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
    var out = { rows: rows, lines: best.L, size: Math.max.apply(null, rows.map(function (r) { return r.s; })), h: top };
    S.nameFit[key] = out;
    return out;
  }
  function layerClassic(x, a, tl, dur, first, prog, mid) {   // mid: foto no centro (Clássico consistência)
    var H = S.H;
    /* fotos atrás: faixas verticais lado a lado, cada uma com uma foto */
    var urls = a.sel.filter(function (u) { return got(u); }).slice(0, MAX_STRIPS), n = urls.length, i;
    if (n) {
      var sw = W / n;
      for (i = 0; i < n; i++) {
        var p = first ? easeOut(clamp((tl - 0.07 * i) / 0.6, 0, 1)) : 1, dir = i % 2 ? 1 : -1;
        var off = (1 - p) * H * dir + Math.sin(tl * 0.9 + i * 1.7) * 14 * p;
        var l = Math.round(i * sw + (i ? 3 : 0)), r = Math.round((i + 1) * sw - (i < n - 1 ? 3 : 0));
        x.save(); x.beginPath(); x.rect(l, 0, r - l, H); x.clip();
        x.translate(0, off);
        var ad = a.adj && a.adj[urls[i]];
        if (ad) drawAdj(x, got(urls[i]), i * sw, sw + 1, H, ad, prog);
        else if (mid) drawCover(x, got(urls[i]), i * sw, -20, sw + 1, H + 40, 1.14 - 0.1 * prog, 0.5, 0.5);
        else drawCover(x, got(urls[i]), i * sw, -20, sw + 1, H + 40, 1.32 - 0.2 * prog, i % 2 ? 0.3 : 0.7, 0.35);
        x.restore();
      }
    }
  }
  /* ---------- templates de movimento: mesma abertura, fotos com outras entradas e mais movimento ---------- */
  function tilePhoto(x, a, u, l, t0, w, h, z, px, py, prog) {   // uma foto dentro do retângulo (l, t0, w, h); respeita o "Posicionar foto" quando há ajuste
    var im = got(u), ad = a.adj && a.adj[u];
    if (!im || w < 2 || h < 2) return;
    x.save(); x.beginPath(); x.rect(l, t0, w, h); x.clip();
    if (ad) { x.translate(l + w / 2, t0 + h / 2); x.scale(z, z); x.translate(-(l + w / 2), -(t0 + h / 2)); x.translate(0, t0); drawAdj(x, im, l, w, h, ad, prog); }
    else drawCover(x, im, l, t0, w, h, z, px, py);
    x.restore();
  }
  function frontUrls(a) { return a.sel.slice(0, 1).filter(function (u) { return got(u); }); }   // a foto principal (no meio) dos templates de forma: uma só, sem revezar
  function introUrls(a) { return a.sel.filter(function (u) { return got(u); }).slice(0, MAX_STRIPS); }
  function layerSlide(x, a, tl, dur, prog) {   // faixas verticais: cada uma entra de um lado e a foto anda dentro dela, em sentidos opostos
    var H = S.H, urls = introUrls(a), n = urls.length, i;
    if (!n) return;
    var sw = W / n;
    for (i = 0; i < n; i++) {
      var p = easeOut(clamp((tl - 0.09 * i) / 0.75, 0, 1)), dir = i % 2 ? 1 : -1, dx = (1 - p) * W * 0.9 * dir, sg = i % 2 ? -1 : 1;
      var l = Math.round(i * sw + (i ? 3 : 0)), r = Math.round((i + 1) * sw - (i < n - 1 ? 3 : 0));
      x.save(); x.translate(dx, 0);
      tilePhoto(x, a, urls[i], l, 0, r - l, H, 1.5 + 0.12 * prog, clamp(0.5 + sg * (prog - 0.5) * 0.7, 0, 1), 0.4, prog);
      x.restore();
    }
  }
  var MOTION = { slide: layerSlide };
  function layerBlur(x, a, prog) {   // fundo dos templates de forma: a foto de fundo bem desfocada (sempre ligado)
    var im = got(a.sel[1]) || got(a.sel[0]), z = 1.08 + 0.06 * prog;   // a 2ª foto fica atrás; com uma só, ela vai nos dois lugares
    if (!im) return;
    x.save(); x.translate(W / 2, S.H / 2); x.scale(z, z); x.translate(-W / 2, -S.H / 2); x.drawImage(blurFill(im, W, S.H), 0, 0, W, S.H); x.restore();
  }
  /* o conjunto (forma + nome + reproduções + música) fica centralizado na área livre, um pouco abaixo do meio; a forma encolhe só se o nome for enorme */
  function groupLayout(x, a) {
    var H = S.H, c = frontCfg(S.set.tpl), zt = 200, zb = H - 170, tail = 186, minName = 270, maxW = W - 140;
    var room = zb - zt - tail + NAME_OV, objH = c.up + c.down, os = objH + minName > room ? clamp((room - minName) / objH, 0.45, 1) : 1;
    var up = c.up * os, down = c.down * os;
    var nameMax = Math.max(180, Math.min(H * 0.36, room - up - down));
    var fit = c.box ? fitBox(x, a.name, maxW, nameMax) : fitName(x, a.name, maxW, nameMax);
    var nh = fit.h, gh = up + down - NAME_OV + nh + tail, gt = zt + (zb - zt - gh) * 0.68;
    var cy = gt + up, nameTop = cy + down - NAME_OV;
    return { c: c, os: os, cy: cy, fit: fit, nameTop: nameTop };
  }
  /* as fotos se revezam dentro de um retângulo w×h (canto em 0,0), com fusão curta na troca; kb = zoom lento por cima */
  function paintSeq(x, a, urls, tl, dur, w, h, o) {
    var n = urls.length; if (!n) return;
    var per = dur / n, q = Math.min(n - 1, Math.floor(tl / per)), ft = tl - q * per;
    function one(u, al) {
      var im = got(u); if (!im) return;
      var ad = (o.adj && a.adj && a.adj[adjKey(u)]) || autoAdj({ w: w, h: h }, { w: im.width, h: im.height }, o.px == null ? 0.5 : o.px, o.py == null ? 0.5 : o.py, o.z || 1);
      x.save(); x.globalAlpha = al;
      if (o.kb) { var z = 1 + o.kb * clamp(tl / dur, 0, 1); x.translate(w / 2, h / 2); x.scale(z, z); x.translate(-w / 2, -h / 2); }
      drawAdj(x, im, 0, w, h, ad, 1); x.restore();
    }
    one(urls[q], 1);
    if (q < n - 1 && ft > per - 0.35) one(urls[q + 1], (ft - (per - 0.35)) / 0.35);
  }
  function drawVinyl(x, a, tl, dur, D) {   // o disco girando; as fotos escolhidas se revezam na etiqueta
    var th = S.th, R = D / 2, L = D * 180 / 700, k = D / 700, r, i;
    var ang = tl * 2.2 + (1 - easeOut(clamp(tl / 1.2, 0, 1))) * 5;
    x.shadowColor = "rgba(0,0,0,.55)"; x.shadowBlur = 50 * k; x.shadowOffsetY = 18 * k; x.fillStyle = "#0c0c0e"; x.beginPath(); x.arc(0, 0, R, 0, 7); x.fill();
    x.shadowColor = "transparent"; x.shadowBlur = 0; x.shadowOffsetY = 0;
    for (r = L + 14 * k, i = 0; r < R - 6 * k; r += 9 * k, i++) { x.strokeStyle = "rgba(255,255,255," + (0.035 + 0.03 * (i % 3)) + ")"; x.lineWidth = 1.2; x.beginPath(); x.arc(0, 0, r, 0, 7); x.stroke(); }
    if (x.createConicGradient) {   // reflexos que giram junto com o disco (igual ao disco da aba Música): é o que mostra a parte preta girando
      x.save(); x.beginPath(); x.arc(0, 0, R * 0.985, 0, 7); x.clip();
      var cg = x.createConicGradient(ang - 0.6, 0, 0);
      cg.addColorStop(0, "rgba(255,255,255,0)"); cg.addColorStop(0.05, "rgba(255,255,255,.2)"); cg.addColorStop(0.11, "rgba(255,255,255,0)");
      cg.addColorStop(0.5, "rgba(255,255,255,0)"); cg.addColorStop(0.55, "rgba(255,255,255,.2)"); cg.addColorStop(0.61, "rgba(255,255,255,0)"); cg.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = cg; x.beginPath(); x.arc(0, 0, R, 0, Math.PI * 2); x.moveTo(L, 0); x.arc(0, 0, L, 0, Math.PI * 2, true); x.fill("evenodd"); x.restore();   // círculos de 2π exatos e em caminhos separados (com 7 rad sobrava um risco que escondia o brilho entre 0° e ~41°)
    }
    x.strokeStyle = "rgba(255,255,255,.14)"; x.lineWidth = 2; x.beginPath(); x.arc(0, 0, R - 1, 0, 7); x.stroke();
    x.save(); x.rotate(ang); x.scale(L / (VL / 2), L / (VL / 2)); x.beginPath(); x.arc(0, 0, VL / 2, 0, 7); x.clip();
    x.fillStyle = rgba(th.destaque, 1); x.fillRect(-VL / 2, -VL / 2, VL, VL);
    x.translate(-VL / 2, -VL / 2); paintSeq(x, a, frontUrls(a), tl, dur, VL, VL, { adj: 1 });
    x.restore();
    x.strokeStyle = "rgba(0,0,0,.4)"; x.lineWidth = 6 * k; x.beginPath(); x.arc(0, 0, L, 0, 7); x.stroke();
    x.fillStyle = rgba(th.fundo, 1); x.beginPath(); x.arc(0, 0, 16 * k, 0, 7); x.fill();
    x.strokeStyle = "rgba(255,255,255,.3)"; x.lineWidth = 2; x.stroke();
  }
  function photoRound(x, a, urls, tl, dur, R, ring, o) {   // foto dentro de um círculo com aro na cor de destaque
    var th = S.th;
    x.save(); x.shadowColor = "rgba(0,0,0,.5)"; x.shadowBlur = 50; x.shadowOffsetY = 22; x.fillStyle = rgba(th.destaque, 1); x.beginPath(); x.arc(0, 0, R + ring, 0, 7); x.fill(); x.restore();
    x.save(); x.beginPath(); x.arc(0, 0, R, 0, 7); x.clip(); x.translate(-R, -R); paintSeq(x, a, urls, tl, dur, 2 * R, 2 * R, o); x.restore();
  }
  function frontGroup(x, a, tl, dur, g) {
    var p = easeBack(clamp(tl / 0.75, 0, 1)), c = g.c;
    x.save(); x.translate(W / 2, g.cy); x.scale(p * g.os, p * g.os);
    if (c.k === "vinyl") drawVinyl(x, a, tl, dur, c.D);
    else { var br = 1 + 0.012 * Math.sin(tl * 1.6); x.scale(br, br); photoRound(x, a, frontUrls(a), tl, dur, c.R, 16, { adj: 1, kb: 0.07 }); }
    x.restore();
  }
  function drawIntro(x, a, tl, dur, music) {
    var H = S.H, th = S.th, fam = S.fam, first = S.artists.indexOf(a) === nOpen() - 1;   // a primeira cena do vídeo é a do 3º
    x.fillStyle = rgba(th.fundo, 1); x.fillRect(0, 0, W, H);
    var prog = clamp(tl / dur, 0, 1);
    var grp = FRONT[S.set.tpl] ? groupLayout(x, a) : null;
    if (grp) layerBlur(x, a, prog); else if (MOTION[S.set.tpl]) MOTION[S.set.tpl](x, a, tl, dur, prog); else layerClassic(x, a, tl, dur, first, prog, S.set.tpl === "classicC");
    /* véu na cor do card: deixa o nome legível e a cena na mesma paleta */
    var g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, rgba(th.fundo, 0.5)); g.addColorStop(0.35, rgba(th.fundo, 0.22)); g.addColorStop(0.62, rgba(th.fundo, 0.72)); g.addColorStop(1, rgba(th.fundo, 0.97));
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    if (grp) frontGroup(x, a, tl, dur, grp);
    /* topo */
    var fade = easeOut(clamp(tl / 0.5, 0, 1));
    x.save(); x.globalAlpha = fade; x.textBaseline = "alphabetic";
    x.font = "700 30px " + MONO; setLS(x, 5); x.fillStyle = rgba(th.texto, 0.9);   // sem o título "TOP 3 ARTISTAS": fica só o mês, à direita
    x.textAlign = "right"; x.fillStyle = rgba(th.texto, 0.6); x.fillText(String(S.o.monthLabel || "").toUpperCase(), W - 70, 120); setLS(x, 0);
    x.restore();
    /* nome enorme */
    var maxW = W - 140, bottom = H - 380;
    var fit = grp ? grp.fit : S.set.tpl === "classicC" ? fitBox(x, a.name, maxW, H * 0.3) : fitName(x, a.name, maxW, H * 0.36), size = fit.size, lh = size * 0.92, top = grp ? grp.nameTop : bottom - fit.h, shift = 0;
    var rows = fit.rows || fit.lines.map(function (l, k) { return { t: l, s: size, h: lh, top: lh * k }; });
    if (grp) shift = top + fit.h - bottom;   // o nome fica colado na forma e o resto (reproduções e música) desce junto com ele
    var nb = top + fit.h, grow = 1 + 0.03 * prog;
    x.save(); x.translate(70, nb); x.scale(grow, grow); x.translate(-70, -nb);
    x.textAlign = "left"; x.textBaseline = "alphabetic";
    rows.forEach(function (r, k) {
      var p = easeOut(clamp((tl - 0.22 - 0.1 * k) / 0.55, 0, 1)), y0 = top + r.top, y = y0 + r.h - r.h * 0.1;
      x.save(); x.beginPath(); x.rect(0, y0 - r.h * 0.05, W, r.h * 1.05); x.clip();
      x.font = "900 " + r.s + "px " + fam; setLS(x, -r.s * 0.02);
      x.fillStyle = rgba(th.texto, 1); x.shadowColor = "rgba(0,0,0,0.35)"; x.shadowBlur = 30;
      x.fillText(r.t, 70, y + (1 - p) * r.h * 1.1);
      x.restore();
    });
    x.restore(); setLS(x, 0);
    /* posição no ranking, no estilo das caixas do card */
    var pr = easeBack(clamp((tl - 0.15) / 0.5, 0, 1)), rw = 112, rh = 74, ry = top - rh - 30;
    x.save(); x.translate(70 + rw / 2, ry + rh / 2); x.scale(pr, pr); x.fillStyle = rgba(th.destaque, 1); x.fillRect(-rw / 2, -rh / 2, rw, rh);
    x.fillStyle = rgba(th.numero, 1); x.font = "900 56px " + fam; setLS(x, -2); x.textAlign = "center"; x.textBaseline = "alphabetic";
    x.fillText(rankTxt(a), 0, 20); x.restore(); setLS(x, 0);
    /* embaixo do nome: reproduções e a música mais tocada */
    var f2 = easeOut(clamp((tl - 0.6) / 0.5, 0, 1));
    x.save(); x.globalAlpha = f2; x.translate(0, (1 - f2) * 24 + shift); x.textAlign = "left"; x.textBaseline = "alphabetic";
    if (a.count) { x.font = "800 44px " + fam; setLS(x, -0.5); x.fillStyle = rgba(th.destaque, 1); x.fillText(a.count + (a.count === 1 ? " reprodução" : " reproduções"), 70, H - 290); }
    if (a.track) {
      var bars = music ? 4 : 0, bx = 70 + (bars ? bars * 14 + 12 : 0);
      for (var i = 0; i < bars; i++) { var bh = 14 + 30 * (0.5 + 0.5 * Math.sin(tl * 9 + i * 1.9)); x.fillStyle = rgba(th.texto, 0.9); x.fillRect(70 + i * 14, H - 214 - bh, 8, bh); }
      x.font = "600 40px " + fam; setLS(x, -0.3); x.fillStyle = rgba(th.texto, 0.9);
      x.fillText(ellipsize(x, a.track.name, W - bx - 70), bx, H - 214);
    }
    x.restore(); setLS(x, 0);
  }
  function ellipsize(x, text, maxW) {
    text = String(text || "");
    if (x.measureText(text).width <= maxW) return text;
    while (text.length > 1 && x.measureText(text + "…").width > maxW) text = text.slice(0, -1);
    return text.replace(/\s+$/, "") + "…";
  }

  /* ---------- cena: o card (desenhado a partir do que está na tela) ---------- */
  function fmtNum(final, p) {   // número subindo até o valor final, com o mesmo separador de milhar que o card usa
    var digits = String(final).replace(/\D/g, ""), sepM = /[^\d]/.exec(String(final)), sep = sepM ? sepM[0] : "";
    if (!digits) return String(final);
    var v = String(Math.round(parseInt(digits, 10) * p));
    return sep ? v.replace(/\B(?=(\d{3})+(?!\d))/g, sep) : v;
  }
  function drawCard(x, tc, dur) {
    var sn = S.snap, ks = W / sn.w, H = S.H, th = S.th, hold = clamp(tc / dur, 0, 1);
    x.fillStyle = sn.bg; x.fillRect(0, 0, W, H);
    x.save(); x.scale(ks, ks);
    /* banner: entra grande, assenta e depois vai chegando bem devagar */
    var ent = easeOut(clamp(tc / 0.9, 0, 1)), bi = got(sn.banner.img), bh = sn.banner.h;
    x.save(); x.beginPath(); x.rect(0, 0, sn.w, bh); x.clip();
    var pts = sn.banner.parts;
    if (pts && pts.length && pts.every(function (q) { return got(q.u); })) {
      /* Moderno: cada foto chega do lado girando um pouquinho e assenta (a de trás primeiro, a da frente logo depois, girando pro outro lado) */
      pts.forEach(function (q, k) {
        var e = easeOut(clamp((tc - 0.05 - 0.22 * k) / 0.85, 0, 1)), px = q.cx * sn.w, py = q.cy * bh;
        x.save(); x.globalAlpha = clamp((tc - 0.22 * k) / 0.3, 0, 1);
        x.translate(px + (1 - e) * sn.w * 0.55, py); x.rotate((1 - e) * (k ? -0.16 : 0.16)); x.translate(-px, -py);
        x.drawImage(got(q.u), 0, 0, sn.w, bh); x.restore();
      });
    } else if (bi) {
      var z = 1 + 0.14 * (1 - ent), drift = 0;   // depois que assenta, o banner fica parado, igual ao card normal
      x.globalAlpha = clamp(tc / 0.35, 0, 1);
      drawCover(x, bi, 0, 0, sn.w, bh, z, clamp(sn.banner.px + drift, 0, 1), clamp(sn.banner.py - drift, 0, 1));
      x.globalAlpha = 1;
    }
    var g = x.createLinearGradient(0, 0, 0, bh);
    var bf = rgbOf(sn.banner.fundo, th.fundo);
    g.addColorStop(0, rgba(bf, sn.banner.gt)); g.addColorStop(1, rgba(bf, sn.banner.gb));
    x.fillStyle = g; x.fillRect(0, 0, sn.w, bh); x.restore();

    function ap(delay, d) { return easeOut(clamp((tc - delay) / (d || 0.5), 0, 1)); }
    function text(t, str, a, dx, dy, center) {
      x.save(); x.globalAlpha = a; x.font = t.weight + " " + t.size + "px " + t.family; setLS(x, t.ls); x.fillStyle = t.color; x.textBaseline = "alphabetic"; x.textAlign = "left";
      var asc = x.measureText("Hg").fontBoundingBoxAscent || t.size * 0.9, w = x.measureText(str).width, px = center ? t.x + t.w / 2 - w / 2 : t.x;
      x.fillText(str, px + dx, t.y + asc + dy); x.restore();
    }
    if (sn.label) { var a0 = ap(0.15); text(sn.label, sn.label.text, a0, 0, (1 - a0) * 12); }
    /* caixas dos números: pulam pra dentro, contam até o valor e ficam respirando */
    function boxed(box, tnum, delay, cnt, extra) {
      var p = easeBack(clamp((tc - delay) / 0.55, 0, 1)), a = clamp((tc - delay) / 0.2, 0, 1), fl = 0;
      var cx = box.x + box.w / 2, cy = box.y + box.h / 2 + fl;
      x.save(); x.globalAlpha = a; x.translate(cx, cy); x.scale(p, p); x.translate(-cx, -cy);
      x.save(); x.shadowColor = "rgba(0,0,0,0.25)"; x.shadowBlur = 12; x.shadowOffsetY = 4; x.fillStyle = box.color; x.fillRect(box.x, box.y + fl, box.w, box.h); x.restore();
      var q = easeOut(clamp((tc - delay - 0.1) / 1.5, 0, 1));
      var dyy = fl;
      text(tnum, cnt ? fmtNum(tnum.text, q) : tnum.text, 1, 0, dyy, true);
      if (extra) text(extra, extra.text, 1, 0, dyy, true);
      /* brilho que passa de vez em quando */
      var cyc = tc - 2.2;   // o brilho passa uma vez só
      if (cyc > 0 && cyc < 0.9) {
        var sp = cyc / 0.9, sx = box.x - box.h + (box.w + box.h * 2) * sp;
        x.save(); x.beginPath(); x.rect(box.x, box.y + fl, box.w, box.h); x.clip();
        var gl = x.createLinearGradient(sx, 0, sx + box.h * 0.9, 0); gl.addColorStop(0, "rgba(255,255,255,0)"); gl.addColorStop(0.5, "rgba(255,255,255,0.22)"); gl.addColorStop(1, "rgba(255,255,255,0)");
        x.fillStyle = gl; x.fillRect(sx, box.y + fl - 4, box.h * 0.9, box.h + 8); x.restore();
      }
      x.restore();
    }
    if (sn.numBox) boxed(sn.numBox, sn.num, 0.25, true);
    if (sn.miniBox) boxed(sn.miniBox, sn.mini, 0.34, true, sn.miniLabel);
    sn.heads.forEach(function (h, i) { var a = ap(0.55 + i * 0.08); text(h, h.text, a, 0, (1 - a) * 10); });
    sn.items.forEach(function (it, i) {
      var a = ap(0.65 + (it.row * 0.09) + it.col * 0.04, 0.45), dx = (1 - a) * -10, dy = (1 - a) * 14;
      var lines = it.lines || [{ text: it.text, x: it.x, y: it.y, one: true }];
      lines.forEach(function (ln) {
        var s = ln.text;
        if (ln.one) { x.save(); x.font = it.weight + " " + it.size + "px " + it.family; setLS(x, it.ls); s = ellipsize(x, it.text, it.maxW); x.restore(); }
        text({ x: ln.x, y: ln.y, w: it.w, weight: it.weight, size: it.size, family: it.family, ls: it.ls, color: it.color }, s, a, dx, dy);
      });
      if (it.num) {   // o número da posição (1 a 5), na cor de destaque, um pouco acima da linha de base como no card
        var ln0 = lines[0], nm = it.num;
        x.save(); x.font = it.weight + " " + it.size + "px " + it.family; setLS(x, it.ls); var asc0 = x.measureText("Hg").fontBoundingBoxAscent || it.size * 0.9; x.restore();
        x.save(); x.globalAlpha = a; x.font = nm.weight + " " + nm.size + "px " + it.family; setLS(x, 0); x.fillStyle = nm.color; x.textBaseline = "alphabetic"; x.textAlign = "left";
        var nw = Math.max(nm.minW, x.measureText(nm.text).width);
        x.fillText(nm.text, ln0.x - nm.gap - nw + dx, ln0.y + asc0 - nm.lift + dy); x.restore();
      }
    });
    var ft = sn.footer;
    if (ft) {
      var af = ap(1.1, 0.5);
      x.save(); x.globalAlpha = af; x.fillStyle = ft.lineColor; x.fillRect(ft.x, ft.lineY, ft.w, 1);
      var fi = ft.frogSrc && got(ft.frogSrc);
      if (fi && ft.frog) x.drawImage(fi, ft.frog.x, ft.frog.y + (1 - af) * 8, ft.frog.w, ft.frog.h);
      x.restore();
      if (ft.month) text(ft.month, ft.month.text, af, 0, (1 - af) * 8);
      if (ft.year) text(ft.year, ft.year.text, af, 0, (1 - af) * 8);
    }
    if (sn.site) {
      var s2 = sn.site; x.save(); x.globalAlpha = ap(1.3, 0.5); x.translate(s2.x + s2.w / 2, s2.y + s2.h / 2); x.rotate(-Math.PI / 2);
      x.font = s2.weight + " " + s2.size + "px " + s2.family; setLS(x, s2.ls); x.fillStyle = s2.color; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(s2.text, 0, 0); x.restore();
    }
    x.restore();
  }

  /* ---------- montar o quadro de um instante ---------- */
  function drawSeg(x, seg, tl) {
    var ld = seg.lead || 0, sh = seg.shift || 0;   // a primeira cena só começa a animar quando a abertura Sintonizando termina; na Roleta, quando o círculo começa a abrir
    if (ld) { tl = Math.max(0, tl - ld); }
    if (sh) tl = Math.max(0, tl - sh);
    if (seg.type === "card") drawCard(x, tl, seg.dur - sh);
    else { var a = S.artists[seg.i]; drawIntro(x, a, tl, seg.dur - ld - sh, seg.music && !S.muted && !S.set.openMute); }
  }
  function renderAt(cx, t, pl) {
    pl = pl || plan();
    var cw = cx.canvas.width, ch = cx.canvas.height, s = cw / W, si = segAt(pl, t), seg = pl.segs[si], tl = Math.max(0, t - seg.start);
    cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, cw, ch);
    cx.fillStyle = "#0a0a0c"; cx.fillRect(0, 0, cw, ch);   // quadro sempre opaco: sem isso a última fileira de pixels podia ficar transparente e deixar ver a cor do fundo da página (a "linha vazando" embaixo)
    if (si > 0 && tl < seg.wipe && trFull(trKind())) { if (trKind() === "roll") drawRoll(cx, pl, si, tl); else drawTrans(cx, pl, si, tl, trKind()); return; }
    if (si === 0 && tl < seg.wipe) { if (opKind() === "roll") drawRoll(cx, pl, 0, tl); else drawTrans(cx, pl, 0, tl, opKind()); return; }   // a abertura do vídeo (na Roleta, a roleta já gira até o 3º)
    cx.save(); cx.scale(s, s);
    if (si > 0 && tl < WIPE) {   // cortina: a cena nova sobe por cima da anterior
      var prev = pl.segs[si - 1], e = easeInOut(tl / WIPE), H = S.H;
      drawSeg(cx, prev, prev.dur);
      cx.save(); cx.beginPath(); cx.rect(0, H * (1 - e), W, H * e + 1); cx.clip(); cx.translate(0, (1 - e) * H * 0.12);
      drawSeg(cx, seg, tl); cx.restore();
      cx.fillStyle = rgba(S.th.destaque, 1); cx.fillRect(0, H * (1 - e) - 4, W, 8 * (1 - e));   // fio da cor de destaque na borda da cortina
      if (trKind().indexOf("cs") === 0) curtainFx(cx, trKind(), tl / WIPE, e, H, tl);
    } else drawSeg(cx, seg, tl);
    cx.restore();
  }

  /* ---------- transições (imagem): a cena de cima vira a de baixo no meio do ruído ---------- */
  function rr(a, b) { var x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); }   // "aleatório" que repete igual pro mesmo quadro
  function sstep(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  function nz(cx, tile, tl, w, h) {   // o chuvisco troca de textura 12×/s (são 6 texturas que se alternam) e ainda balança um pouco de lugar: agora o vídeo sai em codificação própria e o ruído não borra mais o que vem depois
    var q = Math.floor(tl * 12), m = Math.round(w * 0.012), ts = S.nt && S.nt.t;
    if (ts && ts.indexOf(tile) >= 0) tile = ts[Math.floor(rr(q, 7) * ts.length)];
    cx.drawImage(tile, Math.round((rr(q, 1) - 0.5) * 2 * m) - m, Math.round((rr(q, 2) - 0.5) * 2 * m) - m, w + 2 * m, h + 2 * m);
  }
  function noiseTiles(h) {
    if (S.nt && S.nt.h === h) return S.nt.t;
    var w = 120, ts = [], k, i, c, x, d, v;   // chuvisco mais graúdo, de 4 tons e que muda 12×/s: o ruído puro é impossível de comprimir e fazia o vídeo gravado sair borrado logo depois dele
    for (k = 0; k < 6; k++) {
      c = U.mk(w, h); x = c.getContext("2d"); d = x.createImageData(w, h);
      for (i = 0; i < w * h; i++) { v = Math.floor(Math.random() * 4) * 85; d.data[4 * i] = v; d.data[4 * i + 1] = v; d.data[4 * i + 2] = v; d.data[4 * i + 3] = 255; }
      x.putImageData(d, 0, 0); ts.push(c);
    }
    S.nt = { h: h, t: ts }; return ts;
  }
  function drawTrans(cx, pl, si, tl, tr) {
    var seg = pl.segs[si], prev = pl.segs[si - 1], op = si === 0, L = seg.wipe, p = clamp(tl / L, 0, 1), cw = cx.canvas.width, ch = cx.canvas.height, s = cw / W;
    var C = S.trc; if (!C || C.w !== cw || C.h !== ch) C = S.trc = { w: cw, h: ch, a: U.mk(cw, ch), b: U.mk(cw, ch) };
    (op ? [[C.b, seg, tl]] : [[C.a, prev, prev.dur], [C.b, seg, tl]]).forEach(function (q) {
      var x = q[0].getContext("2d"); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cw, ch); x.save(); x.scale(s, s); drawSeg(x, q[1], q[2]); x.restore();
    });
    var f = Math.floor(tl * 24), I = op ? Math.pow(1 - p, 1.2) : Math.sin(Math.PI * p), bell = op ? 1 - p : Math.exp(-Math.pow((p - 0.52) / 0.2, 2));
    var sw = tr === "glitch" ? sstep(0.3, 0.55, p) : sstep(0.42, 0.62, p), all = op || (tr === "glitch" ? p >= 0.55 : p >= 0.62);
    var amp = (tr === "glitch" ? 0.22 : tr === "static" ? 0.10 : 0.07) * cw * Math.pow(I, 0.9), y = 0, j = 0, h, fromB, src, dx;
    while (y < ch && j < 60) {   // a imagem em fatias de altura aleatória, cada uma de uma das duas cenas e deslocada de lado
      h = Math.max(4, Math.round(ch * (0.02 + rr(f, j * 7.1) * (tr === "glitch" ? 0.16 : 0.09))));
      fromB = all || rr(f * 1.7, j * 3.3 + 1) < sw; src = fromB ? C.b : C.a;
      dx = Math.round((rr(f, j * 5.7 + 2) - 0.5) * 2 * amp * (rr(f, j + 9) > 0.55 ? 1 : 0.15));
      cx.drawImage(src, 0, y, cw, h, dx, y, cw, h);
      if (dx > 0) cx.drawImage(src, 0, y, cw, h, dx - cw, y, cw, h); else if (dx < 0) cx.drawImage(src, 0, y, cw, h, dx + cw, y, cw, h);
      y += h; j++;
    }
    if (I > 0.2 && tr !== "static") {   // imagem em dobro, deslocada, e fios de cor
      cx.save(); cx.globalCompositeOperation = "lighter"; cx.globalAlpha = 0.28 * I;
      cx.drawImage(all ? C.b : C.a, Math.round(cw * 0.02 * I * (rr(f, 3) > 0.5 ? 1 : -1)), 0); cx.restore();
      for (j = 0; j < 4; j++) if (rr(f, 40 + j) < 0.5 * I) { cx.fillStyle = j % 2 ? "rgba(0,255,230,0.35)" : "rgba(255,0,90,0.35)"; cx.fillRect(0, rr(f, 50 + j) * ch, cw, Math.max(2, ch * 0.006 * (1 + rr(f, 60 + j) * 3))); }
    }
    var na = op ? (tr === "glitch" ? 0.5 * (1 - p) * (rr(f, 11) > 0.3 ? 1 : 0.3) : 1 - sstep(0.05, 0.92, p))
      : tr === "static" ? (0.2 + 0.78 * sstep(0.1, 0.3, p) * (1 - sstep(0.7, 0.95, p))) * (1 - sstep(0.9, 1, p)) * sstep(0, 0.06, p)
      : tr === "glitch" ? 0.4 * bell * (rr(f, 11) > 0.35 ? 1 : 0.3)
      : (0.1 + 0.85 * bell) * sstep(0, 0.12, p) * (1 - sstep(0.8, 1, p));
    if (na > 0.01) {
      var tiles = noiseTiles(Math.round(120 * ch / cw)), tile = tiles[0];
      cx.save(); cx.imageSmoothingEnabled = false; cx.globalAlpha = clamp(na, 0, 1); nz(cx, tile, tl, cw, ch);
      if (tr === "static" && !op && I > 0.1) {   // faixa de ajuste correndo de cima pra baixo (na abertura do vídeo o chuvisco fica limpo, sem a linha)
        var by = ((p * 1.6) % 1) * ch, bh = ch * 0.16; cx.globalAlpha = 0.9 * I;
        cx.drawImage(tiles[Math.floor(rr(f, 98) * 6)], 0, 0, tile.width, Math.round(tile.height * 0.16), 0, by, cw, bh);
        cx.fillStyle = "rgba(255,255,255,0.6)"; cx.fillRect(0, by, cw, Math.max(2, ch * 0.004));
      }
      cx.restore();
    }
    if (tr === "scan" && !op) {   // o dial: a agulha anda procurando e trava numa estação
      var da = Math.min(1, p / 0.1, (1 - p) / 0.18);
      if (da > 0) {
        var sh = Math.round(cw * 0.11), sy = Math.round(ch - sh - cw * 0.05), x0 = cw * 0.06, xw = cw * 0.88, lock = sstep(0.78, 0.92, p), fin = 0.2 + 0.6 * rr(si, 7);
        var pos = (0.5 + 0.42 * Math.sin(p * 9 + si * 2)) * (1 - lock) + fin * lock + (rr(f, 5) - 0.5) * 0.012 * (1 - lock), i;
        cx.save(); cx.globalAlpha = da; cx.fillStyle = "rgba(0,0,0,0.62)"; cx.fillRect(0, sy, cw, sh);
        cx.fillStyle = "rgba(255,255,255,0.75)";
        for (i = 0; i <= 40; i++) cx.fillRect(Math.round(x0 + xw * i / 40), sy + sh * 0.55, Math.max(2, cw * 0.0025), sh * (i % 5 ? 0.18 : 0.3));
        cx.fillStyle = "rgba(255,70,60,1)"; cx.fillRect(Math.round(x0 + xw * pos), sy + sh * 0.08, Math.max(3, cw * 0.005), sh * 0.84);
        cx.fillStyle = "#fff"; cx.textAlign = "center"; cx.textBaseline = "middle"; cx.font = "700 " + Math.round(cw * 0.04) + "px " + MONO;
        cx.fillText((88 + 20 * pos).toFixed(1) + " FM", cw / 2, sy + sh * 0.3); cx.restore();
      }
    }
  }
  /* ---------- Roleta: fotos girando num círculo e parando no sorteado ---------- */
  var poolPhoto = {};   // artista → foto que a roleta usa (guardada enquanto o site está aberto)
  var ROLL_POOL = 14;
  function rollEntries() {   // o que passa na roleta: as fotos dos mais ouvidos (inclui os 3 da abertura)
    var l = (S.pool && S.pool.length) ? S.pool : S.artists.slice(0, nOpen()).map(function (a) { return { name: a.name, url: a.sel[0] || a.photos[0] || "" }; });
    return l.filter(function (e) { return e && e.url && got(e.url); });
  }
  function rollTarget(seg) {
    if (seg.type === "card") return { name: String(S.o.monthLabel || S.user || "Seu card"), url: (S.snap && S.snap.banner && S.snap.banner.img) || "" };
    var a = S.artists[seg.i]; return { name: a.name, url: a.sel[0] || a.photos[0] || "" };
  }
  function rollSeq(si, seg, K) {   // ordem das fotos que passam (aleatória, e muda com o dado); a última é sempre a do sorteado
    var tg = rollTarget(seg), c = S.rollSeqC || (S.rollSeqC = {}), key = si + "|" + (S.rollSeed || 0) + "|" + K + "|" + tg.name + "|" + (S.pool ? S.pool.length : 0);
    if (c[key]) return c[key];
    var ents = rollEntries().filter(function (e) { return e.url !== tg.url && !U.sameArtist(U.normName(e.name), U.normName(tg.name)); });
    ents = ents.map(function (e, i) { return { e: e, r: rr((S.rollSeed || 0) + si * 13.7, i * 5.3 + 1) }; }).sort(function (x, y) { return x.r - y.r; }).map(function (q) { return q.e; });
    var out = [], i; for (i = 0; i < K - 1; i++) out.push(ents.length ? ents[i % ents.length] : tg);
    out.push(tg); return (c[key] = out);
  }
  async function rollPrep() {   // pede a foto dos mais ouvidos que ainda não temos (3 por vez, com limite de tempo) e deixa as imagens prontas
    if (trKind() !== "roll" || !S) return;
    var me = S, names = (S.allArtists || []).slice(0, ROLL_POOL).map(function (e) { return e.name; });
    var sig = names.join("|") + "#" + S.artists.slice(0, nOpen()).map(function (a) { return a.name + (a.sel[0] || ""); }).join("|");
    if (S.poolSig === sig) return;
    var own = function (nm) { return S.artists.slice(0, nOpen()).filter(function (a) { return U.sameArtist(U.normName(a.name), U.normName(nm)); })[0]; };
    var todo = names.filter(function (nm) { return !own(nm) && !poolPhoto[U.norm(nm)]; }), i = 0;
    async function worker() { while (i < todo.length && S === me) { var nm = todo[i++]; try { var l = await capMs(S.o.photos(nm), 6000); var u = (l || []).filter(Boolean)[0]; if (u) poolPhoto[U.norm(nm)] = u; } catch (e) { /* sem foto: fica de fora */ } } }
    await capMs(Promise.all([worker(), worker(), worker()]), 10000);
    if (!S || me !== S) return;
    var ents = [];
    names.forEach(function (nm) { var ar = own(nm), u = ar ? (ar.sel[0] || ar.photos[0]) : poolPhoto[U.norm(nm)]; if (u) ents.push({ name: nm, url: u }); });
    await capMs(Promise.all(ents.map(function (e) { return imgFor(e.url); })), 6000);
    if (!S || me !== S) return;
    S.pool = ents.filter(function (e) { return got(e.url); }); S.poolSig = sig;
  }
  function drawRoll(cx, pl, si, tl) {
    var seg = pl.segs[si], prev = pl.segs[si - 1], L = seg.wipe, s = cx.canvas.width / W, H = S.H, card = seg.type === "card", i;
    var rp = rollTimes(L, card), a = rp.a, b = rp.b, rv = L - WIPE, K = rp.times.length, pos = card ? -1 : artAt(si);
    var col = card ? rgba(S.th.destaque, 1) : (SLOT_COL[pos] || "#fff");
    var cxm = W / 2, cym = H * 0.43, R = Math.min(W * 0.3, H * 0.19);
    var seq = rollSeq(si, seg, K), ts = tl - a, k = -1;
    for (i = 0; i < K; i++) { if (rp.times[i] <= ts) k = i; else break; }
    var kk = Math.max(0, k), ent = seq[kk], since = k < 0 ? 9 : ts - rp.times[k], kick = k < 0 ? 0 : Math.exp(-since * 16);
    var nxt = k + 1 < K ? rp.times[k + 1] : rp.times[K - 1] + 0.35, frac = k < 0 ? 0 : clamp((ts - rp.times[k]) / Math.max(0.02, nxt - rp.times[k]), 0, 1);
    var appear = card ? 0 : easeOut(clamp(tl / a, 0, 1)), lock = clamp((tl - b) / 0.3, 0, 1), rev = clamp((tl - rv) / WIPE, 0, 1);
    var sc = 0.55 + 0.45 * appear, N = 40, r1 = R * sc + 26, pr = R * sc * (1 + 0.045 * kick);
    cx.save(); cx.scale(s, s);
    if (prev) { drawSeg(cx, prev, prev.dur); cx.fillStyle = "rgba(0,0,0," + (0.82 * appear) + ")"; }   // a cena que acabou, escurecendo
    else cx.fillStyle = "#0a0a0c";   // na abertura não há cena antes: a roleta nasce sobre o escuro
    cx.fillRect(0, 0, W, H);
    cx.save(); cx.globalAlpha = appear * (1 - rev); cx.translate(cxm, cym);
    cx.save(); cx.rotate((kk + frac) * (Math.PI * 2 / N)); cx.lineCap = "round"; cx.lineWidth = 5;   // anel de marcas: avança uma marca a cada foto
    for (i = 0; i < N; i++) {
      var an = i * Math.PI * 2 / N, big = i % 5 === 0, r2 = r1 + (big ? 30 : 18);
      cx.strokeStyle = big ? col : "rgba(255,255,255,0.45)"; cx.beginPath(); cx.moveTo(Math.cos(an) * r1, Math.sin(an) * r1); cx.lineTo(Math.cos(an) * r2, Math.sin(an) * r2); cx.stroke();
    }
    cx.restore();
    cx.save(); cx.beginPath(); cx.arc(0, 0, pr, 0, Math.PI * 2); cx.clip();   // a foto da vez, dentro do círculo
    var im = ent && ent.url ? got(ent.url) : null;
    if (im) { var iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, z = Math.max(2 * pr / iw, 2 * pr / ih); cx.drawImage(im, -iw * z / 2, -ih * z / 2, iw * z, ih * z); }
    else { cx.fillStyle = "#222"; cx.fillRect(-pr, -pr, 2 * pr, 2 * pr); }
    if (lock > 0 && lock < 1) { cx.fillStyle = "rgba(255,255,255," + (0.45 * (1 - lock)) + ")"; cx.fillRect(-pr, -pr, 2 * pr, 2 * pr); }
    cx.restore();
    if (lock > 0 && lock < 1) { cx.lineWidth = 36; cx.strokeStyle = col; cx.globalAlpha = appear * (1 - rev) * 0.3 * (1 - lock); cx.beginPath(); cx.arc(0, 0, pr + 8, 0, Math.PI * 2); cx.stroke(); cx.globalAlpha = appear * (1 - rev); }
    cx.lineWidth = 16; cx.strokeStyle = lock > 0 ? col : "rgba(255,255,255,0.92)"; cx.beginPath(); cx.arc(0, 0, pr + 8, 0, Math.PI * 2); cx.stroke();
    cx.save(); cx.translate(0, -(r1 + 44)); cx.rotate(-0.5 * kick); cx.fillStyle = col; cx.strokeStyle = "rgba(0,0,0,0.5)"; cx.lineWidth = 4;   // ponteiro: dá um tranco a cada foto
    cx.beginPath(); cx.moveTo(-22, -26); cx.lineTo(22, -26); cx.lineTo(0, 30); cx.closePath(); cx.fill(); cx.stroke(); cx.restore();
    cx.textAlign = "center"; cx.textBaseline = "middle";   // só a setinha: sem o "Xº LUGAR" em cima
    var nm = String((ent && ent.name) || "").toUpperCase(), bw = W * 0.8, by = R * sc + 92;   // o nome da foto da vez, num retângulo
    cx.font = "900 100px " + S.fam; setLS(cx, -2);
    var fs = Math.min(112, 100 * (bw - 70) / Math.max(1, cx.measureText(nm).width)), bh = Math.round(fs * 1.5);
    cx.fillStyle = lock > 0 ? col : "rgba(0,0,0,0.6)"; rrect(cx, -bw / 2, by, bw, bh, 22); cx.fill();
    cx.font = "900 " + Math.round(fs) + "px " + S.fam; cx.fillStyle = lock > 0 ? "#111" : "#fff"; cx.fillText(nm, 0, by + bh / 2 + fs * 0.04); setLS(cx, 0);
    cx.restore();
    if (rev > 0) {   // o círculo se abre e mostra a cena nova
      var rmax = Math.hypot(W, H) * 0.62, r0 = R * sc, rad = r0 + (rmax - r0) * Math.pow(rev, 2.2);
      cx.save(); cx.beginPath(); cx.arc(cxm, cym, rad, 0, Math.PI * 2); cx.clip(); drawSeg(cx, seg, tl); cx.restore();
      cx.save(); cx.globalAlpha = 1 - rev; cx.strokeStyle = col; cx.lineWidth = 14; cx.beginPath(); cx.arc(cxm, cym, rad, 0, Math.PI * 2); cx.stroke(); cx.restore();
    }
    cx.restore();
  }
  var drawTok = 0;
  async function render() {
    if (!S || S.running) return;
    var tok = ++drawTok, me = S;
    await prepare();
    if (!S || me !== S || tok !== drawTok || S.running) return;
    var pl = plan(), t = S.stillT == null ? pl.cardStart + 2.4 : S.stillT;
    renderAt(S.$.cv.getContext("2d"), clamp(t, 0, pl.total - 0.01), pl);
  }
  async function prepare() {   // as imagens que a cena precisa (fotos de cada artista, banner e o sapinho do rodapé)
    var list = [], sn = S.snap, pl = plan();
    for (var i = 0; i < nOpen(); i++) S.artists[i].sel.slice(0, MAX_STRIPS).forEach(function (u) { list.push(u); });
    if (sn.banner.img) list.push(sn.banner.img);
    (sn.banner.parts || []).forEach(function (q) { list.push(q.u); });
    if (sn.footer && sn.footer.frogSrc) list.push(sn.footer.frogSrc);
    S.shown = pl.segs.length - 1;
    await Promise.all(list.map(imgFor));
    if (trKind() === "roll") await rollPrep();
  }

  /* ---------- trecho de música ---------- */
  function topTrackOf(name) {
    var na = U.normName(name), pick = function (arr) {
      var best = null; (arr || []).forEach(function (t) { if (U.sameArtist(U.normName(t.artist), na) && (!best || t.count > best.count)) best = t; }); return best;
    };
    return pick(S.o.monthTracks) || pick(S.o.tracks);
  }
  function curSong() { return S.pickedSong || S.songSel || S.mtracks[0] || S.o.tracks[0] || null; }
  // O endereço do trecho do Deezer vence em ~6 h, e a lista guarda endereços antigos: se o primeiro falhar ou demorar,
  // pede um endereço novo e tenta de novo (cada tentativa tem limite de 8 s, pra nunca ficar pendurado).
  function capMs(p, ms) { return Promise.race([p, new Promise(function (r) { setTimeout(function () { r(null); }, ms); })]); }
  /* marca de cada música: "OK" quando o trecho do Deezer carregou, "sem prévia" quando não tem ou falhou */
  var PV_WHY = { net: ["sem resposta", "O servidor não conseguiu falar com o Deezer (pode ser limite de pedidos: espere uns minutos e aperte Prévia de novo)"],
    nop: ["sem prévia", "O Deezer achou a música, mas não tem trecho dela. Troque por outra música"],
    dl: ["falhou", "Achei o endereço do trecho, mas o download dele falhou. Tente de novo"],
    dec: ["falhou", "O navegador não conseguiu abrir o áudio desse trecho"] };
  function pvSet(k, v, why, det) {
    if (!S || !k) return; S.pv = S.pv || {}; S.pvWhy = S.pvWhy || {}; S.pvMsg = S.pvMsg || {};
    var w = v === "no" ? (why || "nop") : "", d = v === "no" ? (det || "") : "";
    if (S.pv[k] === v && S.pvWhy[k] === w && S.pvMsg[k] === d) return;
    S.pv[k] = v; S.pvWhy[k] = w; S.pvMsg[k] = d; S.pvN = (S.pvN || 0) + 1; if (S.$) refresh();
  }
  function vbEl(v, title, text) { return el("span", { class: "hca-vb " + v, title: title, text: text }); }
  function pvBadge(k) {   // OK = tem trecho do Deezer (confirmado quando já baixou; antes disso vale o que o Deezer respondeu)
    var v = S.pv && S.pv[k], inf = S.info && S.info[k], derived = false;
    if (!v && inf && !inf._fail) { v = inf.preview ? "ok" : "no"; derived = true; }
    if (!v) return null;
    var pw = PV_WHY[(S.pvWhy && S.pvWhy[k]) || "nop"] || PV_WHY.nop;
    if (v === "ok") return vbEl("ok", derived ? "O Deezer tem trecho dessa música (ele é baixado quando você toca)" : "Trecho do Deezer carregado", "OK");
    if (v === "no") return vbEl("no", pw[1] + (S.pvMsg && S.pvMsg[k] ? " [" + S.pvMsg[k] + "]" : ""), pw[0]);
    return vbEl("load", "Carregando o trecho…", "…");
  }
  async function bufFor(track, ac) {
    if (!track) return null;
    var k = tkey(track); pvSet(k, "load");
    var why = "", det = "";
    async function get(fresh) {
      var inf = !fresh && S.info[k] && S.info[k].preview ? S.info[k] : await U.fetchInfo(track, true, false, fresh);   // 2ª tentativa: ignora o endereço guardado (pode ter vencido)
      if (inf) { infoCache[k] = inf; S.info[k] = inf; }
      if (!inf) { why = "net"; return null; }
      if (!inf.preview) { why = "nop"; return null; }
      if (!bufCache[inf.preview]) { try { bufCache[inf.preview] = await U.getArrayBuffer(inf.preview); } catch (e) { why = "dl"; det = String(e && e.message || e); throw e; } }
      try { return await ac.decodeAudioData(bufCache[inf.preview].slice(0)); }
      catch (e) {
        why = "dec";
        var u8 = new Uint8Array(bufCache[inf.preview], 0, Math.min(40, bufCache[inf.preview].byteLength)), sn = "";
        for (var q = 0; q < u8.length; q++) sn += u8[q] >= 32 && u8[q] < 127 ? String.fromCharCode(u8[q]) : "?";
        det = "decodificar: " + String(e && e.message || e) + " (" + bufCache[inf.preview].byteLength + " bytes, começa com \"" + sn + "\")";
        delete bufCache[inf.preview]; throw e;   // não guarda um arquivo ruim
      }
    }
    for (var a = 0; a < 2; a++) {
      try { var b = await capMs(get(a === 1), 15000); if (b) { pvSet(k, "ok"); return b; } if (!why) { why = "net"; det = "demorou mais de 15 s"; } } catch (e) { if (!det) det = String(e && e.message || e); /* tenta com endereço novo */ }
    }
    pvSet(k, "no", why, det);
    return null;
  }
  // Deixa o áudio das 3 músicas da abertura e da do card já baixado (só quando a seleção muda), pra Prévia e Gravar começarem na hora.
  var warmSig = "";
  function warmAudio() {
    var me = S; if (!me || me.closed || !me.artists) return;
    var list = me.artists.slice(0, N_OPEN).map(function (a) { return a.track; }).concat([curSong()]).filter(Boolean);
    var sig = list.map(tkey).join("|"); if (!sig || sig === warmSig) return; warmSig = sig;
    (async function () {
      for (var i = 0; i < list.length && !me.closed && warmSig === sig; i++) {
        try {
          var wk = tkey(list[i]), inf = await U.fetchInfo(list[i], true);
          if (inf && inf.preview && !bufCache[inf.preview]) {
            try { bufCache[inf.preview] = await U.getArrayBuffer(inf.preview); }
            catch (e1) { inf = await U.fetchInfo(list[i], true, false, true); if (inf && inf.preview) bufCache[inf.preview] = await U.getArrayBuffer(inf.preview); }   // endereço vencido: pede outro
          }
          if (inf && inf.preview) { infoCache[wk] = inf; me.info[wk] = inf; if (S === me) pvSet(wk, "ok"); }
          else if (S === me) pvSet(wk, "no", inf ? "nop" : "net");
        } catch (e) { /* fica pro clique */ }
      }
    })();
  }

  function setStatus(t, err) { if (!S || !S.$) return; S.$.st.textContent = t || ""; S.$.st.className = "hcs-st" + (err ? " err" : ""); }

  var FPS = 60, LEAD = 0.5;   // quadros por segundo do vídeo; LEAD = folga antes do começo do som (os ruídos de troca começam um pouco antes da cena) que é descartada
  async function renderVideo(me, run, pl, target, tx, soundtrack) {
    if (!window.HCMp4 || !window.VideoEncoder) { run.slow = true; return null; }
    var total = pl.total, rate = window.HCMp4.RATE, audio = null;
    if (soundtrack) {
      var OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      var oc = new OC(2, Math.ceil((LEAD + total) * rate), rate);
      setStatus("Preparando o som…");
      soundtrack(oc, oc.destination, LEAD, []);
      audio = await oc.startRendering();
    }
    var view = me.$.cv.getContext("2d");
    return window.HCMp4.encode({
      canvas: target, fps: FPS, frames: Math.ceil(total * FPS), bitrate: 16000000,
      audio: audio, audioFrom: Math.round(LEAD * rate), audioCount: Math.round(total * rate),
      cancelled: function () { return run.cancel || me.closed || S !== me; },
      draw: function (t, i) {
        renderAt(tx, clamp(t, 0, total - 0.001), pl);
        if (i % 15 === 0) view.drawImage(target, 0, 0, me.$.cv.width, me.$.cv.height);   // a tela só acompanha de vez em quando, pra não atrasar
      },
      progress: function (p) {
        me.$.bar.style.width = p * 100 + "%";
        setStatus("Gerando o vídeo… " + Math.round(p * 100) + "%");
      }
    });
  }

  async function play(record) {
    if (S.running) { S.running.stop(); return; }
    var mime = null;
    if (record) { mime = U.pickMime(); if (!mime) { setStatus("Este navegador não grava vídeo. Use o Chrome, o Edge ou o Safari mais novos.", true); return; } }
    impStop();
    var AC = root.AudioContext || root.webkitAudioContext, ac = AC ? new AC() : null;
    if (ac) { try { ac.resume(); } catch (e) { /* segue */ } }
    var run = { record: record, cancel: false, ended: false, stop: function () { run.ended = true; if (record) run.cancel = true; } };
    S.running = run; refresh();
    var me = S;
    try {
      setStatus("Carregando as fotos e as músicas…");
      var pl = plan(), snips = [], mainBuf = null, mainTr = curSong(), silent = [], tune = null, a0 = me.artists[0], impC = me.impCard || null, joinI = joinOn(), trMode = trKind(), trOn = trMode !== "curtain", opMode = opKind(), opOn = opMode !== "none", roll = null;
      await prepare();
      if (ac && !me.muted) {
        var jobs = (me.set.openMute ? [] : pl.segs.filter(function (g) { return g.type === "intro" && g.music; })).map(function (g) {
          var ga = S.artists[g.i];
          if (ga.imp) { snips.push({ seg: g, buf: ga.imp.buf, st: ga.imp.start }); return Promise.resolve(); }   // arquivo importado dessa vaga (aba Importar)
          return bufFor(ga.track, ac).then(function (b) { if (b) snips.push({ seg: g, buf: b }); else silent.push(ga.name); });
        });
        if (joinI) mainBuf = a0.imp.buf;   // 1º juntado com o card: a música do card é a do 1º, direto
        else if (impC) mainBuf = impC.buf;
        else jobs.push(bufFor(mainTr, ac).then(function (b) { mainBuf = b; }));
        if (trMode === "scan" || trMode.indexOf("cs") === 0 || opMode === "scan") jobs.push(loadTune(ac).then(function (b) { tune = b; }));
        if (trMode === "roll") jobs.push(loadRoll(ac).then(function (b) { roll = b; }));
        await Promise.all(jobs);
        if (!mainBuf) silent.push(mainTr ? mainTr.name : "a música do card");
      }
      if (me.closed || run.ended) throw { quiet: true };
      if (silent.length && !me.muted) {
        var firstMsg = Object.keys(me.pvMsg || {}).map(function (k) { return me.pvMsg[k]; }).filter(Boolean)[0] || "";
        var whys = Object.keys(me.pvWhy || {}).map(function (k) { return me.pvWhy[k]; }).filter(Boolean), allNet = whys.length && whys.every(function (w) { return w === "net"; });
        setStatus(allNet ? "O servidor não conseguiu falar com o Deezer (pode ser limite de pedidos). Espere uns minutos e aperte Prévia de novo. Sem som por enquanto."
          : "Sem trecho de: " + silent.slice(0, 3).join(", ") + (silent.length > 3 ? "…" : "") + (firstMsg ? ". Motivo: " + firstMsg : "") + ". Essas partes ficam sem som.", true);
        if (record && !mainBuf && !snips.length && !confirm("Sem nenhum trecho de música. Gravar o vídeo mesmo assim, sem som?")) throw { quiet: true };
      }
      var total = pl.total, tw = record ? 1080 : 540, th = Math.round(tw * S.H / W / 2) * 2;
      var target = record ? U.mk(tw, th) : me.$.cv, tx = target.getContext("2d");
      var hasSound = !!(ac && (snips.length || mainBuf)), nodes = [];
      /* monta o som inteiro num contexto de áudio (o de verdade, na prévia; o "fora do tempo", no vídeo), saindo em "out" e começando em t1 */
      function soundtrack(ac, out, t1, nodes) {
        var master = null;
        if (hasSound) {
          master = ac.createGain();
          if ((me.set.mode || "off") !== "off" || trOn || opOn) {   // com efeito ou transição, um limitador no som final segura qualquer pico (ruído + música)
            var lim = ac.createDynamicsCompressor(); lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.12;
            master.connect(lim); lim.connect(out);
          } else master.connect(out);
        }
        function schedule(buf, at, off, len, fin, fout, duck) {   // toca [off, off+len) do trecho a partir de "at", com entrada e saída suaves; duck = {at, v, dur}: abaixa pra v (sem parar) a partir de "at"
          var g = ac.createGain(), n = ac.createBufferSource(), fo = at + Math.max(fin, len - fout); n.buffer = buf; n.connect(g); g.connect(master);
          g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(1, at + fin);
          if (duck && duck.at > at + fin && duck.at + duck.dur < fo) { g.gain.setValueAtTime(1, duck.at); g.gain.linearRampToValueAtTime(duck.v, duck.at + duck.dur); g.gain.setValueAtTime(duck.v, fo); }
          else g.gain.setValueAtTime(1, fo);
          g.gain.linearRampToValueAtTime(0, at + len);
          n.start(at, off, len); nodes.push(n);
        }
        function scheduleLong(buf, at, off, len, fin, fout) {   // o trecho do Deezer tem 30 s: se a música precisar durar mais, ela volta ao começo do trecho com 1 s de fusão
          var first = buf.duration - off, X = 1;
          if (len <= first + 0.5) { schedule(buf, at, off, Math.min(len, first), fin, fout); return; }
          schedule(buf, at, off, first, fin, X);
          scheduleLong(buf, at + first - X, 0, len - first + X, X, fout);
        }
        var fxMode = me.set.mode || "off", fx = (master && fxMode !== "off") ? fxEngine(ac, master, nodes, me.set.fxk / 100) : null;   // modos de som da aba Som
        /* 1º artista e card com a mesma música: toca uma vez só, direto da cena dele até o fim, sem recomeçar na troca */
        var songId = function (t) { return t ? U.normName(t.artist) + "|" + U.looseTitle(t.name) : ""; };
        var joined = mainBuf ? snips.filter(function (sn) { return sn.seg.i === 0 && (joinI || (!a0.imp && !impC && songId(me.artists[0].track) === songId(mainTr))); })[0] : null;   // juntado: pelo botão da aba Importar ou, sem arquivos, quando é a mesma música
        var joinFx = !!(joined && (fx || trOn));   // com efeito ou transição: o #1 toca na cena dele e só o card (mesma música) segue limpo
        var joinOff = PREV_AT, joinAt = 0, cst = (trMode === "roll") ? rollTimes(pl.segs[pl.segs.length - 1].wipe, true).b : (pl.segs[pl.segs.length - 1].extra || 0);   // quando a música do card entra: na Roleta, quando ela trava
        var XF = (trOn && trMode !== "roll" && !fx) ? { pre: 0.25, post: 0.45, fade: 0.7 } : null;   // Cortina com som: as músicas se cruzam (a nova entra um pouco antes do corte e a antiga segue um pouco depois) em vez de cortar seco
        snips.forEach(function (sn) {
          if (sn === joined && !joinFx) return;
          var ex = (trMode === "roll") ? rollTimes(sn.seg.wipe, sn.seg.type === "card").b : (sn.seg.extra || 0), xi = XF && sn.seg.start > 0 ? XF.pre : 0, at0 = t1 + sn.seg.start + ex - xi, nx = pl.segs[pl.segs.indexOf(sn.seg) + 1], xo = XF && nx ? XF.post : 0, rl = trMode === "roll" && nx, rb = rl ? rollTimes(nx.wipe, nx.type === "card").b : 0, tail = rl ? rb + 0.6 : 0,   // a antiga segue até a roleta travar (e some em 0,6 s) enquanto a nova sobe   // Roleta: a música não para, segue por baixo e só abaixa enquanto a roleta gira (até o círculo abrir)
          len = Math.min(sn.seg.dur - ex + xi + xo + tail + (trOn ? 0 : fx ? 0.04 : 0.25), sn.buf.duration), need = sn === joined ? total - sn.seg.start - ex + xi : len, off = clamp(sn.st != null ? sn.st : PREV_AT, 0, Math.max(0, sn.buf.duration - need));   // sn.st = começo escolhido na aba Importar
          if (sn === joined) { joinOff = off; joinAt = at0 - t1; }
          if (fx) { fx.song(fxMode, sn.buf, at0, off, len, { fi: sn.seg.start === 0 ? 0.3 : rl || trMode === "roll" ? 0.5 : 0.3, fo: rl ? 0.6 : 0.22, duck: rl && nx.type !== "card" ? { at: t1 + nx.start - 0.3, v: 0.45, dur: Math.min(1.0, rb + 0.25) } : null }); if (!trOn && !(opOn && sn.seg.start === 0)) fx.seam(fxMode, t1 + sn.seg.start, sn.seg.start === 0 ? 1 : 0); }   // 1ª música: só a entrada; nas outras, saída de uma e entrada da próxima
          else schedule(sn.buf, at0, off, len, sn.seg.start === 0 ? 0.35 : (trMode === "roll" ? 0.25 : xi ? XF.fade : trOn ? 0.05 : 0.25), trOn ? (rl ? 0.6 : xo ? XF.fade : 0.25) : 0.35, rl && nx.type !== "card" ? { at: t1 + nx.start - 0.3, v: 0.45, dur: Math.min(1.0, rb + 0.25) } : null);   // com transição, a música sai antes dela e a próxima entra no fim do ruído
        });
        if (joined && joinFx) {
          // a mesma música continua do ponto onde o efeito parou (sem recomeçar), limpa, a partir do card
          var cj = pl.mainStart + cst - (XF ? XF.pre : 0), jl = total - cj, jo = clamp(joinOff + (cj - joinAt), 0, Math.max(0, mainBuf.duration - 1.5));   // sem encurtar pra caber: a música tem que continuar exatamente de onde o 1º parou (se faltar trecho, ela volta ao começo mais adiante, com fusão, nunca na troca)
          scheduleLong(mainBuf, t1 + cj, jo, jl, XF ? XF.fade : 0.25, 1.4);
        } else if (joined) {
          var jst = joined.seg.start + (joined.seg.extra || 0), jlen = total - jst, joff = clamp(joined.st != null ? joined.st : PREV_AT, 0, Math.max(0, mainBuf.duration - jlen));
          scheduleLong(mainBuf, t1 + jst, joff, jlen, 0.25, 1.4);
        } else if (mainBuf) {
          // Intro sem som: a música do card começa já na primeira foto e segue direto até o fim, sem recomeçar quando o card entra
          var mfrom = me.set.openMute ? 0 : pl.mainStart + cst - (XF ? XF.pre : 0);
          var mlen = total - mfrom, moff = clamp(impC ? impC.start : me.set.start, 0, Math.max(0, mainBuf.duration - mlen));
          scheduleLong(mainBuf, t1 + mfrom, moff, mlen, mfrom > 0 ? (XF ? XF.fade : 0.25) : 0.5, 1.4);
        }
        if ((trOn || opOn) && master) {   // som da abertura do vídeo e das transições escolhidas
          var te = trEngine(ac, master, nodes, 0.65, tune, roll);
          pl.segs.forEach(function (g, gi) { if (gi > 0) { if (trOn) te.play(trMode, t1 + g.start, g.wipe, false, g); } else if (opOn) te.play(opMode, t1, g.wipe, true, g); });
        }
        if (fx && fx.count() && !trOn) {   // a troca pra música limpa tem só a saída do efeito; depois vem o som certo, sem ruído
          var cleanAt = joinFx ? pl.mainStart : joined ? joined.seg.start : (!me.set.openMute && mainBuf ? pl.mainStart : -1);
          if (cleanAt > 0) fx.seam(fxMode, t1 + cleanAt, 2);
        }
      }
      if (record) {
        var made = null;
        try { made = await renderVideo(me, run, pl, target, tx, hasSound ? soundtrack : null); }
        catch (eFast) { if (window.console) console.warn("vídeo quadro a quadro falhou, usando a gravação comum:", eFast); made = null; run.slow = true; }
        if (run.cancel || me.closed) { setStatus("Gravação cancelada."); return; }
        if (made) {
          U.saveBlob(made, U.slug(me.user) + "-card-animado.mp4");
          setStatus("Vídeo baixado (" + (made.size / 1048576).toFixed(1) + " MB, " + tw + "×" + th + ", " + FPS + " quadros por segundo, MP4).");
          return;
        }
      }
      /* daqui pra baixo: a prévia e, só em navegador sem codificação quadro a quadro, a gravação em tempo real */
      var rec = null, chunks = [], dest = null;
      if (record) {
        if (hasSound) dest = ac.createMediaStreamDestination();
        var stream = target.captureStream(30);
        if (dest) dest.stream.getAudioTracks().forEach(function (a) { stream.addTrack(a); });
        rec = new MediaRecorder(stream, { mimeType: mime.type, videoBitsPerSecond: 20000000, audioBitsPerSecond: 192000 });
        rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      }
      var done = new Promise(function (res) { if (rec) rec.onstop = res; else run.finish = res; });
      var t0, raf, recT = 0;
      function frame() {
        if (me.closed || S !== me) { finish(); return; }   // saiu do modo Animado no meio da reprodução
        var t = (performance.now() - t0) / 1000;
        renderAt(tx, clamp(t, 0, total - 0.001), pl);
        if (record) me.$.cv.getContext("2d").drawImage(target, 0, 0, me.$.cv.width, me.$.cv.height);
        me.$.bar.style.width = clamp(t / total, 0, 1) * 100 + "%";
        if (t >= total + 0.2 || run.ended) { run.sec = t; finish(); return; }
        raf = requestAnimationFrame(frame);
      }
      function finish() {
        cancelAnimationFrame(raf);
        nodes.forEach(function (n) { try { n.stop(); } catch (e) { /* já parou */ } });
        if (rec && rec.state !== "inactive") rec.stop(); else if (run.finish) run.finish();
      }
      setStatus(record ? "Este navegador não gera quadro a quadro: gravando em tempo real (" + Math.round(total) + " s)… deixe esta aba aberta e visível até acabar." : "Tocando a prévia…");
      if (ac) soundtrack(ac, record && dest ? dest : ac.destination, ac.currentTime + 0.12, nodes);
      recT = performance.now(); if (rec) rec.start(250);
      t0 = performance.now() + 120;
      raf = requestAnimationFrame(frame);
      await done;
      if (record && !run.cancel) {
        setStatus("Ajustando a duração do vídeo…");
        var blob = await U.fixVideo(new Blob(chunks, { type: mime.type.split(";")[0] }), run.sec || total, mime.ext === "mp4" ? (t0 - recT) / 1000 : 0);   // o MP4 do Chrome sai em pedaços de ~3 s: remonta com a duração certa
        U.saveBlob(blob, U.slug(me.user) + "-card-animado." + mime.ext);
        setStatus("Vídeo baixado (" + (blob.size / 1048576).toFixed(1) + " MB, " + tw + "×" + th + (mime.ext === "webm" ? ", WebM — pra postar no Instagram ou WhatsApp pode precisar converter pra MP4" : ", MP4") + ").");
      } else if (record) setStatus("Gravação cancelada.");
      else if (!silent.length) setStatus("");
    } catch (e) {
      if (me !== S) return;
      if (!(e && e.quiet)) setStatus("Não deu pra " + (record ? "gravar" : "tocar") + ": " + (e && e.message || e), true); else setStatus("");
    } finally {
      try { if (ac) ac.close(); } catch (e2) { /* ok */ }
      if (me === S) { S.running = null; if (S.$) S.$.bar.style.width = "0%"; refresh(); render(); }
    }
  }

  /* ---------- a janela ---------- */
  var STYLE_ID = "hca-style";
  var STYLE = [
    ".hca-stepper{display:flex;align-items:center;gap:8px}",
    ".hca-stepper b{min-width:44px;text-align:center;font:700 13px/1 " + MONO + "}",
    ".hca-stepper button{width:28px;height:28px;border-radius:50%;border:0;background:rgba(255,255,255,.09);color:#fff;font:700 16px/1 " + SANS + ";cursor:pointer}",
    ".hca-stepper button:hover:not(:disabled){background:rgba(255,255,255,.2)}.hca-stepper button:disabled{opacity:.3;cursor:default}",
    ".hca-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:3px 2px;font-size:13px;font-weight:600}",
    ".hca-row small{display:block;font-weight:500;opacity:.55;font-size:11px;margin-top:2px}",
    ".hca-chips{display:flex;gap:5px;flex-wrap:wrap;padding:12px 2px 0}",
    ".hca-chip{flex:none;min-width:34px;padding:7px 9px;border-radius:8px;border:1px solid rgba(255,255,255,.14);background:transparent;color:#fff;font:700 11px/1 " + MONO + ";cursor:pointer}",
    ".hca-chip.on{background:var(--hcs-a);color:#111;border-color:transparent}.hca-chip:disabled{opacity:.28;cursor:default}",
    ".hca-art{display:flex;flex-direction:column;gap:7px;padding:8px 0;border-top:1px solid rgba(255,255,255,.07)}",
    ".hca-art:first-of-type{border-top:0}",
    ".hca-ah{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700}",
    ".hca-ah span.n{flex:none;font:800 11px/1 " + MONO + ";opacity:.5;width:22px}",
    ".hca-ah span.nm{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".hca-ah button{flex:none;padding:6px 9px;border-radius:8px;border:1px solid rgba(255,255,255,.14);background:transparent;color:#fff;font:700 10px/1 " + SANS + ";cursor:pointer}",
    ".hca-ah button:hover:not(:disabled){background:rgba(255,255,255,.12)}.hca-ah button:disabled{opacity:.4;cursor:default}",
    ".hca-grid{display:grid;grid-template-columns:repeat(5,1fr);gap:5px}",
    ".hca-ph{position:relative;aspect-ratio:3/4;border-radius:7px;overflow:hidden;border:2px solid transparent;padding:0;background:#26262a;cursor:pointer}",
    ".hca-ph img{width:100%;height:100%;object-fit:cover;display:block;opacity:.55;transition:opacity .15s}",
    ".hca-ph:hover img{opacity:.85}.hca-ph.on{border-color:var(--hcs-a)}.hca-ph.on img{opacity:1}",
    ".hca-ph i{position:absolute;left:3px;top:3px;min-width:16px;height:16px;border-radius:8px;background:var(--hcs-a);color:#111;font:800 10px/16px " + MONO + ";text-align:center;font-style:normal;display:none}",
    ".hca-ph.on i{display:block}",
    ".hca-ph.m1{border-color:#ff9a3c}.hca-ph.m1 i{background:#ff9a3c}.hca-ph.m2{border-color:#22d3ee}.hca-ph.m2 i{background:#22d3ee}.hca-ph.mx{border-color:rgba(255,255,255,.25)}.hca-ph.mx img{opacity:.5}.hca-ph.mx i{background:#666;color:#fff}",
    ".hca-bar{position:absolute;left:50px;right:0;bottom:-8px;height:3px;border-radius:2px;background:rgba(255,255,255,.12);overflow:hidden}",
    ".hca-bar i{display:block;height:100%;width:0;background:var(--hcs-a)}",
    ".hca-slider{width:100%;accent-color:var(--hcs-a)}",
    ".hca-sz{display:block;min-height:12px;font-family:inherit;font-weight:600;font-size:10px;line-height:1.2;opacity:.65;margin-top:-3px}",
    ".hca-hint{font-size:11px;line-height:1.45;opacity:.55;padding:2px}",
    "@keyframes hcaOpen{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}",
    ".hca-blk{--c:#fff;display:flex;flex-direction:column;gap:12px;padding:14px;border:1px solid rgba(255,255,255,.1);border-top:4px solid var(--c);border-radius:14px;background:rgba(255,255,255,.04)}",
    ".hca-photos{display:flex;flex-direction:column;gap:18px}",
    ".hca-bh{display:flex;align-items:center;gap:10px}",
    ".hca-bh .hca-sb{min-width:28px}",
    ".hca-bh b{flex:1;min-width:0;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".hca-bb{display:flex;gap:6px;flex-wrap:wrap}",
    ".hca-bb button,.hca-pfoot button,.hca-p2 button{padding:8px 11px;border-radius:9px;border:1px solid rgba(255,255,255,.16);background:transparent;color:#fff;font:700 11px/1 \" + SANS + \";cursor:pointer}",
    ".hca-bb button:hover:not(:disabled),.hca-pfoot button:hover,.hca-p2 button:hover{background:rgba(255,255,255,.12)}.hca-bb button:disabled{opacity:.4;cursor:default}",
    ".hca-bb button.pos,.hca-pfoot button.main{background:var(--hcs-a);color:#111;border-color:transparent}",
    ".hca-grid{gap:8px}",
    ".hca-ph.alb::after{content:'\\266A';position:absolute;right:3px;bottom:3px;width:15px;height:15px;border-radius:8px;background:rgba(0,0,0,.7);color:#fff;font:700 9px/15px \" + SANS + \";text-align:center}",
    ".hca-ov{position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;padding:16px;font-family:\" + SANS + \";color:#fff}",
    ".hca-pbox{width:min(980px,100%);max-height:100%;overflow:auto;background:#151517;border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:16px;display:flex;flex-direction:column;gap:12px;box-shadow:0 20px 60px rgba(0,0,0,.6)}",
    ".hca-pt{display:flex;align-items:center;justify-content:space-between;font-weight:800;font-size:16px}",
    ".hca-pbody{display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap}",
    ".hca-pstage{flex:1 1 420px;min-width:0;max-width:100%;aspect-ratio:640/440;border-radius:12px;background:#0e0e10;touch-action:none;cursor:grab}.hca-pstage:active{cursor:grabbing}",
    ".hca-pside{flex:0 0 260px;display:flex;flex-direction:column;gap:12px}",
    ".hca-pph{display:flex;gap:6px;flex-wrap:wrap}",
    ".hca-pph button{position:relative;width:44px;height:58px;padding:0;border-radius:7px;border:2px solid transparent;background:#26262a;overflow:hidden;cursor:pointer}",
    ".hca-pph button img{width:100%;height:100%;object-fit:cover;display:block;opacity:.6}.hca-pph button.on{border-color:var(--hcs-a)}.hca-pph button.on img{opacity:1}",
    ".hca-pph button i{position:absolute;left:2px;top:2px;min-width:14px;height:14px;border-radius:7px;background:var(--hcs-a);color:#111;font:800 9px/14px \" + MONO + \";text-align:center;font-style:normal}",
    ".hca-pc{display:flex;flex-direction:column;gap:6px}",
    ".hca-pel{display:flex;justify-content:space-between;font:700 11px/1 \" + MONO + \";opacity:.75}",
    ".hca-p2{display:flex;gap:6px;flex-wrap:wrap}",
    ".hca-pv{width:150px;border-radius:8px;background:#000;align-self:flex-start}",
    ".hca-pfoot{display:flex;gap:8px;justify-content:flex-end}",
    ".hca-chip{border-color:var(--c,rgba(255,255,255,.14))}.hca-chip.on{background:var(--c,var(--hcs-a));color:#111}",
    ".hca-slots{display:flex;flex-direction:column;gap:6px}",
    ".hca-dice.go svg{animation:hcadice .6s ease}@keyframes hcadice{0%{transform:rotate(0)}55%{transform:rotate(400deg) scale(1.25)}100%{transform:rotate(360deg) scale(1)}}",
    ".hca-slot{--c:#fff;--cb:rgba(255,255,255,.07);--cbh:rgba(255,255,255,.16);display:flex;align-items:center;gap:10px;width:100%;box-sizing:border-box;padding:7px 9px;border:1px solid transparent;border-left:4px solid var(--c);border-radius:10px;background:var(--cb);color:#fff;text-align:left;cursor:pointer;font-family:inherit}",
    ".hca-slot:hover{background:var(--cbh)}.hca-slot.on{background:var(--cbh);border-color:var(--c)}",
    ".hca-srow{display:flex;gap:6px;align-items:stretch}.hca-srow .hca-slot{flex:1;min-width:0;width:auto}",
    ".hca-mvs{display:flex;flex-direction:column;gap:4px;justify-content:center}",
    ".hca-mv{width:28px;flex:1;max-height:26px;border-radius:7px;border:1px solid rgba(255,255,255,.14);background:transparent;color:#fff;font:700 10px/1 " + SANS + ";cursor:pointer;padding:0}.hca-mv:hover:not(:disabled){background:rgba(255,255,255,.14)}.hca-mv:disabled{opacity:.25;cursor:default}",
    ".hca-s0{--c:#f5c518;--cb:rgba(245,197,24,.12);--cbh:rgba(245,197,24,.26)}",
    ".hca-s1{--c:#c7ced8;--cb:rgba(199,206,216,.11);--cbh:rgba(199,206,216,.24)}",
    ".hca-s2{--c:#cd7f32;--cb:rgba(205,127,50,.13);--cbh:rgba(205,127,50,.28)}",
    ".hca-sb{flex:none;min-width:26px;height:22px;padding:0 6px;box-sizing:border-box;border-radius:7px;background:var(--c);color:#111;font:800 10px/22px " + MONO + ";text-align:center}",
    ".hca-slot span.t{min-width:0;flex:1;display:flex;flex-direction:column;line-height:1.3}",
    ".hca-slot b{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".hca-slot i{font-style:normal;font-size:12px;opacity:.6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".hca-fxgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}",
    ".hca-krow{display:flex;align-items:center;gap:8px;font-size:11px;opacity:.85}.hca-krow .hca-slider{flex:1}",
    ".hca-vb{flex:none;padding:4px 6px;border-radius:6px;font:800 10px/1 " + MONO + ";letter-spacing:.3px;white-space:nowrap}",
    ".hca-tabs{overflow-x:auto;scrollbar-width:none}.hca-tabs::-webkit-scrollbar{display:none}.hca-tabs .hcs-t2{flex:1 0 auto;padding-left:10px;padding-right:10px}",
    ".hca-imps{display:flex;flex-direction:column;gap:10px}",
    ".hca-imp{display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid rgba(255,255,255,.08);border-left:4px solid var(--c,#fff);border-radius:12px;background:rgba(255,255,255,.04)}",
    ".hca-imp.over{outline:2px dashed var(--hcs-a);outline-offset:3px}",
    ".hca-ih{display:flex;align-items:center;gap:8px}.hca-ih b{flex:1;min-width:0;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".hca-ib{display:flex;gap:6px;flex-wrap:wrap}.hca-ib .hcs-opt{flex:1 1 auto;white-space:nowrap}.hca-ib .hcs-opt:disabled{opacity:.4;cursor:default}",
    ".hca-imp .hcs-trim{height:56px}",
    ".hca-lbs{font-size:11px;opacity:.6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".hca-trow{display:flex;align-items:center;justify-content:center;gap:8px;font-size:11px;opacity:.85}",
    ".hca-time{width:70px;padding:6px 8px;border-radius:8px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:#fff;font:700 12px/1 " + MONO + ";text-align:center}",
    ".hca-join{flex:none;width:100%}.hca-join:disabled{opacity:.4;cursor:default}",
    ".hca-vb.ok{background:#2fbf71;color:#07210f}.hca-vb.no{background:#e5484d;color:#fff}.hca-vb.load{background:rgba(255,255,255,.12);color:rgba(255,255,255,.7)}"
  ].join("\n");

  function open(o) {
    if (!init()) return false;
    if (S) close();
    var th = o.theme || {}, snap = o.snap;
    if (!snap || !(snap.w > 0)) { if (o.embed) o.embed.stage.textContent = "Abra um save e carregue um mês pra montar o card animado."; return false; }
    var saved = lsGet(STORE) || {};
    S = {
      o: o, embed: o.embed, snap: snap, user: o.user || "", H: Math.round(W * snap.h / snap.w / 2) * 2,
      th: { fundo: rgbOf(th.fundo, [44, 16, 5]), destaque: rgbOf(th.destaque, [149, 86, 55]), numero: rgbOf(th.numero, [44, 16, 5]), texto: rgbOf(th.texto, [255, 255, 255]) },
      fam: snap.family || SANS, set: Object.assign({}, DEF, saved), muted: false, running: null, closed: false, tab: "song", stillT: null, shown: 5,
      imgs: {}, got: {}, nameFit: {}, info: Object.assign({}, infoCache), songSel: null, pickedSong: null, listSig: "", mtracks: [], artists: [], asked: {}, slotSig: ""
    };
    S.set.start = 0; S.set.cardSec = 25;
    delete S.set.vinyl;   // o Vinil de antes virou o Disco; os 3 discos separados viraram um só, com o tamanho em S.set.dsz
    if (/^vinyl[SML]$/.test(S.set.tpl)) { S.set.dsz = { S: 1, M: 2, L: 3 }[S.set.tpl.slice(5)]; S.set.tpl = "vinyl"; }
    S.set.dsz = clamp(Math.round(+S.set.dsz) || 2, 1, 3);
    if (!TEMPLATES.some(function (t) { return t[0] === S.set.tpl; })) S.set.tpl = "classic";
    var by = {}; (o.tracks || []).forEach(function (t) { by[tkey(t)] = t; });
    S.mtracks = (o.monthTracks || []).filter(function (m) { return m && m.name && m.count > 0; }).map(function (m) { var b = by[tkey(m)]; return b ? Object.assign({}, b, { count: m.count }) : m; }).sort(function (a, b) { return b.count - a.count; });
    S.allArtists = (o.allArtists || o.artists || []).filter(function (a) { return a && a.name; });
    S.rollSeed = Math.random() * 1000;   // muda a ordem das fotos que passam na roleta (o dado sorteia de novo)
    S.artists = (o.artists || []).slice(0, N_OPEN).map(function (a) { return mkArtist(a.name, a.count); });
    if ((!KEEP || KEEP.user !== S.user) && window.HCKeep) {   // recarregou a página (menos de 1 h): pega o que estava escolhido
      var rk = HCKeep.get("anim|" + S.user); if (rk && rk.user === S.user) { KEEP = rk; KEEP.imp = {}; }
    }
    if (KEEP && KEEP.user === S.user && KEEP.month === (S.o.monthLabel || "") && KEEP.slots && KEEP.slots.length === S.artists.length) {   // a ordem e os artistas que a pessoa pôs nas vagas continuam ao voltar pro modo Animado
      var prev = S.artists.slice();
      S.artists = KEEP.slots.map(function (nm) { var na = U.normName(nm), ex = prev.filter(function (x) { return U.normName(x.name) === na; })[0]; return ex || mkArtist(nm); });
    }
    if (KEEP && KEEP.user === S.user) {
      S.songSel = KEEP.card; S.muted = KEEP.muted; S.tab = KEEP.tab;
      S.artists.forEach(function (a) { if (KEEP.art[a.name]) a.track = KEEP.art[a.name]; if (KEEP.imp && KEEP.imp[a.name]) a.imp = KEEP.imp[a.name]; });
    } else KEEP = { user: S.user, card: null, art: {}, muted: false, tab: "song", slots: null, month: "", imp: {}, impCard: null, join: false };
    KEEP.imp = KEEP.imp || {}; S.impCard = null; S.join = true;   // arquivos importados (aba Importar) continuam ao trocar de aba do site
    if (SEC_CYCLE.indexOf(S.set.sec) < 0) S.set.sec = DEF.sec;
    S.set.openMute = !!S.set.openMute;
    if (FX_OLD[S.set.mode]) S.set.mode = FX_OLD[S.set.mode];   // modos antigos viram os novos (Rádio → Rádio AM, TV antiga → TV de Tubo, Vinil → Lo-Fi…)
    if (!FX_MODES.some(function (m) { return m[0] === S.set.mode; })) S.set.mode = S.set.radio ? "am" : "off";   // quem já tinha o Rádio ligado continua com ele
    S.set.fxk = clamp(Math.round(+S.set.fxk), 0, 100); if (isNaN(S.set.fxk)) S.set.fxk = DEF.fxk;
    if (saved.tv !== 2) { S.set.trans = DEF.trans; S.set.tv = 2; }   // o padrão agora é Cortina + chuvisco (vale pra abertura e pras trocas): quem tinha outra salva volta pra ele uma vez
    delete S.set.opn;
    if (!TRANS.some(function (x) { return x[0] === S.set.trans; })) S.set.trans = DEF.trans;   // quem tinha Chuvisco, Glitch ou Cortina + glitch volta pra Cortina
    delete S.set.radio; delete S.set.noise;
    U.ensureStyle();
    if (!document.getElementById(STYLE_ID)) { var st = el("style", { id: STYLE_ID }); st.textContent = STYLE; document.head.appendChild(st); }
    buildUi();
    S.artists.forEach(function (a) { loadPhotos(a, false); loadAlbums(a); });
    render();
    return true;
  }
  var keepLast = "";
  function keepPersist() {   // guarda por 1 hora as músicas/ordem/opções escolhidas (os arquivos importados não)
    if (!KEEP || !window.HCKeep) return;
    try {
      if (S && !S.closed) { KEEP.muted = S.muted; KEEP.tab = S.tab; }
      var c = { user: KEEP.user, card: KEEP.card, art: KEEP.art, muted: KEEP.muted, tab: KEEP.tab, slots: KEEP.slots, month: KEEP.month };
      var j = JSON.stringify(c); if (j === keepLast) return; keepLast = j;
      HCKeep.put("anim|" + KEEP.user, c);
    } catch (e) { /* ok */ }
  }
  setInterval(keepPersist, 2000);
  function close() {
    if (!S) return;
    if (KEEP) { KEEP.muted = S.muted; KEEP.tab = S.tab; }
    keepPersist();
    ppClose(false); impStop(); try { if (IP.ac) IP.ac.close(); } catch (e0) { /* ok */ } IP.ac = null; S.closed = true; if (S.running) S.running.stop();
    (S.mounted || []).forEach(function (n) { if (n && n.parentNode) n.parentNode.removeChild(n); });
    S = null;
  }
  /* padrão: UMA foto por artista, a do Deezer (a nítida que o app puxa); se o Deezer não tiver, a primeira da lista. Dá pra escolher mais (até MAX_STRIPS) na aba Fotos. */
  function defaultSel(a) {
    var l = a.base.length ? a.base : a.photos, i;
    for (i = 0; i < l.length; i++) if (/dzcdn\.net\/images\/artist\//.test(l[i])) return [l[i]];
    return l.length ? [l[0]] : [];
  }
  function mergePhotos(a) {   // as capas dos álbuns que você ouviu vêm primeiro; o resto da galeria continua igual
    var cov = a.albums.map(function (e) { return e.cover; });
    a.photos = cov.concat(a.base.filter(function (u) { return cov.indexOf(u) < 0; }));
  }
  async function loadPhotos(a, more) {
    var me = S;
    try {
      var list = await (more ? S.o.morePhotos(a.name) : S.o.photos(a.name));
      if (!S || me !== S) return;
      a.base = (list || []).filter(Boolean); mergePhotos(a);
      var kept = (lsGet(STORE_SEL + U.norm(a.name)) || []).filter(function (u) { return a.photos.indexOf(u) >= 0; });
      if (!a.sel.length) a.sel = kept.length ? kept : defaultSel(a);
      else a.sel = a.sel.filter(function (u) { return a.photos.indexOf(u) >= 0; });
      if (!a.sel.length) a.sel = defaultSel(a);
    } catch (e) { /* sem fotos: a cena usa só a cor do card */ }
    if (!S || me !== S) return;
    a.loading = false; S.photoSig = ""; refresh(); scheduleRender();
  }
  /* capas dos álbuns do artista que a pessoa escutou: do histórico (Cover Art Archive), do Deezer e, por último, da busca de álbum do servidor */
  async function loadAlbums(a) {
    var me = S, na = U.normName(a.name), map = {}, order = [], i;
    var tr = (S.o.tracks || []).filter(function (t) { return U.sameArtist(U.normName(t.artist), na); }).sort(function (x, y) { return y.count - x.count; });
    function add(title, cover, count) {
      if (!title) return; var k = U.looseTitle(title) || title, e = map[k];
      if (!e) { e = map[k] = { key: k, title: title, cover: albCache[na + "|" + k] || "", plays: 0 }; order.push(e); }
      e.plays += count || 0; if (cover && !e.cover) e.cover = cover;
    }
    function push() {
      if (!S || me !== S) return false;
      a.albums = order.filter(function (e) { return e.cover; }).sort(function (x, y) { return y.plays - x.plays; });
      mergePhotos(a); if (!a.loading && !a.sel.length) a.sel = defaultSel(a);
      S.photoSig = ""; refresh(); scheduleRender(); return true;
    }
    tr.forEach(function (t) { add(t.album, U.caaUrl(t), t.count); });
    push();
    var noAlb = tr.filter(function (t) { return !t.album; }).slice(0, 6);
    for (i = 0; i < noAlb.length; i++) {
      var inf = S && (S.info[tkey(noAlb[i])] || await U.fetchInfo(noAlb[i], false));
      if (!S || me !== S) return;
      if (inf) { S.info[tkey(noAlb[i])] = inf; add(inf.album, inf.cover, noAlb[i].count); }
    }
    push();
    var miss = order.filter(function (e) { return !e.cover; }).slice(0, 10);
    for (i = 0; i < miss.length; i++) {
      var url = "";
      try { var r = await fetch("/album-lookup?artist=" + enc(a.name) + "&album=" + enc(miss[i].title)), j = r.ok ? await r.json() : null; url = (j && j.cover) || ""; } catch (e) { /* segue sem capa */ }
      if (!S || me !== S) return;
      if (url) { miss[i].cover = url; albCache[na + "|" + miss[i].key] = url; }
    }
    push();
  }
  var rt = null;
  function scheduleRender() { clearTimeout(rt); rt = setTimeout(function () { if (S && !S.running) render(); }, 160); }
    var thumbTimer = null;
  function scheduleThumbs() { clearTimeout(thumbTimer); thumbTimer = setTimeout(drawThumbs, 300); }
  async function drawThumbs() {   // cada template desenhado na hora com o primeiro artista (mesma função da cena de verdade)
    var me = S; if (!me || me.closed || me.tab !== "open" || me.running || !me.artists.length) return;
    var a = me.artists[0], sig = [a.name, a.sel.join(","), a.loading, JSON.stringify(a.adj), me.th.fundo, me.th.destaque, me.set.sec, me.H, me.set.tpl, me.set.dsz].join("|");
    if (me.thumbSig === sig) return; me.thumbSig = sig;
    await prepare(); if (S !== me || me.closed || me.running) return;
    var keep = me.set.tpl, keepD = me.set.dsz;
    try {
      TEMPLATES.forEach(function (t, i) {
        var cv = me.$.tplCv[i], cx = cv.getContext("2d"), k = cv.width / W; me.set.tpl = t[0]; me.set.dsz = t[0] === keep ? keepD : 2;   // o disco ativo aparece no tamanho atual; os outros no que o toque dá (médio)
        cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, cv.width, cv.height); cx.save(); cx.scale(k, k); drawIntro(cx, a, 2.3, me.set.sec, false); cx.restore();
      });
    } catch (e) { /* a miniatura é só enfeite */ } finally { me.set.tpl = keep; me.set.dsz = keepD; }
  }
  function setTpl(id) {
    if (!S || S.running) return;
    if (S.set.tpl === id) { if (!isSized(id)) return; S.set.dsz = S.set.dsz === 2 ? 3 : S.set.dsz === 3 ? 1 : 2; }   // toque de novo no disco: médio → grande → pequeno
    else { S.set.tpl = id; S.set.dsz = 2; }   // ao ativar, começa no médio
    saveSet(); S.photoSig = ""; showScene(Math.min(curIdx(), nOpen() ? curIdx() : 0)); refresh(); }
  function saveSet() { var s = S.set; lsSet(STORE, { sec: s.sec, openMute: s.openMute, tpl: s.tpl, dsz: s.dsz, mode: s.mode, fxk: s.fxk, trans: s.trans, tv: s.tv }); }

  function stepper(get, set, min, max, step, fmt) {
    var v = el("b"), dn = el("button", { type: "button", text: "−" }), up = el("button", { type: "button", text: "+" });
    function sync() { var c = get(); v.textContent = fmt(c); dn.disabled = c <= min || !!S.running; up.disabled = c >= max || !!S.running; }
    dn.onclick = function () { set(clamp(get() - step, min, max)); }; up.onclick = function () { set(clamp(get() + step, min, max)); };
    var box = el("div", { class: "hca-stepper" }, [dn, v, up]); box.sync = sync; return box;
  }
  function buildUi() {
    var $ = {}; S.$ = $;
    $.cv = el("canvas", { class: "hcs-prev", width: "540", height: String(Math.round(540 * S.H / W)) });
    $.play = U.railBtn(IC.play, "Prévia", "", function () { play(false); }, "Prévia: tocar / parar");
    $.rec = U.railBtn(IC.rec, "Gravar", "rec", function () { play(true); }, "Gravar o vídeo e baixar");
    $.snd = U.railBtn(IC.snd, "Som", "", function () { S.muted = !S.muted; refresh(); }, "Ligar / desligar o som do vídeo");
    $.sndO = U.railBtn(IC.snd, "Intro", "", function () { S.set.openMute = !S.set.openMute; saveSet(); refresh(); }, "Som da abertura: ligar / desligar (desligado, a música do card toca desde a primeira foto)");
    $.sec = el("button", { class: "hcs-dur", type: "button", title: "Segundos de cada artista na abertura: 4 → 5 → 6 → 4", onclick: function () {
      var ci = curIdx(); S.set.sec = SEC_CYCLE[(SEC_CYCLE.indexOf(S.set.sec) + 1) % SEC_CYCLE.length]; saveSet(); showScene(ci);
    } });
    $.rail = el("div", { class: "hcs-rail" }, [$.play, $.rec, $.snd, $.sndO, $.sec]);
    $.bar = el("i"); $.barBox = el("div", { class: "hca-bar" }, [$.bar]);

    /* cenas: pra ver cada uma parada */
    /* abas */
    var TABS = [["song", "Música"], ["open", "Templates"], ["photos", "Fotos"], ["sound", "Som"], ["import", "Importar"]];
    $.tabs = TABS.map(function (p) { return el("button", { class: "hcs-t2", type: "button", text: p[1], onclick: function () { if (p[0] !== "import") impStop(); S.tab = p[0]; refresh(); } }); });

    /* Música */
    $.slots = el("div", { class: "hca-slots" });
    $.lb = el("div", { class: "hcs-lb", text: "Música do card" });
    $.lupa = el("button", { class: "hcs-lupa", type: "button", title: "Buscar música", "aria-label": "Buscar música", onclick: toggleSearch }); $.lupa.innerHTML = IC.lupa;
    $.find = el("input", { class: "hcs-find", type: "search", autocomplete: "off", placeholder: "Buscar uma música…", oninput: onFind, onkeydown: function (e) { if (e.key === "Escape") { e.stopPropagation(); closeSearch(); } } });
    $.res = el("div", { class: "hcs-res" }); $.list = el("div", { class: "hcs-list" });
    $.dice = el("button", { class: "hcs-lupa hca-dice", type: "button", title: "Sortear outros artistas (os mais ouvidos, diferentes dos de agora)", "aria-label": "Sortear outros artistas", onclick: rollDice });
    $.dice.innerHTML = DICE_SVG;
    $.paneSong = el("div", { class: "hcs-pane" }, [el("div", { class: "hcs-lh" }, [el("div", { class: "hcs-lb", text: "Abertura" }), $.dice]), $.slots, el("div", { class: "hcs-lh" }, [$.lb, $.lupa]), $.find, $.res, $.list]);

    /* Templates da abertura: já prontos, sem edição; a foto de cada artista e a música continuam escolhidas nas outras abas */
    $.tplCv = TEMPLATES.map(function () { return el("canvas", { class: "hcs-tpth", width: "240", height: String(Math.round(240 * S.H / W)) }); });
    $.tplSz = TEMPLATES.map(function () { return el("small", { class: "hca-sz" }); });
    $.tplBtns = TEMPLATES.map(function (t, k) { return el("button", { class: "hcs-tp", type: "button", title: t[2], onclick: function () { setTpl(t[0]); } }, [$.tplCv[k], el("b", { text: t[1] }), $.tplSz[k]]); });
    $.paneOpen = el("div", { class: "hcs-pane" }, [el("div", { class: "hcs-lb", text: "Template da abertura" }), el("div", { class: "hcs-tpls" }, $.tplBtns),
      el("div", { class: "hca-hint", text: "Nos dois Discos, toque de novo no modelo pra trocar o tamanho (médio, grande, pequeno). Cada modelo aparece com o seu primeiro artista. Só muda a abertura: as fotos, as músicas e o card continuam como você escolheu. O card fica parado 15 s." })
    ]);

    /* Fotos de cada artista */
    $.paneFotos = el("div", { class: "hcs-pane" });

    /* Som da abertura: 9 perfis + uma intensidade que vale pra todos (a última música entra sempre limpa) */
    $.fxBtns = FX_MODES.map(function (m) { return el("button", { class: "hcs-opt", type: "button", text: m[1], title: m[2], onclick: function () { S.set.mode = m[0]; saveSet(); refresh(); } }); });
    $.fxHint = el("div", { class: "hca-hint" });
    $.fxK = el("input", { class: "hca-slider", type: "range", min: "0", max: "100", step: "1", oninput: function () { S.set.fxk = +$.fxK.value; saveSet(); } });
    $.fxKW = el("div", { class: "hca-krow" }, [el("span", { text: "leve" }), $.fxK, el("span", { text: "forte" })]);
    $.trBtns = TRANS.map(function (m) { return el("button", { class: "hcs-opt", type: "button", text: m[1], title: m[2], onclick: function () { S.set.trans = m[0]; saveSet(); S.stillT = null; refresh(); render(); } }); });
    $.trGrid = el("div", { class: "hca-fxgrid" }, $.trBtns); $.trGrid.style.gridTemplateColumns = "repeat(2,1fr)";
    $.trHint = el("div", { class: "hca-hint" });
    $.paneSound = el("div", { class: "hcs-pane" }, [el("div", { class: "hcs-lb", text: "Som da abertura" }), el("div", { class: "hca-fxgrid" }, $.fxBtns),
      el("div", { class: "hcs-lb", text: "Intensidade" }), $.fxKW, $.fxHint,
      el("div", { class: "hcs-lb", text: "Transição entre as cenas" }), $.trGrid, $.trHint
    ]);

    /* Importar: o arquivo de música de cada vaga (3º, 2º, 1º e card) e onde cada trecho começa */
    $.impIntro = el("div", { class: "hca-hint" });
    $.impBox = el("div", { class: "hca-imps" }); $.impRows = []; $.impPlays = [];
    $.paneImp = el("div", { class: "hcs-pane" }, [el("div", { class: "hcs-lb", text: "Importar música" }),
      $.impIntro, $.impBox]);

    $.st = el("div", { class: "hcs-st" });
    var side = el("div", { class: "hcs-side hcs-embed" }, [el("div", { class: "hcs-tabs2 hca-tabs" }, $.tabs), $.paneSong, $.paneOpen, $.paneFotos, $.paneSound, $.paneImp, $.st]);
    side.style.setProperty("--hcs-a", "rgb(var(--color-destaque))");
    $.stage = el("div", { class: "hcs-stage" }, [$.rail, $.cv, $.barBox]);
    $.stage.style.setProperty("--hcs-a", "rgb(var(--color-destaque))");
    $.cv.classList.add("hcs-prev-embed");
    S.embed.stage.appendChild($.stage); S.embed.side.appendChild(side);
    S.mounted = [$.stage, side];
    refresh();
  }

  /* lista de músicas (mesma ideia do vídeo: as do mês, as de todos os tempos, e uma lupa que busca em tudo) */
  var LIST_MAX = 30;
  function thumb(url, initial) {
    var th = el("div", { class: "hcs-th" }), sp = el("span", { text: initial || "♪" }); th.appendChild(sp);
    if (url) { var im = el("img", { src: "/img?u=" + enc(url), alt: "" }); im.style.display = "none"; im.onload = function () { sp.style.display = "none"; im.style.display = ""; }; th.appendChild(im); }
    return th;
  }
  function listItem(url, initial, title, sub, count, on, onclick, pvKey) {
    return el("button", { class: "hcs-li" + (on ? " on" : ""), type: "button", onclick: onclick }, [
      thumb(url, initial), el("span", { class: "t" }, [el("b", { text: title }), el("i", { text: sub })]), count ? el("span", { class: "hcs-n", text: count + "×" }) : null, pvKey ? pvBadge(pvKey) : null]);
  }
  function monthTitle() { var l = String(S.o.monthLabel || "").toLowerCase(); return l ? "Mais ouvidas de " + l : "Mais ouvidas do mês"; }
  function curIdx() { return S.stillT == null ? nOpen() : segAt(plan(), S.stillT); }   // cena que está na tela: 0, 1, 2 = artistas, nOpen() = card
  function slotArtist(i) { return i < nOpen() ? S.artists[artAt(i)] : null; }   // i = cena
  function slotTrack(i) { return i < nOpen() ? slotArtist(i).track : curSong(); }
  function askInfo(t) {   // capa e trecho da música (uma vez só por música)
    if (!t) return; var k = tkey(t);
    if (S.info[k] || S.asked[k]) return; S.asked[k] = 1;
    var me = S; U.fetchInfo(t, false).then(function (i) { if (i && S === me) { S.info[k] = i; infoCache[k] = i; S.slotSig = ""; S.listSig = ""; refresh(); } });
  }
  var infoQ = [], infoRun = 0, infoTimer = 0;
  function queueInfo(t) {   // procura capa e trecho das músicas da lista, 3 por vez e em segundo plano (o Deezer recusa rajadas)
    if (!t || !S) return; var k = tkey(t);
    if (S.info[k] || S.asked[k]) return; S.asked[k] = 1; infoQ.push({ t: t, k: k, me: S }); pumpInfo();
  }
  function pumpInfo() {
    while (infoRun < 3 && infoQ.length) {
      (function (j) {
        if (j.me !== S) return; infoRun++;
        U.fetchInfo(j.t, false, true).then(function (i) {
          if (i && S === j.me) { S.info[j.k] = i; infoCache[j.k] = i; clearTimeout(infoTimer); infoTimer = setTimeout(function () { if (S && S.$) { S.slotSig = ""; S.listSig = ""; refresh(); } }, 250); }
        }).catch(function () { /* fica sem marca */ }).then(function () { infoRun--; pumpInfo(); });
      })(infoQ.shift());
    }
  }

  /* ---------- aba Importar: arquivo de música próprio em cada vaga (3º, 2º, 1º e card) e onde cada trecho começa ----------
     Quem não tem arquivo continua com o trecho do Deezer (dá pra importar em só uma vaga). Os arquivos ficam na memória enquanto o site estiver aberto. */
  var IP = { ac: null, node: null, timer: 0, tok: 0, raf: 0, row: null };
  var IP_PREV = 5;   // a prévia ao escolher o ponto toca só 5 s: o bastante pra ver se é o momento certo
  var IP_WAIT = 350;   // soltou a janela: espera isso e toca do ponto escolhido (se mexer de novo, recomeça)
  function fmtT(t) {
    t = Math.max(0, Math.round(t * 10) / 10); var m = Math.floor(t / 60), s = t - m * 60;
    return m + ":" + (s < 10 ? "0" : "") + (Math.abs(s - Math.round(s)) < 0.05 ? String(Math.round(s)) : s.toFixed(1));
  }
  function parseT(v) {
    v = String(v || "").trim().replace(",", "."); var m = /^(\d+):(\d{1,2}(?:\.\d+)?)$/.exec(v);
    if (m) return +m[1] * 60 + +m[2];
    return /^\d+(?:\.\d+)?$/.test(v) ? +v : NaN;
  }
  function impAt(i) { var n = nOpen(); return i < n ? (S.artists[artAt(i)].imp || null) : (S.impCard || null); }   // i = cena (0, 1, 2 = 3º, 2º, 1º; nOpen() = card)
  function joinOn() { var a = S.artists[0]; return !!(a && a.imp && !S.set.openMute); }   // o 1º sempre segue direto no card (vale com o arquivo do 1º e a Intro com som)
  function impWinLen(i) {   // quantos segundos da música a vaga usa no vídeo
    var n = nOpen();
    if (i === n) return S.set.openMute ? plan().total : S.set.cardSec;
    return S.set.sec + (i === n - 1 && joinOn() ? S.set.cardSec : 0);
  }
  function setImp(i, imp) {
    if (i < nOpen()) { var a = S.artists[artAt(i)]; a.imp = imp || null; if (imp) KEEP.imp[a.name] = imp; else delete KEEP.imp[a.name]; }
    S.impSig = ""; S.slotSig = "";
  }
  function impUnlock() {   // o celular só libera o som dentro de um toque
    var AC = root.AudioContext || root.webkitAudioContext; if (!AC) return;
    try { if (!IP.ac) IP.ac = new AC(); if (IP.ac.state === "suspended") IP.ac.resume(); } catch (e) { /* segue sem prévia */ }
  }
  function impStop() {
    clearTimeout(IP.timer); IP.tok++; cancelAnimationFrame(IP.raf);
    try { if (IP.node) { IP.node.onended = null; IP.node.stop(); } } catch (e) { /* já parou */ }
    IP.node = null;
    try { if (IP.row && IP.row.head) IP.row.head.style.display = "none"; } catch (e2) { /* ok */ }
    if (S && S.$ && S.$.impPlays) S.$.impPlays.forEach(function (b) { b.textContent = "Ouvir"; });
  }
  function impStart(r, v) {   // começo do trecho (limitado pra o trecho inteiro caber dentro do arquivo)
    var imp = r.imp, tot = imp.buf.duration, len = Math.min(r.len, tot);
    imp.start = clamp(Math.round(v * 10) / 10, 0, Math.max(0, Math.floor((tot - len) * 10) / 10));
    impSync(r);
  }
  function impSync(r) {
    var imp = r.imp, tot = imp.buf.duration, len = Math.min(r.len, tot);
    r.win.style.left = (imp.start / tot * 100) + "%"; r.win.style.width = (len / tot * 100) + "%";
    r.read.textContent = fmtT(imp.start) + " → " + fmtT(imp.start + len) + "  ·  " + Math.round(len) + " s  ·  de " + fmtT(tot) + (len < r.len - 0.5 ? "  ·  arquivo mais curto que o trecho" : "");
    if (document.activeElement !== r.time) r.time.value = fmtT(imp.start);
  }
  function impDraw(r) {
    var c = r.wave, x = c.getContext("2d"), pk = r.imp.peaks, bw = c.width / pk.length;
    x.clearRect(0, 0, c.width, c.height); x.fillStyle = "rgba(255,255,255,.4)";
    pk.forEach(function (v, i) { var h = Math.max(2, v * (c.height - 14)); x.fillRect(i * bw + 0.5, (c.height - h) / 2, Math.max(1, bw - 1), h); });
  }
  function impPlaySoon(r) { if (!S || S.running || S.tab !== "import") return; impStop(); IP.timer = setTimeout(function () { impPlay(r); }, IP_WAIT); }
  async function impPlay(r) {
    var me = S; if (!me || me.running || me.tab !== "import" || !r.imp) return;
    if (me.muted) { setStatus("O som está desligado (botão Som). Ligue pra ouvir a prévia.", true); return; }
    var tok = ++IP.tok; impUnlock(); var ac = IP.ac; if (!ac) return;
    try { if (ac.state === "suspended") await ac.resume(); } catch (e) { /* segue */ }
    if (S !== me || tok !== IP.tok) return;
    var imp = r.imp, buf = imp.buf, len = Math.min(IP_PREV, r.len, buf.duration - imp.start); if (len < 0.2) return;
    var node = ac.createBufferSource(), g = ac.createGain(), t0 = ac.currentTime + 0.02;
    node.buffer = buf; node.connect(g); g.connect(ac.destination);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(1, t0 + 0.12);   // entrada e saída suaves (sem estalo)
    g.gain.setValueAtTime(1, t0 + Math.max(0.13, len - 0.25)); g.gain.linearRampToValueAtTime(0, t0 + len);
    IP.node = node; IP.row = r;
    node.onended = function () { if (IP.node === node) { IP.node = null; cancelAnimationFrame(IP.raf); r.head.style.display = "none"; if (r.play) r.play.textContent = "Ouvir"; } };
    node.start(t0, imp.start, len);
    r.head.style.display = "block"; if (r.play) r.play.textContent = "Parar";
    (function tick() {
      if (IP.node !== node || !S || S !== me) return;
      r.head.style.left = ((imp.start + Math.max(0, ac.currentTime - t0)) / buf.duration * 100) + "%";
      IP.raf = requestAnimationFrame(tick);
    })();
  }
  async function impLoad(i, f) {
    var me = S, AC = root.AudioContext || root.webkitAudioContext;
    if (!f || !me || me.running) return;
    if (!AC) { setStatus("Este navegador não abre arquivos de áudio.", true); return; }
    impStop(); setStatus("Lendo “" + f.name + "”…");
    var ac = new AC();
    try {
      var buf = await ac.decodeAudioData(await f.arrayBuffer());
      if (S !== me) return;
      var ch = buf.getChannelData(0), N = 300, step = Math.max(1, Math.floor(ch.length / N)), pk = [], mx = 0, k, j;
      for (k = 0; k < N; k++) {
        var m = 0, a1 = Math.min(ch.length, k * step + step);
        for (j = k * step; j < a1; j += 8) { var v = Math.abs(ch[j]); if (v > m) m = v; }
        pk.push(m); if (m > mx) mx = m;
      }
      setImp(i, { name: f.name.replace(/\.[^.]+$/, ""), buf: buf, peaks: pk.map(function (v) { return mx ? v / mx : 0; }), start: 0 });
      setStatus("Música carregada (" + mmss(buf.duration) + "). Arraste a janela pra escolher onde começa.");
      refresh();
      var row = (S.$.impRows || []).filter(function (r) { return r.i === i; })[0]; if (row && row.imp) impPlaySoon(row);
    } catch (e) { if (S === me) setStatus("Não consegui abrir esse arquivo de áudio.", true); }
    finally { try { ac.close(); } catch (e3) { /* ok */ } }
  }
  function impRow(i) {
    var n = nOpen(), card = i === n, ar = card ? null : S.artists[artAt(i)], imp = impAt(i), busy = !!S.running, r = { i: i, imp: imp, len: impWinLen(i) };
    var box = el("div", { class: "hca-imp" + (card ? "" : " hca-s" + artAt(i)) });
    if (card) box.style.setProperty("--c", "#ffffff");
    box.appendChild(el("div", { class: "hca-ih" }, [el("span", { class: "hca-sb", text: card ? "CARD" : rankTxt(ar) }), el("b", { text: card ? "Música do card" : ar.name }), imp ? el("span", { class: "hca-vb ok", text: "ARQUIVO" }) : null]));
    r.box = box;
    var file = el("input", { type: "file", accept: "audio/*", style: "display:none" });
    file.addEventListener("change", function () { var f = file.files && file.files[0]; file.value = ""; if (f) impLoad(i, f); });
    var pick = el("button", { class: "hcs-opt", type: "button", text: imp ? "Trocar a música" : "Inserir música", onclick: function () { impUnlock(); file.click(); } });
    var btns = [pick, file];
    if (imp) {
      r.play = el("button", { class: "hcs-opt", type: "button", text: "Ouvir", title: "Ouvir 5 s a partir do ponto escolhido", onclick: function () { if (IP.node && IP.row === r) { impStop(); } else { impUnlock(); impStop(); impPlay(r); } } });
      var rm = el("button", { class: "hcs-opt", type: "button", text: "Tirar", title: "Tirar o arquivo (volta pro trecho do Deezer)", onclick: function () { impStop(); setImp(i, null); refresh(); } });
      btns = [pick, r.play, rm, file]; rm.disabled = busy; r.play.disabled = busy;
      S.$.impPlays.push(r.play);
    }
    pick.disabled = busy;
    box.appendChild(el("div", { class: "hca-ib" }, btns));
    if (!imp) { box.appendChild(el("div", { class: "hca-hint", text: "Sem arquivo: usa o trecho do Deezer." })); }
    else {
      r.wave = el("canvas", { class: "hcs-wave", width: "480", height: "96" });
      r.win = el("div", { class: "hcs-win" }); r.head = el("div", { class: "hcs-head" });
      r.trim = el("div", { class: "hcs-trim" }, [r.wave, r.win, r.head]);
      r.read = el("div", { class: "hcs-read" });
      r.time = el("input", { class: "hca-time", type: "text", inputmode: "decimal", autocomplete: "off", "aria-label": "Onde o trecho começa (minutos:segundos)", title: "Onde o trecho começa (min:seg)" });
      r.time.addEventListener("change", function () { var v = parseT(r.time.value); if (isNaN(v)) { impSync(r); return; } impStart(r, v); impPlaySoon(r); });
      r.time.addEventListener("keydown", function (e) { if (e.key === "Enter") r.time.blur(); });
      r.time.disabled = busy;
      box.appendChild(el("div", { class: "hca-lbs", text: imp.name }));
      box.appendChild(r.trim); box.appendChild(r.read);
      box.appendChild(el("div", { class: "hca-trow" }, [el("span", { text: "Começa em" }), r.time]));
      impDraw(r); impSync(r);
      var drag = null;
      r.win.addEventListener("pointerdown", function (e) {
        if (S.running) return; impUnlock(); impStop();
        drag = { x: e.clientX, w: r.trim.clientWidth || 200, start: imp.start };
        try { r.win.setPointerCapture(e.pointerId); } catch (x) { /* ok */ }
        e.preventDefault();
      });
      r.win.addEventListener("pointermove", function (e) { if (!drag) return; impStart(r, drag.start + (e.clientX - drag.x) / drag.w * imp.buf.duration); impPlaySoon(r); });
      function end() { if (drag) impPlaySoon(r); drag = null; }
      r.win.addEventListener("pointerup", end); r.win.addEventListener("pointercancel", end);
      r.trim.addEventListener("pointerdown", function (e) {   // tocar na barra leva a janela pra lá
        if (S.running || e.target === r.win) return; impUnlock();
        var rc = r.trim.getBoundingClientRect(); impStart(r, (e.clientX - rc.left) / (rc.width || 1) * imp.buf.duration - Math.min(r.len, imp.buf.duration) / 2); impPlaySoon(r);
      });
    }
    ["dragenter", "dragover"].forEach(function (ev) { box.addEventListener(ev, function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") >= 0) { e.preventDefault(); box.classList.add("over"); } }); });
    box.addEventListener("dragleave", function () { box.classList.remove("over"); });
    box.addEventListener("drop", function (e) {
      box.classList.remove("over"); var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (!f) return;
      e.preventDefault(); impUnlock(); impLoad(i, f);
    });
    return r;
  }
  function renderImport() {
    var $ = S.$, n = nOpen(), i, busy = !!S.running, parts = [];
    $.impIntro.textContent = S.set.openMute ? "A Intro está sem som: as músicas do 3º, 2º e 1º não tocam (só a do card, desde a primeira foto)." : "";
    for (i = 0; i < n; i++) { var im = impAt(i); parts.push((i < n ? S.artists[artAt(i)].name : "card") + ":" + (im ? im.name + "/" + im.buf.duration.toFixed(2) : "-") + ":" + impWinLen(i)); }
    var sig = parts.join("|") + "|" + (joinOn() ? 1 : 0) + (S.set.openMute ? 1 : 0) + (busy ? 1 : 0) + "|0";
    if (sig === S.impSig) return; S.impSig = sig; impStop();
    $.impBox.innerHTML = ""; $.impRows = []; $.impPlays = [];
    for (i = 0; i < n; i++) { var r = impRow(i); $.impRows.push(r); $.impBox.appendChild(r.box); }
  }
  function setSlotTrack(i, t) {
    if (!S || S.running) return;
    if (i < nOpen()) {
      var si = artAt(i), nt = U.normName(t.artist);
      if (nt && !U.sameArtist(nt, U.normName(S.artists[si].name))) {   // música de outra banda: a vaga passa a ser dessa banda (só as fotos da seleção mudam; o card não é afetado)
        var oj = -1; S.artists.forEach(function (x, k) { if (k !== si && k < nOpen() && U.sameArtist(nt, U.normName(x.name))) oj = k; });
        if (oj >= 0) { var tmp = S.artists[oj]; S.artists[oj] = S.artists[si]; S.artists[si] = tmp; }   // a banda já estava em outra vaga: as duas trocam de lugar
        else { var na0 = mkArtist(t.artist); S.artists[si] = na0; loadPhotos(na0, false); loadAlbums(na0); }
      }
      S.artists[si].track = t; KEEP.art[S.artists[si].name] = t; keepSlots(); S.photoSig = "";
    } else { S.songSel = t; S.pickedSong = null; KEEP.card = t; }
    S.slotSig = ""; S.listSig = ""; askInfo(t); refresh(); scheduleRender();
  }
  /* Dado: sorteia 3 artistas novos entre os mais ouvidos do mês, sempre diferentes dos que estão nas vagas agora, em ordem aleatória.
     Só roda quando a pessoa clica nele: trocar um artista na mão nunca mexe no dado (e escolher um que já aparece em outra vaga só troca os dois de lugar). */
  var DICE_POOL = 12;
  var DICE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><circle cx="8.5" cy="8.5" r="1.1" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1.1" fill="currentColor"/><circle cx="12" cy="12" r="1.1" fill="currentColor"/><circle cx="8.5" cy="15.5" r="1.1" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.1" fill="currentColor"/></svg>';
  function shuf(arr) { for (var i = arr.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = arr[i]; arr[i] = arr[j]; arr[j] = t; } return arr; }
  function rollDice() {
    if (!S || S.running) return;
    var n = nOpen(), top = (S.allArtists || []).slice(0, DICE_POOL), cur = S.artists.slice(0, n).map(function (a) { return U.normName(a.name); });
    var isCur = function (e) { var ne = U.normName(e.name); return cur.some(function (c) { return U.sameArtist(c, ne); }); };
    var pick = shuf(top.filter(function (e) { return !isCur(e); })).slice(0, n);
    if (pick.length < n) pick = pick.concat(shuf(top.filter(isCur)).slice(0, n - pick.length));   // poucos artistas no mês: completa com os que já estavam
    if (pick.length < n) return;
    shuf(pick);
    var old = S.artists.slice();
    S.artists = pick.map(function (e) {
      var ne = U.normName(e.name), ex = old.filter(function (x) { return U.sameArtist(U.normName(x.name), ne); })[0];
      if (ex) return ex;
      var na = mkArtist(e.name, e.count); if (KEEP && KEEP.art && KEEP.art[na.name]) na.track = KEEP.art[na.name];
      loadPhotos(na, false); loadAlbums(na); askInfo(na.track); return na;
    }).concat(old.slice(n));
    S.rollSeed = Math.random() * 1000; S.rollSeqC = null; S.poolSig = "";
    keepSlots(); S.slotSig = ""; S.listSig = ""; S.photoSig = ""; S.impSig = "";
    if ($ref()) { $ref().dice.classList.remove("go"); void $ref().dice.offsetWidth; $ref().dice.classList.add("go"); }
    refresh(); scheduleRender();
  }
  function $ref() { return S && S.$; }
  function moveSlot(i, d) {   // troca de lugar duas cenas da abertura: o artista (com música e fotos) vai junto; as cores ficam nas vagas
    if (!S || S.running) return; var a = artAt(i), b = artAt(i + d); if (b < 0 || b >= nOpen()) return;
    var tmp = S.artists[a]; S.artists[a] = S.artists[b]; S.artists[b] = tmp; keepSlots();
    S.slotSig = ""; S.listSig = ""; S.photoSig = ""; refresh(); showScene(i + d); scheduleRender();
  }
  function renderSlots() {
    var $ = S.$, n = nOpen(), cur = curIdx(), i, keys = [];
    for (i = 0; i <= n; i++) { var t = slotTrack(i); keys.push((t ? tkey(t) + (S.info[tkey(t)] && S.info[tkey(t)].cover ? "c" : "") : "-") + (impAt(i) ? "*" : "")); }
    var sig = cur + "|" + keys.join("§") + "|" + S.artists.map(function (a) { return a.name; }).join("§") + "|" + (S.pvN || 0);
    if (sig === S.slotSig) return; S.slotSig = sig;
    $.slots.innerHTML = "";
    var mk = function (idx) {
      var t = slotTrack(idx), card = idx === n, ar = slotArtist(idx), inf = t ? (S.info[tkey(t)] || {}) : {};
      askInfo(t);
      var btn = el("button", { class: "hca-slot hca-s" + (card ? "c" : artAt(idx)) + (idx === cur ? " on" : ""), type: "button", title: card ? "Música do card" : "Música de " + ar.name, onclick: function () { if (!S.running) showScene(idx); } }, [
        el("span", { class: "hca-sb", text: card ? "CARD" : rankTxt(ar) }),
        thumb(t ? (U.caaUrl(t) || inf.cover) : "", t ? (t.name || "?").charAt(0).toUpperCase() : "♪"),
        el("span", { class: "t" }, [el("b", { text: t ? t.name : "Sem música" }), el("i", { text: card ? (t ? t.artist : "") : ar.name })]),
        impAt(idx) ? vbEl("ok", "Esta vaga toca o arquivo importado: " + impAt(idx).name, "ARQUIVO") : (t ? pvBadge(tkey(t)) : null)
      ]);
      if (card || n < 2) return btn;
      var mv = function (d) { var m = el("button", { type: "button", class: "hca-mv", text: d < 0 ? "▲" : "▼", title: d < 0 ? "Subir na ordem da abertura" : "Descer na ordem da abertura", onclick: function () { moveSlot(idx, d); } }); m.disabled = !!S.running || idx + d < 0 || idx + d >= n; return m; };
      return el("div", { class: "hca-srow" }, [btn, el("div", { class: "hca-mvs" }, [mv(-1), mv(1)])]);
    };
    for (i = 0; i <= n; i++) $.slots.appendChild(mk(i));
  }
  function renderList() {
    var $ = S.$, box = $.list, ci = curIdx(), ar = slotArtist(ci), sel = slotTrack(ci), key = sel ? tkey(sel) : "";
    var sig = [ci, key, ar ? ar.name : "", sel ? sel.count : "", S.mtracks.length, S.o.tracks.length, S.pvN || 0].join("|");
    if (sig === S.listSig) return; S.listSig = sig;
    var keep = box.scrollTop; box.innerHTML = "";
    var own = [], seen = {};   // nas vagas dos artistas a lista é livre (qualquer banda); as músicas do artista da vaga vêm primeiro
    if (ar) (S.mtracks || []).concat(S.o.tracks || []).forEach(function (t) { var k = tkey(t); if (!seen[k] && U.sameArtist(U.normName(t.artist), U.normName(ar.name))) { seen[k] = 1; own.push(t); } });
    var groups = ar ? [["Músicas de " + ar.name, own.slice(0, 10)], [monthTitle(), S.mtracks || []], ["De todos os tempos", S.o.tracks || []]] : [[monthTitle(), S.mtracks || []], ["De todos os tempos", S.o.tracks || []]];
    var inList = groups.some(function (g) { return g[1].slice(0, LIST_MAX).some(function (t) { return tkey(t) === key; }); });
    if (sel && !inList) { var pi = S.info[key] || {}; box.appendChild(listItem(U.caaUrl(sel) || pi.cover, (sel.name || "?").charAt(0).toUpperCase(), sel.name, sel.artist + " · buscada", sel.count, true, function () {}, key)); }
    var any = false;
    groups.forEach(function (g) {
      if (!g[1].length) return; any = true;
      box.appendChild(el("div", { class: "hcs-sec", text: g[0] }));
      g[1].slice(0, LIST_MAX).forEach(function (t) {
        var inf = S.info[tkey(t)] || {}; queueInfo(t);
        box.appendChild(listItem(U.caaUrl(t) || inf.cover, (t.name || "?").charAt(0).toUpperCase(), t.name, t.artist, t.count, tkey(t) === key, function () { setSlotTrack(ci, t); }, tkey(t)));
      });
    });
    if (!any) box.appendChild(el("div", { class: "hcs-rmsg", text: "Nenhuma música no histórico salvo. Use a lupa pra buscar." }));
    box.scrollTop = keep;
  }
  var findTimer = null, findTok = 0;
  function toggleSearch() { var $ = S.$, on = !$.find.classList.contains("open"); $.find.classList.toggle("open", on); $.lupa.classList.toggle("on", on); if (on) $.find.focus(); else closeSearch(); }
  function closeSearch() {
    if (!S || !S.$) return; var $ = S.$; findTok++; clearTimeout(findTimer);
    $.find.value = ""; $.find.classList.remove("open"); $.lupa.classList.remove("on"); showResults([], "");
  }
  function onFind() {
    clearTimeout(findTimer); var q = S.$.find.value.trim();
    if (q.length < 2) { findTok++; showResults([], ""); return; }
    findTimer = setTimeout(function () { runFind(q); }, 350);
  }
  async function runFind(q) {
    var tok = ++findTok, me = S; showResults([], "Buscando…");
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
    list.forEach(function (a) { var li = listItem(a.cover, (a.title || "?").charAt(0).toUpperCase(), a.title, a.artist + (a.album ? " · " + a.album : ""), 0, false, function () { pickSong(a); }); li.appendChild(vbEl(a.preview ? "ok" : "no", a.preview ? "O Deezer tem trecho dessa música" : "O Deezer não tem trecho dessa música", a.preview ? "OK" : "sem prévia")); box.appendChild(li); });
    var showing = !!(list.length || msg); box.style.display = showing ? "block" : "none"; S.$.list.style.display = showing ? "none" : "";
  }
  function pickSong(a) {
    if (!S || S.running) return;
    var na = U.normName(a.artist), nt = U.looseTitle(a.title), count = 0, ci = curIdx();
    (S.o.tracks || []).forEach(function (t) { if (U.sameArtist(U.normName(t.artist), na) && U.looseTitle(t.name) === nt) count += t.count; });
    var tr = { artist: a.artist, name: a.title, count: count };
    S.info[tkey(tr)] = { album: a.album || "", cover: a.cover || "", preview: a.preview || "" };
    closeSearch(); setSlotTrack(ci, tr);
  }

  /* fotos de cada artista da abertura: um bloco por posição (o card se edita na aba Card) */
  function phImg(key, u) {   // a mesma <img> (já carregada e decodificada) volta pra galeria quando ela é refeita: não pisca nem baixa de novo
    var c = S.phImgs || (S.phImgs = {}), im = c[key];
    if (!im) { im = el("img", { src: "/img?u=" + enc(u), alt: "", loading: "lazy" }); c[key] = im; }
    return im;
  }
  function renderPhotos() {
    var $ = S.$, sig = S.artists.map(function (a) { return a.name + a.photos.length + a.albums.length + a.sel.join("") + a.loading + Object.keys(a.adj).length; }).join("|") + nOpen() + S.set.tpl;
    if (sig === S.photoSig) return; S.photoSig = sig;
    var box = $.paneFotos, keep = box.scrollTop; box.innerHTML = "";
    var fr = !!FRONT[S.set.tpl], mx = selMax();
    var wrap = el("div", { class: "hca-photos" });
    S.artists.slice(0, nOpen()).reverse().forEach(function (a) {
      var idx = S.artists.indexOf(a);
      var more = el("button", { type: "button", text: "Buscar mais", onclick: function () { more.disabled = true; more.textContent = "Buscando…"; loadPhotos(a, true).then(function () { S.photoSig = ""; refresh(); }); } });
      more.disabled = a.loading || !!S.running;
      var pos = el("button", { type: "button", class: "pos", text: "Posicionar foto", title: "Mexer em cada foto da abertura deste artista: zoom, giro, espelho e onde ela fica", onclick: function () { openPos(idx); } });
      pos.disabled = S.running || !a.sel.length;
      var head = el("div", { class: "hca-bh" }, [el("span", { class: "hca-sb", text: rankTxt(a) }), el("b", { text: a.name }), el("div", { class: "hca-bb" }, [pos, more])]);
      var grid = el("div", { class: "hca-grid" });
      if (a.loading && !a.photos.length) grid.appendChild(el("div", { class: "hca-hint", text: "Procurando fotos…" }));
      else if (!a.photos.length) grid.appendChild(el("div", { class: "hca-hint", text: "Sem fotos pra esse artista. A cena usa só a cor do card." }));
      var alb = {}; a.albums.forEach(function (e) { alb[e.cover] = e.title; });
      a.photos.slice(0, 40 + a.albums.length).forEach(function (u) {
        var sp = a.sel.indexOf(u), b = el("button", { type: "button", class: "hca-ph" + (sp >= 0 ? " on" : "") + (fr && sp >= 0 ? (sp === 0 ? " m1" : sp === 1 ? " m2" : " mx") : "") + (alb[u] ? " alb" : ""), title: alb[u] ? "Álbum: " + alb[u] : "", onclick: function () {
          if (S.running) return;
          if (sp >= 0) { if (a.sel.length > 1) a.sel.splice(sp, 1); }
          else if (fr && a.sel.length >= mx) { setStatus("Esse template usa 2 fotos (meio e fundo). Toque numa foto marcada pra tirar e depois escolha outra.", true); return; }
          else { if (a.sel.length >= mx) a.sel.shift(); a.sel.push(u); }
          lsSet(STORE_SEL + U.norm(a.name), a.sel); S.photoSig = ""; refresh(); showScene(artAt(idx));
        } }, [phImg(a.name + "|" + u, u), el("i", { text: sp >= 0 ? (fr && sp > 1 ? "–" : String(sp + 1)) : "" })]);
        grid.appendChild(b);
      });
      var blk = el("div", { class: "hca-blk hca-s" + idx }, [head, grid]);
      wrap.appendChild(blk);
    });
    box.appendChild(wrap); box.scrollTop = keep;
  }

  /* ---------- Posicionar foto: arrasta, zoom, giro e espelho de cada foto da abertura (mesma dinâmica do mapa) ---------- */
  var PP = null, SW = 640, SH = 440;
  function ppUrls() { var a = PP.a; return FRONT[S.set.tpl] ? frontUrls(a) : a.sel.filter(function (u) { return got(u); }).slice(0, MAX_STRIPS); }
  function ppRbox(g, r) {
    var an = (r || 0) * Math.PI / 180, c = Math.abs(Math.cos(an)), sn = Math.abs(Math.sin(an)), bw = c * g.w + sn * g.h, bh = sn * g.w + c * g.h, mx = g.x + g.w / 2, my = g.y + g.h / 2;
    return { x0: mx - bw / 2, y0: my - bh / 2, x1: mx + bw / 2, y1: my + bh / 2 };
  }
  function ppFit() {   // escala da tela: cabe a faixa e a foto inteira (na posição e no giro de agora)
    var g = adjGeom(PP.ad, PP.tl, PP.n), r0 = ppRbox(g, PP.ad.r), rb = ppRbox(adjGeom({ x: 0, y: 0, s: 1, r: 0 }, PP.tl, PP.n), 0);
    var x0 = Math.min(0, r0.x0, rb.x0), y0 = Math.min(0, r0.y0, rb.y0), x1 = Math.max(PP.tl.w, r0.x1, rb.x1), y1 = Math.max(PP.tl.h, r0.y1, rb.y1);
    PP.f = Math.min(SW * 0.94 / (x1 - x0), SH * 0.94 / (y1 - y0));
    PP.ox = (SW - (x1 - x0) * PP.f) / 2 - x0 * PP.f; PP.oy = (SH - (y1 - y0) * PP.f) / 2 - y0 * PP.f;
  }
  function ppDraw() {
    var c = PP.cv, x = c.getContext("2d"), f = PP.f, tl = PP.tl, ad = PP.ad, g = adjGeom(ad, tl, PP.n);
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, SW, SH); x.fillStyle = "#0e0e10"; x.fillRect(0, 0, SW, SH);
    function photo(al) {
      x.save(); x.globalAlpha = al; x.translate(PP.ox + (g.x + g.w / 2) * f, PP.oy + (g.y + g.h / 2) * f); x.rotate((ad.r || 0) * Math.PI / 180); if (ad.m) x.scale(-1, 1);
      x.drawImage(PP.img, -g.w * f / 2, -g.h * f / 2, g.w * f, g.h * f); x.restore();
    }
    photo(0.3);
    x.save(); x.beginPath(); x.rect(PP.ox, PP.oy, tl.w * f, tl.h * f); x.clip(); x.fillStyle = rgba(S.th.fundo, 1); x.fillRect(PP.ox, PP.oy, tl.w * f, tl.h * f); x.drawImage(blurFill(PP.img, tl.w, tl.h), PP.ox, PP.oy, tl.w * f, tl.h * f); photo(1); x.restore();
    x.strokeStyle = "#fff"; x.lineWidth = 1.5; x.strokeRect(PP.ox, PP.oy, tl.w * f, tl.h * f);
    PP.zr.value = ad.s; PP.zv.textContent = ad.s.toFixed(2).replace(".", ",") + "×"; PP.rr.value = ad.r || 0; PP.rv.textContent = (Math.round((ad.r || 0) * 10) / 10).toString().replace(".", ",") + "°";
    PP.mir.style.background = ad.m ? "var(--hcs-a)" : ""; PP.mir.style.color = ad.m ? "#111" : "";
  }
  function ppChange() {   // a posição vale na hora na prévia da cena (ao lado) e no vídeo; só vai pro navegador ao salvar
    PP.a.adj[adjKey(PP.url)] = { x: Math.round(PP.ad.x * 10) / 10, y: Math.round(PP.ad.y * 10) / 10, s: Math.round(PP.ad.s * 100) / 100, r: Math.round((PP.ad.r || 0) * 10) / 10, m: PP.ad.m ? 1 : 0 };
    ppDraw(); ppLive();
  }
  function ppLive() {
    if (PP.raf) return;
    PP.raf = requestAnimationFrame(function () {
      if (!PP) return; PP.raf = 0;
      var pl = plan(), seg = pl.segs[artAt(PP.ai)], cx = PP.pv.getContext("2d");
      renderAt(cx, seg.start + Math.max(WIPE + 0.6, seg.dur * 0.8), pl);
    });
  }
  function ppClamp(v) { return Math.max(-200, Math.min(200, v)); }
  function ppZoomAt(ns, cx, cy) {   // muda o zoom mantendo fixo o ponto (cx, cy) da foto, em coordenadas da faixa
    ns = Math.max(0.2, Math.min(4, ns));
    var ad = PP.ad, g = adjGeom(ad, PP.tl, PP.n), ra = (ad.r || 0) * Math.PI / 180, co = Math.cos(ra), si = Math.sin(ra);
    var dx = cx - (g.x + g.w / 2), dy = cy - (g.y + g.h / 2), q = ns / ad.s, ux = (dx * co + dy * si) * q, uy = (-dx * si + dy * co) * q;
    var nd = { x: ad.x, y: ad.y, s: ns, r: ad.r || 0, m: ad.m ? 1 : 0 }, g2 = adjGeom(nd, PP.tl, PP.n);
    var nx = cx - (ux * co - uy * si) - g2.w / 2, ny = cy - (ux * si + uy * co) - g2.h / 2;
    nd.x = ppClamp((nx + g2.mx) / g2.rx * 100); nd.y = ppClamp((ny + g2.my) / g2.ry * 100);
    PP.ad = nd; ppChange();
  }
  function ppLoad(j) {   // carrega a j-ésima foto escolhida do artista
    var urls = ppUrls(), n = urls.length; j = clamp(j, 0, n - 1);
    var u = urls[j], img = got(u);
    PP.j = j; PP.url = u; PP.img = img; PP.n = { w: img.width, h: img.height }; PP.tl = tileGeom(n);
    var cur = PP.a.adj[adjKey(u)];
    PP.ad = cur ? { x: cur.x, y: cur.y, s: cur.s, r: cur.r || 0, m: cur.m ? 1 : 0 } : (FRONT[S.set.tpl] ? autoAdj(PP.tl, PP.n, 0.5, 0.5, 1) : (S.set.tpl === "classicC" ? autoAdj(PP.tl, PP.n, 0.5, 0.5, 1.04) : autoAdj(PP.tl, PP.n, j % 2 ? 0.3 : 0.7, 0.35, 1.22)));
    Array.prototype.forEach.call(PP.chips.childNodes, function (b, k) { b.classList.toggle("on", k === j); });
    ppFit(); ppDraw(); ppLive();
  }
  function openPos(ai) {
    if (!S || S.running) return;
    var a = S.artists[ai]; if (!a || !a.sel.length) return;
    closeSearch(); showScene(artAt(ai));
    prepare().then(function () {
      if (!S || PP) return;
      var urls = FRONT[S.set.tpl] ? frontUrls(a) : a.sel.filter(function (u) { return got(u); }).slice(0, MAX_STRIPS);
      if (!urls.length) { setStatus("As fotos ainda estão carregando. Tente de novo em instantes.", true); return; }
      PP = { a: a, ai: ai, snap: JSON.stringify(a.adj), drag: null, raf: 0 };
      var cv = el("canvas", { class: "hca-pstage", width: String(SW), height: String(SH) }); PP.cv = cv;
      PP.chips = el("div", { class: "hca-pph" });
      urls.forEach(function (u, k) { PP.chips.appendChild(el("button", { type: "button", title: "Foto " + (k + 1), onclick: function () { ppLoad(k); } }, [el("img", { src: "/img?u=" + enc(u), alt: "" }), el("i", { text: String(k + 1) })])); });
      PP.zr = el("input", { class: "hca-slider", type: "range", min: "0.2", max: "4", step: "0.01", value: "1", oninput: function () { var g = adjGeom(PP.ad, PP.tl, PP.n); ppZoomAt(+PP.zr.value, g.x + g.w / 2, g.y + g.h / 2); } });
      PP.rr = el("input", { class: "hca-slider", type: "range", min: "-180", max: "180", step: "0.5", value: "0", oninput: function () { PP.ad.r = +PP.rr.value; ppChange(); } });
      PP.zv = el("span"); PP.rv = el("span");
      PP.mir = el("button", { type: "button", text: "⇋", title: "Espelhar a foto", onclick: function () { PP.ad.m = PP.ad.m ? 0 : 1; ppChange(); } });
      function rot90(d) { PP.ad.r = ((Math.round(PP.ad.r + d) + 180) % 360 + 360) % 360 - 180; ppChange(); }
      function whole() { var k1 = Math.min(PP.tl.w / PP.n.w, PP.tl.h / PP.n.h), k2 = Math.max(PP.tl.w / PP.n.w, PP.tl.h / PP.n.h); PP.ad.s = k1 / k2; PP.ad.x = 0; PP.ad.y = 0; ppFit(); ppChange(); }
      function center() { PP.ad = { x: 0, y: 0, s: 1, r: 0, m: 0 }; ppFit(); ppChange(); }
      function reset() { delete PP.a.adj[adjKey(PP.url)]; var j = PP.j; ppLoad(j); }
      var buttons = el("div", { class: "hca-p2" }, [
        el("button", { type: "button", text: "⟲ 90°", onclick: function () { rot90(-90); } }), el("button", { type: "button", text: "⟳ 90°", onclick: function () { rot90(90); } }), PP.mir]);
      var buttons2 = el("div", { class: "hca-p2" }, [
        el("button", { type: "button", text: "Foto inteira", title: "Mostra a foto inteira dentro da faixa", onclick: whole }),
        el("button", { type: "button", text: "Centralizar", title: "Volta posição, zoom e giro ao início", onclick: center }),
        el("button", { type: "button", text: "Padrão", title: "Volta ao enquadramento automático desta foto", onclick: reset })]);
      PP.pv = el("canvas", { class: "hca-pv", width: "150", height: String(Math.round(150 * S.H / W)) });
      var side = el("div", { class: "hca-pside" }, [
        el("div", { class: "hcs-lb", text: "Foto" }), PP.chips,
        el("div", { class: "hca-pc" }, [el("div", { class: "hca-pel" }, [el("span", { text: "Zoom" }), PP.zv]), PP.zr]),
        el("div", { class: "hca-pc" }, [el("div", { class: "hca-pel" }, [el("span", { text: "Giro" }), PP.rv]), PP.rr, buttons]),
        buttons2,
        el("div", { class: "hca-hint", text: "Arraste a foto · roda = zoom · Alt + roda = giro · setas movem" }),
        el("div", { class: "hcs-lb", text: "Como fica a cena" }), PP.pv]);
      var foot = el("div", { class: "hca-pfoot" }, [el("button", { type: "button", text: "Cancelar", onclick: function () { ppClose(false); } }), el("button", { type: "button", class: "main", text: "Salvar", onclick: function () { ppClose(true); } })]);
      var box = el("div", { class: "hca-pbox" }, [el("div", { class: "hca-pt" }, [el("span", { text: "Posicionar foto — " + a.name }), el("button", { type: "button", text: "×", title: "Fechar (Esc)", class: "hcs-x", onclick: function () { ppClose(false); } })]), el("div", { class: "hca-pbody" }, [cv, side]), foot]);
      PP.ov = el("div", { class: "hca-ov", onmousedown: function (e) { if (e.target === PP.ov) ppClose(false); } }, [box]);
      PP.ov.style.setProperty("--hcs-a", "rgb(var(--color-destaque))");
      document.documentElement.appendChild(PP.ov);
      /* arrastar, roda e setas */
      function pt(e) { var r = cv.getBoundingClientRect(), k = SW / r.width; return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k }; }
      cv.addEventListener("pointerdown", function (e) { var p = pt(e); PP.drag = { x: p.x, y: p.y, ax: PP.ad.x, ay: PP.ad.y }; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* ok */ } e.preventDefault(); });
      cv.addEventListener("pointermove", function (e) {
        if (!PP.drag) return; var p = pt(e), g = adjGeom(PP.ad, PP.tl, PP.n);
        PP.ad.x = ppClamp(PP.drag.ax + (p.x - PP.drag.x) / PP.f / (g.rx || 1) * 100); PP.ad.y = ppClamp(PP.drag.ay + (p.y - PP.drag.y) / PP.f / (g.ry || 1) * 100); ppChange();
      });
      function up() { if (PP) PP.drag = null; }
      cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
      cv.addEventListener("wheel", function (e) {
        e.preventDefault();
        if (e.altKey) { PP.ad.r = ((PP.ad.r + (e.deltaY > 0 ? 2 : -2) + 180) % 360 + 360) % 360 - 180; ppChange(); return; }
        var p = pt(e); ppZoomAt(PP.ad.s * (e.deltaY > 0 ? 0.92 : 1.08), (p.x - PP.ox) / PP.f, (p.y - PP.oy) / PP.f);
      }, { passive: false });
      PP.key = function (e) {
        if (!PP) return;
        if (e.key === "Escape") { e.stopPropagation(); ppClose(false); return; }
        var d = e.shiftKey ? 5 : 1, g = adjGeom(PP.ad, PP.tl, PP.n), ok = true;
        if (e.key === "ArrowLeft") PP.ad.x = ppClamp(PP.ad.x - d / (g.rx || 1) * 20); else if (e.key === "ArrowRight") PP.ad.x = ppClamp(PP.ad.x + d / (g.rx || 1) * 20);
        else if (e.key === "ArrowUp") PP.ad.y = ppClamp(PP.ad.y - d / (g.ry || 1) * 20); else if (e.key === "ArrowDown") PP.ad.y = ppClamp(PP.ad.y + d / (g.ry || 1) * 20); else ok = false;
        if (ok) { e.preventDefault(); e.stopPropagation(); ppChange(); }
      };
      document.addEventListener("keydown", PP.key, true);
      ppLoad(clamp(urls.length ? 0 : 0, 0, urls.length - 1));
    });
  }
  function ppClose(save) {
    if (!PP) return;
    var me = PP; PP = null;
    cancelAnimationFrame(me.raf); document.removeEventListener("keydown", me.key, true);
    if (me.ov && me.ov.parentNode) me.ov.parentNode.removeChild(me.ov);
    if (!S) return;
    if (save) lsSet(STORE_ADJ + U.norm(me.a.name), me.a.adj); else me.a.adj = JSON.parse(me.snap);
    S.photoSig = ""; if (S.$) { refresh(); scheduleRender(); }
  }

  function showScene(i) {   // mostra uma cena parada: i = índice da cena (0, 1, 2 = 3º, 2º e 1º artista; o último é o card) ou "card"
    if (!S || S.running) return;
    var pl = plan(); if (i === "card") i = pl.segs.length - 1;
    i = clamp(i, 0, pl.segs.length - 1);
    var seg = pl.segs[i];
    if (curIdx() !== i) closeSearch();
    S.stillT = seg.start + (seg.type === "card" ? 2.4 : Math.max(WIPE + 0.6, seg.dur * 0.8));
    S.slotSig = ""; S.listSig = ""; refresh(); render();
  }

  function refresh() {
    if (!S || !S.$) return;
    var $ = S.$, busy = !!S.running, pl = plan(), cur = curIdx();
    var TAB = ["song", "open", "photos", "sound", "import"];
    $.tabs.forEach(function (b, i) { b.classList.toggle("on", TAB[i] === S.tab); });
    $.paneSong.classList.toggle("on", S.tab === "song"); $.paneOpen.classList.toggle("on", S.tab === "open"); $.paneFotos.classList.toggle("on", S.tab === "photos"); $.paneSound.classList.toggle("on", S.tab === "sound"); $.paneImp.classList.toggle("on", S.tab === "import");
    if (S.tab === "import") renderImport(); else impStop();
    $.fxBtns.forEach(function (b, i) { b.classList.toggle("on", FX_MODES[i][0] === S.set.mode); b.disabled = busy; });
    $.trBtns.forEach(function (b, i) { b.classList.toggle("on", TRANS[i][0] === trKind()); b.disabled = busy; });
    $.trHint.textContent = TRANS.filter(function (m) { return m[0] === trKind(); })[0][2] + "  [módulo v214]";
    $.fxK.value = S.set.fxk; $.fxK.disabled = busy || S.set.mode === "off"; $.fxKW.style.opacity = S.set.mode === "off" ? 0.35 : 1;
    $.fxHint.textContent = FX_MODES.filter(function (m) { return m[0] === S.set.mode; })[0][2] + (S.set.mode === "off" ? "" : " Vale na prévia e no vídeo gravado.");
    var ar = slotArtist(cur);
    $.lb.textContent = ar ? "Música de " + ar.name : "Música do card";
    $.find.placeholder = ar ? "Buscar música de " + ar.name + "…" : "Buscar uma música…";
    renderSlots(); renderList(); renderPhotos();
    try { warmAudio(); } catch (e) { /* só aquece */ }
    $.sec.textContent = S.set.sec + "s"; $.sec.disabled = busy;
    $.tplBtns.forEach(function (b, k) { b.classList.toggle("on", TEMPLATES[k][0] === S.set.tpl); b.disabled = busy; });
    $.tplSz.forEach(function (b, k) { var id = TEMPLATES[k][0]; b.textContent = isSized(id) && id === S.set.tpl ? DSZ[S.set.dsz - 1][0] : ""; });
    if (S.tab === "open") scheduleThumbs();
    var recOn = !!(S.running && S.running.record), prevOn = !!(S.running && !S.running.record);
    $.play.setIcon(prevOn ? IC.stop : IC.play); $.play.setLabel(prevOn ? "Parar" : "Prévia"); $.play.classList.toggle("on", prevOn);
    $.rec.setIcon(recOn ? IC.stop : IC.rec); $.rec.setLabel(recOn ? "Parar" : "Gravar"); $.rec.classList.toggle("on", recOn);
    $.play.disabled = recOn; $.rec.disabled = prevOn;
    $.snd.setIcon(S.muted ? IC.mute : IC.snd); $.snd.setLabel(S.muted ? "Mudo" : "Som"); $.snd.disabled = busy;
    $.sndO.setIcon(S.set.openMute ? IC.mute : IC.snd); $.sndO.setLabel("Intro"); $.sndO.disabled = busy || S.muted;
    $.find.disabled = busy;
  }

  async function frameTo(cv, t) { await prepare(); renderAt(cv.getContext("2d"), t); }   // pra teste: desenha o instante t num canvas
  root.HCAnim = { _frame: frameTo, open: open, close: close, isOpen: function () { return !!S; }, busy: function () { return !!(S && S.running); }, _plan: function () { return S ? plan() : null; } };
})(typeof window !== "undefined" ? window : globalThis);
