// Importa um VGM como o Tracker faz e grava o .fur. uso: node vgmfull.js entrada.vgm saida(sem .fur)  (RM=editar, VM=vgm-midi.js)
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'); global.window = global; global.self = global; if (process.env.STRICT) global.RG_VGMCONT0 = 1;
eval(fs.readFileSync(process.env.VM || '/home/claude/niemann333/registro-gamer/chiptune-player/vgm-midi.js', 'utf8') + ';global.RGVGM=RGVGM;global.RGFUR=window.RGFUR;');
const [fi, fo] = process.argv.slice(2);
let buf = fs.readFileSync(fi); if (buf[0] == 0x1f && buf[1] == 0x8b) buf = zlib.gunzipSync(buf);
const r = RGVGM.parse(new Uint8Array(buf), { events: true, pcm: true, pcm4: true, name: path.basename(fi) });
const o = RGFUR.build(r, Object.assign({ lang: 'pt' }, process.env.RM ? { rowMode: process.env.RM } : {}, process.env.HZ ? { hz: +process.env.HZ } : {}, process.env.RF ? { rowFrames: +process.env.RF } : {}));
fs.writeFileSync(fo + '.fur', o.bytes);
console.log('hz', o.hz || '', 'R', (o.rowFramesAvg || 0).toFixed(2), 'linhas', o.rows, 'loop', JSON.stringify(o.autoLoop || null), 'canais', (o.channels || []).length || '');
