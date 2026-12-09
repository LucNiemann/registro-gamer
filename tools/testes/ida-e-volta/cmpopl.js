// Compara dois VGM da família OPL (YM2413/OPLL, YM3812/OPL2, YMF262/OPL3; A = exportado do projeto de teste,
// B = ida e volta) seção por seção, canal por canal do chip (FM e as 5 peças da bateria).
// uso: node cmpopl.js A.vgm B.vgm secoes.json   depuração: DBGS=canal,t0,t1 (estado lado a lado), LAG=s (atraso fixo)
'use strict';
const fs = require('fs'), zlib = require('zlib');
const [fa, fb, fj] = process.argv.slice(2);
const J = JSON.parse(fs.readFileSync(fj, 'utf8'));
const STEP = 0.005;
const CH = J.chip, OPLL = /opll/.test(CH), OPL3 = /opl3/.test(CH);
const NFH = OPL3 ? 18 : 9;                                  // canais de FM do chip
const DR = ['BD', 'SD', 'TOM', 'TC', 'HH'];
const NM = []; for (let c = 0; c < NFH; c++) NM.push('FM' + (c + 1)); DR.forEach(n => NM.push('Bateria ' + n));
const NCH = NM.length, iD = NFH;
const OPOFF = [0, 1, 2, 8, 9, 10, 16, 17, 18];
function load(f) {
  let d = fs.readFileSync(f); if (d[0] == 0x1f) d = zlib.gunzipSync(d);
  const ver = d.readUInt32LE(8), off = ver >= 0x150 && d.readUInt32LE(0x34) ? 0x34 + d.readUInt32LE(0x34) : 0x40;
  const u = (o) => o + 4 <= off ? d.readUInt32LE(o) : 0;
  const clk = OPLL ? u(0x10) & 0x3FFFFFFF : OPL3 ? u(0x5C) & 0x3FFFFFFF : u(0x50) & 0x3FFFFFFF;
  const ev = []; let t = 0, p = off;
  for (;;) {
    const c = d[p];
    if (c === 0x66 || p >= d.length) break;
    if (c === 0x51 || c === 0x5A) { ev.push([t, 0, d[p + 1], d[p + 2]]); p += 3; }
    else if (c === 0x5E || c === 0x5F) { ev.push([t, c - 0x5E, d[p + 1], d[p + 2]]); p += 3; }
    else if (c === 0x61) { t += d.readUInt16LE(p + 1); p += 3; }
    else if (c === 0x62) { t += 735; p++; } else if (c === 0x63) { t += 882; p++; }
    else if ((c & 0xF0) === 0x70) { t += (c & 15) + 1; p++; }
    else if ((c & 0xF0) === 0x80) { t += c & 15; p++; }
    else if (c === 0x67) { p += 7 + (d.readUInt32LE(p + 3) & 0x7fffffff); }
    else if (c === 0x4F || c === 0x50) p += 2;
    else if (c >= 0x30 && c <= 0x3F) p += 2; else if (c >= 0x40 && c <= 0x5F) p += 3;
    else if (c >= 0xA0 && c <= 0xBF) p += 3;
    else if (c >= 0xC0 && c <= 0xDF) p += 4; else if (c >= 0xE0 && c <= 0xFF) p += 5;
    else if (c >= 0x90 && c <= 0x95) p += [5, 5, 6, 11, 2, 5][c - 0x90];
    else { console.error('comando desconhecido', c.toString(16), 'em', p.toString(16)); break; }
  }
  return { ev, clk, total: t / 44100 };
}
const cents = (fn, blk) => fn ? 1200 * Math.log2(fn * Math.pow(2, blk)) : 0;
function series(f) {
  const V = load(f), SECS = V.total + 0.5, clk = V.clk || 3579545, rate = OPL3 ? clk / 288 : clk / 72;
  const R = [new Uint8Array(256), new Uint8Array(256)];
  const kon = [], koff = [], koffQ = []; let seq = 0; for (let c = 0; c < NCH; c++) { kon.push([]); koff.push([]); koffQ.push([]); }
  const pend = []; let pendT = -1; const late = [];
  const on = new Array(NCH).fill(0);
  // ---------- OPL / OPL2 / OPL3 ----------
  const four = (hc) => OPL3 && (hc % 9) < 3 && ((R[1][0x04] >> ((hc >= 9 ? 3 : 0) + hc % 9)) & 1) && (R[1][0x05] & 1);
  const second = (hc) => OPL3 && (hc % 9) >= 3 && (hc % 9) < 6 && four(hc - 3);
  const rhythm = () => !OPLL && (R[0][0xBD] & 0x20);
  const opReg = (P, o) => ({ r20: P[0x20 + o], ksl: P[0x40 + o] >> 6, tl: P[0x40 + o] & 63, r60: P[0x60 + o], r80: P[0x80 + o], ws: OPL3 || (R[0][0x01] & 0x20) ? P[0xE0 + o] & (OPL3 ? 7 : 3) : 0 });
  const snapOPL = (hc) => {
    const P = R[hc >= 9 ? 1 : 0], b = hc % 9, f4 = four(hc);
    const chs = f4 ? [b, b + 3] : [b];
    const ops = []; chs.forEach(x => { ops.push(opReg(P, OPOFF[x])); ops.push(opReg(P, OPOFF[x] + 3)); });
    const c1 = P[0xC0 + b] & 1, c2 = f4 ? P[0xC0 + b + 3] & 1 : 0, alg = f4 ? c1 | (c2 << 1) : c1;
    const car = f4 ? [[3], [0, 3], [1, 3], [0, 2, 3]][alg] : alg ? [0, 1] : [1];
    const fn = P[0xA0 + b] | ((P[0xB0 + b] & 3) << 8), blk = (P[0xB0 + b] >> 2) & 7;
    return { alg: (f4 ? '4:' : '') + alg, fb: (P[0xC0 + b] >> 1) & 7, car, lr: OPL3 ? P[0xC0 + b] & 0xF0 : 0x30,
      dm: ops.map(o => o.r20 + '/' + o.ksl).join(','), env: ops.map(o => o.r60 + '.' + o.r80).join(','), ws: ops.map(o => o.ws).join(','), tl: ops.map(o => o.tl),
      f: cents(fn, blk), hz: fn * Math.pow(2, blk) * rate / 1048576 };
  };
  const audOPL = (s) => { const ar = s.env.split(',').map(x => +x.split('.')[0] >> 4); return s.car.some(i => s.tl[i] < 63 && ar[i] > 0) && (s.lr & 0x30); };
  // bateria do OPL: BD = canal 7 (2 operadores), SD = op2 do 8, TOM = op1 do 9, TC = op2 do 9, HH = op1 do 8
  const DRO = [[OPOFF[6], OPOFF[6] + 3], [OPOFF[7] + 3], [OPOFF[8]], [OPOFF[8] + 3], [OPOFF[7]]], DRC = [6, 7, 8, 8, 7], DRB = [16, 8, 4, 2, 1];
  const snapDrOPL = (k) => {
    const P = R[0], b = DRC[k], ops = DRO[k].map(o => opReg(P, o));
    const fn = P[0xA0 + b] | ((P[0xB0 + b] & 3) << 8), blk = (P[0xB0 + b] >> 2) & 7;
    return { dm: ops.map(o => o.r20 + '/' + o.ksl).join(','), env: ops.map(o => o.r60 + '.' + o.r80).join(','), ws: ops.map(o => o.ws).join(','),
      vol: ops.map(o => o.tl).join('/'), alg: k ? '-' : P[0xC0 + 6] & 1, fb: k ? '-' : (P[0xC0 + 6] >> 1) & 7, f: cents(fn, blk), hz: fn * Math.pow(2, blk) * rate / 1048576, lr: OPL3 ? P[0xC0 + b] & 0xF0 : 0x30 };
  };
  // ---------- OPLL ----------
  const RL = R[0];
  const snapOPLL = (c) => {
    const fn = RL[0x10 + c] | ((RL[0x20 + c] & 1) << 8), blk = (RL[0x20 + c] >> 1) & 7, inst = RL[0x30 + c] >> 4;
    return { inst, patch: inst ? '-' : Array.from(RL.subarray(0, 8)).map(x => x.toString(16)).join('.'), sus: (RL[0x20 + c] >> 5) & 1, vol: RL[0x30 + c] & 15,
      f: cents(fn, blk), hz: fn * Math.pow(2, blk) * clk / 72 / 524288 };
  };
  const DRV = [() => RL[0x36] & 15, () => RL[0x37] & 15, () => RL[0x38] >> 4, () => RL[0x38] & 15, () => RL[0x37] >> 4];
  const snapDrOPLL = (k) => { const c = DRC[k], fn = RL[0x10 + c] | ((RL[0x20 + c] & 1) << 8), blk = (RL[0x20 + c] >> 1) & 7; return { vol: DRV[k](), f: cents(fn, blk), hz: fn * Math.pow(2, blk) * clk / 72 / 524288 }; };
  const rhyL = () => OPLL && (RL[0x0E] & 0x20);
  // ---------- estado: quem está tocando ----------
  function melOn(hc) {
    if (OPLL) return !(rhyL() && hc >= 6) && (RL[0x20 + hc] & 0x10) ? 1 : 0;
    if (second(hc) || (rhythm() && hc >= 6 && hc < 9)) return 0;
    return (R[hc >= 9 ? 1 : 0][0xB0 + hc % 9] & 0x20) ? 1 : 0;
  }
  function drOn(k) {
    if (OPLL) return rhyL() && (RL[0x0E] & DRB[k]) ? 1 : 0;
    return rhythm() && ((R[0][0xBD] & DRB[k]) || (R[0][0xB0 + DRC[k]] & 0x20)) ? 1 : 0;
  }
  const snap = (c) => c < NFH ? (OPLL ? snapOPLL(c) : snapOPL(c)) : (OPLL ? snapDrOPLL(c - NFH) : snapDrOPL(c - NFH));
  function scan(tt) {
    for (let c = 0; c < NCH; c++) {
      const o = c < NFH ? melOn(c) : drOn(c - NFH);
      if (o && !on[c]) { const k = { t: tt, s: null, q: seq++ }; kon[c].push(k); const cc = c; pend.push(() => { k.s = snap(cc); }); late.push([k, c, tt]); }
      else if (!o && on[c]) { koff[c].push(tt); koffQ[c].push(seq++); }
      on[c] = o;
    }
  }
  const S = []; let i = 0, retrig = [];
  for (let t = 0; t < SECS; t += STEP) {
    for (let q = late.length - 1; q >= 0; q--) { const Lk = late[q][0]; (Lk.sl || (Lk.sl = [])).push(snap(late[q][1])); if (t >= late[q][2] + 0.02) late.splice(q, 1); }
    for (; i < V.ev.length && V.ev[i][0] / 44100 <= t; i++) {
      const e = V.ev[i], tt = e[0] / 44100, pt = e[1], a = e[2], dd = e[3];
      if (e[0] !== pendT) { scan(pendT / 44100); pend.forEach(fn => fn()); pend.length = 0; }
      pendT = e[0];
      const P = R[pt], old = P[a];
      // (desligar e religar a nota no mesmo instante é um novo KEY ON)
      if (!OPLL && a >= 0xB0 && a < 0xB9 && (old & 0x20) && !(dd & 0x20)) retrig.push((pt ? 9 : 0) + a - 0xB0);
      if (OPLL && a >= 0x20 && a < 0x29 && (old & 0x10) && !(dd & 0x10)) retrig.push(a - 0x20);
      if (!OPLL && a === 0xBD && pt === 0) for (let k = 0; k < 5; k++) if ((old & DRB[k]) && !(dd & DRB[k])) retrig.push(NFH + k);
      if (OPLL && a === 0x0E) for (let k = 0; k < 5; k++) if ((old & DRB[k]) && !(dd & DRB[k])) retrig.push(NFH + k);
      P[a] = dd;
      if (retrig.length) { retrig.forEach(c => { if (on[c]) { koff[c].push(tt); koffQ[c].push(seq++); on[c] = 0; } }); retrig = []; }
    }
    if (pendT >= 0) { scan(pendT / 44100); pend.forEach(fn => fn()); pend.length = 0; }
    const row = [];
    for (let c = 0; c < NCH; c++) {
      const s = snap(c);
      s.on = on[c] ? 1 : 0;
      if (!OPLL && c < NFH && s.on && !audOPL(s)) s.on = 0;
      if (!OPLL && c >= NFH && s.on && !(s.lr & 0x30)) s.on = 0;
      row.push(s);
    }
    // (o modo ritmo do OPLL ligado sem bateria tocando não soa: muitos jogos o desligam entre as batidas)
    row.g = OPLL ? {} : { bd: R[0][0xBD] & 0xE0, wse: OPL3 ? 0 : R[0][0x01] & 0x20, new3: OPL3 ? R[1][0x05] & 1 : 0, m4: OPL3 ? R[1][0x04] & 0x3F : 0 };
    S.push(row);
  }
  // notas de duração zero não soam; FM sem portadora audível também não
  for (let c = 0; c < NCH; c++) {
    const keep = [];
    kon[c].forEach(k => { const j = koffQ[c].findIndex(q => q > k.q); const st = S[Math.min(S.length - 1, Math.round((k.t + 0.01) / STEP))];
      const dur = j >= 0 ? koff[c][j] - k.t : 1e9;
      // (audível em algum momento dos primeiros 50 ms: nota que começa muda e sobe o volume logo depois também conta)
      let aud = false; if (!OPLL && c < NFH) { const tEnd = Math.min(k.t + 0.05, k.t + dur); for (let tq = k.t + 0.005; tq <= tEnd + 1e-9 && !aud; tq += STEP) { const sq = S[Math.round(tq / STEP)]; if (sq && audOPL(sq[c])) aud = true; } if (!aud && audOPL((st || [])[c] || k.s)) aud = true; } else aud = true;
      if (dur < 0.004 || !aud) { if (j >= 0) { koff[c].splice(j, 1); koffQ[c].splice(j, 1); } } else keep.push(k); });
    kon[c] = keep;
  }
  return { S, kon, koff, total: V.total };
}
const A = series(fa), Bs = series(fb);
if (process.env.DBGK) { const [c0, t0, t1] = process.env.DBGK.split(',').map(Number); [['A', A], ['B', Bs]].forEach(([nm, X]) => console.error(nm, 'on', X.kon[c0].filter(k => k.t >= t0 && k.t <= t1).map(k => k.t.toFixed(4)).join(' '), '| off', X.koff[c0].filter(t => t >= t0 && t <= t1).map(t => t.toFixed(4)).join(' '))); }
if (process.env.DBGS) { const [c0, t0, t1] = process.env.DBGS.split(',').map(Number); for (let t = t0; t < t1; t += STEP) { const i = Math.round(t / STEP); const pr = x => x && JSON.stringify(Object.assign({}, x, { car: undefined, hz: undefined })); console.error(t.toFixed(3), pr(A.S[i] && A.S[i][c0]), pr(Bs.S[i] && Bs.S[i][c0])); } }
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
    const C = NM[c] + ' ', fm = c < NFH;
    const ka = A.kon[c].filter(k => k.t >= sc.t0 && k.t < sc.t1), kb = Bs.kon[c].filter(k => k.t - lag >= sc.t0 && k.t - lag < sc.t1);
    const inner = (t) => t >= sc.t0 + 0.05 && t < sc.t1 - 0.05;
    const ta = ka.map(k => k.t), tb = kb.map(k => k.t - lag);
    const uA = ta.filter(x => inner(x) && !tb.some(y => Math.abs(y - x) < 0.035)).length, uB = tb.filter(x => inner(x) && !ta.some(y => Math.abs(y - x) < 0.035)).length;
    if (uA || uB) prob.push(C + 'KEY ON ' + ka.length + ' x ' + kb.length + ' (sem par: ' + uA + ' no A, ' + uB + ' no B)');
    let dtMax = 0, sBad = 0, sEx = '';
    const usedB = new Set(); let jb = 0;
    const keys = OPLL ? (fm ? ['inst', 'patch', 'sus'] : []) : ['alg', 'fb', 'dm', 'env', 'ws'];
    ka.forEach(k => { let bi = -1, bd = 1e9; while (jb < kb.length && kb[jb].t - lag < k.t - 0.1) jb++; for (let i = jb; i < kb.length && kb[i].t - lag <= k.t + 0.1; i++) { const dd = Math.abs(kb[i].t - lag - k.t); if (!usedB.has(i) && dd < bd) { bd = dd; bi = i; } if (!usedB.has(i)) break; } if (bi < 0 || bd > 0.1) { if (bd > 0.1 && inner(k.t)) dtMax = Math.max(dtMax, Math.min(bd, 1)); return; } usedB.add(bi); const m = kb[bi]; dtMax = Math.max(dtMax, Math.abs(m.t - lag - k.t));
      let dif = keys.filter(q => String(k.s[q]) !== String(m.s[q]));
      if (dif.length && k.sl && k.sl.some(z => keys.every(q => String(z[q]) === String(m.s[q])))) dif = [];
      if (dif.length) { sBad++; sEx = dif.map(q => q + ' ' + k.s[q] + ' x ' + m.s[q]).join('; '); } });
    // (tempo: distância de cada nota do A até a nota mais perto do B — o pareamento em ordem se perdia em notas de 16 em 16 ms
    // e acusava 1000 ms sem nenhuma nota fora do lugar; Street Fighter II, M. Bison)
    dtMax = 0; ta.forEach(x => { if (!inner(x)) return; let m = 1; tb.forEach(y => { const dd = Math.abs(y - x); if (dd < m) m = dd; }); if (m < 0.1 && m > dtMax) dtMax = m; });
    if (dtMax > 0.018) prob.push(C + 'tempo da nota até ' + (dtMax * 1000).toFixed(0) + ' ms');
    if (sBad) prob.push(C + 'diferente no KEY ON em ' + sBad + ' nota(s) (' + sEx.slice(0, 180) + ')');
    const oa = A.koff[c].filter(t => t >= sc.t0 && t < sc.t1), ob = Bs.koff[c].map(t => t - lag).filter(t => t >= sc.t0 && t < sc.t1);
    const oA = oa.filter(x => inner(x) && !ob.some(y => Math.abs(y - x) < 0.035)).length, oB = ob.filter(x => inner(x) && !oa.some(y => Math.abs(y - x) < 0.035)).length;
    if (oA || oB) prob.push(C + 'KEY OFF ' + oa.length + ' x ' + ob.length + ' (sem par: ' + oA + ' no A, ' + oB + ' no B)');
    let n = 0, cs = 0, cMax = 0, tMax = 0, vMax = 0, tvMax = 0, vEx = '', onDiff = 0, pD = 0, pX = '', eD = 0, eX = '';
    for (let t = sc.t0; t < sc.t1; t += STEP) {
      const ia = Math.round(t / STEP), ib = ia + lagI; if (ib >= Bs.S.length || ib < 0 || ia >= A.S.length) break;
      const a = A.S[ia][c], b = Bs.S[ib][c];
      const Wn = 4, near = (X, i0, f) => { for (let d = -Wn; d <= Wn; d++) { const x = X.S[i0 + d], y = X.S[i0 + d - 1]; if (x && y && f(x[c]) !== f(y[c])) return true; } return false; };
      if (a.on !== b.on && !near(A, ia, x => x.on) && !near(Bs, ib, x => x.on)) onDiff++;
      if (!a.on || !b.on) continue;
      n++;
      if (a.f && b.f && !(Math.min(a.hz, b.hz) < 25) && !near(A, ia, x => x.f) && !near(Bs, ib, x => x.f)) { const cc = Math.abs(b.f - a.f); cs += cc; if (cc > cMax) { cMax = cc; tMax = t; } }
      const vk = x => x.tl ? x.tl.join('/') : String(x.vol);
      if (vk(a) !== vk(b) && !near(A, ia, vk) && !near(Bs, ib, vk)) { const va = vk(a).split('/').map(Number), vb = vk(b).split('/').map(Number); let dv = va.length !== vb.length ? 99 : 0; va.forEach((x, k) => { dv = Math.max(dv, Math.abs(x - vb[k])); }); if (dv > vMax) { vMax = dv; tvMax = t; vEx = vk(a) + ' x ' + vk(b); } }
      if (a.lr !== undefined && a.lr !== b.lr && !near(A, ia, x => x.lr) && !near(Bs, ib, x => x.lr)) { pD++; pX = (a.lr >> 4) + ' x ' + (b.lr >> 4); }
      const ek = (x) => keys.map(q => x[q]).join('|');
      if (keys.length && ek(a) !== ek(b) && !near(A, ia, ek) && !near(Bs, ib, ek)) { eD++; eX = ek(a) + ' x ' + ek(b); }
    }
    if (n && cs / n > 1) prob.push(C + 'altura média ' + (cs / n).toFixed(1) + ' cents (máx ' + cMax.toFixed(0) + ' em ' + tMax.toFixed(2) + ' s)');
    else if (cMax > 15) prob.push(C + 'altura máx ' + cMax.toFixed(0) + ' cents (em ' + tMax.toFixed(2) + ' s)');
    if (vMax > (OPLL ? 0 : 1)) prob.push(C + 'volume até ' + vMax + ' (em ' + tvMax.toFixed(2) + ' s: ' + vEx + ')');
    if (pD * STEP > 0.03) prob.push(C + 'pan diferente por ' + (pD * STEP * 1000).toFixed(0) + ' ms (' + pX + ')');
    if (eD * STEP > 0.03) prob.push(C + 'parâmetros diferentes no meio da nota por ' + (eD * STEP * 1000).toFixed(0) + ' ms (' + eX.slice(0, 200) + ')');
    if (onDiff * STEP > 0.03) prob.push(C + 'soando/calado diferente por ' + (onDiff * STEP * 1000).toFixed(0) + ' ms');
  }
  const gd = {};
  for (let t = sc.t0; t < sc.t1; t += STEP) {
    const ia = Math.round(t / STEP), ib = ia + lagI; if (ib >= Bs.S.length || ib < 0 || ia >= A.S.length) break;
    const a = A.S[ia], b = Bs.S[ib];
    if (!a.some(x => x.on) && !b.some(x => x.on)) continue;
    const nearG = (X, i0, k) => { for (let d = -4; d <= 4; d++) { const x = X.S[i0 + d], y = X.S[i0 + d - 1]; if (x && y && x.g[k] !== y.g[k]) return true; } return false; };
    for (const k in a.g) if (a.g[k] !== b.g[k] && !nearG(A, ia, k) && !nearG(Bs, ib, k)) { gd[k] = (gd[k] || 0) + 1; gd[k + '_ex'] = a.g[k] + ' x ' + b.g[k]; }
  }
  for (const k in gd) if (!/_ex$/.test(k) && gd[k] * STEP > 0.03) prob.push('global ' + k + ' diferente por ' + (gd[k] * STEP * 1000).toFixed(0) + ' ms (' + gd[k + '_ex'] + ')');
  if (prob.length) nBad++;
  console.log((prob.length ? '✗ ' : '✓ ') + sc.name + ' (' + sc.t0.toFixed(1) + 's)' + (prob.length ? '\n    ' + prob.join('\n    ') : ''));
});
console.log('\nseções diferentes: ' + nBad + ' de ' + secs.length);
