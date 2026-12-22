// Compara a onda do canal digital (DAC do YM2612) de dois VGM: monta o sinal dos dois (escritas diretas, 0x8n e
// streams 0x90-0x95) e mede a semelhança por trechos de 0,1 s (cada batida tem o seu atraso de até um tique) (com folga de +-25 ms). uso: node cmpdac.js A.vgm B.vgm [-v]
'use strict';
const fs = require('fs'), zlib = require('zlib'), SR0 = 44100, SR = 11025, K = 1;   // monta a 44100 e filtra para 11025 (o original treme 1/44100 s entre amostras)
function dac(f) {
  let b = fs.readFileSync(f); if (b[0] === 0x1f) b = zlib.gunzipSync(b);
  const u = o => b.readUInt32LE(o), tot = u(0x18); let p = u(8) >= 0x150 && u(0x34) ? 0x34 + u(0x34) : 0x40;
  const n = Math.ceil(tot * K) + SR0, out = new Float32Array(n); let t = 0, pos = 0, v = 0, w = 0, liga = 0; const bank = [], blk = []; let blen = 0, bk = null;
  const byte = i => { if (!bk) bk = Buffer.concat(bank); return i < bk.length ? bk[i] : 128; };
  let st = null, stf = {}; // stream do YM2612
  const pinta = ate => { const fim = Math.min(n, Math.floor(ate * K));
    while (w < fim) { if (st) { const k = Math.max(0, Math.floor((w / K - st.t) / 44100 * st.f)); if (k >= st.len) { if (st.loop) { st.t += st.len / st.f * 44100; continue; } st = null; } else v = byte(st.ini + k) - 128; } out[w++] = liga ? v : 0; } };
  const anda = x => { t += x; pinta(t); };
  while (p < b.length) {
    const c = b[p]; if (c === 0x66) break;
    if (c === 0x52) { if (b[p + 1] === 0x2A) { v = b[p + 2] - 128; st = null; } if (b[p + 1] === 0x2B) liga = b[p + 2] & 128; p += 3; }
    else if (c === 0x61) { anda(b.readUInt16LE(p + 1)); p += 3; } else if (c === 0x62) { anda(735); p++; } else if (c === 0x63) { anda(882); p++; }
    else if ((c & 0xf0) === 0x70) { anda((c & 15) + 1); p++; } else if ((c & 0xf0) === 0x80) { v = byte(pos++) - 128; st = null; anda(c & 15); p++; }
    else if (c === 0xE0) { pos = u(p + 1); p += 5; }
    else if (c === 0x67) { const z = u(p + 3) & 0x7fffffff; if (b[p + 2] === 0) { blk.push([blen, z]); bank.push(b.subarray(p + 7, p + 7 + z)); blen += z; bk = null; }
      else if (b[p + 2] === 0x40 && b[p + 7] === 0 && b[p + 12] === 8) { const nn = u(p + 8), o = Buffer.alloc(nn), bits = b[p + 13], sh = b[p + 14] === 1 ? 8 - bits : 0; let q = p + 17, ac = 0, k = 0; for (let i = 0; i < nn; i++) { while (k < bits) { ac = (ac << 8 | b[q++]) & 0xffffff; k += 8; } k -= bits; o[i] = (ac >> k & (1 << bits) - 1) << sh; } blk.push([blen, nn]); bank.push(o); blen += nn; bk = null; } p += 7 + z; }
    else if (c === 0x90) { if (b[p + 2] === 2) stf[b[p + 1]] = stf[b[p + 1]] || 8000; p += 5; } else if (c === 0x91) p += 5;
    else if (c === 0x92) { if (stf[b[p + 1]]) { stf[b[p + 1]] = u(p + 2); if (st) { const k = (t - st.t) / 44100 * st.f; st.f = u(p + 2) || 1; st.t = t - k / st.f * 44100; } } p += 6; }
    else if (c === 0x93) { if (stf[b[p + 1]] && u(p + 2) !== 0xffffffff) st = { t, ini: u(p + 2), len: (b[p + 6] & 3) === 1 ? u(p + 7) : (b[p + 6] & 3) === 2 ? u(p + 7) / 1000 * stf[b[p + 1]] : 1e9, f: stf[b[p + 1]], loop: b[p + 6] & 128 }; p += 11; }
    else if (c === 0x94) { if (stf[b[p + 1]] || b[p + 1] === 255) st = null; p += 2; }
    else if (c === 0x95) { const B = blk[b.readUInt16LE(p + 2)]; if (B && stf[b[p + 1]]) st = { t, ini: B[0], len: B[1], f: stf[b[p + 1]], loop: b[p + 4] & 1 }; p += 5; }
    else p += c === 0x50 || c === 0x4f ? 2 : c >= 0x30 && c <= 0x3f ? 2 : c >= 0x40 && c <= 0x5f ? 3 : c >= 0xa0 && c <= 0xbf ? 3 : c >= 0xc0 && c <= 0xdf ? 4 : c >= 0xe0 ? 5 : 1;
  }
  pinta(t); const y = new Float32Array(n >> 2); for (let i = 0; i + 8 < n; i += 4) { let q = 0; for (let k = 0; k < 8; k++) q += out[i + k]; y[i >> 2] = q / 8; }
  return { x: y, n: Math.floor(tot / 4) };
}
let [a, bb] = process.argv.slice(2), V = process.argv.includes('-v'), A = dac(a), B = dac(bb), N = Math.min(A.n, B.n), W = Math.round(SR * 0.1);
// tira a media movel (o DAC parado num valor nao soa) e compara
const ac = x => { const o = new Float32Array(x.length); let m = 0; for (let i = 0; i < x.length; i++) { m += (x[i] - m) * 0.01; o[i] = x[i] - m; } return o; };
const X = ac(A.x), Y = ac(B.x); // atraso constante do começo (até 0,3 s): pela energia a cada 5 ms
let G0 = 0; { const E = x => { const o = []; for (let i = 0; i + 55 < Math.min(x.length, SR * 40); i += 55) { let e = 0; for (let k = 0; k < 55; k++) e += Math.abs(x[i + k]); o.push(e); } return o; }, u = E(X), v = E(Y); let m = -1; for (let j = 0; j <= 120; j++) { const g = j & 1 ? -(j + 1 >> 1) : j >> 1; let c = 0; for (let i = 60; i < u.length - 60; i++) c += Math.min(u[i], v[i + g] || 0); if (c > m * 1.03) { m = c; G0 = g * 55; } } }
let s = 0, q = 0, ruim = 0; const J = Math.round(SR * 0.025);
for (let i = 0; i + W < N; i += W) {
  let ea = 0, eb = 0; for (let k = 0; k < W; k++) { ea += X[i + k] ** 2; eb += (Y[i + G0 + k] || 0) ** 2; }
  if (ea / W < 2 && eb / W < 2) continue;
  let best = 0, bj = 0; for (let j = -J; j <= J; j++) { let c = 0, e2 = 0; if (i + G0 + j < 0) continue; for (let k = 0; k < W; k += 3) { const y = Y[i + G0 + j + k] || 0; c += X[i + k] * y; e2 += y * y; } const r = 3 * c / Math.sqrt(ea * 3 * e2 + 1e-9); if (r > best) { best = r; bj = j; } }
  q++; s += best; if (best < 0.9) { ruim++; } if (V) console.log((i / SR).toFixed(1) + 's', best.toFixed(3), (bj / SR * 1000).toFixed(1) + 'ms', 'forca', Math.sqrt(ea / W).toFixed(1), Math.sqrt(eb / W).toFixed(1));
}
console.log(q ? `DAC: ${q} trechos com som, semelhança ${(s / q).toFixed(3)}, ${ruim} abaixo de 0,9` : 'DAC: sem som');
