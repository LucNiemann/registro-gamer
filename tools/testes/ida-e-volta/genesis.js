// Projeto de teste do Mega Drive (YM2612 + SN76489): cada efeito do Furnace nos extremos, uma seção por assunto.
// uso: node genesis.js saida.fur  (grava também saida.json com as seções); HZ=… muda a velocidade do tique (60 padrão)
// canais: 0-5 = FM 1-6 (o 6 também toca sample/DAC), 6-8 = quadradas do SN, 9 = ruído do SN
'use strict';
const fs = require('fs'), M = require('./mkfur.js');
const HZ = +(process.env.HZ || 60), SPEED = Math.max(1, Math.round(HZ / 10));
const C4 = 108, OFF = 180, REL = 181, NCH = 10, F6 = 5, S1 = 6, S2 = 7, S3 = 8, NZ = 9;
const N = (oct, semi) => (oct + 5) * 12 + semi;

// samples do DAC (8 bits no chip)
let seed = 4321; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const kick = Int16Array.from({ length: 4000 }, (_, i) => Math.round(Math.sin(2 * Math.PI * 60 * i / 11025 * (1 + 3 * Math.exp(-i / 300))) * 28000 * Math.exp(-i / 1500)));
const snare = Int16Array.from({ length: 3000 }, (_, i) => Math.round((rnd() * 2 - 1) * 26000 * Math.exp(-i / 700)));
const tone = Int16Array.from({ length: 64 }, (_, i) => Math.round(Math.sin(i / 64 * 2 * Math.PI) * 24000));
const smp = [
  { name: 'bumbo', data: kick, rate: 11025, c4: 11025, loop: -1 },
  { name: 'caixa', data: snare, rate: 13000, c4: 13000, loop: -1 },
  { name: 'seno em loop', data: tone, rate: 16744, c4: 16744, loop: 0 },
];

// operador FM: ar dr d2r rr sl tl mult dt rs am ssg
const op = (o) => Object.assign({ ar: 31, dr: 0, d2r: 0, rr: 15, sl: 0, tl: 0, mult: 1, dt: 3, rs: 0, am: 0, ssg: 0 }, o);
const ins = [];
const FMI = (name, alg, fb, ops, extra) => { ins.push(Object.assign({ name, it: 1, fm: { alg, fb, ams: 0, fms: 0, ops: ops.map(op) } }, extra || {})); return ins.length - 1; };
const STD = (name, mac) => { ins.push({ name, it: 0, mac: mac || [] }); return ins.length - 1; };
const SMP = (name, s) => { ins.push({ name, it: 4, smp: s }); return ins.length - 1; };
const CAR = { tl: 0 }, MOD = (tl) => ({ tl, mult: 2 });

