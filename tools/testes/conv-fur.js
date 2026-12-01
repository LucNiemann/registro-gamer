const fs=require('fs'),path=require('path');global.window=global;global.self=global;
eval(fs.readFileSync('/home/claude/niemann333/registro-gamer/chiptune-player/vgm-midi.js','utf8')+';global.RGVGM=RGVGM;global.RGFUR=window.RGFUR;');
const sf2=new Uint8Array(fs.readFileSync('/home/claude/niemann333/registro-gamer/chiptune-player/soundfonts/gmgsx-plus.sf2'));
let ok=0,bad=0;const out=process.env.OUT;
for(const f of process.argv.slice(2)){try{let buf=fs.readFileSync(f);if(buf[0]==0x1f&&buf[1]==0x8b)buf=require("zlib").gunzipSync(buf);const r=RGVGM.parse(new Uint8Array(buf),{events:true,pcm:true,name:path.basename(f),sf2});const o=RGFUR.build(r,{lang:'pt'});ok++;if(out)fs.writeFileSync(out+'/'+path.basename(f)+'.fur',o.bytes);}catch(e){bad++;console.log(path.basename(f),'ERRO',e.message)}}
console.log('ok',ok,'erros',bad);
