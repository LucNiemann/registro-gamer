// Projeto de teste do PlayStation (SPU): cada efeito do Furnace nos extremos, uma seção por assunto.
// uso: node psx.js saida.fur  (grava também saida.json com as seções); HZ=… muda a velocidade do tique (60 padrão)
'use strict';
const fs = require('fs'), M = require('./mkfur.js');
const HZ = +(process.env.HZ || 60), SPEED = Math.max(1, Math.round(HZ / 10));
const C4 = 108, OFF = 180, REL = 181, NCH = 24;
const N = (oct, semi) => (oct + 5) * 12 + semi;

let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const saw = Int16Array.from({ length: 56 }, (_, i) => Math.round((i / 56 * 2 - 1) * 20000));
const sine = Int16Array.from({ length: 112 }, (_, i) => Math.round(Math.sin(i / 112 * 2 * Math.PI) * 24000));
const sq = Int16Array.from({ length: 56 }, (_, i) => i < 28 ? 16000 : -16000);
const hit = Int16Array.from({ length: 6720 }, (_, i) => Math.round((rnd() * 2 - 1) * 26000 * Math.exp(-i / 1200)));
const smp = [
  { name: 'serra', data: saw, rate: 14650, c4: 14650, loop: 0 },
  { name: 'seno', data: sine, rate: 29300, c4: 29300, loop: 0 },
  { name: 'quadrada', data: sq, rate: 14650, c4: 14650, loop: 0 },
  { name: 'batida', data: hit, rate: 44100, c4: 44100, loop: -1 },
];
// ADSR do SPU: adsr1 = [15] ataque exp, [14:8] taxa do ataque, [7:4] decaimento, [3:0] nível de sustentação;
// adsr2 = [15] sustentação exp, [14] sustentação descendo, [12:6] taxa, [5] soltura exp, [4:0] soltura
const ins = [];
const I = (name, smpi, a1, a2, mac) => { const m = (mac || []).slice(); if (a1 != null) m.push([5, [a1], null, null, 3]); if (a2 != null) m.push([6, [a2], null, null, 3]); ins.push({ name, it: 4, smp: smpi, mac: m }); return ins.length - 1; };
const iSaw = I('serra (envelope padrão)', 0);
const iSine = I('seno', 1);
const iSq = I('quadrada', 2);
const iHit = I('batida sem loop', 3);
const iAlin = I('ataque linear lento 40', 0, 0x400f, 0x1fc8);
const iAexp = I('ataque exponencial 30', 0, 0xb00f, 0x1fc8);
const iAmax = I('ataque mais lento 7F', 0, 0x7f0f, 0x1fc8);
const iD0 = I('decaimento F, sustentação 0', 0, 0x00f0, 0x1fc8);
const iD8 = I('decaimento 8, sustentação 8', 0, 0x0088, 0x1fc8);
const iSlin = I('sustentação linear descendo', 0, 0x000f, 0x4000 | (0x30 << 6) | 0x08);
const iSexp = I('sustentação exponencial descendo', 0, 0x000f, 0xc000 | (0x30 << 6) | 0x08);
const iSup = I('sustentação linear subindo', 0, 0x0005, 0x0000 | (0x30 << 6) | 0x08);
const iRlin = I('soltura linear 10', 0, 0x000f, 0x1fc0 | 0x10);
const iRexp = I('soltura exponencial 14', 0, 0x000f, 0x1fc0 | 0x20 | 0x14);
const iR1f = I('soltura 1F (mais lenta)', 0, 0x000f, 0x1fc0 | 0x1f);
const iMacVol = I('macro de volume (rampa)', 0, null, null, [[0, [64, 50, 40, 30, 20, 15, 10, 5, 2, 0]]]);
const iMacArp = I('macro de arpejo (0 4 7)', 0, null, null, [[1, [0, 4, 7], 0]]);
const iMacPitch = I('macro de altura', 0, null, null, [[4, [0, 8, 16, 8, 0, 248, 240, 248], 0, null, 1]]);
const iMacPan = I('macro de pan esquerda/direita', 0, null, null, [[12, [255, 128, 0, 128], 0], [13, [0, 128, 255, 128], 0]]);

