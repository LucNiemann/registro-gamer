// Projeto de teste do Saturn (SCSP): cada efeito do Furnace nos extremos, uma seção por assunto.
// uso: node scsp.js saida.fur  (grava também saida.json com as seções); HZ=… muda a velocidade do tique (60 padrão)
'use strict';
const fs = require('fs'), M = require('./mkfur.js');
const HZ = +(process.env.HZ || 60), SPEED = Math.max(1, Math.round(HZ / 10));
const C4 = 108, OFF = 180, REL = 181, NCH = 32;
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
  { name: 'serra 8 bits', data: Int8Array.from(saw, v => v >> 8), rate: 14650, c4: 14650, loop: 0, depth: 8 },
  { name: 'rampa para trás', data: Int16Array.from({ length: 2000 }, (_, i) => Math.round((i / 2000 * 2 - 1) * 20000)), rate: 22050, c4: 22050, loop: 500, mode: 1 },
  { name: 'rampa vai e volta', data: Int16Array.from({ length: 2000 }, (_, i) => Math.round((i / 2000 * 2 - 1) * 20000)), rate: 22050, c4: 22050, loop: 500, mode: 2 },
  { name: 'batida 8 bits', data: Int8Array.from(hit, v => v >> 8), rate: 22050, c4: 22050, loop: -1, depth: 8 },
];
// envelope do SCSP: EX1 = registrador +8 (D2R 15-11, D1R 10-6, EGHOLD 5, AR 4-0), EX2 = +A (LPSLNK 14, KRS 13-10, DL 9-5, RR 4-0)
const ins = [];
const I = (name, smpi, e1, e2, mac) => { const m = (mac || []).slice(); if (e1 != null) m.push([5, [e1], null, null, 3]); if (e2 != null) m.push([6, [e2], null, null, 3]); ins.push({ name, it: 4, smp: smpi, mac: m }); return ins.length - 1; };
const E1 = (ar, d1r, d2r, hold) => (d2r << 11) | (d1r << 6) | ((hold || 0) << 5) | ar;
const E2 = (rr, dl, krs, lnk) => ((lnk || 0) << 14) | ((krs == null ? 15 : krs) << 10) | (dl << 5) | rr;
const iSaw = I('serra (envelope padrão)', 0);
const iSine = I('seno', 1);
const iSq = I('quadrada', 2);
const iHit = I('batida sem loop', 3);
const iSaw8 = I('serra 8 bits', 4);
const iBack = I('rampa com loop para trás', 5);
const iPing = I('rampa com loop vai e volta', 6);
const iHit8 = I('batida 8 bits', 7);
const iA0 = I('ataque 8 (lento)', 0, E1(8, 0, 0), E2(14, 0));
const iA1 = I('ataque 14', 0, E1(14, 0, 0), E2(14, 0));
const iD = I('decaimento 1A até DL 10, sustentação 0', 0, E1(31, 26, 0), E2(14, 16));
const iD2 = I('decaimento 10, DL 1F, sustentação 12', 0, E1(31, 16, 18), E2(14, 31));
const iHold = I('EGHOLD', 0, E1(12, 20, 0, 1), E2(14, 8));
const iR0 = I('soltura 2 (longa)', 0, E1(31, 0, 0), E2(2, 0));
const iR1 = I('soltura 1F (instantânea)', 0, E1(31, 0, 0), E2(31, 0));
const iKrs = I('KRS 0 (escala por oitava)', 0, E1(20, 18, 0), E2(10, 8, 0));
const iLnk = I('LPSLNK (decai no loop)', 5, E1(31, 18, 0), E2(14, 12, 15, 1));
const iMacVol = I('macro de volume (rampa)', 0, null, null, [[0, [64, 50, 40, 30, 20, 15, 10, 5, 2, 0]]]);
const iMacArp = I('macro de arpejo (0 4 7)', 0, null, null, [[1, [0, 4, 7], 0]]);
const iMacPitch = I('macro de altura', 0, null, null, [[4, [0, 8, 16, 8, 0, 248, 240, 248], 0, null, 1]]);
const iMacPan = I('macro de pan esquerda/direita', 0, null, null, [[12, [255, 128, 0, 128], 0], [13, [0, 128, 255, 128], 0]]);
const iMacEnv = I('macro EX1/EX2 mudando o envelope', 0, null, null, [[5, [E1(31, 0, 0), E1(31, 20, 0), E1(31, 0, 0)], 0, null, 3], [6, [E2(14, 0), E2(14, 20), E2(14, 31)], 0, null, 3]]);

