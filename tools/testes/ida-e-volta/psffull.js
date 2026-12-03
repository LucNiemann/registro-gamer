// Importa um PSF (como o Tracker faz) e grava o .fur: node psffull.js A.psf saida(sem .fur) [segundos]
const fs=require('fs'),path=require('path'),zlib=require('zlib');global.window=global;global.self=global;if(process.env.NODP)global.RG_NODRUMPITCH=1;
eval(fs.readFileSync(process.env.VM||'/home/claude/niemann333/registro-gamer/chiptune-player/vgm-midi.js','utf8')+';global.RGVGM=RGVGM;global.RGFUR=window.RGFUR;');
const RGRIP=require(process.env.RIP||'/tmp/ripm/out/rgrip-dev.js');
(async()=>{const M=await RGRIP();const f=process.argv[2],out=process.argv[3],secs=+process.argv[4]||120;
 const d=new Uint8Array(fs.readFileSync(f)),dir=path.dirname(f);
 const ld=await RGVGM.fmt.psfLoad(d,n=>Promise.resolve(new Uint8Array(fs.readFileSync(path.join(dir,n)))),x=>Promise.resolve(new Uint8Array(zlib.inflateSync(Buffer.from(x)))));
 M._psf_begin(); ld.sections.forEach((s,i)=>{const p=M._malloc(s.length);M.HEAPU8.set(s,p);M._psf_section(p,s.length,i==0?1:0);M._free(p);});
 const cnt=M._psf_run(Math.min(secs,RGVGM.fmt.psfSecs(ld.tags)||secs));
 const R={log:new Float64Array(M.HEAPF64.buffer,M._rip_log(),cnt*4).slice(),blob:M.HEAPU8.slice(M._rip_blob(),M._rip_blob()+M._rip_blob_size()),info:{song:ld.tags.title||''},seconds:secs};
 const r=RGVGM.parse(d,{events:true,pcm:true,name:path.basename(f),rip:R});
 const o=RGFUR.build(r,Object.assign({lang:'pt'},process.env.ROWF?{rowFrames:+process.env.ROWF}:{},process.env.RM?{rowMode:process.env.RM}:{},process.env.NOSNAP?{noSnap:1}:{},process.env.DBGLOOP?{dbgLoop:console.log}:{}));fs.writeFileSync(out+'.fur',o.bytes);
 if(r.psxReverb)console.log('reverb',JSON.stringify(r.psxReverb));console.log('seg',Math.min(secs,RGVGM.fmt.psfSecs(ld.tags)||secs),'hz',o.hz,'R',o.rowFramesAvg,'linhas',o.rows,'loop',JSON.stringify(o.autoLoop),'timbres',r.timbres.length,'ins',o.instruments);
})();
