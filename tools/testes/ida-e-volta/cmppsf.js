// Compara dois PSF (A = exportado do projeto de teste, B = ida e volta) seção por seção, voz por voz (registradores do SPU).
// uso: node cmppsf.js A.psf B.psf secoes.json
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'); global.window = global; global.self = global;
eval(fs.readFileSync('/home/claude/niemann333/registro-gamer/chiptune-player/vgm-midi.js', 'utf8') + ';global.RGVGM=RGVGM;');
const RGRIP = require('/tmp/ripm/out/rgrip-dev.js');
const [fa, fb, fj] = process.argv.slice(2);
const J = JSON.parse(fs.readFileSync(fj, 'utf8'));
const SECS = Math.ceil(J.rows * J.speed / J.hz) + 2, STEP = 0.005, NV = 24;
async function series(f) {
  const M = await RGRIP(); const d = new Uint8Array(fs.readFileSync(f));
  const ld = await RGVGM.fmt.psfLoad(d, n => Promise.resolve(new Uint8Array(fs.readFileSync(path.join(path.dirname(f), n)))), x => Promise.resolve(new Uint8Array(zlib.inflateSync(Buffer.from(x)))));
  M._psf_begin(); ld.sections.forEach((s, i) => { const p = M._malloc(s.length); M.HEAPU8.set(s, p); M._psf_section(p, s.length, i == 0 ? 1 : 0); M._free(p); });
  const cnt = M._psf_run(SECS); const L = new Float64Array(M.HEAPF64.buffer, M._rip_log(), cnt * 4).slice();
  const reg = new Uint16Array(256), on = new Array(NV).fill(0), kon = [], koff = [];
  for (let v = 0; v < NV; v++) { kon.push([]); koff.push([]); }
  const S = []; let i = 0;
  for (let t = 0; t < SECS; t += STEP) {
    for (; i < cnt && L[i * 4] <= t; i++) {
      if (L[i * 4 + 1] != 30) continue; const a = L[i * 4 + 2] & 0x1FE, dd = L[i * 4 + 3], tt = L[i * 4]; reg[a >> 1] = dd;
      if (a == 0x188 || a == 0x18A) for (let b = 0; b < 16; b++) if (dd >> b & 1) { const v = b + (a == 0x18A ? 16 : 0); if (v < NV) { on[v] = 1; kon[v].push({ t: tt, env: [reg[v * 8 + 4], reg[v * 8 + 5]], st: reg[v * 8 + 3] }); } }
      if (a == 0x18C || a == 0x18E) for (let b = 0; b < 16; b++) if (dd >> b & 1) { const v = b + (a == 0x18E ? 16 : 0); if (v < NV) { if (on[v]) koff[v].push(tt); on[v] = 0; } }
    }
    const row = [];
    for (let v = 0; v < NV; v++) row.push({ on: on[v], P: Math.min(0x3fff, reg[v * 8 + 2]), l: reg[v * 8] & 0x8000 ? -1 : reg[v * 8] & 0x7fff, r: reg[v * 8 + 1] & 0x8000 ? -1 : reg[v * 8 + 1] & 0x7fff, a1: reg[v * 8 + 4], a2: reg[v * 8 + 5] });
    row.g = { mvl: reg[0xC0], mvr: reg[0xC1], evl: reg[0xC2], evr: reg[0xC3], esa: reg[0xD1], rv: Array.from(reg.slice(0xE0, 0x100)).join(','), rvon: reg[0xD5] & 0x80 };
    row.eon = reg[0xCC] | (reg[0xCD] << 16);
    S.push(row);
  }
  return { S, kon, koff };
}
(async () => {
  const A = await series(fa), B = await series(fb);
  const first = X => Math.min(...X.kon.map(k => k.length ? k[0].t : 1e9));
  const lag = first(B) - first(A), lagI = Math.round(lag / STEP), t0A = first(A);
  console.log('atraso B-A ' + (lag * 1000).toFixed(1) + ' ms');
  const secs = J.sections.map((s, k) => ({ name: s.name, t0: Math.max(0, t0A + s.sec - 0.04), t1: -0.04 + t0A + (k + 1 < J.sections.length ? J.sections[k + 1].sec : J.rows * J.speed / J.hz) }));
  let nBad = 0;
  secs.forEach(sc => {
    const prob = [];
    for (let v = 0; v < NV; v++) {
      const ka = A.kon[v].filter(k => k.t >= sc.t0 && k.t < sc.t1), kb = B.kon[v].filter(k => k.t - lag >= sc.t0 && k.t - lag < sc.t1);
      if (!ka.length && !kb.length) continue;
      const V = 'v' + (v + 1) + ' ';
      if (ka.length !== kb.length) prob.push(V + 'KEY ON ' + ka.length + ' x ' + kb.length);
      let dtMax = 0, envBad = 0, envEx = '';
      ka.forEach((k, j) => { const m = kb[j]; if (!m) return; dtMax = Math.max(dtMax, Math.abs(m.t - lag - k.t)); if (m.env.join() !== k.env.join()) { envBad++; envEx = k.env.map(x => x.toString(16)).join('/') + ' x ' + m.env.map(x => x.toString(16)).join('/'); } });
      if (dtMax > 0.018) prob.push(V + 'tempo da nota até ' + (dtMax * 1000).toFixed(0) + ' ms');
      if (envBad) prob.push(V + 'ADSR diferente em ' + envBad + ' nota(s) (' + envEx + ')');
      const fa2 = A.koff[v].filter(t => t >= sc.t0 && t < sc.t1).length, fb2 = B.koff[v].filter(t => t - lag >= sc.t0 && t - lag < sc.t1).length;
      if (fa2 !== fb2) prob.push(V + 'KEY OFF ' + fa2 + ' x ' + fb2);
      let n = 0, cents = 0, cMax = 0, tMax = 0, vMax = 0, tvMax = 0, vEx = '', onDiff = 0, envD = 0, envX = '';
      for (let t = sc.t0; t < sc.t1; t += STEP) {
        const ia = Math.round(t / STEP), ib = ia + lagI; if (ib >= B.S.length || ib < 0) break;
        const a = A.S[ia][v], b = B.S[ib][v];
        const W = 4, near = (X, i0, f) => { for (let d = -W; d <= W; d++) { const x = X.S[i0 + d], y = X.S[i0 + d - 1]; if (x && y && f(x[v]) !== f(y[v])) return true; } return false; };
        if (a.on !== b.on && !near(A, ia, x => x.on) && !near(B, ib, x => x.on)) onDiff++;
        if (!a.on || !b.on) continue;
        n++;
        // envelope (ADSR) valendo durante a nota (muda no meio com 20xx-23xx)
        if ((a.a1 !== b.a1 || a.a2 !== b.a2) && !near(A, ia, x => x.a1 + ',' + x.a2) && !near(B, ib, x => x.a1 + ',' + x.a2)) { envD++; envX = a.a1.toString(16) + '/' + a.a2.toString(16) + ' x ' + b.a1.toString(16) + '/' + b.a2.toString(16); }
        if (a.P && b.P && !near(A, ia, x => x.P) && !near(B, ib, x => x.P)) { const c = Math.abs(1200 * Math.log2(b.P / a.P)); cents += c; if (c > cMax) { cMax = c; tMax = t; } }
        if (!near(A, ia, x => x.l + ',' + x.r) && !near(B, ib, x => x.l + ',' + x.r)) {
          // volume em 1/128 do máximo (o volume do canal do Furnace vai de 0 a 127)
          const dv = Math.max(Math.abs(a.l - b.l), Math.abs(a.r - b.r)) / 128;
          if (dv > vMax) { vMax = dv; tvMax = t; vEx = a.l.toString(16) + '/' + a.r.toString(16) + ' x ' + b.l.toString(16) + '/' + b.r.toString(16); }
        }
      }
      if (n && cents / n > 1) prob.push(V + 'altura média ' + (cents / n).toFixed(1) + ' cents (máx ' + cMax.toFixed(0) + ')');
      else if (cMax > 15) prob.push(V + 'altura máx ' + cMax.toFixed(0) + ' cents (em ' + tMax.toFixed(2) + ' s)');
      if (vMax > 1.5) prob.push(V + 'volume até ' + vMax.toFixed(1) + '/127 (em ' + tvMax.toFixed(2) + ' s: ' + vEx + ')');
      if (envD * STEP > 0.03) prob.push(V + 'ADSR no meio da nota diferente por ' + (envD * STEP * 1000).toFixed(0) + ' ms (' + envX + ')');
      if (onDiff * STEP > 0.03) prob.push(V + 'soando/calado diferente por ' + (onDiff * STEP * 1000).toFixed(0) + ' ms');
    }
    // globais e reverb por voz (só enquanto alguma voz soa no reverb)
    let gd = {}, eonD = 0;
    for (let t = sc.t0; t < sc.t1; t += STEP) {
      const ia = Math.round(t / STEP), ib = ia + lagI; if (ib >= B.S.length || ib < 0) break;
      const a = A.S[ia], b = B.S[ib];
      const onA = a.reduce((m, x, v) => m | (x.on ? 1 << v : 0), 0), onB = b.reduce((m, x, v) => m | (x.on ? 1 << v : 0), 0);
      if (((a.eon & onA) ^ (b.eon & onB)) && onA === onB) eonD++;
      if (!(a.eon & onA) && !(b.eon & onB)) continue;
      for (const k in a.g) if (a.g[k] !== b.g[k]) gd[k] = (gd[k] || 0) + 1;
    }
    if (eonD * STEP > 0.03) prob.push('reverb por voz (EON) diferente por ' + (eonD * STEP * 1000).toFixed(0) + ' ms');
    for (const k in gd) if (gd[k] * STEP > 0.03) prob.push('global ' + k + ' diferente por ' + (gd[k] * STEP * 1000).toFixed(0) + ' ms');
    if (prob.length) nBad++;
    console.log((prob.length ? '✗ ' : '✓ ') + sc.name + ' (' + sc.t0.toFixed(1) + 's)' + (prob.length ? '\n    ' + prob.join('\n    ') : ''));
  });
  console.log('\nseções diferentes: ' + nBad + ' de ' + secs.length);
})();