const cells = [], sections = [];
let row = 0;
const put = (ch, r, v) => cells.push([ch, r, v]);
// volta tudo ao padrão do chip no fim de cada seção (os registradores do slot ficam como o último efeito deixou)
const RESET = [[0x18, 0], [0x19, 0], [0x1A, 0], [0x1B, 0], [0x1C, 0], [0x1D, 0], [0x1E, 0], [0x1F, 0], [0x20, 0], [0x21, 7], [0x22, 0], [0x23, 0], [0x24, 0], [0x25, 0], [0x26, 0], [0x27, 4], [0x28, 0], [0x29, 0], [0x2A, 0], [0x2B, 0]];
function sec(name, len, fn) {
  sections.push({ name, row, sec: row * SPEED / HZ }); fn(row); row += len;
  for (let c = 0; c < NCH; c++) {
    put(c, row - 1, { note: OFF });
    put(c, row, { fx: [[0x04, 0], [0x07, 0], [0x00, 0], [0x0A, 0], [0xE5, 0x80], [0x80, 0x80], [0xE3, 0], [0xE4, 0x0F]] });
    put(c, row + 1, { fx: [[0x01, 0], [0x0C, 0]].concat(RESET.slice(0, 6)) });
    put(c, row + 2, { fx: RESET.slice(6, 14) });
    put(c, row + 3, { fx: c ? RESET.slice(14) : RESET.slice(14).concat([[0x2C, 15]]) });
  }
  row += 5;
}