const cells = [], sections = [];
let row = 0;
const put = (ch, r, v) => cells.push([ch, r, v]);
function sec(name, len, fn) {
  sections.push({ name, row, sec: row * SPEED / HZ }); fn(row); row += len;
  for (let c = 0; c < NCH; c++) {
    put(c, row - 1, { note: OFF });
    put(c, row, { fx: [[0x04, 0], [0x07, 0], [0x00, 0], [0x0A, 0], [0xE5, 0x80], [0x80, 0x80], [0xE3, 0], [0xE4, 0x0F]] });
    put(c, row + 1, { fx: [[0x01, 0], [0x0C, 0]] });
  }
  row += 3;
}

sec('notas: C-1 a C-7 (serra)', 16, r => { for (let o = 1; o <= 7; o++) put(0, r + (o - 1) * 2, { note: N(o, 0), ins: iSaw, vol: 0x7F }); });
sec('notas: cromática em torno de C-4', 14, r => { for (let s = 0; s < 13; s++) put(0, r + s, { note: N(3, 6) + s, ins: iSaw, vol: 0x7F }); });
sec('volume da coluna: 7F a 00', 12, r => { [0x7F, 0x70, 0x60, 0x50, 0x40, 0x30, 0x20, 0x10, 0x08, 0x04, 0x01, 0x00].forEach((v, k) => put(0, r + k, k ? { vol: v } : { note: C4, ins: iSaw, vol: v })); });
sec('arpejo 00xy: 037, 047, 0C0, 0FF, 0100', 22, r => { put(0, r, { note: C4, ins: iSaw, vol: 0x7F, fx: [[0x00, 0x37]] }); put(0, r + 4, { fx: [[0x00, 0x47]] }); put(0, r + 8, { fx: [[0x00, 0xC0]] }); put(0, r + 12, { fx: [[0x00, 0xFF]] }); put(0, r + 16, { fx: [[0x00, 0x00]] }); });
sec('slide 01xx: 01, 08, 40, FF', 22, r => { [1, 8, 0x40, 0xFF].forEach((v, k) => { put(0, r + k * 5, { note: N(3, 0), ins: iSaw, vol: 0x7F, fx: [[0x01, v]] }); put(0, r + k * 5 + 4, { fx: [[0x01, 0]] }); }); });
sec('slide 02xx: 01, 08, 40, FF', 22, r => { [1, 8, 0x40, 0xFF].forEach((v, k) => { put(0, r + k * 5, { note: N(5, 0), ins: iSaw, vol: 0x7F, fx: [[0x02, v]] }); put(0, r + k * 5 + 4, { fx: [[0x02, 0]] }); }); });
sec('portamento 03xx: 01, 10, 40, FF', 26, r => { put(0, r, { note: N(3, 0), ins: iSaw, vol: 0x7F }); [1, 0x10, 0x40, 0xFF].forEach((v, k) => put(0, r + 2 + k * 6, { note: k % 2 ? N(3, 0) : N(4, 7), fx: [[0x03, v]] })); });
sec('vibrato 04xy: 11, 18, 81, 88, F1, FF, 4F', 30, r => { put(0, r, { note: C4, ins: iSine, vol: 0x7F }); [0x11, 0x18, 0x81, 0x88, 0xF1, 0xFF, 0x4F].forEach((v, k) => put(0, r + k * 4, { fx: [[0x04, v]] })); put(0, r + 28, { fx: [[0x04, 0]] }); });
sec('vibrato: formas E3 0-6 e fino E4 01/40/FF', 40, r => { put(0, r, { note: C4, ins: iSine, vol: 0x7F, fx: [[0x04, 0x48]] }); for (let s = 0; s <= 6; s++) put(0, r + s * 4, { fx: [[0xE3, s]] }); [1, 0x40, 0xFF].forEach((v, k) => put(0, r + 28 + k * 4, { fx: [[0xE3, 0], [0xE4, v]] })); });
sec('tremolo 07xy: 11, 4F, F4, 88', 18, r => { put(0, r, { note: C4, ins: iSine, vol: 0x7F }); [0x11, 0x4F, 0xF4, 0x88].forEach((v, k) => put(0, r + k * 4, { fx: [[0x07, v]] })); put(0, r + 16, { fx: [[0x07, 0]] }); });
sec('volume slide 0Axy: 0F, 01, 10, F0, 11', 26, r => { put(0, r, { note: C4, ins: iSaw, vol: 0x7F, fx: [[0x0A, 0x0F]] }); put(0, r + 5, { fx: [[0x0A, 0x01]] }); put(0, r + 10, { vol: 0x10, fx: [[0x0A, 0x10]] }); put(0, r + 15, { fx: [[0x0A, 0xF0]] }); put(0, r + 20, { vol: 0x40, fx: [[0x0A, 0x11]] }); put(0, r + 24, { fx: [[0x0A, 0]] }); });
sec('pan 08xy: F0, 0F, FF, 80, 08, 00', 24, r => { put(0, r, { note: C4, ins: iSaw, vol: 0x7F }); [0xF0, 0x0F, 0xFF, 0x80, 0x08, 0x00].forEach((v, k) => put(0, r + k * 4, { fx: [[0x08, v]] })); });
sec('pan 80xx: 00, 40, 80, C0, FF', 20, r => { put(0, r, { note: C4, ins: iSaw, vol: 0x7F }); [0, 0x40, 0x80, 0xC0, 0xFF].forEach((v, k) => put(0, r + k * 4, { fx: [[0x80, v]] })); });
sec('pan 81xx/82xx: esquerda e direita separados', 20, r => { put(0, r, { note: C4, ins: iSaw, vol: 0x7F, fx: [[0x81, 0xFF], [0x82, 0x00]] }); put(0, r + 4, { fx: [[0x81, 0x00], [0x82, 0xFF]] }); put(0, r + 8, { fx: [[0x81, 0x40], [0x82, 0xC0]] }); put(0, r + 12, { fx: [[0x81, 0x01], [0x82, 0x01]] }); put(0, r + 16, { fx: [[0x81, 0xFF], [0x82, 0xFF]] }); });
sec('E1xy/E2xy: 11, 1C, 81, F1, FC', 26, r => { [0x11, 0x1C, 0x81, 0xF1, 0xFC].forEach((v, k) => { put(0, r + k * 5, { note: N(3, 0), ins: iSaw, vol: 0x7F, fx: [[0xE1, v]] }); put(0, r + k * 5 + 2, { fx: [[0xE2, v]] }); }); });
sec('afinação fina E5xx: 00, 40, 80, C0, FF', 20, r => { put(0, r, { note: C4, ins: iSaw, vol: 0x7F }); [0, 0x40, 0x80, 0xC0, 0xFF].forEach((v, k) => put(0, r + k * 4, { fx: [[0xE5, v]] })); });
sec('corte ECxx (1, 3, 5) e atraso EDxx (1, 3, 5)', 24, r => { [1, 3, 5].forEach((v, k) => put(0, r + k * 2, { note: C4, ins: iSaw, vol: 0x7F, fx: [[0xEC, v]] })); [1, 3, 5].forEach((v, k) => put(0, r + 8 + k * 3, { note: N(4, 7), ins: iSaw, vol: 0x7F, fx: [[0xED, v]] })); put(0, r + 18, { note: C4, ins: iSaw, vol: 0x7F, fx: [[0xED, 2], [0xEC, 4]] }); });
sec('retrigger 0Cxx: 01, 02, 03', 16, r => { put(0, r, { note: C4, ins: iHit, vol: 0x7F, fx: [[0x0C, 1]] }); put(0, r + 4, { note: C4, ins: iHit, fx: [[0x0C, 2]] }); put(0, r + 8, { note: C4, ins: iHit, fx: [[0x0C, 3]] }); put(0, r + 12, { fx: [[0x0C, 0]] }); });
sec('OFF, release (===) e nota nova sem OFF', 20, r => { put(0, r, { note: C4, ins: iRlin, vol: 0x7F }); put(0, r + 4, { note: OFF }); put(0, r + 6, { note: C4, ins: iRlin, vol: 0x7F }); put(0, r + 10, { note: REL }); put(0, r + 12, { note: C4, ins: iR1f, vol: 0x7F }); put(0, r + 14, { note: OFF }); put(0, r + 16, { note: N(4, 4), ins: iSaw }); put(0, r + 17, { note: N(4, 7) }); put(0, r + 18, { note: N(5, 0) }); });
sec('ADSR: ataque linear 40, exponencial 30, 7F', 30, r => { put(0, r, { note: C4, ins: iAlin, vol: 0x7F }); put(0, r + 10, { note: C4, ins: iAexp, vol: 0x7F }); put(0, r + 20, { note: C4, ins: iAmax, vol: 0x7F }); });
sec('ADSR: decaimento F/sustentação 0, 8/8', 20, r => { put(0, r, { note: C4, ins: iD0, vol: 0x7F }); put(0, r + 10, { note: C4, ins: iD8, vol: 0x7F }); });
sec('ADSR: sustentação linear/exp descendo, subindo', 36, r => { put(0, r, { note: C4, ins: iSlin, vol: 0x7F }); put(0, r + 12, { note: C4, ins: iSexp, vol: 0x7F }); put(0, r + 24, { note: C4, ins: iSup, vol: 0x7F }); });
sec('ADSR: soltura linear 10, exp 14, 1F', 30, r => { [iRlin, iRexp, iR1f].forEach((i, k) => { put(0, r + k * 10, { note: C4, ins: i, vol: 0x7F }); put(0, r + k * 10 + 3, { note: OFF }); }); });
sec('ADSR no meio da nota 20xx-23xx: soltura e sustentação trocadas', 30, r => { put(0, r, { note: C4, ins: iSaw, vol: 0x7F }); put(0, r + 4, { fx: [[0x22, 0x58], [0x23, 0x08]] }); put(0, r + 10, { fx: [[0x21, 0x84]] }); put(0, r + 14, { fx: [[0x23, 0x1F]] }); put(0, r + 16, { note: OFF }); put(0, r + 20, { note: C4, ins: iSaw, vol: 0x7F, fx: [[0x20, 0x00]] }); put(0, r + 24, { fx: [[0x23, 0x3A]] }); put(0, r + 26, { note: OFF }); });
sec('macros: volume, arpejo, altura', 24, r => { put(0, r, { note: C4, ins: iMacVol, vol: 0x7F }); put(0, r + 8, { note: C4, ins: iMacArp, vol: 0x7F }); put(0, r + 16, { note: C4, ins: iMacPitch, vol: 0x7F }); });
sec('macro de pan esquerda/direita', 12, r => { put(0, r, { note: C4, ins: iMacPan, vol: 0x7F }); });
sec('24 vozes juntas (acorde) e soltas em tempos diferentes', 34, r => { for (let c = 0; c < NCH; c++) put(c, r, { note: N(2, 0) + c * 2, ins: c % 2 ? iSq : iSaw, vol: 0x30 }); for (let c = 0; c < NCH; c++) put(c, r + 8 + c, { note: OFF }); });
sec('velocidade 0Fxx: 1, 2, 3, 12 (notas a cada linha)', 40, r => { const sp = [1, 2, 3, 12]; sp.forEach((s, k) => { put(0, r + k * 10, { note: C4 + (k % 2) * 7, ins: iSq, vol: 0x7F, fx: [[0x0F, s]] }); for (let j = 1; j < 10; j++) put(0, r + k * 10 + j, { note: C4 + ((k + j) % 3) * 4 }); }); put(0, r + 39, { fx: [[0x0F, SPEED]] }); });
sec('bateria (sample sem loop) em C-4, C-5, C-3', 12, r => { put(0, r, { note: C4, ins: iHit, vol: 0x7F }); put(0, r + 4, { note: N(5, 0), ins: iHit }); put(0, r + 8, { note: N(3, 0), ins: iHit }); });

