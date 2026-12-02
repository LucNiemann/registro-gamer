// Projeto de teste do SNES: cada efeito do Furnace (gerais e do SNES) nos extremos, uma seção por assunto.
// uso: node snes.js saida.fur  (grava também saida.json com as seções: nome, linha inicial, segundos)
'use strict';
const fs = require('fs'), M = require('./mkfur.js');
// velocidade do tique: HZ=… na linha de comando (60 padrão); a linha dura sempre 0,1 s (SPEED = HZ/10 tiques)
const HZ = +(process.env.HZ || 60), SPEED = Math.max(1, Math.round(HZ / 10));
const C4 = 108, OFF = 180, REL = 181;
const N = (oct, semi) => (oct + 5) * 12 + semi;   // N(4,0) = C-4

// ---- samples (16 bits; o Furnace converte para BRR) ----
let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const saw = Int16Array.from({ length: 32 }, (_, i) => Math.round((i / 32 * 2 - 1) * 20000));
const sine = Int16Array.from({ length: 64 }, (_, i) => Math.round(Math.sin(i / 64 * 2 * Math.PI) * 24000));
const sq = Int16Array.from({ length: 32 }, (_, i) => i < 16 ? 16000 : -16000);
const hit = Int16Array.from({ length: 4800 }, (_, i) => Math.round((rnd() * 2 - 1) * 26000 * Math.exp(-i / 900)));
const smp = [
  { name: 'serra', data: saw, rate: 8372, c4: 8372, loop: 0 },
  { name: 'seno', data: sine, rate: 16744, c4: 16744, loop: 0 },
  { name: 'quadrada', data: sq, rate: 8372, c4: 8372, loop: 0 },
  { name: 'batida', data: hit, rate: 32000, c4: 32000, loop: -1 },
];
// ---- instrumentos ----
const env = (a, d, s, r, o) => Object.assign({ a, d, s, r, useEnv: true, gm: 0, gain: 127, d2: 0 }, o || {});
const gain = (gm, g) => ({ a: 15, d: 7, s: 7, r: 0, useEnv: false, gm, gain: g, d2: 0 });
const ins = [];
const I = (name, smpi, sn, mac) => { ins.push({ name, it: 29, smp: smpi, sn, mac }); return ins.length - 1; };
const iSaw = I('serra ADSR F/7/7/0', 0, env(15, 7, 7, 0));
const iSine = I('seno GAIN direto 7F', 1, gain(0, 127));
const iSq = I('quadrada ADSR', 2, env(15, 7, 7, 0));
const iHit = I('batida sem loop', 3, env(15, 7, 7, 0));
const iA0 = I('ataque 0 (lento)', 0, env(0, 7, 7, 0));
const iA8 = I('ataque 8', 0, env(8, 7, 7, 0));
const iD0 = I('decay 0, sustain 0', 0, env(15, 0, 0, 0));
const iD7S3 = I('decay 7, sustain 3', 0, env(15, 7, 3, 0));
const iR1 = I('release 1 (sustain com release)', 0, env(15, 4, 4, 1));
const iR1F = I('release 1F', 0, env(15, 4, 4, 31));
const iSus = I('sustain com decay 2 (modo sus)', 0, env(15, 4, 5, 10, { sus: 1, d2: 12 }));
const iG00 = I('GAIN direto 00', 0, gain(0, 0));
const iG40 = I('GAIN direto 40', 0, gain(0, 64));
const iGdl = I('GAIN queda linear 1F', 0, gain(4, 31));
const iGdl8 = I('GAIN queda linear 08', 0, gain(4, 8));
const iGdx = I('GAIN queda exp 1F', 0, gain(5, 31));
const iGdx8 = I('GAIN queda exp 08', 0, gain(5, 8));
const iGil = I('GAIN subida linear 1F', 0, gain(6, 31));
const iGil8 = I('GAIN subida linear 08', 0, gain(6, 8));
const iGib = I('GAIN subida curva 1F', 0, gain(7, 31));
const iGib8 = I('GAIN subida curva 08', 0, gain(7, 8));
const iMacVol = I('macro de volume (rampa)', 0, env(15, 7, 7, 0), [[0, [127, 100, 80, 60, 40, 30, 20, 10, 5, 0]]]);
const iMacArp = I('macro de arpejo (0 4 7)', 0, env(15, 7, 7, 0), [[1, [0, 4, 7], 0]]);
const iMacPitch = I('macro de altura', 0, env(15, 7, 7, 0), [[4, [0, 8, 16, 8, 0, 248, 240, 248], 0]]);