sec('notas: C-1 a C-7 (serra)', 16, r => { for (let o = 1; o <= 7; o++) put(0, r + (o - 1) * 2, { note: N(o, 0), ins: iSaw, vol: 0xFF }); });
sec('notas: cromática em torno de C-4', 14, r => { for (let s = 0; s < 13; s++) put(0, r + s, { note: N(3, 6) + s, ins: iSaw, vol: 0xFF }); });
sec('volume da coluna: FF a 00', 12, r => { [0xFF, 0xF0, 0xC0, 0x80, 0x40, 0x30, 0x20, 0x10, 0x08, 0x04, 0x01, 0x00].forEach((v, k) => put(0, r + k, k ? { vol: v } : { note: C4, ins: iSaw, vol: v })); });
sec('arpejo 00xy: 037, 047, 0C0, 0FF, 0100', 22, r => { put(0, r, { note: C4, ins: iSaw, vol: 0xFF, fx: [[0x00, 0x37]] }); put(0, r + 4, { fx: [[0x00, 0x47]] }); put(0, r + 8, { fx: [[0x00, 0xC0]] }); put(0, r + 12, { fx: [[0x00, 0xFF]] }); put(0, r + 16, { fx: [[0x00, 0x00]] }); });
sec('slide 01xx: 01, 08, 40, FF', 22, r => { [1, 8, 0x40, 0xFF].forEach((v, k) => { put(0, r + k * 5, { note: N(3, 0), ins: iSaw, vol: 0xFF, fx: [[0x01, v]] }); put(0, r + k * 5 + 4, { fx: [[0x01, 0]] }); }); });
sec('slide 02xx: 01, 08, 40, FF', 22, r => { [1, 8, 0x40, 0xFF].forEach((v, k) => { put(0, r + k * 5, { note: N(5, 0), ins: iSaw, vol: 0xFF, fx: [[0x02, v]] }); put(0, r + k * 5 + 4, { fx: [[0x02, 0]] }); }); });
sec('portamento 03xx: 01, 10, 40, FF', 26, r => { put(0, r, { note: N(3, 0), ins: iSaw, vol: 0xFF }); [1, 0x10, 0x40, 0xFF].forEach((v, k) => put(0, r + 2 + k * 6, { note: k % 2 ? N(3, 0) : N(4, 7), fx: [[0x03, v]] })); });
sec('vibrato 04xy: 11, 18, 81, 88, F1, FF, 4F', 30, r => { put(0, r, { note: C4, ins: iSine, vol: 0xFF }); [0x11, 0x18, 0x81, 0x88, 0xF1, 0xFF, 0x4F].forEach((v, k) => put(0, r + k * 4, { fx: [[0x04, v]] })); put(0, r + 28, { fx: [[0x04, 0]] }); });
sec('vibrato: formas E3 0-6 e fino E4 01/40/FF', 40, r => { put(0, r, { note: C4, ins: iSine, vol: 0xFF, fx: [[0x04, 0x48]] }); for (let s = 0; s <= 6; s++) put(0, r + s * 4, { fx: [[0xE3, s]] }); [1, 0x40, 0xFF].forEach((v, k) => put(0, r + 28 + k * 4, { fx: [[0xE3, 0], [0xE4, v]] })); });
sec('tremolo 07xy: 11, 4F, F4, 88', 18, r => { put(0, r, { note: C4, ins: iSine, vol: 0xFF }); [0x11, 0x4F, 0xF4, 0x88].forEach((v, k) => put(0, r + k * 4, { fx: [[0x07, v]] })); put(0, r + 16, { fx: [[0x07, 0]] }); });
sec('volume slide 0Axy: 0F, 01, 10, F0, 11', 26, r => { put(0, r, { note: C4, ins: iSaw, vol: 0xFF, fx: [[0x0A, 0x0F]] }); put(0, r + 5, { fx: [[0x0A, 0x01]] }); put(0, r + 10, { vol: 0x10, fx: [[0x0A, 0x10]] }); put(0, r + 15, { fx: [[0x0A, 0xF0]] }); put(0, r + 20, { vol: 0x40, fx: [[0x0A, 0x11]] }); put(0, r + 24, { fx: [[0x0A, 0]] }); });
sec('pan 08xy: F0, 0F, FF, 80, 08, 00', 24, r => { put(0, r, { note: C4, ins: iSaw, vol: 0xFF }); [0xF0, 0x0F, 0xFF, 0x80, 0x08, 0x00].forEach((v, k) => put(0, r + k * 4, { fx: [[0x08, v]] })); });
sec('pan 80xx: 00, 40, 80, C0, FF', 20, r => { put(0, r, { note: C4, ins: iSaw, vol: 0xFF }); [0, 0x40, 0x80, 0xC0, 0xFF].forEach((v, k) => put(0, r + k * 4, { fx: [[0x80, v]] })); });
sec('pan 81xx/82xx: esquerda e direita separados', 20, r => { put(0, r, { note: C4, ins: iSaw, vol: 0xFF, fx: [[0x81, 0xFF], [0x82, 0x00]] }); put(0, r + 4, { fx: [[0x81, 0x00], [0x82, 0xFF]] }); put(0, r + 8, { fx: [[0x81, 0x40], [0x82, 0xC0]] }); put(0, r + 12, { fx: [[0x81, 0x01], [0x82, 0x01]] }); put(0, r + 16, { fx: [[0x81, 0xFF], [0x82, 0xFF]] }); });
sec('E1xy/E2xy: 11, 1C, 81, F1, FC', 26, r => { [0x11, 0x1C, 0x81, 0xF1, 0xFC].forEach((v, k) => { put(0, r + k * 5, { note: N(3, 0), ins: iSaw, vol: 0xFF, fx: [[0xE1, v]] }); put(0, r + k * 5 + 2, { fx: [[0xE2, v]] }); }); });
sec('afinação fina E5xx: 00, 40, 80, C0, FF', 20, r => { put(0, r, { note: C4, ins: iSaw, vol: 0xFF }); [0, 0x40, 0x80, 0xC0, 0xFF].forEach((v, k) => put(0, r + k * 4, { fx: [[0xE5, v]] })); });
sec('corte ECxx (1, 3, 5) e atraso EDxx (1, 3, 5)', 24, r => { [1, 3, 5].forEach((v, k) => put(0, r + k * 2, { note: C4, ins: iSaw, vol: 0xFF, fx: [[0xEC, v]] })); [1, 3, 5].forEach((v, k) => put(0, r + 8 + k * 3, { note: N(4, 7), ins: iSaw, vol: 0xFF, fx: [[0xED, v]] })); put(0, r + 18, { note: C4, ins: iSaw, vol: 0xFF, fx: [[0xED, 2], [0xEC, 4]] }); });
sec('retrigger 0Cxx: 01, 02, 03', 16, r => { put(0, r, { note: C4, ins: iHit, vol: 0xFF, fx: [[0x0C, 1]] }); put(0, r + 4, { note: C4, ins: iHit, fx: [[0x0C, 2]] }); put(0, r + 8, { note: C4, ins: iHit, fx: [[0x0C, 3]] }); put(0, r + 12, { fx: [[0x0C, 0]] }); });
sec('OFF, release (===) e nota nova sem OFF', 20, r => { put(0, r, { note: C4, ins: iR0, vol: 0xFF }); put(0, r + 4, { note: OFF }); put(0, r + 6, { note: C4, ins: iR0, vol: 0xFF }); put(0, r + 10, { note: REL }); put(0, r + 12, { note: C4, ins: iR1, vol: 0xFF }); put(0, r + 14, { note: OFF }); put(0, r + 16, { note: N(4, 4), ins: iSaw }); put(0, r + 17, { note: N(4, 7) }); put(0, r + 18, { note: N(5, 0) }); });

