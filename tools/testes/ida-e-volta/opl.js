// Projeto de teste da família OPL: YM2413 (OPLL), YM3812 (OPL2) e YMF262 (OPL3), com e sem o modo bateria.
// Cada efeito do Furnace nos extremos, uma seção por assunto.
// uso: CHIP=opll|opll-d|opl2|opl2-d|opl3|opl3-d node opl.js saida.fur  (grava também saida.json); HZ=… muda o tique (60 padrão)
'use strict';
const fs = require('fs'), M = require('./mkfur.js');
const HZ = +(process.env.HZ || 60), SPEED = Math.max(1, Math.round(HZ / 10)), CHIP = (process.env.CHIP || 'opl2').toLowerCase();
const C4 = 108, OFF = 180, REL = 181;
const N = (oct, semi) => (oct + 5) * 12 + semi;
const L = {
  'opll': { id: 0x89, nf: 9, dr: 0, sys: 'Yamaha YM2413 (OPLL)' },
  'opll-d': { id: 0xa7, nf: 6, dr: 5, sys: 'Yamaha YM2413 (OPLL) com bateria' },
  'opl2': { id: 0x90, nf: 9, dr: 0, sys: 'Yamaha YM3812 (OPL2)' },
  'opl2-d': { id: 0xa3, nf: 6, dr: 5, sys: 'Yamaha YM3812 (OPL2) com bateria' },
  'opl3': { id: 0x91, nf: 18, dr: 0, sys: 'Yamaha YMF262 (OPL3)' },
  'opl3-d': { id: 0xa4, nf: 15, dr: 5, sys: 'Yamaha YMF262 (OPL3) com bateria' },
}[CHIP];
if (!L) throw new Error('CHIP desconhecido: ' + CHIP);
const OPLL = /opll/.test(CHIP), OPL3 = /opl3/.test(CHIP), NF = L.nf, D0 = NF, NCH = NF + L.dr;
const VMAX = OPLL ? 0x0F : 0x3F, WSN = OPL3 ? 8 : OPLL ? 0 : 4;

const ins = [];
// OPL: op = { am, vib, sus (EGT), ksr, mult, ksl, tl 0-63, ar/dr/sl/rr 0-15, ws }
const oop = (o) => Object.assign({ am: 0, vib: 0, sus: 1, ksr: 0, mult: 1, ksl: 0, tl: 0, ar: 15, dr: 0, sl: 0, rr: 7, ws: 0, kvs: 2 }, o);
const OI = (name, alg, fb, ops, extra) => { const four = ops.length === 4; ins.push(Object.assign({ name, it: 14, fm: { alg, fb, ams: 0, fms: 0, opCount: four ? 4 : 2, b3: four ? 32 : 0, ops: ops.map(oop) } }, extra || {})); return ins.length - 1; };
// OPLL: preset 1-15 (0 = do usuário); sus = sustentar (alg); dm/dc = meia onda (fms/ams); op: am, vib, egt, ksr, mult, ksl, tl (só o modulador), ar/dr/sl/rr
const lop = (o) => Object.assign({ am: 0, vib: 0, egt: 1, ksr: 0, mult: 1, ksl: 0, tl: 0, ar: 15, dr: 0, sl: 0, rr: 7 }, o);
const LI = (name, preset, extra, mod, car) => { const m = lop(mod || {}), c = lop(car || {}); [m, c].forEach(o => { o.ssg = o.egt ? 8 : 0; delete o.egt; });
  const e = extra || {}; ins.push({ name, it: 13, fm: { alg: e.sus ? 1 : 0, fb: e.fb || 0, ams: e.dm || 0, fms: e.dc || 0, opCount: 2, b3: preset & 31, ops: [m, c] }, mac: e.mac || [] }); return ins.length - 1; };
const MOD = (tl, x) => Object.assign({ tl, mult: 2 }, x || {});

