/* Guarda, por 1 hora, o que a pessoa escolheu (artista/foto do card, faixas, tamanhos, cores, músicas do Animado e da Música).
   Serve pra um recarregar sem querer, ou fechar e abrir de novo, não perder o que já estava no lugar.
   Cada item vale 1 hora depois da última mudança; passou disso, some. As escutas em si não ficam aqui (ver hc-import.js). */
(function () {
  "use strict";
  var PFX = "hatcharts-keep-v1|", TTL = 60 * 60 * 1000;
  function lsKeys() { try { return Object.keys(localStorage); } catch (e) { return []; } }
  function purge() {
    lsKeys().forEach(function (k) {
      if (k.indexOf(PFX) !== 0) return;
      try { var o = JSON.parse(localStorage.getItem(k)); if (!o || !(Date.now() - o.at < TTL)) localStorage.removeItem(k); } catch (e) { localStorage.removeItem(k); }
    });
  }
  function norm(name) { return String(name || "").toLowerCase(); }
  window.HCKeep = {
    TTL: TTL,
    get: function (name) {
      try {
        var k = PFX + norm(name), r = localStorage.getItem(k); if (!r) return null;
        var o = JSON.parse(r);
        if (!o || !(Date.now() - o.at < TTL)) { localStorage.removeItem(k); return null; }
        return o.data;
      } catch (e) { return null; }
    },
    put: function (name, data) { try { localStorage.setItem(PFX + norm(name), JSON.stringify({ at: Date.now(), data: data })); } catch (e) { /* sem espaço: segue sem guardar */ } },
    purge: purge
  };
  purge();
})();
