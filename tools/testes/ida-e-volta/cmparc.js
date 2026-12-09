// Compara dois VGM de arcade Sega (YM2151 + SegaPCM; A = exportado do projeto de teste, B = ida e volta) seção por seção,
// canal por canal. uso: node cmparc.js A.vgm B.vgm secoes.json
// Com "pcm": 6295 ou 6258 no .json, o PCM é o OKIM6295 (4 vozes; frases na ROM) ou o OKIM6258 (1 canal, por fluxo do VGM)
'use strict';
const fs = require('fs'), zlib = require('zlib');
const [fa, fb, fj] = process.argv.slice(2);
const J = JSON.parse(fs.readFileSync(fj, 'utf8'));
const OKI = J.pcm === 6295 || J.pcm === 6258 ? J.pcm : 0;
const STEP = 0.005, NF = 8, NP = OKI === 6295 ? 4 : OKI === 6258 ? 1 : 16;
const OPO = [0, 16, 8, 24];                 // operadores na ordem do Furnace: M1, C1, M2, C2
const CODE = [0, 1, 2, 2, 3, 4, 5, 5, 6, 7, 8, 8, 9, 10, 11, 11];
function load(f) {
  let d = fs.readFileSync(f); if (d[0] == 0x1f) d = zlib.gunzipSync(d);
  const ver = d.readUInt32LE(8), off = ver >= 0x150 && d.readUInt32LE(0x34) ? 0x34 + d.readUInt32LE(0x34) : 0x40;
  const opmClk = d.readUInt32LE(0x30) & 0x3FFFFFFF, pcmClk = d.length > 0x3C ? d.readUInt32LE(0x38) : 0, ifr = d.length > 0x40 ? d.readUInt32LE(0x3C) : 0;
  const ev = []; let t = 0, p = off; let rom = null, rom95 = null; const blk58 = [];
  const okClk = OKI === 6295 ? d.readUInt32LE(0x98) : OKI === 6258 ? d.readUInt32LE(0x90) : 0;
  for (;;) {
    const c = d[p];
    if (c === 0x66 || p >= d.length) break;
    if (c === 0x54) { ev.push([t, 'opm', d[p + 1], d[p + 2]]); p += 3; }
    else if (c === 0xC0) { ev.push([t, 'pcm', d.readUInt16LE(p + 1), d[p + 3]]); p += 4; }
    else if (c === 0xB8) { ev.push([t, 'o95', d[p + 1], d[p + 2]]); p += 3; }
    else if (c === 0xB7) { ev.push([t, 'o58', d[p + 1], d[p + 2]]); p += 3; }
    else if (c >= 0x90 && c <= 0x95) { ev.push([t, 'st', c, d.subarray(p, p + [5, 5, 6, 11, 2, 5][c - 0x90])]); p += [5, 5, 6, 11, 2, 5][c - 0x90]; }
    else if (c === 0x61) { t += d.readUInt16LE(p + 1); p += 3; }
    else if (c === 0x62) { t += 735; p++; } else if (c === 0x63) { t += 882; p++; }
    else if ((c & 0xF0) === 0x70) { t += (c & 15) + 1; p++; }
    else if ((c & 0xF0) === 0x80) { t += c & 15; p++; }
    else if (c === 0x67) {
      const sz = d.readUInt32LE(p + 3) & 0x7fffffff;
      if (d[p + 2] === 0x8B) { const tot = d.readUInt32LE(p + 7), st = d.readUInt32LE(p + 11); if (!rom95) rom95 = new Uint8Array(Math.max(tot, 1)); const bl = d.subarray(p + 15, p + 7 + sz); rom95.set(bl.subarray(0, Math.max(0, Math.min(bl.length, rom95.length - st))), st); }
      if (d[p + 2] === 0x04) blk58.push(d.subarray(p + 7, p + 7 + sz));
      if (d[p + 2] === 0x80) { const tot = d.readUInt32LE(p + 7), st = d.readUInt32LE(p + 11); if (!rom) rom = new Uint8Array(Math.max(tot, 1)); const bl = d.subarray(p + 15, p + 7 + sz); rom.set(bl.subarray(0, Math.max(0, Math.min(bl.length, rom.length - st))), st); }
      p += 7 + sz;
    }
    else if (c === 0x4F || c === 0x50) p += 2;
    else if (c >= 0x30 && c <= 0x3F) p += 2; else if (c >= 0x40 && c <= 0x4E) p += 3;
    else if (c >= 0x51 && c <= 0x5F) p += 3; else if (c >= 0xA0 && c <= 0xBF) p += 3;
    else if (c >= 0xC1 && c <= 0xDF) p += 4; else if (c >= 0xE0 && c <= 0xFF) p += 5;
    else if (c >= 0x90 && c <= 0x95) p += [5, 5, 6, 11, 2, 5][c - 0x90];
    else { console.error('comando desconhecido', c.toString(16), 'em', p.toString(16)); break; }
  }
  return { ev, rom, rom95, blk58, okClk, opmClk, pcmClk, ifr, total: t / 44100 };
}
// bits que o YM2151 ignora
const MASKO = (a) => a >= 0x20 && a < 0x28 ? 0xFF : a >= 0x28 && a < 0x30 ? 0x7F : a >= 0x30 && a < 0x38 ? 0xFC : a >= 0x38 && a < 0x40 ? 0x73 :
  a >= 0x40 && a < 0x60 ? 0x7F : a >= 0x60 && a < 0x80 ? 0x7F : a >= 0x80 && a < 0xA0 ? 0xDF : a >= 0xA0 && a < 0xC0 ? 0x9F : a >= 0xC0 && a < 0xE0 ? 0xDF : 0xFF;