sec('ADSR: ataque 8 e 14', 24, r => { put(0, r, { note: C4, ins: iA0, vol: 0xFF }); put(0, r + 12, { note: C4, ins: iA1, vol: 0xFF }); });
sec('ADSR: decaimento até DL, sustentação, EGHOLD', 36, r => { put(0, r, { note: C4, ins: iD, vol: 0xFF }); put(0, r + 12, { note: C4, ins: iD2, vol: 0xFF }); put(0, r + 24, { note: C4, ins: iHold, vol: 0xFF }); });
sec('ADSR: soltura 2 e 1F, KRS 0 em C-2/C-6', 36, r => { [iR0, iR1].forEach((i, k) => { put(0, r + k * 10, { note: C4, ins: i, vol: 0xFF }); put(0, r + k * 10 + 3, { note: OFF }); }); put(0, r + 20, { note: N(2, 0), ins: iKrs, vol: 0xFF }); put(0, r + 24, { note: OFF }); put(0, r + 26, { note: N(6, 0), ins: iKrs, vol: 0xFF }); put(0, r + 30, { note: OFF }); });
sec('LPSLNK e loops: para trás, vai e volta, 8 bits', 36, r => { put(0, r, { note: C4, ins: iLnk, vol: 0xFF }); put(0, r + 9, { note: C4, ins: iBack, vol: 0xFF }); put(0, r + 18, { note: C4, ins: iPing, vol: 0xFF }); put(0, r + 27, { note: C4, ins: iSaw8, vol: 0xFF }); put(0, r + 31, { note: N(5, 0), ins: iHit8, vol: 0xFF }); });
sec('envelope no meio da nota 10-17 (extremos)', 40, r => { put(0, r, { note: C4, ins: iSaw, vol: 0xFF, fx: [[0x10, 0x1F], [0x11, 0x00], [0x12, 0x00]] }); put(0, r + 4, { fx: [[0x11, 0x1F], [0x14, 0x1F]] }); put(0, r + 8, { note: C4, fx: [[0x10, 0x05], [0x11, 0x01], [0x14, 0x00]] }); put(0, r + 16, { fx: [[0x12, 0x1F], [0x15, 0x00], [0x16, 1]] }); put(0, r + 20, { fx: [[0x13, 0x00], [0x16, 0], [0x17, 1]] }); put(0, r + 22, { note: OFF }); put(0, r + 28, { note: C4, ins: iSaw, vol: 0xFF, fx: [[0x13, 0x1F], [0x15, 0x0E]] }); put(0, r + 32, { note: OFF }); put(0, r + 34, { note: C4, ins: iSaw, vol: 0xFF }); });
sec('LFO de altura 18-1A: formas 0-3, profundidade 7, frequência 00/1F', 44, r => { put(0, r, { note: C4, ins: iSine, vol: 0xFF, fx: [[0x18, 0x10], [0x1A, 7]] }); for (let w = 0; w < 4; w++) put(0, r + 4 + w * 6, { fx: [[0x19, w]] }); put(0, r + 28, { fx: [[0x18, 0x1F], [0x1A, 3]] }); put(0, r + 34, { fx: [[0x18, 0x00], [0x1A, 1], [0x1D, 1]] }); put(0, r + 38, { note: N(4, 7), fx: [[0x1D, 0]] }); });
sec('LFO de amplitude 1B-1C: formas 0-3, profundidade 7 e 1', 36, r => { put(0, r, { note: C4, ins: iSine, vol: 0xFF, fx: [[0x18, 0x14], [0x1C, 7]] }); for (let w = 0; w < 4; w++) put(0, r + 4 + w * 6, { fx: [[0x1B, w]] }); put(0, r + 28, { fx: [[0x1C, 1], [0x18, 0x1F]] }); });
sec('FM entre slots 1E-20: MDL 0-F, MDXSL/MDYSL 00/1F/20/3F', 40, r => { put(1, r, { note: N(3, 0), ins: iSine, vol: 0xFF, fx: [[0x2A, 0]] }); put(0, r, { note: C4, ins: iSine, vol: 0xFF, fx: [[0x1E, 8], [0x1F, 0x1F], [0x20, 0x1F]] }); put(0, r + 8, { fx: [[0x1E, 0x0F], [0x1F, 0x20], [0x20, 0x3F]] }); put(0, r + 16, { fx: [[0x1E, 0x05], [0x1F, 0x00], [0x20, 0x20]] }); put(0, r + 24, { fx: [[0x2A, 1], [0x1E, 0x0A]] }); put(1, r + 30, { fx: [[0x2A, 1]] }); });
sec('saída direta 21/22: DISDL 7-0, DIPAN 00/0F/10/1F/08/18', 44, r => { put(0, r, { note: C4, ins: iSaw, vol: 0xFF }); [7, 5, 3, 1, 0, 7].forEach((v, k) => put(0, r + 1 + k * 2, { fx: [[0x21, v]] })); [0x00, 0x0F, 0x10, 0x1F, 0x08, 0x18, 0x07, 0x17].forEach((v, k) => put(0, r + 14 + k * 3, { fx: [[0x22, v]] })); });
sec('envio ao DSP 23-26: EFSDL 7/0, EFPAN 1F, ISEL F, IMXL 7', 20, r => { put(0, r, { note: C4, ins: iSaw, vol: 0xFF, fx: [[0x23, 7], [0x24, 0x1F], [0x25, 0x0F], [0x26, 7]] }); put(0, r + 8, { fx: [[0x23, 0], [0x24, 0x10], [0x25, 0], [0x26, 0]] }); put(0, r + 12, { fx: [[0x23, 3], [0x24, 0x05], [0x25, 7], [0x26, 3]] }); });
sec('amostra 27-2B: LPCTL 0-3, SSCTL ruído/zero, SBCTL 1-3, SDIR', 48, r => { put(0, r, { note: C4, ins: iSaw, vol: 0xFF }); [0, 2, 3, 1, 4].forEach((v, k) => put(0, r + 1 + k * 3, { fx: [[0x27, v]] })); put(0, r + 16, { fx: [[0x28, 1]] }); put(0, r + 20, { fx: [[0x28, 2]] }); put(0, r + 24, { fx: [[0x28, 0], [0x29, 1]] }); put(0, r + 28, { fx: [[0x29, 2]] }); put(0, r + 32, { fx: [[0x29, 3]] }); put(0, r + 36, { fx: [[0x29, 0], [0x2B, 1]] }); put(0, r + 42, { fx: [[0x2B, 0]] }); });
sec('volume geral 2Cxx: F, 8, 1, 0, F', 20, r => { put(0, r, { note: C4, ins: iSaw, vol: 0xFF }); [0x0F, 0x08, 0x01, 0x00, 0x0F].forEach((v, k) => put(0, r + k * 4, { fx: [[0x2C, v]] })); });
sec('macro EX1/EX2 (envelope trocando no meio da nota)', 16, r => { put(0, r, { note: C4, ins: iMacEnv, vol: 0xFF }); });
sec('macros: volume, arpejo, altura', 24, r => { put(0, r, { note: C4, ins: iMacVol, vol: 0xFF }); put(0, r + 8, { note: C4, ins: iMacArp, vol: 0xFF }); put(0, r + 16, { note: C4, ins: iMacPitch, vol: 0xFF }); });
sec('macro de pan esquerda/direita', 12, r => { put(0, r, { note: C4, ins: iMacPan, vol: 0xFF }); });
sec('32 vozes juntas (acorde) e soltas em tempos diferentes', 34, r => { for (let c = 0; c < NCH; c++) put(c, r, { note: N(1, 0) + c * 2, ins: c % 2 ? iSq : iSaw, vol: 0x30 }); for (let c = 0; c < NCH; c++) put(c, r + 8 + c, { note: OFF }); });
sec('velocidade 0Fxx: 1, 2, 3, 12 (notas a cada linha)', 40, r => { const sp = [1, 2, 3, 12]; sp.forEach((s, k) => { put(0, r + k * 10, { note: C4 + (k % 2) * 7, ins: iSq, vol: 0xFF, fx: [[0x0F, s]] }); for (let j = 1; j < 10; j++) put(0, r + k * 10 + j, { note: C4 + ((k + j) % 3) * 4 }); }); put(0, r + 39, { fx: [[0x0F, SPEED]] }); });
sec('bateria (sample sem loop) em C-4, C-5, C-3', 12, r => { put(0, r, { note: C4, ins: iHit, vol: 0xFF }); put(0, r + 4, { note: N(5, 0), ins: iHit }); put(0, r + 8, { note: N(3, 0), ins: iHit }); });


const spec = {
  sysId: 0x53, chans: NCH, system: 'Saturn', hz: HZ, speed: SPEED, patLen: 64,
  names: Array.from({ length: NCH }, (_, i) => 'Slot ' + (i + 1)), shorts: Array.from({ length: NCH }, (_, i) => String(i + 1)),
  flags: '', ins, smp, cells, sections, title: 'Teste Saturn (todos os efeitos)'
};
const out = process.argv[2] || 'teste-scsp.fur';
fs.writeFileSync(out, M.build(spec));
fs.writeFileSync(out.replace(/\.fur$/, '') + '.json', JSON.stringify({ hz: HZ, speed: SPEED, rows: row, sections }, null, 1));
console.log('linhas', row, 'segundos', (row * SPEED / HZ).toFixed(1), 'seções', sections.length);
