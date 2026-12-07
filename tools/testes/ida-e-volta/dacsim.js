// Simula a saída do DAC do YM2612 de um VGM (escritas 0x2A/0x8n e streams 0x90-0x95) e compara dois VGM:
// volume (RMS) em janelas de 20 ms e o lado (pan do canal 6). uso: node dacsim.js A.vgm B.vgm [lag_s]
'use strict';
const fs = require('fs'), zlib = require('zlib');
function sim(f) {
  let d = fs.readFileSync(f); if (d[0] == 0x1f) d = zlib.gunzipSync(d);
  const ver = d.readUInt32LE(8), off = ver >= 0x150 && d.readUInt32LE(0x34) ? 0x34 + d.readUInt32LE(0x34) : 0x40;
  const total = d.readUInt32LE(0x18), out = new Float32Array(total + 1), pan = new Uint8Array(Math.ceil(total / 882) + 2);
  const bank = [], blocks = []; let bankLen = 0;
  const bankAt = (o) => { for (const b of bank) { if (o < b.length) return b[o]; o -= b.length; } return 128; };
  let t = 0, p = off, val = 128, dacOn = 0, lr = 3, ptr = 0;
  const st = { f: 0, pos: 0, end: 0, loop: 0, start: 0, on: 0, acc: 0 };
  const adv = (n) => {
    for (let i = 0; i < n && t < total; i++, t++) {
      if (st.on && st.f) { st.acc += st.f / 44100; while (st.acc >= 1) { st.acc -= 1; if (st.pos >= st.end) { if (st.loop) st.pos = st.start; else { st.on = 0; break; } } val = bankAt(st.pos++); } }
      out[t] = dacOn && lr ? (val - 128) / 128 : 0;
      if (t % 882 === 0) pan[t / 882] = dacOn ? lr : 0;
    }
  };
  for (;;) {
    const c = d[p]; if (c === 0x66 || p >= d.length) break;
    if (c === 0x52 || c === 0x53) { const a = d[p + 1], v = d[p + 2];
      if (c === 0x52 && a === 0x2A) val = v; if (c === 0x52 && a === 0x2B) dacOn = v >> 7; if (c === 0x53 && a === 0xB6) lr = v >> 6; p += 3; }
    else if (c === 0x50 || c === 0x4F) p += 2;
    else if (c === 0x61) { adv(d.readUInt16LE(p + 1)); p += 3; } else if (c === 0x62) { adv(735); p++; } else if (c === 0x63) { adv(882); p++; }
    else if ((c & 0xF0) === 0x70) { adv((c & 15) + 1); p++; }
    else if ((c & 0xF0) === 0x80) { val = bankAt(ptr++); adv(c & 15); p++; }
    else if (c === 0xE0) { ptr = d.readUInt32LE(p + 1); p += 5; }
    else if (c === 0x67) { const sz = d.readUInt32LE(p + 3) & 0x7fffffff; if (d[p + 2] === 0) { blocks.push({ s: bankLen, l: sz }); bank.push(d.subarray(p + 7, p + 7 + sz)); bankLen += sz; } p += 7 + sz; }
    else if (c === 0x90 || c === 0x91) p += 5;
    else if (c === 0x92) { st.f = d.readUInt32LE(p + 2); p += 6; }
    else if (c === 0x93) { const o = d.readUInt32LE(p + 2), m = d[p + 6], l = d.readUInt32LE(p + 7); st.start = st.pos = o; st.end = (m & 15) === 3 ? bankLen : (m & 15) === 2 ? o + Math.round(l * st.f / 1000) : o + l; st.loop = m & 0x80; st.on = 1; st.acc = 0; p += 11; }
    else if (c === 0x94) { st.on = 0; p += 2; }
    else if (c === 0x95) { const b = blocks[d.readUInt16LE(p + 2)]; if (b) { st.start = st.pos = b.s; st.end = b.s + b.l; st.loop = d[p + 4] & 1; st.on = 1; st.acc = 0; } p += 5; }
    else if (c >= 0x30 && c <= 0x3F) p += 2; else if (c >= 0x40 && c <= 0x4E) p += 3; else if (c >= 0x51 && c <= 0x5F) p += 3;
    else if (c >= 0xA0 && c <= 0xBF) p += 3; else if (c >= 0xC0 && c <= 0xDF) p += 4; else if (c >= 0xE1) p += 5; else p++;
  }
  return { out, pan, total };
}
const A = sim(process.argv[2]), B = sim(process.argv[3]), lag = Math.round((+process.argv[4] || 0) * 44100);
const W = 882, n = Math.floor(Math.min(A.total, B.total - lag) / W);
const rms = (x, s) => { let m = 0, e = 0; for (let i = s; i < s + W; i++) m += x[i]; m /= W; for (let i = s; i < s + W; i++) e += (x[i] - m) * (x[i] - m); return Math.sqrt(e / W); };   // sem o nível de repouso (DC)
let bad = 0, act = 0, panBad = 0; const rep = [];
for (let k = 0; k < n; k++) {
  const ra = rms(A.out, k * W), rb = rms(B.out, k * W + lag);
  if (ra > 0.02 || rb > 0.02) { act++; const db = 20 * Math.log10((rb + 1e-4) / (ra + 1e-4)); if (Math.abs(db) > 3) { bad++; if (rep.length < (+process.env.NREP || 12)) rep.push((k * 0.02).toFixed(2) + 's ' + ra.toFixed(3) + '/' + rb.toFixed(3)); } }
  if (A.pan[k] !== B.pan[Math.round((k * W + lag) / W)] && (ra > 0.02 || rb > 0.02)) panBad++;
}
console.log('janelas com DAC', act, 'volume >3 dB diferente', bad, '(' + (100 * bad / Math.max(1, act)).toFixed(1) + '%)', 'pan diferente', panBad);
console.log(rep.join(' | '));
if (process.env.PERSEC) {
  const line = [];
  for (let s = 0; s < Math.floor(Math.min(A.total, B.total) / 44100); s++) {
    let ea = 0, eb = 0; for (let i = s * 44100; i < (s + 1) * 44100; i++) { ea += A.out[i] * A.out[i]; eb += B.out[i + lag] * B.out[i + lag]; }
    line.push(s + ':' + (10 * Math.log10((eb + 1e-6) / (ea + 1e-6))).toFixed(1) + (process.env.PERSEC == 2 ? '(' + (10 * Math.log10(ea / 44100 + 1e-9)).toFixed(0) + ')' : ''));
  }
  console.log('dB por segundo (B-A):', line.join(' '));
}