// portadoras por algoritmo, na ordem M1, C1, M2, C2
const CARR = [[3], [3], [3], [3], [1, 3], [1, 2, 3], [1, 2, 3], [0, 1, 2, 3]];
const audible = (s) => { const ar = s.env.split(',').map(x => +x.split('.')[0] & 31); return CARR[s.alg & 7].some(i => s.tl[i] < 127 && ar[i] > 0) && (s.lr & 0xC0); };
function series(f) {
  const V = load(f), SECS = V.total + 0.5;
  const R = new Uint8Array(0x100), P = new Uint8Array(0x100), on = new Array(NF).fill(0), kon = [], koff = [], koffS = [];
  for (let c = 0; c < NF + NP; c++) { kon.push([]); koff.push([]); koffS.push([]); }
  for (let c = 0; c < NP; c++) P[0x86 + 8 * c] = 1;
  const bshift = (V.ifr & 0x0F) || 12, bmask = 0x70 | ((V.ifr >> 16) & 0xFC);
  const pOn = new Array(NP).fill(0), pSmp = new Array(NP).fill(''); let seq = 0, pDirty = 0, pmd = 0, amd = 0;
  const S = []; let i = 0; const pendK = [];
  // ---- OKI ----
  const hsh = (u8, a, b) => { let h = 0; const n = Math.min(64, Math.max(0, b - a)); for (let k = 0; k < n; k++) h = (h * 31 + u8[a + k]) >>> 0; return h.toString(36) + '/' + (b - a); };
  const ok = { pin7: (V.okClk >>> 31) & 1, clk: V.okClk & 0x7FFFFFFF, cmd: -1, on: [0, 0, 0, 0], end: [0, 0, 0, 0], smp: ['', '', '', ''], att: [0, 0, 0, 0], rate: [0, 0, 0, 0],
    // 6258: fluxo
    sOn: 0, sEnd: 0, sSmp: '', freq: 0, ctrl: 0, pan: 0, div: 0, cks: 0, left: 0, lastT: 0 };
  const blkOff = []; { let o = 0; V.blk58.forEach(b => { blkOff.push(o); o += b.length; }); }
  const all58 = (() => { const n = V.blk58.reduce((a, b) => a + b.length, 0), u = new Uint8Array(n); V.blk58.forEach((b, k) => u.set(b, blkOff[k])); return u; })();
  function okiEv(e, tt) {
    if (e[1] === 'o95') {
      const a = e[2] & 0x7F, dd = e[3];
      if (a === 0x0C) { ok.pin7 = dd & 1; return; }
      if (a !== 0) return;
      if (ok.cmd >= 0) {
        const ph = ok.cmd; ok.cmd = -1; const R9 = V.rom95; if (!R9) return;
        const o = ph * 8, st = ((R9[o] << 16) | (R9[o + 1] << 8) | R9[o + 2]) & 0x3FFFF, en = ((R9[o + 3] << 16) | (R9[o + 4] << 8) | R9[o + 5]) & 0x3FFFF;
        const rate = ok.clk / (ok.pin7 ? 132 : 165);
        for (let v = 0; v < 4; v++) if (dd & (0x10 << v)) {
          if (ok.on[v]) continue;   // (voz tocando ignora o começo: é o chip)
          ok.on[v] = 1; ok.end[v] = tt + (en - st + 1) * 2 / rate; ok.smp[v] = hsh(R9, st, en + 1); ok.att[v] = dd & 15; ok.rate[v] = rate;
          kon[NF + v].push({ t: tt, s: { smp: ok.smp[v] + ' at' + ok.att[v] }, q: seq++ });
        }
        return;
      }
      if (dd & 0x80) { ok.cmd = dd & 0x7F; return; }
      for (let v = 0; v < 4; v++) if ((dd & (0x08 << v)) && ok.on[v]) { ok.on[v] = 0; koff[NF + v].push(tt); koffS[NF + v].push(seq++); }
      return;
    }
    if (e[1] === 'o58') {
      const a = e[2] & 0x7F, dd = e[3];
      if (a === 0x00 && (dd & 2) && !(ok.ctrl & 2)) b58.push([tt, -1]);   // (play depois de stop: o chip zera o decodificador)
      if (a === 0x00) ok.ctrl = dd; else if (a === 0x02) ok.pan = dd & 3; else if (a === 0x0C) ok.div = dd & 3; else if (a === 0x08) ok.cks = dd;
      if (a === 0x01) { ok.direct = 1; b58.push([tt, dd]); }
      return;
    }
    if (e[1] === 'st') {
      const c = e[2], b = e[3];
      // (só os fluxos do OKIM6258: o VGM pode ter fluxo de outro chip, como o DAC do Mortal Kombat)
      if (c === 0x90) { ok.sChip = ok.sChip || {}; ok.sChip[b[1]] = b[2] & 0x7F; return; }
      if (OKI !== 6258 || !ok.sChip || ok.sChip[b[1]] !== 0x17) return;
      const adv = () => { if (ok.sOn && ok.freq) ok.left -= (tt - ok.lastT) * ok.freq; ok.lastT = tt; };
      feed58(tt);
      if (c === 0x92) { adv(); ok.freq = b.readUInt32LE(2); if (sPlay) { sPlay.t0 = tt - sPlay.pos / (ok.freq || 1); sPlay.freq = ok.freq; } }
      else if (c === 0x95 || c === 0x93) {
        adv(); let st, len;
        if (c === 0x95) { const id = b.readUInt16LE(2); st = blkOff[id] || 0; len = V.blk58[id] ? V.blk58[id].length : 0; } else { st = b.readUInt32LE(2); len = b.readUInt32LE(7); }
        if (ok.sOn) { koff[NF].push(tt); koffS[NF].push(seq++); }
        ok.sOn = 1; ok.left = len; ok.lastT = tt; ok.sSmp = hsh(all58, st, st + len); kon[NF].push({ t: tt, s: { smp: ok.sSmp }, q: seq++ });
        sPlay = { t0: tt, st: st, len: len, freq: ok.freq, pos: 0 };
      } else if (c === 0x94) { adv(); sPlay = null; if (ok.sOn) { ok.sOn = 0; koff[NF].push(tt); koffS[NF].push(seq++); } }
    }
  }
  // som do OKIM6258: bytes de ADPCM na ordem do tempo (escrita direta no registrador 1, como os VGM do X68000, ou o fluxo
  // do VGM, como o Furnace grava), decodificados em sequência; RMS a cada 5 ms (dB) e o pan
  const b58 = [];   // [t, byte]
  let sPlay = null;   // fluxo tocando: { t0, st, len, freq, pos }
  function feed58(tt) { if (!sPlay || !sPlay.freq) return; const n = Math.min(sPlay.len, Math.floor((tt - sPlay.t0) * sPlay.freq + 1e-9)); for (; sPlay.pos < n; sPlay.pos++) b58.push([sPlay.t0 + sPlay.pos / sPlay.freq, all58[sPlay.st + sPlay.pos]]); }
  function okiTick(t) {
    if (OKI === 6295) for (let v = 0; v < 4; v++) if (ok.on[v] && t >= ok.end[v]) { ok.on[v] = 0; koff[NF + v].push(ok.end[v]); koffS[NF + v].push(seq++); }
    if (OKI === 6258 && ok.sOn && ok.freq) { const left = ok.left - (t - ok.lastT) * ok.freq; if (left <= 0) { ok.sOn = 0; const te = ok.lastT + ok.left / ok.freq; koff[NF].push(te); koffS[NF].push(seq++); } }
  }
  const snap = (c) => {
    const o = OPO.map(x => x + c);
    return { alg: R[0x20 + c] & 7, fb: (R[0x20 + c] >> 3) & 7, lr: R[0x20 + c] & 0xC0, ams: R[0x38 + c], dm: o.map(a => { const v = R[0x40 + a]; return (v & 0x70) === 0x40 ? v & 0x0F : v; }).join(','),
      tl: o.map(a => R[0x60 + a]), env: o.map(a => [R[0x80 + a], R[0xA0 + a], R[0xC0 + a], R[0xE0 + a]].join('.')).join(','),
      f: (((R[0x28 + c] >> 4) & 7) * 12 + CODE[R[0x28 + c] & 15]) + (R[0x30 + c] >> 2) / 64 };
  };
  const smpId = (c, d) => {   // conteúdo do sample (primeiros bytes), não o endereço: os bancos do A e do B não batem
    const bank = (d & bmask) << bshift, st = bank + ((P[0x85 + 8 * c] << 8) | P[0x84 + 8 * c]), en = bank + ((P[0x06 + 8 * c] + 1) << 8);
    if (!V.rom) return '?';
    let h = 0; const n = Math.min(64, Math.max(0, Math.min(en, V.rom.length) - st)); for (let k = 0; k < n; k++) h = (h * 31 + V.rom[st + k]) >>> 0;
    return h.toString(36) + '/' + (Math.min(en, V.rom.length) - st) + (d & 2 ? '' : 'L');
  };
  for (let t = 0; t < SECS; t += STEP) {
    for (; i < V.ev.length && V.ev[i][0] / 44100 <= t; i++) {
      const e = V.ev[i], tt = e[0] / 44100;
      // (instrumento no KEY ON = o estado depois de todas as escritas do mesmo instante: a ordem dentro do tique não soa)
      if (pendK.length && pendK[0][2] !== e[0]) { pendK.forEach(([kk, c]) => { kk.s = snap(c); }); pendK.length = 0; }
      if (e[1] === 'opm') {
        const a = e[2], dd = e[3] & MASKO(e[2]);
        R[a] = dd;
        if (a === 0x19) { if (dd & 0x80) pmd = dd & 0x7F; else amd = dd & 0x7F; }
        if (a === 0x08) { const c = dd & 7, ops = (dd >> 3) & 15;
          if (ops && !on[c]) { on[c] = ops; const kk = { t: tt, s: snap(c), q: seq++ }; kon[c].push(kk); pendK.push([kk, c, e[0]]); } else if (!ops && on[c]) { on[c] = 0; koff[c].push(tt); koffS[c].push(seq++); } else if (ops) on[c] = ops; }
      } else if (e[1] !== 'pcm') { okiEv(e, tt); } else {
        const a = e[2] & 0x7FF, d = e[3]; if (a >= 0x100) continue;
        const c = (a >> 3) & 15, reg = a & 0x87, old = P[a]; P[a] = d;
        if (reg === 0x84 || reg === 0x85) pDirty |= 1 << c;
        if (reg === 0x86) {
          const was = !(old & 1), now = !(d & 1);
          if (now && (!was || (pDirty & (1 << c)))) { pDirty &= ~(1 << c); pSmp[c] = smpId(c, d); if (pOn[c]) { koff[NF + c].push(tt); koffS[NF + c].push(seq++); } pOn[c] = 1; kon[NF + c].push({ t: tt, s: { smp: pSmp[c] }, q: seq++ }); }
          else if (!now && was) { pOn[c] = 0; koff[NF + c].push(tt); koffS[NF + c].push(seq++); }
        }
      }
    }
    const row = [];
    for (let c = 0; c < NF; c++) { const s = snap(c); s.on = on[c] && audible(s) ? 1 : 0; row.push(s); }
    if (pendK.length && i >= V.ev.length) { pendK.forEach(([kk, c]) => { kk.s = snap(c); }); pendK.length = 0; }
    okiTick(t);
    if (OKI === 6295) for (let c = 0; c < NP; c++) row.push({ on: ok.on[c], vl: ok.att[c], vr: ok.att[c], d: ok.rate[c], smp: ok.smp[c] });
    else if (OKI === 6258) row.push({ on: ok.sOn && (ok.pan & 3) !== 3 ? 1 : 0, vl: ok.pan & 1 ? 0 : 1, vr: ok.pan & 2 ? 0 : 1, d: ok.freq, smp: ok.sSmp, lr: ok.pan });
    else for (let c = 0; c < NP; c++) row.push({ on: pOn[c] && (P[2 + 8 * c] | P[3 + 8 * c]) ? 1 : 0, vl: P[2 + 8 * c] & 0x7F, vr: P[3 + 8 * c] & 0x7F, d: P[7 + 8 * c], smp: pSmp[c] });
    row.g = { lfrq: R[0x18], pmd: pmd, amd: amd, wave: R[0x1B] & 3, noise: R[0x0F] };
    S.push(row);
  }
  // notas de duração zero não soam; FM sem portadora audível também não
  for (let c = 0; c < kon.length; c++) {
    const keep = [], dropOff = new Set();
    kon[c].forEach(k => { const j = koffS[c].findIndex(q => q > k.q); if ((j >= 0 && koff[c][j] - k.t < 0.004) || (c < NF && !audible((S[Math.min(S.length - 1, Math.round((k.t + 0.01) / STEP))] || [])[c] || k.s))) { if (j >= 0) dropOff.add(j); } else keep.push(k); });
    kon[c] = keep; koff[c] = koff[c].filter((x, j) => !dropOff.has(j));
  }
  let snd = null;
  if (OKI === 6258) {
    feed58(SECS); b58.forEach((x, k) => { x[2] = k; }); b58.sort((x, y) => x[0] - y[0] || x[2] - y[2]);
    const STEPI = [16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552], IXD = [-1, -1, -1, -1, 2, 4, 6, 8];
    let sig = 0, ix = 0; const nW = Math.ceil(SECS / STEP) + 1, e2 = new Float64Array(nW), cnt = new Float64Array(nW);
    const nib = (v, w) => { const st = STEPI[ix], df = ((2 * (v & 7) + 1) * st) >> 3; sig += (v & 8) ? -df : df; if (sig > 2047) sig = 2047; else if (sig < -2048) sig = -2048; ix += IXD[v & 7]; if (ix < 0) ix = 0; else if (ix > 48) ix = 48; avg += (sig - avg) * 0.002; const y = sig - avg; e2[w] += y * y; cnt[w]++; };   // (sem o desvio lento do decodificador)
    let avg = 0;
    b58.forEach(([tt, by]) => { if (by < 0) { sig = 0; ix = 0; return; } const w = Math.min(nW - 1, Math.floor(tt / STEP)); nib(by & 15, w); nib(by >> 4, w); });
    snd = []; for (let w = 0; w < nW; w++) snd.push(cnt[w] ? 10 * Math.log10(e2[w] / cnt[w] / 2048 / 2048 + 1e-12) : -120);
  }
  return { S, kon, koff, total: V.total, opmClk: V.opmClk || 3579545, pcmClk: OKI ? 1 : V.pcmClk || 4000000, snd, direct: !!ok.direct };
}
// AMD e PMD dividem o registrador 0x19 (bit 7 escolhe): guarda os dois
function series2(f) { return series(f); }
const A = series2(fa), B = series2(fb);
if (process.env.DBG58) { const [t0, t1] = process.env.DBG58.split(',').map(Number); for (let t = t0; t < t1; t += STEP) { const i = Math.round(t / STEP); console.error(t.toFixed(3), A.snd[i].toFixed(1), B.snd[i].toFixed(1)); } }
const first = X => Math.min(...X.kon.map(k => k.length ? k[0].t : 1e9));
const cands = new Set([0, first(B) - first(A)]);
for (let c = 0; c < A.kon.length; c++) if (A.kon[c].length && B.kon[c].length) cands.add(B.kon[c][0].t - A.kon[c][0].t);
let lag = 0, bestM = -1;
cands.forEach(L0 => { if (Math.abs(L0) > 2) return; let m = 0; for (let c = 0; c < A.kon.length; c++) { const bt = B.kon[c].map(k => k.t); A.kon[c].slice(0, 200).forEach(k => { if (bt.some(t => Math.abs(t - L0 - k.t) < 0.02)) m++; }); } if (m > bestM || (m === bestM && Math.abs(L0) < Math.abs(lag))) { bestM = m; lag = L0; } });
if (process.env.LAG != null) lag = +process.env.LAG;
const lagI = Math.round(lag / STEP), t0A = Math.min(first(A), first(B));
console.log('atraso B-A ' + (lag * 1000).toFixed(1) + ' ms; relógio do YM2151 ' + A.opmClk + ' x ' + B.opmClk + (OKI ? '; OKIM' + OKI : '; SegaPCM ' + A.pcmClk + ' x ' + B.pcmClk));
// altura em cents absolutos (o relógio entra: o B pode estar em outro relógio com a nota compensada)
const centsFM = (X, s) => 100 * s + 1200 * Math.log2(X.opmClk);
const centsPCM = (X, d) => d ? 1200 * Math.log2(X.pcmClk * d) : 0;
const endT = Math.min(A.total, B.total - lag);
const secs = J.sections.map((s, k) => ({ name: s.name, t0: Math.max(0, t0A + s.sec - 0.04), t1: Math.min(endT + 0.5, -0.04 + t0A + (k + 1 < J.sections.length ? J.sections[k + 1].sec : J.rows * J.speed / J.hz)) })).map(sc => (sc.t1 <= sc.t0 + 0.1 ? Object.assign(sc, { t1: sc.t0 + 0.1 }) : sc));
let nBad = 0;
const NM = []; for (let c = 0; c < NF; c++) NM.push('FM' + (c + 1)); for (let c = 0; c < NP; c++) NM.push((OKI ? 'ADPCM' : 'PCM') + (c + 1));
secs.forEach(sc => {
  const prob = [];
  if (OKI === 6258) {
    // som: janelas de 5 ms com mais de 3 dB de diferença (alguma das duas acima de -45 dB), fora de 20 ms das bordas
    let bad = 0, worst = 0, tw = 0;
    for (let t = sc.t0; t < sc.t1; t += STEP) {
      const ia = Math.round(t / STEP), ib = ia + lagI; if (!A.snd || ib >= B.snd.length || ib < 0 || ia >= A.snd.length) break;
      // (envoltória: o máximo em ±10 ms; e até 15 ms de deslocamento — o começo do som cai no tique do Tracker)
      const env = (X, i0) => { let m = -120; for (let d = -2; d <= 2; d++) { const v = X.snd[i0 + d]; if (v != null && v > m) m = v; } return m; };
      const a = env(A, ia), b = env(B, ib);
      if (Math.max(a, b) < -45) continue;
      // (borda: começo/fim do som, subida de mais de 6 dB em 10 ms — a janela pega só parte dele)
      const edge = (X, i0) => { for (let d = -2; d <= 2; d++) { const u = X.snd[i0 + d - 1], v = X.snd[i0 + d + 1]; if (u != null && v != null && Math.abs(v - u) > 6) return true; } return false; };
      if (edge(A, ia) || edge(B, ib)) continue;
      let ok2 = false; for (let d = -3; d <= 3 && !ok2; d++) if (Math.abs(env(B, ib + d) - a) <= 3) ok2 = true;
      if (!ok2) { bad++; const dd = Math.abs(a - b); if (dd > worst) { worst = dd; tw = t; } }
    }
    if (bad * STEP > 0.03) prob.push('ADPCM1 som diferente por ' + (bad * STEP * 1000).toFixed(0) + ' ms (até ' + worst.toFixed(1) + ' dB em ' + tw.toFixed(2) + ' s)');
  }
  for (let c = 0; c < NF + NP; c++) {
    if (OKI === 6258 && c >= NF && (A.direct || B.direct)) continue;   // (escrita direta: só o som conta)
    const ka = A.kon[c].filter(k => k.t >= sc.t0 && k.t < sc.t1), kb = B.kon[c].filter(k => k.t - lag >= sc.t0 && k.t - lag < sc.t1);
    const C = NM[c] + ' ';
    const inner = (t) => t >= sc.t0 + 0.05 && t < sc.t1 - 0.05;
    const ta = ka.map(k => k.t), tb = kb.map(k => k.t - lag);
    const uA = ta.filter(x => inner(x) && !tb.some(y => Math.abs(y - x) < 0.035)).length, uB = tb.filter(x => inner(x) && !ta.some(y => Math.abs(y - x) < 0.035)).length;
    if (uA || uB) prob.push(C + 'KEY ON ' + ka.length + ' x ' + kb.length + ' (sem par: ' + uA + ' no A, ' + uB + ' no B)');
    let dtMax = 0, sBad = 0, sEx = '';
    const usedB = new Set();
    // pareia em ordem de tempo (rufos de 16 ms em 16 ms: o mais próximo ainda livre embaralhava as notas)
    let jb = 0;
    ka.forEach(k => { let bi = -1, bd = 1e9; while (jb < kb.length && kb[jb].t - lag < k.t - 0.1) jb++; for (let i = jb; i < kb.length && kb[i].t - lag <= k.t + 0.1; i++) { const dd = Math.abs(kb[i].t - lag - k.t); if (!usedB.has(i) && dd < bd) { bd = dd; bi = i; } if (!usedB.has(i)) break; } if (bi < 0 || bd > 0.1) { if (bd > 0.1 && inner(k.t)) dtMax = Math.max(dtMax, Math.min(bd, 1)); return; } usedB.add(bi); const m = kb[bi]; dtMax = Math.max(dtMax, Math.abs(m.t - lag - k.t));
      if (c < NF) { const x = k.s, y = m.s; const dif = ['alg', 'fb', 'dm', 'env'].filter(q => String(x[q]) !== String(y[q])); if ((x.ams & 0x73) !== (y.ams & 0x73)) dif.push('pms/ams'); if (dif.length) { sBad++; sEx = dif.map(q => q + ' ' + (q === 'pms/ams' ? x.ams + '/' + y.ams : x[q] + ' x ' + y[q])).join('; '); } }
      else if (k.s.smp !== m.s.smp) { sBad++; sEx = 'sample ' + k.s.smp + ' x ' + m.s.smp; } });
    // (tempo: distância de cada nota do A até a nota mais perto do B — o pareamento em ordem se perdia em notas de 16 em 16 ms
    // e acusava 1000 ms sem nenhuma nota fora do lugar; Street Fighter II, M. Bison)
    dtMax = 0; ta.forEach(x => { if (!inner(x)) return; let m = 1; tb.forEach(y => { const dd = Math.abs(y - x); if (dd < m) m = dd; }); if (m < 0.1 && m > dtMax) dtMax = m; });
    if (dtMax > 0.018) prob.push(C + 'tempo da nota até ' + (dtMax * 1000).toFixed(0) + ' ms');
    if (sBad) prob.push(C + (c < NF ? 'instrumento' : 'sample') + ' diferente no KEY ON em ' + sBad + ' nota(s) (' + sEx.slice(0, 150) + ')');
    const oa = A.koff[c].filter(t => t >= sc.t0 && t < sc.t1), ob = B.koff[c].map(t => t - lag).filter(t => t >= sc.t0 && t < sc.t1);
    const oA = oa.filter(x => inner(x) && !ob.some(y => Math.abs(y - x) < 0.035)).length, oB = ob.filter(x => inner(x) && !oa.some(y => Math.abs(y - x) < 0.035)).length;
    if (oA || oB) prob.push(C + 'KEY OFF ' + oa.length + ' x ' + ob.length + ' (sem par: ' + oA + ' no A, ' + oB + ' no B)');
    let n = 0, cents = 0, cMax = 0, tMax = 0, vMax = 0, tvMax = 0, vEx = '', onDiff = 0, pD = 0, pX = '', eD = 0, eX = '', eT = 0;
    for (let t = sc.t0; t < sc.t1; t += STEP) {
      const ia = Math.round(t / STEP), ib = ia + lagI; if (ib >= B.S.length || ib < 0 || ia >= A.S.length) break;
      const a = A.S[ia][c], b = B.S[ib][c];
      const Wn = 4, near = (X, i0, f) => { for (let d = -Wn; d <= Wn; d++) { const x = X.S[i0 + d], y = X.S[i0 + d - 1]; if (x && y && f(x[c]) !== f(y[c])) return true; } return false; };
      if (a.on !== b.on && !near(A, ia, x => x.on) && !near(B, ib, x => x.on)) onDiff++;
      if (!a.on || !b.on) continue;
      n++;
      if (c < NF) {
        if (!near(A, ia, x => x.f) && !near(B, ib, x => x.f)) { const cc = Math.abs(centsFM(B, b.f) - centsFM(A, a.f)); cents += cc; if (cc > cMax) { cMax = cc; tMax = t; } }
        if (!near(A, ia, x => x.tl.join()) && !near(B, ib, x => x.tl.join())) {
          let dv = 0; for (let o = 0; o < 4; o++) dv = Math.max(dv, Math.abs(Math.min(a.tl[o], 127) - Math.min(b.tl[o], 127)));
          if (dv > vMax) { vMax = dv; tvMax = t; vEx = a.tl.join('/') + ' x ' + b.tl.join('/'); }
        }
        if (a.lr !== b.lr && !near(A, ia, x => x.lr) && !near(B, ib, x => x.lr)) { pD++; pX = (a.lr >> 6) + ' x ' + (b.lr >> 6); }
        const ek = (x) => x.env + '|' + x.dm + '|' + x.alg + '|' + x.fb + '|' + (x.ams & 0x73);
        if (ek(a) !== ek(b) && !near(A, ia, ek) && !near(B, ib, ek)) { eD++; if (!eT) eT = t; eX = ek(a) + ' x ' + ek(b); }
      } else {
        if (!near(A, ia, x => x.d) && !near(B, ib, x => x.d) && a.d && b.d) { const cc = Math.abs(centsPCM(B, b.d) - centsPCM(A, a.d)); cents += cc; if (cc > cMax) { cMax = cc; tMax = t; } }
        if (!near(A, ia, x => x.vl + '/' + x.vr) && !near(B, ib, x => x.vl + '/' + x.vr)) { const dv = Math.max(Math.abs(a.vl - b.vl), Math.abs(a.vr - b.vr)); if (dv > vMax) { vMax = dv; tvMax = t; vEx = a.vl + '/' + a.vr + ' x ' + b.vl + '/' + b.vr; } }
        if (a.smp !== b.smp && !near(A, ia, x => x.smp) && !near(B, ib, x => x.smp)) { eD++; eX = 'sample ' + a.smp + ' x ' + b.smp; }
      }
    }
    // o delta do SegaPCM tem passo de 1/128: até ~1/2 passo de erro é o próprio chip
    const tolC = c < NF ? 15 : OKI ? 2 : 60;
    if (n && cents / n > (c < NF ? 1 : OKI ? 1 : 10)) prob.push(C + 'altura média ' + (cents / n).toFixed(1) + ' cents (máx ' + cMax.toFixed(0) + ' em ' + tMax.toFixed(2) + ' s)');
    else if (cMax > tolC) prob.push(C + 'altura máx ' + cMax.toFixed(0) + ' cents (em ' + tMax.toFixed(2) + ' s)');
    if (vMax > (c < NF ? 1 : OKI ? 0 : 2)) prob.push(C + 'volume até ' + vMax + (c < NF ? ' passos de TL' : OKI === 6295 ? ' (atenuação)' : OKI ? ' (pan)' : '/127') + ' (em ' + tvMax.toFixed(2) + ' s: ' + vEx + ')');
    if (pD * STEP > 0.03) prob.push(C + 'pan diferente por ' + (pD * STEP * 1000).toFixed(0) + ' ms (' + pX + ')');
    if (eD * STEP > 0.03) prob.push(C + 'parâmetros diferentes no meio da nota por ' + (eD * STEP * 1000).toFixed(0) + ' ms (desde ' + eT.toFixed(2) + ' s: ' + eX.slice(0, 160) + ')');
    if (onDiff * STEP > 0.03) prob.push(C + 'soando/calado diferente por ' + (onDiff * STEP * 1000).toFixed(0) + ' ms');
  }
  let gd = {};
  for (let t = sc.t0; t < sc.t1; t += STEP) {
    const ia = Math.round(t / STEP), ib = ia + lagI; if (ib >= B.S.length || ib < 0 || ia >= A.S.length) break;
    const a = A.S[ia], b = B.S[ib];
    if (!a.slice(0, NF).some(x => x.on) && !b.slice(0, NF).some(x => x.on)) continue;
    const nearG = (X, i0, k) => { for (let d = -4; d <= 4; d++) { const x = X.S[i0 + d], y = X.S[i0 + d - 1]; if (x && y && x.g[k] !== y.g[k]) return true; } return false; };
    for (const k in a.g) if (a.g[k] !== b.g[k] && !nearG(A, ia, k) && !nearG(B, ib, k)) { if (k === 'noise' && !((a.g.noise | b.g.noise) & 0x80)) continue; gd[k] = (gd[k] || 0) + 1; gd[k + '_ex'] = a.g[k] + ' x ' + b.g[k]; }
  }
  for (const k in gd) if (!/_ex$/.test(k) && gd[k] * STEP > 0.03) prob.push('global ' + k + ' diferente por ' + (gd[k] * STEP * 1000).toFixed(0) + ' ms (' + gd[k + '_ex'] + ')');
  if (prob.length) nBad++;
  console.log((prob.length ? '✗ ' : '✓ ') + sc.name + ' (' + sc.t0.toFixed(1) + 's)' + (prob.length ? '\n    ' + prob.join('\n    ') : ''));
});
console.log('\nseções diferentes: ' + nBad + ' de ' + secs.length);
