// Compara dois SPC (A = exportado do projeto de teste, B = ida e volta) seção por seção, voz por voz.
// uso: node cmpspc.js A.spc B.spc secoes.json [segundos]
'use strict';
const fs = require('fs');
const RGRIP = require('/home/claude/work/src/out/rgrip.js');
const [fa, fb, fj, secArg] = process.argv.slice(2);
const J = JSON.parse(fs.readFileSync(fj, 'utf8'));
const SECS = +secArg || Math.ceil(J.rows * J.speed / J.hz) + 2;
const STEP = 0.005;
async function series(f) {
  const M = await RGRIP(); const u8 = new Uint8Array(fs.readFileSync(f)); const p = M._malloc(u8.length); M.HEAPU8.set(u8, p); M._rip_open(p, u8.length); M._free(p);
  const cnt = M._rip_run(0, SECS); const L = new Float64Array(M.HEAPF64.buffer, M._rip_log(), cnt * 4).slice();
  const reg = new Uint8Array(128), on = new Array(8).fill(0), kon = [[], [], [], [], [], [], [], []], koff = [[], [], [], [], [], [], [], []];
  const S = []; let i = 0;
  for (let t = 0; t < SECS; t += STEP) {
    for (; i < cnt && L[i * 4] <= t; i++) {
      if (L[i * 4 + 1] != 9) continue; const a = L[i * 4 + 2], d = L[i * 4 + 3], tt = L[i * 4]; reg[a] = d;
      if (a == 0x4C) for (let v = 0; v < 8; v++) if (d >> v & 1) { on[v] = 1; kon[v].push({ t: tt, env: [reg[v * 16 + 4], reg[v * 16 + 5], reg[v * 16 + 6], reg[v * 16 + 7]] }); }
      if (a == 0x5C) for (let v = 0; v < 8; v++) if (d >> v & 1) { if (on[v]) koff[v].push(tt); on[v] = 0; }
    }
    const row = [];
    for (let v = 0; v < 8; v++) {
      const P = ((reg[v * 16 + 3] & 63) << 8) | reg[v * 16 + 2];
      row.push({ on: on[v], P, l: reg[v * 16] << 24 >> 24, r: reg[v * 16 + 1] << 24 >> 24, a1: reg[v * 16 + 5], a2: reg[v * 16 + 6], g: reg[v * 16 + 7] });
    }
    row.g = { evl: reg[0x2C] << 24 >> 24, evr: reg[0x3C] << 24 >> 24, efb: reg[0x0D] << 24 >> 24, edl: reg[0x7D] & 15, eon: reg[0x4D], non: reg[0x3D], pmon: reg[0x2D], flg: reg[0x6C], mvl: reg[0x0C] << 24 >> 24, mvr: reg[0x1C] << 24 >> 24, fir: Array.from({ length: 8 }, (_, k) => reg[k * 16 + 15] << 24 >> 24).join(',') };
    S.push(row);
  }
  return { S, kon, koff };
}
(async () => {
  const A = await series(fa), B = await series(fb);
  // atraso de B em relação a A: pelo 1º KEY ON
  const first = X => Math.min(...X.kon.map(k => k.length ? k[0].t : 1e9));
  const lag = first(B) - first(A), lagI = Math.round(lag / STEP);
  console.log('atraso B-A %.1f ms', lag * 1000);
  // o SPC do Furnace roda no relógio do SNES (8000/n Hz: 60 Hz vira 8000/133 = 60,15): as seções acompanham, a partir do 1º KEY ON
  const tk = 1 / (8000 / Math.round(8000 / J.hz)) / (1 / J.hz), t0A = first(A);
  const secs = J.sections.map((s, k) => ({ name: s.name, t0: Math.max(0, t0A + s.sec * tk - 0.04), t1: -0.04 + t0A + (k + 1 < J.sections.length ? J.sections[k + 1].sec : J.rows * J.speed / J.hz) * tk }));
  let nBad = 0;
  secs.forEach(sc => {
    const prob = [];
    for (let v = 0; v < 8; v++) {
      const ka = A.kon[v].filter(k => k.t >= sc.t0 && k.t < sc.t1), kb = B.kon[v].filter(k => k.t - lag >= sc.t0 && k.t - lag < sc.t1);
      if (!ka.length && !kb.length) continue;
      if (ka.length !== kb.length) prob.push('v' + (v + 1) + ' KEY ON ' + ka.length + ' x ' + kb.length);
      let dtMax = 0, envBad = 0;
      ka.forEach((k, j) => { const m = kb[j]; if (!m) return; dtMax = Math.max(dtMax, Math.abs(m.t - lag - k.t)); if (m.env.slice(1).join() !== k.env.slice(1).join()) envBad++; });
      if (dtMax > 0.018) prob.push('v' + (v + 1) + ' tempo da nota até ' + (dtMax * 1000).toFixed(0) + ' ms');
      if (envBad) prob.push('v' + (v + 1) + ' envelope (ADSR/GAIN) diferente em ' + envBad + ' nota(s)');
      const fa2 = A.koff[v].filter(t => t >= sc.t0 && t < sc.t1).length, fb2 = B.koff[v].filter(t => t - lag >= sc.t0 && t - lag < sc.t1).length;
      if (fa2 !== fb2) prob.push('v' + (v + 1) + ' KEY OFF ' + fa2 + ' x ' + fb2);
      // altura e volume enquanto as duas soam
      let tvMax = 0, tMax = 0, n = 0, cents = 0, cMax = 0, vMax = 0, panMax = 0, onDiff = 0, regEnv = 0;
      for (let t = sc.t0; t < sc.t1; t += STEP) {
        const ia = Math.round(t / STEP), ib = ia + lagI; if (ib >= B.S.length || ib < 0) break;
        const a = A.S[ia][v], b = B.S[ib][v];
        // perto (±20 ms) de uma mudança em A ou em B não compara: os dois não estão alinhados num número inteiro de tiques
        const W = 4, near = (X, i0, f) => { for (let d = -W; d <= W; d++) { const x = X.S[i0 + d], y = X.S[i0 + d - 1]; if (x && y && f(x[v]) !== f(y[v])) return true; } return false; };
        if (a.on !== b.on && !near(A, ia, x => x.on) && !near(B, ib, x => x.on)) onDiff++;
        if (!a.on || !b.on) continue;
        n++;
        if (a.P && b.P && !near(A, ia, x => x.P) && !near(B, ib, x => x.P)) { const c = Math.abs(1200 * Math.log2(b.P / a.P)); cents += c; if (c > cMax) { cMax = c; tMax = t; } }
        if (!near(A, ia, x => x.l + ',' + x.r) && !near(B, ib, x => x.l + ',' + x.r)) { const dv = Math.max(Math.abs(Math.abs(a.l) - Math.abs(b.l)), Math.abs(Math.abs(a.r) - Math.abs(b.r))); if (dv > vMax) { vMax = dv; tvMax = t; } }
        if (((a.l < 0) !== (b.l < 0) || (a.r < 0) !== (b.r < 0)) && !near(A, ia, x => x.l + ',' + x.r) && !near(B, ib, x => x.l + ',' + x.r)) panMax = 1;
        if (a.a1 !== b.a1 || a.a2 !== b.a2 || ((a.a1 & 0x80) === 0 && a.g !== b.g)) regEnv++;
      }
      if (n && cents / n > 1) prob.push('v' + (v + 1) + ' altura média ' + (cents / n).toFixed(1) + ' cents (máx ' + cMax.toFixed(0) + ')');
      else if (cMax > 15) prob.push('v' + (v + 1) + ' altura máx ' + cMax.toFixed(0) + ' cents (em ' + tMax.toFixed(2) + ' s)');
      if (vMax > 1) prob.push('v' + (v + 1) + ' volume até ' + vMax + ' passos (em ' + tvMax.toFixed(2) + ' s)');
      if (panMax) prob.push('v' + (v + 1) + ' inversão de fase diferente');
      if (onDiff * STEP > 0.03) prob.push('v' + (v + 1) + ' soando/calado diferente por ' + (onDiff * STEP * 1000).toFixed(0) + ' ms');
      if (regEnv * STEP > 0.03) prob.push('v' + (v + 1) + ' registros de envelope diferentes por ' + (regEnv * STEP * 1000).toFixed(0) + ' ms');
    }
    // globais
    let gd = {};
    for (let t = sc.t0; t < sc.t1; t += STEP) {
      const ia = Math.round(t / STEP), ib = ia + lagI; if (ib >= B.S.length) break;
      const a = A.S[ia].g, b = B.S[ib].g;
      // registros do eco só contam quando alguma voz soando vai para o eco (em A ou em B)
      const usedA = A.S[ia].reduce((m, x, v) => m | (x.on ? 1 << v : 0), 0), usedB = B.S[ib].reduce((m, x, v) => m | (x.on ? 1 << v : 0), 0);
      const echoOn = (a.eon & usedA) || (b.eon & usedB);
      for (const k in a) {
        if (k === 'eon' || k === 'non' || k === 'pmon') continue;
        if (!echoOn && (k === 'evl' || k === 'evr' || k === 'efb' || k === 'edl' || k === 'fir' || k === 'flg')) continue;
        if (a[k] !== b[k]) gd[k] = (gd[k] || 0) + 1;
      }
      for (const k of ['eon', 'non', 'pmon']) { const used = A.S[ia].reduce((m, x, v) => m | (x.on ? 1 << v : 0), 0); if ((a[k] ^ b[k]) & used) gd[k] = (gd[k] || 0) + 1; }
    }
    for (const k in gd) if (gd[k] * STEP > 0.03) prob.push('global ' + k + ' diferente por ' + (gd[k] * STEP * 1000).toFixed(0) + ' ms');
    if (prob.length) nBad++;
    console.log((prob.length ? '✗ ' : '✓ ') + sc.name + ' (' + sc.t0.toFixed(1) + 's)' + (prob.length ? '\n    ' + prob.join('\n    ') : ''));
  });
  console.log('\nseções diferentes: ' + nBad + ' de ' + secs.length);
})();
