const fs=require('fs'),path=require('path');global.window=global;global.self=global;
eval(fs.readFileSync('/home/claude/niemann333/registro-gamer/chiptune-player/vgm-midi.js','utf8')+';global.RGVGM=RGVGM;global.RGFUR=window.RGFUR;');
for(const f of process.argv.slice(2)){let buf=fs.readFileSync(f);if(buf[0]==0x1f&&buf[1]==0x8b)buf=require('zlib').gunzipSync(buf);
 const r=RGVGM.parse(new Uint8Array(buf),{events:true,pcm:true,name:path.basename(f)});const o=RGFUR.build(r,{lang:'pt'});
 console.log(path.basename(f).slice(0,40).padEnd(40),'rateHz',r.rateHz,'-> hz',o.hz,'linha',o.speeds.join(' '));}