let I = {};
if (OPLL) {
  I.base = LI('Violino (1)', 1);
  for (let p = 1; p <= 15; p++) I['p' + p] = p === 1 ? I.base : LI('instrumento de fábrica ' + p, p);
  I.user = LI('do usuário: fb 5, mult 2', 0, { fb: 5 }, { tl: 20, mult: 2, ar: 15, dr: 2, sl: 3, rr: 6 }, { ar: 15, dr: 1, sl: 2, rr: 6 });
  I.env = LI('do usuário: envelope lento', 0, {}, { tl: 63 }, { ar: 5, dr: 4, sl: 6, rr: 3 });
  I.perc = LI('do usuário: percussivo (EGT 0) e KSR/KSL', 0, {}, { tl: 30, ksr: 1, ksl: 3, egt: 0, dr: 5, sl: 4, rr: 5 }, { egt: 0, ksr: 1, ksl: 2, dr: 4, sl: 5, rr: 5 });
  I.rect = LI('do usuário: meia onda DM/DC, AM e vibrato', 0, { dm: 1, dc: 1, fb: 7 }, { tl: 25, am: 1, vib: 1 }, { am: 1, vib: 1 });
  I.rel = LI('do usuário: soltura lenta e sustentar', 0, { sus: 1 }, { tl: 63 }, { rr: 3 });
  I.macVol = LI('macro de volume', 3, { mac: [[0, [15, 13, 11, 9, 7, 5, 3, 1, 0]]] });
  I.macArp = LI('macro de arpejo', 3, { mac: [[1, [0, 4, 7], 0]] });
  I.macWave = LI('macro de instrumento (patch)', 3, { mac: [[3, [1, 5, 9, 13], 0]] });
  I.macPitch = LI('macro de altura', 3, { mac: [[4, [0, 6, 12, 6, 0, 250, 244, 250], 0, null, 1]] });
  I.macSus = LI('macros sustentar e feedback', 0, { mac: [[8, [0, 1], 0], [9, [0, 7, 3], 0]] }, { tl: 20, mult: 2 }, { rr: 4 });
  if (L.dr) I.drum = LI('bateria', 16, { fixed: 1 });
} else {
  I.base = OI('FM, fb 4', 0, 4, [MOD(20), {}]);
  I.add = OI('aditivo (alg 1)', 1, 0, [{ tl: 10, mult: 1 }, { tl: 10, mult: 2 }]);
  I.env = OI('envelope lento', 0, 0, [MOD(63), { ar: 6, dr: 4, sl: 6, rr: 2 }]);
  I.perc = OI('percussivo (sem sustentar)', 0, 3, [MOD(25, { sus: 0, dr: 6, sl: 5, rr: 5 }), { sus: 0, dr: 5, sl: 4, rr: 5 }]);
  I.rel = OI('soltura lenta', 0, 0, [MOD(63), { rr: 3 }]);
  I.ks = OI('KSL/KSR/mult', 1, 0, [{ tl: 15, ksl: 3, ksr: 1, mult: 15 }, { tl: 5, ksl: 1, ksr: 1, mult: 0 }]);
  I.amv = OI('AM e vibrato no operador', 0, 2, [MOD(30, { am: 1, vib: 1 }), { am: 1, vib: 1 }]);
  I.ws = []; for (let w = 0; w < WSN; w++) I.ws.push(OI('forma de onda ' + w, 0, 2, [MOD(28, { ws: w }), { ws: w }]));
  I.macVol = OI('macro de volume', 0, 4, [MOD(20), {}], { mac: [[0, [63, 55, 45, 35, 25, 15, 5, 0]]] });
  I.macArp = OI('macro de arpejo', 0, 4, [MOD(20), {}], { mac: [[1, [0, 4, 7], 0]] });
  I.macAlg = OI('macros alg/fb', 0, 4, [MOD(20), {}], { mac: [[8, [0, 1], 0], [9, [0, 7, 3], 0]] });
  I.macPitch = OI('macro de altura', 0, 4, [MOD(20), {}], { mac: [[4, [0, 6, 12, 6, 0, 250, 244, 250], 0, null, 1]] });
  if (OPL3) {
    I.macPan = OI('macro de pan', 0, 4, [MOD(20), {}], { mac: [[12, [3, 2, 1], 0]] });
    I.f4 = [0, 1, 2, 3].map(a => OI('4 operadores, alg ' + a, a, 3, [MOD(25), MOD(30, { mult: 3 }), MOD(25, { mult: 1 }), {}].map((o, k) => a === 3 || (a === 1 && k !== 2) || (a === 2 && k % 2) ? Object.assign({}, o, { tl: 12 }) : o)));
    I.f4env = OI('4 operadores, envelope lento e formas de onda', 1, 5, [MOD(30, { ws: 5 }), { ar: 6, dr: 4, sl: 6, rr: 2, ws: 6 }, MOD(30, { ws: 7 }), { ar: 6, dr: 4, sl: 6, rr: 2, ws: 4 }]);
  }
  if (L.dr) { I.kick = OI('bumbo', 0, 5, [MOD(10, { dr: 6, sl: 6, rr: 6, sus: 0 }), { dr: 5, sl: 5, rr: 6, sus: 0 }]); I.dpc = OI('peça de bateria', 0, 0, [{ tl: 0, dr: 5, sl: 6, rr: 6, sus: 0 }, { tl: 0, dr: 5, sl: 6, rr: 6, sus: 0 }]); I.dlong = OI('peça de bateria longa', 0, 0, [{ tl: 4, dr: 2, sl: 3, rr: 4 }, { tl: 4, dr: 2, sl: 3, rr: 4 }]); }
}
ins.forEach(i => { if (i.mac && !i.mac.length) delete i.mac; });

