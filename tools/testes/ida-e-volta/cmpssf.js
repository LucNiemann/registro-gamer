// Compara dois SSF (A = exportado do projeto de teste, B = ida e volta) seção por seção, slot por slot (registradores do SCSP).
// uso: node cmpssf.js A.ssf B.ssf secoes.json
'use strict';
const fs = require('fs'), rip = require('./ssfrip.js');
const [fa, fb, fj] = process.argv.slice(2);
const J = JSON.parse(fs.readFileSync(fj, 'utf8'));
const SECS = Math.ceil(J.rows * J.speed / J.hz) + 2, STEP = 0.005, NV = 32;
const FIELDS = [['pitch', 0x10, 0x7BFF], ['TL', 0x0C, 0xFF], ['nivel', 0x0C, 0x300], ['FM', 0x0E, 0xFFFF], ['LFO', 0x12, 0xFFFF], ['DSPin', 0x14, 0x7F], ['saidas', 0x16, 0xFFFF], ['fonte', 0x00, 0x7E0], ['env1', 0x08, 0xFFFF], ['env2', 0x0A, 0x7FFF]];
async function series(f) {
  const R = await rip(f, SECS), L = R.log, cnt = L.length / 4;
  const reg = new Uint16Array(0x800), kon = [], koff = [], smp = {}, on = new Uint8Array(32);
  for (let v = 0; v < NV; v++) { kon.push([]); koff.push([]); }
  const S = []; let i = 0;
  for (let t = 0; t < SECS; t += STEP) {
    for (; i < cnt && L[i * 4] <= t; i++) {
      const c = L[i * 4 + 1], tt = L[i * 4];
      if (c === 40) reg[L[i * 4 + 2] >> 1] = L[i * 4 + 3];
      else if (c === 42) { const f43 = L[i * 4 + 4 + 3]; smp[L[i * 4 + 2]] = L[i * 4 + 4 + 2] + '/' + (f43 & 0xFFFF) + '/' + ((f43 >> 17) & 3); i++; }
      else if (c === 41) { const v = L[i * 4 + 2]; on[v] = 1; kon[v].push({ t: tt, s: smp[L[i * 4 + 3]], env: [reg[v * 16 + 4], reg[v * 16 + 5] & 0x7FFF], p: reg[v * 16 + 8] }); }
      else if (c === 44) { koff[L[i * 4 + 2]].push(tt); on[L[i * 4 + 2]] = 0; }
    }
    const row = [];
    for (let v = 0; v < NV; v++) { const x = FIELDS.map(F => reg[v * 16 + (F[1] >> 1)] & F[2]); x.on = on[v]; row.push(x); }
    row.g = reg[0x200] & 15;
    S.push(row);
  }
  return { S, kon, koff };
}
(async () => {
  const A = await series(fa), B = await series(fb);
  const first = X => Math.min(...X.kon.map(k => k.length ? k[0].t : 1e9));
  const lag = first(B) - first(A), lagI = Math.round(lag / STEP), t0A = first(A);
  const tot = X => X.kon.reduce((a, k) => a + k.length, 0);
  console.log('atraso B-A ' + (lag * 1000).toFixed(1) + ' ms; notas A ' + tot(A) + ', B ' + tot(B));
  if (tot(A) < 100) console.log('✗ A tem poucas notas: o SSF exportado não tocou até o fim?');
  const secs = J.sections.map((s, k) => ({ name: s.name, t0: Math.max(0, t0A + s.sec - 0.04), t1: -0.04 + t0A + (k + 1 < J.sections.length ? J.sections[k + 1].sec : J.rows * J.speed / J.hz) }));
  let nBad = 0;
  secs.forEach(sc => {
    const prob = [];
    for (let v = 0; v < NV; v++) {
      const ka = A.kon[v].filter(k => k.t >= sc.t0 && k.t < sc.t1), kb = B.kon[v].filter(k => k.t - lag >= sc.t0 && k.t - lag < sc.t1);
      if (!ka.length && !kb.length) continue;
      const V = 's' + (v + 1) + ' ';
      if (ka.length !== kb.length) prob.push(V + 'KEY ON ' + ka.length + ' x ' + kb.length);
      let dtMax = 0, envBad = 0, envEx = '', smpBad = 0, smpEx = '';
      ka.forEach((k, j) => { const m = kb[j]; if (!m) return; dtMax = Math.max(dtMax, Math.abs(m.t - lag - k.t)); if (m.env.join() !== k.env.join()) { envBad++; envEx = k.env.map(x => x.toString(16)).join('/') + ' x ' + m.env.map(x => x.toString(16)).join('/'); } if (m.s !== k.s) { smpBad++; smpEx = k.s + ' x ' + m.s; } });
      if (dtMax > 0.018) prob.push(V + 'tempo da nota até ' + (dtMax * 1000).toFixed(0) + ' ms');
      if (envBad) prob.push(V + 'envelope diferente em ' + envBad + ' nota(s) (' + envEx + ')');
      if (smpBad) prob.push(V + 'sample diferente em ' + smpBad + ' nota(s) (' + smpEx + ')');
      const fa2 = A.koff[v].filter(t => t >= sc.t0 && t < sc.t1).length, fb2 = B.koff[v].filter(t => t - lag >= sc.t0 && t - lag < sc.t1).length;
      if (fa2 !== fb2) prob.push(V + 'KEY OFF ' + fa2 + ' x ' + fb2);
      const bad = {}, pc = { n: 0, s: 0, mx: 0, t: 0 };
      for (let t = sc.t0; t < sc.t1; t += STEP) {
        const ia = Math.round(t / STEP), ib = ia + lagI; if (ib >= B.S.length || ib < 0) break;
        const a = A.S[ia][v], b = B.S[ib][v];
        if (!a.on || !b.on) continue;   // (slot solto: o que muda na soltura não conta, como no PlayStation)
        pc.n++;
        const W = 4, near = (X, i0, fi) => { for (let d = -W; d <= W; d++) { const x = X.S[i0 + d], y = X.S[i0 + d - 1]; if (x && y && x[v][fi] !== y[v][fi]) return true; } return false; };
        FIELDS.forEach((F, fi) => {
          if (a[fi] === b[fi]) return;
          // (mudando perto daqui, em A ou em B: transição, o tique pode cair 1 amostra antes ou depois)
          if (near(A, ia, fi) || near(B, ib, fi)) return;
          // altura: tolerância em cents (média 1, máximo 15), como no PlayStation
          if (F[0] === 'pitch') { const r = p => { let o = (p >> 11) & 15; if (o & 8) o -= 16; return Math.pow(2, o) * (1024 + (p & 0x3FF)); }; const c = Math.abs(1200 * Math.log2(r(b[fi]) / r(a[fi]))); pc.s += c; if (c > pc.mx) { pc.mx = c; pc.t = t; } if (c <= 15) return; }
          // (transição: confere se bate com o vizinho até 20 ms)
          for (let d = -4; d <= 4; d++) { const x = B.S[ib + d]; if (x && x[v][fi] === a[fi]) return; }
          if (!bad[F[0]]) bad[F[0]] = { n: 0, ex: a[fi].toString(16) + ' x ' + b[fi].toString(16) + ' em ' + t.toFixed(2) + 's' }; bad[F[0]].n++;
        });
      }
      if (pc.n && pc.s / pc.n > 1) prob.push(V + 'altura média ' + (pc.s / pc.n).toFixed(1) + ' cents (máx ' + pc.mx.toFixed(0) + ' em ' + pc.t.toFixed(2) + 's)');
      Object.keys(bad).forEach(k => prob.push(V + k + ' diferente em ' + bad[k].n + ' pontos (' + bad[k].ex + ')'));
    }
    let gBad = 0; for (let t = sc.t0; t < sc.t1; t += STEP) { const ia = Math.round(t / STEP), ib = ia + lagI; if (A.S[ia] && B.S[ib] && A.S[ia].g !== B.S[ib].g) { let tr = false; for (let d = -4; d <= 4; d++) { if (A.S[ia + d] && A.S[ia + d - 1] && A.S[ia + d].g !== A.S[ia + d - 1].g) tr = true; if (B.S[ib + d] && B.S[ib + d - 1] && B.S[ib + d].g !== B.S[ib + d - 1].g) tr = true; } if (!tr) gBad++; } }
    if (gBad) prob.push('MVOL diferente em ' + gBad + ' pontos');
    if (prob.length) nBad++;
    console.log((prob.length ? '✗ ' : '✓ ') + sc.name + (prob.length ? '\n    ' + prob.slice(0, 8).join('\n    ') : ''));
  });
  console.log('seções com diferença: ' + nBad + '/' + secs.length);
})();
