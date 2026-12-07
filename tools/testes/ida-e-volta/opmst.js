// estado dos registradores do canal em cada KEY ON (YM2151). node opmst.js f.vgm ch t0 t1
const fs=require('fs');let d=fs.readFileSync(process.argv[2]);if(d[0]==0x1f)d=require('zlib').gunzipSync(d);
const ch=+process.argv[3],t0=+process.argv[4],t1=+process.argv[5];let t=0,p=0x34+d.readUInt32LE(0x34);const r=new Uint8Array(256);const out=[];
for(;;){const c=d[p];if(c==0x66||p>=d.length)break;const T=t/44100;if(T>t1)break;
if(c==0x54){const a=d[p+1],v=d[p+2];r[a]=v;if(a==8&&(v&7)==ch&&(v>>3)&&T>=t0){const ops=[0,8,16,24].map(o=>[0x40,0x60,0x80,0xa0,0xc0,0xe0].map(b=>r[b+o+ch].toString(16).padStart(2,'0')).join('.')).join(' ');out.push(T.toFixed(3)+' k'+(v>>3).toString(16)+' con'+r[0x20+ch].toString(16)+' kc'+r[0x28+ch].toString(16)+' kf'+r[0x30+ch].toString(16)+' ams'+r[0x38+ch].toString(16)+' | '+ops+' |lfo '+r[0x18].toString(16)+'.'+r[0x19].toString(16)+'.'+r[0x1b].toString(16))}p+=3;continue;}
if(c==0x61){t+=d.readUInt16LE(p+1);p+=3}else if(c==0x62){t+=735;p++}else if(c==0x63){t+=882;p++}else if((c&0xf0)==0x70){t+=(c&15)+1;p++}else if((c&0xf0)==0x80){t+=c&15;p++}else if(c==0x67)p+=7+(d.readUInt32LE(p+3)&0x7fffffff);else if(c>=0x51&&c<=0x5f||c>=0xa0&&c<=0xbf)p+=3;else if(c==0x50||c==0x4f)p+=2;else if(c>=0xc0&&c<=0xdf)p+=4;else if(c>=0xe0)p+=5;else p++;}
console.log(out.join('\n'));