const cells = [], sections = [];
let row = 0;
const put = (ch, r, v) => cells.push([ch, r, v]);
function sec(name, len, fn) {
  sections.push({ name, row, sec: row * SPEED / HZ }); fn(row); row += len;
  for (let c = 0; c < NCH; c++) {
    put(c, row - 1, { note: OFF });
    put(c, row, { fx: [[0x04, 0], [0x07, 0], [0x00, 0], [0x0A, 0], [0xE5, 0x80], [0xE3, 0], [0xE4, 0x0F]] });
    const f2 = [[0x01, 0], [0x0C, 0]];
    if (OPL3) f2.push([0x08, 0x11]);
    put(c, row + 1, { fx: f2 });
  }
  if (!OPLL) put(0, row + 2, { fx: [[0x10, 0x00], [0x17, 0x00]] });
  row += 3;
}
const nt = (ch, r, note, i, vol, fx) => put(ch, r, Object.assign({ note, ins: i }, vol != null ? { vol } : {}, fx ? { fx } : {}));
const F = 0, V = VMAX;
const B = I.base;

sec('FM: notas C-0 a C-7', 16, r => { for (let o = 0; o <= 7; o++) nt(F, r + o * 2, N(o, 0), B, V); });
sec('FM: volume da coluna ' + V.toString(16) + ' a 00', 14, r => { const vs = OPLL ? [15, 14, 12, 10, 8, 6, 4, 2, 1, 0] : [0x3F, 0x38, 0x30, 0x28, 0x20, 0x18, 0x10, 0x08, 0x04, 0x01, 0x00]; vs.forEach((v, k) => put(F, r + k, k ? { vol: v } : { note: C4, ins: B, vol: v })); });
if (OPLL) {
  sec('OPLL: os 15 instrumentos de fábrica', 46, r => { for (let p = 1; p <= 15; p++) nt(F, r + (p - 1) * 3, C4, I['p' + p], V); });
  sec('OPLL: troca de instrumento 10xx com a nota tocando (1, 7, F, 0)', 16, r => { nt(F, r, C4, I.p3, V, [[0x10, 1]]); put(F, r + 3, { fx: [[0x10, 7]] }); put(F, r + 6, { fx: [[0x10, 0x0F]] }); put(F, r + 9, { fx: [[0x10, 0]] }); });
  sec('OPLL: do usuário (envelope, percussivo, KSR/KSL, meia onda, AM/vibrato)', 40, r => { nt(F, r, C4, I.user, V); nt(F, r + 6, C4, I.env, V); put(F, r + 14, { note: OFF }); nt(F, r + 18, N(5, 0), I.perc, V); nt(F, r + 24, N(2, 0), I.perc, V); nt(F, r + 30, C4, I.rect, V); });
} else {
  sec('FM: envelope lento, percussivo, aditivo, KSL/KSR/mult', 44, r => { nt(F, r, C4, I.env, V); put(F, r + 8, { note: OFF }); nt(F, r + 14, C4, I.perc, V); nt(F, r + 22, C4, I.add, V); nt(F, r + 28, N(6, 0), I.ks, V); nt(F, r + 34, N(2, 0), I.ks, V); });
  sec('FM: formas de onda 0-' + (WSN - 1) + ' (instrumento)', WSN * 3 + 2, r => { for (let w = 0; w < WSN; w++) nt(F, r + w * 3, C4, I.ws[w], V); });
}
sec('FM: arpejo 00xy 037, 0C0, 0FF', 14, r => { nt(F, r, C4, B, V, [[0x00, 0x37]]); put(F, r + 4, { fx: [[0x00, 0xC0]] }); put(F, r + 8, { fx: [[0x00, 0xFF]] }); put(F, r + 12, { fx: [[0x00, 0]] }); });
sec('FM: slides 01/02 (01, 40, FF) e portamento 03 (10, FF)', 34, r => { [1, 0x40, 0xFF].forEach((v, k) => { nt(F, r + k * 5, N(2, 0), B, V, [[0x01, v]]); put(F, r + k * 5 + 4, { fx: [[0x01, 0]] }); }); [1, 0xFF].forEach((v, k) => { nt(F, r + 15 + k * 4, N(6, 0), B, V, [[0x02, v]]); put(F, r + 18 + k * 4, { fx: [[0x02, 0]] }); }); nt(F, r + 24, N(2, 0), B, V); put(F, r + 26, { note: N(5, 7), fx: [[0x03, 0x10]] }); put(F, r + 30, { note: N(2, 0), fx: [[0x03, 0xFF]] }); });
sec('FM: vibrato 04xy 18, 8F, FF e formas E3 1/3', 24, r => { nt(F, r, C4, B, V, [[0x04, 0x18]]); put(F, r + 4, { fx: [[0x04, 0x8F]] }); put(F, r + 8, { fx: [[0x04, 0xFF]] }); put(F, r + 12, { fx: [[0x04, 0x48], [0xE3, 1]] }); put(F, r + 16, { fx: [[0xE3, 3]] }); put(F, r + 20, { fx: [[0x04, 0]] }); });
sec('FM: tremolo 07xy 4F, 88 e volume slide 0Axy 0F, F0', 22, r => { nt(F, r, C4, B, V, [[0x07, 0x4F]]); put(F, r + 4, { fx: [[0x07, 0x88]] }); put(F, r + 8, { fx: [[0x07, 0], [0x0A, 0x0F]] }); put(F, r + 13, { vol: OPLL ? 2 : 0x08, fx: [[0x0A, 0xF0]] }); put(F, r + 18, { fx: [[0x0A, 0]] }); });
if (OPL3) sec('FM: pan 08xy 10, 01, 11, 00 e macro de pan', 24, r => { nt(F + 1, r, C4, B, V); [0x10, 0x01, 0x11, 0x00].forEach((v, k) => put(F + 1, r + k * 3, { fx: [[0x08, v]] })); nt(F + 1, r + 14, C4, I.macPan, V); });
sec('FM: E1xy/E2xy 1C, F1; afinação E5 00/FF; corte EC e atraso ED', 30, r => { nt(F, r, N(3, 0), B, V, [[0xE1, 0x1C]]); nt(F, r + 4, N(5, 0), B, V, [[0xE2, 0xF1]]); nt(F, r + 8, C4, B, V, [[0xE5, 0x00]]); put(F, r + 12, { fx: [[0xE5, 0xFF]] }); [1, 3].forEach((v, k) => nt(F, r + 16 + k * 2, C4, B, V, [[0xEC, v]])); [1, 5].forEach((v, k) => nt(F, r + 21 + k * 4, N(4, 7), B, V, [[0xED, v]])); });
sec('FM: retrigger 0C 02; OFF, release ===, legato EA', 26, r => { nt(F, r, C4, B, V, [[0x0C, 2]]); put(F, r + 4, { fx: [[0x0C, 0]] }); nt(F, r + 6, C4, I.rel, V); put(F, r + 9, { note: OFF }); nt(F, r + 11, C4, I.rel, V); put(F, r + 14, { note: REL }); put(F, r + 16, { note: C4, ins: B, vol: V, fx: [[0xEA, 1]] }); put(F, r + 17, { note: N(4, 4) }); put(F, r + 18, { note: N(4, 7) }); put(F, r + 20, { fx: [[0xEA, 0]] }); });
if (OPLL) {
  sec('OPLL: feedback 11, TL 12/13, mult 16, ataque 19/1A/1B (do usuário)', 34, r => { nt(F, r, C4, I.user, V, [[0x11, 0]]); put(F, r + 3, { fx: [[0x11, 7]] }); put(F, r + 6, { fx: [[0x12, 0x3F]] }); put(F, r + 8, { fx: [[0x12, 0x00]] }); put(F, r + 10, { fx: [[0x13, 0x0F]] }); put(F, r + 12, { fx: [[0x13, 0x00]] }); put(F, r + 14, { fx: [[0x16, 0x1F], [0x16, 0x20]] }); [[0x19, 0x0F], [0x1A, 0x04], [0x1B, 0x02]].forEach(([c, v], k) => nt(F, r + 18 + k * 5, C4, I.user, V, [[c, v]])); });
  sec('OPLL: AM 50, SL 51, RR 52, vibrato 53, KSL 54, EGT 55, DR 56-58, KSR 5B', 40, r => { nt(F, r, C4, I.env, V, [[0x51, 0x0F]]); put(F, r + 4, { fx: [[0x51, 0x20]] }); nt(F, r + 8, C4, I.user, V, [[0x52, 0x01]]); put(F, r + 11, { note: OFF, fx: [[0x52, 0x2F]] }); nt(F, r + 14, C4, I.user, V, [[0x50, 0x01], [0x53, 0x01], [0x54, 0x03]]); put(F, r + 18, { fx: [[0x55, 0x00], [0x5B, 0x01]] }); put(F, r + 22, { fx: [[0x55, 0x01], [0x50, 0x00], [0x53, 0x00]] }); [[0x56, 0x08], [0x57, 0x0F], [0x58, 0x04]].forEach(([c, v], k) => nt(F, r + 26 + k * 4, C4, I.user, V, [[c, v]])); });
  sec('OPLL: reinício duro 30xx e macros de volume, arpejo, instrumento, altura, sustentar/fb', 44, r => { nt(F, r, C4, I.env, V, [[0x30, 1]]); put(F, r + 4, { note: N(4, 7) }); put(F, r + 7, { fx: [[0x30, 0]] }); nt(F, r + 10, C4, I.macVol, V); nt(F, r + 17, C4, I.macArp, V); nt(F, r + 23, C4, I.macWave, V); nt(F, r + 29, C4, I.macPitch, V); nt(F, r + 36, C4, I.macSus, V); put(F, r + 40, { note: OFF }); });
} else {
  sec('FM: profundidade de AM 10xx e de vibrato 17xx (0/1) com AM/vibrato nos operadores', 26, r => { nt(F, r, C4, I.amv, V, [[0x10, 0], [0x17, 0]]); put(F, r + 6, { fx: [[0x10, 1]] }); put(F, r + 12, { fx: [[0x17, 1]] }); put(F, r + 18, { fx: [[0x10, 0], [0x17, 0]] }); });
  sec('FM: feedback 11, TL 12/13, mult 16, ataque 19/1A/1B', 34, r => { nt(F, r, C4, B, V, [[0x11, 0]]); put(F, r + 3, { fx: [[0x11, 7]] }); put(F, r + 6, { fx: [[0x12, 0x3F]] }); put(F, r + 8, { fx: [[0x12, 0x00]] }); put(F, r + 10, { fx: [[0x13, 0x3F]] }); put(F, r + 12, { fx: [[0x13, 0x00]] }); put(F, r + 14, { fx: [[0x16, 0x1F], [0x16, 0x20]] }); [[0x19, 0x0F], [0x1A, 0x04], [0x1B, 0x02]].forEach(([c, v], k) => nt(F, r + 18 + k * 5, C4, B, V, [[c, v]])); });
  sec('FM: forma de onda 2Axy, AM 50, SL 51, RR 52, vibrato 53, KSL 54, sustentar 55, DR 56-58, KSR 5B', 46, r => { nt(F, r, C4, B, V, [[0x2A, 0x00 | (WSN - 1)]]); put(F, r + 3, { fx: [[0x2A, 0x11]] }); put(F, r + 5, { fx: [[0x2A, 0x00]] }); nt(F, r + 7, C4, I.env, V, [[0x51, 0x0F]]); put(F, r + 10, { fx: [[0x51, 0x20]] }); nt(F, r + 14, C4, B, V, [[0x52, 0x01]]); put(F, r + 17, { note: OFF, fx: [[0x52, 0x2F]] }); nt(F, r + 20, C4, B, V, [[0x50, 0x01], [0x53, 0x01], [0x54, 0x03]]); put(F, r + 24, { fx: [[0x55, 0x00], [0x5B, 0x01]] }); put(F, r + 28, { fx: [[0x55, 0x01], [0x50, 0x00], [0x53, 0x00], [0x54, 0x00]] }); [[0x56, 0x08], [0x57, 0x0F], [0x58, 0x04]].forEach(([c, v], k) => nt(F, r + 32 + k * 4, C4, B, V, [[c, v]])); });
  sec('FM: reinício duro 30xx e macros de volume, arpejo, alg/fb, altura', 40, r => { nt(F, r, C4, I.env, V, [[0x30, 1]]); put(F, r + 4, { note: N(4, 7) }); put(F, r + 7, { fx: [[0x30, 0]] }); nt(F, r + 10, C4, I.macVol, V); nt(F, r + 18, C4, I.macArp, V); nt(F, r + 25, C4, I.macAlg, V); nt(F, r + 32, C4, I.macPitch, V); });
}
if (OPL3) {
  sec('OPL3: 4 operadores, algoritmos 0-3 (canais 1 e 7)', 30, r => { for (let a = 0; a < 4; a++) nt(a % 2 ? 6 : 0, r + a * 6, C4 + a * 2, I.f4[a], V); nt(10, r + 24, N(3, 0), I.f4[3], V); });
  sec('OPL3: 4 operadores com TL 12-15, mult 16, ataque 1C/1D, forma 2A, DR 59/5A e envelope lento', 40, r => { nt(0, r, C4, I.f4[0], V); [0x12, 0x13, 0x14, 0x15].forEach((c, k) => { put(0, r + 1 + k * 3, { fx: [[c, 0x3F]] }); put(0, r + 2 + k * 3, { fx: [[c, 0x00]] }); }); put(0, r + 14, { fx: [[0x16, 0x35], [0x16, 0x47]] }); nt(0, r + 17, C4, I.f4[3], V, [[0x1C, 0x03], [0x1D, 0x05]]); put(0, r + 21, { fx: [[0x2A, 0x37], [0x2A, 0x46]] }); nt(0, r + 24, C4, I.f4[3], V, [[0x59, 0x0A], [0x5A, 0x0C]]); nt(2, r + 30, C4, I.f4env, V); put(2, r + 36, { note: OFF }); });
  sec('OPL3: 4 operadores e 2 operadores no mesmo par (troca de instrumento)', 24, r => { nt(4, r, C4, I.f4[1], V); nt(4, r + 6, C4, B, V); nt(5, r + 8, N(4, 7), B, V); nt(4, r + 12, N(5, 0), I.f4[2], V); put(4, r + 18, { note: OFF }); put(5, r + 18, { note: OFF }); });
  sec('OPL3: canais altos 10-18 (segunda metade do chip)', 26, r => { for (let c = 9; c < NF; c++) nt(c, r + (c - 9) * 2, N(3, 0) + (c - 9) * 2, B, V - 8); });
}
sec('FM: todos os canais juntos, soltos em tempos diferentes', 22, r => { for (let c = 0; c < NF; c++) nt(c, r, N(3, 0) + (c % 9) * 4, c % 2 && !OPLL ? I.add : B, OPLL ? 12 : 0x30); for (let c = 0; c < NF; c++) put(c, r + 3 + c, { note: OFF }); });
// ---------- bateria ----------
if (L.dr) {
  const nm = ['bumbo', 'caixa', 'tom', 'prato', 'chimbal'];
  const di = (k) => OPLL ? I.drum : k ? I.dpc : I.kick;
  sec('Bateria: as 5 peças, uma de cada vez e juntas', 30, r => { for (let k = 0; k < 5; k++) nt(D0 + k, r + k * 3, C4, di(k), V); for (let k = 0; k < 5; k++) nt(D0 + k, r + 18, C4, di(k), V); for (let k = 0; k < 5; k++) nt(D0 + k, r + 24, C4, di(k), V); });
  sec('Bateria: volume ' + V.toString(16) + ' a 00 em cada peça', 40, r => { const vs = OPLL ? [15, 10, 5, 1, 0] : [0x3F, 0x28, 0x14, 0x04, 0x00]; for (let k = 0; k < 5; k++) vs.forEach((v, j) => nt(D0 + k, r + k * 8 + j, C4, di(k), v)); });
  sec('Bateria: notas C-1 a C-7 no bumbo, caixa e tom (altura dos canais 7-9)', 44, r => { [0, 1, 2].forEach((k, j) => { for (let o = 1; o <= 7; o += 2) nt(D0 + k, r + j * 14 + (o - 1) * 1.5, N(o, 0), di(k), V); }); });
  sec('Bateria: rufo (repetidas a cada linha) e corte EC / atraso ED', 24, r => { for (let j = 0; j < 12; j++) nt(D0 + (j % 2 ? 4 : 1), r + j, C4, di(j % 2 ? 4 : 1), V); nt(D0, r + 14, C4, di(0), V, [[0xEC, 2]]); nt(D0 + 1, r + 17, C4, di(1), V, [[0xED, 3]]); });
  if (!OPLL) sec('Bateria: instrumentos diferentes por peça (longa), pitch slide e vibrato', 30, r => { for (let k = 0; k < 5; k++) nt(D0 + k, r + k * 2, C4, I.dlong, V); put(D0, r + 12, { fx: [[0x01, 0x10]] }); put(D0 + 1, r + 12, { fx: [[0x04, 0x8F]] }); put(D0 + 2, r + 12, { fx: [[0x02, 0x10]] }); });
  sec('Bateria: modo bateria desligado 1800 (canais 7-9 melódicos) e ligado de novo 1801', 30, r => { put(0, r, { fx: [[0x18, 0]] }); for (let k = 0; k < 3; k++) nt(D0 + k, r + 1 + k * 2, N(4, k * 4), B, V); put(0, r + 14, { fx: [[0x18, 1]] }); for (let k = 0; k < 5; k++) nt(D0 + k, r + 16 + k * 2, C4, di(k), V); });
}
// ---------- geral ----------
sec('velocidade 0Fxx 1, 3, 12', 30, r => { [1, 3, 12].forEach((s, k) => { nt(F, r + k * 10, C4 + (k % 2) * 7, B, V, [[0x0F, s]]); for (let j = 1; j < 10; j++) put(F, r + k * 10 + j, { note: C4 + ((k + j) % 3) * 4 }); }); put(F, r + 29, { fx: [[0x0F, SPEED]] }); });
sec('tudo junto', 24, r => {
  for (let c = 0; c < Math.min(NF, 6); c++) nt(c, r + c, N(3, 0) + c * 3, B, OPLL ? 10 : 0x28);
  if (OPL3) nt(12, r + 2, N(5, 0), I.add, 0x30);
  if (L.dr) for (let j = 0; j < 4; j++) nt(D0 + (j % 2), r + j * 4, C4, OPLL ? I.drum : j % 2 ? I.dpc : I.kick, V);
});

