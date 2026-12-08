// Roda um SSF no rgrip (Highly Theoretical) e devolve o registro: require('./ssfrip.js')(arquivo, segundos)
const fs = require('fs'), path = require('path'), zlib = require('zlib');
global.window = global; global.self = global;
if (!global.RGVGM) eval(fs.readFileSync(process.env.VM || '/home/claude/niemann333/registro-gamer/chiptune-player/vgm-midi.js', 'utf8') + ';global.RGVGM=RGVGM;global.RGFUR=window.RGFUR;');
const RGRIP = require(process.env.RIP || '/tmp/ripm/out/rgrip-dev.js');
module.exports = async function (f, secs) {
  const M = await RGRIP(); const d = new Uint8Array(fs.readFileSync(f)), dir = path.dirname(f);
  const ld = await RGVGM.fmt.psfLoad(d, n => Promise.resolve(new Uint8Array(fs.readFileSync(path.join(dir, n)))), x => Promise.resolve(new Uint8Array(zlib.inflateSync(Buffer.from(x)))));
  M._ssf_begin(); ld.sections.forEach(s => { const p = M._malloc(s.length); M.HEAPU8.set(s, p); M._ssf_section(p, s.length); M._free(p); });
  const tl = RGVGM.fmt.psfSecs(ld.tags) || secs; secs = Math.min(secs || tl, tl);
  const cnt = M._ssf_run(secs);
  return { log: new Float64Array(M.HEAPF64.buffer, M._rip_log(), cnt * 4).slice(), blob: M.HEAPU8.slice(M._rip_blob(), M._rip_blob() + M._rip_blob_size()), info: { song: ld.tags.title || '' }, seconds: secs, tags: ld.tags, d };
};
if (require.main === module) module.exports(process.argv[2], +process.argv[3] || 30).then(R => { const c = {}; for (let i = 0; i < R.log.length; i += 4) c[R.log[i + 1]] = (c[R.log[i + 1]] || 0) + 1; console.log(c, 'blob', R.blob.length, 'seg', R.seconds); for (let i = 0; i < 200; i += 4) if (R.log[i+1] != 40) console.log(R.log.slice(i, i + 4).join(' ')); });
