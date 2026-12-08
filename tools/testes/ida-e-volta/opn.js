// Projeto de teste da família OPN (e do AY-3-8910): cada efeito do Furnace nos extremos, uma seção por assunto.
// uso: CHIP=2203|2608|2610|2610b|ay node opn.js saida.fur  (grava também saida.json); HZ=… muda o tique (60 padrão)
'use strict';
const fs = require('fs'), M = require('./mkfur.js');
const HZ = +(process.env.HZ || 60), SPEED = Math.max(1, Math.round(HZ / 10)), CHIP = (process.env.CHIP || '2203').toLowerCase();
const C4 = 108, OFF = 180, REL = 181;
const N = (oct, semi) => (oct + 5) * 12 + semi;
// canais de cada chip (ordem do Furnace)
const L = {
  '2203': { id: 0x8d, nf: 3, rhy: 0, pa: 0, pb: 0, sys: 'Yamaha YM2203 (OPN)' },
  '2608': { id: 0x8e, nf: 6, rhy: 6, pa: 0, pb: 1, sys: 'Yamaha YM2608 (OPNA)' },
  '2610': { id: 0xa5, nf: 4, rhy: 0, pa: 6, pb: 1, sys: 'Yamaha YM2610 (OPNB)' },
  '2610b': { id: 0x9e, nf: 6, rhy: 0, pa: 6, pb: 1, sys: 'Yamaha YM2610B (OPNB2)' },
  'ay': { id: 0x80, nf: 0, rhy: 0, pa: 0, pb: 0, sys: 'AY-3-8910' },
}[CHIP];
if (!L) throw new Error('CHIP desconhecido: ' + CHIP);
const NF = L.nf, S0 = NF, R0 = NF + 3, A0 = R0 + L.rhy, B0 = A0 + L.pa, NCH = B0 + L.pb;
const STEREO = CHIP !== '2203' && CHIP !== 'ay', LFO = STEREO;

// samples (16 bits; o Furnace converte para ADPCM-A/B)
let seed = 4321; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const kick = Int16Array.from({ length: 6000 }, (_, i) => Math.round(Math.sin(2 * Math.PI * 60 * i / 18518 * (1 + 3 * Math.exp(-i / 400))) * 28000 * Math.exp(-i / 2200)));
const snare = Int16Array.from({ length: 4000 }, (_, i) => Math.round((rnd() * 2 - 1) * 26000 * Math.exp(-i / 900)));
const tone = Int16Array.from({ length: 4096 }, (_, i) => Math.round(Math.sin(i / 64 * 2 * Math.PI) * 24000));
const smp = [
  { name: 'bumbo', data: kick, rate: 18518, c4: 18518, loop: -1 },
  { name: 'caixa', data: snare, rate: 18518, c4: 18518, loop: -1 },
  { name: 'seno', data: tone, rate: 16744, c4: 16744, loop: -1 },
  { name: 'seno em loop', data: tone, rate: 16744, c4: 16744, loop: 0 },
];

const op = (o) => Object.assign({ ar: 31, dr: 0, d2r: 0, rr: 15, sl: 0, tl: 0, mult: 1, dt: 3, rs: 0, am: 0, ssg: 0 }, o);
const ins = [];
const FMI = (name, alg, fb, ops, extra) => { ins.push(Object.assign({ name, it: 1, fm: { alg, fb, ams: 0, fms: 0, ops: ops.map(op) } }, extra || {})); return ins.length - 1; };
const AYI = (name, mac) => { ins.push({ name, it: 6, mac: mac || [] }); return ins.length - 1; };
const SMI = (name, it, s, mac) => { ins.push({ name, it, smp: s, mac: mac || [] }); return ins.length - 1; };
const CAR = { tl: 0 }, MOD = (tl) => ({ tl, mult: 2 });

