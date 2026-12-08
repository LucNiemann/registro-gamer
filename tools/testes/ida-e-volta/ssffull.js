// Importa um SSF (como o Tracker faz) e grava o .fur: node ssffull.js A.ssf saida(sem .fur) [segundos]
const fs = require('fs'), path = require('path');
const rip = require('./ssfrip.js');
(async () => {
  const f = process.argv[2], out = process.argv[3], secs = +process.argv[4] || 120;
  const R = await rip(f, secs);
  const r = RGVGM.parse(R.d, { events: true, pcm: true, name: path.basename(f), rip: R });
  const o = RGFUR.build(r, Object.assign({ lang: 'pt' }, process.env.ROWF ? { rowFrames: +process.env.ROWF } : {}, process.env.RM ? { rowMode: process.env.RM } : {}));
  fs.writeFileSync(out + '.fur', o.bytes);
  if (r.scspDsp) console.log('dsp rbl', r.scspDsp.rbl);
  console.log('seg', R.seconds, 'hz', o.hz, 'R', o.rowFramesAvg, 'linhas', o.rows, 'loop', JSON.stringify(o.autoLoop), 'timbres', r.timbres.length, 'ins', o.instruments, 'chips', r.chips.join(','));
})();
