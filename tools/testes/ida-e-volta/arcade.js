// Projeto de teste dos arcades da Sega (YM2151 + SegaPCM): cada efeito do Furnace nos extremos, uma seção por assunto.
// uso: node arcade.js saida.fur  (grava também saida.json com as seções); HZ=… muda a velocidade do tique (60 padrão)
// canais: 0-7 = FM 1-8 (o 8 também faz ruído), 8-23 = PCM 1-16 do SegaPCM
// PCM=6295 troca o SegaPCM pelo OKIM6295 (4 vozes ADPCM, arcades da Capcom e outros); PCM=6258 pelo OKIM6258 (1 canal,
// Sharp X68000)
'use strict';
const fs = require('fs'), M = require('./mkfur.js');
const HZ = +(process.env.HZ || 60), SPEED = Math.max(1, Math.round(HZ / 10));
const OKI = process.env.PCM === '6295' ? 6295 : process.env.PCM === '6258' ? 6258 : 0;
const C4 = 108, OFF = 180, REL = 181, NFM = 8, NPCM = OKI === 6295 ? 4 : OKI === 6258 ? 1 : 16, NCH = NFM + NPCM, F8 = 7, P1 = 8, P2 = 9, P3 = 10;
const N = (oct, semi) => (oct + 5) * 12 + semi;

// samples (o SegaPCM toca 8 bits)
let seed = 4321; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const kick = Int16Array.from({ length: 4000 }, (_, i) => Math.round(Math.sin(2 * Math.PI * 60 * i / 15625 * (1 + 3 * Math.exp(-i / 300))) * 28000 * Math.exp(-i / 1500)));
const snare = Int16Array.from({ length: 3000 }, (_, i) => Math.round((rnd() * 2 - 1) * 26000 * Math.exp(-i / 700)));
const tone = Int16Array.from({ length: 64 }, (_, i) => Math.round(Math.sin(i / 64 * 2 * Math.PI) * 24000));
const smp = [
  { name: 'bumbo', data: kick, rate: 15625, c4: 15625, loop: -1 },
  { name: 'caixa', data: snare, rate: 15625, c4: 15625, loop: -1 },
  { name: 'seno em loop', data: tone, rate: 16744, c4: 16744, loop: 0 },
];
// (OKI: ADPCM sem loop, na taxa do chip; um seno longo de 1,2 s, para o OFF e a nota nova pegarem no meio)
const toneL = Int16Array.from({ length: 9600 }, (_, i) => Math.round(Math.sin(i / 16 * 2 * Math.PI) * 20000 * (1 - i / 12000)));
if (OKI) { smp.length = 0; const R0 = 8000; smp.push({ name: 'bumbo', data: kick, rate: R0, c4: R0, loop: -1 }, { name: 'caixa', data: snare, rate: R0, c4: R0, loop: -1 }, { name: 'seno longo', data: toneL, rate: R0, c4: R0, loop: -1 }); }

