// Lista os disparos de sample do DAC de um VGM: hora, início no banco, amostras tocadas e taxa (Hz)
const fs = require('fs'), zlib = require('zlib');
let d = fs.readFileSync(process.argv[2]); if (d[0] == 0x1f) d = zlib.gunzipSync(d);
const T0 = +(process.argv[3] || 0), T1 = +(process.argv[4] || 5);
const off = 0x34 + d.readUInt32LE(0x34); let t = 0, p = off, cur = null; const hits = []; let freq = 0; const blocks = []; let bl = 0;
for (;;) { const c = d[p]; if (c === 0x66 || p >= d.length) break;
  if (c === 0x52 || c === 0x53) { if (c === 0x52 && d[p + 1] === 0x2B) hits.push({ t, k: 'DAC ' + (d[p + 2] >> 7) }); p += 3; }
  else if (c === 0x50 || c === 0x4F) p += 2; else if (c === 0x61) { t += d.readUInt16LE(p + 1); p += 3; } else if (c === 0x62) { t += 735; p++; } else if (c === 0x63) { t += 882; p++; }
  else if ((c & 0xF0) === 0x70) { t += (c & 15) + 1; p++; }
  else if ((c & 0xF0) === 0x80) { if (cur) { cur.n++; cur.t1 = t; } t += c & 15; p++; }
  else if (c === 0xE0) { cur = { t, k: 'E0', o: d.readUInt32LE(p + 1), n: 0, t1: t }; hits.push(cur); p += 5; }
  else if (c === 0x67) { const sz = d.readUInt32LE(p + 3) & 0x7fffffff; blocks.push([bl, sz]); bl += sz; p += 7 + sz; }
  else if (c === 0x92) { freq = d.readUInt32LE(p + 2); p += 6; }
  else if (c === 0x95) { const b = blocks[d.readUInt16LE(p + 2)]; hits.push({ t, k: '95', o: b ? b[0] : -1, n: b ? b[1] : 0, f: freq, loop: d[p + 4] & 1 }); p += 5; }
  else if (c === 0x93) { hits.push({ t, k: '93', o: d.readUInt32LE(p + 2), n: d.readUInt32LE(p + 7), f: freq, m: d[p + 6] }); p += 11; }
  else if (c === 0x94) { hits.push({ t, k: 'stop' }); p += 2; } else if (c === 0x90 || c === 0x91) p += 5; else p++;
}
hits.filter(h => h.t / 44100 >= T0 && h.t / 44100 < T1).forEach(h => console.log((h.t / 44100).toFixed(3), h.k, h.o != null ? 'off ' + h.o : '', h.n != null ? 'n ' + h.n : '', h.k === 'E0' && h.n > 1 ? 'taxa ' + Math.round((h.n - 1) * 44100 / (h.t1 - h.t)) + ' dur ' + ((h.t1 - h.t) / 44100).toFixed(3) : '', h.f ? 'taxa ' + h.f + ' dur ' + (h.n / h.f).toFixed(3) : '', h.loop ? 'loop' : ''));