const names = [], shorts = [];
for (let c = 0; c < NF; c++) { names.push((OPL3 && c < 12 && !(c & 1) ? '4OP ' : 'FM ') + (c + 1)); shorts.push('F' + (c + 1)); }
if (L.dr) ['Kick', 'Snare', 'Tom', 'Top', 'HiHat'].forEach((n, k) => { names.push(n); shorts.push(['BD', 'SD', 'TM', 'TP', 'HH'][k]); });
// (linhas fracionárias viram inteiras)
cells.forEach(c => { c[1] = Math.round(c[1]); });
const spec = { systems: [{ id: L.id, flags: '' }], chans: NCH, system: L.sys, hz: HZ, speed: SPEED, patLen: 64, names, shorts,
  ins, smp: [], cells, sections, title: 'Teste ' + L.sys + ' (todos os efeitos)' };
const out = process.argv[2] || 'teste-opl.fur';
fs.writeFileSync(out, M.build(spec));
fs.writeFileSync(out.replace(/\.fur$/, '') + '.json', JSON.stringify({ hz: HZ, speed: SPEED, rows: row, sections, chip: CHIP, nf: NF, dr: L.dr }, null, 1));
console.log('linhas', row, 'segundos', (row * SPEED / HZ).toFixed(1), 'seções', sections.length, 'canais', NCH);