// operador FM: ar dr d2r rr sl tl mult dt rs am dt2
const op = (o) => Object.assign({ ar: 31, dr: 0, d2r: 0, rr: 15, sl: 0, tl: 0, mult: 1, dt: 3, rs: 0, am: 0, ssg: 0, dt2: 0 }, o);
const ins = [];
const FMI = (name, alg, fb, ops, extra) => { ins.push(Object.assign({ name, it: 33, fm: { alg, fb, ams: 0, fms: 0, ops: ops.map(op) } }, extra || {})); return ins.length - 1; };
const PCMI = (name, s, mac) => { ins.push({ name, it: OKI === 6295 ? 36 : OKI === 6258 ? 35 : 39, smp: s, mac: mac || [] }); return ins.length - 1; };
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
const iDet = FMI('detune 0 1 5 7, mult 0 3 F, RS 3', 7, 0, [{ tl: 20, dt: 0, mult: 0 }, { tl: 20, dt: 1, mult: 3, rs: 3 }, { tl: 20, dt: 5, mult: 15 }, { tl: 20, dt: 7, mult: 1 }]);
const iDt2 = FMI('DT2 0 1 2 3', 7, 0, [{ tl: 20, dt2: 0 }, { tl: 20, dt2: 1 }, { tl: 20, dt2: 2 }, { tl: 20, dt2: 3 }]);
const iDt2m = FMI('DT2 nos moduladores (como o Golden Axe)', 4, 6, [{ tl: 10, mult: 5, dt2: 3, dr: 8, d2r: 8, sl: 1, rr: 4 }, { tl: 8, mult: 15, dr: 11, d2r: 5, sl: 15, rr: 9 }, { tl: 16, mult: 1, dt2: 2, d2r: 16, sl: 1, rr: 7 }, { tl: 8, mult: 14, dt2: 1, d2r: 14, sl: 15, rr: 7 }]);
const iAm = FMI('AM ligado em 2 operadores', 4, 0, [MOD(127), { am: 1 }, MOD(127), { am: 1 }]);
ins[iAm].fm.ams = 3; ins[iAm].fm.fms = 7;
const iOff = FMI('operadores 2 e 4 desligados', 7, 0, [{ tl: 10 }, { tl: 10, off: 1 }, { tl: 10 }, { tl: 10, off: 1 }]);
const iMacVol = FMI('macro de volume (rampa)', 4, 5, [MOD(30), CAR, MOD(30), CAR], { mac: [[0, [127, 110, 90, 70, 50, 30, 15, 0]]] });
const iMacArp = FMI('macro de arpejo (0 4 7)', 4, 5, [MOD(30), CAR, MOD(30), CAR], { mac: [[1, [0, 4, 7], 0]] });
const iMacPitch = FMI('macro de altura', 4, 5, [MOD(30), CAR, MOD(30), CAR], { mac: [[4, [0, 8, 16, 8, 0, 248, 240, 248], 0, null, 1]] });
const iMacAlg = FMI('macros de algoritmo e feedback', 4, 5, [MOD(30), CAR, MOD(30), CAR], { mac: [[8, [0, 2, 4, 7], 0], [9, [0, 7, 3], 0]] });
const iMacPan = FMI('macro de pan (3 2 1)', 4, 5, [MOD(30), CAR, MOD(30), CAR], { mac: [[12, [3, 2, 1], 0]] });
const iNoise = FMI('ruído (op 4 do canal 8)', 7, 0, [{ tl: 127 }, { tl: 127 }, { tl: 127 }, { tl: 0, rr: 6 }]);
const iKick = PCMI('bumbo (PCM)', 0), iSnare = PCMI('caixa (PCM)', 1), iTone = PCMI('seno em loop (PCM)', 2);
const iPVol = PCMI('seno com macro de volume', 2, [[0, [127, 100, 70, 40, 20, 0]]]);
const iPArp = PCMI('seno com arpejo (0 12 7)', 2, [[1, [0, 12, 7], 0]]);
const iPPitch = PCMI('seno com macro de altura', 2, [[4, [0, 40, 80, 40, 0, -40, -80, -40], 0, null, 2]]);
const iPPan = PCMI('seno com macros de pan L/R', 2, [[12, [127, 64, 0, 64], 0], [13, [0, 64, 127, 64], 0]]);

const cells = [], sections = [];
let row = 0;
const put = (ch, r, v) => cells.push([ch, r, v]);
function sec(name, len, fn) {
  sections.push({ name, row, sec: row * SPEED / HZ }); fn(row); row += len;
  for (let c = 0; c < NCH; c++) {
    put(c, row - 1, { note: OFF });
    put(c, row, { fx: [[0x04, 0], [0x07, 0], [0x00, 0], [0x0A, 0], [0xE5, 0x80], [0xE3, 0], [0xE4, 0x0F]] });
    if (c !== 0 && c !== F8) put(c, row + 1, { fx: c < NFM ? [[0x01, 0], [0x0C, 0], [0x08, 0x11]] : OKI === 6295 ? [[0x0C, 0], [0x20, 0]] : OKI === 6258 ? [[0x0C, 0], [0x08, 0x11], [0x20, 0], [0x21, 0]] : [[0x01, 0], [0x0C, 0], [0x08, 0xFF]] });
  }
  put(0, row + 1, { fx: [[0x01, 0], [0x0C, 0], [0x08, 0x11], [0x17, 0x00], [0x1E, 0x00], [0x1F, 0x00]] });
  put(F8, row + 1, { fx: [[0x01, 0], [0x0C, 0], [0x08, 0x11], [0x10, 0x00]] });
  row += 3;
}
const nt = (ch, r, note, i, vol, fx) => put(ch, r, Object.assign({ note, ins: i }, vol != null ? { vol } : {}, fx ? { fx } : {}));

