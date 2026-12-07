// deixa só um canal do YM2151 tocar (KEY ON dos outros vira KEY OFF): node opmsolo.js in out ch
const fs=require('fs');let d=Buffer.from(fs.readFileSync(process.argv[2]));const ch=+process.argv[4];let p=0x34+d.readUInt32LE(0x34);
for(;p<d.length;){const c=d[p];if(c==0x66)break;if(c==0x54){if(d[p+1]==8&&(d[p+2]&7)!=ch)d[p+2]&=7;p+=3;continue;}
if(c==0x61)p+=3;else if(c==0x67)p+=7+(d.readUInt32LE(p+3)&0x7fffffff);else if(c>=0x51&&c<=0x5f||c>=0xa0&&c<=0xbf)p+=3;else if(c==0x50||c==0x4f)p+=2;else if(c>=0xc0&&c<=0xdf)p+=4;else if(c>=0xe0)p+=5;else p++;}
fs.writeFileSync(process.argv[3],d);
