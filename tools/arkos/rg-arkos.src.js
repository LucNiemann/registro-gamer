// Registro Gamer — Arkos Tracker 2 e 3 (.aks) no player: o tocador do ym2149-rs com as mesmas funções dos outros motores (rgx_*)
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
var RGARKOS = function (opts) {
  opts = opts || {}; var L = ArkosLib(), w = opts.locateFile ? opts.locateFile('rg-arkos.wasm') : 'rg-arkos.wasm';
  if (typeof process === 'object' && typeof require === 'function') w = require('fs').readFileSync(__dirname + '/rg-arkos.wasm');
  return L.init({ module_or_path: w }).then(function () {
    var X = L.w(), tam = new Map(), enc = new TextEncoder(), dec = new TextDecoder(), T = 44100, taxa = 44100, pl = null, dados = null, faixa = 0, md = {}, erro = '', aux = 0, inf = 0, vozes = 0, mudo = [];
    var lb = new Float32Array(1024), le = 0, fr = 0, an = 0, at = 0;   // o tocador só faz 44100 Hz: aqui passa para a taxa pedida
    function u8() { return new Uint8Array(X.memory.buffer); }
    function malloc(n) { n = Math.max(1, n); var p = X.__wbindgen_malloc(n, 8) >>> 0; tam.set(p, n); return p; }
    function free(p) { if (tam.has(p)) { X.__wbindgen_free(p, tam.get(p), 8); tam.delete(p); } }
    function texto(s) { var b = enc.encode(s); if (aux) free(aux); aux = malloc(b.length + 1); u8().set(b, aux); u8()[aux + b.length] = 0; return aux; }
    function novo() { if (pl) pl.free(); pl = null; pl = new L.Player(dados); if (pl.subsongCount() > 1) pl.setSubsong(faixa + 1); pl.play(); le = lb.length; fr = 0; an = at = 0; mudo.forEach(function (m, i) { if (m) pl.set_channel_mute(i, true); }); }
    function prox() { if (le >= lb.length) { pl.generateSamplesInto(lb); le = 0; } return lb[le++]; }
    var M = {
      _malloc: malloc, _free: free, UTF8ToString: function (p) { var h = u8(), e = p; while (h[e]) e++; return dec.decode(h.slice(p, e)); },
      lengthBytesUTF8: function (s) { return enc.encode(s).length; }, stringToUTF8: function (s, p, n) { var b = enc.encode(s).subarray(0, n - 1); u8().set(b, p); u8()[p + b.length] = 0; },
      _rgx_clear_files: function () {}, _rgx_add_file: function () {}, _rgx_ended: function () { return 0; }, _rgx_gain: function () {},
      _rgx_open: function (nm, p, n, rate) {
        taxa = rate; dados = u8().slice(p, p + n); faixa = 0; mudo = [];
        try { novo(); md = pl.metadata; md = { t: md.title, a: md.author, f: md.format }; if (md.f !== 'AKS') throw new Error('não é do Arkos Tracker'); for (vozes = 3; vozes < 30; vozes++) { pl.set_channel_mute(vozes, true); if (!pl.is_channel_muted(vozes)) break; pl.set_channel_mute(vozes, false); } } catch (e) { erro = String(e && e.message || e) || 'arquivo inválido'; pl = null; return -1; }
        return 0;
      },
      _rgx_close: function () { if (pl) pl.free(); pl = null; },
      _rgx_tracks: function () { return pl ? pl.subsongCount() : 0; }, _rgx_track: function () { return faixa; }, _rgx_set_track: function (t) { faixa = t; try { novo(); } catch (e) { return -1; } return 0; },
      _rgx_voices: function () { return vozes; }, _rgx_voice_name: function (i) { return texto((vozes > 3 ? 'PSG ' + (1 + (i / 3 | 0)) + ' ' : '') + 'ABC'.charAt(i % 3)); },
      _rgx_mute: function (b) { for (var i = 0; i < vozes; i++) { mudo[i] = !!(b >>> i & 1); if (pl) pl.set_channel_mute(i, mudo[i]); } },
      _rgx_render: function (p, n) {
        var b = new Int16Array(n * 2), d = T / taxa, i, v;
        if (pl) for (i = 0; i < n; i++) { if (taxa === T) v = prox(); else { fr += d; while (fr >= 1) { an = at; at = prox(); fr -= 1; } v = an + (at - an) * fr; } b[i * 2] = b[i * 2 + 1] = Math.max(-32768, Math.min(32767, v * 32767)); }
        new Int16Array(X.memory.buffer, p, n * 2).set(b);
      },
      _rgx_info: function () { if (!inf) inf = malloc(32); var d = pl ? pl.duration_seconds() * 1000 : -1; M.HEAPF64.set([d, 0, d, d > 0 ? 1 : 0], inf >> 3); return inf; },
      _rgx_str: function (k) { return texto(k === 0 ? md.t || '' : k === 1 ? md.a || '' : k === 2 ? 'Arkos Tracker' : k === 3 ? 'AY-3-8910 / YM2149' : k === 4 ? erro : ''); },
      _rgx_seek: function (ms) { novo(); var n = Math.floor(ms * T / 1000 / lb.length); while (n-- > 0) pl.generateSamplesInto(lb); le = lb.length; },
      // importação: a música em VGM, com os registradores de cada PSG a cada quadro (o terceiro PSG vai no SSG de um YM2203)
      vgm: function (sub, seg) {
        return cab(dados).then(function (h) {
          faixa = sub || 0; var n = Math.min(3, Math.ceil(vozes / 3)), hz = h.hz || 50, passo = new Float32Array(1), ev = [], ant = [[], [], []], espera = 0, q, c, r, i, k = Math.round(seg * hz), t = 0, clk = h.clk; while (clk.length < n) clk.push(clk[0] || 1000000);
          // o tocador só mostra os registradores do primeiro PSG: para os outros, a mesma música com os PSGs trocados de lugar
          var P = []; for (c = 0; c < n; c++) { var a = new L.Player(c ? enc.encode(gira(h.xml, c)) : dados); if (a.subsongCount() > 1) a.setSubsong(faixa + 1); a.play(); P.push(a); }
          function esp() { while (espera > 0) { var x = Math.min(65535, espera); ev.push(0x61, x & 255, x >> 8); espera -= x; } }
          for (q = 0; q < k; q++) {
            var z = Math.round((q + 1) * T / hz) - t; if (passo.length !== z) passo = new Float32Array(z); t += z;
            var regs = P.map(function (a) { a.generateSamplesInto(passo); return Array.from(a.get_registers()); });
            for (c = 0; c < n; c++) {
              r = regs[c]; if (c === 1 && clk[1] !== clk[0]) for (i = 0; i < 3; i++) { var pe = Math.min(4095, Math.round((r[i * 2] | r[i * 2 + 1] << 8) * clk[0] / clk[1])); r[i * 2] = pe & 255; r[i * 2 + 1] = pe >> 8; }
              for (i = 0; i < 14; i++) if (ant[c][i] !== r[i]) { esp(); if (c === 2) ev.push(0x55, i, r[i]); else ev.push(0xA0, i | c << 7, r[i]); ant[c][i] = r[i]; }
            }
            espera += z;
          }
          esp(); ev.push(0x66); var o = new Uint8Array(256 + ev.length), dv = new DataView(o.buffer); o.set([0x56, 0x67, 0x6D, 0x20]); dv.setUint32(4, o.length - 4, true); dv.setUint32(8, 0x161, true); dv.setUint32(0x18, t, true); dv.setUint32(0x1C, 256 - 0x1C, true); dv.setUint32(0x20, t, true); dv.setUint32(0x24, hz, true); dv.setUint32(0x34, 256 - 0x34, true);
          dv.setUint32(0x74, (clk[0] | (n > 1 ? 0x40000000 : 0)) >>> 0, true); o[0x78] = 0x10; if (n > 2) dv.setUint32(0x44, clk[2] * 2, true); o.set(ev, 256); P.forEach(function (a) { a.free(); }); return o;
        });
      }
    };
    // relógio de cada PSG e quadros por segundo, do XML (que vem num ZIP ou solto)
    function cab(d) {
      var p; if (d[0] === 80 && d[1] === 75) { var dv = new DataView(d.buffer, d.byteOffset), i = 30 + dv.getUint16(26, true) + dv.getUint16(28, true), m = dv.getUint16(8, true), n = dv.getUint32(18, true); d = d.subarray(i, n ? i + n : d.length); p = m === 8 ? infla(d) : Promise.resolve(d); } else p = Promise.resolve(d);
      return p.then(function (x) { var s = dec.decode(x), clk = [], r = /<(?:\w+:)?(?:psgFrequency|frequencyHz)>\s*(\d+)/g, m, h = /<(?:\w+:)?replayFrequency(?:Hz)?>\s*([\d.]+)/.exec(s); while ((m = r.exec(s))) clk.push(+m[1]); return { clk: clk, hz: h ? +h[1] : 50, xml: s }; });
    }
    function gira(x, c) {
      function roda(t, re, k) { var l = t.match(re), i = 0; if (!l || l.length <= k) return t; return t.replace(re, function () { return l[(i++ + k) % l.length]; }); }
      x = x.replace(/<((?:\w+:)?pattern)>[\s\S]*?<\/\1>/g, function (p) { return roda(p, /<(?:\w+:)?patternCell>[\s\S]*?<\/(?:\w+:)?patternCell>|<trackIndexes>[\s\S]*?<\/trackIndexes>/g, c * 3); });
      return roda(x, /<(?:\w+:)?psgMetadata>[\s\S]*?<\/(?:\w+:)?psgMetadata>|<psg>[\s\S]*?<\/psg>/g, c);
    }
    function infla(d) { var l = [], n = 0, r = new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(); function v() { return r.read().then(function (q) { if (q.done) return; l.push(q.value); n += q.value.length; return v(); }); } return v().catch(function () {}).then(function () { var o = new Uint8Array(n), p = 0; l.forEach(function (x) { o.set(x, p); p += x.length; }); return o; }); }
    Object.defineProperty(M, 'HEAPU8', { get: u8 }); Object.defineProperty(M, 'HEAP16', { get: function () { return new Int16Array(X.memory.buffer); } }); Object.defineProperty(M, 'HEAPF32', { get: function () { return new Float32Array(X.memory.buffer); } }); Object.defineProperty(M, 'HEAPF64', { get: function () { return new Float64Array(X.memory.buffer); } });
    return M;
  });
};
if (typeof module === 'object' && module.exports) module.exports = RGARKOS;