// ---------- FM (YM2151) ----------
sec('FM: notas C-0 a C-7', 16, r => { for (let o = 0; o <= 7; o++) nt(0, r + o * 2, N(o, 0), iA4, 0x7F); });
sec('FM: cromática em torno de C-4', 14, r => { for (let s = 0; s < 13; s++) nt(0, r + s, N(3, 6) + s, iA4, 0x7F); });
sec('FM: volume da coluna 7F a 00', 12, r => { [0x7F, 0x70, 0x60, 0x50, 0x40, 0x30, 0x20, 0x10, 0x08, 0x04, 0x01, 0x00].forEach((v, k) => put(0, r + k, k ? { vol: v } : { note: C4, ins: iA4, vol: v })); });
sec('FM: algoritmos 0 a 7', 32, r => { [iA0, iA1, iA2, iA3, iA4, iA5, iA6, iA7].forEach((i, k) => nt(0, r + k * 4, C4, i, 0x7F)); });
sec('FM: envelope lento, detune/mult, DT2, operadores desligados', 48, r => { nt(0, r, C4, iEnv, 0x7F); put(0, r + 8, { note: OFF }); nt(0, r + 12, C4, iDet, 0x7F); nt(0, r + 20, C4, iDt2, 0x7F); nt(0, r + 28, N(3, 0), iDt2m, 0x7F); put(0, r + 32, { note: N(3, 7) }); nt(0, r + 38, C4, iOff, 0x7F); });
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
sec('FM: troca de instrumento na soltura (OFF e outro timbre sem nota nova)', 16, r => { nt(0, r, C4, iRel, 0x7F); put(0, r + 4, { note: OFF }); put(0, r + 6, { fx: [[0x52, 0x00], [0x51, 0x0F]] }); nt(0, r + 12, N(4, 7), iA4, 0x7F); });
sec('FM: feedback 11xx 0, 3, 7', 12, r => { nt(0, r, C4, iA0, 0x7F, [[0x11, 0]]); put(0, r + 4, { fx: [[0x11, 3]] }); put(0, r + 8, { fx: [[0x11, 7]] }); });
sec('FM: nível dos operadores 12-15xx 00, 40, 7F', 24, r => { nt(0, r, C4, iA7, 0x7F); [0x12, 0x13, 0x14, 0x15].forEach((c, k) => { put(0, r + k * 6, { fx: [[c, 0x7F]] }); put(0, r + k * 6 + 2, { fx: [[c, 0x00]] }); put(0, r + k * 6 + 4, { fx: [[c, 0x40]] }); }); });
sec('FM: multiplicador 16xy (op 1-4, 0 e F)', 18, r => { nt(0, r, C4, iA7, 0x7F); [0x10, 0x2F, 0x30, 0x4F, 0x1F, 0x41].forEach((v, k) => put(0, r + k * 3, { fx: [[0x16, v]] })); });
sec('FM: ataque 19xx/1A-1Dxx (00, 0F, 1F)', 30, r => { [[0x19, 0x0F], [0x19, 0x1F], [0x1A, 0x04], [0x1B, 0x00], [0x1C, 0x08], [0x1D, 0x02]].forEach(([c, v], k) => nt(0, r + k * 5, C4, iA7, 0x7F, [[c, v]])); });
sec('FM: AM 50xy, SL 51xy, RR 52xy', 30, r => { nt(0, r, C4, iAm, 0x7F, [[0x17, 0xC0], [0x1E, 0x7F]]); put(0, r + 4, { fx: [[0x50, 0x00]] }); put(0, r + 8, { fx: [[0x50, 0x21]] }); nt(0, r + 12, C4, iEnv, 0x7F, [[0x51, 0x0F]]); put(0, r + 16, { fx: [[0x51, 0x20]] }); nt(0, r + 20, C4, iA4, 0x7F, [[0x52, 0x01]]); put(0, r + 24, { note: OFF, fx: [[0x52, 0x4F]] }); });
sec('FM: detune 53xy (0, 3, 7), escala 54xy (0, 3)', 24, r => { nt(0, r, C4, iA7, 0x7F); [0x00, 0x17, 0x27, 0x33, 0x40, 0x03].forEach((v, k) => put(0, r + k * 2, { fx: [[0x53, v]] })); [0x03, 0x10, 0x23].forEach((v, k) => nt(0, r + 12 + k * 4, N(6, 0), iA7, 0x7F, [[0x54, v]])); });
sec('FM: DT2 55xy (0-3, por operador e todos)', 20, r => { nt(0, r, C4, iA7, 0x7F); [0x01, 0x13, 0x22, 0x31, 0x43, 0x00].forEach((v, k) => put(0, r + k * 3, { fx: [[0x55, v]] })); });
sec('FM: decaimento 56-5Axx e 5B-5Fxx', 32, r => { [[0x56, 0x1F], [0x57, 0x08], [0x58, 0x00], [0x5B, 0x1F], [0x5C, 0x04], [0x5F, 0x10], [0x5A, 0x14], [0x5E, 0x00]].forEach(([c, v], k) => nt(0, r + k * 4, C4, iEnv, 0x7F, [[c, v]])); });
sec('FM: máscara de operadores 60xx (0, 5, A, F)', 16, r => { nt(0, r, C4, iA7, 0x7F); [0x0, 0x5, 0xA, 0xF].forEach((v, k) => put(0, r + k * 4, { fx: [[0x60, v]] })); });
sec('FM: algoritmo 61xx 0-7 com a nota tocando', 18, r => { nt(0, r, C4, iA4, 0x7F); for (let a = 0; a < 8; a++) put(0, r + a * 2, { fx: [[0x61, a]] }); });
sec('FM: LFO 17xx (00, 80, FF), forma 18xx (0-3), PM 1Fxx e AM 1Exx com PMS 62 e AMS 63', 40, r => {
  nt(0, r, C4, iAm, 0x7F, [[0x17, 0x80], [0x18, 0], [0x1F, 0x7F], [0x1E, 0x00], [0x62, 7], [0x63, 0]]);
  put(0, r + 8, { fx: [[0x18, 1], [0x1F, 0x40], [0x1E, 0x7F], [0x62, 3], [0x63, 3]] });
  put(0, r + 16, { fx: [[0x18, 2], [0x17, 0xFF], [0x62, 0], [0x63, 1]] });
  put(0, r + 24, { fx: [[0x18, 3], [0x17, 0x40], [0x1F, 0x7F], [0x62, 5]] });
  put(0, r + 32, { fx: [[0x17, 0x00], [0x1F, 0x00], [0x1E, 0x00]] });
});
sec('FM: ruído 10xx no canal 8 (00, 01, 10, 1F)', 24, r => { nt(F8, r, C4, iNoise, 0x7F, [[0x10, 0x01]]); put(F8, r + 6, { fx: [[0x10, 0x10]] }); put(F8, r + 12, { fx: [[0x10, 0x1F]] }); put(F8, r + 18, { fx: [[0x10, 0x00]] }); });
sec('FM: reinício duro do envelope 30xx (1 e 0)', 16, r => { nt(0, r, C4, iEnv, 0x7F, [[0x30, 1]]); put(0, r + 4, { note: N(4, 7) }); nt(0, r + 8, C4, iEnv, 0x7F, [[0x30, 0]]); put(0, r + 12, { note: N(4, 7) }); });
sec('FM: macros volume, arpejo, altura', 24, r => { nt(0, r, C4, iMacVol, 0x7F); nt(0, r + 8, C4, iMacArp, 0x7F); nt(0, r + 16, C4, iMacPitch, 0x7F); });
sec('FM: macros algoritmo/feedback, pan', 20, r => { nt(0, r, C4, iMacAlg, 0x7F); nt(0, r + 10, C4, iMacPan, 0x7F); });
sec('FM: 8 canais juntos e soltos em tempos diferentes', 24, r => { for (let c = 0; c < NFM; c++) nt(c, r, N(3, 0) + c * 3, c % 2 ? iA7 : iA4, 0x60); for (let c = 0; c < NFM; c++) put(c, r + 6 + c * 2, { note: OFF }); });
if (!OKI) {
// ---------- SegaPCM ----------
sec('PCM: bumbo/caixa em C-4, C-5, C-3, G-4 e seno em loop', 28, r => { nt(P1, r, C4, iKick, 0x7F); nt(P1, r + 4, C4, iSnare); nt(P1, r + 8, N(5, 0), iKick); nt(P1, r + 12, N(3, 0), iSnare); nt(P1, r + 16, N(4, 7), iKick); nt(P1, r + 20, C4, iTone); put(P1, r + 26, { note: OFF }); });
sec('PCM: seno em loop C-1 a C-7', 24, r => { for (let o = 1; o <= 7; o++) nt(P1, r + (o - 1) * 3, N(o, 0), iTone, 0x7F); });
sec('PCM: volume da coluna 7F a 00', 12, r => { [0x7F, 0x70, 0x60, 0x50, 0x40, 0x30, 0x20, 0x10, 0x08, 0x04, 0x01, 0x00].forEach((v, k) => put(P1, r + k, k ? { vol: v } : { note: C4, ins: iTone, vol: v })); });
sec('PCM: pan 08xy FF, F0, 0F, 84, 48 e 80xx 00/80/FF', 32, r => { nt(P1, r, C4, iTone, 0x7F); [0xFF, 0xF0, 0x0F, 0x84, 0x48].forEach((v, k) => put(P1, r + k * 4, { fx: [[0x08, v]] })); [0, 0x80, 0xFF].forEach((v, k) => put(P1, r + 20 + k * 4, { fx: [[0x80, v]] })); });
sec('PCM: frequência crua 20xx 10, 40, 80, FF', 20, r => { nt(P1, r, C4, iTone, 0x7F); [0x10, 0x40, 0x80, 0xFF].forEach((v, k) => put(P1, r + 2 + k * 4, { fx: [[0x20, v]] })); });
sec('PCM: arpejo, slides, portamento', 30, r => { nt(P1, r, C4, iTone, 0x7F, [[0x00, 0x47]]); put(P1, r + 6, { fx: [[0x00, 0]] }); nt(P1, r + 8, N(3, 0), iTone, 0x7F, [[0x01, 0x10]]); nt(P1, r + 14, N(6, 0), iTone, 0x7F, [[0x02, 0x40]]); nt(P1, r + 20, N(3, 0), iTone, 0x7F); put(P1, r + 22, { note: N(5, 0), fx: [[0x03, 0x20]] }); });
sec('PCM: vibrato 04xy 18, 8F, tremolo 07xy e volume slide', 24, r => { nt(P1, r, C4, iTone, 0x7F, [[0x04, 0x18]]); put(P1, r + 6, { fx: [[0x04, 0x8F]] }); put(P1, r + 12, { fx: [[0x04, 0], [0x07, 0x48]] }); put(P1, r + 18, { fx: [[0x07, 0], [0x0A, 0x02]] }); });
sec('PCM: começo do sample 90xx/91xx (00, 08, 0F)', 16, r => { nt(P1, r, C4, iKick, 0x7F, [[0x90, 0x08]]); nt(P1, r + 5, C4, iKick, 0x7F, [[0x91, 0x00]]); nt(P1, r + 10, C4, iSnare, 0x7F, [[0x90, 0x04]]); });
sec('PCM: corte ECxx, atraso EDxx e retrigger 0Cxx', 20, r => { nt(P1, r, C4, iTone, 0x7F, [[0xEC, 3]]); nt(P1, r + 4, C4, iSnare, 0x7F, [[0xED, 3]]); nt(P1, r + 8, C4, iKick, 0x7F, [[0x0C, 2]]); put(P1, r + 14, { fx: [[0x0C, 0]] }); });
sec('PCM: macros volume, arpejo, altura, pan L/R', 32, r => { nt(P1, r, C4, iPVol, 0x7F); nt(P1, r + 8, C4, iPArp, 0x7F); nt(P1, r + 16, C4, iPPitch, 0x7F); nt(P1, r + 24, C4, iPPan, 0x7F); });
sec('PCM: 16 canais juntos e soltos em tempos diferentes', 40, r => { for (let c = 0; c < NPCM; c++) nt(P1 + c, r, N(3, 0) + c * 2, iTone, 0x50); for (let c = 0; c < NPCM; c++) put(P1 + c, r + 6 + c * 2, { note: OFF }); });
}
// ---------- OKIM6295 / OKIM6258 ----------
const iOVol = PCMI('seno com macro de volume', 2, [[0, OKI === 6295 ? [8, 6, 4, 2, 0] : [127, 64, 0]]]);
const iORate = PCMI('seno com macro de taxa (duty)', 2, [[2, OKI === 6295 ? [0, 1] : [0, 1, 2], 0]]);
const iOReset = PCMI('caixa com macro de reinício (phase reset)', 1, [[14, [0, 0, 0, 0, 0, 0, 1], 0]]);
const iOPan = PCMI('seno com macro de pan e de relógio', 2, [[12, [3, 2, 1], 0], [5, [0, 1], 0]]);
if (OKI === 6295) {
  sec('OKI: bumbo, caixa e seno longo (uma de cada vez, em notas diferentes)', 30, r => { nt(P1, r, C4, iKick, 8); nt(P1, r + 5, N(5, 0), iSnare, 8); nt(P1, r + 10, N(2, 3), iTone, 8); nt(P2, r + 24, C4, iKick, 8); });
  sec('OKI: volume da coluna 8 a 0 (vale no KEY ON)', 36, r => { [8, 7, 6, 5, 4, 3, 2, 1, 0].forEach((v, k) => nt(P1, r + k * 4, C4, iSnare, v)); put(P2, r, { note: C4, ins: iTone, vol: 8 }); put(P2, r + 4, { vol: 2 }); });
  sec('OKI: OFF no meio, nota nova antes do fim, corte EC, atraso ED, retrigger 0C', 40, r => { nt(P1, r, C4, iTone, 8); put(P1, r + 3, { note: OFF }); nt(P1, r + 6, C4, iTone, 8); nt(P1, r + 9, C4, iKick, 6); nt(P1, r + 14, C4, iTone, 8, [[0xEC, 3]]); nt(P1, r + 18, C4, iSnare, 8, [[0xED, 4]]); nt(P1, r + 24, C4, iSnare, 8, [[0x0C, 2]]); put(P1, r + 30, { fx: [[0x0C, 0]] }); nt(P1, r + 32, C4, iKick, 8, [[0xED, 2], [0xEC, 5]]); });
  sec('OKI: taxa 20xx (1 = clock/165, 0 = clock/132)', 20, r => { nt(P1, r, C4, iSnare, 8, [[0x20, 1]]); nt(P2, r + 4, C4, iKick, 8); put(P1, r + 8, { fx: [[0x20, 0]] }); nt(P1, r + 10, C4, iSnare, 8); });
  sec('OKI: macros de volume, taxa e reinício', 36, r => { nt(P1, r, C4, iOVol, 8); nt(P1, r + 12, C4, iORate, 8); nt(P1, r + 24, C4, iOReset, 8); });
  sec('OKI: 4 vozes juntas e rufo nas 4', 30, r => { for (let c = 0; c < 4; c++) nt(P1 + c, r, C4, [iKick, iSnare, iTone, iSnare][c], 8 - c * 2); for (let j = 0; j < 16; j++) nt(P1 + (j % 4), r + 8 + j, C4, j % 2 ? iSnare : iKick, 8); });
} else if (OKI === 6258) {
  sec('OKI: bumbo, caixa e seno longo (uma de cada vez)', 30, r => { nt(P1, r, C4, iKick, 0x7F); nt(P1, r + 5, N(5, 0), iSnare); nt(P1, r + 10, N(2, 3), iTone); });
  sec('OKI: OFF no meio, nota nova antes do fim, corte EC, atraso ED, retrigger 0C', 40, r => { nt(P1, r, C4, iTone); put(P1, r + 3, { note: OFF }); nt(P1, r + 6, C4, iTone); nt(P1, r + 9, C4, iKick); nt(P1, r + 14, C4, iTone, null, [[0xEC, 3]]); nt(P1, r + 18, C4, iSnare, null, [[0xED, 4]]); nt(P1, r + 24, C4, iSnare, null, [[0x0C, 2]]); put(P1, r + 30, { fx: [[0x0C, 0]] }); nt(P1, r + 32, C4, iKick, null, [[0xED, 2], [0xEC, 5]]); });
  sec('OKI: divisor 20xx (0, 1, 2) e relógio 21xx (1, 0)', 36, r => { [0, 1, 2].forEach((v, k) => nt(P1, r + k * 6, C4, iSnare, null, [[0x20, v]])); nt(P1, r + 18, C4, iSnare, null, [[0x21, 1]]); put(P1, r + 21, { fx: [[0x20, 1]] }); nt(P1, r + 26, C4, iSnare, null, [[0x21, 0], [0x20, 0]]); });
  sec('OKI: pan 08xy 10, 01, 11, 00', 20, r => { nt(P1, r, N(2, 3), iTone); [0x10, 0x01, 0x11, 0x00].forEach((v, k) => put(P1, r + k * 4, { fx: [[0x08, v]] })); });
  sec('OKI: macros de taxa, pan, relógio e reinício', 40, r => { nt(P1, r, N(2, 3), iORate); nt(P1, r + 12, N(2, 3), iOPan); nt(P1, r + 24, C4, iOReset); });
  sec('OKI: rufo (bumbo e caixa a cada linha)', 20, r => { for (let j = 0; j < 16; j++) nt(P1, r + j, C4, j % 2 ? iSnare : iKick); });
}
// ---------- geral ----------
sec('velocidade 0Fxx: 1, 2, 3, 12 (notas a cada linha)', 40, r => { [1, 2, 3, 12].forEach((s, k) => { nt(0, r + k * 10, C4 + (k % 2) * 7, iA4, 0x7F, [[0x0F, s]]); for (let j = 1; j < 10; j++) put(0, r + k * 10 + j, { note: C4 + ((k + j) % 3) * 4 }); }); put(0, r + 39, { fx: [[0x0F, SPEED]] }); });
sec('tudo junto: FM, ruído e PCM', 24, r => { for (let c = 0; c < 6; c++) nt(c, r, N(3, 0) + c * 3, iA4, 0x50); nt(F8, r + 12, C4, iNoise, 0x60, [[0x10, 0x08]]); nt(P1, r, C4, iKick, OKI === 6295 ? 8 : 0x7F); nt(P1, r + 8, C4, iSnare); if (NPCM > 1) { nt(P2, r, N(5, 0), iTone, OKI ? 6 : 0x40); nt(P3, r + 4, N(5, 4), iTone, OKI ? 4 : 0x40); } });