// REV=1: projeto do reverb (tipo do sistema: Space Echo, a maior área entre os usados aqui)
if (process.env.REV) {
  cells.length = 0; sections.length = 0; row = 0;
  sec('reverb 12xx: liga e desliga numa voz', 30, r => { put(0, r, { note: C4, ins: iHit, vol: 0x7F, fx: [[0x12, 1]] }); put(0, r + 10, { note: N(4, 7), ins: iHit }); put(0, r + 20, { note: C4, ins: iHit, fx: [[0x12, 0]] }); });
  sec('reverb: duas vozes, só uma no reverb', 20, r => { put(0, r, { note: C4, ins: iSaw, vol: 0x60, fx: [[0x12, 1]] }); put(1, r + 2, { note: N(4, 4), ins: iSq, vol: 0x60 }); put(0, r + 10, { note: OFF }); put(1, r + 12, { note: OFF }); });
  sec('volume do reverb 1Axx/1Bxx: 40/C0, 7F/7F, 00/40', 30, r => { put(0, r, { note: C4, ins: iHit, vol: 0x7F, fx: [[0x12, 1], [0x1A, 0x40], [0x1B, 0xC0]] }); put(0, r + 10, { note: N(4, 7), ins: iHit, fx: [[0x1A, 0x7F], [0x1B, 0x7F]] }); put(0, r + 20, { note: C4, ins: iHit, fx: [[0x1A, 0x00], [0x1B, 0x40]] }); });
  sec('tipo do reverb 19xx: hall, studio pequeno, room', 36, r => { put(0, r, { note: C4, ins: iHit, vol: 0x7F, fx: [[0x12, 1], [0x1A, 0x30], [0x1B, 0x30], [0x19, 4]] }); put(0, r + 12, { note: C4, ins: iHit, fx: [[0x19, 1]] }); put(0, r + 24, { note: C4, ins: iHit, fx: [[0x19, 0]] }); });
  sec('reverb com nota longa e vibrato', 24, r => { put(0, r, { note: C4, ins: iSine, vol: 0x7F, fx: [[0x12, 1], [0x04, 0x48]] }); put(0, r + 20, { fx: [[0x04, 0]] }); });
}

const spec = {
  sysId: 0x52, chans: NCH, system: 'PlayStation', hz: HZ, speed: SPEED, patLen: 64,
  names: Array.from({ length: NCH }, (_, i) => 'Canal ' + (i + 1)), shorts: Array.from({ length: NCH }, (_, i) => String(i + 1)),
  flags: process.env.REV ? 'reverb=true\nreverbPreset=6\nreverbVolL=12288\nreverbVolR=12288' : '', ins, smp, cells, sections, title: 'Teste PlayStation (todos os efeitos)'
};
const out = process.argv[2] || 'teste-psx.fur';
fs.writeFileSync(out, M.build(spec));
fs.writeFileSync(out.replace(/\.fur$/, '') + '.json', JSON.stringify({ hz: HZ, speed: SPEED, rows: row, sections }, null, 1));
console.log('linhas', row, 'segundos', (row * SPEED / HZ).toFixed(1), 'seções', sections.length);
