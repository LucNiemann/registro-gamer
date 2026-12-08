// escritas de registradores num intervalo (para depurar a ida e volta). uso: node regs.js arq.vgm t0 t1 regs(hex, vírgula) [porta]
const fs=require('fs');const [f,t0,t1,rs,pt]=process.argv.slice(2);const want=rs.split(',').map(x=>parseInt(x,16));const d=fs.readFileSync(f);
let p=0x34+d.readUInt32LE(0x34),t=0,o=[];const P=pt?+pt:0;
while(p<d.length){const c=d[p];if(c===0x66)break;
 if(c===0x55||c===0x56||c===0x57||c===0x58||c===0x59||c===0xA0){const port=(c===0x57||c===0x59)?1:0;if(port===P&&want.includes(d[p+1])&&t/44100>=+t0&&t/44100<=+t1)o.push((t/44100).toFixed(3)+':'+d[p+1].toString(16)+'='+d[p+2].toString(16));p+=3;}
 else if(c===0x61){t+=d.readUInt16LE(p+1);p+=3;}else if(c===0x62){t+=735;p++;}else if(c===0x63){t+=882;p++;}else if((c&0xf0)===0x70){t+=(c&15)+1;p++;}else if((c&0xf0)===0x80){t+=c&15;p++;}
 else if(c===0x67)p+=7+(d.readUInt32LE(p+3)&0x7fffffff);else if(c>=0xc0&&c<=0xdf)p+=4;else if(c>=0xe0)p+=5;else p+=3;}
console.log(o.join(' '));
