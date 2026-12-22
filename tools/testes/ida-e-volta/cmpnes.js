// Compara dois VGM do NES (2A03) pelo que o chip toca: emula o APU (envelope, sweep, contadores, DMC) a partir das
// escritas e confere, a cada 5 ms, volume, altura, timbre e bateria de cada canal, com folga de alguns ms no tempo.
// uso: node cmpnes.js A.vgm B.vgm [t.json] [-v]     (t.json: {sections:[{name,sec}]}; sem ele, trechos de 10 s)
'use strict';
const fs = require('fs'), zlib = require('zlib');
const LEN = [10,254,20,2,40,4,80,6,160,8,60,10,14,12,26,14,12,16,24,18,48,20,96,22,192,24,72,26,16,28,32,30];
const NP = [4,8,16,32,64,96,128,160,202,254,380,508,762,1016,2034,4068];
const DR = [428,380,340,320,286,254,226,214,190,160,142,128,106,84,72,54];
const STEP = 220.5;
function ler(f) { let b = fs.readFileSync(f); if (b[0] === 31 && b[1] === 139) b = zlib.gunzipSync(b); return b; }
function emula(f) {
  const b = ler(f), ver = b.readUInt32LE(8), d = b.readUInt32LE(0x34); let p = ver >= 0x150 && d ? 0x34 + d : 0x40;
  const clk = (b.readUInt32LE(0x84) & 0x3fffffff) || 1789773, mem = new Uint8Array(65536);
  const r = new Uint8Array(32), S = [[], [], [], [], []], dm = [], raw = []; let en = 15, t = 0, tq = 183.75, q = 0, ts = 0, nraw = 0;
  const env = [0, 1, 2, 3].map(() => ({ s: false, d: 0, v: 0 })), len = [0, 0, 0, 0], sw = [{ r: false, d: 0 }, { r: false, d: 0 }], per = [0, 0];
  let lin = 0, linR = false, dmc = null, five = false;
  const alvo = c => { const s = r[c * 4 + 1], ch = per[c] >> (s & 7); return (s & 8) ? per[c] - ch - (c === 0 ? 1 : 0) : per[c] + ch; };
  function quarto() {
    [0, 1, 3].forEach(c => { const e = env[c], r0 = r[c * 4]; if (e.s) { e.s = false; e.v = 15; e.d = r0 & 15; } else if (e.d-- <= 0) { e.d = r0 & 15; if (e.v) e.v--; else if (r0 & 32) e.v = 15; } });
    if (linR) lin = r[8] & 127; else if (lin) lin--; if (!(r[8] & 128)) linR = false;
  }
  function meio() {
    [0, 1, 2, 3].forEach(c => { const h = c === 2 ? r[8] & 128 : r[c * 4] & 32; if (!h && len[c]) len[c]--; });
    [0, 1].forEach(c => { const s = r[c * 4 + 1], w = sw[c]; if (w.d === 0 && (s & 128) && (s & 7) && per[c] >= 8 && alvo(c) <= 0x7ff) per[c] = Math.max(0, alvo(c)); if (w.d === 0 || w.r) { w.d = (s >> 4) & 7; w.r = false; } else w.d--; });
  }
  function tira() {
    [0, 1].forEach(c => { const r0 = r[c * 4], on = len[c] > 0 && per[c] >= 8 && (alvo(c) <= 0x7ff || (r[c * 4 + 1] & 8)); const v = on ? ((r0 & 16) ? r0 & 15 : env[c].v) : 0; S[c].push(v ? { v, f: clk / 16 / (per[c] + 1), k: r0 >> 6 === 3 ? 1 : r0 >> 6 } : null); });
    const pt = r[10] | (r[11] & 7) << 8; S[2].push(len[2] > 0 && lin > 0 && pt >= 2 ? { v: 15, f: clk / 32 / (pt + 1), k: 0 } : null);
    const v3 = len[3] > 0 ? ((r[12] & 16) ? r[12] & 15 : env[3].v) : 0; S[3].push(v3 ? { v: v3, f: 0, k: r[14] & 0x8f } : null);
    S[4].push(dmc && t < dmc.fim ? { v: 15, f: 0, k: dmc.r + ':' + dmc.h } : null);
  }
  // o Furnace manda a troca de banco logo DEPOIS do disparo, no mesmo instante: os bytes so sao lidos quando o tempo anda
  let pend = null;
  function anda(n) { if (n && pend) { const g = pend; pend = null; inicio(g); } const fim = t + n; for (;;) { const x = Math.min(tq, ts); if (x > fim) break; t = x; if (x === tq) { quarto(); if (q & 1) meio(); q = (q + 1) & 3; tq += 183.75; } if (x === ts) { tira(); ts += STEP; } } t = fim; }
  function inicio(g) {
    const a = 0xC000 + g[0] * 64, n = g[1] * 16 + 1, rt = g[2] & 15, by = []; for (let i = 0; i < n; i++) { let e = a + i; if (e > 65535) e -= 32768; by.push(mem[e]); }
    // identidade: os primeiros bytes (o Furnace pode completar o fim do sample com silencio 0x55/0xAA)
    let nn = n; while (nn > 1 && (by[nn - 1] === 0x55 || by[nn - 1] === 0xAA || by[nn - 1] === 0)) nn--;
    if (nn === 1) { dmc = null; return; }   // so silencio
    let h = 5381; const m = Math.min(nn, 48); for (let i = 0; i < m; i++) h = (h * 33 ^ by[i]) >>> 0;
    if (n === 1) { dmc = null; return; }   // 1 byte (o que sobra ao ligar o canal sem sample): nao soa
    const dur = n * 8 * DR[rt] / clk * 44100; dmc = { r: rt, h, fim: (g[2] & 64) ? 1e15 : t + dur }; dm.push({ t, r: rt, h, dur, by });
  }
  function w(a, v) {
    if (a >= 0x20) return; const o = r[a]; r[a] = v;
    if (a === 0x15) { en = v; for (let c = 0; c < 4; c++) if (!(v >> c & 1)) len[c] = 0; if (!(v & 16)) { dmc = null; pend = null; } else if (!dmc || t >= dmc.fim) pend = [r[18], r[19], r[16]]; return; }
    if (a === 0x17) { q = 0; tq = t + 183.75; if (v & 128) { quarto(); meio(); } return; }
    if (a === 0x11) { nraw++; raw.push(t); return; }
    if (a < 8) { const c = a >> 2; if ((a & 3) === 1) sw[c].r = true; if ((a & 3) === 2) per[c] = per[c] & 0x700 | v; if ((a & 3) === 3) per[c] = per[c] & 255 | (v & 7) << 8; }
    if (a < 16 && (a & 3) === 3) { const c = a >> 2; if (en >> c & 1) len[c] = LEN[v >> 3]; if (c === 2) linR = true; else env[c].s = true; }
  }
  const total = b.readUInt32LE(0x18);
  while (p < b.length) {
    const x = b[p]; if (x === 0x66) break;
    if (x === 0x67) { const n = b.readUInt32LE(p + 3) & 0x7fffffff; if (b[p + 2] === 0xC2) { const a = b.readUInt16LE(p + 7); for (let i = 0; i < n - 2; i++) mem[(a + i) & 65535] = b[p + 9 + i]; } p += 7 + n; continue; }
    if (x === 0x68) { if (b[p + 2] === 7) { const s = b.readUIntLE(p + 3, 3), dd = b.readUIntLE(p + 6, 3), n = b.readUIntLE(p + 9, 3); raw.ram = 1; } p += 12; continue; }
    if (x === 0x61) { anda(b.readUInt16LE(p + 1)); p += 3; continue; } if (x === 0x62) { anda(735); p++; continue; } if (x === 0x63) { anda(882); p++; continue; }
    if (x >= 0x70 && x <= 0x7f) { anda((x & 15) + 1); p++; continue; } if (x >= 0x80 && x <= 0x8f) { anda(x & 15); p++; continue; }
    if (x === 0xB4) { if (!(b[p + 1] & 128)) w(b[p + 1], b[p + 2]); p += 3; continue; }
    p += x >= 0x90 && x <= 0x95 ? [5, 5, 6, 11, 2, 5][x - 0x90] : x < 0x51 ? (x >= 0x40 && x < 0x4f ? 3 : 2) : x < 0xC0 ? 3 : x < 0xE0 ? 4 : 5;
  }
  return { S, dm, nraw, total: t };
}
const NOME = ['Pulso 1', 'Pulso 2', 'Triangulo', 'Ruido', 'DPCM'];
function compara(A, B, fim) {
  // para cada 5 ms de A procura em B (+-J) o estado igual; o que sobra e classificado pelo mais parecido
  const J = 5, out = []; const n = Math.min(A.S[0].length, Math.floor((fim || 1e15) / STEP));
  for (let c = 0; c < 5; c++) for (const lado of [0, 1]) {
    const X = lado ? B.S[c] : A.S[c], Y = lado ? A.S[c] : B.S[c];
    for (let i = 0; i < Math.min(n, X.length); i++) {
      const x = X[i]; let best = 99, tp = '', det = '';
      for (let j = 0; j <= 2 * J && best > 0; j++) { const y = Y[i + ((j & 1) ? -(j + 1 >> 1) : j >> 1)]; if (y === undefined) continue; let s, k;
        if (!x && !y) { s = 0; } else if (!x || !y) { const v = (x || y).v; s = v <= 1 ? 0.5 : 9; k = x ? 'falta/sobra' : 'falta/sobra'; }
        else { s = 0; k = ''; if (x.k !== y.k) { s += 4; k = c === 4 ? 'sample' : 'timbre'; } if (x.f && y.f) { const ct = Math.abs(1200 * Math.log2(x.f / y.f)); if (ct > 6 && Math.abs(clk0 / (c === 2 ? 32 : 16) * (1 / x.f - 1 / y.f)) > 1.01) { s += Math.min(5, ct / 20 + 1); k = k || 'altura'; } } if (Math.abs(x.v - y.v) >= 1) { s += Math.abs(x.v - y.v) * 0.5; k = k || 'volume'; } }
        if (s < best) { best = s; tp = k; det = JSON.stringify([x, y]); } }
      // volume a meio caminho de um envelope: vale se o outro lado passa por esse valor em volta (+-10 ms)
      if (best > 0.4 && tp === 'volume') { let lo = 99, hi = -1; for (let j = -3; j <= 3; j++) { const y = Y[i + j]; const v = y ? y.v : 0; lo = Math.min(lo, v); hi = Math.max(hi, v); } if (x.v >= lo && x.v <= hi) best = 0; }
      // deslize: vale se o outro lado passa por essa altura em volta (o sweep do chip anda a 120 Hz; no Tracker, a cada quadro)
      if (best > 0.4 && tp === 'altura' && x.f) { let lo = 1e9, hi = -1; for (let j = -5; j <= 5; j++) { const y = Y[i + j]; if (y && y.f) { lo = Math.min(lo, y.f); hi = Math.max(hi, y.f); } } if (x.f >= lo * 0.999 && x.f <= hi * 1.001 && hi < lo * 1.12) best = 0; }
      if (best > 0.4) out.push({ c, i, lado, tp, best, det });
    }
  }
  return out;
}
const clk0 = 1789773;
// o conversor pode pôr um pouco de silêncio no começo (para a grade das linhas): acha o deslocamento de B
function alinha(A, B) {
  let best = [1e9, 0]; for (let o = -6; o <= 200; o++) { let e = 0, n = 0; for (let c = 0; c < 4; c++) for (let i = 0; i < A.S[c].length; i += 3) { const x = A.S[c][i], y = B.S[c][i + o]; n++; if (!x !== !y) e += 4; else if (x && (Math.abs(x.v - y.v) || x.k !== y.k || Math.abs(x.f - y.f) > x.f * 0.01)) e++; } e = e / n + Math.abs(o) * 1e-5; if (e < best[0]) best = [e, o]; }
  const o = best[1]; B.S = B.S.map(s => o >= 0 ? s.slice(o) : Array(-o).fill(null).concat(s)); return o * 5;
}
if (require.main === module) {
  const a = process.argv.slice(2), V = a.includes('-v'), P = a.filter(x => x !== '-v'); const A = emula(P[0]), B = emula(P[1]);
  const des = alinha(A, B);
  let sec = P[2] ? JSON.parse(fs.readFileSync(P[2], 'utf8')).sections : null; const dur = Math.min(A.total, B.total);
  if (!sec) { sec = []; for (let i = 0; i < dur / 44100; i += 10) sec.push({ name: 't' + i, sec: i }); }
  const D = compara(A, B, dur - 4410); let dif = 0, probs = 0; const cls = {};
  sec.forEach((s, k) => {
    const i0 = s.sec * 200, i1 = sec[k + 1] ? sec[k + 1].sec * 200 : 1e12, L = D.filter(x => x.i >= i0 && x.i < i1);
    // junta pontos vizinhos do mesmo canal e tipo num problema so
    const g = []; L.sort((x, y) => x.c - y.c || (x.tp < y.tp ? -1 : x.tp > y.tp ? 1 : 0) || x.i - y.i).forEach(x => { const u = g[g.length - 1]; if (u && u.c === x.c && u.tp === x.tp && x.i - u.f <= 4) { u.f = x.i; u.n++; } else g.push({ c: x.c, tp: x.tp, i: x.i, f: x.i, n: 1, det: x.det, lado: x.lado }); });
    const gg = g.filter(x => x.n >= 2); if (gg.length) dif++; probs += gg.length; gg.forEach(x => { const q = NOME[x.c] + ' ' + x.tp; cls[q] = (cls[q] || 0) + 1; });
    if (V || P[2]) { console.log((gg.length ? 'x ' : '\u2713 ') + s.name); gg.slice(0, V ? 40 : 6).forEach(x => console.log('    ' + NOME[x.c] + ' ' + x.tp + ' ' + (x.i / 200).toFixed(3) + 's ' + ((x.f - x.i + 1) * 5) + 'ms ' + (x.lado ? 'B/A' : 'A/B') + ' ' + x.det)); }
  });
  const tot = A.S.reduce((s, x) => s + x.filter(Boolean).length, 0) || 1;
  console.log(`${dif}/${sec.length} secoes dif | ${probs} problemas | ${(100 * D.length / 2 / tot).toFixed(2)}% do tempo | dmc ${A.dm.length}/${B.dm.length} raw ${A.nraw}/${B.nraw} desl ${des} ms | ${JSON.stringify(cls)}`);
}
module.exports = { emula, compara };
