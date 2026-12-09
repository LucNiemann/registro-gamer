// Compara dois VGM da família OPN (YM2203, YM2608, YM2610/B) ou do AY-3-8910 (A = exportado do projeto de teste,
// B = ida e volta) seção por seção, canal por canal. uso: node cmpopn.js A.vgm B.vgm secoes.json
// depuração: DBGB=seg (notas do ADPCM-B, ou do canal DBGC até seg s), DBGS=canal,t0,t1 (estado lado a lado), LAG=s (atraso fixo)
'use strict';
const fs = require('fs'), zlib = require('zlib');
const [fa, fb, fj] = process.argv.slice(2);
const J = JSON.parse(fs.readFileSync(fj, 'utf8'));
const STEP = 0.005;
const CARR = [[3], [3], [3], [3], [2, 3], [1, 2, 3], [1, 2, 3], [0, 1, 2, 3]];   // portadoras na ordem dos registradores (op1, op3, op2, op4)
const DTMASK = (a) => a >= 0x30 && a < 0x40 ? 0x7F : a >= 0x40 && a < 0x50 ? 0x7F : a >= 0x50 && a < 0x60 ? 0xDF : a >= 0x60 && a < 0x70 ? 0x9F : a >= 0x70 && a < 0x80 ? 0x1F : a >= 0x90 && a < 0xA0 ? 0x0F : a >= 0xB0 && a < 0xB4 ? 0x3F : a >= 0xB4 && a < 0xB8 ? 0xF7 : 0xFF;
function load(f) {
  let d = fs.readFileSync(f); if (d[0] == 0x1f) d = zlib.gunzipSync(d);
  const ver = d.readUInt32LE(8), off = ver >= 0x150 && d.readUInt32LE(0x34) ? 0x34 + d.readUInt32LE(0x34) : 0x40;
  const u = (o) => o + 4 <= off ? d.readUInt32LE(o) : 0;
  const clk = { opn: u(0x44) & 0x3FFFFFFF, opna: u(0x48) & 0x3FFFFFFF, opnb: u(0x4C) & 0x3FFFFFFF, ay: u(0x74) & 0x3FFFFFFF };
  const ev = [], rom = {}; let t = 0, p = off;
  for (;;) {
    const c = d[p];
    if (c === 0x66 || p >= d.length) break;
    if (c === 0x55 || c === 0x56 || c === 0x58) { ev.push([t, 0, d[p + 1], d[p + 2]]); p += 3; }
    else if (c === 0x57 || c === 0x59) { ev.push([t, 1, d[p + 1], d[p + 2]]); p += 3; }
    else if (c === 0xA0) { if (!(d[p + 1] & 0x80)) ev.push([t, 2, d[p + 1] & 15, d[p + 2]]); p += 3; }
    else if (c === 0x61) { t += d.readUInt16LE(p + 1); p += 3; }
    else if (c === 0x62) { t += 735; p++; } else if (c === 0x63) { t += 882; p++; }
    else if ((c & 0xF0) === 0x70) { t += (c & 15) + 1; p++; }
    else if ((c & 0xF0) === 0x80) { t += c & 15; p++; }
    else if (c === 0x67) {
      const ty = d[p + 2], sz = d.readUInt32LE(p + 3) & 0x7fffffff;
      if (ty >= 0x80 && ty < 0xC0) { const tot = d.readUInt32LE(p + 7), st = d.readUInt32LE(p + 11); if (!rom[ty]) rom[ty] = new Uint8Array(Math.max(tot, 1)); const bl = d.subarray(p + 15, p + 7 + sz); rom[ty].set(bl.subarray(0, Math.max(0, Math.min(bl.length, rom[ty].length - st))), st); }
      p += 7 + sz;
    }
    else if (c === 0x4F || c === 0x50) p += 2;
    else if (c >= 0x30 && c <= 0x3F) p += 2; else if (c >= 0x40 && c <= 0x4E) p += 3;
    else if (c >= 0x51 && c <= 0x5F) p += 3; else if (c >= 0xA0 && c <= 0xBF) p += 3;
    else if (c >= 0xC0 && c <= 0xDF) p += 4; else if (c >= 0xE0 && c <= 0xFF) p += 5;
    else if (c >= 0x90 && c <= 0x95) p += [5, 5, 6, 11, 2, 5][c - 0x90];
    else { console.error('comando desconhecido', c.toString(16), 'em', p.toString(16)); break; }
  }
  return { ev, rom, clk, total: t / 44100 };
}
const CH = J.chip;
const NFH = CH === 'ay' ? 0 : CH === '2203' ? 3 : 6;              // canais de FM do chip (o YM2610 tem 6 no chip; o Furnace usa 2, 3, 5 e 6)
const HAS_R = CH === '2608', HAS_A = CH === '2610' || CH === '2610b', HAS_B = CH === '2608' || HAS_A;
const NM = []; for (let c = 0; c < NFH; c++) NM.push('FM' + (c + 1)); for (let c = 0; c < 3; c++) NM.push('SSG' + (c + 1));
if (HAS_R) ['BD', 'SD', 'TOP', 'HH', 'TOM', 'RIM'].forEach(n => NM.push('Bateria ' + n));
if (HAS_A) for (let c = 0; c < 6; c++) NM.push('ADPCM-A' + (c + 1));
if (HAS_B) NM.push('ADPCM-B');
const iS = NFH, iR = NFH + 3, iA = iR + (HAS_R ? 6 : 0), iB = iA + (HAS_A ? 6 : 0), NCH = NM.length;
function hash(mem, st, en) { if (!mem) return '?'; let h = 0; const n = Math.min(64, Math.max(0, Math.min(en, mem.length) - st)); for (let k = 0; k < n; k++) h = (h * 31 + mem[st + k]) >>> 0; return h.toString(36); }   // (o tamanho pode mudar com o limite do bloco de memória do VGM)
function series(f) {
  const V = load(f), SECS = V.total + 0.5;
  const clk = V.clk.opn || V.clk.opna || V.clk.opnb || V.clk.ay;
  const ssgClk = CH === 'ay' ? clk : clk / (CH === '2203' ? 1 : 2);    // a divisão real não importa: os dois lados usam a mesma
  const R = [new Uint8Array(256), new Uint8Array(256), new Uint8Array(16)];
  for (let k = 0; k < 3; k++) { R[0][0xB4 + k] = 0xC0; R[1][0xB4 + k] = 0xC0; }   // o pan do FM liga os dois lados ao ligar o chip
  const fh = new Uint8Array(6), fon = new Array(6).fill(0);
  const kon = [], koff = [], koffQ = []; let seq = 0;
  for (let c = 0; c < NCH; c++) { kon.push([]); koff.push([]); koffQ.push([]); }
  const ssgReg = (a) => CH === 'ay' ? R[2][a] : R[0][a];
  const pend = []; let pendT = -1; const late15 = [];
  let envW = 0, rOn = new Array(6).fill(0), aOn = new Array(6).fill(0), aSmp = new Array(6).fill(''), aEnd = new Array(6).fill(0);
  const B = { r: new Uint8Array(16), on: 0, smp: '', end: 0 };
  const snapFM = (hc) => {
    const P = R[hc >= 3 ? 1 : 0], b = hc % 3, o = [0, 4, 8, 12].map(x => x + b);
    const blk = (P[0xA4 + b] >> 3) & 7, fn = ((P[0xA4 + b] & 7) << 8) | P[0xA0 + b];
    return { alg: P[0xB0 + b] & 7, fb: (P[0xB0 + b] >> 3) & 7, lr: CH === '2203' ? 0xC0 : P[0xB4 + b] & 0xC0, ams: CH === '2203' ? 0 : P[0xB4 + b] & 0x37,
      dm: o.map(a => { const v = P[0x30 + a]; return (v & 0x30) === 0 ? v & 0x0F : v; }).join(','), tl: o.map(a => P[0x40 + a]),   // detune 4 = detune 0 (os dois são "sem detune")
      env: o.map(a => [P[0x50 + a], P[0x60 + a], P[0x70 + a], P[0x80 + a], P[0x90 + a]].join('.')).join(','),
      f: fn ? 1200 * Math.log2(fn * Math.pow(2, blk) * clk) : 0, hz: fn * Math.pow(2, blk - 1) * clk / ((CH === '2203' ? 72 : 144) * 1048576) };
  };
  const audible = (s) => { const ar = s.env.split(',').map(x => +x.split('.')[0] & 31); return CARR[s.alg].some(i => s.tl[i] < 127 && ar[i] > 0) && s.lr; };
  const snapSSG = (s) => {
    const per = ssgReg(2 * s) | ((ssgReg(2 * s + 1) & 15) << 8), m = ssgReg(7), amp = ssgReg(8 + s);
    const tone = !(m & (1 << s)) && (CH === 'ay' ? clk : clk / (CH === '2203' ? 2 : 4)) / (16 * Math.max(1, per)) <= 20000, noise = !(m & (8 << s)), env = !!(amp & 0x10), vol = amp & 15;
    return { on: (vol || env) && (tone || noise) ? 1 : 0, f: tone ? 1200 * Math.log2(ssgClk / Math.max(1, per)) : 0, vol: env ? 'E' : vol, mode: (tone ? 'T' : '') + (noise ? 'N' : ''),
      nz: noise ? ssgReg(6) & 31 : -1, env: env ? (ssgReg(13) & 15) + '/' + (ssgReg(11) | (ssgReg(12) << 8)) : '' };
  };
  const mA = V.rom[0x82], mB = V.rom[CH === '2608' ? 0x81 : 0x83];
  const bRate = () => (CH === 'ay' ? 0 : clk / 144 * ((B.r[0x0A] << 8) | B.r[0x09]) / 65536);
  function bWrite(a, d, tt) {
    B.r[a] = d;
    if (a !== 0) return;
    if ((d & 1) || !(d & 0x80)) { if (B.on) { B.on = 0; if (tt < B.end + 0.02) koff[iB].push(tt); } return; }   // (depois do fim do sample já está calado)
    const sh = CH === '2608' ? ((B.r[1] & 3) ? 5 : 2) : 8, st = ((B.r[3] << 8) | B.r[2]) << sh, en = (((B.r[5] << 8) | B.r[4]) + 1) << sh;
    B.smp = hash(mB, st, en) + (d & 0x10 ? 'L' : ''); const rt = bRate();
    B.end = d & 0x10 ? 1e9 : tt + Math.ceil((en - st) / 256) * 256 * 2 / Math.max(1, rt);   // (o Furnace completa o ADPCM-B com silêncio até múltiplo de 512 amostras)
    { const ko = koff[iB]; if (ko.length && ko[ko.length - 1] === tt) ko.pop(); }   // (desligar e religar no mesmo instante é só reiniciar)
    B.on = 1; const kb = { t: tt, s: { smp: B.smp } }; kon[iB].push(kb); pend.push(() => { kb.s.vol = B.r[0x0B]; kb.s.pan = kb.s.vol ? B.r[1] & 0xC0 : "-";   /* (volume 0: o pan não soa) */ });
  }
  const S = []; let i = 0;
  for (let t = 0; t < SECS; t += STEP) {
    // (o instrumento como ficou até 20 ms depois do KEY ON: o Furnace não tem como trocar um parâmetro depois da nota na mesma
    // linha, e o importador põe essas trocas no instrumento da nota)
    for (let q = late15.length - 1; q >= 0; q--) { const L = late15[q][0]; (L.sl || (L.sl = [])).push(snapFM(late15[q][1])); if (t >= L.t + 0.02) late15.splice(q, 1); }
    if (pend.length && (i >= V.ev.length || V.ev[i][0] !== pendT)) { pend.forEach(f => f()); pend.length = 0; }
    for (; i < V.ev.length && V.ev[i][0] / 44100 <= t; i++) {
      const e = V.ev[i], tt = e[0] / 44100, pt = e[1], a = e[2], dd = e[3];
      if (pend.length && e[0] !== pendT) { pend.forEach(f => f()); pend.length = 0; }
      pendT = e[0];
      if (pt === 2) { R[2][a] = dd; if (a === 13) { const Rg = R[2]; pend.push(() => { if ((Rg[8] | Rg[9] | Rg[10]) & 0x10) envW++; }); }   /* (só conta se algum canal usa o envelope) */ continue; }
      const P = R[pt];
      if (pt === 0 && a < 0x10) { P[a] = dd; if (a === 13) { const Rg = P; pend.push(() => { if ((Rg[8] | Rg[9] | Rg[10]) & 0x10) envW++; }); }   /* (só conta se algum canal usa o envelope) */ continue; }
      if (pt === 0 && HAS_R && a >= 0x10 && a < 0x20) {
        P[a] = dd;
        if (a === 0x10) for (let k = 0; k < 6; k++) if (dd & (1 << k)) {
          if (dd & 0x80) { if (rOn[k]) { rOn[k] = 0; koff[iR + k].push(tt); } }
          else { rOn[k] = tt + 0.4; const kr = { t: tt, s: {} }; kon[iR + k].push(kr); const kk = k; pend.push(() => { kr.s = { lv: P[0x18 + kk] & 31, pan: P[0x18 + kk] & 0xC0, tot: P[0x11] & 63 }; }); }
        }
        continue;
      }
      if (HAS_B && ((CH === '2608' && pt === 1 && a < 0x10) || (HAS_A && pt === 0 && a >= 0x10 && a < 0x1C))) { bWrite(CH === '2608' ? a : a - 0x10, dd, tt); continue; }
      if (HAS_A && pt === 1 && a < 0x30) {
        P[a] = dd;
        if (a === 0x00) for (let k = 0; k < 6; k++) if (dd & (1 << k)) {
          if (dd & 0x80) { if (aOn[k]) { aOn[k] = 0; koff[iA + k].push(tt); } }
          else {
            const st = ((P[0x18 + k] << 8) | P[0x10 + k]) << 8, en = (((P[0x28 + k] << 8) | P[0x20 + k]) + 1) << 8;
            aSmp[k] = hash(mA, st, en); aEnd[k] = tt + (en - st) * 2 / (clk / 432); aOn[k] = 1;
            const ka = { t: tt, s: { smp: aSmp[k] } }; kon[iA + k].push(ka); const kk = k; pend.push(() => { Object.assign(ka.s, { lv: P[0x08 + kk] & 31, pan: P[0x08 + kk] & 0xC0, tot: P[0x01] & 63 }); });
          }
        }
        continue;
      }
      if (a === 0x28 && pt === 0) {
        const sel = dd & 7; if ((sel & 3) === 3) continue; const hc = (sel & 4 ? 3 : 0) + (sel & 3), ops = dd >> 4;
        if (ops && !fon[hc]) { fon[hc] = ops; const kf = { t: tt, s: snapFM(hc), q: seq++ }; kon[hc].push(kf); late15.push([kf, hc]); } else if (!ops && fon[hc]) { fon[hc] = 0; koff[hc].push(tt); koffQ[hc].push(seq++); } else if (ops) fon[hc] = ops;
        continue;
      }
      if (a >= 0xA4 && a < 0xA8) { fh[(pt ? 3 : 0) + a - 0xA4] = dd; continue; }
      if (a >= 0xA0 && a < 0xA4) { const hc = (pt ? 3 : 0) + a - 0xA0; P[a] = dd; P[0xA4 + a - 0xA0] = fh[hc]; continue; }
      P[a] = dd & DTMASK(a);
    }
    const row = [];
    for (let c = 0; c < NFH; c++) { const s = snapFM(c); s.on = fon[c] && audible(s) ? 1 : 0; row.push(s); }
    for (let s = 0; s < 3; s++) row.push(snapSSG(s));
    if (HAS_R) for (let k = 0; k < 6; k++) { if (rOn[k] && t > rOn[k]) rOn[k] = 0; row.push({ on: rOn[k] ? 1 : 0 }); }
    if (HAS_A) for (let k = 0; k < 6; k++) { if (aOn[k] && t > aEnd[k]) aOn[k] = 0; row.push({ on: aOn[k] && (R[1][0x08 + k] & 0xC0) ? 1 : 0, lv: R[1][0x08 + k] & 31, pan: R[1][0x08 + k] & 0xC0, smp: aSmp[k] }); }
    if (HAS_B) { if (B.on && t > B.end) B.on = 0; row.push({ on: B.on && B.r[0x0B] && (CH === '2203' || (B.r[1] & 0xC0)) ? 1 : 0, f: B.on ? 1200 * Math.log2(Math.max(1, ((B.r[0x0A] << 8) | B.r[0x09])) * clk) : 0, vol: B.r[0x0B], pan: B.r[1] & 0xC0, smp: B.smp }); }
    row.g = { lfo: CH === '2203' || CH === 'ay' ? 0 : R[0][0x22], ch3: R[0][0x27] & 0xC0, rtot: HAS_R ? R[0][0x11] & 63 : 0, atot: HAS_A ? R[1][0x01] & 63 : 0, envW };
    S.push(row);
  }
  // notas de duração zero não soam; FM sem portadora audível também não
  for (let c = 0; c < NFH; c++) {
    const keep = [];
    kon[c].forEach(k => { const j = koffQ[c].findIndex(q => q > k.q); const st = S[Math.min(S.length - 1, Math.round((k.t + 0.01) / STEP))]; if ((j >= 0 && koff[c][j] - k.t < 0.004) || !audible((st || [])[c] || k.s)) { if (j >= 0) { koff[c].splice(j, 1); koffQ[c].splice(j, 1); } } else keep.push(k); });
    kon[c] = keep;
  }
  // SSG: notas = começar a soar
  for (let s = 0; s < 3; s++) { let was = 0; S.forEach((row, k) => { const o = row[iS + s].on; if (o && !was) kon[iS + s].push({ t: k * STEP, s: { mode: row[iS + s].mode } }); if (!o && was) koff[iS + s].push(k * STEP); was = o; }); }
  const iD = process.env.DBGC ? +process.env.DBGC : iB; if (process.env.DBGB) console.error("B", kon[iD].filter(k => k.t < +(process.env.DBGB)).map(k => k.t.toFixed(3) + ":" + k.s.vol + "/" + k.s.pan).join(" "), "| off", koff[iD].filter(t => t < +(process.env.DBGB)).map(t => t.toFixed(3)).join(" "));
  return { S, kon, koff, total: V.total };
}
const A = series(fa), Bs = series(fb);
if (process.env.DBGS) { const [c0, t0, t1] = process.env.DBGS.split(",").map(Number); for (let t = t0; t < t1; t += STEP) { const i = Math.round(t / STEP); console.error(t.toFixed(3), JSON.stringify(A.S[i] && A.S[i][c0]), JSON.stringify(Bs.S[i] && Bs.S[i][c0])); } }
const first = X => Math.min(...X.kon.map(k => k.length ? k[0].t : 1e9));
const cands = new Set([0, first(Bs) - first(A)]);
for (let c = 0; c < NCH; c++) if (A.kon[c].length && Bs.kon[c].length) cands.add(Bs.kon[c][0].t - A.kon[c][0].t);
let lag = 0, bestM = -1;
cands.forEach(L0 => { if (Math.abs(L0) > 2) return; let m = 0; for (let c = 0; c < NCH; c++) { const bt = Bs.kon[c].map(k => k.t); A.kon[c].slice(0, 200).forEach(k => { if (bt.some(t => Math.abs(t - L0 - k.t) < 0.02)) m++; }); } if (m > bestM || (m === bestM && Math.abs(L0) < Math.abs(lag))) { bestM = m; lag = L0; } });
if (process.env.LAG != null) lag = +process.env.LAG;
const lagI = Math.round(lag / STEP), t0A = Math.min(first(A), first(Bs));
console.log('atraso B-A ' + (lag * 1000).toFixed(1) + ' ms (' + CH + ')');
const endT = Math.min(A.total, Bs.total - lag);
const secs = J.sections.map((s, k) => ({ name: s.name, t0: Math.max(0, t0A + s.sec - 0.04), t1: Math.min(endT + 0.5, -0.04 + t0A + (k + 1 < J.sections.length ? J.sections[k + 1].sec : J.rows * J.speed / J.hz)) })).map(sc => (sc.t1 <= sc.t0 + 0.1 ? Object.assign(sc, { t1: sc.t0 + 0.1 }) : sc));
let nBad = 0;
secs.forEach(sc => {
  const prob = [];
  for (let c = 0; c < NCH; c++) {
    const C = NM[c] + ' ', fm = c < NFH, ssg = c >= iS && c < iR;
    const ka = A.kon[c].filter(k => k.t >= sc.t0 && k.t < sc.t1), kb = Bs.kon[c].filter(k => k.t - lag >= sc.t0 && k.t - lag < sc.t1);
    const inner = (t) => t >= sc.t0 + 0.05 && t < sc.t1 - 0.05;
    const ta = ka.map(k => k.t), tb = kb.map(k => k.t - lag);
    const uA = ta.filter(x => inner(x) && !tb.some(y => Math.abs(y - x) < 0.035)).length, uB = tb.filter(x => inner(x) && !ta.some(y => Math.abs(y - x) < 0.035)).length;
    if (uA || uB) prob.push(C + 'KEY ON ' + ka.length + ' x ' + kb.length + ' (sem par: ' + uA + ' no A, ' + uB + ' no B)');
    let dtMax = 0, sBad = 0, sEx = '';
    const usedB = new Set(); let jb = 0;
    ka.forEach(k => { let bi = -1, bd = 1e9; while (jb < kb.length && kb[jb].t - lag < k.t - 0.1) jb++; for (let i = jb; i < kb.length && kb[i].t - lag <= k.t + 0.1; i++) { const dd = Math.abs(kb[i].t - lag - k.t); if (!usedB.has(i) && dd < bd) { bd = dd; bi = i; } if (!usedB.has(i)) break; } if (bi < 0 || bd > 0.1) { if (bd > 0.1 && inner(k.t)) dtMax = Math.max(dtMax, Math.min(bd, 1)); return; } usedB.add(bi); const m = kb[bi]; dtMax = Math.max(dtMax, Math.abs(m.t - lag - k.t));
      const keys = fm ? ['alg', 'fb', 'dm', 'env', 'ams'] : Object.keys(k.s);
      let dif = keys.filter(q => String(k.s[q]) !== String(m.s[q]));
      if (dif.length && k.sl && k.sl.some(z => keys.every(q => String(z[q]) === String(m.s[q])))) dif = [];
      if (dif.length) { sBad++; sEx = dif.map(q => q + ' ' + k.s[q] + ' x ' + m.s[q]).join('; '); } });
    if (dtMax > 0.018) prob.push(C + 'tempo da nota até ' + (dtMax * 1000).toFixed(0) + ' ms');
    if (sBad) prob.push(C + 'diferente no KEY ON em ' + sBad + ' nota(s) (' + sEx.slice(0, 150) + ')');
    const oa = A.koff[c].filter(t => t >= sc.t0 && t < sc.t1), ob = Bs.koff[c].map(t => t - lag).filter(t => t >= sc.t0 && t < sc.t1);
    const oA = oa.filter(x => inner(x) && !ob.some(y => Math.abs(y - x) < 0.035)).length, oB = ob.filter(x => inner(x) && !oa.some(y => Math.abs(y - x) < 0.035)).length;
    if ((oA || oB) && (fm || c >= iR)) prob.push(C + 'KEY OFF ' + oa.length + ' x ' + ob.length + ' (sem par: ' + oA + ' no A, ' + oB + ' no B)');
    let n = 0, cents = 0, cMax = 0, tMax = 0, vMax = 0, tvMax = 0, vEx = '', onDiff = 0, pD = 0, pX = '', eD = 0, eX = '';
    for (let t = sc.t0; t < sc.t1; t += STEP) {
      const ia = Math.round(t / STEP), ib = ia + lagI; if (ib >= Bs.S.length || ib < 0 || ia >= A.S.length) break;
      const a = A.S[ia][c], b = Bs.S[ib][c];
      const Wn = 4, near = (X, i0, f) => { for (let d = -Wn; d <= Wn; d++) { const x = X.S[i0 + d], y = X.S[i0 + d - 1]; if (x && y && f(x[c]) !== f(y[c])) return true; } return false; };
      if (a.on !== b.on && !near(A, ia, x => x.on) && !near(Bs, ib, x => x.on)) onDiff++;
      if (!a.on || !b.on) continue;
      n++;
      if (a.f !== undefined && a.f && b.f && !(fm && Math.min(a.hz, b.hz) < 25) /* abaixo de ~25 Hz é inaudível */ && !near(A, ia, x => x.f) && !near(Bs, ib, x => x.f)) { const cc = Math.abs(b.f - a.f); cents += cc; if (cc > cMax) { cMax = cc; tMax = t; } }
      if (fm) {
        if (!near(A, ia, x => x.tl.join()) && !near(Bs, ib, x => x.tl.join())) { let dv = 0; for (let o = 0; o < 4; o++) dv = Math.max(dv, Math.abs(a.tl[o] - b.tl[o])); if (dv > vMax) { vMax = dv; tvMax = t; vEx = a.tl.join('/') + ' x ' + b.tl.join('/'); } }
        if (a.lr !== b.lr && !near(A, ia, x => x.lr) && !near(Bs, ib, x => x.lr)) { pD++; pX = (a.lr >> 6) + ' x ' + (b.lr >> 6); }
        const ek = (x) => x.env + '|' + x.dm + '|' + x.alg + '|' + x.fb + '|' + x.ams;
        if (ek(a) !== ek(b) && !near(A, ia, ek) && !near(Bs, ib, ek)) { eD++; eX = ek(a) + ' x ' + ek(b); }
      } else {
        const vk = x => String(x.vol !== undefined ? x.vol : x.lv);
        if (vk(a) !== vk(b) && !near(A, ia, vk) && !near(Bs, ib, vk)) { const dv = isNaN(+vk(a)) || isNaN(+vk(b)) ? 99 : Math.abs(+vk(a) - +vk(b)); if (dv > vMax) { vMax = dv; tvMax = t; vEx = vk(a) + ' x ' + vk(b); } }
        if (a.pan !== undefined && a.pan !== b.pan && !near(A, ia, x => x.pan) && !near(Bs, ib, x => x.pan)) { pD++; pX = (a.pan >> 6) + ' x ' + (b.pan >> 6); }
        const ek = ssg ? (x => x.mode + '|' + x.nz + '|' + x.env) : (x => x.smp);
        if (ek(a) !== ek(b) && !near(A, ia, ek) && !near(Bs, ib, ek)) { eD++; eX = ek(a) + ' x ' + ek(b); }
      }
    }
    const tolC = c === iB ? 25 : 15;
    if (n && cents / n > 1) prob.push(C + 'altura média ' + (cents / n).toFixed(1) + ' cents (máx ' + cMax.toFixed(0) + ' em ' + tMax.toFixed(2) + ' s)');
    else if (cMax > tolC) prob.push(C + 'altura máx ' + cMax.toFixed(0) + ' cents (em ' + tMax.toFixed(2) + ' s)');
    if (vMax > (c === iB ? 2 : fm ? 1 : 0)) prob.push(C + 'volume até ' + vMax + ' (em ' + tvMax.toFixed(2) + ' s: ' + vEx + ')');
    if (pD * STEP > 0.03) prob.push(C + 'pan diferente por ' + (pD * STEP * 1000).toFixed(0) + ' ms (' + pX + ')');
    if (eD * STEP > 0.03) prob.push(C + (ssg ? 'modo/ruído/envelope' : fm ? 'parâmetros' : 'sample') + ' diferente no meio da nota por ' + (eD * STEP * 1000).toFixed(0) + ' ms (' + eX.slice(0, 160) + ')');
    if (onDiff * STEP > 0.03) prob.push(C + 'soando/calado diferente por ' + (onDiff * STEP * 1000).toFixed(0) + ' ms');
  }
  let gd = {};
  const ga = A.S[Math.round(sc.t0 / STEP)], ge = A.S[Math.min(A.S.length - 1, Math.round(sc.t1 / STEP))], gb = Bs.S[Math.round(sc.t0 / STEP) + lagI], gf = Bs.S[Math.min(Bs.S.length - 1, Math.round(sc.t1 / STEP) + lagI)];
  if (ga && ge && gb && gf && (ge.g.envW - ga.g.envW) !== (gf.g.envW - gb.g.envW)) prob.push('reinícios do envelope do SSG: ' + (ge.g.envW - ga.g.envW) + ' x ' + (gf.g.envW - gb.g.envW));
  for (let t = sc.t0; t < sc.t1; t += STEP) {
    const ia = Math.round(t / STEP), ib = ia + lagI; if (ib >= Bs.S.length || ib < 0 || ia >= A.S.length) break;
    const a = A.S[ia], b = Bs.S[ib];
    if (!a.some(x => x.on) && !b.some(x => x.on)) continue;
    const nearG = (X, i0, k) => { for (let d = -4; d <= 4; d++) { const x = X.S[i0 + d], y = X.S[i0 + d - 1]; if (x && y && x.g[k] !== y.g[k]) return true; } return false; };
    for (const k in a.g) if (k !== 'envW' && a.g[k] !== b.g[k] && !nearG(A, ia, k) && !nearG(Bs, ib, k)) { gd[k] = (gd[k] || 0) + 1; gd[k + '_ex'] = a.g[k] + ' x ' + b.g[k]; }
  }
  // (o volume geral da bateria / ADPCM-A só conta se a música toca bateria / ADPCM-A: o Furnace começa em 3F, o chip em 0)
  const usa = (i0, n) => { for (let k = i0; k < i0 + n; k++) if (A.kon[k].length || Bs.kon[k].length) return true; return false; };
  if (!usa(iR, HAS_R ? 6 : 0)) delete gd.rtot; if (!usa(iA, HAS_A ? 6 : 0)) delete gd.atot;
  for (const k in gd) if (!/_ex$/.test(k) && gd[k] * STEP > 0.03) prob.push('global ' + k + ' diferente por ' + (gd[k] * STEP * 1000).toFixed(0) + ' ms (' + gd[k + '_ex'] + ')');
  if (prob.length) nBad++;
  console.log((prob.length ? '✗ ' : '✓ ') + sc.name + ' (' + sc.t0.toFixed(1) + 's)' + (prob.length ? '\n    ' + prob.join('\n    ') : ''));
});
console.log('\nseções diferentes: ' + nBad + ' de ' + secs.length);
