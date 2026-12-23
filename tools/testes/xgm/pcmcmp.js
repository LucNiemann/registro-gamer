const X=require('../../xgm.js'),fs=require('fs');
const R=f=>X.pcm(new Uint8Array(fs.readFileSync(f)),{ext:f.split('.').pop()});const a=R(process.argv[2]),b=R(process.argv[3]);
const g=(P,h)=>{if(!h.id)return'0';let d=[...P.amostras[h.id]];if(h.meia){const e=[];d.forEach(x=>e.push(x,x));d=e}while(d.length&&d[d.length-1]==128)d.pop();return d};
// off de canal que já acabou não conta
const A=a.toques.filter(h=>h.id),B=b.toques.filter(h=>h.id);let ig=0,dt={},ds=0,ch=0;const used=new Set();
for(const h of A){let k=-1;for(let i=0;i<B.length;i++)if(!used.has(i)&&B[i].c==h.c&&Math.abs(B[i].t-h.t)<=1600){k=i;break}
 if(k<0){ch++;continue}used.add(k);const q=Math.round((B[k].t-h.t)/735);dt[q]=(dt[q]||0)+1;const x=g(a,h),y=g(b,B[k]);const n=Math.min(x.length,y.length);let m=0;for(let i=0;i<n;i++)m=Math.max(m,Math.abs(x[i]-y[i]));if(m>1||Math.abs(x.length-y.length)>2)ds++}
console.log('toques',A.length,B.length,'perdidos',ch,'desvio(quadros)',JSON.stringify(dt),'sample diferente',ds,'paradas',a.toques.length-A.length,b.toques.length-B.length,'canais',[0,1,2,3].map(c=>A.filter(h=>h.c==c).length+'/'+B.filter(h=>h.c==c).length).join(' '));