let iA4, iA7, iA0, iEnv, iRel, iSsg, iDet, iAm, iMacVol, iMacArp, iMacAlg, iMacPan;
if (NF) {
  iA4 = FMI('alg 4, fb 5', 4, 5, [MOD(30), CAR, MOD(30), CAR]);
  iA7 = FMI('alg 7', 7, 0, [{ tl: 20, mult: 1 }, { tl: 20, mult: 2 }, { tl: 20, mult: 4 }, { tl: 20, mult: 8 }]);
  iA0 = FMI('alg 0, fb 7', 0, 7, [MOD(35), MOD(40), MOD(30), CAR]);
  iEnv = FMI('envelope lento', 4, 0, [MOD(127), { ar: 8, dr: 6, sl: 8, d2r: 3, rr: 2 }, MOD(127), { ar: 8, dr: 6, sl: 8, d2r: 3, rr: 2 }]);
  iRel = FMI('soltura lenta', 4, 0, [MOD(127), { rr: 3 }, MOD(127), { rr: 3 }]);
  iSsg = FMI('SSG-EG 8 10 12 14', 7, 0, [{ tl: 10, dr: 12, ssg: 8 }, { tl: 10, dr: 12, ssg: 10 }, { tl: 10, dr: 12, ssg: 12 }, { tl: 10, dr: 12, ssg: 14 }]);
  iDet = FMI('detune/mult/RS', 7, 0, [{ tl: 20, dt: 0, mult: 0 }, { tl: 20, dt: 1, mult: 3, rs: 3 }, { tl: 20, dt: 5, mult: 15 }, { tl: 20, dt: 7, mult: 1 }]);
  iAm = FMI('AM em 2 operadores', 4, 0, [MOD(127), { am: 1 }, MOD(127), { am: 1 }]); ins[iAm].fm.ams = 3; ins[iAm].fm.fms = 7;
  iMacVol = FMI('macro de volume', 4, 5, [MOD(30), CAR, MOD(30), CAR], { mac: [[0, [127, 110, 90, 70, 50, 30, 15, 0]]] });
  iMacArp = FMI('macro de arpejo', 4, 5, [MOD(30), CAR, MOD(30), CAR], { mac: [[1, [0, 4, 7], 0]] });
  iMacAlg = FMI('macros alg/fb', 4, 5, [MOD(30), CAR, MOD(30), CAR], { mac: [[8, [0, 2, 4, 7], 0], [9, [0, 7, 3], 0]] });
  iMacPan = FMI('macro de pan', 4, 5, [MOD(30), CAR, MOD(30), CAR], { mac: [[12, [3, 2, 1], 0]] });
}
const iSq = AYI('quadrada');
const iSqVol = AYI('macro de volume', [[0, [15, 13, 11, 9, 7, 5, 3, 1, 0]]]);
const iSqArp = AYI('macro de arpejo', [[1, [0, 12, 7], 0]]);
const iSqPitch = AYI('macro de altura', [[4, [0, 6, 12, 6, 0, 250, 244, 250], 0, null, 1]]);
const iNzMac = AYI('macro de ruído (freq) e modo', [[2, [0, 8, 16, 31], 0], [3, [1, 2, 3], 0]]);
let iRhy, iPA, iPAs, iPB, iPBl, iPBv;
if (L.rhy) iRhy = SMI('bateria interna', 37, null);
if (L.pa) { iPA = SMI('bumbo (ADPCM-A)', 37, 0); iPAs = SMI('caixa (ADPCM-A)', 37, 1); }
if (L.pb) { iPB = SMI('seno (ADPCM-B)', 38, 2); iPBl = SMI('seno em loop (ADPCM-B)', 38, 3); iPBv = SMI('ADPCM-B com macro de volume', 38, 2, [[0, [255, 200, 150, 100, 50, 0]]]); }
ins.forEach(i => { if (i.smp === null) delete i.smp; });

const cells = [], sections = [];
let row = 0;
const put = (ch, r, v) => cells.push([ch, r, v]);
const isFM = c => c < NF, isSSG = c => c >= S0 && c < S0 + 3;
function sec(name, len, fn) {
  sections.push({ name, row, sec: row * SPEED / HZ }); fn(row); row += len;
  for (let c = 0; c < NCH; c++) {
    put(c, row - 1, { note: OFF });
    put(c, row, { fx: isFM(c) || isSSG(c) ? [[0x04, 0], [0x07, 0], [0x00, 0], [0x0A, 0], [0xE5, 0x80], [0xE3, 0], [0xE4, 0x0F]] : [[0x04, 0], [0x00, 0], [0x0A, 0], [0xE5, 0x80]] });
    const f2 = [[0x01, 0], [0x0C, 0]];
    if (STEREO && !isSSG(c)) f2.push([0x08, 0x11]);
    if (isSSG(c)) f2.push([0x20, 0x00], [0x22, 0x00]);   // 20xx do Furnace: modo = valor + 1 (00 = quadrada)
    put(c, row + 1, { fx: f2 });
  }
  if (LFO) put(0, row + 2, { fx: [[0x10, 0x00]] });
  if (L.rhy || L.pa) put(R0 < NCH && L.rhy ? R0 : A0, row + 2, { fx: [[0x1F, 0x3F]] });
  row += 3;
}
const nt = (ch, r, note, i, vol, fx) => put(ch, r, Object.assign({ note, ins: i }, vol != null ? { vol } : {}, fx ? { fx } : {}));

