const fs=require("fs"),z=require("zlib"),cp=require("child_process"),X=require("/home/claude/registro-gamer/tools/xgm.js");
const l=cp.execSync('find /home/claude/registro-gamer/Chiptunes -iname "*.vgz" -path "*ega*rive*" | sort | awk "NR%23==7" | head -36').toString().trim().split("\n");
const tool={xgm1:(e)=>e==="xgm"?`/tmp/xgm/xgmtool a.vgm a.xgm -s`:`/tmp/xgm/xgmtool a.xgm a.xgc -s`,xgm2:(e)=>`java -jar /tmp/SGDK/bin/xgm2tool.jar a.vgm a.${e} -s`};
let tot={};const soma=(k,ok)=>{tot[k]=tot[k]||[0,0];tot[k][ok?0:1]++};
for(const f of l){const v=z.gunzipSync(fs.readFileSync(f));fs.writeFileSync("a.vgm",v);const at=v.readUInt32LE(0x18),lp=v.readUInt32LE(0x20);
 for(const t of["xgm1","xgm2"]){const M={};for(const e of["xgm","xgc"]){try{fs.rmSync("a."+e,{force:true});cp.execSync(tool[t](e),{stdio:"pipe",timeout:60000});const b=new Uint8Array(fs.readFileSync("a."+e));const k=X.detect(b,e);M[e]=X.read(b,{ext:e});M[e].k=k;X.toVgm(b,{ext:e});X.pcm(b,{ext:e})}catch(q){M[e]={err:String(q.message).split("\n")[0].slice(0,120)}}}
  const n=f.split("/").pop().slice(0,40);
  for(const e of["xgm","xgc"]){if(M[e].err){soma(t+"."+e+" abre",0);console.log(n,t,e,M[e].err);continue}soma(t+"."+e+" abre",1);
   const L=lp?Math.round((at-lp)/735*10)/10:-1,g=M[e].m.laco,d=lp?Math.abs(g-L):g===-1?0:9;soma(t+"."+e+" laco = VGM",d<=2);if(d>2)console.log(n,t,e,"laco",g,"vgm",L,"quadros",M[e].m.Q.length,"vgm",(at/735).toFixed(1));
   const dq=Math.abs(M[e].m.Q.length-at/735);soma(t+"."+e+" duracao",dq<=3);if(dq>3)console.log(n,t,e,"quadros",M[e].m.Q.length,"vgm",(at/735).toFixed(1))}
  if(!M.xgm.err&&!M.xgc.err){const s=m=>JSON.stringify(m.m.Q.map(q=>q.filter(a=>1)));const a=M.xgm.m.Q,b=M.xgc.m.Q;let dif=0;for(let i=0;i<Math.max(a.length,b.length);i++)if(JSON.stringify((a[i]||[]).slice().sort())!==JSON.stringify((b[i]||[]).slice().sort()))dif++;soma(t+" xgm = xgc em todos os quadros",dif===0);if(dif)console.log(n,t,"quadros diferentes entre xgm e xgc:",dif,"de",a.length)}
 }}
console.log(tot);