// ---- seções ----
const cells = [], sections = [];
let row = 0;
const put = (ch, r, v) => cells.push([ch, r, v]);
function sec(name, len, fn) {
  sections.push({ name, row, sec: row * SPEED / HZ }); fn(row); row += len;
  // silêncio entre seções; e zera os efeitos contínuos (vibrato, tremolo, arpejo, slides, fino, pan, inversão, ruído, modulação)
  for (let c = 0; c < 8; c++) {
    put(c, row - 1, { note: OFF });
    put(c, row, { fx: [[0x04, 0], [0x07, 0], [0x00, 0], [0x0A, 0], [0xE5, 0x80], [0x80, 0x80], [0xE3, 0], [0xE4, 0x0F]] });
    put(c, row + 1, { fx: [[0x01, 0], [0x14, 0], [0x11, 0], [0x13, 0], [0x0C, 0]] });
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
sec('OFF, release (===) e nota nova sem OFF', 20, r => { put(0, r, { note: C4, ins: iR1, vol: 0x7F }); put(0, r + 4, { note: OFF }); put(0, r + 6, { note: C4, ins: iR1, vol: 0x7F }); put(0, r + 10, { note: REL }); put(0, r + 12, { note: C4, ins: iR1F, vol: 0x7F }); put(0, r + 14, { note: REL }); put(0, r + 16, { note: N(4, 4), ins: iSaw }); put(0, r + 17, { note: N(4, 7) }); put(0, r + 18, { note: N(5, 0) }); });
sec('ADSR: ataque 0 e 8', 20, r => { put(0, r, { note: C4, ins: iA0, vol: 0x7F }); put(0, r + 10, { note: C4, ins: iA8, vol: 0x7F }); });
sec('ADSR: decay/sustain 0/0, 7/3; modo sus com decay 2', 30, r => { put(0, r, { note: C4, ins: iD0, vol: 0x7F }); put(0, r + 10, { note: C4, ins: iD7S3, vol: 0x7F }); put(0, r + 20, { note: C4, ins: iSus, vol: 0x7F }); put(0, r + 26, { note: REL }); });
sec('GAIN direto 00/40/7F', 15, r => { put(0, r, { note: C4, ins: iG00, vol: 0x7F }); put(0, r + 5, { note: C4, ins: iG40, vol: 0x7F }); put(0, r + 10, { note: C4, ins: iSine, vol: 0x7F }); });
sec('GAIN queda linear/exp 1F e 08', 40, r => { [iGdl, iGdl8, iGdx, iGdx8].forEach((i, k) => put(0, r + k * 10, { note: C4, ins: i, vol: 0x7F })); });
sec('GAIN subida linear/curva 1F e 08', 40, r => { [iGil, iGil8, iGib, iGib8].forEach((i, k) => put(0, r + k * 10, { note: C4, ins: i, vol: 0x7F })); });
sec('efeitos 15/16 (modo e GAIN) e 20-23 (ADSR) na nota', 32, r => { put(0, r, { note: C4, ins: iSaw, vol: 0x7F, fx: [[0x15, 1], [0x16, 0x30]] }); put(0, r + 4, { note: C4, fx: [[0x15, 2], [0x16, 0x1F]] }); put(0, r + 8, { note: C4, fx: [[0x15, 4], [0x16, 0x10]] }); put(0, r + 12, { note: C4, fx: [[0x15, 0], [0x20, 2], [0x21, 7], [0x22, 2], [0x23, 0x10]] }); put(0, r + 20, { note: C4, fx: [[0x20, 15], [0x21, 0], [0x22, 7], [0x23, 0]] }); put(0, r + 26, { note: REL }); });
sec('macros: volume, arpejo, altura', 24, r => { put(0, r, { note: C4, ins: iMacVol, vol: 0x7F }); put(0, r + 8, { note: C4, ins: iMacArp, vol: 0x7F }); put(0, r + 16, { note: C4, ins: iMacPitch, vol: 0x7F }); });
sec('ruído: 11xx liga, 1Dxx frequência 00/10/1F', 20, r => { put(0, r, { note: C4, ins: iSaw, vol: 0x7F, fx: [[0x11, 1], [0x1D, 0x00]] }); put(0, r + 5, { fx: [[0x1D, 0x10]] }); put(0, r + 10, { fx: [[0x1D, 0x1F]] }); put(0, r + 15, { fx: [[0x11, 0]] }); });
sec('inverter 14xy: 10, 01, 11, 00', 16, r => { put(0, r, { note: C4, ins: iSaw, vol: 0x7F, fx: [[0x14, 0x10]] }); put(0, r + 4, { fx: [[0x14, 0x01]] }); put(0, r + 8, { fx: [[0x14, 0x11]] }); put(0, r + 12, { fx: [[0x14, 0x00]] }); });
sec('modulação de altura 13xx (voz 2 modulada pela 1)', 16, r => { put(0, r, { note: N(2, 0), ins: iSine, vol: 0x7F }); put(1, r, { note: C4, ins: iSaw, vol: 0x7F, fx: [[0x13, 1]] }); put(1, r + 12, { fx: [[0x13, 0]] }); });
sec('eco: 12xx liga por voz; 18 eco, 19 atraso 1/3, 1A/1B volume, 1C feedback, 30-37 filtro', 40, r => {
  put(0, r, { note: C4, ins: iHit, vol: 0x7F, fx: [[0x18, 1], [0x19, 1], [0x1A, 0x40], [0x1B, 0x40], [0x1C, 0x40], [0x12, 1]] });
  put(0, r + 8, { note: C4, ins: iHit, vol: 0x7F, fx: [[0x1C, 0x70], [0x1A, 0x7F], [0x1B, 0x20]] });
  put(0, r + 16, { note: C4, ins: iHit, vol: 0x7F, fx: [[0x19, 3], [0x1C, 0x20], [0x1A, 0xC0], [0x1B, 0xC0]] });
  put(0, r + 24, { note: C4, ins: iHit, vol: 0x7F, fx: [[0x30, 0x7F], [0x31, 0], [0x32, 0], [0x33, 0], [0x34, 0], [0x35, 0], [0x36, 0], [0x37, 0]] });
  put(0, r + 32, { note: C4, ins: iHit, vol: 0x7F, fx: [[0x30, 0x0C], [0x31, 0x21], [0x32, 0x2B], [0x33, 0x2B], [0x34, 0x13], [0x35, 0xFE], [0x36, 0xF3], [0x37, 0xF9]] });
  put(0, r + 39, { fx: [[0x12, 0], [0x18, 0]] });
});
sec('volume geral 1E/1F (seco esquerda/direita)', 16, r => { put(0, r, { note: C4, ins: iSaw, vol: 0x7F, fx: [[0x1E, 0x40], [0x1F, 0x7F]] }); put(0, r + 5, { fx: [[0x1E, 0x7F], [0x1F, 0x20]] }); put(0, r + 10, { fx: [[0x1E, 0x7F], [0x1F, 0x7F]] }); });
sec('8 vozes juntas (acorde) e soltas em tempos diferentes', 24, r => { for (let c = 0; c < 8; c++) put(c, r, { note: N(3, 0) + [0, 4, 7, 12, 16, 19, 24, 28][c], ins: c % 2 ? iSq : iSaw, vol: 0x50 }); for (let c = 0; c < 8; c++) put(c, r + 10 + c, { note: OFF }); });
sec('velocidade 0Fxx: 1, 2, 3, 12 (notas a cada linha)', 40, r => { const sp = [1, 2, 3, 12]; sp.forEach((s, k) => { put(0, r + k * 10, { note: C4 + (k % 2) * 7, ins: iSq, vol: 0x7F, fx: [[0x0F, s]] }); for (let j = 1; j < 10; j++) put(0, r + k * 10 + j, { note: C4 + ((k + j) % 3) * 4 }); }); put(0, r + 39, { fx: [[0x0F, SPEED]] }); });
sec('bateria (sample sem loop) em C-4, C-5, C-3', 12, r => { put(0, r, { note: C4, ins: iHit, vol: 0x7F }); put(0, r + 4, { note: N(5, 0), ins: iHit }); put(0, r + 8, { note: N(3, 0), ins: iHit }); });

const spec = {
  sysId: 0x87, chans: 8, system: 'SNES', hz: HZ, speed: SPEED, patLen: 64,
  names: Array.from({ length: 8 }, (_, i) => 'Canal ' + (i + 1)), shorts: Array.from({ length: 8 }, (_, i) => String(i + 1)),
  flags: 'antiClick=false\necho=false', ins, smp, cells, sections, title: 'Teste SNES (todos os efeitos)'
};
const out = process.argv[2] || 'teste-snes.fur';
fs.writeFileSync(out, M.build(spec));
fs.writeFileSync(out.replace(/\.fur$/, '') + '.json', JSON.stringify({ hz: HZ, speed: SPEED, rows: row, sections }, null, 1));
console.log('linhas', row, 'segundos', (row * SPEED / HZ).toFixed(1), 'seções', sections.length);
