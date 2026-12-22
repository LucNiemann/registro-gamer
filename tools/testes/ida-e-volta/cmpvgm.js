// Compara dois VGM de Mega Drive (A = exportado do projeto de teste, B = ida e volta) seção por seção, canal por canal
// (registradores do YM2612 e do SN76489). uso: node cmpvgm.js A.vgm B.vgm secoes.json
'use strict';
let OUV = null;   // o que se ouve no FM 6 (calculado uma vez)
const fs = require('fs'), zlib = require('zlib');
const [fa, fb, fj] = process.argv.slice(2);
const J = JSON.parse(fs.readFileSync(fj, 'utf8'));
const STEP = 0.005, NF = 6, NS = 4;
const CHO = [0, 1, 2, 0x100, 0x101, 0x102];          // endereço base de cada canal FM
const OPO = [0, 8, 4, 12];                            // operadores 1-4 (ordem do Furnace)
function load(f) {
  let d = fs.readFileSync(f); if (d[0] == 0x1f) d = zlib.gunzipSync(d);
  const ver = d.readUInt32LE(8), off = ver >= 0x150 && d.readUInt32LE(0x34) ? 0x34 + d.readUInt32LE(0x34) : 0x40;
  const ev = []; let t = 0, p = off, pcmPos = 0; const blocks = [];
  const W = (x) => { t += x; };
  for (;;) {
    const c = d[p];
    if (c === 0x66 || p >= d.length) break;
    if (c === 0x52 || c === 0x53) { ev.push([t, 'ym', ((c - 0x52) << 8) | d[p + 1], d[p + 2]]); p += 3; }
    else if (c === 0x50) { ev.push([t, 'sn', d[p + 1]]); p += 2; }
    else if (c === 0x4F) p += 2;
    else if (c === 0x61) { W(d.readUInt16LE(p + 1)); p += 3; }
    else if (c === 0x62) { W(735); p++; } else if (c === 0x63) { W(882); p++; }
    else if ((c & 0xF0) === 0x70) { W((c & 15) + 1); p++; }
    else if ((c & 0xF0) === 0x80) { ev.push([t, 'dac', pcmPos++]); W(c & 15); p++; }
    else if (c === 0xE0) { pcmPos = d.readUInt32LE(p + 1); p += 5; }
    else if (c === 0x67) { const sz = d.readUInt32LE(p + 3) & 0x7fffffff; blocks.push({ type: d[p + 2], data: d.subarray(p + 7, p + 7 + sz) }); p += 7 + sz; }
    else if (c === 0x90) p += 5; else if (c === 0x91) p += 5;
    else if (c === 0x92) { ev.push([t, 'sfreq', d[p + 1], d.readUInt32LE(p + 2)]); p += 6; }
    else if (c === 0x93) { ev.push([t, 'sstart', d[p + 1], d.readUInt32LE(p + 2), d[p + 6], d.readUInt32LE(p + 7)]); p += 11; }
    else if (c === 0x94) { ev.push([t, 'sstop', d[p + 1]]); p += 2; }
    else if (c === 0x95) { ev.push([t, 'sfast', d[p + 1], d.readUInt16LE(p + 2), d[p + 4]]); p += 5; }
    else if (c >= 0x30 && c <= 0x3F) p += 2; else if (c >= 0x40 && c <= 0x4E) p += 3;
    else if (c >= 0x51 && c <= 0x5F) p += 3; else if (c >= 0xA0 && c <= 0xBF) p += 3;
    else if (c >= 0xC0 && c <= 0xDF) p += 4; else if (c >= 0xE1 && c <= 0xFF) p += 5;
    else { console.error('comando desconhecido', c.toString(16), 'em', p.toString(16)); break; }
  }
  return { ev, blocks, total: t / 44100 };
}
function series(f) {
  const V = load(f), SECS = V.total + 0.5;
  const ym = new Uint8Array(0x200), on = new Array(NF).fill(0), kon = [], koff = [];
  for (let c = 0; c < NF + NS; c++) { kon.push([]); koff.push([]); }
  const sn = { per: [0, 0, 0], vol: [15, 15, 15, 15], noise: 0, latch: 0 }, snOn = [0, 0, 0, 0];
  const dacEv = []; let dacW = 0, streamOn = 0, seq = 0; const koffS = []; for (let c = 0; c < NF + NS; c++) koffS.push([]);
  const S = []; let i = 0; const late15 = [];
  const snap = (c) => { // parâmetros do canal FM
    const b = CHO[c] & 0x100, k = CHO[c] & 3, o = OPO.map(x => b + x + k);
    return { alg: ym[b + 0xB0 + k], lr: ym[b + 0xB4 + k], dm: o.map(a => { const v = ym[0x30 + a]; return (v & 0x70) === 0x40 ? v & 0x0F : v; }).join(','), tl: o.map(a => ym[0x40 + a]),
      env: o.map(a => [ym[0x50 + a], ym[0x60 + a], ym[0x70 + a], ym[0x80 + a], ym[0x90 + a]].join('.')).join(','),
      f: (ym[b + 0xA4 + k] & 0x3F) << 8 | ym[b + 0xA0 + k] };
  };
  for (let t = 0; t < SECS; t += STEP) {
    // (como o instrumento ficou até 20 ms depois do KEY ON: o Furnace não troca parâmetro depois da nota na mesma linha e o
    // importador põe essas trocas no instrumento da nota)
    for (let q = late15.length - 1; q >= 0; q--) { const L = late15[q][0]; const z9 = snap(late15[q][1]); z9.dt9 = t - L.t; (L.sl || (L.sl = [])).push(z9); if (t >= L.t + 0.045) late15.splice(q, 1); }
    for (; i < V.ev.length && V.ev[i][0] / 44100 <= t; i++) {
      const e = V.ev[i], tt = e[0] / 44100;
      if (e[1] === 'ym') {
        const a = e[2], dd0 = e[3], lo = a & 0xFF;
        // bits que o YM2612 ignora (o jogo às vezes grava lixo neles; o Furnace grava zero)
        const MASK = lo >= 0x30 && lo < 0x40 ? 0x7F : lo >= 0x40 && lo < 0x50 ? 0x7F : lo >= 0x50 && lo < 0x60 ? 0xDF : lo >= 0x60 && lo < 0x70 ? 0x9F : lo >= 0x70 && lo < 0x80 ? 0x1F : lo >= 0x90 && lo < 0xA0 ? 0x0F : lo >= 0xB0 && lo < 0xB4 ? 0x3F : lo >= 0xB4 && lo < 0xB8 ? 0xF7 : 0xFF;
        const dd = dd0 & MASK; ym[a] = dd;
        if (a === 0x28) { const k = dd & 7, c = k < 3 ? k : k - 1; if (k === 3 || k === 7) continue;
          const ops = dd >> 4; if (ops && !on[c]) { on[c] = ops; const kf = { t: tt, s: snap(c), q: seq++ }; kon[c].push(kf); late15.push([kf, c]); } else if (!ops && on[c]) { on[c] = 0; koff[c].push(tt); koffS[c].push(seq++); } else if (ops) on[c] = ops; }
        if (a === 0x2A) dacW++;
      } else if (e[1] === 'sn') {
        const dd = e[2];
        if (dd & 0x80) { sn.latch = (dd >> 4) & 7; const ch = sn.latch >> 1;
          if (sn.latch & 1) sn.vol[ch] = dd & 15; else if (ch === 3) sn.noise = dd & 7; else sn.per[ch] = (sn.per[ch] & 0x3F0) | (dd & 15); }
        else { const ch = sn.latch >> 1; if (sn.latch & 1) sn.vol[ch] = dd & 15; else if (ch < 3) sn.per[ch] = (sn.per[ch] & 15) | ((dd & 0x3F) << 4); }
        for (let c = 0; c < NS; c++) { /* período abaixo de 5 = acima de 22 kHz, inaudível */ const o = sn.vol[c] < 15 && (c === 3 || sn.per[c] >= 5) ? 1 : 0; if (o && !snOn[c]) kon[NF + c].push({ t: tt, s: { per: c < 3 ? sn.per[c] : sn.noise }, q: seq++ }); if (!o && snOn[c]) { koff[NF + c].push(tt); koffS[NF + c].push(seq++); } snOn[c] = o; }
      } else if (e[1] === 'dac') dacW++;
      else if (e[1] === 'sstart' || e[1] === 'sfast') { dacEv.push({ t: tt, k: e[1], v: e.slice(2) }); streamOn = 1; }
      else if (e[1] === 'sstop') streamOn = 0;
      else if (e[1] === 'sfreq') dacEv.push({ t: tt, k: 'freq', v: [e[3]] });
    }
    const row = [];
    for (let c = 0; c < NF; c++) { const s = snap(c); s.on = on[c] && audible(s) ? 1 : 0; row.push(s); }
    for (let c = 0; c < NS; c++) row.push({ on: snOn[c], vol: sn.vol[c], per: c < 3 ? sn.per[c] : sn.per[2], noise: sn.noise });
    row.g = { lfo: ym[0x22] & 8 ? ym[0x22] & 15 : 0 /* desligado: a velocidade não importa */, ch3: ym[0x27] & 0xC0, dac: ym[0x2B] & 0x80 };
    row.dacW = dacW;
    S.push(row);
  }
  // PSG calado por menos de 1 ms (o jogo zera o volume e religa na mesma rajada): não se ouve, é a mesma nota seguindo
  for (let c = NF; c < NF + NS; c++) for (let i = 0; i < koff[c].length; i++) { const j = kon[c].findIndex(k => k.t > koff[c][i]); if (j > 0 && kon[c][j].t - koff[c][i] < 0.001) { kon[c].splice(j, 1); koff[c].splice(i, 1); koffS[c].splice(i, 1); i--; } }
  // notas de duração zero (KEY ON e OFF no mesmo instante, como a inicialização dos canais) não soam: ficam fora da conta
  for (let c = 0; c < kon.length; c++) {
    const keep = [], dropOff = new Set(); (kon.curtas = kon.curtas || [])[c] = [];
    // e nota de FM que não soa (envelope zerado ou portadoras em TL 127) também
    kon[c].forEach(k => { const j = koffS[c].findIndex(q => q > k.q); if ((j >= 0 && (koff[c][j] - k.t < 0.004 || (koff[c][j] - k.t < 0.010 && kon[c].some(z => z.t >= koff[c][j] && z.t - koff[c][j] < 0.006))) /* (e nota de até 10 ms já trocada por outra na mesma rajada: duas trilhas no mesmo canal; só a última soa) */) || (c < NF && !audible((S[Math.min(S.length - 1, Math.round((k.t + 0.01) / STEP))] || [])[c] || k.s))   /* 10 ms depois do ataque: o volume pode vir logo após o KEY ON */) { kon.curtas[c].push(k.t); if (j >= 0) { dropOff.add(j); (koff.fora = koff.fora || {})[c] = (koff.fora[c] || []).concat(koff[c][j]); } } else keep.push(k); });
    kon[c] = keep; koff[c] = koff[c].filter((x, j) => !dropOff.has(j));
  }
  return { S, kon, koff, dacEv, blocks: V.blocks, total: V.total };
}
const dtz = (s) => s.split(',').map(v => (+v & 0x40) && !(+v & 0x30) ? +v & 0x0F : +v).join(',');   // detune 4 = 0 (os dois são zero)
const CARR = [[3], [3], [3], [3], [1, 3], [1, 2, 3], [1, 2, 3], [0, 1, 2, 3]];
// a nota do FM soa? (alguma portadora com TL < 127 e ataque > 0)
const audible = (s) => { const ar = s.env.split(',').map(x => +x.split('.')[0] & 31); return (s.lr & 0xC0) !== 0 /* L e R desligados = calado */ && CARR[s.alg & 7].some(i => s.tl[i] < 127 && ar[i] > 0); };
const fmHz = (f) => (f & 0x7FF) * Math.pow(2, (f >> 11) & 7);
const A = series(fa), B = series(fb);
const first = X => Math.min(...X.kon.map(k => k.length ? k[0].t : 1e9));
// atraso B-A: o que pareia mais notas (candidatos: diferença do 1º ataque de cada canal, e zero)
const cands = new Set([0, first(B) - first(A)]);
for (let c = 0; c < A.kon.length; c++) if (A.kon[c].length && B.kon[c].length) cands.add(B.kon[c][0].t - A.kon[c][0].t);
let lag = 0, bestM = -1;
cands.forEach(L0 => { if (Math.abs(L0) > 2) return; let m = 0; for (let c = 0; c < A.kon.length; c++) { const bt = B.kon[c].map(k => k.t); A.kon[c].slice(0, 200).forEach(k => { if (bt.some(t => Math.abs(t - L0 - k.t) < 0.02)) m++; }); } if (m > bestM || (m === bestM && Math.abs(L0) < Math.abs(lag))) { bestM = m; lag = L0; } });
const lagI = Math.round(lag / STEP), t0A = Math.min(first(A), first(B));
console.log('atraso B-A ' + (lag * 1000).toFixed(1) + ' ms');
// só até o fim do mais curto (o loop pode estar "girado": o B toca um pouco do começo do loop antes de voltar)
const endT = Math.min(A.total, B.total - lag);
const secs = J.sections.map((s, k) => ({ name: s.name, t0: Math.max(0, t0A + s.sec - 0.04), t1: Math.min(endT /* depois do fim do mais curto não há o que comparar (o Furnace já está na 2ª volta) */, -0.04 + t0A + (k + 1 < J.sections.length ? J.sections[k + 1].sec : J.rows * J.speed / J.hz)) })).map(sc => (sc.t1 <= sc.t0 + 0.1 ? Object.assign(sc, { t1: sc.t0 + 0.1 }) : sc));
let nBad = 0;
const NM = ['FM1', 'FM2', 'FM3', 'FM4', 'FM5', 'FM6', 'SN1', 'SN2', 'SN3', 'RUÍDO'];
secs.forEach(sc => {
  const prob = [];
  const ouvido6 = () => OUV || (OUV = require('./cmpfm6.js').compara(process.argv[2], process.argv[3]));
  for (let c = 0; c < NF + NS; c++) {
    const ka = A.kon[c].filter(k => k.t >= sc.t0 && k.t < sc.t1), kb = B.kon[c].filter(k => k.t - lag >= sc.t0 && k.t - lag < sc.t1);
    const C = NM[c] + ' ';
    // perto da divisa entre trechos (50 ms) a nota pode cair de um lado no A e do outro no B: não conta
    const inner = (t) => t >= sc.t0 + 0.05 && t < sc.t1 - 0.05;
    const unp = (X, Y, sh) => X.filter(x => inner(x - sh) && !Y.some(y => Math.abs(y - x + sh * 2 - sh) < 0.035)).length;
    const ta = ka.map(k => k.t), tb = kb.map(k => k.t - lag);
    const uA = ta.filter(x => inner(x) && !tb.some(y => Math.abs(y - x) < 0.035)).length, uB = tb.filter(x => inner(x) && !ta.some(y => Math.abs(y - x) < 0.035) && !A.kon.curtas[c].some(y => Math.abs(y - x) < 0.02)).length /* (nota de menos de 4 ms no original vira 1 tique) */;
    // FM 6 com DAC: o OFF que acontece por baixo da batida não se ouve; vale o que se ouve (cmpfm6.js)
    // (uma nota inteira debaixo da batida também não; ataque a mais no exportado continua contando)
    const f6 = c === 5 && NF === 6 ? ouvido6() : null, f6ok = f6 && f6.dac && !f6.L.some(q => q[1] - q[0] > 0.04 && q[0] < sc.t1 && q[1] > sc.t0);
    if ((uA && !f6ok) || uB) prob.push(C + 'KEY ON ' + ka.length + ' x ' + kb.length + ' (sem par: ' + uA + ' no A, ' + uB + ' no B)');
    let dtMax = 0, sBad = 0, sEx = '';
    // pareia cada nota do A com a do B mais próxima no tempo (por ordem, uma nota a menos desalinhava todas as seguintes)
    const usedB = new Set();
    ka.forEach((k, j) => { let m = null, bi = -1, bd = 1e9; kb.forEach((x, i) => { const dd = Math.abs(x.t - lag - k.t); if (!usedB.has(i) && dd < bd) { bd = dd; bi = i; } }); if (bi < 0 || bd > 0.1) { if (bd > 0.1 && k.t >= sc.t0 + 0.05 && k.t < sc.t1 - 0.05) dtMax = Math.max(dtMax, Math.min(bd, 1)); return; } usedB.add(bi); m = kb[bi]; dtMax = Math.max(dtMax, Math.abs(m.t - lag - k.t));
      if (c < NF) { const x = k.s, y = m.s; let dif = ['alg', 'dm', 'env'].filter(q => String(x[q]) !== String(y[q])); if ((x.lr & 0x3F) !== (y.lr & 0x3F)) dif.push('ams/fms'); if (dif.length && k.sl && k.sl.some(z => (z.dt9 < 0.021 || (dif.length === 1 && dif[0] === 'ams/fms')) /* só o LFO da nota: até 2 tiques depois não se percebe */ && ['alg', 'dm', 'env'].every(q => String(z[q]) === String(y[q])) && (z.lr & 0x3F) === (y.lr & 0x3F))) dif = []; if (dif.length) { sBad++; sEx = dif.map(q => q + ' ' + (q === 'ams/fms' ? (x.lr & 63) + '/' + (y.lr & 63) : x[q] + ' x ' + y[q])).join('; '); } } });
    if (dtMax > 0.018 && !f6ok) prob.push(C + 'tempo da nota até ' + (dtMax * 1000).toFixed(0) + ' ms');
    if (sBad) prob.push(C + 'instrumento diferente no KEY ON em ' + sBad + ' nota(s) (' + sEx.slice(0, 150) + ')');
    const oa = A.koff[c].filter(t => t >= sc.t0 && t < sc.t1), ob = B.koff[c].map(t => t - lag).filter(t => t >= sc.t0 && t < sc.t1);
    const oA = oa.filter(x => inner(x) && !ob.some(y => Math.abs(y - x) < 0.035)).length, oB = ob.filter(x => inner(x) && !oa.some(y => Math.abs(y - x) < 0.035) && !A.kon.curtas[c].concat((A.koff.fora || {})[c] || []).some(y => Math.abs(y - x) < 0.04)).length;
    if (f6 && f6.dac && !f6ok) prob.push(C + 'o que se ouve é diferente (cmpfm6.js -v)');
    if ((oA || oB) && !f6ok) prob.push(C + 'KEY OFF ' + oa.length + ' x ' + ob.length + ' (sem par: ' + oA + ' no A, ' + oB + ' no B)');
    let n = 0, cents = 0, cMax = 0, tMax = 0, vMax = 0, tvMax = 0, vEx = '', onDiff = 0, pD = 0, pX = '', eD = 0, eX = '';
    for (let t = sc.t0; t < sc.t1; t += STEP) {
      const ia = Math.round(t / STEP), ib = ia + lagI; if (ib >= B.S.length || ib < 0 || ia >= A.S.length) break;
      const a = A.S[ia][c], b = B.S[ib][c];
      const Wn = 4, near = (X, i0, f) => { for (let d = -Wn; d <= Wn; d++) { const x = X.S[i0 + d], y = X.S[i0 + d - 1]; if (x && y && f(x[c]) !== f(y[c])) return true; } return false; };
      const dacOn = c === 5 && (A.S[ia].g.dac || B.S[ib].g.dac);   // canal 6 com DAC ligado: a tecla do FM não soa
      if (dacOn) continue;
      if (a.on !== b.on && !near(A, ia, x => x.on) && !near(B, ib, x => x.on)) onDiff++;
      if (!a.on || !b.on) continue;
      n++;
      if (c < NF) {
        // L e R desligados = calado; no Furnace vira volume 0 (TL 127 nas portadoras): os dois são silêncio
        const cala = x => !(x.lr & 0xC0) || CARR[x.alg & 7].every(o => x.tl[o] >= 127), ca = cala(a), cb = cala(b);
        if (ca && cb) continue;
        if (ca !== cb && (!(a.lr & 0xC0) || !(b.lr & 0xC0))) { if (!near(A, ia, cala) && !near(B, ib, cala)) { pD++; pX = 'mudo ' + ca + ' x ' + cb; } continue; }
        const ha = fmHz(a.f), hb = fmHz(b.f);
        if (ha && hb && (ha > 800 || hb > 800) /* abaixo de ~20 Hz é inaudível */ && !near(A, ia, x => x.f) && !near(B, ib, x => x.f)) { const cc = Math.abs(1200 * Math.log2(hb / ha)); cents += cc; if (cc > cMax) { cMax = cc; tMax = t; } }
        if (!near(A, ia, x => x.tl.join()) && !near(B, ib, x => x.tl.join())) {
          // só operadores que soam: compara o nível (TL) em passos de 0,75 dB
          let dv = 0; for (let o = 0; o < 4; o++) dv = Math.max(dv, Math.abs(Math.min(a.tl[o], 127) - Math.min(b.tl[o], 127)));
          if (dv > vMax) { vMax = dv; tvMax = t; vEx = a.tl.join('/') + ' x ' + b.tl.join('/'); }
        }
        if ((a.lr & 0xC0) !== (b.lr & 0xC0) && !near(A, ia, x => x.lr) && !near(B, ib, x => x.lr)) { pD++; pX = (a.lr >> 6) + ' x ' + (b.lr >> 6); }
        if ((a.env !== b.env || a.dm !== b.dm || a.alg !== b.alg || (a.lr & 63) !== (b.lr & 63)) && !near(A, ia, x => x.env + x.dm + x.alg + (x.lr & 63)) && !near(B, ib, x => x.env + x.dm + x.alg + (x.lr & 63))) { eD++; eX = a.alg + '|' + a.dm + '|' + a.env + ' x ' + b.alg + '|' + b.dm + '|' + b.env; }
      } else {
        const isN = c === NF + 3;
        if (!isN || (a.noise & 3) === 3) { const pa = a.per || 1024, pb = b.per || 1024; if (process.env.DBGSN && Math.abs(pa - pb) > 2 && Math.random() < 0.02) console.log('SN', c, t.toFixed(2), pa, pb);
          if (!near(A, ia, x => x.per) && !near(B, ib, x => x.per)) { const cc = Math.abs(1200 * Math.log2(pa / pb)); cents += cc; if (cc > cMax) { cMax = cc; tMax = t; } } }
        if (isN && a.noise !== b.noise && !near(A, ia, x => x.noise) && !near(B, ib, x => x.noise)) { eD++; eX = 'ruído ' + a.noise + ' x ' + b.noise; }
        if (!near(A, ia, x => x.vol) && !near(B, ib, x => x.vol)) { const dv = Math.abs(a.vol - b.vol); if (dv > vMax) { vMax = dv; tvMax = t; vEx = a.vol + ' x ' + b.vol; } }
      }
    }
    if (n && cents / n > 2 /* 1,3 é o arredondamento da tabela de notas do Furnace; ninguém ouve */) prob.push(C + 'altura média ' + (cents / n).toFixed(1) + ' cents (máx ' + cMax.toFixed(0) + ')');
    else if (cMax > 15) prob.push(C + 'altura máx ' + cMax.toFixed(0) + ' cents (em ' + tMax.toFixed(2) + ' s)');
    if (vMax > (c < NF ? 1 : 0)) prob.push(C + 'volume até ' + vMax + (c < NF ? ' passos de TL' : '/15') + ' (em ' + tvMax.toFixed(2) + ' s: ' + vEx + ')');
    if (pD * STEP > 0.03) prob.push(C + 'pan diferente por ' + (pD * STEP * 1000).toFixed(0) + ' ms (' + pX + ')');
    if (eD * STEP > 0.03) prob.push(C + 'parâmetros diferentes no meio da nota por ' + (eD * STEP * 1000).toFixed(0) + ' ms (' + eX.slice(0, 160) + ')');
    if (onDiff * STEP > 0.03) prob.push(C + 'soando/calado diferente por ' + (onDiff * STEP * 1000).toFixed(0) + ' ms');
  }
  // globais: LFO, DAC ligado e escritas do DAC
  let gd = {};
  for (let t = sc.t0; t < sc.t1; t += STEP) {
    const ia = Math.round(t / STEP), ib = ia + lagI; if (ib >= B.S.length || ib < 0 || ia >= A.S.length) break;
    const a = A.S[ia], b = B.S[ib];
    if (!a.some(x => x.on) && !b.some(x => x.on)) continue;
    const nearG = (X, i0, k) => { for (let d = -4; d <= 4; d++) { const x = X.S[i0 + d], y = X.S[i0 + d - 1]; if (x && y && x.g[k] !== y.g[k]) return true; } return false; };
    for (const k in a.g) if (a.g[k] !== b.g[k] && !nearG(A, ia, k) && !nearG(B, ib, k) && (k !== 'dac' || a[5].on || b[5].on)) {   /* DAC ligado com o canal 6 calado não muda o som */ gd[k] = (gd[k] || 0) + 1; gd[k + '_ex'] = a.g[k] + ' x ' + b.g[k]; }
  }
  // (DAC ligado ou não com o FM 6 mudo por baixo: vale o que se ouve)
  if (gd.dac && !ouvido6().L.some(q => q[1] - q[0] > 0.03 && q[0] < sc.t1 && q[1] > sc.t0)) delete gd.dac;
  for (const k in gd) if (!/_ex$/.test(k) && gd[k] * STEP > 0.03) prob.push('global ' + k + ' diferente por ' + (gd[k] * STEP * 1000).toFixed(0) + ' ms (' + gd[k + '_ex'] + ')');
  const ia0 = Math.round(sc.t0 / STEP), ia1 = Math.min(A.S.length - 1, Math.round(sc.t1 / STEP));
  const wa = (A.S[ia1] || A.S[A.S.length - 1]).dacW - (A.S[ia0] || A.S[0]).dacW, wb = (B.S[Math.min(B.S.length - 1, ia1 + lagI)] || B.S[B.S.length - 1]).dacW - (B.S[Math.max(0, ia0 + lagI)] || B.S[0]).dacW;
  const da = A.dacEv.filter(e => e.k !== 'freq' && e.t >= sc.t0 && e.t < sc.t1).length, db = B.dacEv.filter(e => e.k !== 'freq' && e.t - lag >= sc.t0 && e.t - lag < sc.t1).length;
  const sameWay = (wa > 0) === (wb > 0) && (da > 0) === (db > 0);   // escrita direta x disparo de stream não dá para contar igual
  if (sameWay && (Math.abs(wa - wb) > Math.max(50, wa * 0.03) || da !== db)) prob.push('DAC: ' + wa + ' x ' + wb + ' escritas, ' + da + ' x ' + db + ' disparos de sample');
  if (prob.length) nBad++;
  console.log((prob.length ? '✗ ' : '✓ ') + sc.name + ' (' + sc.t0.toFixed(1) + 's)' + (prob.length ? '\n    ' + prob.join('\n    ') : ''));
});
console.log('\nseções diferentes: ' + nBad + ' de ' + secs.length);