const names = [], shorts = [];
for (let c = 0; c < NFM; c++) { names.push('FM ' + (c + 1)); shorts.push('F' + (c + 1)); }
for (let c = 0; c < NPCM; c++) { names.push((OKI ? 'ADPCM ' : 'PCM ') + (c + 1)); shorts.push('P' + (c + 1)); }
const spec = {
  systems: [{ id: 0x82, flags: process.env.OPMCLK ? 'clockSel=' + process.env.OPMCLK : '' }, { id: OKI === 6295 ? 0xaa : OKI === 6258 ? 0xab : 0x9b, flags: '' }], chans: NCH, system: OKI === 6295 ? 'Arcade (YM2151 + OKIM6295)' : OKI === 6258 ? 'Sharp X68000 (YM2151 + OKIM6258)' : 'Sega arcade (YM2151 + SegaPCM)', hz: HZ, speed: SPEED, patLen: 64,
  names, shorts, ins, smp, cells, sections, title: 'Teste arcade Sega (todos os efeitos)'
};
const out = process.argv[2] || 'teste-arcade.fur';
fs.writeFileSync(out, M.build(spec));
fs.writeFileSync(out.replace(/\.fur$/, '') + '.json', JSON.stringify({ hz: HZ, speed: SPEED, rows: row, sections, pcm: OKI || 'segapcm' }, null, 1));
console.log('linhas', row, 'segundos', (row * SPEED / HZ).toFixed(1), 'seções', sections.length);