// ---------- FM ----------
if (NF) {
  const F = 0;
  sec('FM: notas C-0 a C-7', 16, r => { for (let o = 0; o <= 7; o++) nt(F, r + o * 2, N(o, 0), iA4, 0x7F); });
  sec('FM: volume da coluna 7F a 00', 12, r => { [0x7F, 0x70, 0x60, 0x50, 0x40, 0x30, 0x20, 0x10, 0x08, 0x04, 0x01, 0x00].forEach((v, k) => put(F, r + k, k ? { vol: v } : { note: C4, ins: iA4, vol: v })); });
  sec('FM: envelope lento, SSG-EG, detune/mult, alg 0 fb 7', 40, r => { nt(F, r, C4, iEnv, 0x7F); put(F, r + 8, { note: OFF }); nt(F, r + 12, C4, iSsg, 0x7F); nt(F, r + 22, C4, iDet, 0x7F); nt(F, r + 30, C4, iA0, 0x7F); });
  sec('FM: arpejo 00xy 037, 0C0, 0FF', 14, r => { nt(F, r, C4, iA4, 0x7F, [[0x00, 0x37]]); put(F, r + 4, { fx: [[0x00, 0xC0]] }); put(F, r + 8, { fx: [[0x00, 0xFF]] }); put(F, r + 12, { fx: [[0x00, 0]] }); });
  sec('FM: slides 01/02 (01, 40, FF) e portamento 03 (10, FF)', 34, r => { [1, 0x40, 0xFF].forEach((v, k) => { nt(F, r + k * 5, N(2, 0), iA4, 0x7F, [[0x01, v]]); put(F, r + k * 5 + 4, { fx: [[0x01, 0]] }); }); [1, 0xFF].forEach((v, k) => { nt(F, r + 15 + k * 4, N(6, 0), iA4, 0x7F, [[0x02, v]]); put(F, r + 18 + k * 4, { fx: [[0x02, 0]] }); }); nt(F, r + 24, N(2, 0), iA4, 0x7F); put(F, r + 26, { note: N(5, 7), fx: [[0x03, 0x10]] }); put(F, r + 30, { note: N(2, 0), fx: [[0x03, 0xFF]] }); });
  sec('FM: vibrato 04xy 18, 8F, FF e formas E3 1/3', 24, r => { nt(F, r, C4, iA7, 0x7F, [[0x04, 0x18]]); put(F, r + 4, { fx: [[0x04, 0x8F]] }); put(F, r + 8, { fx: [[0x04, 0xFF]] }); put(F, r + 12, { fx: [[0x04, 0x48], [0xE3, 1]] }); put(F, r + 16, { fx: [[0xE3, 3]] }); put(F, r + 20, { fx: [[0x04, 0]] }); });
  sec('FM: tremolo 07xy 4F, 88 e volume slide 0Axy 0F, F0', 22, r => { nt(F, r, C4, iA7, 0x7F, [[0x07, 0x4F]]); put(F, r + 4, { fx: [[0x07, 0x88]] }); put(F, r + 8, { fx: [[0x07, 0], [0x0A, 0x0F]] }); put(F, r + 13, { vol: 0x10, fx: [[0x0A, 0xF0]] }); put(F, r + 18, { fx: [[0x0A, 0]] }); });
  if (STEREO) sec('FM: pan 08xy 10, 01, 11, 00 e macro de pan', 24, r => { nt(F, r, C4, iA4, 0x7F); [0x10, 0x01, 0x11, 0x00].forEach((v, k) => put(F, r + k * 3, { fx: [[0x08, v]] })); nt(F, r + 14, C4, iMacPan, 0x7F); });
  sec('FM: E1xy/E2xy 1C, F1; afinação E5 00/FF; corte EC e atraso ED', 30, r => { nt(F, r, N(3, 0), iA4, 0x7F, [[0xE1, 0x1C]]); nt(F, r + 4, N(5, 0), iA4, 0x7F, [[0xE2, 0xF1]]); nt(F, r + 8, C4, iA7, 0x7F, [[0xE5, 0x00]]); put(F, r + 12, { fx: [[0xE5, 0xFF]] }); [1, 3].forEach((v, k) => nt(F, r + 16 + k * 2, C4, iA4, 0x7F, [[0xEC, v]])); [1, 5].forEach((v, k) => nt(F, r + 21 + k * 4, N(4, 7), iA4, 0x7F, [[0xED, v]])); });
  sec('FM: retrigger 0C 02; OFF, release ===, legato EA', 26, r => { nt(F, r, C4, iA4, 0x7F, [[0x0C, 2]]); put(F, r + 4, { fx: [[0x0C, 0]] }); nt(F, r + 6, C4, iRel, 0x7F); put(F, r + 9, { note: OFF }); nt(F, r + 11, C4, iRel, 0x7F); put(F, r + 14, { note: REL }); put(F, r + 16, { note: C4, ins: iA4, vol: 0x7F, fx: [[0xEA, 1]] }); put(F, r + 17, { note: N(4, 4) }); put(F, r + 18, { note: N(4, 7) }); put(F, r + 20, { fx: [[0xEA, 0]] }); });
  sec('FM: feedback 11, TL 12-15, mult 16, ataque 19/1A', 34, r => { nt(F, r, C4, iA0, 0x7F, [[0x11, 0]]); put(F, r + 3, { fx: [[0x11, 7]] }); nt(F, r + 6, C4, iA7, 0x7F); [0x12, 0x13, 0x14, 0x15].forEach((c, k) => { put(F, r + 7 + k * 3, { fx: [[c, 0x7F]] }); put(F, r + 8 + k * 3, { fx: [[c, 0x00]] }); }); put(F, r + 20, { fx: [[0x16, 0x1F], [0x16, 0x40]] }); [[0x19, 0x0F], [0x1A, 0x04]].forEach(([c, v], k) => nt(F, r + 24 + k * 5, C4, iA7, 0x7F, [[c, v]])); });
  sec('FM: SL 51, RR 52, DT 53, RS 54, SSG 55, DR 56-5A, D2R 5B-5F', 40, r => { nt(F, r, C4, iEnv, 0x7F, [[0x51, 0x0F]]); put(F, r + 4, { fx: [[0x51, 0x20]] }); nt(F, r + 8, C4, iA4, 0x7F, [[0x52, 0x01]]); put(F, r + 11, { note: OFF, fx: [[0x52, 0x4F]] }); nt(F, r + 14, C4, iA7, 0x7F, [[0x53, 0x00], [0x53, 0x27], [0x54, 0x03]]); put(F, r + 18, { fx: [[0x55, 0x00], [0x56, 0x10]] }); put(F, r + 22, { fx: [[0x55, 0x14], [0x55, 0x08]] }); [[0x57, 0x08], [0x5B, 0x1F], [0x5F, 0x10]].forEach(([c, v], k) => nt(F, r + 26 + k * 4, C4, iEnv, 0x7F, [[c, v]])); });
  sec('FM: máscara de operadores 60 e algoritmo 61 com a nota tocando', 24, r => { nt(F, r, C4, iA7, 0x7F); [0x5, 0xA, 0xF].forEach((v, k) => put(F, r + k * 3, { fx: [[0x60, v]] })); nt(F, r + 10, C4, iA4, 0x7F); for (let a = 0; a < 8; a++) put(F, r + 11 + a, { fx: [[0x61, a]] }); });
  if (LFO) sec('FM: LFO 10xy (10, 17, 1F) com FMS 62 e AMS 63', 26, r => { nt(F, r, C4, iAm, 0x7F, [[0x10, 0x10], [0x62, 7], [0x63, 0]]); put(F, r + 8, { fx: [[0x10, 0x17], [0x62, 3], [0x63, 3]] }); put(F, r + 16, { fx: [[0x10, 0x1F], [0x62, 0], [0x63, 1]] }); put(F, r + 22, { fx: [[0x10, 0x00]] }); });
  sec('FM: reinício duro 30xx e macros de volume, arpejo, alg/fb', 34, r => { nt(F, r, C4, iEnv, 0x7F, [[0x30, 1]]); put(F, r + 4, { note: N(4, 7) }); put(F, r + 7, { fx: [[0x30, 0]] }); nt(F, r + 10, C4, iMacVol, 0x7F); nt(F, r + 18, C4, iMacArp, 0x7F); nt(F, r + 25, C4, iMacAlg, 0x7F); });
  sec('FM: todos os canais juntos, soltos em tempos diferentes', 18, r => { for (let c = 0; c < NF; c++) nt(c, r, N(3, 0) + c * 4, c % 2 ? iA7 : iA4, 0x60); for (let c = 0; c < NF; c++) put(c, r + 4 + c * 2, { note: OFF }); });
}
// ---------- SSG / AY ----------
const P = S0;
sec('SSG: notas C-0 a B-8 (limites)', 20, r => { [N(0, 0), N(1, 0), N(2, 0), N(3, 0), C4, N(5, 0), N(6, 0), N(7, 0), N(8, 11)].forEach((n, k) => nt(P, r + k * 2, n, iSq, 0x0F)); });
sec('SSG: volume da coluna F a 0', 16, r => { for (let v = 15; v >= 0; v--) put(P, r + 15 - v, 15 - v ? { vol: v } : { note: C4, ins: iSq, vol: v }); });
sec('SSG: 3 canais juntos', 10, r => { nt(P, r, C4, iSq, 0x0F); nt(P + 1, r + 2, N(4, 4), iSq, 0x0C); nt(P + 2, r + 4, N(4, 7), iSq, 0x08); });
sec('SSG: modo 20xx 0-7 (quadrada, ruído, envelope)', 26, r => { nt(P, r, C4, iSq, 0x0F, [[0x20, 0]]); for (let m = 1; m <= 7; m++) put(P, r + m * 3, { fx: [[0x20, m]] }); put(P, r + 24, { fx: [[0x20, 0]] }); });
sec('SSG: ruído 21xx 00, 08, 1F', 14, r => { nt(P, r, C4, iSq, 0x0F, [[0x20, 1], [0x21, 0x00]]); put(P, r + 4, { fx: [[0x21, 0x08]] }); put(P, r + 8, { fx: [[0x21, 0x1F]] }); });
sec('SSG: envelope 22xy formas 0-F e período 23/24', 40, r => { nt(P, r, C4, iSq, 0x0F, [[0x23, 0x00], [0x24, 0x08], [0x22, 0x81]]); for (let s = 0; s < 16; s++) put(P, r + 1 + s * 2, { fx: [[0x22, (s << 4) | 1]] }); put(P, r + 34, { fx: [[0x23, 0xFF], [0x24, 0x00]] }); put(P, r + 37, { fx: [[0x22, 0x00]] }); });
sec('SSG: slide do envelope 25/26 e envelope automático 29xy', 30, r => { nt(P, r, C4, iSq, 0x0F, [[0x23, 0x00], [0x24, 0x04], [0x22, 0xA1], [0x25, 0x08]]); put(P, r + 6, { fx: [[0x25, 0], [0x26, 0x10]] }); put(P, r + 12, { fx: [[0x26, 0]] }); nt(P, r + 15, C4, iSq, 0x0F, [[0x22, 0x81], [0x29, 0x11]]); put(P, r + 20, { note: N(5, 0), fx: [[0x29, 0x21]] }); put(P, r + 25, { fx: [[0x29, 0], [0x22, 0]] }); });
sec('SSG: arpejo, slides, portamento, vibrato, volume slide', 36, r => { nt(P, r, C4, iSq, 0x0F, [[0x00, 0x47]]); put(P, r + 5, { fx: [[0x00, 0]] }); nt(P, r + 7, N(3, 0), iSq, 0x0F, [[0x01, 0x10]]); nt(P, r + 12, N(6, 0), iSq, 0x0F, [[0x02, 0x40]]); nt(P, r + 17, N(3, 0), iSq, 0x0F); put(P, r + 19, { note: N(5, 0), fx: [[0x03, 0x20]] }); put(P, r + 24, { fx: [[0x04, 0x8F]] }); put(P, r + 29, { fx: [[0x04, 0], [0x0A, 0x02]] }); });
sec('SSG: macros de volume, arpejo, altura, ruído/modo', 34, r => { nt(P, r, C4, iSqVol, 0x0F); nt(P, r + 8, C4, iSqArp, 0x0F); nt(P, r + 16, C4, iSqPitch, 0x0F); nt(P, r + 24, C4, iNzMac, 0x0F); });
sec('SSG: E1/E2, afinação E5, corte EC, atraso ED', 24, r => { nt(P, r, N(3, 0), iSq, 0x0F, [[0xE1, 0x1C]]); nt(P, r + 4, N(5, 0), iSq, 0x0F, [[0xE2, 0xF1]]); nt(P, r + 8, C4, iSq, 0x0F, [[0xE5, 0x00]]); put(P, r + 11, { fx: [[0xE5, 0xFF]] }); nt(P, r + 14, C4, iSq, 0x0F, [[0xEC, 2]]); nt(P, r + 17, N(4, 7), iSq, 0x0F, [[0xED, 3]]); });
// ---------- bateria interna (YM2608) ----------
if (L.rhy) {
  sec('Bateria: as 6 peças, volume 1F a 00', 30, r => { for (let k = 0; k < 6; k++) nt(R0 + k, r + k * 3, C4, iRhy, 0x1F); [0x1F, 0x10, 0x04, 0x00].forEach((v, k) => nt(R0, r + 20 + k * 2, C4, iRhy, v)); });
  sec('Bateria: pan 08xy e volume global 1Fxx (3F, 20, 00)', 24, r => { [0x10, 0x01, 0x11].forEach((v, k) => nt(R0 + 1, r + k * 3, C4, iRhy, 0x1F, [[0x08, v]])); [0x3F, 0x20, 0x00].forEach((v, k) => nt(R0 + 3, r + 10 + k * 4, C4, iRhy, 0x1F, [[0x1F, v]])); put(R0 + 3, r + 22, { fx: [[0x1F, 0x3F]] }); });
  sec('Bateria: rufo (todas juntas e repetidas)', 16, r => { for (let j = 0; j < 8; j++) for (let k = 0; k < 6; k += 2) nt(R0 + k + (j & 1), r + j * 2, C4, iRhy, 0x18); });
}
// ---------- ADPCM-A (YM2610) ----------
if (L.pa) {
  sec('ADPCM-A: bumbo e caixa nos 6 canais', 24, r => { for (let k = 0; k < 6; k++) nt(A0 + k, r + k * 3, C4, k & 1 ? iPAs : iPA, 0x1F); });
  sec('ADPCM-A: volume 1F a 00, pan 08xy e volume global 1F', 30, r => { [0x1F, 0x10, 0x04, 0x00].forEach((v, k) => nt(A0, r + k * 3, C4, iPA, v)); [0x10, 0x01, 0x11].forEach((v, k) => nt(A0 + 1, r + 12 + k * 3, C4, iPAs, 0x1F, [[0x08, v]])); [0x3F, 0x10].forEach((v, k) => nt(A0 + 2, r + 22 + k * 3, C4, iPA, 0x1F, [[0x1F, v]])); put(A0 + 2, r + 28, { fx: [[0x1F, 0x3F]] }); });
  sec('ADPCM-A: corte EC, atraso ED e notas repetidas', 20, r => { nt(A0, r, C4, iPA, 0x1F, [[0xEC, 2]]); nt(A0, r + 3, C4, iPAs, 0x1F, [[0xED, 3]]); for (let j = 0; j < 6; j++) nt(A0 + 3, r + 8 + j * 2, C4, iPAs, 0x18); });
}
// ---------- ADPCM-B (YM2608 e YM2610) ----------
if (L.pb) {
  const B = B0;
  sec('ADPCM-B: notas C-2 a C-6 e loop', 26, r => { [N(2, 0), N(3, 0), C4, N(5, 0), N(6, 0)].forEach((n, k) => nt(B, r + k * 3, n, iPB, 0xFF)); nt(B, r + 16, C4, iPBl, 0xFF); });
  sec('ADPCM-B: volume FF a 00 e macro de volume', 24, r => { nt(B, r, C4, iPBl, 0xFF); [0xC0, 0x80, 0x40, 0x10, 0x00].forEach((v, k) => put(B, r + 1 + k * 2, { vol: v })); nt(B, r + 14, C4, iPBv, 0xFF); });
  sec('ADPCM-B: pan, arpejo, slides, portamento, vibrato', 34, r => { nt(B, r, C4, iPBl, 0xFF, [[0x08, 0x10]]); put(B, r + 2, { fx: [[0x08, 0x01]] }); put(B, r + 4, { fx: [[0x08, 0x11], [0x00, 0x47]] }); put(B, r + 9, { fx: [[0x00, 0], [0x01, 0x20]] }); put(B, r + 13, { fx: [[0x01, 0], [0x02, 0x20]] }); put(B, r + 17, { fx: [[0x02, 0]] }); put(B, r + 19, { note: N(5, 0), fx: [[0x03, 0x30]] }); put(B, r + 24, { fx: [[0x04, 0x8F]] }); put(B, r + 30, { fx: [[0x04, 0]] }); });
  sec('ADPCM-B: afinação E5, corte EC, atraso ED', 20, r => { nt(B, r, C4, iPBl, 0xFF, [[0xE5, 0x00]]); put(B, r + 3, { fx: [[0xE5, 0xFF]] }); nt(B, r + 7, C4, iPB, 0xFF, [[0xEC, 2]]); nt(B, r + 11, N(4, 7), iPB, 0xFF, [[0xED, 3]]); });
}
// ---------- geral ----------
sec('velocidade 0Fxx 1, 3, 12', 30, r => { [1, 3, 12].forEach((s, k) => { const c = NF ? 0 : P; nt(c, r + k * 10, C4 + (k % 2) * 7, NF ? iA4 : iSq, NF ? 0x7F : 0x0F, [[0x0F, s]]); for (let j = 1; j < 10; j++) put(c, r + k * 10 + j, { note: C4 + ((k + j) % 3) * 4 }); }); put(NF ? 0 : P, r + 29, { fx: [[0x0F, SPEED]] }); });
sec('tudo junto', 24, r => {
  for (let c = 0; c < NF; c++) nt(c, r + c, N(3, 0) + c * 3, iA4, 0x50);
  nt(P, r, N(5, 0), iSq, 0x0A); nt(P + 1, r + 4, N(5, 4), iSq, 0x0A); nt(P + 2, r + 8, C4, iSq, 0x0C, [[0x20, 1]]);
  if (L.rhy) for (let j = 0; j < 4; j++) nt(R0 + (j % 2), r + j * 4, C4, iRhy, 0x1C);
  if (L.pa) for (let j = 0; j < 4; j++) nt(A0 + (j % 2), r + j * 4, C4, j % 2 ? iPAs : iPA, 0x1C);
  if (L.pb) nt(B0, r + 2, C4, iPBl, 0xC0);
});

