// Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer
// SPDX-License-Identifier: GPL-3.0-or-later
// Licença GPL 3 com termos adicionais de crédito (seção 7): veja ADDITIONAL-TERMS.md no repositório.
//
// XGM, XGM2 e XGC (música do SGDK, Mega Drive) -> VGM na memória.  Extensões: .xgm, .xgc, .xg2/.xgm2 (XGM2) e .xgz (gzip).
// Formatos e driver do Z80: Stephane Dallongeville (SGDK, licença MIT): bin/xgm.txt, bin/xgm2.txt e src/snd.
// Refaz, quadro a quadro, o que o driver faz no console: escritas no YM2612 e no SN76489, variações (delta) do XGM2, prioridade dos
// samples e a mistura dos canais de PCM no DAC do FM 6 (XGM: 4 a 14 kHz; XGM2: 3 a 13,3 kHz ou 6,65 kHz).
// RGXGM.detect(bytes, extensao) -> '' | 'xgm' | 'xgc' | 'xgm2'      RGXGM.tracks(bytes, ext) -> quantas músicas
// RGXGM.toVgm(bytes, { ext, track }) -> Uint8Array com o VGM
var RGXGM = (function () {
  'use strict';
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u24(b, o) { return b[o] | (b[o + 1] << 8) | (b[o + 2] << 16); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  function tag(b, o, s) { for (var i = 0; i < s.length; i++) if (b[o + i] !== s.charCodeAt(i)) return false; return true; }
  // XGM2 compilado: igual ao .xgm sem os 4 bytes "XGM2"
  function pareceX2(b, o) {
    if (b.length < o + 0x104 || b[o] !== 0x10 || b[o + 1] > 15) return false;
    var f = b[o + 1], n = o + 0x100 + ((f & 2) ? 0x300 : 0) + (u16(b, o + 2) + u16(b, o + 4) + u16(b, o + 6)) * 256;
    return u16(b, o + 4) > 0 && n <= b.length + 512;
  }
  function pareceXgc(b) {
    if (b.length < 0x108 || b[0xFE] > 2 || b[0xFF] > 7) return false;
    var s = u16(b, 0xFC) * 256, m = 0x100 + s; if (m + 8 > b.length) return false;
    var n = u32(b, m); if (n < 4 || m + 4 + n > b.length + 256) return false;
    for (var i = 0; i < 63; i++) { var a = u16(b, i * 4), t = u16(b, i * 4 + 2); if (a !== 0xFFFF && (a + t) * 256 > s) return false; }
    return b[m + 4] > 0;
  }
  function detect(b, ext) {
    if (!b || b.length < 0x108) return '';
    if (tag(b, 0, 'XGM ')) return 'xgm';
    if (tag(b, 0, 'XGM2')) return 'xgm2';
    if (/^(xgc|bin|xgm|xg2|xgm2|xgz)$/i.test(ext || '')) { if (pareceX2(b, 0)) return 'xgm2'; if (pareceXgc(b)) return 'xgc'; }
    return '';
  }

  // ── leitura: cada música vira { pal, amostras: {id: Uint8Array com sinal}, quadros, laco } ──
  // quadro = lista de ações: [porta, reg, valor] (0/1 = YM2612, 2 = SN76489) ou [3, canal, id, prioridade, meia]
  function leAmostras1(b, tab, base) {
    var r = {};
    for (var i = 0; i < 63; i++) { var a = u16(b, tab + i * 4), n = u16(b, tab + i * 4 + 2); if (a === 0xFFFF || !n) continue; var x = b.subarray(base + a * 256, base + (a + n) * 256); if (x.length) r[i + 1] = x; }
    return r;
  }
  function leXgm(b, trk) {
    var S = u16(b, 0x100) * 256, fl = b[0x103], p = 0x104 + S, am = leAmostras1(b, 4, 0x104), t = 0, gd = null;
    for (;;) {
      var n = u32(b, p), q = p + 4; p = q + n; gd = null;
      if ((fl & 2) && tag(b, p, 'Gd3 ')) { var g = 12 + u32(b, p + 8); gd = b.subarray(p, p + g); p += g; }
      if (t++ >= trk || !(fl & 4) || p + 8 > b.length) return { pal: fl & 1, am: am, gd3: gd, m: corre1(b.subarray(q, q + n)) };
    }
  }
  function contaXgm(b) {
    var fl = b[0x103], p = 0x104 + u16(b, 0x100) * 256, t = 0;
    while (p + 5 <= b.length) { var n = u32(b, p); if (n < 1 || p + 4 + n > b.length + 256) break; t++; p += 4 + n; if ((fl & 2) && tag(b, p, 'Gd3 ')) p += 12 + u32(b, p + 8); if (!(fl & 4)) break; }
    return Math.max(1, t);
  }
  function corre1(d) {   // comandos do XGM
    var o = 0, Q = [], q = [], onde = {}, laco = -1, i, n; onde[0] = 0;
    while (o < d.length) {
      var c = d[o], k = c >> 4; onde[o] = Q.length; n = (c & 15) + 1;
      if (c === 0) { Q.push(q); q = []; o++; }
      else if (k === 1) { for (i = 0; i < n; i++) q.push([2, 0, d[o + 1 + i]]); o += 1 + n; }
      else if (k === 2 || k === 3) { for (i = 0; i < n; i++) q.push([k - 2, d[o + 1 + i * 2], d[o + 2 + i * 2]]); o += 1 + 2 * n; }
      else if (k === 4) { for (i = 0; i < n; i++) q.push([0, 0x28, d[o + 1 + i]]); o += 1 + n; }
      else if (k === 5) { q.push([3, c & 3, d[o + 1], c & 12, 0]); o += 2; }
      else if (c === 0x7E) { laco = u24(d, o + 1); break; }
      else break;   // 7F: fim
    }
    if (q.length) { if (laco >= 0 && onde[laco] != null && onde[laco] < Q.length) { Q.resto = q; } else Q.push(q); }
    return { Q: Q, laco: laco >= 0 && onde[laco] != null ? onde[laco] : -1 };
  }
  function leXgc(b) {
    var S = u16(b, 0xFC) * 256, p = 0x100 + S, n = u32(b, p), d = b.subarray(p + 4, p + 4 + n), o = 0, Q = [], q = [], onde = {}, laco = -1, fim = false, i, m;
    while (o < d.length && !fim) {
      var tam = d[o], f = o + tam, pula = false; onde[o] = Q.length; if (!tam) break; o++;
      while (o < f && o < d.length) {
        var c = d[o] >> 1, k = c >> 4; m = (c & 15) + 1;
        if (c === 0x7E) { laco = u24(d, o + 1); fim = true; break; }
        if (c === 0x7F) { fim = true; break; }
        if (c === 0x7D) { pula = true; o++; continue; }   // quadro longo demais: continua no próximo bloco, no mesmo quadro
        if (k === 1) { m = (c & 8) ? (c & 3) + 1 : (c & 7) + 1; for (i = 0; i < m; i++) q.push([2, 0, d[o + 1 + i]]); o += 1 + m; }
        else if (k === 2 || k === 3) { for (i = 0; i < m; i++) q.push([k - 2, d[o + 1 + i * 2], d[o + 2 + i * 2]]); o += 1 + 2 * m; }
        else if (k === 4) { for (i = 0; i < m; i++) q.push([0, 0x28, d[o + 1 + i]]); o += 1 + m; }
        else if (k === 5) { q.push([3, c & 3, d[o + 1], c & 12, 0]); o += 2; }
        else if (k === 6) o += 1 + 2 * m;   // (estado que o driver guarda para pausar a música)
        else { o = f; }
      }
      if (fim) { if (q.length) { if (laco >= 0) Q.resto = q; else Q.push(q); } break; }
      o = f; if (!pula) { Q.push(q); q = []; }
    }
    return { pal: b[0xFF] & 1, am: leAmostras1(b, 0, 0x100), gd3: null, m: alinha(Q, b[0xFF] & 1 ? 2 : 3, laco >= 0 && onde[laco] != null ? onde[laco] : -1) };
  }

  // O .xgc guarda os samples "s" quadros antes da música (3 em NTSC, 2 em PAL), porque o driver leva esse tempo para tocar a memória
  // de PCM, e abre com quadros vazios para caber. Aqui o som sai na hora: junta de novo e tira os quadros vazios do começo.
  function alinha(Q, s, laco) {
    var n = Q.length, R = [], v = 0, i;
    function ehPcm(a) { return a[0] === 3; } function naoPcm(a) { return a[0] !== 3; }
    for (i = 0; i < n; i++) R.push(Q[i].filter(naoPcm).concat(i >= s ? Q[i - s].filter(ehPcm) : []));
    // sample guardado bem no fim: soa já na volta do laço
    for (i = Math.max(0, n - s); i < n; i++) { var x = Q[i].filter(ehPcm); if (!x.length) continue; if (laco >= 0) { var k = laco + (i + s - n); if (k < n) R[k] = R[k].concat(x); } else { while (R.length <= i + s) R.push([]); R[i + s] = R[i + s].concat(x); } }
    while (v < 3 && v < R.length - 1 && !R[v].length && (laco < 0 || laco > v)) v++;
    R = R.slice(v); if (Q.resto) R.resto = Q.resto;
    return { Q: R, laco: laco >= 0 ? laco - v : -1 };
  }

  // ── XGM2 ──
  function abre2(d) {   // descompacta; "de" leva o endereço compactado ao aberto (o ponto de laço vem no compactado)
    var r = [], de = {}, i = 0, k;
    while (i < d.length) {
      de[i] = r.length; var h = d[i++], L = h >> 5, M = h & 31; if (!h) continue;   // (0: fim de quadro)
      // (o xgm2.txt diz que o deslocamento vem antes dos literais; o empacotador grava depois, e negativo)
      for (k = 0; k < L; k++) r.push(d[i++]); if (M > 1) { var s = r.length - (256 - d[i++]); for (k = 0; k < M; k++) r.push(s + k >= 0 ? r[s + k] : 0); }
    }
    return { d: Uint8Array.from(r), de: de };
  }
  function correFM(d, de) {
    var o = 0, Q = [], q = [], onde = {}, laco = -1, i, fr = {}, tl = {}, n;
    function W(p, r, v) { q.push([p, r, v]); if (r >= 0x40 && r < 0x50) tl[p << 8 | r] = v; else if (r >= 0xA0 && r < 0xB0) fr[p << 8 | r] = v; }
    function espera(k) { Q.push(q); q = []; while (--k > 0) Q.push([]); }
    function freq(c, h, l) {   // canal normal ou operador do canal 3 especial
      var p = c >> 2 & 1, x = c & 3;
      if (c & 8) { W(0, 0xAC + x, h & 0x3F); W(0, 0xA8 + x, l); return; }
      if (h & 0x40) W(0, 0x28, x | p << 2); W(p, 0xA4 + x, h & 0x3F); W(p, 0xA0 + x, l); if (h & 0x80) W(0, 0x28, 0xF0 | x | p << 2);
    }
    while (o < d.length) {
      onde[o] = Q.length; var c = d[o++], k = c >> 4, x = c & 15, p = x >> 2 & 1, ch = x & 3, v, b;
      if (k === 0) { if (x === 15) espera(16 + d[o++]); else espera(x + 1); }
      else if (k === 1) q.push([3, ch, d[o++], x & 8, x >> 2 & 1]);
      else if (k === 2) { for (var g = 0; g < 7; g++) for (i = 0; i < 4; i++) W(p, 0x30 + (g << 4) + (i << 2) + ch, d[o++]); W(p, 0xB0 + ch, d[o++]); W(p, 0xB4 + ch, d[o++]); }
      else if (k === 3 || k === 8) { freq(x, d[o], d[o + 1]); o += 2; if (k === 8) espera(1); }
      else if (k === 4) W(0, 0x28, (x & 8 ? 0xF0 : 0) | (x & 7));
      else if (k === 5) { W(0, 0x28, (x & 8 ? 0xF0 : 0) | (x & 7)); W(0, 0x28, (x & 8 ? 0 : 0xF0) | (x & 7)); }
      else if (k === 6 || k === 7) { W(k - 6, 0xB4 + ch, (x >> 2) << 6 | (pan[(k - 6) << 2 | ch] || 0)); }
      else if (k === 9) { v = d[o++]; W(v & 1, 0x40 + x, v >> 1); }
      else if (k === 0xA || k === 0xB) {
        v = d[o++]; var P = (x & 8) ? 0 : p, rh = ((x & 8) ? 0xAC : 0xA4) + ch, a = ((fr[P << 8 | rh] || 0) << 8 | (fr[P << 8 | rh - 4] || 0)) + ((v >> 1) + 1) * (v & 1 ? -1 : 1);
        W(P, rh, a >> 8 & 0x3F); W(P, rh - 4, a & 255); if (k === 0xB) espera(1);
      }
      else if (k === 0xC || k === 0xD) { v = d[o++]; b = (v & 1) << 8 | 0x40 + x; W(v & 1, 0x40 + x, ((tl[b] || 0) + ((v >> 2) + 1) * (v & 2 ? -1 : 1)) & 127); if (k === 0xD) espera(1); }
      else if (k === 0xE) { n = (x & 7) + 1; for (i = 0; i < n; i++) { W(x >> 3, d[o], d[o + 1]); o += 2; } }
      else if (c === 0xF0) { }   // quadro longo: segue no mesmo quadro
      else if (c === 0xF8) W(0, 0x28, d[o++]);
      else if (c === 0xF9) W(0, 0x22, d[o++]);
      else if (c === 0xFA || c === 0xFB) W(0, 0x27, c === 0xFA ? 0x40 : 0);
      else if (c === 0xFC || c === 0xFD) W(0, 0x2B, c === 0xFC ? 0x80 : 0);
      else if (c === 0xFF) { laco = u24(d, o); break; }
      if (k === 2 || k === 0xE) for (i = Math.max(0, q.length - 30); i < q.length; i++) if (q[i][1] >= 0xB4 && q[i][1] < 0xB7 && q[i][0] < 2) pan[q[i][0] << 2 | (q[i][1] & 3)] = q[i][2] & 0x37;
    }
    return fecha(Q, q, laco, onde, de);
  }
  var pan = {};   // AMS/FMS de cada canal (6x/7x só trocam o lado)
  function correPSG(d, de) {
    var o = 0, Q = [], q = [], onde = {}, laco = -1, fr = [0, 0, 0, 0], ev = [15, 15, 15, 15], v, c9;
    function espera(k) { Q.push(q); q = []; while (--k > 0) Q.push([]); }
    function W(v) { q.push([2, 0, v]); }
    function tom(ch) { W(0x80 | ch << 5 | fr[ch] & 15); if (ch < 3) W(fr[ch] >> 4 & 63); }   // (ruído: uma escrita só)
    while (o < d.length) {
      onde[o] = Q.length; var c = d[o++], k = c >> 4, x = c & 15;
      if (k === 0) { if (x === 15) { laco = u24(d, o); break; } if (x === 14) espera(15 + d[o++]); else espera(x + 1); }
      else if (k === 1) { v = d[o++]; W(v); c9 = v >> 5 & 3; fr[c9] = fr[c9] & 0x3F0 | v & 15; if (x & 1) espera(1); }
      else if (k === 2 || k === 3) { c9 = x >> 2; fr[c9] = (x & 3) << 8 | d[o++]; tom(c9); if (k === 3) espera(1); }
      else if (k < 8) { c9 = k - 4; fr[c9] = (fr[c9] + ((x & 3) + 1) * (x & 4 ? -1 : 1)) & 1023; tom(c9); if (x & 8) espera(1); }
      else if (k < 12) { ev[k - 8] = x; W(0x90 | (k - 8) << 5 | x); }
      else { c9 = k - 12; ev[c9] = (ev[c9] + ((x & 3) + 1) * (x & 4 ? -1 : 1)) & 255; W(0x90 | c9 << 5 | Math.min(15, ev[c9])); if (x & 8) espera(1); }
    }
    return fecha(Q, q, laco, onde, de);
  }
  function fecha(Q, q, laco, onde, de) {
    if (laco === 0xFFFFFF) laco = -1;
    if (q.length) { if (laco >= 0) Q.resto = q; else Q.push(q); }   // (o que vem junto do laço toca na volta, sem gastar quadro)
    if (laco >= 0 && de) laco = de[laco] != null ? de[laco] : -1;   // arquivo compactado: o laço aponta para o compactado
    return { Q: Q, laco: laco >= 0 && onde[laco] != null ? onde[laco] : -1 };
  }
  function leXgm2(b, trk) {
    if (tag(b, 0, 'XGM2')) b = b.subarray(4);   // daqui em diante, igual ao compilado
    var f = b[1], S = u16(b, 2) * 256, F = u16(b, 4) * 256, P = u16(b, 6) * 256, mt = f & 2, nT = mt ? 252 : 124, base = mt ? 0x400 : 0x100, am = {}, i;
    for (i = 0; i < nT - 1; i++) { var a = u16(b, 8 + i * 2), z = u16(b, 10 + i * 2); if (a === 0xFFFF || z === 0xFFFF || z <= a) continue; am[i + 1] = b.subarray(base + a * 256, base + z * 256); }
    var f0 = 0, f1 = F, p0 = 0, p1 = P;
    if (mt) {
      var tF = 0x200, tP = 0x300, prox = function (t, a, fim) { var m = fim; for (var j = 0; j < 128; j++) { var y = u16(b, t + j * 2); if (y !== 0xFFFF && y * 256 > a && y * 256 < m) m = y * 256; } return m; };
      f0 = u16(b, tF + trk * 2) * 256; p0 = u16(b, tP + trk * 2) * 256; f1 = prox(tF, f0, F); p1 = prox(tP, p0, P);
    }
    var df = b.subarray(base + S + f0, base + S + f1), dp = b.subarray(base + S + F + p0, base + S + F + p1), rf, rp; pan = {};
    if (f & 8) { var x = abre2(df), y = abre2(dp); rf = correFM(x.d, x.de); rp = correPSG(y.d, y.de); } else { rf = correFM(df); rp = correPSG(dp); }
    // junta os dois; se os laços não têm o mesmo tamanho, vale o do FM e o PSG é repetido por dentro
    var Q = [], nQ = rf.laco >= 0 ? rf.Q.length : Math.max(rf.Q.length, rp.Q.length);
    for (i = 0; i < nQ; i++) { var ip = i; if (ip >= rp.Q.length && rp.laco >= 0) ip = rp.laco + (i - rp.laco) % (rp.Q.length - rp.laco); Q.push((rf.Q[i] || []).concat(rp.Q[ip] || [])); }
    if (rf.laco >= 0 && (rf.Q.resto || rp.Q.resto)) Q.resto = (rf.Q.resto || []).concat(rp.Q.resto || []);
    var gd = null, og = base + S + F + P; if (mt) og += 256 + u16(b, og + trk * 2);
    if ((f & 4) && og + 12 < b.length) gd = tag(b, og, 'Gd3 ') ? b.subarray(og, og + 12 + u32(b, og + 8)) : xd3(b, og + 4);
    return { pal: f & 1, am: am, gd3: gd, v2: 1, m: { Q: Q, laco: rf.laco } };
  }
  function xd3(b, o) {   // XD3: textos ASCII terminados em zero -> GD3
    var t = [], i; for (i = 0; i < 6; i++) { var s = ''; while (o < b.length && b[o]) s += String.fromCharCode(b[o++]); o++; t.push(s); }
    return gd3([t[0], '', t[1], '', 'Sega Mega Drive / Genesis', '', t[2], '', t[3], t[4], t[5]]);
  }
  function gd3(L) {
    var s = L.join('\0') + '\0', r = new Uint8Array(12 + s.length * 2), i; [0x47, 0x64, 0x33, 0x20, 0, 1, 0, 0].forEach(function (v, k) { r[k] = v; });
    var n = s.length * 2; r[8] = n; r[9] = n >> 8; r[10] = n >> 16; for (i = 0; i < s.length; i++) { r[12 + i * 2] = s.charCodeAt(i); r[13 + i * 2] = s.charCodeAt(i) >> 8; } return r;
  }

  // ── escrita do VGM ──
  function monta(M, semPcm) {
    var am = semPcm ? {} : M.am, Q = M.m.Q, laco = M.m.laco, resto = Q.resto || null, spf = M.pal ? 882 : 735, tx = M.v2 ? 13300 : 14000, nC = M.v2 ? 3 : 4;
    var banco = [], bN = 0, ini = {}, id;
    function poe(x) { banco.push(x); bN += x.length; return bN - x.length; }
    for (id in am) { var y = new Uint8Array(am[id].length); for (var i = 0; i < y.length; i++) y[i] = am[id][i] ^ 128; ini[id] = poe(y); }
    var out = [], nO = 0, buf = new Uint8Array(1 << 16), bp = 0;
    function B(v) { if (bp === buf.length) { out.push(buf); buf = new Uint8Array(1 << 16); bp = 0; } buf[bp++] = v & 255; nO++; }
    var C = []; for (i = 0; i < nC; i++) C.push({ id: 0, pos: 0, pr: 0, meia: 0 });
    var t = 0, tE = 0, nPcm = 0, dac = 0, salvo = 0, ptr = -1, mix = null, pend = -1;
    function espera(ate) {   // completa o tempo até "ate" (o 0x8n pendente leva até 15 junto)
      var d = ate - tE; if (pend >= 0) { var k = Math.min(15, d); B(0x80 | k); d -= k; pend = -1; }
      while (d > 0) { if (d === 735) { B(0x62); d = 0; } else if (d === 882) { B(0x63); d = 0; } else if (d <= 16) { B(0x70 | d - 1); d = 0; } else { var n = Math.min(65535, d); B(0x61); B(n); B(n >> 8); d -= n; } }
      tE = ate;
    }
    function ativo() { for (var i = 0; i < nC; i++) if (C[i].id) return true; return false; }
    function dacPara(v) { if (v !== dac) { B(0x52); B(0x2B); B(v); dac = v; } }
    function vai(e) { B(0xE0); B(e); B(e >> 8); B(e >> 16); B(e >> 24); }
    function amostra() {   // uma saída do DAC
      var vivos = 0, um = null, i, c; for (i = 0; i < nC; i++) if (C[i].id) { vivos++; um = C[i]; }
      if (!vivos) return;
      if (vivos === 1) {
        if (mix) { fechaMix(); }
        if (!um.meia || !um.f) { var e = ini[um.id] + um.pos; if (ptr !== e) vai(e); pend = 1; ptr = e + 1; }
      } else {
        if (!mix) { mix = []; vai(0); mix.at = [out.length, bp - 4]; ptr = -1; }
        var s = 0; for (i = 0; i < nC; i++) { c = C[i]; if (!c.id) continue; s += am[c.id][c.pos] << 24 >> 24; s = Math.max(-128, Math.min(127, s)); }   // (o driver satura a cada soma)
        mix.push(s + 128); pend = 1;
      }
      for (i = 0; i < nC; i++) { c = C[i]; if (!c.id) continue; if (c.meia && !c.f) { c.f = 1; continue; } c.f = 0; if (++c.pos >= am[c.id].length) { c.id = 0; c.pr = 0; } }
    }
    function fechaMix() { var e = poe(Uint8Array.from(mix)), a = mix.at; escreve32(a, e); mix = null; ptr = -1; }
    function escreve32(a, v) { for (var k = 0; k < 4; k++) { var bl = a[0], p = a[1] + k; if (p < 0) { bl--; p += 65536; } if (p >= 65536) { bl++; p -= 65536; } (bl < out.length ? out[bl] : buf)[p] = v >> (8 * k) & 255; } }
    function toca(q) {
      for (var i = 0; i < q.length; i++) {
        var a = q[i];
        if (a[0] === 3) {
          var c = C[a[1]]; if (!c || semPcm) continue;
          if (!a[2] || !am[a[2]]) { if (a[3] >= c.pr || !c.id) { c.id = 0; c.pr = 0; } }
          else if (a[3] >= c.pr) { c.id = a[2]; c.pos = 0; c.pr = a[3]; c.meia = a[4]; c.f = 0; }
        } else if (a[0] === 2) { B(0x50); B(a[2]); }
        else if (a[0] === 0 && a[1] === 0x2B) salvo = a[2] & 0x80;
        else if (a[0] === 0 && a[1] === 0x2A) { if (!ativo()) { B(0x52); B(0x2A); B(a[2]); } }
        else { B(0x52 + a[0]); B(a[1]); B(a[2]); }
      }
      dacPara(ativo() ? 0x80 : salvo);
    }
    function quadros(de, ate) {
      for (var f = de; f < ate; f++) {
        espera(t); toca(Q[f]);
        var fim = t + spf, tP;
        while ((tP = Math.round(nPcm * 44100 / tx)) < fim) { if (tP >= t) { if (ativo()) { espera(tP); amostra(); } } nPcm++; }
        t = fim;
      }
    }
    var lo = -1, lt = 0, temL = laco >= 0 && laco < Q.length;
    function marca() { if (mix) fechaMix(); espera(t); ptr = -1; lo = nO; lt = t; }
    function sobra(q) {   // sample em curso que o quadro q não troca
      var v = C.map(function (c) { return c.id; }); q.forEach(function (a) { if (a[0] === 3 && a[1] < nC) v[a[1]] = 0; }); return v.some(Boolean);
    }
    function fimL() { if (resto) { if (mix) fechaMix(); espera(t); toca(resto); } }
    if (!temL) { quadros(0, Q.length); fimL(); }
    else {
      quadros(0, laco); var s0 = sobra(Q[laco]); marca(); quadros(laco, Q.length); fimL();
      // sample atravessando a volta: o laço é escrito uma 2ª vez inteiro, para o som em curso ficar como no console
      if (s0 || sobra(Q[laco])) { marca(); quadros(laco, Q.length); fimL(); }
    }
    if (mix) fechaMix(); espera(t); B(0x66); out.push(buf.subarray(0, bp));
    // cabeçalho 1.51 + bloco de dados + comandos + GD3
    var H = 0x80, tam = H + 7 + bN + nO + (M.gd3 ? M.gd3.length : 0), r = new Uint8Array(tam), dv = new DataView(r.buffer), p = H;
    r[0] = 0x56; r[1] = 0x67; r[2] = 0x6D; r[3] = 0x20; dv.setUint32(4, tam - 4, true); dv.setUint32(8, 0x151, true);
    dv.setUint32(0x0C, M.pal ? 3546893 : 3579545, true); dv.setUint32(0x18, t, true); dv.setUint32(0x24, M.pal ? 50 : 60, true);
    dv.setUint16(0x28, 9, true); r[0x2A] = 16; dv.setUint32(0x2C, M.pal ? 7600489 : 7670454, true); dv.setUint32(0x34, H - 0x34, true);
    r[p++] = 0x67; r[p++] = 0x66; r[p++] = 0; dv.setUint32(p, bN, true); p += 4; banco.forEach(function (x) { r.set(x, p); p += x.length; });
    var ic = p; out.forEach(function (x) { r.set(x, p); p += x.length; });
    if (lo >= 0) { dv.setUint32(0x1C, ic + lo - 0x1C, true); dv.setUint32(0x20, t - lt, true); }
    if (M.gd3) { dv.setUint32(0x14, p - 0x14, true); r.set(M.gd3, p); }
    return r;
  }
  function le(b, o) { o = o || {}; var k = detect(b, o.ext), t = o.track | 0; if (!k) throw new Error('XGM não reconhecido'); return k === 'xgm' ? leXgm(b, t) : k === 'xgc' ? leXgc(b) : leXgm2(b, t); }
  return {
    detect: detect, read: le,
    tracks: function (b, ext) { var k = detect(b, ext); if (k === 'xgm') return contaXgm(b); if (k !== 'xgm2') return 1; if (b[0] === 0x58) b = b.subarray(4); if (!(b[1] & 2)) return 1; var n = 0; while (n < 128 && u16(b, 0x200 + n * 2) !== 0xFFFF) n++; return Math.max(1, n); },
    toVgm: function (b, o) { return monta(le(b, o), o && o.semPcm); },
    // cada sample no seu canal (Tracker): { v2, taxa, amostras: {id: Uint8Array sem sinal}, toques: [{ t, c, id (0 = para), meia }] }, t em 1/44100 s
    pcm: function (b, o) {
      var M = le(b, o), spf = M.pal ? 882 : 735, n = M.v2 ? 3 : 4, tx = M.v2 ? 13300 : 14000, C = [], T = [], am = {}, i;
      for (i = 0; i < n; i++) C.push({ fim: 0, pr: 0 });
      M.m.Q.forEach(function (q, f) {
        var t = f * spf;
        q.forEach(function (a) {
          if (a[0] !== 3 || a[1] >= n) return; var c = C[a[1]], vivo = c.fim > t; if (!vivo) c.pr = 0;
          if (!a[2] || !M.am[a[2]]) { if (vivo && a[3] >= c.pr) { T.push({ t: t, c: a[1], id: 0 }); c.fim = 0; } return; }
          if (a[3] < c.pr) return;
          if (!am[a[2]]) am[a[2]] = M.am[a[2]].map(function (x) { return x ^ 128; });
          c.pr = a[3]; c.fim = t + M.am[a[2]].length * (a[4] ? 2 : 1) * 44100 / tx; T.push({ t: t, c: a[1], id: a[2], meia: a[4] ? 1 : 0 });
        });
      });
      return { v2: !!M.v2, n: n, taxa: tx, amostras: am, toques: T };
    }
  };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = RGXGM; else if (typeof self !== 'undefined') self.RGXGM = RGXGM;
