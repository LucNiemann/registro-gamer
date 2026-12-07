// node furrows.js arq.fur canal indice : linhas do padrão (nota ins vol efeitos)
const fs=require('fs');const b=fs.readFileSync(process.argv[2]);const CH=+process.argv[3],IX=+process.argv[4];
const NN=['C-','C#','D-','D#','E-','F-','F#','G-','G#','A-','A#','B-'];
for(let i=0;i<b.length-4;i++){if(b[i]==0x50&&b[i+1]==0x41&&b[i+2]==0x54&&b[i+3]==0x4e){
  let q=i+8;const ch=b[q+1],ix=b.readUInt16LE(q+2);q+=4;while(b[q])q++;q++;
  if(ch!==CH||ix!==IX)continue;
  const lim=i+8+b.readUInt32LE(i+4);let row=0;
  for(;q<lim;){const m=b[q++];if(m==0xff)break;if(m&0x80){row+=(m&0x7f)+2;continue;}if(m==0){row++;continue;}
    let em=0;if(m&32)em|=b[q++];if(m&64)em|=b[q++]<<8;if(!(m&32)){if(m&8)em|=1;if(m&16)em|=2;}
    let s=String(row).padStart(3)+' ';
    if(m&1){const n=b[q++];s+=(n==180?'OFF':n==181?'===':n<180?NN[n%12]+(Math.floor(n/12)-5):'?'+n)+' ';}else s+='... ';
    if(m&2)s+='i'+b[q++].toString(16)+' ';if(m&4)s+='v'+b[q++].toString(16)+' ';
    for(let k=0;k<8;k++){if(em&(1<<(2*k))){const c=b[q++];const v=(em&(2<<(2*k)))?b[q++]:-1;s+=c.toString(16).toUpperCase().padStart(2,'0')+(v>=0?v.toString(16).toUpperCase().padStart(2,'0'):'..')+' ';}}
    console.log(s);row++;}
}}