const iA4 = FMI('alg 4 (2 pares), fb 5', 4, 5, [MOD(30), CAR, MOD(30), CAR]);
const iA7 = FMI('alg 7 (órgão, 4 portadoras)', 7, 0, [{ tl: 20, mult: 1 }, { tl: 20, mult: 2 }, { tl: 20, mult: 4 }, { tl: 20, mult: 8 }]);
const iA0 = FMI('alg 0 (cadeia), fb 7', 0, 7, [MOD(35), MOD(40), MOD(30), CAR]);
const iA1 = FMI('alg 1', 1, 3, [MOD(30), MOD(30), MOD(30), CAR]);
const iA2 = FMI('alg 2', 2, 3, [MOD(30), MOD(30), MOD(30), CAR]);
const iA3 = FMI('alg 3', 3, 3, [MOD(30), MOD(30), MOD(30), CAR]);
const iA5 = FMI('alg 5', 5, 6, [MOD(28), CAR, CAR, CAR]);
const iA6 = FMI('alg 6', 6, 2, [MOD(28), CAR, CAR, CAR]);
const iEnv = FMI('envelope lento (AR 8, DR 6, SL 8, D2R 3, RR 2)', 4, 0, [MOD(127), { ar: 8, dr: 6, sl: 8, d2r: 3, rr: 2 }, MOD(127), { ar: 8, dr: 6, sl: 8, d2r: 3, rr: 2 }]);
const iRel = FMI('soltura lenta (RR 3)', 4, 0, [MOD(127), { rr: 3 }, MOD(127), { rr: 3 }]);
const iSsg = FMI('SSG-EG 8, 10, 12, 14', 7, 0, [{ tl: 10, dr: 12, ssg: 8 }, { tl: 10, dr: 12, ssg: 10 }, { tl: 10, dr: 12, ssg: 12 }, { tl: 10, dr: 12, ssg: 14 }]);
const iDet = FMI('detune 0 1 5 7, mult 0 3 F, RS 3', 7, 0, [{ tl: 20, dt: 0, mult: 0 }, { tl: 20, dt: 1, mult: 3, rs: 3 }, { tl: 20, dt: 5, mult: 15 }, { tl: 20, dt: 7, mult: 1 }]);
const iAm = FMI('AM ligado em 2 operadores', 4, 0, [MOD(127), { am: 1 }, MOD(127), { am: 1 }], {});
ins[iAm].fm.ams = 3; ins[iAm].fm.fms = 7;
const iOff = FMI('operadores 2 e 4 desligados', 7, 0, [{ tl: 10 }, { tl: 10, off: 1 }, { tl: 10 }, { tl: 10, off: 1 }]);
const iMacVol = FMI('macro de volume (rampa)', 4, 5, [MOD(30), CAR, MOD(30), CAR], { mac: [[0, [127, 110, 90, 70, 50, 30, 15, 0]]] });
const iMacArp = FMI('macro de arpejo (0 4 7)', 4, 5, [MOD(30), CAR, MOD(30), CAR], { mac: [[1, [0, 4, 7], 0]] });
const iMacPitch = FMI('macro de altura', 4, 5, [MOD(30), CAR, MOD(30), CAR], { mac: [[4, [0, 8, 16, 8, 0, 248, 240, 248], 0, null, 1]] });
const iMacAlg = FMI('macros de algoritmo e feedback', 4, 5, [MOD(30), CAR, MOD(30), CAR], { mac: [[8, [0, 2, 4, 7], 0], [9, [0, 7, 3], 0]] });
const iMacPan = FMI('macro de pan (3 2 1)', 4, 5, [MOD(30), CAR, MOD(30), CAR], { mac: [[12, [3, 2, 1], 0]] });
const iMacLfo = FMI('macros FMS/AMS e LFO', 4, 5, [MOD(30), { am: 1 }, MOD(30), { am: 1 }], { mac: [[10, [0, 4, 7], 0], [11, [0, 3], 0], [7, [0, 3, 7], 0]] });
const iSq = STD('quadrada (SN)');
const iSqVol = STD('quadrada com macro de volume', [[0, [15, 13, 11, 9, 7, 5, 3, 1, 0]]]);
const iSqArp = STD('quadrada com arpejo (0 12 7)', [[1, [0, 12, 7], 0]]);
const iSqPitch = STD('quadrada com macro de altura', [[4, [0, 6, 12, 6, 0, 250, 244, 250], 0, null, 1]]);
const iNoise = STD('ruído');
const iNoiseMac = STD('ruído com macro de modo (0 1 2 3)', [[2, [0, 1, 2, 3], 0]]);
const iKick = SMP('bumbo (DAC)', 0), iSnare = SMP('caixa (DAC)', 1), iTone = SMP('seno em loop (DAC)', 2);

