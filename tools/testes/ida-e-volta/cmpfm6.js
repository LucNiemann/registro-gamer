// O que se ouve no canal 6 do YM2612 (FM quando o DAC está desligado; 'dac' quando ligado), a cada 5 ms. uso: node cmpfm6.js A.vgm B.vgm [-v]
'use strict';
const fs = require('fs');
const CAR = [[3], [3], [3], [3], [1, 3], [1, 2, 3], [1, 2, 3], [0, 1, 2, 3]], RG = [0x42, 0x4a, 0x46, 0x4e];
function le(f) {
  const b = fs.readFileSync(f), u = o => b.readUInt32LE(o); let p = 0x34 + (u(0x34) || 12), t = 0, s = 0, dac = 0, key = 0, rel = -1e9, ata = 0; const y = new Uint8Array(256).fill(127), o = [];
  const foto = () => { if (dac) return { m: 'dac' }; if (!key || !(y[0xb6] & 0xc0)) return { m: 'mudo' }; let tl = 127; CAR[y[0xb2] & 7].forEach(q => tl = Math.min(tl, y[RG[q]] & 127)); if (tl > 0x5f) return { m: 'mudo' };
    const f = ((y[0xa6] & 7) << 8 | y[0xa2]) * 2 ** (y[0xa6] >> 3 & 7); return { m: 'fm', tl, n: 12 * Math.log2(f || 1), a: y[0xb2] & 63 }; };
  const anda = n => { t += n; while (s * 220.5 < t) { o.push(foto()); s++; } };
  while (p < b.length) { const x = b[p]; if (x === 0x66) break; let n = 1;
    if (x === 0x53) { y[b[p + 1]] = b[p + 2]; n = 3; } else if (x === 0x52) { const a = b[p + 1], d = b[p + 2]; n = 3; if (a === 0x2b) dac = d >> 7; if (a === 0x28 && (d & 7) === 6) key = d >> 4; }
    else if (x === 0x61) { anda(b.readUInt16LE(p + 1)); n = 3; } else if (x === 0x62) anda(735); else if (x === 0x63) anda(882); else if ((x & 0xf0) === 0x70) anda((x & 15) + 1); else if ((x & 0xf0) === 0x80) anda(x & 15);
    else if (x === 0x67) n = 7 + (u(p + 3) & 0x7fffffff); else n = x === 0x90 || x === 0x91 || x === 0x95 ? 5 : x === 0x92 ? 6 : x === 0x93 ? 11 : x === 0x94 ? 2 : x >= 0xe0 ? 5 : x >= 0xc0 ? 4 : x === 0x50 || x === 0x4f ? 2 : 3;
    p += n; }
  return o;
}
function compara(fa, fb) {
const A = le(fa); let B = le(fb);
  // atraso constante entre os dois (silêncio do começo): o que melhor casa os ataques, até 0,6 s
  { let m = -1, mg = 0; const st = Math.max(3, A.length / 3000 | 0);
    for (let k = 0; k <= 180; k++) { const g = k & 1 ? -(k + 1 >> 1) : k >> 1; let q = 0, n = 0; for (let i = 100; i < Math.min(A.length, 12000) - 100; i += st) { const a = A[i], b = B[i + g]; if (!b) continue; n++; if (a.m === b.m && (a.m !== 'fm' || Math.abs(a.n - b.n) < 0.3)) q++; } q /= n || 1; if (q > m + 0.002) { m = q; mg = g; } }
    if (mg > 0) B = B.slice(mg); else if (mg < 0) B = Array(-mg).fill({ m: 'mudo' }).concat(B); }
  const V = process.argv.includes('-v'), N = Math.min(A.length, B.length) - 10; let falta = 0, sobra = 0, alt = 0, vol = 0, tot = 0, fm = 0, ini = -1, L = [];
// tolerancia de +-20 ms
for (let i = 5; i < N; i++) { const a = A[i]; let ok = 0, so = 0, sn = 0; for (let j = -4; j <= 4; j++) { const b = B[i + j]; if (b.m === 'fm' === (a.m === 'fm')) { so = 1; if (a.m !== 'fm') { ok = 1; break; } if (Math.abs(a.n - b.n) < 0.1) { sn = 1; if (Math.abs(a.tl - b.tl) < 2) { ok = 1; break; } } } }
  tot++; if (a.m === 'fm') fm++; if (!ok) { if (!so) a.m === 'fm' ? falta++ : sobra++; else if (!sn) alt++; else vol++; if (ini < 0) ini = i; } else if (ini >= 0) { L.push([ini, i]); ini = -1; } }
  if (ini >= 0) L.push([ini, N]);
  if (require.main !== module) return { dac: A.some(x => x.m === 'dac'), L: L.map(x => [x[0] / 200, x[1] / 200]) };
if (V) L.filter(x => x[1] - x[0] > 3).slice(0, 14).forEach(([a, b]) => console.log((a / 200).toFixed(3), (b - a) * 5 + 'ms', JSON.stringify(A[a + 2 < b ? a + 2 : a]), JSON.stringify(B[a + 2 < b ? a + 2 : a])));
const P = x => (100 * x / tot).toFixed(1); console.log(`FM6 ${P(fm)}% do tempo | falta ${P(falta)} sobra ${P(sobra)} altura ${P(alt)} volume ${P(vol)}`);
}
if (require.main === module) compara(process.argv[2], process.argv[3]);
module.exports = { compara };
