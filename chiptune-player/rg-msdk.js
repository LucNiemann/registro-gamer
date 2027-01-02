// Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer
// SPDX-License-Identifier: GPL-3.0-or-later
// Licença GPL 3 com termos adicionais de crédito (seção 7): veja ADDITIONAL-TERMS.md no repositório.
//
// .msdk: música do MegaSampleDK (Mega Drive: 5 FM + canais de amostra ou onda: 5 somados no DAC, até 8 nos
// arquivos antigos, e 3 no PSG), com os canais separados.
// Formato: tools/furnace-fork, doc/7-systems/msdk.md. O FM e o PSG, com as amostras do PSG, viram um VGM na memória (libvgm); os canais do DAC são tocados
// aqui, com a mesma leitura filtrada e a mesma soma em 8 bits do Tracker (genesis.cpp).
// RGMSDK.abrir(bytes) -> M      RGMSDK.vgm(M) -> VGM só com FM e PSG      new RGMSDK.Pcm(M, taxa) -> { render, seek, mudo, ganho }
var RGMSDK = (function () {
  'use strict';
  var Z = 10, N = 256, VOZES = 8, tab = null, VOL = null;
  function prepara() {
    if (tab) return;
    function i0(x) { var r = 1, t = 1; for (var k = 1; k < 30; k++) { t *= (x / (2 * k)) * (x / (2 * k)); r += t; } return r; }
    tab = new Float32Array(Z * N + 2);
    for (var i = 0; i <= Z * N; i++) { var x = i / N, w = x / Z; tab[i] = (i ? Math.sin(Math.PI * x) / (Math.PI * x) : 1) * i0(5 * Math.sqrt(1 - w * w)) / i0(5); }
    VOL = new Float64Array(128); for (i = 1; i < 128; i++) VOL[i] = Math.pow(10, -(127 - i) * 0.75 / 20);
  }
  function eh(b) { return !!b && b.length > 72 && b[0] === 0x4D && b[1] === 0x53 && b[2] === 0x44 && b[3] === 0x4B; }
  function abrir(b) {
    if (!eh(b)) throw new Error('MSDK não reconhecido');
    var v = new DataView(b.buffer, b.byteOffset, b.byteLength), M = {}, i, p, q;
    function u32(o) { return v.getUint32(o, true); }
    if (v.getUint16(4, true) > 2) throw new Error('versão nova do .msdk: atualize o player');
    var fl = v.getUint16(6, true);
    M.laco = !!(fl & 1); M.oito = !!(fl & 2); M.div = fl & 8 ? 288 : fl & 4 ? 432 : 576; M.vozes = fl >> 8 & 15 || VOZES; M.ym = u32(8); M.sn = u32(12); M.hz = u32(16) / 65536; M.tiques = u32(20); M.tLaco = u32(24); M.oLaco = u32(28);
    M.ganhoPcm = v.getFloat32(32, true); M.master = v.getFloat32(36, true); M.volFm = v.getFloat32(40, true); M.volSn = v.getFloat32(44, true);
    p = u32(48); var tx = []; for (i = 0; i < 4; i++) { q = p; while (q < b.length && b[q]) q++; tx.push(new TextDecoder('utf-8').decode(b.subarray(p, q))); p = q + 1; }
    M.titulo = tx[0]; M.autor = tx[1]; M.album = tx[2]; M.notas = tx[3];
    M.sons = []; p = u32(52);
    for (i = 0; i < u32(60); i++) {
      var t = b[p], n = u32(p + 4), s = { onda: t === 1, n: n, laco: !!(b[p + 1] & 1), ini: u32(p + 8), fim: u32(p + 12) }, z = n * (t === 2 ? 2 : 1), d = new Float32Array(n), k; p += 16;
      if (p + z > b.length) throw new Error('MSDK cortado');
      for (k = 0; k < n; k++) d[k] = t === 1 ? b[p + k] - 127.5 : t === 2 ? v.getInt16(p + k * 2, true) / 256 : b[p + k] << 24 >> 24;
      s.d = d; M.sons.push(s); p += z + 3 & ~3;
    }
    // música: escritas dos chips e ordens dos canais de PCM, por tique
    M.W = []; M.P = []; p = u32(56); var w = null, o = null, f = 0;
    while (p < b.length && M.W.length <= M.tiques) {
      var c = b[p++], h = c >> 4, x = c & 15;
      if (c === 0xFF) break;
      if (c === 1) { for (k = b[p++]; k >= 0; k--) { M.W.push(null); M.P.push(null); } continue; }
      if (c === 0) { M.W.push(w); M.P.push(o); w = o = null; continue; }
      if (h === 1) { w = w || []; for (k = 0; k <= x; k++) w.push(2, 0, b[p++]); }
      else if (h === 2 || h === 3) { w = w || []; for (k = 0; k <= x; k++) { w.push(h - 2, b[p], b[p + 1]); p += 2; } }
      else {
        o = o || []; var a = { op: h, c: x };
        if (h === 4 || h === 5) { a.som = v.getUint16(p, true); a.taxa = u32(p + 2); a.vol = b[p + 6]; a.pos = 0; a.tras = 0; p += 7; if (h === 5) { a.pos = u32(p); a.tras = b[p + 4]; p += 5; } }
        else if (h === 6) { a.taxa = u32(p); p += 4; } else if (h === 7) a.vol = b[p++]; else if (h === 9) { a.som = v.getUint16(p, true); p += 2; } else if (h !== 8) throw new Error('MSDK com ordem desconhecida');
        o.push(a);
      }
    }
    M.tiques = M.W.length; if (M.tLaco >= M.tiques) M.laco = false;
    M.durMs = M.tiques / M.hz * 1000; M.introMs = M.laco ? M.tLaco / M.hz * 1000 : 0;
    return M;
  }

  // amostras e ondas no PSG: cada valor vira um dos 16 volumes do canal, e a música inteira sai em "data streams" do VGM, como no
  // Tracker (vgmOps.cpp e sms.cpp). nivel: byte da amostra (0 a 255) -> volume do canal, no volume pedido
  var NIV = null, TRI = null;
  function nivel(b, vol) {
    var v = vol & 15, parte = (vol >> 4) - 1, i;
    if (!NIV) { NIV = [0]; for (i = 1; i < 256; i++) NIV.push(Math.max(0, Math.round(15 + 10 * Math.log10(i / 255)))); }
    if (parte < 0) return Math.max(0, NIV[b] - (15 - v));
    if (!TRI) {   // a amostra dividida nos três canais: das somas possíveis, a mais próxima
      var lv = [0], T = []; for (i = 1; i < 16; i++) lv.push(Math.pow(10, -0.1 * (15 - i)));
      for (i = 0; i < 16; i++) for (var j = 0; j <= i; j++) for (var k = 0; k <= j; k++) T.push([lv[i] + lv[j] + lv[k], i, j, k]);
      T.sort(function (x, y) { return x[0] - y[0]; }); TRI = [];
      for (v = 0; v < 16; v++) { var at = 0, l = []; for (i = 0; i < 256; i++) { var q = v ? 3 * i / 255 * Math.pow(10, -0.1 * (15 - v)) : 0; while (at + 1 < T.length && Math.abs(T[at + 1][0] - q) <= Math.abs(T[at][0] - q)) at++; l.push(T[at]); } TRI.push(l); }
      v = vol & 15;
    }
    return TRI[v][b][parte + 1];
  }
  function Psg(M, o) {
    var banco = [], tam = 0, onde = {}, C = [], eu = this; this.usou = false;
    for (var i = 0; i < 4; i++) C.push({ id: i, on: false, fx: 0 });
    function u32(x) { o.push(x & 255, x >> 8 & 255, x >> 16 & 255, x >>> 24 & 255); }
    function bloco(som, vol) {
      var k = som + ',' + vol, s = M.sons[som]; if (onde[k] != null) return onde[k];
      var n = s.n, d = new Uint8Array(s.onda ? n * 17 : n + 1), j;
      for (j = 0; j < d.length; j++) d[j] = 15 - (j < n || s.onda ? nivel(Math.max(0, Math.min(255, s.onda ? Math.round(s.d[j % n] + 127.5) : Math.round(s.d[j]) + 128)), vol) : 0);
      banco.push(d); onde[k] = tam; tam += d.length; return onde[k];
    }
    function inicio(c) {
      var s = M.sons[c.som], p = Math.floor(c.pos), de = bloco(c.som, c.vol), gira = s.onda || s.laco && p === s.ini, n;
      if (s.onda) { p %= s.n; n = s.n * 16; } else if (s.laco) n = Math.max(1, s.fim - p); else { if (p >= s.n) { c.on = false; return; } n = s.n - p + 1; }
      if (c.fx !== c.taxa) { o.push(0x92, c.id); u32(c.taxa); c.fx = c.taxa; }
      o.push(0x93, c.id); u32(de + p); o.push(gira ? 0x81 : 1); u32(n); c.gira = gira;
    }
    this.ordem = function (a) {
      var c = C[a.c - 8]; if (!c) return; eu.usou = true;
      if (a.op === 4 || a.op === 5) { if (!M.sons[a.som]) return; if (!c.on) o.push(0x94, c.id); c.on = true; c.som = a.som; c.taxa = a.taxa; c.vol = a.vol; c.pos = a.pos; inicio(c); }
      else if (a.op === 8) { if (c.on) o.push(0x94, c.id, 0x50, 0x9F | c.id << 5); c.on = false; }
      else if (!c.on) return;
      else if (a.op === 6) { c.taxa = a.taxa; c.fx = a.taxa; o.push(0x92, c.id); u32(a.taxa); }
      else if (a.op === 7) { c.vol = a.vol; c.muda = true; }
      else if (a.op === 9 && M.sons[a.som]) { c.som = a.som; c.muda = true; }
    };
    this.fimTique = function () { C.forEach(function (c) { if (c.on && c.muda) inicio(c); c.muda = false; }); };
    this.volta = function () { C.forEach(function (c) { if (c.on) { c.fx = 0; c.muda = true; } }); };   // começo do laço: o que está soando é mandado de novo
    this.anda = function (d) {   // d amostras de 44100 Hz
      C.forEach(function (c) {
        if (!c.on) return; var s = M.sons[c.som]; c.pos += c.taxa * d / 44100;
        if (s.onda) c.pos %= s.n; else if (s.laco) { if (c.pos >= s.fim) { c.pos = s.ini + (c.pos - s.ini) % (s.fim - s.ini); if (!c.gira) { var p = c.pos; c.pos = s.ini; inicio(c); c.pos = p; } } }
      });
    };
    // o que vai antes da música: o bloco com os volumes e a ligação de cada canal
    this.comeco = function () {
      if (!eu.usou) return new Uint8Array(0);
      var r = new Uint8Array(7 + tam + 40), p = 7, j; r.set([0x67, 0x66, 0x3E, tam & 255, tam >> 8 & 255, tam >> 16 & 255, tam >>> 24]);
      banco.forEach(function (d) { r.set(d, p); p += d.length; });
      for (j = 0; j < 4; j++) { r.set([0x90, j, 0, 0, 0x90 | j << 5, 0x91, j, 0x3E, 1, 0], p); p += 10; }
      return r;
    };
  }

  // FM e PSG num VGM. Os volumes refazem ao contrário a conta do libvgm, como o exportador de VGM do Tracker (vgmOps.cpp)
  function vgm(M) {
    var o = [], t = 0, i, k, oL = -1, tL = 0, psg = new Psg(M, o);
    function espera(d) { while (d > 0) { if (d === 735) { o.push(0x62); return; } if (d <= 16) { o.push(0x70 | d - 1); return; } var n = Math.min(65535, d); o.push(0x61, n & 255, n >> 8); d -= n; } }
    for (i = 0; i < M.tiques; i++) {
      var a = Math.round(i * 44100 / M.hz); if (a > t) { espera(a - t); psg.anda(a - t); t = a; }
      if (M.laco && i === M.tLaco) { oL = o.length; tL = t; psg.volta(); }
      var w = M.W[i]; if (w) for (k = 0; k < w.length; k += 3) { if (w[k] === 2) o.push(0x50, w[k + 2]); else o.push(0x52 + w[k], w[k + 1], w[k + 2]); }
      var q = M.P[i]; if (q) for (k = 0; k < q.length; k++) if (q[k].c > 7) psg.ordem(q[k]);
      psg.fimTique();
    }
    a = Math.round(M.tiques * 44100 / M.hz); espera(a - t); t = a; o.push(0x66);
    var ant = psg.comeco(); if (ant.length) { var junto = new Uint8Array(ant.length + o.length); junto.set(ant); junto.set(o, ant.length); o = junto; if (oL >= 0) oL += ant.length; }
    var cv = [[2, Math.floor(M.volFm * 256 * 1.6)]]; if (M.sn) cv.push([0, Math.floor(M.volSn * 256 * 1.6 / 0.68)]);
    var est = Math.floor(256 * M.volFm * 1.6) + (M.sn ? Math.floor(128 * M.volSn * 1.6 / 0.68) : 0), norm = 1;
    if (est > 0 && est <= 0x180) while (est <= 0x180) { norm *= 2; est *= 2; } else while (est > 0x300) { norm *= 0.5; est >>= 1; }
    var cal = Math.max(-63, Math.min(192, Math.round(32 * Math.log2(Math.max(0.01, M.master) * 1.25 / norm))));
    function u16(s) { for (var j = 0; j < s.length; j++) g.push(s.charCodeAt(j) & 255, s.charCodeAt(j) >> 8); g.push(0, 0); }
    var g = []; [M.titulo, '', M.album, '', 'Sega Mega Drive / Genesis', '', M.autor, '', '', '', M.notas].forEach(u16);
    var H = 0x100, X = 12 + 1 + cv.length * 4, r = new Uint8Array(H + X + o.length + 12 + g.length), d = new DataView(r.buffer), ic = H + X;
    r.set([0x56, 0x67, 0x6D, 0x20]); d.setUint32(4, r.length - 4, true); d.setUint32(8, 0x171, true); d.setUint32(0x0C, M.sn, true); d.setUint32(0x14, ic + o.length - 0x14, true);
    d.setUint32(0x18, t, true); if (oL >= 0) { d.setUint32(0x1C, ic + oL - 0x1C, true); d.setUint32(0x20, t - tL, true); }
    d.setUint32(0x24, Math.round(M.hz), true); d.setUint16(0x28, 9, true); r[0x2A] = 16; d.setUint32(0x2C, M.ym, true); d.setUint32(0x34, ic - 0x34, true); r[0x7C] = cal & 255;
    d.setUint32(0xBC, H - 0xBC, true);   // cabeçalho extra: só os volumes dos chips
    d.setUint32(H, 12, true); d.setUint32(H + 8, 4, true); r[H + 12] = cv.length;
    cv.forEach(function (c, j) { var q = H + 13 + j * 4; r[q] = c[0]; r[q + 1] = 0; d.setUint16(q + 2, 0x8000 | Math.min(32767, c[1]), true); });
    r.set(o, ic); k = ic + o.length; r.set([0x47, 0x64, 0x33, 0x20, 0, 1, 0, 0], k); d.setUint32(k + 8, g.length, true); r.set(g, k + 12);
    return r;
  }

  function Pcm(M, sr) {
    prepara();
    // Rm: a taxa inteira que o Tracker usa na conta da altura; R: a mesma, com o relógio de verdade do chip
    var Rm = Math.floor(M.ym / M.div), R = Rm * (M.ym / 144) / Math.floor(M.ym / 144), passo = R / sr, V = [], i, cache = {}, eu = this, VOZES = M.vozes;
    var kSaida = Pcm.NIVEL * M.volFm * M.master / 128;   // o DAC no mesmo volume que ele tem no YM2612 do libvgm
    this.mudo = []; this.ganho = []; for (i = 0; i < VOZES; i++) { this.mudo.push(false); this.ganho.push(1); }
    function zera() { V = []; for (var i = 0; i < VOZES; i++) V.push({ s: null, i: 0, v: 0, x: 0, h: 0 }); }
    var amostra = 0, tique = 0, volta = 0, frac = 0, soma = 0;   // próxima amostra do DAC, próximo tique e quantos tiques já passaram em voltas
    // um ponto da amostra, com o filtro (seno cardinal com janela de Kaiser)
    function le(s, pos, fr, ps, tras, deuVolta) {
      var fc = ps > 1 ? 1 / ps : 1, meia = Math.min(4096, Math.floor(Z / fc)), d = s.d, n = s.n, y = 0, pe = 0, e = fc * N, lim = Z * N, gira = s.laco && !tras, tam = s.fim - s.ini;
      for (var k = -meia; k <= meia + 1; k++) {
        var x = Math.abs(k - fr) * e; if (x >= lim) continue;
        var xi = x | 0, h = tab[xi] + (tab[xi + 1] - tab[xi]) * (x - xi), p = pos + k; pe += h;
        if (gira) { if (p >= s.fim) p = s.ini + (p - s.ini) % tam; else if (deuVolta && p < s.ini) p = s.fim - 1 - (s.ini - 1 - p) % tam; }
        if (p < 0 || p >= n) continue;
        y += h * d[tras ? n - 1 - p : p];
      }
      return pe ? y / pe : 0;
    }
    function onda(s, p, larg) {   // média do trecho da onda
      var fim = p + larg, y = 0; while (p < fim - 1e-9) { var q = Math.min(fim, Math.floor(p + 1e-9) + 1); y += (q - p) * s.d[Math.floor(p + 1e-9) % s.n]; p = q; } return y / larg;
    }
    function toca(c, a) {
      c.s = M.sons[a.som] || null; c.taxa = a.taxa; c.v = a.vol; c.p0 = a.pos; c.f0 = 0; c.tras = a.tras; c.i = 0; c.g = null; if (!c.s) return;
      if (!c.s.onda && !c.s.laco && c.taxa > 0) {   // som que se repete igual: a conta é feita uma vez só
        var k = a.som + ',' + a.taxa + ',' + a.pos + ',' + a.tras; if (!cache[k]) { var n = Math.ceil((c.s.n - a.pos) * Rm / a.taxa) + 1; cache[k] = new Float32Array(Math.max(1, Math.min(n, 4e6))).fill(NaN); } c.g = cache[k];
      }
    }
    function ondeEsta(c) { var t = c.f0 + c.i * c.taxa, q = Math.floor(t / Rm); return [c.p0 + q, t - q * Rm]; }
    function ordem(a) {
      var c = V[a.c]; if (!c) return;
      if (a.op === 4 || a.op === 5) toca(c, a);
      else if (a.op === 8) c.s = null;
      else if (!c.s) return;
      else if (a.op === 7) c.v = a.vol;
      else if (a.op === 9) { var s = M.sons[a.som]; if (s) c.s = s; }
      else if (a.op === 6) { var o = ondeEsta(c); c.p0 = o[0]; c.f0 = o[1]; c.i = 0; c.taxa = a.taxa; c.g = null; }
    }
    function tiquesAte(tempo) {   // ordens que valem até este instante (em segundos)
      while ((volta + tique) / M.hz <= tempo + 1e-9) {
        if (tique >= M.tiques) { if (!M.laco) { eu.acabou = true; return; } volta += M.tiques - M.tLaco; tique = M.tLaco; continue; }
        var P = M.P[tique++]; if (P) for (var k = 0; k < P.length; k++) ordem(P[k]);
      }
    }
    function valor(c) {   // -128..127, no volume do canal
      var s = c.s, o, y; if (!s) return 0;
      if (s.onda) { o = c.f0 + c.i * c.taxa; y = onda(s, (c.p0 + o / Rm) % s.n, Math.max(1, c.taxa / Rm)); }
      else {
        if (c.g && c.i < c.g.length && c.g[c.i] === c.g[c.i]) y = c.g[c.i];
        else {
          o = ondeEsta(c); var p = o[0], vt = false;
          if (s.laco && !c.tras) { if (p >= s.fim) { p = s.ini + (p - s.ini) % (s.fim - s.ini); vt = true; } } else if (p >= s.n) { c.s = null; return 0; }
          y = le(s, p, o[1] / Rm, c.taxa / Rm, c.tras, vt); if (c.g && c.i < c.g.length) c.g[c.i] = y;
        }
      }
      c.i++;
      return y * VOL[c.v & 127] * M.ganhoPcm;
    }
    function dac() {   // uma amostra do DAC
      tiquesAte(amostra / R); amostra++; var t = 0;
      for (var i = 0; i < VOZES; i++) { var c = V[i], y = valor(c); if (M.oito) y = Math.round(y); c.h = eu.mudo[i] ? 0 : y * eu.ganho[i]; t += c.h; }
      return Math.max(-128, Math.min(127, Math.round(t)));
    }
    this.acabou = false;
    this.taxa = R;
    this.vozes = VOZES;
    // soma em l e r; "vozes" (se vier): um Float32Array por canal com cada canal separado, na mesma escala
    this.render = function (l, r, n, vozes) {
      for (var j = 0; j < n; j++) {
        frac += passo; var y = soma, k;
        if (frac >= 1) {
          frac -= 1; var f = Math.min(1, frac / passo), novo;   // a troca de valor cai no meio desta saída: média das duas partes
          if (vozes) for (k = 0; k < VOZES; k++) vozes[k][j] = V[k].h * (1 - f);
          novo = dac(); y = soma * (1 - f) + novo * f; soma = novo;
          if (vozes) for (k = 0; k < VOZES; k++) vozes[k][j] = (vozes[k][j] + V[k].h * f) * kSaida;
        } else if (vozes) for (k = 0; k < VOZES; k++) vozes[k][j] = V[k].h * kSaida;
        if (l) { l[j] += y * kSaida; r[j] += y * kSaida; }
      }
    };
    this.seek = function (ms) {   // refaz as ordens desde o começo, andando os canais de um tique ao outro sem calcular som
      zera(); tique = volta = 0; frac = 0; soma = 0; amostra = 0; eu.acabou = false; var alvo = Math.floor(Math.max(0, ms) / 1000 * R);
      while (amostra < alvo) {
        tiquesAte(amostra / R); if (eu.acabou) break;
        var prox = Math.min(alvo, Math.max(amostra + 1, Math.ceil((volta + tique) / M.hz * R))), d = prox - amostra;
        for (var i = 0; i < VOZES; i++) if (V[i].s) { V[i].i += d; if (!V[i].s.onda && !V[i].s.laco && ondeEsta(V[i])[0] >= V[i].s.n) V[i].s = null; }
        amostra = prox;
      }
    };
    zera();
  }
  Pcm.NIVEL = 0.2444;   // medido: o DAC do mesmo projeto em VGM, no libvgm do player
  return { eh: eh, abrir: abrir, vgm: vgm, Pcm: Pcm, VOZES: VOZES, SOBRAM: 2 };   // SOBRAM: os dois últimos canais do YM2612 no libvgm (FM 6 e DAC) não existem aqui: são os de PCM
})();
if (typeof module !== 'undefined' && module.exports) module.exports = RGMSDK; else if (typeof self !== 'undefined') self.RGMSDK = RGMSDK;