const cells = [], sections = [];
let row = 0;
const put = (ch, r, v) => cells.push([ch, r, v]);
function sec(name, len, fn) {
  sections.push({ name, row, sec: row * SPEED / HZ }); fn(row); row += len;
  for (let c = 0; c < NCH; c++) {
    put(c, row - 1, { note: OFF });
    put(c, row, { fx: [[0x04, 0], [0x07, 0], [0x00, 0], [0x0A, 0], [0xE5, 0x80], [0xE3, 0], [0xE4, 0x0F]] });
    put(c, row + 1, { fx: c < 6 ? [[0x01, 0], [0x0C, 0], [0x08, 0x11]] : [[0x01, 0], [0x0C, 0]] });
  }
  put(0, row + 1, { fx: [[0x01, 0], [0x0C, 0], [0x08, 0x11], [0x10, 0x00]] });
  put(NZ, row + 1, { fx: [[0x01, 0], [0x0C, 0], [0x20, 0x01]] });
  row += 3;
}
const nt = (ch, r, note, i, vol, fx) => put(ch, r, Object.assign({ note, ins: i }, vol != null ? { vol } : {}, fx ? { fx } : {}));

// ---------- FM ----------
sec('FM: notas C-0 a C-7', 16, r => { for (let o = 0; o <= 7; o++) nt(0, r + o * 2, N(o, 0), iA4, 0x7F); });
sec('FM: cromática em torno de C-4', 14, r => { for (let s = 0; s < 13; s++) nt(0, r + s, N(3, 6) + s, iA4, 0x7F); });
sec('FM: volume da coluna 7F a 00', 12, r => { [0x7F, 0x70, 0x60, 0x50, 0x40, 0x30, 0x20, 0x10, 0x08, 0x04, 0x01, 0x00].forEach((v, k) => put(0, r + k, k ? { vol: v } : { note: C4, ins: iA4, vol: v })); });
sec('FM: algoritmos 0 a 7', 32, r => { [iA0, iA1, iA2, iA3, iA4, iA5, iA6, iA7].forEach((i, k) => nt(0, r + k * 4, C4, i, 0x7F)); });
sec('FM: envelope lento, SSG-EG, detune/mult, operadores desligados', 40, r => { nt(0, r, C4, iEnv, 0x7F); put(0, r + 8, { note: OFF }); nt(0, r + 12, C4, iSsg, 0x7F); nt(0, r + 22, C4, iDet, 0x7F); nt(0, r + 30, C4, iOff, 0x7F); });
sec('FM: arpejo 00xy 037, 047, 0C0, 0FF', 18, r => { nt(0, r, C4, iA4, 0x7F, [[0x00, 0x37]]); put(0, r + 4, { fx: [[0x00, 0x47]] }); put(0, r + 8, { fx: [[0x00, 0xC0]] }); put(0, r + 12, { fx: [[0x00, 0xFF]] }); put(0, r + 16, { fx: [[0x00, 0]] }); });
sec('FM: slide 01xx 01, 08, 40, FF', 22, r => { [1, 8, 0x40, 0xFF].forEach((v, k) => { nt(0, r + k * 5, N(2, 0), iA4, 0x7F, [[0x01, v]]); put(0, r + k * 5 + 4, { fx: [[0x01, 0]] }); }); });
sec('FM: slide 02xx 01, 08, 40, FF', 22, r => { [1, 8, 0x40, 0xFF].forEach((v, k) => { nt(0, r + k * 5, N(6, 0), iA4, 0x7F, [[0x02, v]]); put(0, r + k * 5 + 4, { fx: [[0x02, 0]] }); }); });
sec('FM: portamento 03xx 01, 10, 40, FF (troca de oitava)', 26, r => { nt(0, r, N(2, 0), iA4, 0x7F); [1, 0x10, 0x40, 0xFF].forEach((v, k) => put(0, r + 2 + k * 6, { note: k % 2 ? N(2, 0) : N(5, 7), fx: [[0x03, v]] })); });
sec('FM: vibrato 04xy 11, 18, 81, 88, F1, FF, 4F', 30, r => { nt(0, r, C4, iA7, 0x7F); [0x11, 0x18, 0x81, 0x88, 0xF1, 0xFF, 0x4F].forEach((v, k) => put(0, r + k * 4, { fx: [[0x04, v]] })); put(0, r + 28, { fx: [[0x04, 0]] }); });
sec('FM: vibrato formas E3 0-6 e fino E4 01/40/FF', 40, r => { nt(0, r, C4, iA7, 0x7F, [[0x04, 0x48]]); for (let s = 0; s <= 6; s++) put(0, r + s * 4, { fx: [[0xE3, s]] }); [1, 0x40, 0xFF].forEach((v, k) => put(0, r + 28 + k * 4, { fx: [[0xE3, 0], [0xE4, v]] })); });
sec('FM: tremolo 07xy 11, 4F, F4, 88', 18, r => { nt(0, r, C4, iA7, 0x7F); [0x11, 0x4F, 0xF4, 0x88].forEach((v, k) => put(0, r + k * 4, { fx: [[0x07, v]] })); put(0, r + 16, { fx: [[0x07, 0]] }); });
sec('FM: volume slide 0Axy 0F, 01, 10, F0, 11', 26, r => { nt(0, r, C4, iA4, 0x7F, [[0x0A, 0x0F]]); put(0, r + 5, { fx: [[0x0A, 0x01]] }); put(0, r + 10, { vol: 0x10, fx: [[0x0A, 0x10]] }); put(0, r + 15, { fx: [[0x0A, 0xF0]] }); put(0, r + 20, { vol: 0x40, fx: [[0x0A, 0x11]] }); put(0, r + 24, { fx: [[0x0A, 0]] }); });
sec('FM: pan 08xy 10, 01, 11, 00 e 80xx 00/80/FF', 28, r => { nt(0, r, C4, iA4, 0x7F); [0x10, 0x01, 0x11, 0x00].forEach((v, k) => put(0, r + k * 4, { fx: [[0x08, v]] })); [0, 0x80, 0xFF].forEach((v, k) => put(0, r + 16 + k * 4, { fx: [[0x80, v]] })); });
sec('FM: E1xy/E2xy 11, 1C, 81, F1, FC', 26, r => { [0x11, 0x1C, 0x81, 0xF1, 0xFC].forEach((v, k) => { nt(0, r + k * 5, N(3, 0), iA4, 0x7F, [[0xE1, v]]); put(0, r + k * 5 + 2, { fx: [[0xE2, v]] }); }); });
sec('FM: afinação fina E5xx 00, 40, 80, C0, FF', 20, r => { nt(0, r, C4, iA7, 0x7F); [0, 0x40, 0x80, 0xC0, 0xFF].forEach((v, k) => put(0, r + k * 4, { fx: [[0xE5, v]] })); });
sec('FM: corte ECxx e atraso EDxx (1, 3, 5)', 24, r => { [1, 3, 5].forEach((v, k) => nt(0, r + k * 2, C4, iA4, 0x7F, [[0xEC, v]])); [1, 3, 5].forEach((v, k) => nt(0, r + 8 + k * 3, N(4, 7), iA4, 0x7F, [[0xED, v]])); nt(0, r + 18, C4, iA4, 0x7F, [[0xED, 2], [0xEC, 4]]); });
sec('FM: retrigger 0Cxx 01, 02, 03', 16, r => { nt(0, r, C4, iA4, 0x7F, [[0x0C, 1]]); put(0, r + 4, { note: C4, fx: [[0x0C, 2]] }); put(0, r + 8, { note: C4, fx: [[0x0C, 3]] }); put(0, r + 12, { fx: [[0x0C, 0]] }); });
sec('FM: OFF, release (===), nota sem OFF, legato EA', 24, r => { nt(0, r, C4, iRel, 0x7F); put(0, r + 4, { note: OFF }); nt(0, r + 6, C4, iRel, 0x7F); put(0, r + 10, { note: REL }); nt(0, r + 12, N(4, 4), iA4, 0x7F); put(0, r + 13, { note: N(4, 7) }); put(0, r + 14, { note: N(5, 0) }); put(0, r + 16, { note: C4, fx: [[0xEA, 1]] }); put(0, r + 17, { note: N(4, 4) }); put(0, r + 18, { note: N(4, 7) }); put(0, r + 20, { fx: [[0xEA, 0]] }); });
sec('FM: feedback 11xx 0, 3, 7', 12, r => { nt(0, r, C4, iA0, 0x7F, [[0x11, 0]]); put(0, r + 4, { fx: [[0x11, 3]] }); put(0, r + 8, { fx: [[0x11, 7]] }); });
sec('FM: nível dos operadores 12-15xx 00, 40, 7F', 24, r => { nt(0, r, C4, iA7, 0x7F); [0x12, 0x13, 0x14, 0x15].forEach((c, k) => { put(0, r + k * 6, { fx: [[c, 0x7F]] }); put(0, r + k * 6 + 2, { fx: [[c, 0x00]] }); put(0, r + k * 6 + 4, { fx: [[c, 0x40]] }); }); });
sec('FM: multiplicador 16xy (op 1-4, 0 e F)', 18, r => { nt(0, r, C4, iA7, 0x7F); [0x10, 0x2F, 0x30, 0x4F, 0x1F, 0x41].forEach((v, k) => put(0, r + k * 3, { fx: [[0x16, v]] })); });
sec('FM: ataque 19xx/1A-1Dxx (00, 0F, 1F)', 30, r => { [[0x19, 0x0F], [0x19, 0x1F], [0x1A, 0x04], [0x1B, 0x00], [0x1C, 0x08], [0x1D, 0x02]].forEach(([c, v], k) => nt(0, r + k * 5, C4, iA7, 0x7F, [[c, v]])); });
sec('FM: AM 50xy, SL 51xy, RR 52xy', 30, r => { nt(0, r, C4, iAm, 0x7F, [[0x10, 0x17]]); put(0, r + 4, { fx: [[0x50, 0x00]] }); put(0, r + 8, { fx: [[0x50, 0x21]] }); nt(0, r + 12, C4, iEnv, 0x7F, [[0x51, 0x0F]]); put(0, r + 16, { fx: [[0x51, 0x20]] }); nt(0, r + 20, C4, iA4, 0x7F, [[0x52, 0x01]]); put(0, r + 24, { note: OFF, fx: [[0x52, 0x4F]] }); });
sec('FM: detune 53xy (0, 3, 7), escala 54xy (0, 3)', 24, r => { nt(0, r, C4, iA7, 0x7F); [0x00, 0x17, 0x27, 0x33, 0x40, 0x03].forEach((v, k) => put(0, r + k * 2, { fx: [[0x53, v]] })); [0x03, 0x10, 0x23].forEach((v, k) => nt(0, r + 12 + k * 4, N(6, 0), iA7, 0x7F, [[0x54, v]])); });
sec('FM: SSG-EG 55xy (0, 8 desliga, por operador)', 24, r => { nt(0, r, C4, iA7, 0x7F, [[0x55, 0x00], [0x56, 0x10]]); put(0, r + 6, { fx: [[0x55, 0x14]] }); put(0, r + 12, { fx: [[0x55, 0x27], [0x55, 0x33]] }); put(0, r + 18, { fx: [[0x55, 0x08]] }); });
sec('FM: decaimento 56-5Axx e 5B-5Fxx', 32, r => { [[0x56, 0x1F], [0x57, 0x08], [0x58, 0x00], [0x5B, 0x1F], [0x5C, 0x04], [0x5F, 0x10], [0x5A, 0x14], [0x5E, 0x00]].forEach(([c, v], k) => nt(0, r + k * 4, C4, iEnv, 0x7F, [[c, v]])); });
sec('FM: máscara de operadores 60xx (0, 5, A, F)', 16, r => { nt(0, r, C4, iA7, 0x7F); [0x0, 0x5, 0xA, 0xF].forEach((v, k) => put(0, r + k * 4, { fx: [[0x60, v]] })); });
sec('FM: algoritmo 61xx 0-7 com a nota tocando', 18, r => { nt(0, r, C4, iA4, 0x7F); for (let a = 0; a < 8; a++) put(0, r + a * 2, { fx: [[0x61, a]] }); });
sec('FM: LFO 10xy (00, 10, 17, 1F) com FMS 62xx e AMS 63xx', 32, r => { nt(0, r, C4, iAm, 0x7F, [[0x10, 0x10], [0x62, 7], [0x63, 0]]); put(0, r + 8, { fx: [[0x10, 0x17], [0x62, 3], [0x63, 3]] }); put(0, r + 16, { fx: [[0x10, 0x1F], [0x62, 0], [0x63, 1]] }); put(0, r + 24, { fx: [[0x10, 0x00]] }); });
sec('FM: reinício duro do envelope 30xx (1 e 0)', 16, r => { nt(0, r, C4, iEnv, 0x7F, [[0x30, 1]]); put(0, r + 4, { note: N(4, 7) }); nt(0, r + 8, C4, iEnv, 0x7F, [[0x30, 0]]); put(0, r + 12, { note: N(4, 7) }); });
sec('FM: macros volume, arpejo, altura', 24, r => { nt(0, r, C4, iMacVol, 0x7F); nt(0, r + 8, C4, iMacArp, 0x7F); nt(0, r + 16, C4, iMacPitch, 0x7F); });
sec('FM: macros algoritmo/feedback, pan, FMS/AMS/LFO', 30, r => { nt(0, r, C4, iMacAlg, 0x7F); nt(0, r + 10, C4, iMacPan, 0x7F); nt(0, r + 20, C4, iMacLfo, 0x7F); });
sec('FM: 6 canais juntos e soltos em tempos diferentes', 20, r => { for (let c = 0; c < 6; c++) nt(c, r, N(3, 0) + c * 4, c % 2 ? iA7 : iA4, 0x60); for (let c = 0; c < 6; c++) put(c, r + 6 + c * 2, { note: OFF }); });
// ---------- DAC ----------
sec('DAC: bumbo/caixa em C-4, C-5, C-3 e seno em loop', 24, r => { nt(F6, r, C4, iKick, 0x7F); nt(F6, r + 4, C4, iSnare); nt(F6, r + 8, N(5, 0), iKick); nt(F6, r + 12, N(3, 0), iSnare); nt(F6, r + 16, C4, iTone); put(F6, r + 22, { note: OFF }); });
sec('DAC e FM 6 alternando, com pan', 20, r => { nt(F6, r, C4, iKick, 0x7F, [[0x08, 0x10]]); nt(F6, r + 4, C4, iA4, 0x7F); nt(F6, r + 8, C4, iSnare, 0x7F, [[0x08, 0x01]]); nt(F6, r + 12, N(4, 7), iA7, 0x7F, [[0x08, 0x11]]); });
// ---------- SN76489 ----------
sec('SN: notas A-1 (limite grave) a C-8', 20, r => { [N(1, 9), N(2, 0), N(3, 0), N(4, 0), N(5, 0), N(6, 0), N(7, 0), N(8, 0)].forEach((n, k) => nt(S1, r + k * 2, n, iSq, 0x0F)); });
sec('SN: volume da coluna F a 0', 16, r => { for (let v = 15; v >= 0; v--) put(S1, r + 15 - v, 15 - v ? { vol: v } : { note: C4, ins: iSq, vol: v }); });
sec('SN: 3 quadradas juntas', 12, r => { nt(S1, r, C4, iSq, 0x0F); nt(S2, r + 2, N(4, 4), iSq, 0x0C); nt(S3, r + 4, N(4, 7), iSq, 0x08); });
sec('SN: arpejo, slides, portamento', 30, r => { nt(S1, r, C4, iSq, 0x0F, [[0x00, 0x47]]); put(S1, r + 6, { fx: [[0x00, 0]] }); nt(S1, r + 8, N(3, 0), iSq, 0x0F, [[0x01, 0x10]]); nt(S1, r + 14, N(6, 0), iSq, 0x0F, [[0x02, 0x40]]); nt(S1, r + 20, N(3, 0), iSq, 0x0F); put(S1, r + 22, { note: N(5, 0), fx: [[0x03, 0x20]] }); });
sec('SN: vibrato 04xy 18, 8F e tremolo/volume slide', 24, r => { nt(S1, r, C4, iSq, 0x0F, [[0x04, 0x18]]); put(S1, r + 6, { fx: [[0x04, 0x8F]] }); put(S1, r + 12, { fx: [[0x04, 0], [0x0A, 0x02]] }); put(S1, r + 18, { fx: [[0x0A, 0x20]] }); });
sec('SN: macros volume, arpejo, altura', 24, r => { nt(S1, r, C4, iSqVol, 0x0F); nt(S1, r + 8, C4, iSqArp, 0x0F); nt(S1, r + 16, C4, iSqPitch, 0x0F); });
sec('SN: ruído 20xy 00, 01 (tabela) em C, D, E', 24, r => { [0x00, 0x01].forEach((m, k) => { nt(NZ, r + k * 12, C4, iNoise, 0x0F, [[0x20, m]]); put(NZ, r + k * 12 + 4, { note: N(4, 2) }); put(NZ, r + k * 12 + 8, { note: N(4, 4) }); }); });
sec('SN: ruído 20xy 10, 11 (frequência do canal 3)', 24, r => { [0x10, 0x11].forEach((m, k) => { nt(NZ, r + k * 12, C4, iNoise, 0x0F, [[0x20, m]]); put(NZ, r + k * 12 + 4, { note: N(3, 0) }); put(NZ, r + k * 12 + 8, { note: N(5, 7) }); }); });
sec('SN: ruído com macro de modo e volume', 16, r => { nt(NZ, r, C4, iNoiseMac, 0x0F); put(NZ, r + 8, { vol: 0x06 }); });
// ---------- geral ----------
sec('velocidade 0Fxx: 1, 2, 3, 12 (notas a cada linha)', 40, r => { [1, 2, 3, 12].forEach((s, k) => { nt(0, r + k * 10, C4 + (k % 2) * 7, iA4, 0x7F, [[0x0F, s]]); for (let j = 1; j < 10; j++) put(0, r + k * 10 + j, { note: C4 + ((k + j) % 3) * 4 }); }); put(0, r + 39, { fx: [[0x0F, SPEED]] }); });
sec('tudo junto: FM, DAC, quadradas e ruído', 24, r => { for (let c = 0; c < 5; c++) nt(c, r, N(3, 0) + c * 3, iA4, 0x50); nt(F6, r, C4, iKick, 0x7F); nt(F6, r + 8, C4, iSnare); nt(S1, r, N(5, 0), iSq, 0x0A); nt(S2, r + 4, N(5, 4), iSq, 0x0A); nt(S3, r + 8, N(5, 7), iSq, 0x0A); nt(NZ, r + 12, C4, iNoise, 0x0C, [[0x20, 0x01]]); });

const names = ['FM 1', 'FM 2', 'FM 3', 'FM 4', 'FM 5', 'FM 6', 'Quadrada 1', 'Quadrada 2', 'Quadrada 3', 'Ruído'];
const spec = {
  systems: [{ id: 0x83, flags: '' }, { id: 0x03, flags: '' }], chans: NCH, system: 'Sega Genesis/Mega Drive', hz: HZ, speed: SPEED, patLen: 64,
  names, shorts: ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'S1', 'S2', 'S3', 'NO'], ins, smp, cells, sections, title: 'Teste Mega Drive (todos os efeitos)'
};
const out = process.argv[2] || 'teste-genesis.fur';
fs.writeFileSync(out, M.build(spec));
fs.writeFileSync(out.replace(/\.fur$/, '') + '.json', JSON.stringify({ hz: HZ, speed: SPEED, rows: row, sections }, null, 1));
console.log('linhas', row, 'segundos', (row * SPEED / HZ).toFixed(1), 'seções', sections.length);
