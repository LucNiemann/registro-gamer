// Compara dois VGM de arcade Sega (YM2151 + SegaPCM; A = exportado do projeto de teste, B = ida e volta) seção por seção,
// canal por canal. uso: node cmparc.js A.vgm B.vgm secoes.json
'use strict';
const fs = require('fs'), zlib = require('zlib');
const [fa, fb, fj] = process.argv.slice(2);
const J = JSON.parse(fs.readFileSync(fj, 'utf8'));
const STEP = 0.005, NF = 8, NP = 16;
const OPO = [0, 16, 8, 24];                 // operadores na ordem do Furnace: M1, C1, M2, C2
const CODE = [0, 1, 2, 2, 3, 4, 5, 5, 6, 7, 8, 8, 9, 10, 11, 11];
function load(f) {
  let d = fs.readFileSync(f); if (d[0] == 0x1f) d = zlib.gunzipSync(d);
  const ver = d.readUInt32LE(8), off = ver >= 0x150 && d.readUInt32LE(0x34) ? 0x34 + d.readUInt32LE(0x34) : 0x40;
  const opmClk = d.readUInt32LE(0x30) & 0x3FFFFFFF, pcmClk = d.length > 0x3C ? d.readUInt32LE(0x38) : 0, ifr = d.length > 0x40 ? d.readUInt32LE(0x3C) : 0;
  const ev = []; let t = 0, p = off; let rom = null;
  for (;;) {
    const c = d[p];
    if (c === 0x66 || p >= d.length) break;
    if (c === 0x54) { ev.push([t, 'opm', d[p + 1], d[p + 2]]); p += 3; }
    else if (c === 0xC0) { ev.push([t, 'pcm', d.readUInt16LE(p + 1), d[p + 3]]); p += 4; }
    else if (c === 0x61) { t += d.readUInt16LE(p + 1); p += 3; }
    else if (c === 0x62) { t += 735; p++; } else if (c === 0x63) { t += 882; p++; }
    else if ((c & 0xF0) === 0x70) { t += (c & 15) + 1; p++; }
    else if ((c & 0xF0) === 0x80) { t += c & 15; p++; }
    else if (c === 0x67) {
      const sz = d.readUInt32LE(p + 3) & 0x7fffffff;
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
  return { ev, rom, opmClk, pcmClk, ifr, total: t / 44100 };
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
  const S = []; let i = 0;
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
      if (e[1] === 'opm') {
        const a = e[2], dd = e[3] & MASKO(e[2]);
        R[a] = dd;
        if (a === 0x19) { if (dd & 0x80) pmd = dd & 0x7F; else amd = dd & 0x7F; }
        if (a === 0x08) { const c = dd & 7, ops = (dd >> 3) & 15;
          if (ops && !on[c]) { on[c] = ops; kon[c].push({ t: tt, s: snap(c), q: seq++ }); } else if (!ops && on[c]) { on[c] = 0; koff[c].push(tt); koffS[c].push(seq++); } else if (ops) on[c] = ops; }
      } else {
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
    for (let c = 0; c < NP; c++) row.push({ on: pOn[c] && (P[2 + 8 * c] | P[3 + 8 * c]) ? 1 : 0, vl: P[2 + 8 * c] & 0x7F, vr: P[3 + 8 * c] & 0x7F, d: P[7 + 8 * c], smp: pSmp[c] });
    row.g = { lfrq: R[0x18], pmd: pmd, amd: amd, wave: R[0x1B] & 3, noise: R[0x0F] };
    S.push(row);
  }
  // notas de duração zero não soam; FM sem portadora audível também não
  for (let c = 0; c < kon.length; c++) {
    const keep = [], dropOff = new Set();
    kon[c].forEach(k => { const j = koffS[c].findIndex(q => q > k.q); if ((j >= 0 && koff[c][j] - k.t < 0.004) || (c < NF && !audible((S[Math.min(S.length - 1, Math.round((k.t + 0.01) / STEP))] || [])[c] || k.s))) { if (j >= 0) dropOff.add(j); } else keep.push(k); });
    kon[c] = keep; koff[c] = koff[c].filter((x, j) => !dropOff.has(j));
  }
  return { S, kon, koff, total: V.total, opmClk: V.opmClk || 3579545, pcmClk: V.pcmClk || 4000000 };
}
// AMD e PMD dividem o registrador 0x19 (bit 7 escolhe): guarda os dois
function series2(f) { return series(f); }
const A = series2(fa), B = series2(fb);
const first = X => Math.min(...X.kon.map(k => k.length ? k[0].t : 1e9));
const cands = new Set([0, first(B) - first(A)]);
for (let c = 0; c < A.kon.length; c++) if (A.kon[c].length && B.kon[c].length) cands.add(B.kon[c][0].t - A.kon[c][0].t);
let lag = 0, bestM = -1;
cands.forEach(L0 => { if (Math.abs(L0) > 2) return; let m = 0; for (let c = 0; c < A.kon.length; c++) { const bt = B.kon[c].map(k => k.t); A.kon[c].slice(0, 200).forEach(k => { if (bt.some(t => Math.abs(t - L0 - k.t) < 0.02)) m++; }); } if (m > bestM || (m === bestM && Math.abs(L0) < Math.abs(lag))) { bestM = m; lag = L0; } });
const lagI = Math.round(lag / STEP), t0A = Math.min(first(A), first(B));
console.log('atraso B-A ' + (lag * 1000).toFixed(1) + ' ms; relógio do YM2151 ' + A.opmClk + ' x ' + B.opmClk + '; SegaPCM ' + A.pcmClk + ' x ' + B.pcmClk);
// altura em cents absolutos (o relógio entra: o B pode estar em outro relógio com a nota compensada)
const centsFM = (X, s) => 100 * s + 1200 * Math.log2(X.opmClk);
const centsPCM = (X, d) => d ? 1200 * Math.log2(X.pcmClk * d) : 0;
const endT = Math.min(A.total, B.total - lag);
const secs = J.sections.map((s, k) => ({ name: s.name, t0: Math.max(0, t0A + s.sec - 0.04), t1: Math.min(endT + 0.5, -0.04 + t0A + (k + 1 < J.sections.length ? J.sections[k + 1].sec : J.rows * J.speed / J.hz)) })).map(sc => (sc.t1 <= sc.t0 + 0.1 ? Object.assign(sc, { t1: sc.t0 + 0.1 }) : sc));
let nBad = 0;
const NM = []; for (let c = 0; c < NF; c++) NM.push('FM' + (c + 1)); for (let c = 0; c < NP; c++) NM.push('PCM' + (c + 1));
secs.forEach(sc => {
  const prob = [];
  for (let c = 0; c < NF + NP; c++) {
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
    if (dtMax > 0.018) prob.push(C + 'tempo da nota até ' + (dtMax * 1000).toFixed(0) + ' ms');
    if (sBad) prob.push(C + (c < NF ? 'instrumento' : 'sample') + ' diferente no KEY ON em ' + sBad + ' nota(s) (' + sEx.slice(0, 150) + ')');
    const oa = A.koff[c].filter(t => t >= sc.t0 && t < sc.t1), ob = B.koff[c].map(t => t - lag).filter(t => t >= sc.t0 && t < sc.t1);
    const oA = oa.filter(x => inner(x) && !ob.some(y => Math.abs(y - x) < 0.035)).length, oB = ob.filter(x => inner(x) && !oa.some(y => Math.abs(y - x) < 0.035)).length;
    if (oA || oB) prob.push(C + 'KEY OFF ' + oa.length + ' x ' + ob.length + ' (sem par: ' + oA + ' no A, ' + oB + ' no B)');
    let n = 0, cents = 0, cMax = 0, tMax = 0, vMax = 0, tvMax = 0, vEx = '', onDiff = 0, pD = 0, pX = '', eD = 0, eX = '';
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
        if (ek(a) !== ek(b) && !near(A, ia, ek) && !near(B, ib, ek)) { eD++; eX = ek(a) + ' x ' + ek(b); }
      } else {
        if (!near(A, ia, x => x.d) && !near(B, ib, x => x.d) && a.d && b.d) { const cc = Math.abs(centsPCM(B, b.d) - centsPCM(A, a.d)); cents += cc; if (cc > cMax) { cMax = cc; tMax = t; } }
        if (!near(A, ia, x => x.vl + '/' + x.vr) && !near(B, ib, x => x.vl + '/' + x.vr)) { const dv = Math.max(Math.abs(a.vl - b.vl), Math.abs(a.vr - b.vr)); if (dv > vMax) { vMax = dv; tvMax = t; vEx = a.vl + '/' + a.vr + ' x ' + b.vl + '/' + b.vr; } }
        if (a.smp !== b.smp && !near(A, ia, x => x.smp) && !near(B, ib, x => x.smp)) { eD++; eX = 'sample ' + a.smp + ' x ' + b.smp; }
      }
    }
    // o delta do SegaPCM tem passo de 1/128: até ~1/2 passo de erro é o próprio chip
    const tolC = c < NF ? 15 : 60;
    if (n && cents / n > (c < NF ? 1 : 10)) prob.push(C + 'altura média ' + (cents / n).toFixed(1) + ' cents (máx ' + cMax.toFixed(0) + ' em ' + tMax.toFixed(2) + ' s)');
    else if (cMax > tolC) prob.push(C + 'altura máx ' + cMax.toFixed(0) + ' cents (em ' + tMax.toFixed(2) + ' s)');
    if (vMax > (c < NF ? 1 : 2)) prob.push(C + 'volume até ' + vMax + (c < NF ? ' passos de TL' : '/127') + ' (em ' + tvMax.toFixed(2) + ' s: ' + vEx + ')');
    if (pD * STEP > 0.03) prob.push(C + 'pan diferente por ' + (pD * STEP * 1000).toFixed(0) + ' ms (' + pX + ')');
    if (eD * STEP > 0.03) prob.push(C + 'parâmetros diferentes no meio da nota por ' + (eD * STEP * 1000).toFixed(0) + ' ms (' + eX.slice(0, 160) + ')');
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
