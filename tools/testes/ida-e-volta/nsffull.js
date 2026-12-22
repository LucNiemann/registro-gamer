// Importa um NSF como o Tracker faz: grava o .fur e o VGM das escritas (para comparar com o exportado).
// uso: node nsffull.js entrada.nsf saida(sem extensao) [faixa a partir de 0] [segundos]     (VM=vgm-midi.js RIP=rg-rip.js RM=editar)
'use strict';
const fs = require('fs'), path = require('path'); global.window = global; global.self = global;
const P = path.join(__dirname, '../../../chiptune-player/');
eval(fs.readFileSync(process.env.VM || P + 'vgm-midi.js', 'utf8') + ';global.RGVGM=RGVGM;global.RGFUR=window.RGFUR;');
const RGRIP = require(process.env.RIP || P + 'rg-rip.js');
(async () => {
  const M = await RGRIP(), [f, out, tr, sg] = process.argv.slice(2), secs = +sg || 60, d = new Uint8Array(fs.readFileSync(f));
  const p = M._malloc(d.length); M.HEAPU8.set(d, p); M._rip_open(p, d.length); const cnt = M._rip_run(+tr || 0, secs);
  const R = { log: new Float64Array(M.HEAPF64.buffer, M._rip_log(), cnt * 4).slice(), blob: M.HEAPU8.slice(M._rip_blob(), M._rip_blob() + M._rip_blob_size()), info: { song: '' }, seconds: secs };
  const k = RGVGM.fmt.ripKind(d), v = RGVGM.fmt.ripToVGM(k, d, R); fs.writeFileSync(out + '.A.vgm', v.vgm || v);
  const r = RGVGM.parse(d, { events: true, pcm: true, name: path.basename(f), rip: R }), o = RGFUR.build(r, Object.assign({ lang: 'pt' }, process.env.RM ? { rowMode: process.env.RM } : {}));
  fs.writeFileSync(out + '.fur', o.bytes); console.log(r.format, 'hz', o.hz, 'R', o.rowFramesAvg, 'linhas', o.rows, 'loop', JSON.stringify(o.autoLoop));
})().catch(e => { console.log('ERRO', e.message); process.exit(1); });