const names = [], shorts = [];
for (let c = 0; c < NF; c++) { names.push('FM ' + (c + 1)); shorts.push('F' + (c + 1)); }
for (let c = 0; c < 3; c++) { names.push('PSG ' + (c + 1)); shorts.push('S' + (c + 1)); }
['Kick', 'Snare', 'Top', 'HiHat', 'Tom', 'Rim'].slice(0, L.rhy).forEach((n, k) => { names.push(n); shorts.push(['BD', 'SD', 'TP', 'HH', 'TM', 'RM'][k]); });
for (let c = 0; c < L.pa; c++) { names.push('ADPCM-A ' + (c + 1)); shorts.push('P' + (c + 1)); }
if (L.pb) { names.push('ADPCM-B'); shorts.push('B'); }
const spec = { systems: [{ id: L.id, flags: '' }], chans: NCH, system: L.sys, hz: HZ, speed: SPEED, patLen: 64, names, shorts,
  ins, smp: (L.pa || L.pb) ? smp : [], cells, sections, title: 'Teste ' + L.sys + ' (todos os efeitos)' };
const out = process.argv[2] || 'teste-opn.fur';
fs.writeFileSync(out, M.build(spec));
fs.writeFileSync(out.replace(/\.fur$/, '') + '.json', JSON.stringify({ hz: HZ, speed: SPEED, rows: row, sections, chip: CHIP, nf: NF, rhy: L.rhy, pa: L.pa, pb: L.pb }, null, 1));
console.log('linhas', row, 'segundos', (row * SPEED / HZ).toFixed(1), 'seções', sections.length, 'canais', NCH);
