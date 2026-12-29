/*
 * Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Licença GPL 3 com termos adicionais de crédito (seção 7): veja ADDITIONAL-TERMS.md no repositório.
 * GPL 3 license with additional attribution terms (section 7): see ADDITIONAL-TERMS.md in the repository.
 */
/* ===== VGM → Furnace (.fur) — Registro Gamer =====
   Converte o resultado de RGVGM.parse(buf, {events:true, pcm:true}) num módulo do Furnace,
   com os timbres exatos dos chips (instrumentos FM com os registradores originais,
   envelopes do PSG como macro de volume, samples do DAC do jeito que estão no VGM).
   Todos os chips do VGM: cada chip vira o sistema equivalente do Furnace; chips que o Furnace não tem
   viram samples num ES5506 de reserva.
   Gera o formato da versão 228 (abre no Furnace 0.6.8 e mais novos). */
;(function (root) {
  'use strict';

  // ---------- escritor binário ----------
  function Wr() { this.b = new Uint8Array(1 << 16); this.n = 0; }
  Wr.prototype.need = function (k) {
    if (this.n + k <= this.b.length) return;
    var nb = new Uint8Array(Math.max(this.b.length * 2, this.n + k + 1024)); nb.set(this.b.subarray(0, this.n)); this.b = nb;
  };
  Wr.prototype.c = function (v) { this.need(1); this.b[this.n++] = v & 255; };
  Wr.prototype.s = function (v) { this.c(v); this.c(v >> 8); };
  Wr.prototype.i = function (v) { this.c(v); this.c(v >> 8); this.c(v >> 16); this.c(v >>> 24); };
  Wr.prototype.f = function (v) { var a = new DataView(new ArrayBuffer(4)); a.setFloat32(0, v, true); for (var k = 0; k < 4; k++) this.c(a.getUint8(k)); };
  Wr.prototype.tag = function (t) { for (var k = 0; k < t.length; k++) this.c(t.charCodeAt(k)); };
  Wr.prototype.str = function (t) { // UTF-8 terminada em 0
    var u = unescape(encodeURIComponent(t || ''));
    for (var k = 0; k < u.length; k++) this.c(u.charCodeAt(k));
    this.c(0);
  };
  Wr.prototype.bytes = function (a) { this.need(a.length); this.b.set(a, this.n); this.n += a.length; };
  Wr.prototype.patchI = function (at, v) { var s = this.n; this.n = at; this.i(v); this.n = s; };
  Wr.prototype.out = function () { return this.b.slice(0, this.n); };
  // bloco "TAG" + tamanho (preenchido no fim)
  Wr.prototype.block = function (t) { this.tag(t); var at = this.n; this.i(0); return at; };
  Wr.prototype.end = function (at) { this.patchI(at, this.n - at - 4); };

  // ---------- conversões de volume ----------
  function dB(v) { return v > 0 ? -20 * Math.log(v) / Math.LN10 : 999; }
  function fmVol(v) { return Math.max(0, Math.min(127, 127 - Math.round(dB(v) / 0.75))); }
  function snVol(v) { return Math.max(0, Math.min(15, 15 - Math.round(dB(v) / 2))); }
  function midiOfHz(f) { return 69 + 12 * Math.log(f / 440) / Math.LN2; }

  // detune do hardware (0..7) → valor interno do Furnace (3 = sem detune)
  var DT = [3, 4, 5, 6, 3, 2, 1, 0];

  // ---------- famílias de canal (como cada tipo de canal do Furnace recebe notas, volume e instrumento) ----------
  // nOff: soma na nota MIDI para virar a nota do Furnace (0 = C-5); vmax/vol: coluna de volume; ins: tipo do instrumento
  function linV(m) { return function (v) { return Math.max(0, Math.min(m, Math.round(v * m))); }; }
  function dbV(m, step) { return function (v) { return Math.max(0, Math.min(m, m - Math.round(dB(v) / step))); }; }
  // (RG: OPL/OPLL: lowNote = deslize abaixo do MIDI 0 continua — ida e volta do OPL2 a 250 Hz, bateria descendo até o fim)
  var FAM = {
    fm:    { ins: 'fm', it: 1, nOff: 48, vmax: 127, vol: fmVol, pan: 'fm' },
    opm:   { ins: 'fm', it: 33, nOff: 48, vmax: 127, vol: fmVol, pan: 'fm' },
    opl:   { ins: 'opl', it: 14, nOff: 48, vmax: 63, vol: dbV(63, 0.75), pan: null, lowNote: 1 },
    opll:  { ins: 'opl', it: 13, nOff: 48, vmax: 15, vol: dbV(15, 3), pan: null, lowNote: 1 },
    // early: 0 — o Furnace atual escreve o SN no mesmo tique da nota e o leitor registra a nota na hora certa; adiantar um
    // quadro deixava todas as notas do PSG 1 tique antes (ida e volta do Mega Drive: 17 ms a 60 Hz, arpejo fora de fase a 250 Hz)
    sn:    { ins: 'psg', it: 0, nOff: 24, vmax: 15, vol: snVol, early: 0 },
    // early: 1 — o leitor só lê o AY/SSG no fim de cada quadro (a nota sai registrada 1 quadro depois): adianta um quadro
    ay:    { ins: 'psg', it: 6, nOff: 48, vmax: 15, vol: dbV(15, 1.5), early: 1 },
    ay8930:{ ins: 'psg', it: 7, nOff: 48, vmax: 31, vol: dbV(31, 0.75) },
    gb:    { ins: 'psg', it: 2, nOff: 48, vmax: 15, vol: linV(15) },
    gbW:   { ins: 'psg', it: 2, nOff: 60, vmax: 15, vol: linV(15) },
    nes:   { ins: 'psg', it: 34, nOff: 36, vmax: 15, vol: linV(15), nes: 1, early: 1 },
    nesT:  { ins: 'psg', it: 34, nOff: 48, vmax: 15, vol: linV(15), nes: 2, early: 1 },
    pce:   { ins: 'psg', it: 5, nOff: 36, vmax: 31, vol: dbV(31, 1.5) },
    scc:   { ins: 'psg', it: 18, nOff: 36, vmax: 15, vol: linV(15) },
    vsu:   { ins: 'psg', it: 16, nOff: 48, vmax: 15, vol: linV(15) },
    ws:    { ins: 'psg', it: 22, nOff: 36, vmax: 15, vol: linV(15) },
    saa:   { ins: 'psg', it: 9, nOff: 48, vmax: 15, vol: linV(15) },
    pokey: { ins: 'psg', it: 20, nOff: 48, vmax: 15, vol: linV(15) },
    // RG: chips dos formatos que o Tracker exporta (PRG, PV-1000, Enterprise, Supervision)
    vic:   { ins: 'psg', it: 10, nOff: 48, vmax: 15, vol: linV(15) },
    ted:   { ins: 'psg', it: 52, nOff: 48, vmax: 8, vol: linV(8) },
    pet:   { ins: 'psg', it: 11, nOff: 48, vmax: 1, vol: linV(1) },
    pv1000:{ ins: 'psg', it: 49, nOff: 48, vmax: 1, vol: linV(1) },
    dave:  { ins: 'psg', it: 58, nOff: 48, vmax: 63, vol: linV(63) },
    sv:    { ins: 'psg', it: 64, nOff: 48, vmax: 15, vol: linV(15) },
    x1:    { ins: 'psg', it: 25, nOff: 36, vmax: 15, vol: linV(15) },
    fds:   { ins: 'psg', it: 15, nOff: 36, vmax: 32, vol: linV(32) },
    mikey: { ins: 'psg', it: 23, nOff: 12, vmax: 127, vol: linV(127), lynx: 1 },
    vrc6:  { ins: 'psg', it: 12, nOff: 36, vmax: 15, vol: linV(15) },
    vrc6S: { ins: 'psg', it: 26, nOff: 36, vmax: 42, vol: linV(42) },
    n163:  { ins: 'psg', it: 17, nOff: 36, vmax: 15, vol: linV(15), n163: 1 },
    c64:   { ins: 'psg', it: 3, nOff: 48, vmax: 15, vol: function () { return -1; }, c64: 1 },   // C64: volume é do chip todo; o envelope vem do ADSR
    dac:   { ins: 'smp', it: 4, nOff: 48, vmax: 127, vol: fmVol },
    rhythm:{ ins: 'rhythm', it: 37, nOff: 48, vmax: 31, vol: dbV(31, 0.75), pan: 'fm' },   // pan liga/desliga por lado (08xy)
    oplDrum:  { ins: 'opl', it: 14, nOff: 48, vmax: 63, vol: dbV(63, 0.75), lowNote: 1 },
    opl3:  { ins: 'opl', it: 14, nOff: 48, vmax: 63, vol: dbV(63, 0.75), pan: 'fm', lowNote: 1 },
    oplDrum3: { ins: 'opl', it: 14, nOff: 48, vmax: 63, vol: dbV(63, 0.75), pan: 'fm', lowNote: 1 },
    opllDrum: { ins: 'opl', it: 13, nOff: 48, vmax: 15, vol: dbV(15, 3), lowNote: 1 }
  };
  // canais de sample: tipo de instrumento do chip, volume máximo e se o chip toca numa taxa fixa (o sample é refeito nessa taxa)
  function pcmFam(it, vmax, opt) { opt = opt || {}; return { ins: 'smp', it: it, nOff: opt.nOff || 48, vmax: vmax, vol: opt.noVol ? function () { return -1; } : opt.db ? dbV(vmax, opt.db) : linV(vmax), fixed: opt.fixed || 0, pan: opt.pan ? (opt.pan === 'lr' ? 'lr' : opt.pan === 'fm' ? 'fm' : 'pcm') : null, psx: !!opt.psx, raw20: !!opt.raw20, lowNote: !!opt.lowNote }; }
  // RG: DPCM do NES: o sample vai nos bytes originais e a nota é a taxa do chip (C-4 = taxa 0 ... D#5 = taxa F)
  FAM.nesD = pcmFam(4, 15); FAM.nesD.dpcm = 1;
  // canal 2 do WonderSwan: onda ou PCM (modo voz), conforme o timbre da nota
  FAM.ws2 = { ins: 'psg', it: 22, nOff: 36, vmax: 15, vol: linV(15), alt: pcmFam(4, 15, { nOff: 48 }) };

  // ---------- chips → sistemas do Furnace ----------
  // cada entrada devolve { id, n, name, ch: [{n: nome, s: curto, f: família}], at(label, ev) → índice do canal }
  function numOf(l) { var m = /(\d+)\s*$/.exec(l); return m ? +m[1] : 0; }
  function chans(list) { return list.map(function (x) { return { n: x[0], s: x[1], f: x[2] }; }); }
  function seq(n, name, short, f) { var a = []; for (var i = 1; i <= n; i++) a.push([name + ' ' + i, short + i, f]); return a; }
  // canal 3 estendido (modo especial do FM 3): um canal por operador
  var EXT3OPS = [1, 2, 3, 4].map(function (k) { return ['FM 3 OP' + k, 'O' + k, 'fm']; });
  var DRUM_OPL = { 36: 0, 35: 0, 38: 1, 40: 1, 45: 2, 47: 2, 48: 2, 50: 2, 41: 2, 43: 2, 49: 3, 51: 3, 57: 3, 42: 4, 44: 4, 46: 4, 37: 1, 39: 1 };
  // YM2612 do Mega Drive, comum ou com os 4 canais de PCM do XGM (0xfa/0xfb: sistemas do nosso Furnace)
  function ehMD(id) { return id === 0x83 || id === 0xa0 || id === 0xfa || id === 0xfb; }
  function SYSDEF(base, labels, res) {
    var has = function (re) { return labels.some(function (l) { return re.test(l); }); };
    // RG: relógio do chip quando é diferente do padrão do Furnace (PC-88/98 usam 3,9936 MHz, arcades 4 MHz...): sem isso
    // a altura e os envelopes saíam no relógio errado e as notas ficavam 2-3 cents fora (ida e volta do Ys II do PC-88)
    var ckOf = function (key) { return res && res.clocks && res.clocks[key] ? res.clocks[key] : 0; };
    var ckFlag = function (key, def) { var c = ckOf(key); return c && Math.abs(c - def) > 2 ? 'customClock=' + Math.round(c) : ''; };
    var ckVal = function (key, def) { var c = ckOf(key); return c && Math.abs(c - def) > 2 ? Math.round(c) : def; };
    // Mega Drive europeu (PAL): os dois chips andam 0,9% mais devagar (16 cents)
    var pal = Math.abs(ckOf('ym2612') - 7600489) < 1500, mdPal = pal ? 'clockSel=1' : '', palFm = pal ? { ck: 7600489, fb: 9437184, pre: 144 } : undefined, snPal = pal && Math.abs(ckOf('sn') - 3546893) < 1500 ? 'clockSel=1' : '';
    switch (base) {
      // RG: canal 3 em modo especial (cada operador com a sua altura): sistema "Extended Channel 3" do Furnace, como o YM2203
      case 'YM2612':
        if (res && res.xgm4) {   // XGM: FM 1 a 6 e cada canal de PCM do driver na sua coluna
          var x3 = !!(res.ext3 && res.ext3.ym2612), xP = x3 ? 9 : 6, P4 = seq(4, 'PCM', 'P', 'dac');
          return { id: x3 ? 0xfb : 0xfa, name: 'YM2612 (XGM)', ext3: x3, fm: palFm, flags: [mdPal, res.xgm4.v2 ? 'xgm2=true' : ''].filter(Boolean).join('\n'),
            ch: chans(x3 ? seq(2, 'FM', 'F', 'fm').concat(EXT3OPS, [['FM 4', 'F4', 'fm'], ['FM 5', 'F5', 'fm'], ['FM 6', 'F6', 'fm']], P4, [['CSM', 'CSM', 'fm']]) : seq(6, 'FM', 'F', 'fm').concat(P4)),
            at: function (l, e) { var nn = numOf(l); if (/CSM/.test(l)) return x3 ? 13 : null; if (/PCM/.test(l)) return xP + nn - 1; if (/DAC/.test(l)) return null; return !x3 || nn <= 2 ? nn - 1 : nn === 3 ? 2 + (e && e.sub != null ? e.sub : 0) : nn + 2; } };
        }
        if (res && res.ext3 && res.ext3.ym2612) return { id: 0xa0, name: 'YM2612', ext3: true, fm: palFm,
          flags: mdPal, ch: chans(seq(2, 'FM', 'F', 'fm').concat(EXT3OPS, [['FM 4', 'F4', 'fm'], ['FM 5', 'F5', 'fm'], ['FM 6', 'F6', 'fm']])),
          at: function (l, e) { if (/DAC/.test(l)) return 8; var nn = numOf(l); return nn === 3 ? 2 + (e && e.sub != null ? e.sub : 0) : nn <= 2 ? nn - 1 : nn + 2; }, dac: 8 };
        return { id: 0x83, name: 'YM2612', flags: mdPal, fm: palFm, ch: chans(seq(6, 'FM', 'F', 'fm')), at: function (l) { return /DAC/.test(l) ? 5 : numOf(l) - 1; }, dac: 5 };
      case 'SN76489': return { id: 0x03, name: 'SN76489', flags: snPal, ch: chans(seq(3, 'PSG', 'S', 'sn').concat([[tr('Ruído', 'Noise'), 'NO', 'sn']])), at: function (l) { return /Ruído/.test(l) ? 3 : numOf(l) - 1; } };
      case 'YM2151': {
        // RG: relógio do chip (os arcades da Sega usam 4 MHz): o Furnace usa 3,58 MHz se não disser, e os envelopes, o LFO e o
        // DT1 andam no ritmo do relógio (Golden Axe: modulação 10% mais lenta, timbre dos canais 1 e 5 diferente)
        var oc = res && res.clocks && res.clocks.ym2151, ofl = '';
        if (oc && Math.abs(oc - 3579545) > 3579545 * 0.002) ofl = Math.abs(oc - 4000000) < 8000 ? 'clockSel=2' : Math.abs(oc - 3546895) < 7000 ? 'clockSel=1' : 'customClock=' + Math.round(oc);
        return { id: 0x82, name: 'YM2151', flags: ofl, ch: chans(seq(8, 'FM', 'F', 'opm')), at: function (l) { return numOf(l) - 1; } };
      }
      // RG: canal 3 em modo especial (cada operador com a sua altura: Hang-On toca acordes de 4 notas no FM 3):
      // sistema "Extended Channel 3" do Furnace, com o FM 3 em 4 canais de operador (antes ficava só a 1ª voz e o timbre mudava)
      case 'YM2203': if (res && res.ext3 && res.ext3.ym2203) return { id: 0xb6, name: 'YM2203', ext3: true, flags: ckFlag('ym2203', 3579545), ayR: ckVal('ym2203', 3579545) / 16, fm: { ck: ckVal('ym2203', 3579545), fb: 4720270, pre: 72 },
          ch: chans(seq(2, 'FM', 'F', 'fm').concat(EXT3OPS, seq(3, 'SSG', 'S', 'ay'))),
          at: function (l, e) { var m = /SSG ([ABC])/.exec(l); if (m) return 6 + 'ABC'.indexOf(m[1]); var nn = numOf(l); return nn === 3 ? 2 + (e && e.sub != null ? e.sub : 0) : nn - 1; } };
        return { id: 0x8d, name: 'YM2203', flags: ckFlag('ym2203', 3579545), ayR: ckVal('ym2203', 3579545) / 16, fm: { ck: ckVal('ym2203', 3579545), fb: 4720270, pre: 72 }, ch: chans(seq(3, 'FM', 'F', 'fm').concat(seq(3, 'SSG', 'S', 'ay'))),
        at: function (l) { var m = /SSG ([ABC])/.exec(l); return m ? 3 + 'ABC'.indexOf(m[1]) : numOf(l) - 1; } };
      case 'YM2608':
        if (res && res.ext3 && res.ext3.ym2608) return { id: 0xb7, ext3: true, name: 'YM2608', flags: ckFlag('ym2608', 8000000), ayR: ckVal('ym2608', 8000000) / 32, fm: { ck: ckVal('ym2608', 8000000), fb: 9437184, pre: 144 }, ch: chans(seq(2, 'FM', 'F', 'fm').concat(EXT3OPS, [['FM 4', 'F4', 'fm'], ['FM 5', 'F5', 'fm'], ['FM 6', 'F6', 'fm']], seq(3, 'SSG', 'S', 'ay'),
          [['Kick', 'BD', 'rhythm'], ['Snare', 'SD', 'rhythm'], ['Top', 'TP', 'rhythm'], ['HiHat', 'HH', 'rhythm'], ['Tom', 'TM', 'rhythm'], ['Rim', 'RM', 'rhythm'], ['ADPCM-B', 'PB', pcmFam(38, 255, { pan: 'fm' })]])),
        at: function (l, e) {
          var m = /SSG ([ABC])/.exec(l); if (m) return 9 + 'ABC'.indexOf(m[1]);
          if (/ADPCM-B/.test(l)) return 18;
          var r = ['Bumbo', 'Caixa', 'Prato', 'Chimbal', 'Tom', 'Aro'].findIndex(function (x) { return l.indexOf('· ' + x) >= 0 || l === 'Bateria · ' + x; }); if (r >= 0) return 12 + r;
          var nn = numOf(l); return nn === 3 ? 2 + (e && e.sub != null ? e.sub : 0) : nn <= 2 ? nn - 1 : nn + 2;
        } };
        return { id: 0x8e, name: 'YM2608', flags: ckFlag('ym2608', 8000000), ayR: ckVal('ym2608', 8000000) / 32, fm: { ck: ckVal('ym2608', 8000000), fb: 9437184, pre: 144 }, ch: chans(seq(6, 'FM', 'F', 'fm').concat(seq(3, 'SSG', 'S', 'ay'),
          [['Kick', 'BD', 'rhythm'], ['Snare', 'SD', 'rhythm'], ['Top', 'TP', 'rhythm'], ['HiHat', 'HH', 'rhythm'], ['Tom', 'TM', 'rhythm'], ['Rim', 'RM', 'rhythm'], ['ADPCM-B', 'PB', pcmFam(38, 255, { pan: 'fm' })]])),
        at: function (l) {
          var m = /SSG ([ABC])/.exec(l); if (m) return 6 + 'ABC'.indexOf(m[1]);
          if (/ADPCM-B/.test(l)) return 15;
          var r = ['Bumbo', 'Caixa', 'Prato', 'Chimbal', 'Tom', 'Aro'].findIndex(function (x) { return l.indexOf('· ' + x) >= 0 || l === 'Bateria · ' + x; }); if (r >= 0) return 9 + r;
          return numOf(l) - 1;
        } };
      case 'YM2610': {
        var B = has(/FM [14]$/);   // YM2610B usa os 6 canais FM
var E3 = !!(res && res.ext3 && res.ext3.ym2610);
                if (B && E3) return { id: 0xde, name: 'YM2610B', ext3: true, flags: ckFlag('ym2610', 8000000), ayR: ckVal('ym2610', 8000000) / 32, fm: { ck: ckVal('ym2610', 8000000), fb: 9437184, pre: 144 }, ch: chans(seq(2, 'FM', 'F', 'fm').concat(EXT3OPS, [['FM 4', 'F4', 'fm'], ['FM 5', 'F5', 'fm'], ['FM 6', 'F6', 'fm']], seq(3, 'SSG', 'S', 'ay'), seq(6, 'ADPCM-A', 'PA', pcmFam(37, 31, { fixed: 18518, db: 0.75, pan: 'fm' })), [['ADPCM-B', 'PB', pcmFam(38, 255, { pan: 'fm' })]])),
          at: function (l, e) { var m = /SSG ([ABC])/.exec(l); if (m) return 9 + 'ABC'.indexOf(m[1]); if (/ADPCM-A/.test(l)) return 11 + numOf(l); if (/ADPCM-B/.test(l)) return 18; var nn = numOf(l); return nn === 3 ? 2 + (e && e.sub != null ? e.sub : 0) : nn <= 2 ? nn - 1 : nn + 2; } };
        if (B) return { id: 0x9e, name: 'YM2610B', flags: ckFlag('ym2610', 8000000), ayR: ckVal('ym2610', 8000000) / 32, fm: { ck: ckVal('ym2610', 8000000), fb: 9437184, pre: 144 }, ch: chans(seq(6, 'FM', 'F', 'fm').concat(seq(3, 'SSG', 'S', 'ay'), seq(6, 'ADPCM-A', 'PA', pcmFam(37, 31, { fixed: 18518, db: 0.75, pan: 'fm' })), [['ADPCM-B', 'PB', pcmFam(38, 255, { pan: 'fm' })]])),
          at: function (l) { var m = /SSG ([ABC])/.exec(l); if (m) return 6 + 'ABC'.indexOf(m[1]); if (/ADPCM-A/.test(l)) return 8 + numOf(l); if (/ADPCM-B/.test(l)) return 15; return numOf(l) - 1; } };
        if (E3) return { id: 0xa6, name: 'YM2610', ext3: true, flags: ckFlag('ym2610', 8000000), ayR: ckVal('ym2610', 8000000) / 32, fm: { ck: ckVal('ym2610', 8000000), fb: 9437184, pre: 144 }, ch: chans([['FM 2', 'F2', 'fm']].concat(EXT3OPS, [['FM 5', 'F5', 'fm'], ['FM 6', 'F6', 'fm']],seq(3, 'SSG', 'S', 'ay'), seq(6, 'ADPCM-A', 'PA', pcmFam(37, 31, { fixed: 18518, db: 0.75, pan: 'fm' })), [['ADPCM-B', 'PB', pcmFam(38, 255, { pan: 'fm' })]])),
          at: function (l, e) { var m = /SSG ([ABC])/.exec(l); if (m) return 7 + 'ABC'.indexOf(m[1]); if (/ADPCM-A/.test(l)) return 9 + numOf(l); if (/ADPCM-B/.test(l)) return 16; var nn = numOf(l); return nn === 3 ? 1 + (e && e.sub != null ? e.sub : 0) : { 2: 0, 5: 5, 6: 6 }[nn]; } };
        return { id: 0xa5, name: 'YM2610', flags: ckFlag('ym2610', 8000000), ayR: ckVal('ym2610', 8000000) / 32, fm: { ck: ckVal('ym2610', 8000000), fb: 9437184, pre: 144 }, ch: chans(seq(4, 'FM', 'F', 'fm').concat(seq(3, 'SSG', 'S', 'ay'), seq(6, 'ADPCM-A', 'PA', pcmFam(37, 31, { fixed: 18518, db: 0.75, pan: 'fm' })), [['ADPCM-B', 'PB', pcmFam(38, 255, { pan: 'fm' })]])),
          at: function (l) { var m = /SSG ([ABC])/.exec(l); if (m) return 4 + 'ABC'.indexOf(m[1]); if (/ADPCM-A/.test(l)) return 6 + numOf(l); if (/ADPCM-B/.test(l)) return 13; return { 2: 0, 3: 1, 5: 2, 6: 3 }[numOf(l)]; } };
      }
      case 'YM2413': case 'YM3526': case 'YM3812': case 'Y8950': case 'YMF262': {
        var dr = has(/Bateria/), opll = base === 'YM2413', o3 = base === 'YMF262', n = o3 ? 18 : 9, f = opll ? 'opll' : o3 ? 'opl3' : 'opl', fd = opll ? 'opllDrum' : o3 ? 'oplDrum3' : 'oplDrum';
        var id = { YM2413: [0x89, 0xa7], YM3526: [0x8f, 0xa2], YM3812: [0x90, 0xa3], Y8950: [0xb2, 0xb3], YMF262: [0x91, 0xa4] }[base][dr ? 1 : 0];
        // RG: OPL3 no Furnace: canais na ordem dos pares de 4 operadores (1, 4, 2, 5, 3, 6 de cada metade do chip), depois
        // 7-9 da 2ª metade e por fim 7-9 da 1ª (que viram a bateria); a bateria fica nos 5 últimos (antes ia no meio)
        var FUR3 = [0, 2, 4, 1, 3, 5, 15, 16, 17, 6, 8, 10, 7, 9, 11, 12, 13, 14];
        var nm = n - (dr ? 3 : 0), list = seq(nm, 'FM', 'F', f);
        if (o3) list = seq(nm, 'FM', 'F', f).map(function (x, i) { return [i < 12 && !(i & 1) ? '4OP ' + (i + 1) : 'FM ' + (i + 1), '' + (i + 1), f]; });
        if (dr) list = list.concat(opll ? [['Kick', 'BD', fd], ['Snare', 'SD', fd], ['Tom', 'TM', fd], ['Top', 'TP', fd], ['HiHat', 'HH', fd]]
          : [['Kick/FM ' + (nm + 1), 'BD', fd], ['Snare', 'SD', fd], ['Tom', 'TM', fd], ['Top', 'TP', fd], ['HiHat', 'HH', fd]]);
        if (base === 'Y8950') list.push(['ADPCM', 'P', pcmFam(38, 255)]);
        var drum0 = nm, DRK = { BD: 0, SD: 1, TOM: 2, TC: 3, HH: 4 };
        // RG: relógio do chip (customClock) e a conta de altura do Furnace (tabela + F-num/bloco), para a nota e o E5 darem
        // o F-num original exato (o OPLL só tem 9 bits: antes ficava até 8 cents fora)
        var okey = { YM2413: 'ym2413', YM3526: 'ym3526', YM3812: 'ym3812', Y8950: 'y8950', YMF262: 'ymf262' }[base], odef = o3 ? 14318180 : 3579545, ock = ckVal(okey, odef);
        var oinf = opll ? { ck: ock, div: 1180068, max: 0xffff, cnum: 343, fmax: 0x1ff, want: 524288 * 72 / ock } : { ck: ock, div: o3 ? 32768 * 288 : 32768 * 72, max: 0x1ffff, cnum: 686, fmax: 0x3ff, want: 1048576 * (o3 ? 288 : 72) / ock };
        return { id: id, name: base + (dr ? ' ' + tr('com bateria', 'with drums') : ''), flags: ckFlag(okey, odef), opl: oinf, ch: chans(list),
          at: function (l, e) {
            if (/ADPCM/.test(l)) return list.length - 1;
            var md = /Bateria (BD|SD|TOM|TC|HH)/.exec(l);
            if (md) return dr ? drum0 + DRK[md[1]] : null;
            if (/Bateria/.test(l)) { var k = e && e.noise ? DRUM_OPL[e.noise.d] : null; return drum0 + (k == null ? 0 : k); }
            // (canais 7-9 com o modo ritmo desligado, 1800: no Furnace são os 3 primeiros da bateria)
            var c = numOf(l) - 1;
            return o3 ? FUR3[c] : c;
          } };
      }
      case 'YMF278B': return { id: 0xae, name: 'YMF278B (OPL4)', ch: chans(seq(18, 'FM', 'F', 'opl').concat(seq(24, 'PCM', 'P', pcmFam(28, 127, { pan: 1 })))),
        at: function (l) { return /PCM/.test(l) ? 17 + numOf(l) : numOf(l) - 1; } };
      case 'AY-3-8910': return { id: 0x80, name: 'AY-3-8910', flags: ckFlag('ay', 1789772.5), ayR: ckVal('ay', 1789772.5) / 8, ch: chans(seq(3, 'PSG', 'S', 'ay')), at: function (l) { var m = /SSG ([ABC])/.exec(l); return m ? 'ABC'.indexOf(m[1]) : null; } };
      case 'AY8930': return { id: 0x9a, name: 'AY8930', ch: chans(seq(3, 'PSG', 'S', 'ay8930')), at: function (l) { var m = /SSG ([ABC])/.exec(l); return m ? 'ABC'.indexOf(m[1]) : null; } };
      case 'Game Boy': return { id: 0x04, name: 'Game Boy', ch: chans([['Pulse 1', 'S1', 'gb'], ['Pulse 2', 'S2', 'gb'], ['Wave', 'WA', 'gbW'], ['Noise', 'NO', 'gb']]),
        at: function (l) { return /Ruído/.test(l) ? 3 : /Onda/.test(l) ? 2 : numOf(l) - 1; } };
      case 'NES APU': return { id: 0x06, name: 'NES', ch: chans([['Pulse 1', 'S1', 'nes'], ['Pulse 2', 'S2', 'nes'], ['Triangle', 'TR', 'nesT'], ['Noise', 'NO', 'nes'], ['DPCM', 'DMC', 'nesD']]), flags: Math.abs(ckOf('nes') - 1662607) < 5000 ? 'clockSel=1' : '',
        at: function (l) { return /DPCM/.test(l) ? 4 : /Ruído/.test(l) ? 3 : /Tri/.test(l) ? 2 : numOf(l) - 1; } };
      case 'VRC6': return { id: 0x88, name: 'VRC6', ch: chans([['Pulse 1', 'V1', 'vrc6'], ['Pulse 2', 'V2', 'vrc6'], ['Saw', 'VS', 'vrc6S']]), at: function (l) { return /Serra/.test(l) ? 2 : numOf(l) - 1; } };
      case 'N163': {
        // canais do N163: o Furnace numera a partir do último registrador (canal 8 do chip = 1º do Furnace)
        var nch = 1; (res.timbres || []).forEach(function (t) { if (t.chip === 'N163' && t.np) nch = Math.max(nch, t.np.nch || 1); });
        labels.forEach(function (l) { var k = numOf(l); if (k) nch = Math.max(nch, 9 - k); });
        return { id: 0x8c, name: 'Namco 163', flags: 'channels=' + (nch - 1), ch: chans(seq(8, 'Channel', 'N', 'n163')), at: function (l) { return 8 - numOf(l); } };
      }
      case 'VRC7': return { id: 0x9d, name: 'VRC7', ch: chans(seq(6, 'FM', 'F', 'opll')), at: function (l) { return numOf(l) - 1; } };
      case 'MMC5': return { id: 0x8b, name: 'MMC5', ch: chans([['Pulse 1', 'S1', 'nes'], ['Pulse 2', 'S2', 'nes'], ['PCM', 'PCM', pcmFam(4, 255)]]), at: function (l) { return /Pulso/.test(l) ? numOf(l) - 1 : null; } };
      case 'SID': { var m85 = /8580/.test((res.info && res.info.system) || ''); return { id: m85 ? 0x07 : 0x47, name: 'C64 (' + (m85 ? '8580' : '6581') + ')', ch: chans(seq(3, 'Channel', 'C', 'c64')), at: function (l) { return numOf(l) - 1; } }; }
      // SNES: volume na escala do próprio chip (0-127 = registrador da voz) e pan exato esquerda/direita (81xx/82xx):
      // o SPC exportado sai com os mesmos valores do original (antes: escala 74 e pan de 16 passos; voz com 3/17 saía 2/8)
      case 'S-DSP': return { id: 0x87, name: 'SNES', ch: chans(seq(8, 'Channel', 'C', pcmFam(29, 127, { pan: 'lr' }))), at: function (l) { return numOf(l) - 1; } };
      // Nintendo DS e GBA têm sistemas próprios no Furnace: o arquivo fica no console de origem (não no ES5506 de reserva)
      case 'NDS': return { id: 0xd6, name: 'Nintendo DS', ch: chans(seq(16, 'Channel', 'C', pcmFam(59, 127, { pan: 1 }))), at: function (l) { return numOf(l) - 1; } };
      case 'Paula': return { id: 0x81, name: 'Amiga', ch: chans(seq(4, 'Channel', 'C', pcmFam(4, 64))), at: function (l) { return numOf(l) - 1; } };
      case 'GBA': { var gn = 1; labels.forEach(function (l) { gn = Math.max(gn, numOf(l)); }); return { id: 0xd8, name: 'GBA MinMod', flags: 'channels=' + gn, ch: chans(seq(16, 'Channel', 'C', pcmFam(61, 255, { pan: 1 }))), at: function (l) { return numOf(l) - 1; } }; }
      // PlayStation: sistema próprio do Tracker do blog (ID 0x52, não existe no Furnace oficial)
      // Saturn: sistema próprio do Tracker do blog (ID 0x53): volume = 255 - TL (0,375 dB por passo); panorama pelo efeito 22xx
      case 'SCSP': return { id: 0x53, name: 'Sega Saturn SCSP', ch: chans(seq(32, 'Slot', 'S', pcmFam(4, 255, { db: 0.375, lowNote: 1 }))), at: function (l) { return numOf(l) - 1; } };
      case 'AICA': return { id: 0x54, name: 'Sega Dreamcast AICA', ch: chans(seq(64, 'Channel', 'C', pcmFam(4, 255, { db: 0.375, lowNote: 1 }))), at: function (l) { return numOf(l) - 1; } };
      case 'SPU': return { id: 0x52, name: 'Sony PlayStation SPU', ch: chans(seq(24, 'Voice', 'V', pcmFam(4, 127, { pan: 'lr', psx: 1 }))), at: function (l) { return numOf(l) - 1; } };
      case 'NES FDS': return { id: 0x8a, name: 'FDS', ch: chans([['FDS', 'FDS', 'fds']]), at: function () { return 0; } };
      case 'HuC6280': return { id: 0x05, name: 'PC Engine', ch: chans(seq(6, 'Channel', 'C', 'pce')), at: function (l) { return numOf(l) - 1; } };
      case 'K051649': case 'K052539': return { id: base === 'K052539' ? 0xb4 : 0xa1, name: base === 'K052539' ? 'SCC+' : 'SCC', ch: chans(seq(5, 'Channel', 'C', 'scc')), at: function (l) { return numOf(l) - 1; } };
      case 'VSU': return { id: 0x9c, name: 'Virtual Boy', ch: chans(seq(5, 'Channel', 'C', 'vsu').concat([['Noise', 'NO', 'vsu']])), at: function (l) { return /Ruído/.test(l) ? 5 : numOf(l) - 1; } };
      case 'WonderSwan': return { id: 0x96, name: 'WonderSwan', ch: chans([['Wave', 'W1', 'ws'], ['Wave/PCM', 'W2', 'ws2'], ['Wave/Sweep', 'W3', 'ws'], ['Wave/Noise', 'W4', 'ws']]),
        at: function (l) { return /PCM/.test(l) ? 1 : numOf(l) - 1; } };   // o PCM do WonderSwan toca no canal 2 (modo voz)
      case 'Mikey': return { id: 0xa8, name: 'Atari Lynx', ch: chans(seq(4, 'Channel', 'C', 'mikey')), at: function (l) { return numOf(l) - 1; } };
      case 'OKIM6258': {
        // MSM6258 do Furnace: taxa = clock / 512 (4 MHz → 7812 Hz; 8 MHz → 15625 Hz, a do X68000); acima de 16 kHz fica no ES5506
        var mr = 0; (res.timbres || []).forEach(function (t) { if (t.chip === 'OKIM6258' && t.type === 'pcm') mr = Math.max(mr, t.rate || 0); });
        var opt = [[0, 7812.5], [1, 8000], [2, 15625], [3, 16000]].filter(function (o) { return o[1] >= mr * 0.98; })[0];
        if (!opt) return null;
        // RG: os bytes ADPCM vão como estão (taxa pelo 20xx/21xx e o relógio do arquivo); pan 08xy
        return { id: 0xab, name: 'MSM6258', flags: ckOf('okim6258') ? ckFlag('okim6258', 4000000) : 'clockSel=' + opt[0], ch: chans([['ADPCM', 'A', pcmFam(35, 0, { fixed: opt[1], noVol: 1, pan: 'fm' })]]), at: function () { return 0; } };
      }
      case '32X PWM': return { id: 0xc0, name: 'PCM DAC (32X PWM)', ch: chans([['PWM', 'PWM', pcmFam(4, 255)]]), at: function () { return 0; } };
      // o SAA1099 atual do Furnace (o do SAM Coupé): 3 PSG + timer, 3 PSG + timer (os timers são do Furnace, não vêm do arquivo)
      case 'SAA1099': return { id: 0xe9, name: 'SAA1099', ch: chans(seq(3, 'PSG', 'S', 'saa').concat([['Timer 1', 'T1', 'saa'], ['PSG 4', 'S4', 'saa'], ['PSG 5', 'S5', 'saa'], ['PSG 6', 'S6', 'saa'], ['Timer 2', 'T2', 'saa']])), at: function (l) { var tm = /Timer\s*(\d)/.exec(l); if (tm) return tm[1] === '1' ? 3 : 7; var n = numOf(l) - 1; return n < 3 ? n : n + 1; } };
      case 'Pokey': return { id: 0x94, name: 'POKEY', ch: chans(seq(4, 'Channel', 'C', 'pokey')), at: function (l) { return numOf(l) - 1; } };
      // RG: os chips dos formatos que o Tracker exporta (voltam para o mesmo sistema do Furnace)
      case 'VIC-20': return { id: 0x85, name: 'Commodore VIC-20', ch: chans([['Low', 'LO', 'vic'], ['Mid', 'MID', 'vic'], ['High', 'HI', 'vic'], ['Noise', 'NO', 'vic']]), at: function (l) { return numOf(l) - 1; } };
      case 'TED': return { id: 0xcd, name: 'MOS Technology TED', ch: chans(seq(2, 'Channel', 'C', 'ted')), at: function (l) { return numOf(l) - 1; } };
      case 'PET': return { id: 0x86, name: 'Commodore PET', ch: chans([['Wave', 'PET', 'pet']]), at: function () { return 0; } };
      case 'PV-1000': return { id: 0xcb, name: 'Casio PV-1000', ch: chans(seq(3, 'Square', 'S', 'pv1000')), at: function (l) { return numOf(l) - 1; } };
      case 'DAVE': return { id: 0xd5, name: 'Dave', ch: chans(seq(3, 'Channel', 'CH', 'dave').concat([['Noise', 'NO', 'dave'], ['DAC Left', 'L', pcmFam(4, 63)], ['DAC Right', 'R', pcmFam(4, 63)]])), at: function (l) { return numOf(l) - 1; } };
      case 'Supervision': return { id: 0xe3, name: 'Watara Supervision', ch: chans([['Pulse 1', 'S1', 'sv'], ['Pulse 2', 'S2', 'sv'], ['PCM', 'PCM', pcmFam(64, 15)], ['Noise', 'NO', 'sv']]), at: function (l) { if (/PCM/.test(l)) return 2; var k = numOf(l); return k === 3 ? 3 : k - 1; } };
      case 'X1-010': return { id: 0xb0, name: 'X1-010', ch: chans(seq(16, 'Channel', 'C', 'x1')), at: function (l) { return numOf(l) - 1; } };
      // RG: relógio do SegaPCM (Hang-On usa 8 MHz; o Furnace parte de 4 MHz e o delta cru tocava uma oitava abaixo)
      case 'SegaPCM': return { id: 0x9b, name: 'SegaPCM', flags: res && res.spcmClock && Math.abs(res.spcmClock - 4000000) > 2 ? (Math.abs(res.spcmClock - 32215900 / 8) < 3 ? 'clockSel=1' : 'customClock=' + Math.round(res.spcmClock)) : '', ch: chans(seq(16, 'PCM', 'P', pcmFam(39, 127, { pan: 'lr', raw20: true }))), at: function (l) { return numOf(l) - 1; } };
      // RG: relógio do chip (a taxa sai dele; os bytes ADPCM vão como estão)
      case 'OKIM6295': return { id: 0xaa, name: 'MSM6295', flags: ckFlag('okim6295', 1000000), ch: chans(seq(4, 'ADPCM', 'A', pcmFam(36, 8, { fixed: 8000, db: 3 }))), at: function (l) { return numOf(l) - 1; } };
      case 'K053260': return { id: 0xcc, name: 'K053260', ch: chans(seq(4, 'PCM', 'P', pcmFam(50, 127, { pan: 1 }))), at: function (l) { return numOf(l) - 1; } };
      case 'RF5C68': case 'RF5C164': return { id: 0x95, name: 'RF5C68', ch: chans(seq(8, 'PCM', 'P', pcmFam(42, 255, { pan: 1 }))), at: function (l) { return numOf(l) - 1; } };
      case 'C140': return { id: 0xce, name: 'C140', ch: chans(seq(24, 'PCM', 'P', pcmFam(53, 255, { pan: 1 }))), at: function (l) { return numOf(l) - 1; } };
      case 'C219': return { id: 0xcf, name: 'C219', ch: chans(seq(16, 'PCM', 'P', pcmFam(54, 255, { pan: 1 }))), at: function (l) { return numOf(l) - 1; } };
      case 'QSound': return { id: 0xe0, name: 'QSound', ch: chans(seq(16, 'PCM', 'P', pcmFam(40, 255, { pan: 1 })).concat(seq(3, 'ADPCM', 'A', pcmFam(40, 255)))), at: function (l) { return numOf(l) - 1; } };
      case 'YMZ280B': return { id: 0xb8, name: 'YMZ280B', ch: chans(seq(8, 'PCM', 'P', pcmFam(41, 255, { pan: 1 }))), at: function (l) { return numOf(l) - 1; } };
      case 'GA20': return { id: 0xc7, name: 'GA20', ch: chans(seq(4, 'PCM', 'P', pcmFam(46, 255))), at: function (l) { return numOf(l) - 1; } };
      case 'MultiPCM': return { id: 0x92, name: 'MultiPCM', ch: chans(seq(28, 'PCM', 'P', pcmFam(28, 127, { pan: 1 }))), at: function (l) { return numOf(l) - 1; } };
      case 'ES5506': case 'ES5505': return { id: 0xb1, name: 'ES5506', ch: chans(seq(32, 'PCM', 'P', pcmFam(27, 255, { pan: 1 }))), at: function (l) { return numOf(l) - 1; } };
    }
    return null;   // sem sistema equivalente no Furnace: vai para os canais de sample de reserva (ES5506)
  }
  var FALLBACK_FAM = pcmFam(27, 255, { pan: 1, db: 0.376 });   // ES5506: volume em escala logarítmica (~0,38 dB por passo)
  // ---------- volume de cada chip, como no libvgm (o player de referência do VGM) ----------
  // CHIP_P: quanto o Furnace precisa de ganho para um chip soar como no libvgm (medido tocando cada chip sozinho nos dois);
  // o libvgm ainda pesa cada chip (tabela de volumes) e normaliza o conjunto em potências de 2 — o conversor refaz essa conta
  // (2026-12-08: remedido com os núcleos do libvgm no Furnace — YM2151 MAME, YM2612 GPGX — e cada parte tocando sozinha
  // nos dois lados: YM2151, SegaPCM, OKIM6295, AY e OPN acertados; o YM2612 e o SN76489 já batiam)
  var CHIP_P = { YM2612: 0.68, SN76489: 0.37, YM2151: 1.36, OKIM6295: 1.78, HuC6280: 1.09, 'Game Boy': 1.45, K053260: 1.67, YM3812: 3.7, YM3526: 3.7, Y8950: 3.7,
    YMF262: 1.09, YM2413: 0.44, 'NES APU': 1.49, 'NES FDS': 1.49, QSound: 0.27, 'AY-3-8910': 2.14, AY8930: 2.14, SegaPCM: 2.09, YM2203: 1.37, YM2608: 1.39, YM2610: 1.38,
    '32X PWM': 0.89, YMZ280B: 1.66, K051649: 1.14, K052539: 1.14, GA20: 1.78, 'X1-010': 0.89, Pokey: 1.72, C140: 0.45, C219: 0.45, OKIM6258: 1.36,
    WonderSwan: 2.08, VSU: 3.57, RF5C68: 0.66, RF5C164: 0.66, YMF278B: 0.65, NDS: 2.25, GBA: 3.5, SPU: 1.0, Paula: 1.7, 'S-DSP': 1.77, reserva: 0.56 };
  var HDR_IDX = { SN76489: 0, YM2413: 1, YM2612: 2, YM2151: 3, SegaPCM: 4, RF5C68: 5, YM2203: 6, YM2608: 7, YM2610: 8, YM3812: 9, YM3526: 10, Y8950: 11, YMF262: 12,
    YMF278B: 13, YMF271: 14, YMZ280B: 15, RF5C164: 16, '32X PWM': 17, 'AY-3-8910': 18, AY8930: 18, 'Game Boy': 19, 'NES APU': 20, 'NES FDS': 20, MultiPCM: 21,
    uPD7759: 22, OKIM6258: 23, OKIM6295: 24, K051649: 25, K052539: 25, K054539: 26, HuC6280: 27, C140: 28, C219: 28, K053260: 29, Pokey: 30, QSound: 31,
    SCSP: 32, WonderSwan: 33, VSU: 34, SAA1099: 35, ES5503: 36, ES5506: 37, ES5505: 37, 'X1-010': 38, C352: 39, GA20: 40, Mikey: 41 };
  var LV_CV = [0x80, 0x200, 0x100, 0x100, 0x180, 0xB0, 0x100, 0x80, 0x80, 0x100, 0x100, 0x100, 0x100, 0x100, 0x100, 0x98, 0x80, 0xE0, 0x100, 0xC0, 0x100, 0x40, 0x11E, 0x1C0,
    0x100, 0xA0, 0x100, 0x100, 0x100, 0x100, 0x100, 0x100, 0x20, 0x100, 0x100, 0x100, 0x40, 0x20, 0x100, 0x40, 0x280, 0x100];
  var LV_PB = [0x100, 0x80, 0x100, 0x100, 0x100, 0x100, 0x100, 0x100, 0x100, 0x200, 0x200, 0x200, 0x200, 0x100, 0x100, 0x1AF, 0x200, 0x100, 0x200, 0x400, 0x200, 0x400, 0x100, 0x200,
    0x200, 0x100, 0x100, 0x100, 0x180, 0x100, 0x100, 0x100, 0x800, 0x100, 0x100, 0x100, 0x800, 0x1000, 0x100, 0x800, 0x100, 0x200];
  function lvCv(i, n) { var v = LV_CV[i]; if (n > 1) v = Math.floor(v / n); if (i === 25) v = Math.floor(v * 8 / 5); if (i === 28) v = Math.floor((v * 2 + 1) / 3); return v; }
  // volume de uma parte do chip no libvgm (GetChipVolume): ln = parte ligada (o SSG dos OPN), xv = volumes do cabeçalho extra
  function lvPart(i, ln, n, xv) {
    var v = LV_CV[i]; if (ln && i === 6) v = Math.floor(v / 2); if (n > 1) v = Math.floor(v / n);
    var ty = (ln ? 0x80 : 0) | i;
    (xv || []).some(function (e) { if (e.type === ty && (e.flags & 1) === 0) { v = (e.data & 0x8000) ? Math.floor(v * (e.data & 0x7FFF) / 256) : e.data; return true; } return false; });
    if (i === 25) v = Math.floor(v * 8 / 5); if (i === 28) v = Math.floor((v * 2 + 1) / 3);
    return v;
  }
  function lvNorm(ch, xv) {   // NormalizeOverallVolume do libvgm
    var est = 0;
    ch.forEach(function (c) { var i = c[0], n = c[1]; [0].concat(i >= 6 && i <= 8 ? [1] : []).forEach(function (ln) { var v = lvPart(i, ln, n, xv); for (var k = 0; k < n; k++) est += Math.floor(Math.floor(2 * v * LV_PB[i] / 256) / 2); }); });
    var f = 1;
    if (est && est <= 0x180) while (est <= 0x180) { f *= 2; est *= 2; }
    else if (est > 0x300) while (est > 0x300) { f /= 2; est = Math.floor(est / 2); }
    return f;
  }
  var LV_K = 1 / (2 * 0.68);
  // SSG dos OPN em relação ao FM: ganho que o SSG do Furnace precisa para ficar como no libvgm (medido, cabeçalho sem volumes)
  var SSG_K = { YM2203: 0.55, YM2608: 1.17, YM2610: 1.06 };   // (sem o nível contínuo: o AY do libvgm sai todo positivo)   // referência: o YM2612 do Mega Drive fica com volume 1
  // instrumentos padrão para as peças de bateria do OPL/OPLL (o VGM só diz qual peça bateu)
  var DOP = function (o) { var b = { ksr: 0, mul: 1, egt: 0, tl: 0, vib: 0, ar: 15, am: 0, ksl: 0, dr: 5, sl: 5, rr: 7, ws: 0 }; for (var k in o) b[k] = o[k]; return b; };
  var DEF_OPL = { type: 'opl', oplKind: 'opl2', alg: 0, fb: 0, four: false, ops: [DOP({ tl: 12 }), DOP({})] };
  var DEF_OPLL = { type: 'opl', oplKind: 'opll', alg: 0, fb: 0, four: false, ops: [DOP({ tl: 12 }), DOP({})] };

  function layout(res) {
    var L = { sys: [], map: {}, names: [], shorts: [], fam: [], route: {}, missing: [], fallback: [] };
    var byChip = {}, order = [];
    res.midi.chans.forEach(function (c) { var k = c.chip.replace(' SSG', ''); if (!byChip[k]) { byChip[k] = []; order.push(k); } byChip[k].push(c); }); // o SSG dos OPN fica no mesmo sistema
    // o DAC do YM2612 aparece como canal próprio: garante que o YM2612 exista
    if (res.dacHits && res.dacHits.length && !byChip.YM2612) { byChip.YM2612 = [{ id: 'YM2612 · DAC', label: 'DAC', chip: 'YM2612' }]; order.unshift('YM2612'); }
    if (!order.length) throw new Error(tr('Esta música não tem notas que dê para converter.', 'This song has no notes that can be converted.'));
    // YM2612 e SN76489 juntos = Mega Drive (o SN vai logo depois do YM, como no Furnace)
    var iY = order.indexOf('YM2612'), iS = order.indexOf('SN76489');
    if (iY > iS && iS >= 0) { order.splice(iY, 1); order.splice(iS, 0, 'YM2612'); }
    var fb = [];   // canais sem sistema no Furnace
    function addSys(def, chipName) {
      if (L.sys.length >= 32 || L.names.length + def.ch.length > 128) return null;
      var base = L.names.length;
      L.sys.push({ id: def.id, n: def.ch.length, vol: 1, pan: 0, fr: 0, name: def.name, flags: def.flags || '', ayR: def.ayR || 0, fm: def.fm || null, opl: def.opl || null, key: chipName ? chipName.replace(/ #[23]$/, '') : 'reserva' });
      def.ch.forEach(function (c) { L.names.push(c.n + (chipName && / #[23]$/.test(chipName) ? chipName.slice(-3) : '')); L.shorts.push(c.s); L.fam.push(typeof c.f === 'string' ? FAM[c.f] : c.f); });
      return base;
    }
    order.forEach(function (chip) {
      var base = chip.replace(/ #[23]$/, ''), cl = byChip[chip], labels = cl.map(function (c) { return c.label; });
      var def = SYSDEF(base, labels, res);
      if (!def) { cl.forEach(function (c) { fb.push(c); }); L.missing.push(chip); return; }
      // canais que o sistema do Furnace não tem (ex.: PCM do WonderSwan) vão para a reserva
      var own = cl.filter(function (c) { if (/Bateria/.test(c.label) || /^FM /.test(c.label) || def.at(c.label, null) != null) return true; fb.push(c); return false; });
      if (!own.length) return;
      var at = addSys(def, chip);
      if (at == null) { own.forEach(function (c) { fb.push(c); }); return; }
      own.forEach(function (c) { L.route[c.id] = { base: at, def: def, label: c.label }; if (def.ext3 && /FM 3$/.test(c.label)) (L.ext3 || (L.ext3 = {}))[c.id] = true; });
    });
    // reserva: até 32 canais de sample por ES5506 (timbres de chips que o Furnace não tem viram samples)
    for (var i = 0; i < fb.length; i += 32) {
      var part = fb.slice(i, i + 32), def = { id: 0xb1, name: 'ES5506', ch: part.map(function (c, k) { return { n: c.chip + ' · ' + c.label, s: 'X' + (k + 1), f: FALLBACK_FAM }; }) };
      while (def.ch.length < 32) def.ch.push({ n: 'PCM ' + (def.ch.length + 1), s: 'P' + (def.ch.length + 1), f: FALLBACK_FAM });
      var at2 = addSys(def, null); if (at2 == null) break;
      part.forEach(function (c, k) { L.route[c.id] = { base: at2, def: { at: function () { return k; } }, label: c.label, fb: true }; L.fallback.push(c.chip); });
    }
    // volume de cada chip: medido tocando cada chip sozinho no Furnace e no libvgm (o player de referência do VGM),
    // para o equilíbrio entre os chips e o volume geral ficarem como no VGM original (YM2612 = referência)
    var hasYM = L.sys.some(function (s) { return ehMD(s.id); });
    var hd = res.hdr || { ch: [], vg: 0 }, nf = lvNorm(hd.ch, hd.xv), hg = Math.pow(2, hd.vg * 8 / 256);
    var nOf = function (key) { var i = HDR_IDX[key], c = hd.ch.filter(function (x) { return x[0] === i; })[0]; return c ? c[1] : 1; };
    L.sys.forEach(function (s) {
      var key = s.key, P = CHIP_P[key], cvr = 1;
      if (key === 'reserva' && L.fallback.length) { var fi = HDR_IDX[L.fallback[0]]; if (fi != null) cvr = lvCv(fi, 1) / 0x40; }
      if (!P) return;   // chip sem medição: fica em 1
      if (key === 'SN76489' && hasYM) P *= 1.25;   // 2026-12-29: ao lado do YM2612 o PSG ficava 1,8 dB baixo (medido em músicas de jogos)
      // volume do cabeçalho extra do VGM (o libvgm usa): a parte principal muda o chip todo
      var hi = HDR_IDX[key], xr = 1;
      if (hi != null && hd.xv && hd.xv.length) { var d0 = lvPart(hi, 0, nOf(key), []); if (d0) xr = lvPart(hi, 0, nOf(key), hd.xv) / d0; }
      s.vol = Math.max(0.05, Math.min(8, LV_K * P * cvr * nf * hg * xr / (key === 'reserva' ? 1 : nOf(key))));
      // RG: OPN: o SSG em relação ao FM como no libvgm (YM2203: metade; e o cabeçalho extra pode mudar cada parte — Ys II
      // do PC-88 baixa o FM para 0x60 e o SSG fica na frente). ssgVol/fmVol do Furnace (128/256 = padrão)
      if (key === 'YM2203' || key === 'YM2608' || key === 'YM2610') {
        var nn = nOf(key), f0 = lvPart(hi, 0, nn, []), f1 = lvPart(hi, 0, nn, hd.xv), g0 = lvPart(hi, 1, nn, []), g1 = lvPart(hi, 1, nn, hd.xv);
        var rs = (g0 && f0 && f1) ? (g1 / g0) / (f1 / f0) : 1;
        rs *= SSG_K[key] || 1;
        var sv = 128 * rs, fv = 256;
        if (sv > 256) { fv = Math.round(256 * 256 / sv); s.vol *= sv / 256; sv = 256; }
        sv = Math.max(0, Math.min(256, Math.round(sv)));
        if (sv !== 128 || fv !== 256) s.flags = (s.flags ? s.flags + '\n' : '') + 'ssgVol=' + sv + (fv !== 256 ? '\nfmVol=' + fv : '');
      }
    });
    L.chans = L.names.length;
    L.system = L.sys.map(function (s) { return s.name; }).filter(function (v, k, a) { return a.indexOf(v) === k; }).join(' + ');
    if (hasYM && L.sys.length <= 2 && L.sys.every(function (s) { return ehMD(s.id) || s.id === 0x03; })) L.system = 'Sega Genesis/Mega Drive';
    else if (L.sys.length === 1 && L.sys[0].id === 0x03) L.system = 'Sega Master System';
    L.missing = L.missing.filter(function (v, k, a) { return a.indexOf(v) === k; });
    L.fallback = L.fallback.filter(function (v, k, a) { return a.indexOf(v) === k; });
    return L;
  }
  // canal do Furnace de um evento
  function chanOf(L, e) {
    var r = L.route[e.c]; if (!r) return null;
    var k = r.def.at(r.label, e); if (k == null || k < 0) return null;
    return r.base + k;
  }

  // ---------- instrumentos ----------
  function patchS(w, a) { var s = w.n, len = s - a - 2; w.n = a; w.s(len); w.n = s; }
  // macros: [[código, valores, tamanho da palavra (0 = 8 bits sem sinal, 2 = 16 bits)]]
  function macros(w, mac) {
    if (!mac.length) return;
    w.tag('MA'); var a = w.n; w.s(0); w.s(8);
    mac.forEach(function (m) {
      var big = m[2] === 2, sg = m[2] === 1;   // (1: 8 bits com sinal)
      w.c(m[0]); w.c(m[1].length); w.c(255); w.c(255); w.c(0); w.c(big ? 0x80 : sg ? 0x40 : 0); w.c(0); w.c(1);
      m[1].forEach(function (v) { if (big) w.s(v); else w.c(v); });
    });
    w.c(255);
    patchS(w, a);
  }
  // corpo de um instrumento (tipo + blocos); usado no .fui e dentro do .fur
  // x: { it: tipo do Furnace, wave: índice da wavetable, smp: índice do sample, vmax }
  // RG: envelopes do PSG são gravados a res.envHz passos/s; o macro do Furnace anda 1 passo por tique da música. Com
  // tique diferente (ex.: música detectada a 120 Hz, envelope gravado a 60) o macro tocava 2x mais rápido e a nota
  // acabava antes (Gauntlet IV no Mega Drive): reamostra para o tique
  var envScale = 1;
  function envRs(a) {
    if (!a || envScale === 1 || !a.length) return a;
    var n = Math.max(1, Math.round(a.length * envScale)), o = [];
    for (var k = 0; k < n; k++) o.push(a[Math.min(a.length - 1, Math.floor(k / envScale))]);
    return o;
  }
  function insBody(w, t, name, x) {
    x = x || {};
    var a;
    if (x.kind === 'smp' || x.kind === 'rhythm') {
      w.s(x.it); w.tag('NA'); a = w.n; w.s(0); w.str(name); patchS(w, a);
      if (x.kind === 'smp') { w.tag('SM'); a = w.n; w.s(0); w.s(x.smp); w.c(2); w.c(0); patchS(w, a); }
      if (x.sn) { w.tag('SN'); a = w.n; w.s(0); w.c((x.sn.d << 4) | x.sn.a); w.c((x.sn.s << 5) | x.sn.r); w.c((x.sn.useEnv ? 16 : 0) | x.sn.gm); w.c(x.sn.gain); w.c(x.sn.r & 31); patchS(w, a); }
      if (x.mac && x.mac.length) macros(w, x.mac);
      w.tag('EN'); return;
    }
    if (t.type === 'opl') {
      // Furnace: OPL = 14, OPLL = 13; no 4-op a ordem dos operadores é 1, 3, 2, 4
      var opll = t.oplKind === 'opll', n4 = t.four && !opll;
      w.s(x.it != null ? x.it : (opll ? 13 : 14));
      w.tag('NA'); a = w.n; w.s(0); w.str(name); patchS(w, a);
      w.tag('FM'); a = w.n; w.s(0);
      var ord = n4 ? [0, 2, 1, 3] : [0, 1], en2 = 0;
      ord.forEach(function (m, i) { if (!t.ops[m].off) en2 |= 16 << i; });
      w.c(en2 | (n4 ? 4 : 2));
      // (OPLL: o "algoritmo" é o sustentar do canal; ams = meia onda do modulador (DM), fms = da portadora (DC);
      // bateria = instrumento 16)
      w.c(((opll ? (t.sus ? 1 : 0) : t.alg & (n4 ? 3 : 1)) << 4) | (t.fb & 7));
      w.c(opll ? ((t.ops[0].ws & 1) << 3) | (t.ops[1].ws & 1) : 0);
      w.c((n4 ? 32 : 0) | (opll && t.opllInst ? t.opllInst & 31 : 0)); w.c(x.blk || 0);   // (bloco fixo: 0 = automático, 1-8 = bloco 0-7)
      ord.forEach(function (m) {
        var o = t.ops[m];
        w.c((o.ksr ? 128 : 0) | (o.mul & 15));
        w.c((!opll && o.egt ? 128 : 0) | (o.tl & 63));
        w.c((o.vib ? 32 : 0) | (o.ar & 15));
        w.c((o.am ? 128 : 0) | ((o.ksl & 3) << 5) | (o.dr & 15));
        w.c(2 << 5);
        w.c(((o.sl & 15) << 4) | (o.rr & 15));
        w.c(opll && o.egt ? 8 : 0);
        w.c(o.ws & 7);
      });
      patchS(w, a);
    } else if (t.type === 'fm') {
      w.s(x.it != null ? x.it : (t.fmKind === 'opm' ? 33 : 1));
      w.tag('NA'); a = w.n; w.s(0); w.str(name); patchS(w, a);
      w.tag('FM'); a = w.n; w.s(0);
      var en = 0; [0, 2, 1, 3].forEach(function (m, i) { if (!t.ops[m].off) en |= 16 << i; });
      w.c(en | 4);
      w.c(((t.alg & 7) << 4) | (t.fb & 7));
      w.c(((t.ams & 3) << 3) | (t.fms & 7));
      w.c(0x20); w.c(0);
      // ordem do Furnace (registrador +0,+4,+8,+12) a partir da nossa (+0,+8,+4,+12)
      [0, 2, 1, 3].forEach(function (m) {
        var o = t.ops[m];
        w.c(((DT[o.dt & 7] & 7) << 4) | (o.mul & 15));
        w.c(o.tl & 127);
        w.c(((o.ks & 3) << 6) | (o.ar & 31));
        w.c((o.am ? 128 : 0) | (o.d1r & 31));
        w.c((2 << 5) | (o.d2r & 31));
        w.c(((o.sl & 15) << 4) | (o.rr & 15));
        w.c((o.ssg || 0) & 15);
        w.c(((o.dt2 || 0) & 3) << 3);
      });
      patchS(w, a);
    } else {
      var type = x.it != null ? x.it : ({ sn: 0, gb: 2, ay: 6, nes: 34, pce: 5, vsu: 16, scc: 18, ws: 22, saa: 9, pokey: 20, x1: 25, mikey: 23, ay8930: 7, fds: 15 }[t.chipKind] || 0);
      w.s(type);
      w.tag('NA'); a = w.n; w.s(0); w.str(name); patchS(w, a);
      if (type === 2) { w.tag('GB'); a = w.n; w.s(0); w.c(15); w.c(64); w.c(1); w.c(0); patchS(w, a); }
      if (type === 3) {   // C64: forma de onda, ADSR e largura do pulso do próprio SID
        var sd = t.sd || { ad: 0x09, sr: 0x00, pw: 2048, wf: t.wave === 'noise' ? 8 : t.wave === 'pulse' ? 4 : t.wave === 'tri' ? 1 : 2, ring: 0, sync: 0 };
        w.tag('64'); a = w.n; w.s(0);
        w.c(0x80 | (sd.wf & 15)); w.c((sd.sync ? 0x80 : 0) | (sd.ring ? 0x40 : 0)); w.c(sd.ad & 255); w.c(sd.sr & 255); w.s(sd.pw & 4095); w.s(0); w.c(0x10);   // 0x10: a largura do pulso do instrumento vale a cada nota
        patchS(w, a); w.tag('EN'); return;
      }
      if (type === 17) { w.tag('N1'); a = w.n; w.s(0); w.i(x.wave != null ? x.wave : -1); w.c(t.np ? t.np.pos : 0); w.c(t.np ? Math.min(252, t.np.len) : 32); w.c(1); w.c(0); patchS(w, a); }
      var vmax = x.vmax || (type === 5 ? 31 : type === 7 ? 31 : type === 15 ? 32 : 15); // PC Engine e AY8930: 0 a 31; FDS: 0 a 32
      // SN76489: volume em passos de 2 dB (o macro do Furnace soma em dB com o da coluna); antes era linear e o
      // decaimento saía rápido demais (ida e volta do Mega Drive, coluna de volume F a 0)
      // AY/SSG: o Furnace também soma macro e coluna em passos (1,5 dB cada): o macro sai em passos de 1,5 dB (ida e volta do YM2203)
      var vols = envRs(t.env || [1]).slice(0, 255).map(function (v) { return t.chipKind === 'sn' ? snVol(v) : t.chipKind === 'ay' ? Math.max(0, Math.min(15, 15 - Math.round(dB(v) / 1.5))) : Math.max(0, Math.min(vmax, Math.round(v * vmax))); });
      while (vols.length > 1 && vols[vols.length - 1] === vols[vols.length - 2]) vols.pop();
      var mac = [];
      if (x.hw) mac.push([14, [1]]);   // NES com envelope de hardware: sem macro de volume; o recomeço de fase faz o Furnace religar o envelope
      else if (!(vols.length === 1 && vols[0] === vmax)) mac.push([0, vols]);
      if (t.wave === 'pulse' && (t.chipKind === 'nes' || t.chipKind === 'gb' || t.chipKind === 'ay8930' || t.chipKind === 'vrc6')) {
        var a89 = t.chipKind === 'ay8930', v6 = t.chipKind === 'vrc6';  // AY8930: largura do pulso de 0 a 8 vai no macro EX1 do Furnace; VRC6: 0 a 7
        var d = envRs(t.duty || []).slice(0, 255).map(function (v) { return v < 0 ? (a89 ? 4 : v6 ? 7 : 2) : (a89 ? Math.min(8, v) : v6 ? v & 7 : v & 3); });
        while (d.length > 1 && d[d.length - 1] === d[d.length - 2]) d.pop();
        if (d.length) mac.push([a89 ? 5 : 2, d]);
      }
      // SN76489: o macro "duty" é o modo inteiro do ruído (bit 0 = branco, bit 1 = usa a frequência do canal 3); sem o
      // bit 1 o macro desfazia o 20 1x da nota (ruído na frequência do canal 3 virava taxa fixa)
      if (t.wave === 'noise' && (t.chipKind === 'sn' || t.chipKind === 'nes')) mac.push([2, [(t.nmode === 'periodic' ? (t.chipKind === 'sn' ? 0 : 1) : (t.chipKind === 'sn' ? 1 : 0)) | (t.chipKind === 'sn' && t.c3 ? 2 : 0)]]);
      // RG: ruído do NES: taxa (arpejo) e modo que mudam durante a batida
      if (t.wave === 'noise' && t.chipKind === 'nes') { if (t.na) mac.push([1, envRs(t.na).slice(0, 255), 1]); if (t.nmm) mac[mac.length - (t.na ? 2 : 1)][1] = envRs(t.nmm).slice(0, 255); }
      if (x.wave != null && type !== 17) mac.push([3, [x.wave]]);
      if (type === 20) mac.push([3, [t.wave === 'noise' ? (t.nmode === 'periodic' ? 2 : 0) : 5]]); // POKEY: 5 = tom puro
      if (type === 7) mac.push([3, [t.wave === 'noise' ? 2 : 1]]);                                    // AY8930: 1 = tom, 2 = ruído
      // (AY comum: o modo vem exato em 20xx do leitor; um macro de modo aqui apagava o envelope e o tom+ruído a cada nota)
      if (x.mac) mac = mac.concat(x.mac);
      macros(w, mac);
    }
    w.tag('EN');
  }
  function insBlock(w, t, name, x) { var at = w.block('INS2'); w.s(228); insBody(w, t, name, x); w.end(at); }

  // sample → SMP2 (16 bits; o Furnace converte para o formato de cada chip ao abrir)
  function sampleBlock(w, s) {
    var at = w.block('SMP2');
    w.str(s.name);
    var n = s.brr ? Math.floor(s.brr.length / 9) * 16 : s.raw ? s.raw.length * (s.rawK === 1 ? 8 : 2) : s.data.length;
    // RG: o módulo sai na versão 228, e o Furnace liga para ela a "taxa central antiga" (C-4 = 8363 Hz em vez de 8372):
    // sem compensar, todo sample tocava 1,86 cent agudo (medido no SPC do Torchkas: +1,6 a +2,1 cents em todas as vozes)
    w.i(n); w.i(Math.round(s.rate)); w.i(Math.round((s.c4 || s.rate) * 8363 / 8372));
    w.c(s.brr ? 9 : s.raw ? s.rawK : (s.u8 || s.pcm8) ? 8 : 16); w.c(s.lmode || 0); w.c(0); w.c(0);
    if (s.loop != null && s.loop >= 0 && s.loop < n - 1) { w.i(s.loop); w.i(n); } else { w.i(-1); w.i(-1); }
    for (var k = 0; k < 4; k++) w.i(-1);
    if (s.brr) w.bytes(s.brr);
    else if (s.raw) w.bytes(s.raw);
    else if (s.pcm8) { // 8 bits com sinal (SCSP)
      var p8 = new Uint8Array(n); for (var j8 = 0; j8 < n; j8++) p8[j8] = Math.max(-128, Math.min(127, Math.round(s.data[j8] * 128))) & 255; w.bytes(p8);
    }
    else if (s.u8) { // DAC do YM2612: sem sinal → 8 bits com sinal
      var b8 = new Uint8Array(n); for (var j = 0; j < n; j++) b8[j] = (s.data[j] - 128) & 255; w.bytes(b8);
    } else {
      var b16 = new Uint8Array(n * 2);
      // RG: sample de 8 bits (SegaPCM e cia: todo valor é múltiplo de 1/128) vai na escala exata de 32768: com 32767 o Furnace,
      // ao voltar para 8 bits, arredondava parte dos bytes um abaixo (o sample saía diferente do original)
      var sc8 = 32768; for (var q8 = 0; q8 < n; q8++) { var y8 = s.data[q8] * 128; if (Math.abs(y8 - Math.round(y8)) > 1e-4) { sc8 = 32767; break; } }
      for (var q = 0; q < n; q++) { var v = Math.max(-32768, Math.min(32767, Math.round(s.data[q] * sc8))); b16[q * 2] = v & 255; b16[q * 2 + 1] = (v >> 8) & 255; }
      w.bytes(b16);
    }
    w.end(at);
  }
  function resample(d, from, to) {
    if (Math.abs(from - to) < 1) return d;
    var n = Math.max(1, Math.floor(d.length * to / from)), o = new Float32Array(n), r = from / to;
    for (var i = 0; i < n; i++) { var x = i * r, k = Math.floor(x), f = x - k, a = d[Math.min(k, d.length - 1)], b = d[Math.min(k + 1, d.length - 1)]; o[i] = a + (b - a) * f; }
    return o;
  }

  // envelope normalizado (pico 1, um valor por quadro) → macro de volume 0..15 do SN
  function envMacro(env) {
    if (!env || !env.length) return null;
    var out = [];
    for (var k = 0; k < env.length && k < 255; k++) out.push(Math.max(0, 15 - Math.round(dB(env[k]) / 2)));
    // tira a cauda repetida (o último valor fica valendo)
    while (out.length > 1 && out[out.length - 1] === out[out.length - 2]) out.pop();
    if (out.length === 1 && out[0] === 15) return null;
    return out;
  }

  // ---------- timbres sem equivalente no Furnace → sample ----------
  // FM do YMF271 (OPX): toca a nota Dó 4 por 1,2 s no mesmo modelo do teclado do Studio
  var OPXA4 = [[[0, 4, 1, 2], 8, 0], [[0, 4, 1, 2], 8, 2], [[0, 5, 0, 2], 8, 0], [[0, 4, 0, 3], 8, 0], [[0, 0, 1, 6], 8, 0], [[0, 0, 1, 6], 8, 2],
    [[0, 0, 1, 2], 12, 0], [[0, 0, 1, 2], 12, 2], [[0, 4, 0, 2], 9, 0], [[0, 0, 0, 6], 9, 0], [[0, 0, 1, 0], 14, 0], [[0, 0, 1, 0], 14, 2],
    [[0, 1, 1, 1], 14, 0], [[0, 4, 0, 0], 11, 0], [[0, 0, 1, 2], 13, 0], [[0, 0, 0, 0], 15, 0]];
  var OPXA3 = [[[0, 4, 1], 2, 0], [[0, 4, 1], 2, 2], [[0, 5, 0], 2, 0], [[0, 4, 0], 3, 0], [[0, 0, 1], 6, 0], [[0, 0, 1], 6, 2], [[0, 0, 0], 7, 0], [[0, 0, 1], 7, 0]];
  var OPXA2 = [[[0, 1], 2, 0], [[0, 1], 2, 1], [[0, 0], 3, 0], [[0, 1], 3, 0]];
  var OPX_ML = [128, 64, 32, 16, 8, 256, 512, 1024];
  function opxWaveF(ws, x) {
    x -= Math.floor(x); var s = Math.sin(2 * Math.PI * x);
    switch (ws) { case 1: return s * Math.abs(s); case 2: return Math.abs(s); case 3: return x < 0.5 ? s : 0; case 4: return x < 0.5 ? Math.sin(4 * Math.PI * x) : 0; case 5: return x < 0.5 ? Math.abs(Math.sin(4 * Math.PI * x)) : 0; case 6: return 0.5; default: return s; }
  }
  function renderOPX(t, rate) {
    var n = t.ops.length, A = n === 4 ? OPXA4[t.alg & 15] : n === 3 ? OPXA3[t.alg & 7] : n === 2 ? OPXA2[t.alg & 3] : [[0], 1, 0];
    var f = 261.6256, len = Math.round(rate * 1.2), out = new Float32Array(len), ph = new Float64Array(n), o = new Float64Array(n), env = [], st = [], fb0 = 0, fb1 = 0;
    var dtRate = 44100 / rate;
    for (var k = 0; k < n; k++) { env.push(1023); st.push(0); }
    function rateOf(r) { return r ? Math.min(63, r) : 0; }
    var egc = 0, egAcc = 0;
    for (var i = 0; i < len; i++) {
      egAcc += 22050 / rate;
      while (egAcc >= 1) { egAcc -= 1; egc++;
        for (k = 0; k < n; k++) {
          var op = t.ops[k], r = rateOf([op.ar * 2, op.d1r * 2, op.d2r * 2, op.rr * 4][st[k]] || 0); if (!r || st[k] > 2) continue;
          var sh = r < 48 ? Math.max(0, 11 - (r >> 2)) : 0; if (egc & ((1 << sh) - 1)) continue;
          var inc = r < 48 ? [1, 1, 2, 2][r & 3] : Math.min(8, 1 << ((r - 48) >> 2));
          if (st[k] === 0) { env[k] -= Math.max(1, (env[k] * inc) >> 4); if (r >= 62 || env[k] <= 0) { env[k] = 0; st[k] = 1; } }
          else { env[k] += inc; var sl = op.sl === 15 ? 992 : op.sl * 32; if (st[k] === 1 && env[k] >= sl) st[k] = 2; if (env[k] >= 1023) env[k] = 1023; }
        }
      }
      var y = 0;
      for (k = 0; k < n; k++) {
        var lv = env[k] + (t.ops[k].tl << 3), amp = lv >= 1023 ? 0 : Math.pow(2, -lv / 64), mod = 0;
        if (k === 0) { var fbv = t.ops[0].fb & 7; mod = fbv ? (fb0 + fb1) * Math.pow(2, fbv - 7) : 0; }
        else { var sum = 0; for (var q = 0; q < n; q++) if (A[0][k] & (1 << q)) sum += o[q]; mod = sum * OPX_ML[t.ops[k].fb & 7] / 32; }
        var v = amp ? opxWaveF(t.ops[k].ws, ph[k] + mod) * amp : 0;
        o[k] = v; if (k === A[2]) { fb0 = fb1; fb1 = v; }
        if (A[1] & (1 << k)) y += v;
        ph[k] += f * (t.ops[k].mul ? t.ops[k].mul : 0.5) / rate;
      }
      out[i] = Math.max(-1, Math.min(1, y * 0.5));
    }
    // som que segura: repete o último trecho; som que some: toca uma vez
    var tail = 0; for (i = len - 2000; i < len; i++) tail = Math.max(tail, Math.abs(out[i]));
    return { data: out, rate: rate, loop: tail > 0.01 ? len - Math.round(rate / f) * 40 : -1, base: 60 };
  }
  // onda de 32 passos (PSG sem equivalente) → sample de um ciclo que repete
  function renderWave(t) {
    var tbl = t.tbl || [15, 0], rate = 32 * 261.6256 * 4, cyc = 128, d = new Float32Array(cyc * 4);
    if (t.wave === 'noise') { d = new Float32Array(16000); var lf = 1; for (var i = 0; i < d.length; i++) { lf = (lf >> 1) | ((((lf ^ (lf >> 1)) & 1)) << 14); d[i] = (lf & 1) ? 0.6 : -0.6; } return { data: d, rate: 16000, loop: 0, base: null }; }
    for (var j = 0; j < d.length; j++) d[j] = (tbl[Math.floor((j % cyc) * 32 / cyc)] / 7.5 - 1) * 0.7;
    return { data: d, rate: rate, loop: 0, base: 60 };
  }

  // ---------- conversão principal ----------
  // idioma dos nomes gravados no projeto (instrumentos, canais, comentário)
  var EN = false;
  function tr(pt, en) { return EN ? en : pt; }
  var ROLE_EN = { 'Percussão': 'Drums', 'Baixo': 'Bass', 'Melodia': 'Lead', 'Acompanhamento': 'Backing' };
  function role(r) { return EN ? ROLE_EN[r] || r : r; }
  var WAVE_SPEC = { pce: [32, 31], scc: [32, 255], vsu: [32, 63], ws: [32, 15], gb: [32, 15], fds: [64, 63], x1: [128, 255] };
  // força do encaixe dos ataques numa grade de 'h' quadros por segundo (1 = todos exatamente em quadros inteiros)
  function hzFit(ts, h) {
    var cs = 0, sn = 0;
    for (var i = 0; i < ts.length; i++) { var a = 2 * Math.PI * ts[i] * h; cs += Math.cos(a); sn += Math.sin(a); }
    return { fit: Math.sqrt(cs * cs + sn * sn) / ts.length, phase: ((Math.atan2(sn, cs) / (2 * Math.PI)) % 1 + 1) % 1 };
  }
  function detectHz(events, hzDefault) {
    var ts = [], last = -1;
    events.forEach(function (e) { if (e.k !== 'on' && e.k !== 'hit') return; var t = e.t / 44100; if (Math.abs(t - last) > 0.0005) ts.push(t); last = t; });
    ts.sort(function (a, b) { return a - b; });
    if (ts.length < 24) return null;
    var cur = hzFit(ts, hzDefault);
    if (cur.fit > 0.9) return null;   // a taxa padrão já encaixa: não mexe
    // busca grossa com o começo da música, depois fina com tudo
    var head = ts.filter(function (t) { return t < ts[0] + 12; }).slice(0, 400), best = null;
    for (var h = 40; h <= 260; h += 0.01) {
      var f = hzFit(head, h).fit;
      if (f > 0.9 && (!best || f > best.f + 0.02)) best = { h: h, f: f };
      if (best && h > best.h * 1.6) break;   // a mais baixa que encaixa (múltiplos também encaixariam)
    }
    // RG: grade com tremor (o driver MDX do X68000 escreve no tique do Timer-B, mas as escritas saem espalhadas entre os
    // bytes de ADPCM: a 125 Hz encaixa 0,77 e a 60 Hz 0,2): aceita a mais baixa acima de 0,7 quando a padrão não serve
    var loose = false;
    if (!best && cur.fit < 0.4) {
      for (h = 40; h <= 260; h += 0.01) { var f2 = hzFit(head, h).fit; if (f2 > 0.7 && (!best || f2 > best.f + 0.02)) best = { h: h, f: f2 }; if (best && h > best.h * 1.6) break; }
      loose = !!best;
    }
    if (!best) return null;
    var lo = best.h - 0.02, hi = best.h + 0.02, top = null;
    for (h = lo; h <= hi; h += 0.0002) { var r = hzFit(ts, h); if (!top || r.fit > top.fit) top = { hz: h, fit: r.fit, phase: r.phase }; }
    if (!top || top.fit < (loose ? 0.7 : 0.85) || top.fit < cur.fit + (loose ? 0.3 : 0.1)) return null;
    var hr = Math.round(top.hz * 100) / 100;
    var rr = hzFit(ts, hr); if (rr.fit > top.fit - 0.01) top = { hz: hr, fit: rr.fit, phase: rr.phase };
    return top;
  }
  // RG: loop de música ripada (PSF, NSF, SPC...): esses formatos não marcam o loop, só a duração (o player apaga no fim).
  // procura onde a música passa a se repetir: o período P (em quadros) e o começo T0 em que, dali até o fim da gravação,
  // os ataques das notas (canal + instrumento + nota) em f e f+P são os mesmos (até 1% de diferença).
  // devolve { start: T0, end: T0 + P } em quadros, ou null.
  function detectLoop(per, nF, hz, dbg, tol2) {
    // eventos: quadro + chave (canal.instrumento.nota)
    var evs = [], sig = new Map();
    per.forEach(function (l, ch) {
      l.forEach(function (x) {
        if (x.e.k !== 'on' && x.e.k !== 'hit') return;
        if (x.f < 0 || x.f > nF) return;
        // sem o canal: o driver do jogo escolhe a voz livre na hora, a mesma nota pode cair noutra voz na volta seguinte
        var k = (typeof self !== 'undefined' && self.RG_LOOPKEY === 'n' ? '' : (x.ins == null ? 'c' + ch : x.ins)) + '.' + (x.e.n == null ? '' : Math.round(x.e.n * 4));
        evs.push({ f: x.f, k: k });
        var o = sig.get(x.f); if (o) o.push(k); else sig.set(x.f, [k]);
      });
    });
    if (evs.length < 40) return null;
    var F = nF, H = new Int32Array(F + 2), ids = {}, nid = 1;
    sig.forEach(function (ks, f) { var key = ks.sort().join('|'); H[f] = ids[key] || (ids[key] = nid++); });
    var minP = Math.round(hz * 4), maxP = F - Math.round(hz * 4);
    // 1ª passada (rápida): quadros com o mesmo conjunto de ataques em f e f+P, tolerando 1 quadro de diferença
    var cand = [];
    for (var P = minP; P <= maxP; P++) {
      var m = 0, tot = 0;
      for (var f = 0; f + P <= F; f++) {
        var a1 = H[f]; if (!a1) continue; tot++;
        if (H[f + P] === a1 || H[f + P - 1] === a1 || H[f + P + 1] === a1 || (tol2 && (H[f + P - 2] === a1 || H[f + P + 2] === a1))) m++;
      }
      if (tot >= 20) cand.push({ P: P, r: m / tot });
    }
    cand.sort(function (a, b) { return b.r - a.r; });
    cand = cand.slice(0, 12);
    if (dbg) dbg('cand', cand.slice(0, 6), 'evs', evs.length, 'F', F);
    // 2ª passada (exata): evento por evento, de trás para frente; T0 = o começo mais cedo com quase tudo igual
    var has = new Set(); evs.forEach(function (e) { has.add(e.f + '|' + e.k); });
    evs.sort(function (a, b) { return b.f - a.f; });
    var best = null;
    cand.forEach(function (c) {
      var P = c.P, mis = 0, mat = 0, T0 = -1, okMat = 0;
      for (var q = 0; q < evs.length; q++) {
        var e = evs[q]; if (e.f + P > F) continue;
        if (has.has((e.f + P) + '|' + e.k) || has.has((e.f + P - 1) + '|' + e.k) || has.has((e.f + P + 1) + '|' + e.k) || (tol2 && (has.has((e.f + P - 2) + '|' + e.k) || has.has((e.f + P + 2) + '|' + e.k)))) mat++; else mis++;
        if (mis <= mat * 0.02 + 2) { T0 = e.f; okMat = mat; }
        else if (mis > mat * 0.1 + 10) break;
      }
      if (dbg) dbg('P', P, 'T0', T0, 'okMat', okMat, 'mat', mat, 'mis', mis);
      if (T0 < 0 || okMat < 30) return;
      // o começo do loop precisa bater de verdade: a tolerância de 2% vale para a música toda, e um trecho diferente logo
      // depois de T0 (variação da 1ª passagem) passava junto (Turtles in Time, Sewer Surfin': 42,7–46 s diferente de 5–9 s).
      // avança T0 até os 4 s seguintes terem no máximo 5% de ataques diferentes
      var chk = evs.filter(function (e) { return e.f >= T0 && e.f + P <= F; }).map(function (e) {
        var ok = has.has((e.f + P) + '|' + e.k) || has.has((e.f + P - 1) + '|' + e.k) || has.has((e.f + P + 1) + '|' + e.k) || (tol2 && (has.has((e.f + P - 2) + '|' + e.k) || has.has((e.f + P + 2) + '|' + e.k)));
        return { f: e.f, ok: ok };
      }).sort(function (a, b) { return a.f - b.f; });
      var W = Math.round(hz * 4), T1 = -1;
      for (var ci = 0, cj = 0, bad = 0, n = 0; ci < chk.length; ci++) {
        while (cj < chk.length && chk[cj].f < chk[ci].f + W) { if (!chk[cj].ok) bad++; n++; cj++; }
        if (n >= 8 && bad <= n * 0.05) {
          // e o primeiro segundo sem nenhum diferente (senão o salto volta para um ponto que não é o mesmo)
          var clean = true; for (var ck = ci; ck < chk.length && chk[ck].f < chk[ci].f + hz; ck++) if (!chk[ck].ok) { clean = false; break; }
          if (clean) { T1 = chk[ci].f; break; }
        }
        if (!chk[ci].ok) bad--; n--;
      }
      if (T1 < 0) return;
      T0 = T1;
      var covered = F - P - T0;
      if (covered < P * 0.5) return;
      // e ao contrário: a 2ª volta não pode ter ataques que a 1ª não tem (RE3 MAIN2A: a 2ª passagem acrescenta vozes aos
      // 16-20 s; o loop aos 15 s repetia só a 1ª e cortava o resto)
      var ex = 0, exN = 0;
      evs.forEach(function (e) {
        if (e.f < T0 + P) return; exN++;
        var g = e.f - P;
        if (!(has.has(g + '|' + e.k) || has.has((g - 1) + '|' + e.k) || has.has((g + 1) + '|' + e.k) || (tol2 && (has.has((g - 2) + '|' + e.k) || has.has((g + 2) + '|' + e.k))))) ex++;
      });
      if (dbg) dbg('P', P, 'extras na 2a volta', ex, 'de', exN);
      if (ex > exN * 0.05 + 2) return;
      var end = T0 + P;
      if (!best || end < best.end - 2 || (Math.abs(end - best.end) <= 2 && P < best.P)) best = { start: T0, end: end, P: P, covered: covered };
    });
    return best;
  }
  // vibrato numa série de alturas (quadro, nota): picos e vales alternados com meio-período e amplitude regulares
  function findVib(pts, hz, fmMode) {
    var ext = [], dir = 0;
    for (var i = 1; i < pts.length; i++) {
      var dn = pts[i].n - pts[i - 1].n; if (Math.abs(dn) < 0.005) continue;
      var d = dn > 0 ? 1 : -1;
      if (dir && d !== dir) ext.push(i - 1);
      dir = d;
    }
    // 2 ciclos (4 picos/vales); com driver rápido (muitos pontos) 1,5 ciclo basta: vibrato curto antes do fim da nota
    if (ext.length < (pts.length >= 30 ? 3 : 4)) return null;
    var hp = [], amp = [];
    for (var k = 1; k < ext.length; k++) { hp.push(pts[ext[k]].f - pts[ext[k - 1]].f); amp.push(Math.abs(pts[ext[k]].n - pts[ext[k - 1]].n) / 2); }
    var med = function (a) { var b = a.slice().sort(function (x, y) { return x - y; }); return b[b.length >> 1]; };
    var H = med(hp), A = med(amp);
    if (H < 1 || A < 0.04 || A > 1.5) return null;
    var good = 0; hp.forEach(function (h, k) { if (Math.abs(h - H) <= Math.max(1.5, H * 0.35) && Math.abs(amp[k] - A) <= A * 0.4) good++; });
    if (good < hp.length * 0.7) return null;
    var lo = 1e9, hi = -1e9; for (var k2 = ext[0]; k2 <= ext[ext.length - 1]; k2++) { lo = Math.min(lo, pts[k2].n); hi = Math.max(hi, pts[k2].n); }
    var center = (lo + hi) / 2;
    // velocidade: o Furnace anda 'rate' de 64 posições por tique (ciclo = 64/rate tiques)
    // período pela média dos meios-ciclos (a mediana de valores inteiros, ex. 5 ou 6 tiques, errava até 20%: vibrato da
    // voz 6 do Torchkas saía 0,21 s em vez de 0,18 s); só os meios-ciclos regulares entram
    var hs = 0, hn = 0; hp.forEach(function (h) { if (Math.abs(h - H) <= Math.max(1.5, H * 0.35)) { hs += h; hn++; } });
    var Hm = hn ? hs / hn : H;
    // velocidade: inteira no 04xy + fração em 1/256 no D5xx (efeito do nosso Furnace): 0,186 s do jogo = 5,73
    // (com tique rápido, ex. 500 Hz do driver, a velocidade fica abaixo de 1: só a fração)
    var rf = Math.max(1 / 256, Math.min(15, 64 / (2 * Hm))), rate = Math.floor(rf), rfr = Math.round((rf - rate) * 256);
    if (rfr >= 256) { rate++; rfr = 0; } if (rate > 15) { rate = 15; rfr = 0; }
    // profundidade: pico = depth*fine*128/240 (1/128 de semitom; fine = E4xx, padrão 15 => 8*depth). escolhe o par mais perto
    var target = A * 128, depth = 1, fine = 15, berr = 1e9;
    for (var dd = 1; dd <= 15; dd++) for (var ff = 1; ff <= 60; ff++) { var er = Math.abs(dd * ff * 128 / 240 - target) + (ff === 15 ? -0.3 : 0); if (er < berr) { berr = er; depth = dd; fine = ff; } }
    // forma: degraus iguais no meio e perto dos picos = triângulo; menores perto dos picos = seno
    var nearS = 0, nearN = 0, midS = 0, midN = 0;
    for (var k3 = ext[0] + 1; k3 <= ext[ext.length - 1]; k3++) {
      var df = pts[k3].f - pts[k3 - 1].f; if (df <= 0) continue;
      var sl = Math.abs(pts[k3].n - pts[k3 - 1].n) / df, pos = Math.abs(((pts[k3].n + pts[k3 - 1].n) / 2 - center) / A);
      if (pos > 0.75) { nearS += sl; nearN++; } else if (pos < 0.5) { midS += sl; midN++; }
    }
    var shape = (nearN && midN && (nearS / nearN) < 0.55 * (midS / midN)) ? 0 : 3;
    // começa no primeiro ponto antes do 1º pico (o trecho antes, se reto, continua como está)
    var startIdx = Math.max(0, ext[0] - Math.round(H / 2));
    // RG: em quadros, não em pontos: com o vibrato atrasado (o driver segura a nota parada antes de começar; Mystic Cave do
    // Sonic 2, 0,33 s) o ponto anterior pode estar muito longe e o vibrato começava cedo demais
    if (fmMode) while (startIdx < ext[0] && pts[ext[0]].f - pts[startIdx].f > Hm + 1) startIdx++;
    // RG: velocidade (com fração) e fase pelo melhor encaixe na nota inteira, simulando o vibrato do Furnace tique a tique
    // (posição + velocidade + fração com acumulador; triângulo/seno e a conta inteira da profundidade). medir só pelos
    // picos deixava a fase escorregar ~30 ms em 2 s (voz 6 do Torchkas); a fase sai no D6xx (efeito do nosso Furnace)
    var f0 = pts[startIdx].f, fEnd = pts[pts.length - 1].f, ser = [], jj = startIdx, cur = pts[startIdx].n;
    for (var ff2 = f0; ff2 <= fEnd; ff2++) { while (jj + 1 < pts.length && pts[jj + 1].f <= ff2) { jj++; cur = pts[jj].n; } ser.push(cur); }
    var vibOut = function (p) {
      var o;
      if (shape === 3) { o = p & 31; if (p & 16) o = 32 - (p & 31); if (p & 32) o = -o; o <<= 3; }
      else o = Math.trunc(127 * Math.sin(p / 64 * 2 * Math.PI));
      return (((depth * o * fine) >> 4) / 15 | 0) / 128;
    };
    var bestFit = null;
    if (ser.length >= 8 && ser.length <= 4000) {
      for (var rs = -16; rs <= 16; rs++) {
        var rfc = rf * (1 + rs * 0.0025); if (rfc < 1 / 256 || rfc >= 16) continue;
        var ri = Math.floor(rfc), rq = Math.round((rfc - ri) * 256); if (rq >= 256) { ri++; rq = 0; }
        for (var p0 = 0; p0 < 64; p0++) {
          var pos2 = p0, ac = 0, err = 0;
          for (var q = 0; q < ser.length; q++) {
            if (q) { ac += rq; var cy = 0; while (ac >= 256) { ac -= 256; cy++; } pos2 = (pos2 + ri + cy) & 63; }
            var dv = ser[q] - (center + vibOut(pos2)); err += dv * dv;
            if (bestFit && err >= bestFit.err) break;
          }
          if (!bestFit || err < bestFit.err) bestFit = { err: err, rate: ri, rfr: rq, p0: p0 };
        }
      }
    }
    if (bestFit) { rate = bestFit.rate; rfr = bestFit.rfr; }
    return { f0: f0, rfr: rfr, p0: bestFit ? bestFit.p0 : -1, center: center, rate: rate, depth: depth, fine: fine, shape: shape };
  }
  function build(res, opts) {
    opts = opts || {};
    EN = opts.lang === 'en';
    if (!res || !res.midi) throw new Error('VGM sem eventos (chame RGVGM.parse com {events:true, pcm:true}).');
    var L = opts.layout || layout(res);
    // eco do SNES (vem do SPC): configuração do chip; quais vozes ecoam vai em cada instrumento
    // PlayStation: reverb do SPU com a configuração exata da música (registradores próprios, não um dos tipos prontos)
    if (res.psxReverb && (res.psxReverb.volL || res.psxReverb.volR)) L.sys.forEach(function (sy) {
      if (sy.id !== 0x52) return;
      var P = res.psxReverb, f = ['reverb=true', 'reverbMaster=' + (P.master ? 'true' : 'false'), 'reverbPreset=-1', 'reverbBase=' + P.base,
        'reverbRegs=' + P.regs.map(function (x) { return x.toString(16); }).join(','), 'reverbVolL=' + P.volL, 'reverbVolR=' + P.volR];
      sy.flags = (sy.flags ? sy.flags + '\n' : '') + f.join('\n');
    });
    if (res.scspDsp) L.sys.forEach(function (sy) {
      if (sy.id !== 0x53) return;
      var D = res.scspDsp, f = ['dsp=true', 'dspRbl=' + D.rbl, 'dspRegs=' + D.regs.map(function (x) { return x.toString(16); }).join(',')];
      sy.flags = (sy.flags ? sy.flags + '\n' : '') + f.join('\n');
    });
    if (res.snesEcho) L.sys.forEach(function (sy) {
      if (sy.id !== 0x87) return;
      // antiClick=false: o jogo só manda KEY OFF (soltura do próprio chip); o anti-clique do Furnace zerava o ADSR e forçava
      // GAIN de queda a cada fim de nota (som diferente e 4 escritas a mais por nota no registro do SPC)
      var E = res.snesEcho, f = ['antiClick=false', 'echo=true', 'echoVolL=' + E.volL, 'echoVolR=' + E.volR, 'echoDelay=' + E.delay, 'echoFeedback=' + E.fb];
      E.fir.forEach(function (v, i) { f.push('echoFilter' + i + '=' + v); });
      sy.flags = (sy.flags ? sy.flags + '\n' : '') + f.join('\n');
    });
    var hz = res.rateHz === 50 ? 50 : 60;
    // RG: taxa de quadros real da música. Ripados (PSF, SPC...) não informam: o sequenciador do jogo pode rodar a
    // 50 Hz, 240 Hz, ou por tempo. Procura a taxa em que os ataques das notas caem em quadros inteiros
    // (ex.: Warp Room do Crash 3 roda a 50 Hz; a 60 Hz as notas tremiam até 8 ms).
    var hzPhase = 0;
    // "Para editar" no Mega Drive (YM2612, com ou sem SN76489): altura parcial (o modo do DefleMask e dos .fur antigos) e deslizes do
    // chip recuperados como 01xx/02xx/03xx (edPrepara/edEscreve). Molde: projetos do BlueElectric05 com o VGM exportado na época
    var edFM = opts.rowMode === 'editar' && !opts.semDeslize && L.sys.length > 0 && L.sys.every(function (q) { return ehMD(q.id) || q.id === 0x03; }) && L.sys.some(function (q) { return q.id !== 0x03; });
    if (!opts.hz && res.psfOwnHz) hz = res.psfOwnHz;
    else if (!opts.hz && res.gridHz) { hz = res.gridHz; hzPhase = res.gridPh || 0; }   // VGM numa grade própria (PC-98 a 100/s): a mesma do leitor   // PSF do exportador do Tracker: a taxa vem na etiqueta
    // (RG: até 1000 Hz: o IMF do DOS — Wolfenstein 3-D a 700 Hz — tem notas de 5 ms que a 60 Hz viravam outras)
    else if (!opts.hz && res.rateHz > 60 && res.rateHz <= 1000 && res.midi && res.midi.events && (function () {
      // VGM do Furnace em tique rápido: o campo "rate" do cabeçalho é o tique; vale se as escritas caem nessa grade
      var tsR = [], lr = -1;
      res.midi.events.forEach(function (e) { if (e.k !== 'on' && e.k !== 'pitch' && e.k !== 'vol' && e.k !== 'off') return; var tw = e.t / 44100; if (Math.abs(tw - lr) > 0.0001) tsR.push(tw); lr = tw; });
      return tsR.length >= 20 && hzFit(tsR, res.rateHz).fit >= 0.75;
    })()) hz = res.rateHz;
    else if (!opts.hz && res.midi && res.midi.events) {
      var det = detectHz(res.midi.events, hz);
      // (Mega Drive: se as rajadas do driver já dizem 60, uma taxa menor em que as notas também caem não vale: SF II Turbo ia a 40)
      if (det && !(res.hzCerto60 && Math.abs(det.hz - 60) > 0.5 && det.hz < 60)) { hz = det.hz; hzPhase = det.phase; }
    } else if (opts.hz) hz = opts.hz;
    // RG: VGM de driver rápido sem a taxa no cabeçalho (IMF do DOS: Wolfenstein 3-D a 700 Hz): notas mais curtas que um
    // quadro da taxa achada (KEY ON e KEY OFF no mesmo quadro de 60 Hz) viravam outras. Procura a grade fina (até 1000 Hz)
    // onde caem os KEY ON e os KEY OFF; só troca se essas notas curtas passam de 2%
    // (não quando o tique do cabeçalho foi usado: o VGM do Furnace a 120 Hz tem notas cortadas dentro do tique e virava 240;
    // IMF convertido com rate=700 no cabeçalho mas fora da grade ainda precisa da busca)
    if (!opts.hz && !(edFM && res.hzCerto60 && hz === 60) && !(res.rateHz > 60 && hz === res.rateHz) && (!res.format || res.format === 'VGM') && res.midi && res.midi.events && !(typeof self !== 'undefined' && self.RG_NOFASTHZ)) (function () {
      var lastOn = {}, nOn2 = 0, nShort = 0, tsA = [], lt = -1;
      res.midi.events.forEach(function (e) {
        if (e.k === 'on') { lastOn[e.c] = e.t; nOn2++; }
        else if (e.k === 'off' && lastOn[e.c] != null) { if (Math.floor(e.t / 44100 * hz) === Math.floor(lastOn[e.c] / 44100 * hz)) nShort++; lastOn[e.c] = null; }
        else return;
        var tw = e.t / 44100; if (Math.abs(tw - lt) > 0.0002) tsA.push(tw); lt = tw;
      });
      if (nOn2 < 24 || nShort < nOn2 * 0.02) return;
      var head = tsA.filter(function (t) { return t < tsA[0] + 20; }).slice(0, 600), best = null;
      for (var h = Math.max(hz * 2, 200); h <= 1000; h += 0.05) { var f = hzFit(head, h).fit; if (f > 0.9) { best = h; break; } }
      if (best == null) return;
      var top = null; for (var h2 = best - 0.05; h2 <= best + 0.05; h2 += 0.001) { var r = hzFit(tsA, h2); if (!top || r.fit > top.fit) top = { hz: h2, fit: r.fit, phase: r.phase }; }
      if (top && top.fit >= 0.85) { hz = Math.round(top.hz * 100) / 100; hzPhase = hzFit(tsA, hz).phase; }
    })();
    // RG: música de SNES (SPC): o relógio do SNES só dá 8000/n Hz; com 60,00 Hz o SPC exportado tocava a 60,15
    // (8000/133) e ia se adiantando 0,25% (um quarto de segundo em 2 min). usa a taxa que o SNES consegue de verdade
    if (res.format === 'SPC' && !opts.hz) {
      hz = res.spcOwnHz || 8000 / Math.max(1, Math.round(8000 / hz));
      // RG: SPC com tique mais rápido que 60 Hz (o SNES só faz 8000/n): a menor taxa em que TODAS as escritas (notas,
      // altura, volume) caem na grade. SPC do Furnace a 120/250/500/1000 Hz encaixa em cheio; driver de jogo com tempo
      // acumulado não encaixa em nenhuma e fica 60 (teste de ida e volta nas velocidades extremas)
      var tsW = [], lastW = -1;
      res.midi.events.forEach(function (e) { if (e.k !== 'on' && e.k !== 'pitch' && e.k !== 'vol' && e.k !== 'off') return; var tw = e.t / 44100; if (Math.abs(tw - lastW) > 0.0003) tsW.push(tw); lastW = tw; });
      // (SPC do Furnace encaixa 0,81–0,90 na taxa dele; driver de jogo fica abaixo de ~0,55: Turtles 0,52 a 250 Hz)
      // driver de jogo que roda num tique próprio de até 300 Hz (Turtles in Time: 250 Hz) e cujas escritas caem nele
      // razoavelmente (encaixe ≥ 0,45): importa nesse tique — a 60 Hz as notas curtas saíam até 12 ms mais curtas.
      // (acima de 300 Hz o driver do SPC exportado não dá conta; Torchkas roda a 500 Hz sem grade: fica em 60)
      if (!res.spcOwnHz && res.spcTimerHz > 61 && res.spcTimerHz <= 300 && tsW.length >= 40 && hzFit(tsW, hz).fit < 0.75 && hzFit(tsW, res.spcTimerHz).fit >= 0.45) hz = res.spcTimerHz;
      else if (!res.spcOwnHz && tsW.length >= 40 && hzFit(tsW, hz).fit < 0.75) {
        for (var nT = Math.round(8000 / hz) - 1; nT >= 8; nT--) { var hT = 8000 / nT; if (hzFit(tsW, hT).fit >= 0.75) { hz = hT; break; } }
      }
      // e a fase da grade nessa taxa (antes ficava 0 quando os 60 Hz já serviam: notas no meio do tique arredondavam para
      // o lado errado e algumas caíam 1 tique antes; teste de ida e volta do SNES)
      var tsP = [], lastP = -1;
      res.midi.events.forEach(function (e) { if (e.k !== 'on' && e.k !== 'pitch' && e.k !== 'vol' && e.k !== 'off' && e.k !== 'pan') return; var tt = e.t / 44100; if (Math.abs(tt - lastP) > 0.0005) tsP.push(tt); lastP = tt; });
      // o corte entre um quadro e o seguinte vai no vão mais vazio das posições dos ataques dentro do quadro: o driver
      // escreve o KEY ON um pouco depois do tique, e mais tarde quando há muitas vozes (acorde de 8 vozes chegava +0,55
      // quadro e caía no quadro seguinte)
      if (tsP.length) {
        var NB = 40, hb = new Array(NB).fill(0);
        tsP.forEach(function (tt) { var x = tt * hz; hb[Math.floor((x - Math.floor(x)) * NB) % NB]++; });
        var bestB = 0, bestS = 1e9;
        for (var b0 = 0; b0 < NB; b0++) { var sm = 0; for (var q = -2; q <= 2; q++) sm += hb[(b0 + q + NB) % NB]; if (sm < bestS) { bestS = sm; bestB = b0; } }
        hzPhase = (bestB + 0.5) / NB + 0.5;   // round(x - hzPhase) = floor(x - corte)
      }
    }
    var spt = 44100 / hz;
    // (NSF passa pelas mesmas regras do VGM: as escritas são as do chip, sem perda; antes ia pelas do SPC/PSF)
    var fmtV = !res.format || res.format === 'VGM' || /^NSFE?$/.test(res.format);
    envScale = res.envHz ? hz / res.envHz : 1; if (Math.abs(envScale - 1) < 0.01) envScale = 1;
    var pcmData = (typeof RGVGM !== 'undefined' && RGVGM.pcmData) ? RGVGM.pcmData : function () { return null; };
    var pcmBrr = (typeof RGVGM !== 'undefined' && RGVGM.pcmBrr) ? RGVGM.pcmBrr : function () { return null; };
    var pcmRaw = (typeof RGVGM !== 'undefined' && RGVGM.pcmRaw) ? RGVGM.pcmRaw : function () { return null; };
    var pcmMode = (typeof RGVGM !== 'undefined' && RGVGM.pcmMode) ? RGVGM.pcmMode : function () { return null; };

    // batidas do DAC: recortes do fluxo (res.dacHits) quando existirem; senão os 'hit' dos eventos
    var events = res.midi.events;
    if (res.dacHits && res.dacHits.length) {
      events = events.filter(function (e) { return e.k !== 'hit' && !e.dacEnd; })   // (o OFF de fim de disparo é dos disparos do jogo, não dos recortes)
        .concat(res.dacHits.map(function (h) { return { c: 'YM2612 · DAC', t: h.t, k: 'hit', id: h.id }; }))
        .sort(function (a, b) { return a.t - b.t; });
    }
    // (ruído do SN76489 afinado pelo canal 3: aqui é altura como a de qualquer nota)
    if (events.some(function (e) { return e.k === 'nzf'; })) events = events.map(function (e) { return e.k === 'nzf' ? { c: e.c, t: e.t, k: 'pitch', n: e.n } : e; });
    // canal FM com L e R desligados (YM2612/2608/2610): no Furnace o 0800 desses chips quer dizer "os dois lados", e a nota
    // calada no original soava (TMNT Hyperstone Heist, Top Gear 2). Vai com volume 0 enquanto os dois lados estão desligados
    var mudoRe = /^YM(2612|2608|2610B?)\b.* · FM \d$/;
    if (events.some(function (e) { return e.mute && mudoRe.test(e.c); })) {
      var mudoSt = {}, evM = [];
      events.forEach(function (e) {
        if (!mudoRe.test(e.c) || e.k === 'fx' || e.k === 'off') { evM.push(e); return; }
        var mk = e.c + (e.sub != null ? '#' + e.sub : ''), ms = mudoSt[mk] || (mudoSt[mk] = { v: 0, m: false }), era = ms.m;
        if (e.mute != null) ms.m = !!e.mute;
        if (e.v != null) { ms.v = e.v; if (ms.m) { var ec = Object.assign({}, e); ec.v = 0; e = ec; } evM.push(e); return; }
        evM.push(e);
        if (ms.m !== era) evM.push({ c: e.c, t: e.t, k: 'vol', v: ms.m ? 0 : ms.v });
      });
      events = evM;
    }
    // eventos por canal do Furnace
    var per = [], famOfEv = [];
    for (var c = 0; c < L.chans; c++) per.push([]);
    // canal 3 expandido do YM2612 (e.sub = operador): o canal do Furnace aqui é de uma nota só, então fica com
    // a voz que começou primeiro e ignora as outras enquanto ela soa
    var extOwner = {};
    // efeitos globais (LFO do OPN, eco/reverb): repetidos saem na ordem do tempo (os canais são escritos um de cada vez,
    // e comparar com o último valor de outro canal jogava fora trocas reais; Comix Zone perdia o LFO)
    // e várias trocas no mesmo quadro (em canais diferentes) viram só a última: o Furnace aplica na ordem dos canais;
    // e uma troca desfeita em menos de meio quadro (o LFO do Comix Zone desliga e religa em 4 ms) não soa: sai
    var gBy = {};
    events.forEach(function (e) { if (e.k === 'fx' && e.g) (gBy[e.fx] || (gBy[e.fx] = [])).push(e); });
    Object.keys(gBy).forEach(function (code) {
      var arr = gBy[code], prev;
      for (var gi = 0; gi < arr.length; gi++) {
        var ge = arr[gi], gn = arr[gi + 1];
        if (ge.gskip) { ge.gdup = true; continue; }
        if (gn && gn.t - ge.t < spt * 0.5 && gn.v === prev) { ge.gdup = true; gn.gdup = true; gn.gskip = true; continue; }
        if (gn && Math.round(gn.t / spt - hzPhase) === Math.round(ge.t / spt - hzPhase)) { ge.gdup = true; continue; }
        ge.gdup = ge.v === prev; prev = ge.v;
      }
    });
    // RG: efeito global num canal que nunca toca (o volume geral da bateria vem antes do 1º ataque, no Bumbo que não é usado)
    // vai para outro canal do mesmo grupo do chip
    var gAlt = {};
    function gRoute(e) {
      if (gAlt[e.c] !== undefined) return gAlt[e.c];
      var pre = /(FM |ADPCM-A )\d+$/.test(e.c) ? e.c.replace(/\d+$/, '') : e.c.split(' · ').length > 2 ? e.c.replace(/ · [^·]*$/, ' · ') : null, alt = null;
      if (!pre) return (gAlt[e.c] = null);
      Object.keys(L.route).some(function (k) { if (k.indexOf(pre) === 0) { var c2 = chanOf(L, { c: k, k: 'fx' }); if (c2 != null && c2 < L.chans) { alt = c2; return true; } } return false; });
      return (gAlt[e.c] = alt);
    }
    events.forEach(function (e) {
      var ch = chanOf(L, e); if ((ch == null || ch >= L.chans) && e.k === 'fx' && e.g) ch = gRoute(e);
      if (ch == null || ch >= L.chans) return;
      if (e.sub != null) {
        // (cada operador no seu canal)
        if (L.ext3 && L.ext3[e.c]) { per[ch].push({ f: Math.max(0, Math.round(e.t / spt - hzPhase)), e: e }); return; }
        var ow = extOwner[e.c];
        if (e.k === 'on') { if (ow != null && ow !== e.sub) return; extOwner[e.c] = e.sub; }
        else if (ow !== e.sub) return;
        else if (e.k === 'off') delete extOwner[e.c];
      }
      per[ch].push({ f: Math.max(0, Math.round(e.t / spt - hzPhase)), e: e });
    });
    per.forEach(function (l) { l.sort(function (a, b) { return a.f - b.f; }); });
    // RG: FM 6 por baixo do DAC (mesmo canal do Furnace): o que acontece com a nota enquanto a batida toca não se ouve, e um OFF
    // ali calaria a batida; sai tudo menos o pan (vale para os dois). A 'volta' traz o estado completo; sem batida antes, a
    // nota nunca parou e ela sobra
    per.forEach(function (l, ch) {
      if (!l.some(function (x) { return x.e.k === 'hit' && /YM2612 · DAC/.test(x.e.c); })) return;
      var sob = false, dono = false, fimS = 0;   // dono: há nota de FM presa por baixo
      // nota pressionada com a batida tocando: 2Fxx do nosso Furnace (entra sem calar o DAC). Só se ela chega a ser ouvida, e num
      // tique livre (o canal só leva uma nota por tique)
      function porBaixo(x, i) {
        var j, ouve = false;
        for (j = i + 1; j < l.length; j++) { var e = l[j].e, k = e.k; if (!/YM2612 · FM 6/.test(e.c)) continue; if (k === 'volta') { ouve = true; break; } if (k === 'on' || k === 'sob' || k === 'off') break; }
        if (!ouve || opts.rowMode === 'editar') return false;
        var occ = {}; for (var w = Math.max(0, i - 40); w < l.length && l[w].f <= x.f + 6; w++) if (l[w].e.k === 'hit' || (l[w].e.k === 'off' && l[w].e.dacEnd)) occ[l[w].f] = 1;
        for (var g = 0; g < 4; g++) if (!occ[x.f + g] && x.f + g < l[j].f) { x.f += g; x.e = Object.assign({}, x.e, { k: 'sob' }); mexeu = true; return true; }
        return false;
      }
      var mexeu = false;
      per[ch] = l.filter(function (x, i) {
        var e = x.e, k = e.k;
        if (!/YM2612 · FM 6/.test(e.c)) {
          if (k === 'hit') { sob = true; fimS = res.pcm && res.pcm[e.id] ? e.t + res.pcm[e.id].data.length / (e.rate || res.pcm[e.id].rate) * 44100 : 1e18; }
          // o fim do disparo do DAC não pode calar a nota de FM que já tomou o canal (ou que toma neste mesmo tique)
          if (k === 'off' && e.dacEnd) { if (!sob) return false; for (var jd = i + 1; jd < l.length && l[jd].f <= x.f + 1; jd++) if (l[jd].e.k === 'volta' || l[jd].e.k === 'on') return false;
            // com nota de FM presa por baixo, o OFF soltaria a tecla dela: se o sample já está no fim, ele acaba sozinho (Puggsy)
            if (dono) { if (fimS - e.t < 1323) return false; dono = false; } }
          return true;
        }
        if (k === 'on') {
          // nota e batida no mesmo tique: a nota entra por baixo da batida, no tique seguinte
          for (var j0 = i + 1; j0 < l.length && l[j0].f === x.f; j0++) if (l[j0].e.k === 'hit') return (dono = porBaixo(x, i));
          sob = false; dono = true; return true;
        }
        if (k === 'sob') { if (!sob) { dono = false; return false; } return (dono = porBaixo(x, i)); }
        if (k === 'volta') {
          if (!sob) return false;
          for (var j = i + 1; j < l.length && l[j].f === x.f; j++) if (l[j].e.k === 'hit' || l[j].e.k === 'on') return false;
          sob = false; if (!dono) { x.e = Object.assign({}, e, { k: 'on' }); dono = true; } return true;
        }
        if (k === 'off') { dono = false; return !sob; }
        return !sob || k === 'pan' || (k === 'fx' && e.g);
      });
      if (mexeu) per[ch].sort(function (a, b) { return a.f - b.f; });
    });
    // RG: nota de duração zero (KEY ON e OFF no mesmo instante, como a inicialização dos canais no Comix Zone) não soa: sai
    // (antes, com o OFF indo para a linha seguinte, virava uma nota de 1 quadro audível)
    if (fmtV) per.forEach(function (l, ch) {
      for (var i = 0; i + 1 < l.length; i++) {
        var a0 = l[i]; if (a0.e.k !== 'on') continue;
        var j = i + 1; while (j < l.length && l[j].e.k !== 'on' && l[j].e.k !== 'off' && l[j].e.k !== 'hit' && l[j].e.t - a0.e.t < 88) j++;
        if (j < l.length && l[j].e.k === 'off' && l[j].e.t - a0.e.t < 88) { l.splice(i, j - i + 1); i--; }
      }
    });
    // RG: ajuste de parâmetro (FM) menos de meio quadro depois do ataque vai na linha da nota (Thunder Force IV zera o FMS
    // 4 ms depois do KEY ON; com a hora da última escrita do quadro ele caía na linha seguinte)
    if (fmtV) per.forEach(function (l) {
      var onX = null;
      l.forEach(function (x) {
        if (x.e.k === 'on' || x.e.k === 'hit') onX = x;
        else if (x.e.k === 'fx' && !x.e.g && onX && x.f === onX.f + 1 && x.e.t - onX.e.t < spt * 0.5) x.f = onX.f;
      });
      l.sort(function (a, b) { return a.f - b.f; });
    });
    // RG: OFF e o ataque seguinte com mais de meio quadro entre eles que o arredondamento juntou no mesmo quadro (o driver
    // escreve no meio do quadro): a pausa sumiria (Gauntlet IV, PSG). Adianta o OFF 1 quadro se o anterior está livre
    // de notas do canal; senão atrasa o ataque (e o que vem junto com ele naquele quadro)
    if ((fmtV) && !(typeof self !== 'undefined' && self.RG_NOGAPFIX)) per.forEach(function (l) {   // só VGM (SPC/PSF já validados de ouvido)
      for (var i = 0; i + 1 < l.length; i++) {
        var a1 = l[i], b1 = l[i + 1];
        if (a1.e.k !== 'off' || a1.e.auto || (b1.e.k !== 'on' && b1.e.k !== 'hit') || a1.f !== b1.f) continue;
        if ((b1.e.t - a1.e.t) / spt < 0.6 || a1.f === 0) continue;
        var busy = false;
        for (var j = i - 1; j >= 0 && l[j].f >= a1.f - 1; j--) { var kj = l[j].e.k; if (l[j].f === a1.f - 1 && (kj === 'on' || kj === 'hit' || kj === 'off')) busy = true; }
        if (!busy) { a1.f--; continue; }
        var nb = false; for (var q = i + 2; q < l.length && l[q].f <= b1.f + 1; q++) { var kq = l[q].e.k; if (l[q].f === b1.f + 1 && (kq === 'on' || kq === 'hit' || kq === 'off')) nb = true; }
        if (!nb) for (var q2 = i + 1; q2 < l.length && l[q2].f === a1.f; q2++) l[q2].f++;
      }
      l.sort(function (a, b) { return a.f - b.f || (a.e.t - b.e.t); });
    });
    // RG: S-DSP com volume no passo exato do registrador: os degraus pequenos (menos de 2%) no meio de um crescendo
    // são jogados fora (encheriam o SPC), mas o valor em que o volume PARA fica (antes o crescendo parava 1 degrau abaixo)
    per.forEach(function (l, ch) {
      var Fp = L.fam[ch]; if (!Fp || Fp.pan !== 'lr' || Fp.psx) return;   // (PSF: 2 MB de RAM, guarda todos)
      var kept = null, out = [];
      for (var i = 0; i < l.length; i++) {
        var x = l[i];
        if (x.e.k === 'on') kept = x.e.v;
        if (x.e.k !== 'vol') { out.push(x); continue; }
        var nx = null; for (var j = i + 1; j < l.length; j++) { var k = l[j].e.k; if (k === 'vol' || k === 'on' || k === 'off' || k === 'hit') { nx = l[j]; break; } }
        var stable = !nx || nx.e.k !== 'vol' || nx.f - x.f >= 4;
        if (kept == null || Math.abs(x.e.v - kept) > 0.02 || stable) { out.push(x); kept = x.e.v; }
      }
      per[ch] = out;
    });

    // ---- instrumentos, wavetables e samples ----
    var insList = [], insBy = {}, smpList = [], smpBy = {}, waves = [], waveBy = {};
    var cnt = {};
    function nameFor(kind, t) { cnt[kind] = (cnt[kind] || 0) + 1; return kind + ' ' + cnt[kind] + (t && t.role ? ' · ' + role(t.role) : ''); }
    function waveIdx(t) {
      var sp = t.chipKind === 'n163' ? [(t.raw || t.tbl).length, 15] : WAVE_SPEC[t.chipKind]; if (!sp || !t.tbl) return null;
      var src = t.raw || t.tbl, mx = t.raw ? (t.rmax || 15) : 15, wd = sp[0], hi = sp[1], dv = [];
      for (var i = 0; i < wd; i++) { var v = src[Math.floor(i * src.length / wd)]; dv.push(Math.max(0, Math.min(hi, Math.round(v * hi / mx)))); }
      var key = t.chipKind + ':' + dv.join(',');
      if (waveBy[key] == null) { waveBy[key] = waves.length; waves.push({ data: dv, max: hi }); }
      return waveBy[key];
    }
    function addSample(key, mk) {
      if (smpBy[key] != null) return smpBy[key];
      var s = mk(); if (!s) return null;
      s.name = s.name || tr('Sample ', 'Sample ') + (smpList.length + 1);
      smpBy[key] = smpList.length; smpList.push(s); return smpBy[key];
    }
    // sample de um timbre "pcm": taxa C-4 para a nota escrita soar na altura certa
    function pcmSample(t, fam) {
      return addSample('p' + t.pcmId + ':' + (fam.fixed || 0), function () {
        var d = pcmData(t.pcmId); if (!d || !d.length) return null;
        var rate = t.rate, loop = t.loop;
        if (fam.dpcm) { var rd = pcmRaw(t.pcmId); if (rd && rd.k === 1) return { data: d, raw: rd.b, rawK: 1, rate: rate, c4: rate, loop: loop, name: 'DPCM ' + (smpList.length + 1) }; }
        // RG: ADPCM-A/B com os bytes originais (o Furnace usa direto); o ADPCM-A toca na taxa fixa do chip, que é a mesma
        var raw = (fam.it === 37 || fam.it === 38 || fam.it === 35 || fam.it === 36) ? pcmRaw(t.pcmId) : null;
        if (raw && raw.k !== (fam.it === 37 ? 5 : fam.it === 38 ? 6 : 10)) raw = null;
        // (OKI: o chip toca na taxa dele, que o 20xx/21xx e o relógio reproduzem: os bytes vão como estão)
        if (raw && fam.fixed && fam.it !== 35 && fam.it !== 36) { if (Math.abs(rate - fam.fixed) < 2) rate = fam.fixed; else raw = null; }
        // (OKIM6295: o Furnace grava o fim da frase como começo + tamanho, e o chip toca o byte do fim também: um byte a
        // mais. A frase original já inclui o byte do fim, então ele sai do sample)
        if (raw && fam.it === 36 && raw.b.length > 1) { raw = { b: raw.b.subarray(0, raw.b.length - 1), k: raw.k }; d = d.subarray(0, Math.min(d.length, raw.b.length * 2)); }
        if (raw) { var c4r = t.base != null && !fam.fixed ? rate * Math.pow(2, (60 - t.base) / 12) : rate;
          return { data: d, raw: raw.b, rawK: raw.k, rate: rate, c4: c4r, loop: loop, name: (t.chip || '') + ' ' + (t.base == null ? tr('bateria', 'drum') : tr('sample', 'sample')) + ' ' + (smpList.length + 1) }; }
        // (OKI: sem reamostrar — a taxa do chip segue a do arquivo pelo 20xx/21xx e o relógio)
        if (fam.fixed && fam.it !== 35 && fam.it !== 36) { d = resample(d, rate, fam.fixed); loop = loop >= 0 ? Math.round(loop * fam.fixed / rate) : -1; rate = fam.fixed; }
        var c4 = t.base != null && !fam.fixed ? rate * Math.pow(2, (60 - t.base) / 12) : rate;
        // SNES: o sample vai nos bytes BRR originais (decodificar e recomprimir mudava o som: o compressor do Furnace realça os
        // agudos pensando em gravação comum, e num sample que já é do SNES isso somava — um ficava 2,6x mais alto)
        var brr = fam.it === 29 && !fam.fixed ? pcmBrr(t.pcmId) : null;
        var md = pcmMode(t.pcmId);   // (SCSP: tipo do loop e 8 bits)
        return { data: d, brr: brr, rate: rate, c4: c4, loop: loop, lmode: md ? md.lmode : 0, pcm8: md && md.pcm8 && !fam.fixed, name: (t.chip || '') + ' ' + (t.base == null ? tr('bateria', 'drum') : tr('sample', 'sample')) + ' ' + (smpList.length + 1) };
      });
    }
    function insFor(t, fam, chIdx, fixBlk) {
      if (!t && fam === FAM.oplDrum) t = DEF_OPL;
      if (!t && fam === FAM.opllDrum) t = DEF_OPLL;
      if (!t) return null;
      if (fam.alt && t.type === 'pcm') return insFor(t, fam.alt, chIdx);
      var key;
      if (fam === FALLBACK_FAM && t.type !== 'pcm') {
        // timbre de chip sem equivalente: vira sample
        key = 'fbk:' + (t.pcmId || JSON.stringify([t.type, t.alg, t.ops, t.tbl, t.wave]));
        if (insBy[key] == null) {
          var si;
          if (t.type === 'pcm') si = pcmSample(t, fam);
          else si = addSample(key, function () { var r = t.type === 'opx' ? renderOPX(t, 32000) : renderWave(t); r.c4 = r.base != null ? r.rate * Math.pow(2, (60 - r.base) / 12) : r.rate; r.name = (t.chip || '') + ' ' + (smpList.length + 1); return r; });
          if (si == null) return null;
          insBy[key] = insList.length; insList.push({ t: t, name: nameFor(t.type === 'opx' ? 'FM' : 'Sample', t), x: { kind: 'smp', it: fam.it, smp: si } });
        }
        return insBy[key];
      }
      if (fam.ins === 'smp') {
        if (t.type !== 'pcm') return null;
        var si2 = pcmSample(t, fam); if (si2 == null) return null;
        key = 's' + fam.it + ':' + si2 + (t.env ? ':' + t.env.join(',') : '');
        // envelope do chip (ADSR do PlayStation): macros EX1/EX2 de um valor só (16 bits), o Furnace escreve no registrador
        var envMac = t.env ? [[5, [t.env[0] << 16 >> 16], 2], [6, [t.env[1] << 16 >> 16], 2]] : null, snEnv = null;
        // SNES: o envelope vai no bloco do instrumento (ADSR ou GAIN) e o eco da voz no macro especial (EX1, bit 2)
        if (t.env && fam.it === 29) {
          var a1 = t.env[0], a2 = t.env[1], gn = t.env[2], gm = 0, gv = gn & 127;
          if (gn & 0x80) { gm = [4, 5, 6, 7][(gn >> 5) & 3]; gv = gn & 31; }
          snEnv = { a: a1 & 15, d: (a1 >> 4) & 7, s: (a2 >> 5) & 7, r: a2 & 31, useEnv: !!(a1 & 0x80), gm: gm, gain: gv };
          // eco explícito nos dois sentidos: sem o macro, o canal continuava com o eco da nota anterior
          // especial (EX1): 1 ruído, 2 eco, 4 modulação de altura, 8/16 inversão direita/esquerda
          envMac = [[5, [(t.env[3] ? 2 : 0) | (t.env[4] ? 1 : 0) | (t.env[6] ? 4 : 0) | (t.env[7] || 0)], 0]];
          // voz tocando o gerador de ruído do SNES (NON): ruído ligado (bit 0 do especial) e a frequência dele no macro duty
          if (t.env[4]) envMac.push([2, [t.env[5] || 0], 0]);
        }
        if (insBy[key] == null) { insBy[key] = insList.length; insList.push({ t: t, name: nameFor(t.base == null ? tr('Bateria', 'Drum') : 'Sample', t), x: { kind: 'smp', dpcm: !!(fam.dpcm && smpList[si2].rawK === 1), it: fam.dpcm && smpList[si2].rawK === 1 ? 34 : fam.it, smp: si2, mac: envMac, sn: snEnv } }); }
        return insBy[key];
      }
      if (fam.ins === 'rhythm') {
        key = 'rhythm'; if (insBy[key] == null) { insBy[key] = insList.length; insList.push({ t: t, name: tr('Bateria interna', 'Rhythm'), x: { kind: 'rhythm', it: 37 } }); }
        return insBy[key];
      }
      if (fam.ins === 'fm') {
        if (t.type !== 'fm') return null;
        key = 'f' + fam.it + '|' + [t.alg, t.fb, t.ams, t.fms].join(',') + '|' + t.ops.map(function (o) { return [DT[o.dt & 7], o.mul, o.tl, o.ks, o.ar, o.am ? 1 : 0, o.d1r, o.d2r, o.sl, o.rr, o.ssg & 15, o.dt2 & 3].join(','); }).join('|');
        if (insBy[key] == null) { insBy[key] = insList.length; insList.push({ t: t, name: nameFor('FM', t), x: { it: fam.it } }); }
        return insBy[key];
      }
      if (fam.ins === 'opl') {
        if (t.type !== 'opl') return null;
        key = 'o' + fam.it + '|' + JSON.stringify([t.alg, t.fb, t.four, t.ops, t.opllInst || 0, t.sus || 0, t.drum == null ? -1 : t.drum]) + (fixBlk ? '|b' + fixBlk : '');
        if (insBy[key] == null) { insBy[key] = insList.length; insList.push({ t: t, name: nameFor('FM', t) + (fixBlk ? ' (' + tr('bloco ', 'block ') + (fixBlk - 1) + ')' : ''), x: { it: fam.it, blk: fixBlk || 0 } }); }
        return insBy[key];
      }
      // PSG
      if (t.type !== 'psg') return null;
      var wi = t.wave === 'wave' && !fam.lynx ? waveIdx(t) : null;
      key = 'g' + fam.it + '|' + t.wave + '|' + t.nmode + (t.c3 ? ':c3' : '') + (t.na ? ':na' + t.na.join(',') : '') + (t.nmm ? ':nm' + t.nmm.join('') : '') + '|' + (wi == null ? '' : wi) + '|' + (t.mk && fam.lynx ? t.mk.duty + ':' + t.mk.lfsr : '') + '|' + (fam.nes && fixBlk === 'hw' ? 'hw' : (t.env || []).map(function (v) { return Math.round(v * fam.vmax); }).join(',')) + '|' + (t.duty || []).join(',');
      if (insBy[key] == null) {
        insBy[key] = insList.length;
        // Lynx: o som vem do LFSR (realimentação no macro de duty, valor inicial no EX1), não de uma wavetable
        var lx = fam.lynx && t.mk ? [[2, [t.mk.duty], 2], [5, [t.mk.lfsr], 2]] : null;
        insList.push({ t: t, name: nameFor(t.wave === 'noise' ? tr('Ruído', 'Noise') : t.wave === 'wave' ? tr('Onda', 'Wave') : 'PSG', t), x: { it: fam.it, wave: lx ? null : wi, vmax: fam.vmax, mac: lx, hw: !!(fam.nes && fixBlk === 'hw') } });
      }
      return insBy[key];
    }
    // DAC do YM2612 (batidas recortadas)
    var hitSmp = {};
    function hitIns(id) {
      if (hitSmp[id] != null) return hitSmp[id];
      var p = res.pcm && res.pcm[id]; if (!p) return (hitSmp[id] = null);
      var si = addSample('dac:' + id, function () { return { data: p.data, rate: p.rate, c4: p.rate, u8: true, loop: p.loop ? 0 : -1, name: tr('Bateria ', 'Drum ') + (smpList.length + 1) }; });
      hitSmp[id] = insList.length; insList.push({ t: null, name: tr('Bateria ', 'Drum ') + (cnt.dac = (cnt.dac || 0) + 1), x: { kind: 'smp', it: 4, smp: si } });
      return hitSmp[id];
    }
    // RG: OPL/OPLL: o Furnace escolhe o bloco pelo tamanho da frequência (F-num entre 343 e 685 no OPL, 171 e 342 no
    // OPLL); um F-num original acima disso e ímpar não cabe (perde o último bit: até 5 cents no OPLL, 2,5 no OPL — Doom,
    // Phantasy Star). Nessas notas o instrumento leva o bloco original fixo (campo "block" do instrumento)
    var oplSysOf = []; L.sys.forEach(function (sy) { for (var k = 0; k < sy.n; k++) oplSysOf.push(sy.opl || null); });
    function oplFixBlk(c, e) {
      var o = oplSysOf[c]; if (!o || e.fn == null || !e.fn || L.fam[c].ins !== 'opl' || opts.rowMode === 'editar') return 0;
      var v = e.fn * Math.pow(2, e.blk), k = Math.floor(v / o.cnum); if (k > 0) { var nb = 0; while (k) { nb++; k >>= 1; } k = nb; } if (k > 7) k = 7;
      var fn = Math.floor(v / Math.pow(2, k));
      return fn <= o.fmax && fn * Math.pow(2, k) === v ? 0 : e.blk + 1;
    }
    // instrumento de cada nota (na ordem do tempo)
    // (OPL: altura que sai do alcance do bloco fixo da nota — o jogo trocou de bloco no meio dela, Phantasy Star "Cave" —
    // vira troca de instrumento sem ataque para a variante com o bloco que serve)
    function oplBlkOk(c, e, fb) {
      var o = oplSysOf[c]; if (!o || !fb || e.fn == null) return true;
      var v = e.fn * Math.pow(2, e.blk), b = Math.pow(2, fb - 1), fn = v / b;
      return fn === Math.floor(fn) && fn <= o.fmax;
    }
    for (c = 0; c < L.chans; c++) { var curTb = null, curFix = 0; per[c].forEach(function (x) {
      var e = x.e;
      if (e.k === 'hit') x.ins = hitIns(e.id);
      else if (e.k === 'on' || e.k === 'swap' || e.k === 'volta' || e.k === 'sob') { x.fixBlk = oplFixBlk(c, e); x.hw = !!(e.hw && L.fam[c].nes && opts.rowMode !== 'editar'); x.ins = insFor(e.tb, L.fam[c], c, x.hw ? 'hw' : x.fixBlk); curTb = e.tb; curFix = x.fixBlk; }
      else if (e.k === 'pitch' && curTb && e.fn != null && oplSysOf[c] && !oplBlkOk(c, e, curFix)) {
        var nf = oplFixBlk(c, e);
        x.e = Object.assign({}, e, { k: 'swap', tb: curTb }); x.fixBlk = nf; x.ins = insFor(curTb, L.fam[c], c, nf); curFix = nf;
      }
    }); }
    if (smpList.length > 255) throw new Error(tr('Samples demais para um módulo (', 'Too many samples for one module (') + smpList.length + ').');
    if (insList.length > 255) {
      // limite do módulo: os instrumentos de PSG mais raros juntam com o primeiro do mesmo tipo
      var uses = new Array(insList.length).fill(0);
      per.forEach(function (l) { l.forEach(function (x) { if (x.ins != null) uses[x.ins]++; }); });
      var ord = insList.map(function (_, i) { return i; }).sort(function (a, b) { return uses[b] - uses[a]; });
      var keep = {}, remap = {}, kept = [];
      ord.forEach(function (i, k) { if (k < 255) { keep[i] = kept.length; kept.push(insList[i]); } });
      ord.forEach(function (i) { if (keep[i] == null) { var it = insList[i].x.it, alt = kept.findIndex(function (y) { return y.x.it === it && y.x.kind === insList[i].x.kind; }); remap[i] = alt >= 0 ? alt : 0; } else remap[i] = keep[i]; });
      per.forEach(function (l) { l.forEach(function (x) { if (x.ins != null) x.ins = remap[x.ins]; }); });
      insList = kept;
    }

    // RG: loop de música ripada (o formato não marca): acha onde a música se repete e grava o loop no lugar certo,
    // em vez de tocar a gravação inteira e parar seco (era o que cortava o PSF exportado no fim)
    // RG: vibrato feito pelo driver do jogo (altura subindo e descendo centenas de vezes por segundo) vira o vibrato do próprio
    // Furnace (04xy + forma E3): liso a cada tique e sem encher os padrões. por nota, nos canais de sample: acha os picos e vales
    // da altura; com 2 ciclos ou mais, período e profundidade regulares, troca essas mudanças por um evento 'vib' com o centro.
    // (SPC do Torchkas, canal 6: triângulo de ±30 cents a 5,6 Hz; antes saía em degraus de 2 tiques)
    if (!opts.noVibrato) per.forEach(function (l, ch) {
      var Fv = L.fam[ch]; if (!Fv) return;
      // RG: no modo "para editar" também o FM do OPN (Mystic Cave do Sonic 2: vibrato do driver quadro a quadro virava degraus
      // de linha de ~6 quadros); no fiel a linha é de 1 quadro e as mudanças já saem como estão
      if (Fv.ins !== 'smp' && !(edFM && Fv === FAM.sn) && !(Fv === FAM.fm && opts.rowMode === 'editar' && !(typeof self !== 'undefined' && self.RG_NOFMVIB))) return;
      var out = [], i = 0;
      while (i < l.length) {
        var x = l[i]; out.push(x);
        if (x.e.k !== 'on') { i++; continue; }
        var j = i + 1, ps = [];
        while (j < l.length && l[j].e.k !== 'on' && l[j].e.k !== 'hit' && l[j].e.k !== 'off') { if (l[j].e.k === 'pitch') ps.push(j); j++; }
        // RG: a nota pode trocar de altura sem novo ataque e o vibrato continuar (Torchkas, voz 2 aos 72 s: ~70 -> 63 -> 73
        // com vibrato o tempo todo): divide nos saltos (> 1,5 semitom) e acha o vibrato de cada trecho, cada um com o seu centro
        // (antes o trecho todo virava um vibrato só e a nota ficava parada)
        var segs = [], sg = [];
        // (o limite do salto acompanha o tamanho dos passos do vibrato: o Mystic Cave do Sonic 2 troca de nota em legato com
        // saltos de 1 semitom no meio de um vibrato de passos de 0,15; com 1,5 fixo a frase inteira virava um vibrato só)
        var stp = []; ps.forEach(function (k, n) { if (n) stp.push(Math.abs(l[k].e.n - l[ps[n - 1]].e.n)); });
        stp.sort(function (a1, b1) { return a1 - b1; });
        var jumpLim = Fv === FAM.fm && stp.length ? Math.min(1.5, Math.max(0.6, 3 * stp[stp.length >> 1])) : 1.5;   // (só no FM: o SNES fica como estava)
        ps.forEach(function (k, n) { if (n && Math.abs(l[k].e.n - l[ps[n - 1]].e.n) > jumpLim) { segs.push(sg); sg = []; } sg.push(k); });
        if (sg.length) segs.push(sg);
        var vibOf = {}, anyVib = false;   // índice do 1º ponto de cada trecho -> vibrato do trecho
        var stopAt = {}, prevV = null;   // trecho sem vibrato depois de um com: desliga (0400) no salto
        segs.forEach(function (sq) {
          var v = sq.length >= 8 ? findVib(sq.map(function (k) { return { f: l[k].f, n: l[k].e.n }; }), hz, Fv === FAM.fm) : null;
          if (v) { v.from = l[sq[0]].f; v.to = l[sq[sq.length - 1]].f; sq.forEach(function (k) { vibOf[k] = v; }); anyVib = true; }
          else if (prevV) stopAt[sq[0]] = true;
          prevV = v;
        });
        if (anyVib) {
          x.e = Object.assign({}, x.e, { hasVib: true });
          for (var k = i + 1; k < j; k++) {
            var vb = vibOf[k];
            if (stopAt[k]) { out.push({ f: l[k].f, e: { k: 'vib', c: x.e.c, n: l[k].e.n, rate: 0, depth: 0, fine: 15, shape: 3, t: l[k].e.t } }); continue; }
            if (l[k].e.k === 'pitch' && vb && l[k].f >= vb.f0) {
              if (l[k].f === vb.f0 && !vb.done) { vb.done = true; out.push({ f: vb.f0, e: { k: 'vib', c: x.e.c, n: vb.center, rate: vb.rate, rfr: vb.rfr || 0, p0: vb.p0, depth: vb.depth, fine: vb.fine, shape: vb.shape, t: l[k].e.t } }); }
              continue;
            }
            out.push(l[k]);
          }
        } else for (var k2 = i + 1; k2 < j; k2++) out.push(l[k2]);
        i = j;
      }
      per[ch] = out;
    });
    // RG: portamento do driver (altura deslizando tique a tique até outra nota) vira o portamento do Furnace (03xx com a nota
    // de destino): sai liso em vez de degraus de uma linha (SPC do Torchkas aos 27 s: vozes 7 e 8 deslizam 2 semitons em
    // ~100 ms e saíam em 3 degraus, um "som estranho"). velocidade 03xx = 1/32 de semitom por tique (altura linear, x4)
    per.forEach(function (l, ch) {
      var Fg = L.fam[ch]; if (!Fg || Fg.pan !== 'lr') return;
      if (Fg.raw20 && opts.rowMode !== 'editar') return;   // SegaPCM no fiel: o delta cru de cada quadro já é exato
      var out = [], i = 0, cur = null;
      while (i < l.length) {
        var x = l[i], k = x.e.k;
        if (k === 'on') { cur = x.e.n; out.push(x); i++; continue; }
        if (k === 'off' || k === 'hit' || k === 'vib') { cur = null; out.push(x); i++; continue; }
        if (k !== 'pitch' || cur == null) { out.push(x); i++; continue; }
        // corrida de mudanças de altura no mesmo sentido, uma a cada 1-2 tiques
        var dir = Math.sign(x.e.n - cur), j = i, idx = [], last = cur;
        while (j < l.length) {
          var y = l[j], ky = y.e.k;
          if (ky === 'on' || ky === 'off' || ky === 'hit' || ky === 'vib') break;
          if (ky === 'pitch') {
            if (!dir || Math.sign(y.e.n - last) !== dir || (idx.length && y.f - l[idx[idx.length - 1]].f > 2)) break;
            // salto bem maior que os passos do deslize = nota nova no fim (baixo do Torchkas aos 20 s: desliza 52,7 -> 49,1 e
            // pula para 46,7); fica de fora do portamento
            if (idx.length >= 2 && Math.abs(y.e.n - last) > Math.max(1, 3 * Math.abs(last - cur) / idx.length)) break;
            idx.push(j); last = y.e.n;
          }
          j++;
        }
        var tot = last - cur, ticks = idx.length ? l[idx[idx.length - 1]].f - x.f + 1 : 0;
        // (deslize rápido, de 1-2 tiques, também vale se for de 1 semitom ou mais: drivers a 250 Hz derrubam a nota 4 semitons
        // em 20 ms; em degraus de linha levava 100 ms — Turtles in Time, Sewer Surfin' aos 18,7 s)
        if (idx.length >= 3 && ((Math.abs(tot) >= 0.4 && ticks >= 3) || (Math.abs(tot) >= 1 && ticks >= 1))) {
          var jEnd = idx[idx.length - 1];
          out.push({ f: x.f, e: { k: 'glide', c: x.e.c, n: last, tot: Math.abs(tot), ticks: ticks, speed: Math.max(1, Math.round(Math.abs(tot) * 32 / ticks)), t: x.e.t } });
          for (var q = i; q <= jEnd; q++) if (l[q].e.k !== 'pitch') out.push(l[q]);
          // desliga o 03 com folga (o Furnace começa o deslize no início da linha/atraso e precisa chegar ao destino),
          // mas antes da próxima mudança de altura do canal
          var fe = l[jEnd].f + 1 + ticks, cut = false;
          for (var q2 = jEnd + 1; q2 < l.length; q2++) {
            var kq = l[q2].e.k;
            // a nota acaba (OFF) ou vem outra antes: não precisa desligar o 03 (a nota nova já desliga); escrever a nota de
            // destino na linha do OFF apagava o OFF (ida e volta do PSF a 120 Hz, vibrato enorme lido como deslizes)
            if ((kq === 'off' && !l[q2].e.auto) || kq === 'on' || kq === 'hit') { if (l[q2].f <= fe) cut = true; break; }
            if (kq === 'pitch' || kq === 'vib' || kq === 'glide') { fe = Math.min(fe, l[q2].f); break; }
          }
          if (!cut) out.push({ f: fe, e: { k: 'glideEnd', c: x.e.c, t: l[jEnd].e.t } });
          cur = last; i = jEnd + 1; continue;
        }
        cur = x.e.n; out.push(x); i++;
      }
      per[ch] = out;
    });
    // ── "Para editar" no Mega Drive: a curva de altura de cada nota vira os efeitos que um músico usaria ──
    // Linha a linha, simula o Furnace (altura parcial: nota -> F-Num/bloco, 01/02 andam no F-Num a cada tique, na troca de oitava o
    // bloco muda) e fica com o que chega mais perto da curva original gastando menos efeitos: manter o deslize, mudar a velocidade,
    // parar, 03xx até a nota, ou nota nova em legato.
    var edSegs = null, edPausa = false;
    function edPrepara() {
      edSegs = [];
      per.forEach(function (l, ch) {
        edSegs.push([]); if (L.fam[ch] !== FAM.fm) return;
        var i = 0, out = [];
        while (i < l.length) {
          var x = l[i];
          if (x.e.k !== 'on' || !(x.e.n > 0) || x.e.noise || !x.e.tb || x.e.tb.type !== 'fm') { out.push(x); i++; continue; }
          var j = i + 1, ok = true, offF = null;
          while (j < l.length && l[j].e.k !== 'on' && l[j].e.k !== 'hit') {
            var k = l[j].e.k; if (k === 'off') { if (offF == null) offF = l[j].f; } else if (k !== 'pitch' && k !== 'vol' && k !== 'pan' && k !== 'fx') ok = false; j++;
          }
          if (!ok) { while (i < j) out.push(l[i++]); continue; }
          var f1 = j < l.length ? l[j].f : (offF != null ? offF + 1 : x.f + 1), pts = [{ f: x.f, n: x.e.n }];
          out.push(x);
          for (var q = i + 1; q < j; q++) { if (l[q].e.k === 'pitch') { if (l[q].f <= pts[pts.length - 1].f) pts[pts.length - 1].n = l[q].e.n; else pts.push({ f: l[q].f, n: l[q].e.n }); } else out.push(l[q]); }
          if (offF != null && f1 > offF + Math.round(hz * 0.25)) f1 = offF + Math.round(hz * 0.25);   // (soltura: um quarto de segundo basta)
          var vp = [{ f: x.f, v: x.e.v }];
          for (q = i + 1; q < j; q++) if (l[q].e.k === 'vol' && (offF == null || l[q].f < offF)) { if (l[q].f <= vp[vp.length - 1].f) vp[vp.length - 1].v = l[q].e.v; else vp.push({ f: l[q].f, v: l[q].e.v }); }
          edSegs[ch].push({ f0: x.f, f1: Math.max(f1, x.f + 1), off: offF, pts: pts, vp: vp, x: x, xo: l.slice(i + 1, j).find(function (y) { return y.e.k === 'off'; }), nx: j < l.length ? l[j] : null });
          i = j;
        }
        per[ch] = out;
      });
    }
    // a grade pode encostar notas no começo da linha depois do edPrepara: segue a posição final
    function edAcerta() {
      edSegs.forEach(function (sg, ch) {
        var em = new Map(); per[ch].forEach(function (x) { em.set(x.e, x.f); });   // (o ajuste cria itens novos, o evento é o mesmo)
        var de = function (x) { return x && em.has(x.e) ? em.get(x.e) : null; };
        sg.forEach(function (g) {
          var a = de(g.x), o = de(g.xo), n = de(g.nx); if (a == null) return;
          g.pts[0].f = Math.min(a, g.pts[0].f); g.vp[0].f = Math.min(a, g.vp[0].f);
          g.f0 = a; if (o != null) g.off = Math.max(a, o);
          if (n != null && (g.f1 === g.nx.f || g.f1 > n)) g.f1 = n;
          g.f1 = Math.max(g.f1, a + 1);
        });
      });
    }
    function edEscreve() {
      var CLK = 0; L.sys.forEach(function (q) { if (q.id !== 0x03) CLK = (q.fm && q.fm.ck) || 7670454; });
      var XT = 32 * 9437184 / CLK, D0 = 9440540 / CLK, bot = Math.floor(440 * Math.pow(2, 0.25) * D0), top = Math.floor(880 * Math.pow(2, 0.25) * D0);
      function hzDe(n) { return 440 * Math.pow(2, (n - 69) / 12); }
      var baseT = {};
      function base(b) {
        if (baseT[b] != null) return baseT[b];
        var N = b + 48, bf = Math.floor(440 * Math.pow(2, (N - 57) / 12) * D0 + 1e-6), blk = Math.max(0, Math.min(7, Math.floor((N - 60) / 12)));
        bf >>= blk; while (bf > 0 && bf < bot && blk > 0) { bf <<= 1; blk--; } while (blk < 7 && bf > top) { bf >>= 1; blk++; } if (bf > 2047) bf = 2047;
        return (baseT[b] = bf | (blk << 11));
      }
      function raz(f) { return Math.round(1024 * Math.pow(2, f / 1536)); }
      function X(s) { return ((s.b & 0x7ff) * raz(s.f) >> 10) * Math.pow(2, s.b >> 11); }   // (F-Num << bloco)
      function anda(s) {   // um tique de deslize
        if (s.p != null) { s.b = s.p; s.p = null; s.pp = 1; }
        if (!s.v) return;
        var nb, v = Math.abs(s.v), dest = s.dest != null ? base(s.dest) : (s.v > 0 ? 0x3fff : edPausa ? base(12) : 20), up = dest > s.b;
        if (s.dest == null) up = s.v > 0;
        if (s.dest == null && (up ? s.b >= dest : s.b <= dest)) return;
        nb = up ? s.b + v : s.b - v; if (s.dest == null && !up && nb < dest) { s.b = dest; return; }
        if (s.dest != null && (up ? nb >= dest : nb <= dest)) { s.b = dest; s.v = 0; s.dest = null; s.n = s.nd; return; }
        if (nb < 0) nb = 0; if (nb > 0x3fff) nb = 0x3fff;
        if (!s.pp) {
          if ((nb & 0x7ff) > top && (nb & 0xf800) < 0x3800) { if (edPausa) { s.p = bot | ((nb + 0x800) & 0xf800); return; } nb = ((nb & 0x7ff) >> 1) | ((nb + 0x800) & 0xf800); }
          if ((nb & 0x7ff) < bot && (nb & 0xf800) > 0) { if (edPausa) { s.p = (top - 1) | ((nb - 0x800) & 0xf800); return; } nb = ((nb & 0x7ff) << 1) | ((nb - 0x800) & 0xf800); }
        }
        s.pp = 0; s.b = nb;
      }
      function cp(s) { return { b: s.b, f: s.f, v: s.v, n: s.n, dest: s.dest, nd: s.nd, p: s.p, pp: s.pp }; }
      function rowT0(r) { return Math.floor(r / G.length) * G.P + G.st[r % G.length] - lead; }
      function canal(ch, segs, grava) {
        var S = { b: base(60), f: 0, v: 0, n: 60, dest: null, p: null, pp: 0 }, custoT = 0, feitos = [], usadas = {};
        segs.forEach(function (sg) {
          var P0 = pos(sg.f0), P1 = pos(Math.max(sg.f0, sg.f1 - 1)), T = [], a = 0, i;
          for (i = sg.f0; i < sg.f1; i++) { while (a + 1 < sg.pts.length && sg.pts[a + 1].f <= i) a++; T.push(hzDe(sg.pts[a].n) * XT); }
          var offR = sg.off != null ? pos(sg.off).r : 1e9;
          for (var r = P0.r; r <= Math.min(P1.r, lastRow); r++) {
            var c0 = grid[ch].get(r), on = r === P0.r, d0 = on ? (c0 && c0.fx[0xED] || 0) : 0, t0 = on ? sg.f0 : Math.max(sg.f0, rowT0(r)), nx = rowT0(r + 1);
            var t1 = Math.min(sg.f1, nx), t2 = Math.min(sg.f1, rowT0(r + 2)); if (t1 <= t0) continue;
            if (!on && c0 && c0.note != null && c0.note !== 180 && c0.fx[0xEA] !== 0xFF) break;   // (linha do ataque seguinte)
            var ouve = sg.off == null || t0 < sg.off;   // (depois do OFF vale pouco)
            var livre = on || (ouve && r !== offR && !(c0 && c0.note != null));   // (linha com OFF ou outra coisa: só dá para mexer no deslize)
            function erro(s, x0) {   // média dos cents nesta linha, com um peso da próxima
              var e = 0, w = 0, mx = 0;
              for (var t = x0; t < t2; t++) { anda(s); if (t === t1 - 1) s.fim = cp(s); var u = t - sg.f0, x9 = Math.max(1, X(s)), c = Math.abs(1200 * Math.log2(x9 / T[u]));
                // no meio de um deslize rápido, 1 tique antes ou depois não se ouve: deixa escrever a nota redonda
                if (c > 6 && u + 1 < T.length) {
                  var g0 = u ? Math.log2(T[u] / T[u - 1]) * 1200 : 0, g1 = Math.log2(T[u + 1] / T[u]) * 1200;
                  if (g0 * g1 >= 0 && Math.max(Math.abs(g0), Math.abs(g1)) > 30 && (u || Math.abs(g1) > 30)) {   // (a troca de oitava segura a altura por 1 tique)
 if (u) c = Math.min(c, 5 + Math.abs(1200 * Math.log2(x9 / T[u - 1]))); c = Math.min(c, 5 + Math.abs(1200 * Math.log2(x9 / T[u + 1]))); if (!u) c *= 0.12; /* o 1º tique do ataque já escorregando */ }
                } else if (c > 6 && u && u + 1 === T.length && Math.abs(Math.log2(T[u] / T[u - 1])) * 1200 > 30) c = Math.min(c, 5 + Math.abs(1200 * Math.log2(x9 / T[u - 1])));
                c = Math.min(400, c); var q = (t < t1 ? 1 : 0.35) * (sg.off != null && t >= sg.off ? 0.15 : 1); if (T[t - sg.f0] < 30 * XT && T[t - sg.f0] < T[0] * 0.8) c *= T[t - sg.f0] < 24 * XT ? 0.04 : 0.3;   /* deslize que já caiu abaixo de 30 Hz: não se ouve a altura */ if (c < 2.5) c = 0; e += c * q; w += q; if (t < t1 && q === 1 && c > mx) mx = c; }
              return e / Math.max(w, 1e-9) + mx * 0.15;
            }
            var L0 = 2.2, best = null;
            function tenta(s, x0, efx, info) { var z = cp(s), e = erro(z, x0) + efx * L0; if (!best || e < best.e - 1e-6) best = { e: e, s: z.fim || z, i: info }; }
            var i0 = t0 - sg.f0, vels = {};
            function velDe(b, ini) {   // velocidades prováveis a partir de um F-Num/bloco
              var blk = Math.pow(2, b >> 11), nT = [t1 - ini, t2 - ini, Math.min(2, t1 - ini)];
              nT.forEach(function (m) { if (m < 1) return; var z = (T[ini - sg.f0 + m - 1] / blk / (raz(S.f) / 1024) - (b & 0x7ff)) / m; [Math.round(z), Math.floor(z), Math.ceil(z)].forEach(function (v) { if (v && Math.abs(v) <= 255) vels[v] = 1; }); });
              for (var u in usadas) if (usadas[u] > 1) vels[u] = 1;
              if (T.length > ini - sg.f0 + 1) { var dd = Math.round((T[ini - sg.f0 + 1] - T[ini - sg.f0]) / blk); if (dd && Math.abs(dd) <= 255) vels[dd] = 1; }
            }
            if (!on) {
              tenta(S, t0, 0, { k: 'fica' });
              if (S.v) { var z0 = cp(S); z0.v = 0; z0.dest = null; tenta(z0, t0, 1, { k: 'vel', v: 0 }); }
              if (best.e > 1.5) {
                velDe(S.b, t0);
                Object.keys(vels).forEach(function (v) { v = +v; if (v === S.v && S.dest == null) return; var z = cp(S); z.v = v; z.dest = null; tenta(z, t0, 1, { k: 'vel', v: v }); });
              }
            }
            if (livre && (on || best.e > 4)) {
              vels[0] = 1; var x0s = [t0];
              if (!on) { var mj = 0, tj = 0; for (i = t0 + 1; i < t1; i++) { var jj = Math.abs(Math.log2(T[i - sg.f0] / T[i - 1 - sg.f0])); if (jj > mj) { mj = jj; tj = i; } } if (mj * 1200 > 50) x0s.push(tj); }
              x0s.forEach(function (x0) {
                var T0 = T[x0 - sg.f0], nb = Math.round(69 + 12 * Math.log2(T0 / XT / 440));
                if (on) { vels = { 0: 1 }; velDe(base(nb), x0); }
                Object.keys(vels).forEach(function (v) {
                  v = +v; if (!on && x0 > t0 && v) return;
                  // a altura no 1º tique já tem um passo do deslize: a nota escrita é um passo antes
                  var alvo = T0 - v * Math.pow(2, base(Math.ceil(69 + 12 * Math.log2(T0 / XT / 440) - 0.02)) >> 11); if (alvo < 40) return;
                  var y = 69 + 12 * Math.log2(alvo / XT / 440), n0 = Math.round(y), ns9 = [n0];
                  // (ataque na divisa da oitava com deslize: a nota vizinha com E5 fica no bloco certo e não perde o 1º tique)
                  if (on && v && (base(n0) >> 11) !== (base(n0 - 1) >> 11)) ns9.push(n0 - 1); else if (on && v && (base(n0) >> 11) !== (base(n0 + 1) >> 11)) ns9.push(n0 + 1);
                  ns9.forEach(function (n) { [0, 1].forEach(function (q) {
                    var f = q ? Math.round((y - n) * 128) : S.f, custo = (n !== n0 ? 1 : 0) + (f !== S.f ? 1 : 0) + (v || (S.v && !v) ? 1 : 0) + (on ? 0 : 2) + (x0 > t0 ? 1 : 0);
                    if ((q && f === S.f) || f > 127 || f < -128) return;
                    [f].concat(f !== 0 && S.f !== 0 && q === 0 ? [0] : []).forEach(function (f2) {
                      var z = { b: base(n), f: f2, v: v, n: n, dest: null, p: null, pp: 0 }, s1 = z, e0 = 0;
                      if (x0 > t0) { var o = cp(S); for (var t = t0; t < x0; t++) { anda(o); e0 += Math.min(400, Math.abs(1200 * Math.log2(Math.max(1, X(o)) / T[t - sg.f0]))); } e0 /= (t1 - t0); }
                      tenta(s1, x0, custo + (f2 !== f && f2 !== S.f ? 1 : 0) + e0 / L0, { k: 'nota', n: n, f: f2, v: v, d: x0 - t0, on: on });
                    });
                  }); });
                });
              });
              // 03xx: desliza e para sozinho na nota de destino
              if (!on && ouve) {
                var Tf = T[Math.min(t2, sg.f1) - 1 - sg.f0], nd = Math.round(69 + 12 * Math.log2(Tf / XT / 440)), cf = Math.abs(1200 * Math.log2(hzDe(nd) * XT * raz(S.f) / 1024 / Tf));
                if (cf < 12 && nd !== S.n) { Object.keys(vels).concat(['255']).forEach(function (v) { v = Math.abs(+v); if (!v) return; var z = cp(S); z.dest = nd; z.nd = nd; z.v = base(nd) > S.b ? v : -v; var z9 = cp(z), k9 = 0; while (z9.v && k9 < sg.f1 - t0) { anda(z9); k9++; } if (z9.v) return; tenta(z, t0, 1.4, { k: 'porta', n: nd, v: v }); }); }
              }
            }
            custoT += best.e * (t1 - t0);
            var I = best.i;
            if (I.v) usadas[I.v] = (usadas[I.v] || 0) + 1;
            if (grava && I.k !== 'fica') feitos.push({ r: r, i: I, antes: { v: S.v, f: S.f } });
            else if (grava && on) feitos.push({ r: r, i: I, antes: { v: S.v, f: S.f } });
            var fS = I.k === 'nota' ? I.f : S.f;
            S = best.s; S.f = fS;
          }
        });
        return { c: custoT, l: feitos };
      }
      var cT = [0, 0];
      [false, true].forEach(function (pz, q) { edPausa = pz; edSegs.forEach(function (sg, ch) { if (sg.length) cT[q] += canal(ch, sg, false).c; }); });
      edPausa = cT[1] < cT[0];
      if (opts.dbgEd) console.log('custo sem/com pausa', cT.map(Math.round));
      edSegs.forEach(function (sg, ch) {
        if (!sg.length) return;
        // o que o escritor deixou de afinação nas notas que não passaram por aqui (vibrato, troca de timbre): guarda o valor dele
        var wf = 0, wv = new Map(), rs = Array.from(grid[ch].keys()).sort(function (a, b) { return a - b; }), dono = new Map();
        rs.forEach(function (r) { var x = grid[ch].get(r); if (x.fx[0xE5] != null) wf = x.fx[0xE5]- 0x80; wv.set(r, wf); });
        var res9 = canal(ch, sg, true).l; res9.forEach(function (q) { dono.set(q.r, q); });
        var linhas = Array.from(new Set(rs.concat(res9.map(function (q) { return q.r; })))).sort(function (a, b) { return a - b; });
        var fine = 0, leg = false, vel = 0, naMao = false;
        linhas.forEach(function (r) {
          var q = dono.get(r), x = grid[ch].get(r), ataque = x && x.note != null && x.note !== 180 && x.fx[0xEA] !== 0xFF;
          if (q) {
            x = cell(ch, r); delete x.fx[0xE5]; naMao = true; var I = q.i;
            if (I.k === 'nota') {
              if (I.on) { if (leg) { x.fx[0xEA] = 0; leg = false; } }
              else { if (!leg) { x.fx[0xEA] = 0xFF; leg = true; } if (I.d) { x.fx[0xED] = I.d; x.d = I.d; } }
              x.note = clampNote(I.n + L.fam[ch].nOff);
              if (I.f !== fine) { x.fx[0xE5] = 0x80 + I.f; fine = I.f; }
              if (I.v) { x.fx[I.v > 0 ? 1 : 2] = Math.abs(I.v); vel = I.v; } else if (vel) { x.fx[vel > 0 ? 1 : 2] = 0; vel = 0; }
            } else if (I.k === 'vel') { if (I.v) { x.fx[I.v > 0 ? 1 : 2] = Math.abs(I.v); vel = I.v; } else { x.fx[vel > 0 ? 1 : 2] = 0; vel = 0; } }
            else if (I.k === 'porta') { x.fx[3] = I.v; x.note = clampNote(I.n + L.fam[ch].nOff); vel = 0; }
          } else {
            if (ataque) { naMao = false; if (leg) { x.fx[0xEA] = 0; leg = false; } if (vel) { x.fx[vel > 0 ? 1 : 2] = 0; vel = 0; } }
            if (!naMao) { delete x.fx[0xE5]; if (x.fx[0xEA] === 0xFF) leg = true; else if (x.fx[0xEA] === 0) leg = false; if (wv.get(r) !== fine && (x.note == null || x.note !== 180)) { fine = wv.get(r); x.fx[0xE5] = 0x80 + fine; } }
            else delete x.fx[0xE5];
          }
          if (!Object.keys(x.fx).length && x.note == null && x.ins == null && x.vol == null) grid[ch].delete(r);
        });
      });
    }
    // volume que sobe ou desce aos poucos: 0Axy (1/4 de passo por tique) no lugar de um número por linha
    function edVolume() {
      edSegs.forEach(function (segs, ch) {
        var F9 = L.fam[ch], vs = 0;
        segs.forEach(function (sg) {
          var r0 = pos(sg.f0).r, fim = sg.off != null ? sg.off : sg.f1, r1 = Math.min(lastRow, pos(Math.max(sg.f0, fim - 1)).r), c0 = grid[ch].get(r0); if (!c0) return;
          var para = function () { if (vs) { c0.fx[0x0A] = 0; vs = 0; } };
          if (sg.vp.length < 4 || c0.vol == null) return para();
          var V = [], a = 0, t, r; for (t = sg.f0; t < fim; t++) { while (a + 1 < sg.vp.length && sg.vp[a + 1].f <= t) a++; V.push(F9.vol(sg.vp[a].v)); }
          var t0r = function (r9) { return Math.floor(r9 / G.length) * G.P + G.st[r9 % G.length] - lead; };
          var S = null, plano = [], efs = 0;
          for (r = r0; r <= r1; r++) {
            var t0 = r === r0 ? sg.f0 : t0r(r), t1 = Math.min(fim, t0r(r + 1)), t2 = Math.min(fim, t0r(r + 3)); if (t1 <= t0) continue;
            var best = null, prova = function (v0, m, custo, info) {
              var v = v0, e = 0, w = 0, vf = v0; for (var q = t0; q < t2; q++) { v = Math.max(0, Math.min(0x7fff, v + m * 64)); if (q === t1 - 1) vf = v; var k = q < t1 ? 1 : 0.5; e += Math.abs((v >> 8) - V[q - sg.f0]) * k; w += k; }
              e = e / w + custo; if (!best || e < best.e - 1e-9) best = { e: e, v: vf, m: m, i: info };
            };
            var alvo = V[t0 - sg.f0], ds = {}, z;
            [t1, t2].forEach(function (tt) { z = (V[tt - 1 - sg.f0] - alvo) * 4 / Math.max(1, tt - 1 - t0); [Math.floor(z), Math.round(z), Math.ceil(z)].forEach(function (m) { if (m && Math.abs(m) <= 15) ds[m] = 1; }); });
            if (S) { prova(S.v, S.m, 0, 'fica'); if (S.m) prova(S.v, 0, 0.5, 'm'); Object.keys(ds).forEach(function (m) { if (+m !== S.m) prova(S.v, +m, 0.6, 'm'); }); }
            var ini = alvo << 8;
            prova(ini, 0, S ? (S.m ? 1 : 0.45) : (vs ? 0.5 : 0), 'v'); Object.keys(ds).forEach(function (m) { prova(Math.min(0x7fff, ini + 0xff), +m, (S ? 0.9 : 0.5), 'v'); prova(ini, +m, (S ? 0.9 : 0.5), 'v'); });
            plano.push({ r: r, i: best.i, m: best.m, m0: S ? S.m : vs, vol: alvo }); if (best.m !== (S ? S.m : vs)) efs++;
            S = best;
          }
          var usa = plano.some(function (q) { return q.m; }); if (!usa) return para();
          for (r = r0 + 1; r <= r1; r++) { var x = grid[ch].get(r); if (x && x.vol != null) { delete x.vol; if (!Object.keys(x.fx).length && x.note == null && x.ins == null) grid[ch].delete(r); } }
          plano.forEach(function (q) {
            if (q.i === 'fica') return; var x = cell(ch, q.r); if (q.i === 'v') x.vol = q.vol;
            if (q.m !== vs || (q.r === r0 && q.m)) { x.fx[0x0A] = q.m > 0 ? q.m << 4 : -q.m; vs = q.m; }
          });
        });
      });
    }
    // instrumentos que só diferem em um ou dois ajustes viram um só, com o ajuste em efeito na nota (12xx a 15xx e outros)
    function edTimbres() {
      var DT9 = null, CAR9 = [[3], [3], [3], [3], [1, 3], [1, 2, 3], [1, 2, 3], [0, 1, 2, 3]];
      function par(t) {
        var p = {}; p[0x11] = t.fb; p[0x61] = t.alg; p[0x62] = t.fms; p[0x63] = t.ams;
        t.ops.forEach(function (o, m) { var j = m + 1, J = j * 256; p[0x12 + m] = o.tl; p[0x1A + m] = o.ar; p[0x57 + m] = o.d1r; p[0x5C + m] = o.d2r; p[0x16 + J] = (j << 4) | o.mul; p[0x50 + J] = (j << 4) | o.am; p[0x51 + J] = (j << 4) | o.sl; p[0x52 + J] = (j << 4) | o.rr; p['dt' + j] = o.dt; p[0x54 + J] = (j << 4) | o.ks; p['ssg' + j] = o.ssg || 0; });
        return p;
      }
      var fmCh = [], uso = {}; L.fam.forEach(function (f, ch) { if (f === FAM.fm) fmCh.push(ch); });
      fmCh.forEach(function (ch) { grid[ch].forEach(function (x) { if (x.ins != null) uso[x.ins] = (uso[x.ins] || 0) + 1; }); });
      var ids = Object.keys(uso).map(Number).filter(function (i) { var t = insList[i] && insList[i].t; return t && t.type === 'fm' && t.ops && t.ops.length === 4 && t.fms != null; }), P9 = {};
      ids.forEach(function (i) { P9[i] = par(insList[i].t); });
      ids.sort(function (a, b) { return uso[b] - uso[a]; });
      var bases = [], para = {};
      ids.forEach(function (i) {
        var bom = null, car = CAR9[insList[i].t.alg & 7];
        bases.forEach(function (b) {
          var n = 0, pa = P9[i], pb = P9[b]; for (var k in pa) if (pa[k] !== pb[k]) { n += isNaN(+k) || +k === 0x61 || (+k >= 0x12 && +k <= 0x15 && car.indexOf(+k - 0x12) >= 0) ? 9 : 1; }
          if (n <= 2 && (!bom || n < bom.n)) bom = { b: b, n: n };
        });
        if (bom) para[i] = bom.b; else bases.push(i);
      });
      if (!Object.keys(para).length) return;
      fmCh.forEach(function (ch) {
        var cur = null, est = null;
        Array.from(grid[ch].keys()).sort(function (a, b) { return a - b; }).forEach(function (r) {
          var x = grid[ch].get(r), k;
          if (x.ins != null) {
            var i = x.ins; if (!P9[i]) { cur = null; est = null; return; }
            var b = para[i] != null ? para[i] : i; if (b !== cur) { cur = b; est = Object.assign({}, P9[b]); }
            for (k in P9[i]) if (!isNaN(+k)) { if (x.fx[k] != null) { est[k] = x.fx[k]; continue; } if (est[k] !== P9[i][k]) { x.fx[k] = P9[i][k]; est[k] = P9[i][k]; } }
            x.ins = b;
          } else if (est) for (k in x.fx) if (est[k] != null) est[k] = x.fx[k];
        });
      });
      // a lista sem os que sobraram
      var usado = {}; grid.forEach(function (m) { m.forEach(function (x) { if (x.ins != null) usado[x.ins] = 1; }); });
      var novo = [], de = {}; insList.forEach(function (it, i) { if (usado[i]) { de[i] = novo.length; novo.push(it); } });
      grid.forEach(function (m) { m.forEach(function (x) { if (x.ins != null) x.ins = de[x.ins]; }); });
      insList.length = 0; novo.forEach(function (it) { insList.push(it); });
    }
    if (edFM) edPrepara();
    var autoLoop = null;
    if (!(res.loopSamples > 0) && res.format && res.format !== 'S98' && res.format !== 'VGM' && !opts.noAutoLoop) {
      var nF0 = 0; per.forEach(function (l) { if (l.length) nF0 = Math.max(nF0, l[l.length - 1].f + 1); });
      nF0 = Math.max(nF0, Math.ceil((res.totalSamples || 0) / spt));
      // ±1 quadro primeiro (como sempre); se não achar, ±2: drivers com tempo acumulado, sem grade fixa (Torchkas: as
      // notas escorregam até 2 quadros de uma volta para a outra e o loop nunca era achado)
      var lp1 = detectLoop(per, nF0, hz, opts.dbgLoop, false), lp2 = detectLoop(per, nF0, hz, opts.dbgLoop, true);
      autoLoop = !lp1 ? lp2 : (lp2 && lp2.end < lp1.end - hz) ? lp2 : lp1;   // a de ±2 só se termina bem antes
      // RG: NES: confere a volta quadro a quadro (nota e volume de cada canal) no que foi gravado depois dela; se mais de
      // 3% não bate, não é loop (Heroes of the Lance: a música seguia diferente e era cortada aos 28 s)
      if (autoLoop && L.fam.some(function (f) { return f && f.nes; })) {
        // a busca aceita ±1 quadro e empata períodos vizinhos: fica o que tem mais ataques exatamente no lugar
        var onS = {}, melhorP = 0, melhorN = -1, P0 = autoLoop.end - autoLoop.start;
        per.forEach(function (l, ch) { l.forEach(function (x) { if (x.e.k === 'on' || x.e.k === 'hit') onS[ch + '|' + x.f] = 1; }); });
        [0, -1, 1, -2, 2].forEach(function (dP) { var n9 = 0; per.forEach(function (l, ch) { l.forEach(function (x) { if ((x.e.k === 'on' || x.e.k === 'hit') && x.f >= autoLoop.start && onS[ch + '|' + (x.f + P0 + dP)]) n9++; }); }); if (n9 > melhorN) { melhorN = n9; melhorP = P0 + dP; } });
        autoLoop.end = autoLoop.start + melhorP;
        var ruim = 0, visto = 0, vo = autoLoop.end - autoLoop.start, ate = Math.min(nF0, autoLoop.end + vo);
        if (ate - autoLoop.end > 2 * hz) per.forEach(function (l) {
          var N9 = new Float64Array(ate + 2).fill(-1), f9 = 0, cur9 = -1;
          l.forEach(function (x) { while (f9 < x.f && f9 < ate) N9[f9++] = cur9; var k9 = x.e.k; if (k9 === 'on') cur9 = x.e.noise ? 200 + (x.e.noise.r || 0) : Math.round(x.e.n); else if (k9 === 'hit') cur9 = 300; else if (k9 === 'pitch') { if (cur9 >= 0 && cur9 < 200) cur9 = Math.round(x.e.n); } else if (k9 === 'off') cur9 = -1; });
          while (f9 < ate) N9[f9++] = cur9;
          for (var g9 = autoLoop.end; g9 < ate; g9++) { visto++; var z9 = N9[g9]; if (N9[g9 - vo] !== z9 && N9[g9 - vo - 1] !== z9 && N9[g9 - vo + 1] !== z9 && N9[g9 - vo - 2] !== z9 && N9[g9 - vo + 2] !== z9) ruim++; }
        });
        if (visto && ruim > visto * 0.03) autoLoop = null;
      }
    }
    var totalF = Math.ceil((res.totalSamples || 0) / spt);
    per.forEach(function (l) { if (l.length) totalF = Math.max(totalF, l[l.length - 1].f + 1); });
    // gravação mais longa que a música (para achar o loop): sem loop, termina na duração original
    if (!autoLoop && res.cutSeconds > 0) totalF = Math.min(totalF, Math.ceil(res.cutSeconds * hz));

    // quadros por linha: o maior R em que quase não há duas notas na mesma linha do mesmo canal
    var onsets = per.map(function (l, ch) { var sh = L.fam[ch].early || 0; return l.filter(function (x) { return x.e.k === 'on' || x.e.k === 'hit' || x.e.k === 'volta' || x.e.k === 'sob'; }).map(function (x) { return Math.max(0, x.f - sh); }); });
    var nOn = onsets.reduce(function (s, l) { return s + l.length; }, 0) || 1;
    // RG: a linha pode ter um número fracionário de quadros (velocidades alternadas, "groove"): sequenciadores de
    // jogo com tempo fracionário. Ex.: Crash 3 a 50 Hz, semicolcheia = 5,25 quadros = velocidades 5 6 5 5.
    // G = lista de velocidades; a linha k começa na soma das anteriores (repete a cada P = soma de G quadros).
    function mkGroove(P, n) { var g = [], prev = 0; for (var k = 1; k <= n; k++) { var x = Math.floor(k * P / n + 0.5); g.push(x - prev); prev = x; } return g; }
    function rowOf(gf, G) {
      var P = G.P, q = Math.floor(gf / P), m = gf - q * P, k = 0;
      while (k + 1 < G.length && m >= G.st[k + 1]) k++;
      return { r: q * G.length + k, d: m - G.st[k] };
    }
    function prepG(G) { var st = [0]; for (var k = 0; k < G.length - 1; k++) st.push(st[k] + G[k]); G.st = st; G.P = st[G.length - 1] + G[G.length - 1]; return G; }
    function bestPhase(G) {
      var P = G.P, h = new Array(P).fill(0);
      onsets.forEach(function (l) { l.forEach(function (f) { h[f % P]++; }); });
      var p = 0, bs = -1;
      for (var k = 0; k < P; k++) { var sc = 0; G.st.forEach(function (o) { sc += h[(k + o) % P]; }); if (sc > bs) { bs = sc; p = k; } }
      return p;
    }
    function collisions(G, p) {
      // devolve o total de notas que cairiam na mesma linha; um canal com muitas colisões desqualifica o R
      // conta só as colisões a mais do que já existem com 1 quadro por linha (essas não têm como evitar)
      var col = 0, worst = 0, ld = (G.P - p) % G.P;
      onsets.forEach(function (l, ci) {
        var last = -1, cc = 0;
        l.forEach(function (f) { var r = rowOf(f + ld, G).r; if (r === last) cc++; last = r; });
        cc -= base1[ci]; if (cc < 0) cc = 0;
        if (rowMode === 'fiel' && (fmtV) && !(typeof self !== 'undefined' && self.RG_NOGAPS)) gaps[ci].forEach(function (g) { if (rowOf(g[0] + ld, G).r === rowOf(g[1] + ld, G).r) cc++; });
        col += cc; if (l.length >= 20) worst = Math.max(worst, cc / l.length);
      });
      return worst > 0.01 ? 1e9 : col;
    }
    // notas fora do começo da linha (precisam de atraso EDxx)
    function offGrid(G, p) {
      var ld = (G.P - p) % G.P, n = 0;
      onsets.forEach(function (l) { l.forEach(function (f) { if (rowOf(f + ld, G).d) n++; }); });
      return n;
    }
    if (opts.dbgRows > 2) console.log('ONS', JSON.stringify(onsets));
    if (opts.dbgRows) per.forEach(function (l, ch) { var h = {}; l.forEach(function (x) { h[x.e.k] = (h[x.e.k] || 0) + 1; }); console.log('kinds', ch, JSON.stringify(h)); });
    if (opts.dbgRows) onsets.forEach(function (l, ci) { var h = {}; for (var k = 1; k < l.length; k++) { var d = l[k] - l[k - 1]; if (d < 200) h[d] = (h[d] || 0) + 1; } console.log('ch', ci, l.length, JSON.stringify(h)); });
    // pausas curtas entre notas (OFF e o ataque seguinte em quadros diferentes): no modo fiel, se as duas caírem na mesma
    // linha a pausa some (Gauntlet IV: o PSG solta 16 ms antes da nota seguinte); contam como colisão
    var gaps = per.map(function (l, ch) {
      var sh = L.fam[ch].early || 0, out = [], lastOff = null;
      l.forEach(function (x) {
        var k = x.e.k;
        if (k === 'off' && !x.e.auto) lastOff = Math.max(0, x.f - sh);
        else if (k === 'on' || k === 'hit') { var f = Math.max(0, x.f - sh); if (lastOff != null && lastOff < f) out.push([lastOff, f]); lastOff = null; }
      });
      return out;
    });
    var base1 = onsets.map(function (l) { var last = -1, cc = 0; l.forEach(function (f) { if (f === last) cc++; last = f; }); return cc; });
    // RG: mudanças contínuas (altura e volume: vibrato, slide, fade feitos pelo driver do jogo, tique a tique). numa linha
    // só cabe uma de cada; com linha grande demais as outras se perdem e o efeito fica "estranho" (SPC do Torchkas).
    // conta quantas se perderiam a mais do que com 1 quadro por linha (essas já caem no mesmo quadro) e só aceita linhas
    // em que essa perda a mais fica em até 20% das mudanças
    // (só canais de sample: altura e volume vêm direto dos registradores da voz; nos de FM/PSG o volume passa por macros
    // e envelopes do instrumento, e testando com o libvgm linhas menores pioraram alguns)
    // VGM no modo fiel: FM (altura e volume, que agora vão direto do registrador) e PSG (altura) também contam
    var contVGM = opts.rowMode !== 'editar' && (fmtV) && !(typeof self !== 'undefined' && self.RG_VGMCONT20);
    var cont = per.map(function (l, ch) {
      var o = { pitch: [], vol: [] }, Fc = L.fam[ch]; if (!Fc) return o;
      var useP = Fc.ins === 'smp' || (contVGM && (Fc.ins === 'fm' || Fc.ins === 'opl' || Fc.ins === 'psg')), useV = Fc.ins === 'smp' || (contVGM && (Fc.ins === 'fm' || Fc.ins === 'opl'));   // (RG: OPL/OPLL também; faltavam)
      // RG: PSG: o volume depois do fim do macro do timbre vai pela coluna, sozinho: conta também (Ys II a 143 Hz: linha de
      // 16 tiques e a queda do SSG saía até 57 ms cedo)
      var useVp = contVGM && Fc.ins === 'psg', f0 = 0, Lm = 1e9, envR = hz / (res.envHz || 60);
      if (!useP && !useV && !useVp) return o;
      l.forEach(function (x) {
        if (x.e.k === 'on') { f0 = x.f; Lm = x.e.tb && x.e.tb.env ? x.e.tb.env.length * envR : 1e9; }
        if ((x.e.k === 'pitch' && !x.e.rel && useP) || (x.e.k === 'vol' && (useV || (useVp && x.f - f0 >= Lm)))) o[x.e.k].push(Fc.nes ? Math.max(0, x.f - Fc.early) : x.f);
      }); return o;
    });   /* altura na soltura (PSX) não decide a linha */
    var nCont = 0; cont.forEach(function (o) { nCont += o.pitch.length + o.vol.length; });
    var contLim = 0, cont1 = 0;
    var contAll = opts.rowMode !== 'editar' && (fmtV) && !(typeof self !== 'undefined' && self.RG_VGMCONT20);
    var temNes = opts.rowMode !== 'editar' && L.fam.some(function (f) { return f && f.nes; });   // (NES: toda mudança no quadro certo)
    function contLoss(Rr, p) {
      if (nCont < 200 && !contAll) return 0;   // (RG: VGM no modo fiel conta sempre: Doom Title Screen, música curta, perdia a curva da altura)
      var ld = (Rr - p % Rr) % Rr, lost = 0;
      cont.forEach(function (o) {
        // (RG: no modo fiel também conta a mudança que cai longe do começo da linha: ela vale no começo, adiantada — mais de
        // 18 ms já se ouve; Mortal Kombat "Shang Tsung" ia em linhas de 16 tiques com o volume 100 ms antes)
        ['pitch', 'vol'].forEach(function (k) { var last = -1; o[k].forEach(function (f) { var r = Math.floor((f + ld) / Rr); if (r === last) lost++; else if (contAll && ((f + ld) % Rr) / hz > (temNes ? 0.001 : 0.018)) lost++; last = r; }); });
      });
      return lost;
    }
    // RG: a referência da perda é a linha de ~1/60 s (não a de 1 quadro): com driver rápido (250 Hz) o jogo escreve a
    // altura/volume a cada 4 ms e juntar 2-3 dessas escritas numa linha não muda o som (medido no Sewer Surfin': linha de
    // 6 tiques soa igual à de 2 e tem 1/3 das linhas). a 60 Hz ou menos a referência continua sendo 1 quadro.
    var rowMode = opts.rowMode === 'editar' ? 'editar' : 'fiel';
    var Rb = Math.max(1, Math.floor(hz / 60 + 1e-9));
    if (nCont >= 200) { cont1 = contLoss(Rb, 0); contLim = cont1 + Math.max(20, nCont * 0.2); } else contLim = 1e9;
    // "Para editar" sem grade musical achada (abaixo): linhas mais longas (até ~80 ms), aceitando perder um pouco mais das
    // mudanças contínuas (30% em vez de 20%; com 40% ou sem limite nenhum a voz 5 do Torchkas, cheia de volume tique a tique, caía
    // de 0,98 para 0,56); as notas continuam cada uma na sua linha (o limite de colisões vale igual)
    if (rowMode === 'editar' && nCont >= 200) contLim = cont1 + Math.max(20, nCont * 0.3);
    // VGM no modo fiel: no máximo 2% das mudanças contínuas perdidas (com 20% o deslize rápido do Mortal Kombat saía em
    // degraus de 3 quadros, até 2,7 semitons fora). SPC/PSF ficam como estavam (validados de ouvido)
    if (rowMode === 'fiel' && (fmtV) && nCont > 0 && !(typeof self !== 'undefined' && self.RG_VGMCONT20)) { if (nCont < 200) cont1 = contLoss(Rb, 0); contLim = cont1 + (nCont >= 200 || !contAll ? Math.max(5, nCont * 0.02) : 0); if (typeof self !== 'undefined' && self.RG_VGMCONT0) contLim = 0; }   // (RG: música curta: nenhuma perda — Mortal Kombat "Shang Tsung", 3 s, ia em linhas de 16 tiques)
    // NES no modo fiel: nenhuma mudança perdida (o driver escreve altura e volume a cada quadro)
    if (rowMode === 'fiel' && temNes && (fmtV)) contLim = Math.min(contLim, cont1);
    var maxCand = rowMode === 'editar' ? Math.max(16, Math.min(64, Math.round(hz * 0.08))) : 16;
    if (opts.dbgF) per[opts.dbgF[0]].forEach(function (x) { if (x.f >= opts.dbgF[1] && x.f <= opts.dbgF[2]) console.log('ev', x.f, x.e.k, x.e.n != null ? x.e.n.toFixed(2) : '', x.e.auto ? 'auto' : ''); });
    var R = opts.rowFrames || 0, phase = 0, G;
    if (!R) {
      R = 1;
      for (var cand = maxCand; cand >= 2; cand--) {
        var Gc = prepG([cand]), p = bestPhase(Gc);
        if (opts.dbgRows) console.log('R', cand, 'col', collisions(Gc, p), '/', (nOn * 0.004).toFixed(1), 'cont', contLoss(cand, p), '/', contLim, 'nCont', nCont, 'cont1', cont1);
        // modo fiel: nenhuma nota pode cair na mesma linha de outra (a 2ª sumiria); antes aceitava 0,4% (Thunder Force IV
        // perdia notas do PSG com linha de 4 quadros). "Para editar" continua aceitando; música longa demais para 1 quadro
        // por linha (mais de 65536) também (Wolfenstein 3-D, Going After Hitler)
        if (collisions(Gc, p) <= (rowMode === 'fiel' && totalF <= 256 * 256 ? 0 : nOn * 0.004) && contLoss(cand, p) <= contLim && Math.ceil(totalF / cand) <= 256 * 256) { R = cand; break; }
      }
      G = prepG([R]);
      // linha fracionária: só se deixa bem menos notas fora do começo da linha
      if (R >= 2 && !opts.noGroove) {
        var bestOff = offGrid(G, bestPhase(G)), bestRf = R, limOff = Math.min(bestOff * 0.3, nOn * 0.05);
        [2, 4, 8].forEach(function (n) {
          for (var P = 2 * n + 1; P <= 16 * n; P++) {
            if (P % n === 0) continue;
            var Rf2 = P / n; if (Rf2 > R + 1 || Rf2 < Math.max(3, R / 2) || Math.ceil(totalF / Rf2) > 256 * 256) continue;
            var Gf = prepG(mkGroove(P, n)), pp = bestPhase(Gf);
            var og = offGrid(Gf, pp);
            // só vale se a grade fracionária for de fato a da música (quase todas as notas no começo da linha)
            if (og < limOff && (og < bestOff || (og === bestOff && Rf2 > bestRf))) {
              if (collisions(Gf, pp) > nOn * 0.004) continue;
              bestOff = og; bestRf = Rf2; G = Gf;
            }
          }
        });
      }
    } else { G = prepG([R]); }
    // RG: "Para editar": linha na grade musical da peça (ex.: fusa/semicolcheia), não na menor que guarda tudo. drivers
    // rápidos tocam as notas com 1-2 tiques de folga de uma para a outra (Sewer Surfin' a 250 Hz: semicolcheia = 36,6
    // tiques, notas entre 35 e 38); acha a maior linha (fracionária) em que quase todos os intervalos entre notas caem
    // perto de um múltiplo dela e depois encosta as notas no começo da linha (até ~10 ms)
    var snapTol = 0, gridPh = null;
    // Mega Drive a 50/60 Hz: sem folga de 1 quadro (numa linha de 5 tiques ela aceitava qualquer coisa). A linha é a maior em que as
    // notas caem no começo e o resto (OFF, volume, lado, ajustes, começo de deslize) também
    var edGrade = false;
    if (edFM && !opts.rowFrames) {
      var tolE = Math.floor(hz * 0.006);   // (motor rápido: até 6 ms de folga)
      var ntE = [], ouE = [];
      per.forEach(function (l, ch) { l.forEach(function (x) { if (x.e.k === 'on' || x.e.k === 'hit') ntE.push(x.f); else if (L.fam[ch] === FAM.fm && !x.e.g) ouE.push(x.f); }); });
      edSegs.forEach(function (sg) { sg.forEach(function (g) { g.pts.forEach(function (p, i) { if (i && p.f - g.pts[i - 1].f > 1) ouE.push(p.f); }); }); });
      // trocas secas de altura com a nota presa (legato, arpejo) contam como notas; e o tempo entre notas seguidas do mesmo canal diz
      // até onde a linha pode ir (duas na mesma linha = uma se perde)
      var vaos = [], nVao = 0;
      per.forEach(function (l, ch) {
        var fs9 = []; l.forEach(function (x) { if (x.e.k === 'on' || x.e.k === 'hit') fs9.push(x.f); });
        edSegs[ch].forEach(function (g) { for (var i = 1; i < g.pts.length; i++) {
          var a = g.pts[i - 1], b = g.pts[i], c = g.pts[i + 1], dj = Math.abs(b.n - a.n), viz = i > 1 && a.f - g.pts[i - 2].f <= 2 ? Math.abs(a.n - g.pts[i - 2].n) : 0, dep = c && c.f - b.f <= 2 ? Math.abs(c.n - b.n) : 0;
          if (dj > 0.9 && viz < dj * 0.3 && dep < dj * 0.3 && (g.off == null || b.f < g.off)) { fs9.push(b.f); ntE.push(b.f); }
        } });
        fs9.sort(function (a, b) { return a - b; }); for (var i = 1; i < fs9.length; i++) if (fs9[i] > fs9[i - 1]) { nVao++; vaos.push(fs9[i] - fs9[i - 1]); }
      });
      vaos.sort(function (a, b) { return a - b; });
      var limR = vaos.length ? vaos[Math.floor(vaos.length * 0.02)] + tolE + 0.5 : 1e9;
      var candE = [];
      if (ntE.length >= 40) for (var nE = 1; nE <= 4; nE++) for (var PE = Math.ceil(hz * 0.033 * nE); PE <= Math.floor(hz * 0.13 * nE); PE++) {
        if (PE / nE > Math.max(limR, hz * 0.033 + 1)) continue;
        if ((function g2(a, b) { return b ? g2(b, a % b) : a; })(PE, nE) !== 1) continue;
        var GE = prepG(nE > 1 ? mkGroove(PE, nE) : [PE]), hn = new Array(PE).fill(0), ho = new Array(PE).fill(0);
        ntE.forEach(function (f) { for (var u9 = -tolE; u9 <= tolE; u9++) hn[((f + u9) % PE + PE) % PE]++; }); ouE.forEach(function (f) { for (var u9 = -tolE; u9 <= tolE; u9++) ho[((f + u9) % PE + PE) % PE]++; });
        for (var pE = 0; pE < PE; pE++) { var a9 = 0, b9 = 0; GE.st.forEach(function (o) { a9 += hn[(pE + o) % PE]; b9 += ho[(pE + o) % PE]; }); candE.push({ P: PE, n: nE, ph: pE, R: PE / nE, a: a9 / ntE.length, b: ouE.length ? b9 / ouE.length : 1 }); }
      }
      // (descontado o acaso, 1 posição em R: a maior linha que não perde para a melhor)
      var acaso = function (v, R9) { var z9 = Math.min(0.95, (2 * tolE + 1) / R9); return (v - z9) / (1 - z9); }, mA = 0, mB = 0;
      candE.forEach(function (q) { mA = Math.max(mA, q.a); });
      candE = candE.filter(function (q) { return q.a >= 0.9 && q.a >= mA - 0.03; });
      candE.forEach(function (q) { q.c = acaso(q.b, q.R); mB = Math.max(mB, q.c); });
      candE.sort(function (a, b) { var x = a.c >= mB - 0.035, y = b.c >= mB - 0.035; return x !== y ? (x ? -1 : 1) : x ? b.R - a.R || b.a - a.a : b.c - a.c; });
      if (opts.dbgEd) console.log('grade', candE.slice(0, 6).map(function (q) { return q.P + '/' + q.n + ' ph' + q.ph + ' n' + q.a.toFixed(3) + ' o' + q.b.toFixed(3); }).join(' | '));
      if (candE.length) { var gE = candE[0]; G = prepG(gE.n > 1 ? mkGroove(gE.P, gE.n) : [gE.P]); R = G[0]; gridPh = gE.ph; edGrade = true; snapTol = tolE; }
    }
    if (rowMode === 'editar' && !opts.rowFrames && !edGrade) {
      var gridTol = Math.max(1, Math.floor(hz * 0.010 + 1e-9));
      // pontuação pela posição absoluta das notas (não pelos intervalos): uma linha quase certa (18,5 em vez de 18,29)
      // vai escorregando e no meio da música as notas já caem no meio das linhas
      var allOn = []; onsets.forEach(function (l) { l.forEach(function (f) { allOn.push(f); }); });
      if (allOn.length >= 40) {
        var lo = Math.max(Rf0(G), hz * 0.04), hi = Math.min(hz * 0.12, totalF / 64), best = null;
        for (var n = 1; n <= 8; n++) {
          for (var P = Math.ceil(lo * n); P <= Math.floor(hi * n); P++) {
            var gcd = function (a, b) { return b ? gcd(b, a % b) : a; };
            if (gcd(P, n) !== 1) continue;
            var Gq = prepG(n > 1 ? mkGroove(P, n) : [P]), h = new Array(P).fill(0);
            allOn.forEach(function (f) { h[f % P]++; });
            // h2[k] = notas a até gridTol quadros de k (circular)
            var h2 = new Array(P).fill(0);
            for (var k = 0; k < P; k++) for (var t = -gridTol; t <= gridTol; t++) h2[k] += h[((k + t) % P + P) % P];
            var bsc = -1, bph = 0, scs = [];
            for (var ph = 0; ph < P; ph++) { var sc = 0; Gq.st.forEach(function (o) { sc += h2[(ph + o) % P]; }); scs.push(sc); if (sc > bsc) { bsc = sc; bph = ph; } }
            // RG: entre as fases quase empatadas (a tolerância de 1 quadro deixa 3 vizinhas com a mesma conta), a que tem mais
            // notas exatamente no começo da linha: senão tudo saía com atraso ED05 (ida e volta do arcade, modo para editar)
            var bex = -1;
            if (fmtV) for (var ph2 = 0; ph2 < P; ph2++) { if (scs[ph2] < bsc * 0.95) continue; var ex = 0; Gq.st.forEach(function (o) { ex += h[(ph2 + o) % P]; }); if (ex > bex) { bex = ex; bph = ph2; } }
            var Rq = P / n;
            if (opts.dbgRows > 1 && bsc >= allOn.length * 0.3) console.log('  grade', P, n, Rq.toFixed(3), (bsc / allOn.length).toFixed(3));
            if (bsc >= allOn.length * 0.9 && (!best || Rq > best.R + 0.25 || (Math.abs(Rq - best.R) <= 0.25 && bsc > best.sc))) best = { R: Rq, P: P, n: n, sc: bsc, ph: bph };
          }
        }
        if (opts.dbgRows) { console.log('editar grade', JSON.stringify(best), 'tol', gridTol); if (best) { var hh = new Array(best.P).fill(0); allOn.forEach(function (f) { hh[f % best.P]++; }); console.log('  h', hh.join(' '), 'hzPhase', hzPhase); } }
        if (best) { G = prepG(best.n > 1 ? mkGroove(best.P, best.n) : [best.P]); R = G[0]; snapTol = (opts.noSnap || gridTol * 1000 / hz > 10) ? 0 : gridTol; /* a 60 Hz 1 quadro = 16,7 ms: encaixar desloca demais */ gridPh = best.ph; }
      }
    }
    function Rf0(g) { return g.P / g.length; }
    phase = gridPh != null ? gridPh : G.P > 1 ? bestPhase(G) : 0;
    if (opts.rowFrames && opts.phase != null) phase = opts.phase;
    // grade longa com velocidades alternadas (ex.: 7 velocidades = 512 ms): em vez de adiantar até um ciclo inteiro de
    // silêncio, gira a lista de velocidades para começar na linha certa (o silêncio inicial fica menor que uma linha)
    if (gridPh != null && G.length > 1) {
      var bk = 0, bl = 1e9;
      for (var k2 = 0; k2 < G.length; k2++) { var l2 = ((-phase - G.st[k2]) % G.P + 2 * G.P) % G.P; if (l2 < bl) { bl = l2; bk = k2; } }
      if (bk) { var Gr = G.slice(bk).concat(G.slice(0, bk)); G = prepG(Gr); phase = (G.P - bl) % G.P; }
    }
    var Rf = G.P / G.length;   // quadros por linha (média)
    var S1 = G[0], S2 = G.length > 1 ? G[1] : G[0];

        // em vez de cortar o começo, adianta a grade com um pouco de silêncio no início (o tempo relativo fica exato)
    var lead = (G.P - phase % G.P) % G.P;
    // encosta cada nota (e o que vem com ela até a próxima) no começo da linha mais próxima, se estiver a até snapTol
    // quadros dele; não passa por cima de nada da nota anterior
    if (snapTol > 0) {
      per.forEach(function (l, ch) {
        var shE = L.fam[ch].early || 0, ons = [];
        l.forEach(function (x, i) { if (x.e.k === 'on' || x.e.k === 'hit') ons.push(i); });
        var nf = l.map(function (x) { return x.f; });
        ons.forEach(function (i0, k) {
          var f0 = l[i0].f, ps = rowOf(Math.max(0, f0 - shE + lead), G), gl = G[ps.r % G.length], dl = 0;
          if (ps.d && ps.d <= snapTol) dl = -ps.d; else if (ps.d && gl - ps.d <= snapTol) dl = gl - ps.d;
          if (!dl) return;
          var i1 = k + 1 < ons.length ? ons[k + 1] : l.length, j;
          if (dl < 0) { for (j = 0; j < i0; j++) if (nf[j] > f0 + dl) return; }
          else { if (i1 < l.length && f0 + dl >= l[i1].f) return; }
          for (j = i0; j < i1; j++) nf[j] = Math.max(0, i1 < l.length && dl > 0 ? Math.min(l[j].f + dl, l[i1].f) : l[j].f + dl);
        });
        // fim de nota e começo de deslize também (ficavam com EDxx a 1-2 tiques do começo da linha); só se não
        // passar por cima do evento vizinho. (fim de nota no meio da linha fica com EDxx: encostar até meia linha
        // muda a duração das notas curtas e piorou até 1,5% no Sewer Surfin')
        l.forEach(function (x, i) {
          if (x.e.k !== 'off' && x.e.k !== 'glide') return;
          var ps = rowOf(Math.max(0, nf[i] + lead), G), gl = G[ps.r % G.length], dl = 0;
          if (ps.d && ps.d <= snapTol) dl = -ps.d; else if (ps.d && gl - ps.d <= snapTol) dl = gl - ps.d;
          if (!dl) return;
          var t = nf[i] + dl;
          if (t < 0 || (i > 0 && t < nf[i - 1]) || (i + 1 < l.length && t > nf[i + 1])) return;
          nf[i] = t;
        });
        l.forEach(function (x, i) { if (nf[i] !== x.f) per[ch][i] = Object.assign({}, x, { f: nf[i] }); });
      });
    }
    if (opts.dbgRows) { var nd = 0, nt = 0; per.forEach(function (l, ch) { var shE = L.fam[ch].early || 0; l.forEach(function (x) { if (x.e.k === 'on' || x.e.k === 'hit') { nt++; var q9 = rowOf(Math.max(0, x.f - shE + lead), G); if (q9.d) { nd++; if (opts.dbgRows > 1 && q9.r < 40) console.log('atraso ch', ch, 'linha', q9.r, 'd', q9.d, 'gl', G[q9.r % G.length], 'f', x.f); } } }); }); console.log('notas com atraso', nd, 'de', nt); }
    var lastRow = Math.max(0, rowOf(totalF + lead - 1, G).r);
    // loop achado: começa num começo de grupo de linhas (o trecho é periódico, adiantar não muda nada) e a música termina
    // no fim do primeiro ciclo; a última linha ganha a velocidade que falta para o ciclo ter o tamanho exato
    var loopFix = null;
    if (autoLoop) {
      var sh = (G.P - (autoLoop.start + lead) % G.P) % G.P;
      var ls0 = autoLoop.start + sh, le0 = autoLoop.end + sh;
      if (le0 <= totalF + G.P) {
        var lr0 = rowOf(ls0 + lead, G).r, lrEnd = rowOf(le0 + lead - 1, G);
        lastRow = lrEnd.r;
        loopFix = { row: lr0, frame: ls0, endFrame: le0, rem: lrEnd.d + 1 };
      }
    }
    var rowsPerSec = hz / Rf;
    var patLen = opts.patLen || Math.max(32, Math.min(256, Math.round(rowsPerSec * 6 / 16) * 16));
    var nOrd = Math.ceil((lastRow + 1) / patLen);
    while (nOrd > 256 && patLen < 256) { patLen = Math.min(256, patLen * 2); nOrd = Math.ceil((lastRow + 1) / patLen); }
    if (nOrd > 256) { lastRow = 256 * patLen - 1; nOrd = 256; }
    // com velocidades alternadas, cada padrão começa na 1ª velocidade: tamanho múltiplo da lista
    if (G.length > 1) { patLen = Math.ceil(patLen / G.length) * G.length; if (patLen > 256) patLen = Math.floor(256 / G.length) * G.length; nOrd = Math.ceil((lastRow + 1) / patLen); }

    // células: grid[canal][linha] = {note, ins, vol, fx:{código:valor}, d (atraso da nota)}
    var grid = [];
    for (c = 0; c < L.chans; c++) grid.push(new Map());
    function cell(ch, r) { var m = grid[ch], x = m.get(r); if (!x) { x = { fx: {} }; m.set(r, x); } return x; }
    function pos(f) { return rowOf(Math.max(0, f + lead), G); }

    var lfoNow = null, noteMax = 179, lfoG = events.some(function (e) { return e.k === 'fx' && e.g && e.fx === 0x10; });
    function clampNote(x) { return Math.max(0, Math.min(noteMax, x)); }
    function panOf(p) { return p < 32 ? 0x10 : p > 96 ? 0x01 : 0x11; }
    // pan exato (8 bits cada lado, lado mais alto = 255), da posição 0-127 que a importação calcula
    function panLR(p) { var q = Math.max(-1, Math.min(1, (p - 64) / 63)); return q >= 0 ? [Math.round(255 * (1 - q) / (1 + q)), 255] : [255, Math.round(255 * (1 + q) / (1 - q))]; }
    // com o L/R exato do chip: o lado maior é 255 e o outro o menor valor que, nas contas inteiras do Furnace
    // (vol*pan/127 truncado, pan = valor>>1), dá exatamente o volume original (antes truncava 3 -> 2 nos volumes baixos)
    function panExact(lr) {
      var m = Math.max(lr[0], lr[1]); if (!m) return [255, 255];
      // PlayStation: o Furnace escreve (vol*3FFFh/127)*pan/255 em cada lado (14 bits)
      if (F.psx) { var V = Math.floor(Math.round(m * 127 / 0x3FFF) * 0x3FFF / 127); return lr.map(function (x) { if (x >= m || !V) return 255; return Math.min(254, Math.ceil(x * 255 / V - 1e-9)); }); }
      return lr.map(function (x) { if (x >= m) return 255; var q = Math.ceil(x * 127 / m - 1e-9); return Math.min(254, q * 2); });
    }
    function setPanLR(cl, p, ex) { var lr = ex ? panExact(ex) : panLR(p); if (lr[0] !== st.panL) { cl.fx[0x81] = lr[0]; st.panL = lr[0]; } if (lr[1] !== st.panR) { cl.fx[0x82] = lr[1]; st.panR = lr[1]; } }
    function panPcm(p) { var l = Math.round(Math.min(1, (127 - p) / 64) * 15), r = Math.round(Math.min(1, p / 63) * 15); return (l << 4) | r; }
    // RG: afinação fina exata (antes: abaixo de 8/128 de semitom = 6 cents virava zero; vozes em uníssono ficavam até 10 cents
    // uma da outra e batiam, parecendo vibrato/desafinado no SPC do Torchkas)
    // (só nos canais de sample; em FM/PSG a altura vem de período/frequência do chip e esses poucos cents são o arredondamento
    // do próprio chip — corrigir piorou Spidey Loses/Wonder Boy III no SN76489 e o Opening no YM2151)
    var gfxState = {};   // efeitos globais do chip já escritos (S-DSP: eco, volume geral, ruído)
    var splitExact = false;
    // RG: no YM2151 o E5 do Furnace anda o dobro (1/64 de semitom: medido na ida e volta do Golden Axe, as notas saíam 8 cents
    // abaixo, e com DT2 o timbre mudava): a afinação fina vai pela metade
    var fineScale = 1;
    function splitPitch(n) {
      var b = Math.round(n);
      // YM2151: o KF do chip anda 1/64 de semitom, o mesmo passo do E5 aqui: vai exato (antes o fino abaixo de 6 cents virava
      // zero e canais desafinados de propósito no OutRun/After Burner saíam 2-3 cents fora)
      if (fineScale !== 1) return { b: b, f: Math.round((n - b) * 128 * fineScale) };
      var f = Math.round((n - b) * 128); if (!splitExact && Math.abs(f) < 8) f = 0; return { b: b, f: f };
    }
    // RG: SNES: o Furnace tira a altura (registrador de 14 bits) de uma tabela por sample com arredondamentos próprios;
    // a afinação fina que dá o MESMO valor do registrador original é escolhida pela conta exata do Furnace
    // (DivPitchTable: init/get, taxa central 8363 do formato 228). antes ficava até 1 unidade fora nas notas graves (2,5 cents)
    var snesTabs = {}, snesC4 = 0, snesOn = false;
    // (PlayStation: a mesma tabela, com o relógio de 44100*32 e a taxa base de 44100 Hz)
    function snesTab(c4) {
      var key = (F.psx ? 'p' : 's') + c4;
      if (snesTabs[key]) return snesTabs[key];
      var dv = 131072 * (c4 / 8363) / (F.psx ? 1411200 : 1024000), sh = 14, i;
      while (sh > 0) { if (Math.round(440 * Math.pow(2, ((sh - 5) * 12 + 3) / 12) * dv) <= 0x3fff) break; sh--; }
      var p = [], d = [];
      for (i = 0; i <= 12; i++) p.push(Math.round(440 * Math.pow(2, (i + (sh - 5) * 12 + 3) / 12) * dv));
      for (i = 0; i < 12; i++) d.push(p[i + 1] - p[i]);
      return (snesTabs[key] = { p: p, d: d, sh: sh });
    }
    var spcmTabs = {};
    function spcmTab(c4) {
      if (spcmTabs[c4]) return spcmTabs[c4];
      var dv = 32768 * (c4 / 8363) / 4000000, sh = 14, i;
      while (sh > 0) { if (Math.round(440 * Math.pow(2, ((sh - 5) * 12 + 3) / 12) * dv) <= 0xff) break; sh--; }
      var p = [], d = [];
      for (i = 0; i <= 12; i++) p.push(Math.round(440 * Math.pow(2, (i + (sh - 5) * 12 + 3) / 12) * dv));
      for (i = 0; i < 12; i++) d.push(p[i + 1] - p[i]);
      return (spcmTabs[c4] = { p: p, d: d, sh: sh });
    }
    function spcmGet(T, off) {
      var co = Math.max(0, off >> 7), fi = off & 127, ix = co % 12, oc = T.sh - Math.floor(co / 12), r = T.p[ix], d = T.d[ix];
      if (oc > 0) { r = (r >> oc) + ((r >> (oc - 1)) & 1); d = (d >> oc) + ((d >> (oc - 1)) & 1); } else if (oc < 0) return 0xff;
      var v = r + ((d * fi) >> 7); return v > 0xff ? 0xff : v;
    }
    function snesGet(T, off) {
      var co = Math.max(0, off >> 7), fi = off & 127, ix = co % 12, oc = T.sh - Math.floor(co / 12), r = T.p[ix], d = T.d[ix];
      if (oc > 0) { r = (r >> oc) + ((r >> (oc - 1)) & 1); d = (d >> oc) + ((d >> (oc - 1)) & 1); } else if (oc < 0) return 0x3fff;
      return r + ((d * fi) >> 7);
    }
    // SN76489: o Furnace tira o período de uma tabela (12 semitons numa oitava alta, deslocada com arredondamento e
    // interpolada linearmente pelo E5) e, nas notas mais agudas (período < 16), usa a "easy noise" (1 período por
    // semitom). A nota e o E5 saem da mesma conta ao contrário, para dar o período original exato (Mega Drive, ida e volta)
    var snTabs = {}, snOn = false;
    function snTab(clk, div) {
      var key = clk + ':' + div; if (snTabs[key]) return snTabs[key];
      var sh = 0, i;
      while (sh < 14) { if (Math.round(clk / (27.5 * Math.pow(2, ((sh - 4) * 12 + 3) / 12)) / div) <= 0x3ff) break; sh++; }
      var p = [], d = [];
      for (i = 0; i <= 12; i++) p.push(Math.round(clk / (27.5 * Math.pow(2, (i + (sh - 5) * 12 + 3) / 12)) / div));
      for (i = 0; i < 12; i++) d.push(p[i + 1] - p[i]);
      var thr = Math.round(128 * 12 * Math.log2((clk / (16 * div)) / 27.5)) - 384 + 64 + 60 * 128;
      return (snTabs[key] = { p: p, d: d, sh: sh, thr: thr });
    }
    function snGet(T, off) {
      if (off > T.thr) { var ez = ((16 << 7) - (off - T.thr)) >> 7; return ez < 0 ? 0 : ez; }
      var co = Math.max(0, off >> 7), fi = off & 127, ix = co % 12, oc = Math.floor(co / 12) - T.sh, r = T.p[ix], d = T.d[ix];
      if (oc > 0) { r = (r >> oc) + ((r >> (oc - 1)) & 1); d = (d >> oc) + ((d >> (oc - 1)) & 1); } else if (oc < 0) return 0x3ff;
      var v = r + ((d * fi) >> 7); return v > 1023 ? 1023 : v < 0 ? 0 : v;
    }
    // AY/SSG: a mesma tabela do Furnace (DivPitchTable: 12 semitons numa oitava, deslocada com arredondamento e
    // interpolada pelo E5), com período máximo FFFh (no SN é 3FFh, e isso muda a oitava em que a tabela é montada).
    // Razão relógio/divisor do sistema: YM2203 3579545/16, YM2608 e YM2610 8 MHz/32, AY 1789772,5/8. A nota e o E5 dão
    // o período original exato (ida e volta do YM2203 e do YM2608: as notas agudas saíam com o período 1 abaixo)
    var ayTabs = {};
    function ayTab(R, mx) {
      var ky = mx ? R + ':' + mx : R; if (ayTabs[ky]) return ayTabs[ky];
      var sh = 0, i, p = [], d = [];
      while (sh < 14) { if (Math.round(R / (27.5 * Math.pow(2, ((sh - 4) * 12 + 3) / 12))) <= (mx || 0xfff)) break; sh++; }
      for (i = 0; i <= 12; i++) p.push(Math.round(R / (27.5 * Math.pow(2, (i + (sh - 5) * 12 + 3) / 12))));
      for (i = 0; i < 12; i++) d.push(p[i + 1] - p[i]);
      return (ayTabs[ky] = { p: p, d: d, sh: sh });
    }
    var AY_R = { 0x8d: 3579545 / 16, 0xb6: 3579545 / 16, 0x8e: 8000000 / 32, 0xb7: 8000000 / 32, 0xa5: 8000000 / 32, 0xa6: 8000000 / 32, 0x9e: 8000000 / 32, 0xde: 8000000 / 32, 0x80: 1789772.5 / 8 }, ayR = 0;
    function ayGet(T, off) {
      var co = Math.max(0, off >> 7), fi = off & 127, ix = co % 12, oc = Math.floor(co / 12) - T.sh, r = T.p[ix], d = T.d[ix];
      if (oc < 0) return -1;   // abaixo da tabela o Furnace devolve o período máximo
      if (oc > 0) { r = (r >> oc) + ((r >> (oc - 1)) & 1); d = (d >> oc) + ((d >> (oc - 1)) & 1); }
      return r + ((d * fi) >> 7);
    }
    // YM2612 (FM do Mega Drive): no modo linear o Furnace faz fnum = round(440·2^((nota·128+E5+384-7680)/1536)·9437184/
    // relógio), desloca pelo bloco da oitava (truncando) e ajusta nas fronteiras. A nota e o E5 saem da mesma conta ao
    // contrário, para dar a frequência original (antes ficava 1-3 cents fora em toda música de Mega Drive)
    var fmOn = false, chSys = [];
    var chAyR = [], chFm = [];
    var chOpl = [];
    L.sys.forEach(function (sy) { for (var k = 0; k < sy.n; k++) { chSys.push(sy.id); chAyR.push(sy.ayR || 0); chFm.push(sy.fm || null); chOpl.push(sy.opl || null); } });
    // (o mesmo vale para o FM do YM2203, YM2608 e YM2610: muda só o relógio e a base do Furnace — 4720270 no YM2203)
    var fmCk = 315000000 / 88 * 15 / 7, fmFb = 9437184, fmPre = 144;
    function fmOut(off) {
      var clk = fmCk, fb = fmFb, r = fb / clk;
      var bf = Math.round(440 * Math.pow(2, (off + 384 - 7680) / 1536) * r);
      var bb = Math.trunc(440 * Math.pow(2, 0.25) * r), bt = Math.trunc(880 * Math.pow(2, 0.25) * r);
      while (bt > 2047) { bt >>= 1; bb >>= 1; }
      var blk = Math.trunc(((off >> 7) - 60) / 12); if (blk < 0) blk = 0; if (blk > 7) blk = 7;
      bf >>= blk; if (bf < 0) bf = 0;
      while (bf > 0 && bf < bb && blk > 0) { bf <<= 1; blk--; }
      if (bf > bt) { while (blk < 7 && bf > bt) { bf >>= 1; blk++; } if (bf > 2047) bf = 2047; }
      return bf * Math.pow(2, blk);
    }
    // RG: OPL/OPLL: o Furnace tira a frequência linear (F-num << bloco) da tabela (DivPitchTable no modo frequência:
    // 12 notas numa oitava alta, deslocadas com arredondamento e interpoladas pelo E5), escolhe o bloco pelo tamanho
    // (bloco = bits de freq/686, ou /343 no OPLL) e trunca o F-num. A nota e o E5 saem da mesma conta ao contrário
    var oplTabs = {}, oplOn = null;
    function oplTab(o) {
      var key = o.ck + ':' + o.div; if (oplTabs[key]) return oplTabs[key];
      var sh = 14, i, p = [], d = [], r = o.div / o.ck;
      while (sh > 0) { if (Math.round(440 * Math.pow(2, ((sh - 5) * 12 + 3) / 12) * r) <= o.max) break; sh--; }
      for (i = 0; i <= 12; i++) p.push(Math.round(440 * Math.pow(2, (i + (sh - 5) * 12 + 3) / 12) * r));
      for (i = 0; i < 12; i++) d.push(p[i + 1] - p[i]);
      return (oplTabs[key] = { p: p, d: d, sh: sh });
    }
    function oplOut(o, off) {
      var T = oplTab(o), co = Math.max(0, off >> 7), fi = off & 127, ix = co % 12, oc = T.sh - Math.floor(co / 12), r = T.p[ix], d = T.d[ix], v;
      if (oc > 0) { r = (r >> oc) + ((r >> (oc - 1)) & 1); d = (d >> oc) + ((d >> (oc - 1)) & 1); }
      v = oc < 0 ? o.max : r + ((d * fi) >> 7);
      if (v < 0) v = 0; if (v > o.max) v = o.max;
      var blk = Math.floor(v / o.cnum); if (blk > 0) { var nb = 0; while (blk) { nb++; blk >>= 1; } blk = nb; } if (blk > 7) blk = 7;
      if (st.oplBlk) blk = st.oplBlk - 1;
      var fn = v >> blk; if (fn > o.fmax) fn = o.fmax;
      return fn * Math.pow(2, blk);
    }
    var splitPitch0 = splitPitch;
    splitPitch = function (n) {
      var q = splitPitch0(n);
      if (oplOn && isFinite(n) && !(typeof self !== 'undefined' && self.RG_NOPTAB)) {
        var wantO = 440 * Math.pow(2, (n - 69) / 12) * oplOn.want, offO = ((q.b + st.nOff) << 7) + q.f, bO = offO, bE = 1e9;
        for (var oo2 = offO - 64; oo2 <= offO + 64; oo2++) { var eO = Math.abs(oplOut(oplOn, oo2) / wantO - 1) * 1e6 + Math.abs(oo2 - offO) * 1e-3; if (eO < bE) { bE = eO; bO = oo2; } }
        var bq = Math.round((bO - ((q.b + st.nOff) << 7)) / 128), fq = bO - ((q.b + bq + st.nOff) << 7);
        if (fq >= -127 && fq <= 127) return { b: q.b + bq, f: fq };
        return q;
      }
      if (fmOn && !(typeof self !== 'undefined' && self.RG_NOFMTAB)) {
        var wantF = 440 * Math.pow(2, (n - 69) / 12) * 2097152 * fmPre / fmCk, off0 = ((q.b + st.nOff) << 7) + q.f, bo = off0, be2 = 1e9;
        for (var oo = off0 - 12; oo <= off0 + 12; oo++) { var ev2 = Math.abs(fmOut(oo) / wantF - 1) * 1e6 + Math.abs(oo - off0) * 1e-3; if (ev2 < be2) { be2 = ev2; bo = oo; } }
        var fo = bo - ((q.b + st.nOff) << 7);
        if (fo >= -127 && fo <= 127) return { b: q.b, f: fo };
        return q;
      }
      if (snOn && !st.snFixed && !(typeof self !== 'undefined' && self.RG_NOPTAB)) {
        var Ts = snTab(3579545, 64), wantP = Math.round(3579545 / (32 * 440 * Math.pow(2, (n - 69) / 12))), bs = q, bsE = 1e9, q0 = q.b * 128 + q.f;
        for (var bb = q.b - 1; bb <= q.b + 1; bb++) for (var ff = -127; ff <= 127; ff++) {
          var Pp = snGet(Ts, ((bb + st.nOff) << 7) + ff), er2 = Math.abs(Pp - wantP) * 1e6 + Math.abs(bb * 128 + ff - q0);
          if (er2 < bsE) { bsE = er2; bs = { b: bb, f: ff }; }
        }
        return bs;
      }
      if (ayR && isFinite(n) && !(typeof self !== 'undefined' && self.RG_NOPTAB)) {
        var Ta = ayTab(ayR), wantA = Math.round(ayR / (2 * 440 * Math.pow(2, (n - 69) / 12))), ba = q, baE = 1e9, qa0 = q.b * 128 + q.f;
        for (var bb4 = q.b - 1; bb4 <= q.b + 1; bb4++) for (var ff4 = -127; ff4 <= 127; ff4++) {
          var Pa = ayGet(Ta, ((bb4 + st.nOff) << 7) + ff4); if (Pa < 0) continue;
          var er4 = Math.abs(Pa - wantA) * 1e6 + Math.abs(bb4 * 128 + ff4 - qa0);
          if (er4 < baE) { baE = er4; ba = { b: bb4, f: ff4 }; }
        }
        return baE < 1e6 ? ba : q;   // (sem período exato possível: fica a conta normal)
      }
      // RG: NES: período exato (a tabela do Furnace vai até 800h e o chip recebe o valor menos 1); no triângulo o tom sai
      // uma oitava abaixo do período
      if (nesR && !st.snFixed && isFinite(n) && !(typeof self !== 'undefined' && self.RG_NOPTAB)) {
        var Tn = ayTab(nesR, 0x800), wantN = Math.round(nesR / (F.nes * 440 * Math.pow(2, (n - 69) / 12))), bn = q, bnE = 1e9, qn0 = q.b * 128 + q.f;
        for (var bb5 = q.b - 1; bb5 <= q.b + 1; bb5++) for (var ff5 = -127; ff5 <= 127; ff5++) {
          var Pn = ayGet(Tn, ((bb5 + st.nOff) << 7) + ff5); if (Pn < 0) continue;
          var er5 = Math.abs(Pn - wantN) * 1e6 + Math.abs(bb5 * 128 + ff5 - qn0);
          if (er5 < bnE) { bnE = er5; bn = { b: bb5, f: ff5 }; }
        }
        return bnE < 1e9 ? bn : q;
      }
      // RG: SegaPCM: delta de 8 bits tirado da mesma tabela do Furnace (freq, divisor 32768, máximo FFh, relógio 4 MHz):
      // a nota e o E5 que dão o delta original (no modo para editar; no fiel o 20xx já leva o delta cru)
      if (F.raw20 && snesC4 && isFinite(n) && !(typeof self !== 'undefined' && self.RG_NOPTAB)) {
        var Tp = spcmTab(snesC4), wantD = 256 * (snesC4Real / (4000000 / 128)) * Math.pow(2, (n - 60) / 12), bp = q, bpE = 1e9, qp0 = q.b * 128 + q.f;
        if (wantD >= 255.5) return q;
        for (var bb2 = q.b - 1; bb2 <= q.b + 1; bb2++) for (var ff2 = -127; ff2 <= 127; ff2++) {
          var Dp = spcmGet(Tp, ((bb2 + st.nOff) << 7) + ff2), er3 = Math.abs(Dp - wantD) * 1e6 + Math.abs(bb2 * 128 + ff2 - qp0);
          if (er3 < bpE) { bpE = er3; bp = { b: bb2, f: ff2 }; }
        }
        return bp;
      }
      if (!snesOn || !snesC4 || (typeof self !== 'undefined' && self.RG_NOPTAB)) return q;
      var T = snesTab(snesC4), want = 4096 * (snesC4Real / (F.psx ? 44100 : 32000)) * Math.pow(2, (n - 60) / 12), best = q, be = 1e9;
      for (var f = Math.max(-127, q.f - 12); f <= Math.min(127, q.f + 12); f++) {
        var P = snesGet(T, ((q.b + 48) << 7) + f), er = Math.abs(P - want) + Math.abs(f - q.f) * 1e-3;
        if (er < be) { be = er; best = { b: q.b, f: f }; }
      }
      return best;
    };
    var snesC4Real = 0, nesR = 0;
    for (c = 0; c < L.chans; c++) {
      fineScale = L.fam[c] === FAM.opm ? 0.5 : 1;
      var F = L.fam[c], isFM = F.ins === 'fm' || F.ins === 'opl', isEnv = F.ins === 'psg', isSN = F === FAM.sn, isPCM = F.ins === 'smp' || F.ins === 'rhythm';
      splitExact = isPCM;
      snesOn = F.pan === 'lr' && !F.raw20; /* (a tabela de altura do S-DSP não vale para o SegaPCM) */ snesC4 = 0; snOn = isSN && !(typeof self !== 'undefined' && self.RG_NOSNTAB);
      fmOn = F === FAM.fm && (ehMD(chSys[c]) || !!chFm[c]);
      oplOn = F.ins === 'opl' ? chOpl[c] : null;
      if (fmOn) { var fc = chFm[c] || { ck: 315000000 / 88 * 15 / 7, fb: 9437184, pre: 144 }; fmCk = fc.ck; fmFb = fc.fb; fmPre = fc.pre; }
      ayR = F === FAM.ay ? (chAyR[c] || AY_R[chSys[c]] || 0) : 0;
      nesR = F.nes ? (Math.abs((res.clocks && res.clocks.nes || 0) - 1662607) < 5000 ? 1662607 : 1789772.727) / 16 : 0;
      var isAY = F === FAM.ay || F === FAM.ay8930;
      // no Furnace o PSG (SN76489) soa 2 oitavas acima do FM para a mesma nota escrita (convenção herdada do DefleMask):
      // escreve 2 oitavas abaixo para soar na altura original
      var nOff = F.nOff;
      var st = { fx: {}, vol: -1, fine: 0, leg: false, note: -1, pan: 0x11, panL: 255, panR: 255, noise: null, ay: 1, nf: -1, nOff: nOff, add: 0 };
      // agrupa os eventos do canal por linha
      var rows = new Map();
      per[c].forEach(function (x) {
        // o PSG do Furnace solta a nota um quadro depois: adianta um quadro para ficar no tempo certo
        var P = pos(F.early && x.f > 0 ? x.f - 1 : x.f);
        if (P.r > lastRow) return;
        var l = rows.get(P.r); if (!l) rows.set(P.r, l = []);
        l.push({ e: x.e, d: P.d, ins: x.ins, f: x.f, fixBlk: x.fixBlk, hw: x.hw });
      });
      var keys = Array.from(rows.keys()).sort(function (a, b) { return a - b; });
      var carry = { pitch: null, vol: null };
      var setPitch = function (cl, n, d, allowLegato) {
        if (st.G && st.G.ins === 'smp' && st.G.fixed) return;   // sample em taxa fixa: não muda de altura
        var p = splitPitch(n);
        if (p.b !== st.note && (st.note >= 0 || (F.lowNote && st.playing)) && allowLegato) {
          if (!st.leg) { cl.fx[0xEA] = 0xFF; st.leg = true; }
          // (SegaPCM: nota abaixo de zero não pode virar "sem nota": as alturas seguintes eram ignoradas com o delta dando a volta)
          cl.note = clampNote(p.b + st.nOff); st.note = F.raw20 ? Math.max(0, p.b) : p.b;
          if (d) { cl.fx[0xED] = d; cl.d = d; }
        }
        if (p.f !== st.fine && (p.b === st.note)) { cl.fx[0xE5] = 0x80 + p.f; st.fine = p.f; }
      };
      // fim do portamento: desliga o 03 e crava a nota de destino (legato), para o caso de o deslize não ter chegado
      // (Torchkas voz 4 aos 20 s: parava 1,3 semitom antes e a nota seguia desafinada)
      var endPorta = function (cl) {
        cl.fx[0x03] = 0; st.porta = false;
        if (st.note >= 0) { if (!st.leg) { cl.fx[0xEA] = 0xFF; st.leg = true; } cl.note = clampNote(st.note + st.nOff); }
      };
      var visit = function (r) {
        var evs = rows.get(r) || [];
        var hasOn = evs.some(function (x) { return x.e.k === 'on' || x.e.k === 'hit'; });
        var lastOffC = false, lastSwap = null;
        var hasPitch = false, hasVol = false, lastPitch = null, lastVol = null, lastPan = null, lastPE = false, lastGlide = null, seenOn = false, rowLen = G[r % G.length];
        var cl = (evs.length || carry.pitch != null || carry.vol != null || carry.pan != null || carry.pe || carry.glide || carry.off || carry.swap) ? cell(c, r) : null;
        // RG: SegaPCM no modo fiel: a altura vai também como frequência crua (20xx, o delta do chip): a tabela de notas do
        // Furnace arredonda o delta para 1 abaixo ou acima, e nos deltas baixos isso é até 1 semitom (ida e volta do arcade)
        var rawUse = F.raw20 && opts.rowMode !== 'editar', rawNote = null, rawPitch = null;
        if (carry.off && !hasOn && cl && cl.note == null) { cl.note = 180; st.playing = false; }
        if (carry.pe && st.porta) endPorta(cl);
        if (carry.glide && !evs.some(function (x) { return x.e.k === 'on' || x.e.k === 'hit'; })) evs = [{ e: carry.glide, d: 0 }].concat(evs);
        if (carry.swap && !hasOn) evs = [carry.swap].concat(evs);
        // pan exato (L/R) do fim da linha anterior: entra junto com o volume que também ficou para esta linha
        if (carry.pan && !evs.some(function (x) { return x.e.k === 'on' || x.e.k === 'hit'; })) setPanLR(cl, carry.pan.pan, carry.pan.lr);
        evs.forEach(function (x) {
          var e = x.e, d = x.d;
          if (rawUse && e.raw != null) { if (e.k === 'on') { rawNote = e.raw; rawPitch = null; } else if (e.k === 'pitch') rawPitch = e.raw; }
          if (e.k === 'on' || e.k === 'hit') {
            lastOffC = false;   // ataque depois do OFF no mesmo quadro: o OFF não vai para a linha seguinte
            if (x.ins == null) return;   // timbre que este canal não aceita
            st.oplBlk = x.fixBlk || 0;   // (OPL: bloco fixo da nota)
            // vibrato do driver recomeça a cada nota (normalmente com atraso): para na nota nova, o evento 'vib' religa
            if (st.vib) { cl.fx[0x04] = 0; st.vib = 0; }
            var n, ins = x.ins, vol = -1, fixedNoise = false, drum = false;
            // canal que toca onda e PCM (WonderSwan): a nota de PCM segue a família de sample
            var G = e.tb && e.tb.type === 'pcm' && F.alt ? F.alt : F;
            st.G = G; st.nOff = G.nOff; st.add = 0;
            // sample da nota (para a afinação exata do SNES)
            if (F.pan === 'lr' && ins != null && insList[ins] && insList[ins].x.smp != null && smpList[insList[ins].x.smp]) { var sm0 = smpList[insList[ins].x.smp]; snesC4Real = sm0.c4 || sm0.rate; snesC4 = Math.round(snesC4Real * 8363 / 8372); }
            if (e.k === 'hit') {
              n = 60;
              // o DAC do YM2612 não tem volume, mas o Furnace multiplica o sample pelo volume do canal 6 ao tocar: sem 7F na
              // batida, o DAC herdava o volume da última nota de FM do canal 6 (Alien 3 ficava baixo a partir dos 6 s)
              if (/YM2612 · (DAC|PCM)/.test(e.c)) vol = 0x7F;
              // DAC por stream: a taxa do disparo é a altura (C-4 = taxa do sample)
              var hp = e.rate && res.pcm && res.pcm[e.id];
              if (hp && hp.rate && Math.abs(e.rate - hp.rate) > hp.rate * 0.003) n = 60 + 12 * Math.log2(e.rate / hp.rate);
            }
            else {
              var tb = e.tb;
              if (isPCM || G !== F) {
                drum = !tb || tb.base == null || G.fixed || G.ins === 'rhythm';
                n = drum ? 60 : e.n;
                // sample "bateria" tocado fora da altura natural: vira nota com a altura certa (C-4 = altura natural)
                if (drum && tb && tb.type === 'pcm' && !G.fixed && G.ins !== 'rhythm' && e.dn != null && Math.abs(e.dn) > 0.01) { drum = false; n = 60 + e.dn; }
                vol = G.vol(e.v);
                if (G.dpcm && e.dmc != null && insList[ins] && insList[ins].x.dpcm) { drum = false; n = 60 + e.dmc; }
              } else if (e.noise && isSN) {
                var nm = (e.noise.r === 3 ? 0x10 : 0) | (e.noise.m === 'white' ? 1 : 0);
                if (nm !== st.noise) { cl.fx[0x20] = nm; st.noise = nm; }
                n = e.noise.r === 3 ? midiOfHz(e.noise.f || 440) : 60 + (2 - e.noise.r);
                fixedNoise = e.noise.r !== 3;
              } else if (e.noise && e.noise.ck === 'drum') {
                n = 60;   // bateria do modo ritmo do OPL/OPLL: cada peça tem o seu canal
              } else if (e.noise && F.c64) {
                n = midiOfHz(e.noise.f || 440);   // ruído do SID: a altura é a frequência da voz
              } else if (e.noise && F.nes) {
                n = 75 - (e.noise.r & 15); fixedNoise = true;   // ruído do NES: taxa = 15 - (nota & 15); a taxa sai exata
              } else if (e.noise && F.lynx) {
                n = midiOfHz(e.noise.f || 440);   // Lynx: a "nota" é o relógio do LFSR
              } else if (e.noise) {
                // ruído dos outros PSG: o modo vai em efeito; a "nota" vem da taxa do ruído
                if (isAY) { if (F === FAM.ay8930) { if (st.ay !== 2) { cl.fx[0x20] = 2; st.ay = 2; } var nr = e.noise.r & 31; if (nr !== st.nf) { cl.fx[0x21] = nr; st.nf = nr; } } n = 60; }   // (AY/SSG: o modo e o ruído vêm exatos do leitor)
                else { n = 84 - Math.min(15, e.noise.r || 0) * 2; }
                if (F === FAM.pce && st.noise !== 1) { cl.fx[0x11] = 1; st.noise = 1; }
                if (F === FAM.ws && st.noise !== 1) { cl.fx[0x11] = 1 + ((e.noise.r || 0) & 7); st.noise = 1; }
                if (F === FAM.saa && st.noise !== 1) { cl.fx[0x10] = 0x10; st.noise = 1; }
              } else {
                n = e.n;
                // Lynx (sem afinação): a nota é o relógio do LFSR; o tom sai dividido pelo tamanho do ciclo
                if (F.lynx && tb && tb.mk && tb.mk.plen > 1) { st.add = 12 * Math.log(tb.mk.plen) / Math.LN2; n += st.add; }
                if (F === FAM.ay8930 && st.ay !== 1) { cl.fx[0x20] = 1; st.ay = 1; }
                if ((F === FAM.pce || F === FAM.ws) && st.noise === 1) { cl.fx[0x11] = 0; st.noise = 0; }
                if (F === FAM.saa && st.noise !== 0) { cl.fx[0x10] = 0x01; st.noise = 0; }
              }
              if (!isPCM && G === F) {
                // PSG: o envelope (macro) já começa no nível do 1º quadro; o volume da nota é o pico
                var e0 = isEnv && tb && tb.env && tb.env.length ? tb.env[0] : 1;
                vol = isEnv ? F.vol(e0 > 0.01 ? Math.min(1, e.v / e0) : e.v) : F.vol(e.v);
                if (F.nes && e.pk) vol = e.pk;
                if (F.nes === 1) {   // modo do envelope (15xx) e contador de duração (16xx) da nota
                  st.nhw = !!x.hw; var nmd = x.hw ? e.hw.m : 3, nln = x.hw ? e.hw.l : 31; if (x.hw) vol = e.hw.p;
                  if ((st.nmd == null ? 3 : st.nmd) !== nmd) { cl.fx[0x15] = nmd; st.nmd = nmd; }
                  if ((st.nln == null ? 31 : st.nln) !== nln) { cl.fx[0x16] = nln; st.nln = nln; }
                }
              }
            }
            st.snFixed = fixedNoise;
            var p = splitPitch(n);
            cl.note = clampNote(p.b + (fixedNoise ? 48 : st.nOff)); cl.ins = ins; if (vol >= 0) { cl.vol = vol; st.vol = vol; }
            cl.d = d;
            if (d) cl.fx[0xED] = d; else delete cl.fx[0xED];
            delete cl.fx[0xEC];
            if (!drum && p.f !== st.fine) { cl.fx[0xE5] = 0x80 + p.f; st.fine = p.f; }
            // bateria não escreve afinação, mas a do canal fica valendo (E5 é permanente): volta ao zero
            else if (drum && st.fine !== 0 && isPCM) { cl.fx[0xE5] = 0x80; st.fine = 0; }
            if (st.leg) { cl.fx[0xEA] = 0; st.leg = false; }
            if (st.porta) { cl.fx[0x03] = 0; st.porta = false; }   // nota nova: desliga o portamento (senão ela deslizaria)
            // FM (OPN): o Furnace só recarrega o instrumento quando o número muda; com o mesmo instrumento, o que um
            // efeito mudou (feedback, TL, envelope...) continua valendo na nota nova: volta ao valor do instrumento
            if (e.fxBase && st.insCur === ins) for (var fk0 in st.fx) if (e.fxBase[fk0] != null && st.fx[fk0] !== e.fxBase[fk0]) cl.fx[fk0] = e.fxBase[fk0];
            st.insCur = ins;
            st.fx = {};   // o instrumento da nota redefine ruído/eco/modulação/inversão
            if (F.pan && e.pan != null && e.k !== 'hit') {
              if (F.pan === 'lr') setPanLR(cl, e.pan, e.lr);
              else { var pv = F.pan === 'fm' ? (e.mute ? 0x00 : panOf(e.pan)) : panPcm(e.pan); if (pv !== st.pan) { cl.fx[0x08] = pv; st.pan = pv; } }   // FM com L e R desligados: 0800 (mudo)
            }
            if (!e.fxBase && !lfoG && e.tb && e.tb.type === 'fm' && e.tb.lfo != null && F === FAM.fm) {   // (com as trocas do LFO na hora certa, a nota não manda a dela por cima: Kid Chameleon)
              var lv = e.tb.lfo < 0 ? 0 : 0x10 | (e.tb.lfo & 7);
              if (lv !== lfoNow) { cl.fx[0x10] = lv; lfoNow = lv; }
            }
            // bateria de sample no SNES: a altura pode mudar depois (eventos 'pitch' com drum), relativa a C-4
            st.note = drum && !(F.pan === 'lr' && G.ins === 'smp' && !G.fixed) ? -1 : p.b; seenOn = true; lastPitch = null; lastVol = null;
            st.playing = true;
            st.onT = e.t; st.onF = x.f; st.envLen = isEnv && e.tb && e.tb.env && e.tb.env.length ? Math.round(e.tb.env.length * envScale) : 0; st.envLast = st.envLen ? e.tb.env[st.envLen - 1] : 1;
          } else if (e.k === 'off') {
            // SNES: fim de sample sem loop sem KEY OFF do jogo: a voz já cala sozinha; não escreve OFF
            if (e.auto && F.pan === 'lr') return;
            st.playing = false;
            if (!seenOn && !hasOn && cl.note != null && cl.note !== 180 && d <= (cl.d || 0)) {
              // a nota da célula é só o destino de um deslize/legato (não um ataque): o OFF no mesmo instante ganha
              // (antes o OFF sumia e a nota seguia soando; ida e volta do PSF a 120 Hz, fim do vibrato largo)
              cl.note = 180; cl.d = d; if (d) cl.fx[0xED] = d; else delete cl.fx[0xED];
            } else if (seenOn || (cl.note != null && cl.note !== 180)) {
              if (d > (cl.d || 0)) cl.fx[0xEC] = d - (cl.d || 0); // acaba dentro da mesma linha (RG: o Furnace conta o EC depois do atraso ED da linha — Doom, notas curtas 43 ms mais longas)
              // nota mais curta que o que a linha resolve (KEY ON e OFF no mesmo quadro: Thunder Force IV solta 15 ms depois
              // do ataque e deixa a soltura soar): o OFF vai para a linha seguinte (antes sumia e a nota ficava presa)
              else lastOffC = true;
            } else if (!hasOn) {
              cl.note = 180; cl.d = d;
              if (d) cl.fx[0xED] = d;
            }
          } else if (e.k === 'vol') {
            // no PSG o envelope do timbre (macro de volume) já faz essas mudanças durante a nota; depois do último passo
            // do macro o volume volta a valer pela coluna, relativo a esse último passo (o macro guarda até 90 passos: a
            // 250 Hz são só 0,36 s e o resto da queda se perdia; ida e volta do Mega Drive, coluna de volume F a 0)
            if (st.nhw && st.playing) return;   // NES: o envelope é do chip
            var vRel = e.v;
            if (isEnv && st.playing) {
              if (!st.envLen || x.f == null || x.f - st.onF < st.envLen) return;
              vRel = st.envLast > 0.001 ? Math.min(1, e.v / st.envLast) : e.v;
            }
            var v2 = (st.G || F).vol(vRel); if (v2 < 0) return;
            if (F.nes && isEnv && st.playing) { var ln = Math.round(st.envLast * 15); if (ln > 0) v2 = Math.min(15, Math.ceil(Math.round(e.v * 15) * 15 / ln - 1e-9)); }
            // volume gravado junto com o ataque (menos de 2 ms depois: World Series grava o TL logo após o KEY ON) é o volume
            // da própria nota (antes ia para a linha seguinte e a nota começava no volume antigo)
            if (seenOn && !hasVol && !isEnv && st.onT != null && e.t - st.onT < 88 && e.t >= st.onT) { if (v2 !== st.vol) { cl.vol = v2; st.vol = v2; } hasVol = true; return; }
            // S-DSP: o crescendo do driver muda o volume várias vezes por linha; vale o volume do meio da linha
            // (o 1º da linha atrasava a subida e a voz soava ~7% mais baixa)
            if (F.pan === 'lr' && hasVol && !seenOn && !hasOn && d * 2 < rowLen) { if (v2 !== st.vol) { cl.vol = v2; st.vol = v2; } lastVol = null; }
            else if (seenOn || hasVol) lastVol = v2; // depois da nota/1º volume: vale na linha seguinte
            else if (!hasOn) {
              if (v2 !== st.vol) {
                cl.vol = v2; st.vol = v2;
                // RG: volume sozinho no meio de uma linha longa (depois do fim do macro do PSG): vai com atraso EDxx no
                // tique certo (antes valia no começo da linha, até 57 ms cedo; Ys II do PC-88 a 143 Hz com linha de 16)
                if (d && isEnv && cl.note == null && cl.fx[0xED] == null && !hasPitch && !Object.keys(cl.fx).length) { cl.fx[0xED] = d; cl.d = d; }
              }
              hasVol = true;
            }
            else lastVol = v2;
          } else if (e.k === 'sob') {
            // nota de FM por baixo da batida (2F01): não muda o que o DAC está tocando
            if (x.ins == null || seenOn || cl.note != null) return;
            var psb = splitPitch(e.n + st.add);
            if (st.leg) { cl.fx[0xEA] = 0; st.leg = false; }
            cl.fx[0x2F] = 1; cl.ins = x.ins; cl.note = clampNote(psb.b + F.nOff);
            if (psb.f !== st.fine) { cl.fx[0xE5] = 0x80 + psb.f; st.fine = psb.f; }
            if (e.pan != null) { var pvs = e.mute ? 0x00 : panOf(e.pan); if (pvs !== st.pan) { cl.fx[0x08] = pvs; st.pan = pvs; } }
            cl.vol = F.vol(e.v); st.vol = cl.vol; if (d) { cl.fx[0xED] = d; cl.d = d; }
          } else if (e.k === 'volta') {
            // legato para o instrumento de FM: o nosso Furnace desliga o DAC e a nota de baixo volta sem ataque
            if (x.ins == null || seenOn) return;
            var pvt = splitPitch(e.n + st.add);
            cl.fx[0xEA] = 0xFF; st.leg = true; cl.ins = x.ins; cl.note = clampNote(pvt.b + F.nOff); st.note = pvt.b; st.nOff = F.nOff; st.G = F;
            cl.fx[0xE5] = 0x80 + pvt.f; st.fine = pvt.f; cl.vol = F.vol(e.v); st.vol = cl.vol;
            if (e.pan != null) { var pvv = e.mute ? 0x00 : panOf(e.pan); if (pvv !== st.pan) { cl.fx[0x08] = pvv; st.pan = pvv; } }
            if (d) { cl.fx[0xED] = d; cl.d = d; }
            st.insCur = x.ins; st.fx = {}; st.playing = true; hasPitch = true; lastPitch = null; hasVol = true; lastVol = null;
          } else if (e.k === 'swap') {
            // troca de sample sem novo ataque: instrumento novo com legato (o Furnace reescreve só o diretório do SNES)
            if (x.ins == null || seenOn) return;
            // OFF nesta mesma linha: a troca (timbre da soltura) fica para a linha seguinte; por cima do OFF ela apagava o fim da
            // nota, que seguia soando até a próxima (Golden Axe do arcade, Death Adder the Old Enemy: até 1 s a mais)
            if (cl.note === 180 && r < lastRow) { lastSwap = { e: e, d: 0, ins: x.ins, fixBlk: x.fixBlk, f: x.f }; return; }
            var sm1 = insList[x.ins] && insList[x.ins].x.smp != null ? smpList[insList[x.ins].x.smp] : null;
            if (sm1 && F.pan === 'lr') { snesC4Real = sm1.c4 || sm1.rate; snesC4 = Math.round(snesC4Real * 8363 / 8372); }
            st.oplBlk = x.fixBlk || 0; var psw = splitPitch(e.n + st.add);
            if (!st.leg) { cl.fx[0xEA] = 0xFF; st.leg = true; }
            cl.ins = x.ins; cl.note = clampNote(psw.b + st.nOff); st.note = psw.b;
            if (psw.f !== st.fine) { cl.fx[0xE5] = 0x80 + psw.f; st.fine = psw.f; }
            if (d) { cl.fx[0xED] = d; cl.d = d; }
            st.fx = {}; hasPitch = true; lastPitch = null;
          } else if (e.k === 'fx') {
            // ajuste do chip na hora (S-DSP): globais guardam o estado do sistema todo; por voz, o do canal
            if (e.force) { cl.fx[e.fx] = e.v; if (st.fx) st.fx[e.fx] = e.v; return; }   // (AY: modo e reinício do envelope valem mesmo repetidos)
            // (canal 3: o modo especial e o normal guardam lados separados no Furnace; ao trocar de modo o lado é escrito de novo.
            // Kid Chameleon tocava o canal 3 nos dois lados onde o original toca num só)
            if (e.fx === 0x18 && L.ext3) st.pan = null;
            if (e.g) { if (!e.gdup) cl.fx[e.fx] = e.v; return; }
            var fst = st.fx;
            if (fst[e.fx] !== e.v) { cl.fx[e.fx] = e.v; fst[e.fx] = e.v; }
          } else if (e.k === 'glide') {
            if (st.note < 0 && !(F.lowNote && st.playing)) return;   // (SCSP: nota abaixo do MIDI 0 continua sendo nota)
            // deslize que começa junto com a nota: 03 na linha da nota viraria portamento a partir da nota anterior
            // (sem ataque); entra na linha seguinte (antes era descartado e a nota ficava parada; Torchkas voz 2 aos 16 s)
            // na linha da nota: E1xy/E2xy (toca a nota e já desliza y semitons, x/8 de semitom por tique) quando o destino
            // é um número inteiro de semitons; senão o 03 vai para a linha seguinte, mais rápido
            // a altura lida no KEY ON já tem o 1º passo do deslize (o Furnace e os drivers aplicam no mesmo tique): a nota de
            // partida é um passo antes (senão o E1/E2 passava do destino; teste de ida e volta, slide 08 = +0,25 por tique)
            var ys = Math.round(e.tot), pt = splitPitch(e.n + st.add);
            if (seenOn) {
              var cur0 = st.note + st.fine / 128, dir0 = (e.n + st.add) > cur0 ? 1 : -1, stp = e.tot / e.ticks;
              var b0 = cur0 - dir0 * stp, tot0 = Math.abs(e.n + st.add - b0), ys0 = Math.round(tot0);
              if (ys0 >= 1 && ys0 <= 15 && Math.abs(ys0 - tot0) < 0.15) {
                var pb0 = splitPitch(b0);
                cl.note = clampNote(pb0.b + st.nOff); st.note = pb0.b;
                if (pb0.f !== st.fine) { cl.fx[0xE5] = 0x80 + pb0.f; st.fine = pb0.f; }
                cl.fx[dir0 > 0 ? 0xE1 : 0xE2] = (Math.max(1, Math.min(15, Math.round(stp * 8))) << 4) | ys0;
                st.note = pb0.b + dir0 * ys0; hasPitch = true; lastPitch = null; return;
              }
            }
            if (seenOn && ys >= 1 && ys <= 15 && Math.abs(ys - e.tot) < 0.3 && Math.abs(pt.b - st.note) === ys) {
              cl.fx[pt.b > st.note ? 0xE1 : 0xE2] = (Math.max(1, Math.min(15, Math.round(e.tot * 8 / e.ticks))) << 4) | ys;
              st.note = pt.b; hasPitch = true; lastPitch = null; return;
            }
            if (seenOn || hasOn) { var left = e.ticks - Math.max(1, rowLen - d); lastGlide = Object.assign({}, e, { speed: left > 0 ? Math.max(1, Math.round(e.tot * 32 / left)) : 255 }); return; }   // mais rápido: chega no mesmo instante
            var pg = splitPitch(e.n + st.add);
            cl.note = clampNote(pg.b + st.nOff); cl.fx[0x03] = Math.min(255, e.speed); st.porta = true;
            if (pg.f !== st.fine) { cl.fx[0xE5] = 0x80 + pg.f; st.fine = pg.f; }
            if (d) { cl.fx[0xED] = d; cl.d = d; }
            st.note = pg.b; hasPitch = true; lastPitch = null;
          } else if (e.k === 'glideEnd') {
            if (st.porta) { if (cl.fx[0x03]) lastPE = true; else endPorta(cl); }   // mesma linha do início: fecha na seguinte
          } else if (e.k === 'vib') {
            if (st.note < 0 && !(F.lowNote && st.playing)) return;   // (SCSP: nota abaixo do MIDI 0 continua sendo nota)
            // vibrato que começa na própria linha da nota: o centro troca a nota escrita (sem legato — com legato a nota
            // não era disparada depois de um OFF e a voz ficava muda; Torchkas Introducing, voz 2 aos 71 s)
            if (seenOn) { var pv = splitPitch(e.n + st.add); cl.note = clampNote(pv.b + st.nOff); st.note = pv.b; if (pv.f !== st.fine) { cl.fx[0xE5] = 0x80 + pv.f; st.fine = pv.f; } }
            else setPitch(cl, e.n + st.add, d, true);
            hasPitch = true; lastPitch = null;
            if (st.vshape !== e.shape) { cl.fx[0xE3] = e.shape; st.vshape = e.shape; }
            if ((st.vfine == null ? 15 : st.vfine) !== e.fine) { cl.fx[0xE4] = e.fine; st.vfine = e.fine; }
            var vxy = (e.rate << 4) | e.depth; if (st.vib !== vxy) { cl.fx[0x04] = vxy; st.vib = vxy; }
            if ((st.vfr || 0) !== (e.rfr || 0)) { cl.fx[0xD5] = e.rfr || 0; st.vfr = e.rfr || 0; }
            // fase: posição que, andando até o tique da nota (o efeito vale no começo da linha ou no EDxx), chega em p0
            if (e.p0 != null && e.p0 >= 0) {
              var nst = Math.max(1, d - (cl.fx[0xED] || 0) + 1), bestD6 = 0;
              for (var c6 = 0; c6 < 64; c6++) { var pp = c6, aa = 0; for (var q6 = 0; q6 < nst; q6++) { aa += e.rfr || 0; var cc = 0; while (aa >= 256) { aa -= 256; cc++; } pp = (pp + e.rate + cc) & 63; } if (pp === e.p0) { bestD6 = c6; break; } }
              cl.fx[0xD6] = bestD6;
            }
          } else if (e.k === 'pitch') {
            if (st.note < 0 && !(F.lowNote && st.playing)) return;   // (SCSP: nota abaixo do MIDI 0 continua sendo nota)
            if (seenOn || hasPitch || hasOn || cl.note === 180) lastPitch = e.n + st.add;   // OFF na linha: a altura (soltura) vai na seguinte
            else { setPitch(cl, e.n + st.add, d, true); hasPitch = true; }
          } else if (e.k === 'pan' && F.pan) {
            if (F.pan === 'lr') { if (!hasOn && d * 2 >= rowLen) { lastPan = e; return; } lastPan = null; setPanLR(cl, e.pan, e.lr); return; }
            var pv2 = F.pan === 'fm' ? (e.mute ? 0x00 : panOf(e.pan)) : panPcm(e.pan);
            if (pv2 !== st.pan) { cl.fx[0x08] = pv2; st.pan = pv2; }
          }
        });
        // o que ficou do quadro anterior entra no começo desta linha (se a linha não tem o seu)
        if (rawUse && cl) {
          var rw = lastPitch != null ? rawNote : (rawPitch != null ? rawPitch : rawNote);
          if (rw == null && !hasOn && carry.pitch != null && !hasPitch && cl.note !== 180) rw = carry.raw;
          if (rw != null && (hasOn || hasPitch || (carry.pitch != null && !hasOn))) cl.fx[0x20] = rw;
        }
        if (!hasOn && cl) {
          if (carry.pitch != null && !hasPitch && cl.note !== 180) setPitch(cl, carry.pitch, 0, true);   // OFF nesta linha: a altura que sobrou não vira nota por cima dele (Gauntlet IV)
          if (carry.vol != null && !hasVol && carry.vol !== st.vol) { cl.vol = carry.vol; st.vol = carry.vol; }
        }
        carry.raw = lastPitch != null ? rawPitch : null;
        carry.pitch = lastPitch; carry.vol = lastVol; carry.pan = lastPan; carry.pe = lastPE; carry.glide = lastGlide; carry.off = lastOffC; carry.swap = lastSwap;
      };
      for (var ki = 0; ki < keys.length; ki++) {
        visit(keys[ki]);
        var nx = keys[ki] + 1;
        if ((carry.pitch != null || carry.vol != null || carry.pan != null || carry.pe || carry.glide || carry.off || carry.swap) && nx <= lastRow && (ki + 1 >= keys.length || keys[ki + 1] !== nx)) visit(nx);
      }
    }

    // repetição: na última linha, pula para o ponto de loop (ou para a música)
    var loopRow = -1;
    if (loopFix) {
      loopRow = loopFix.row;
      // último ciclo de linhas mais curto: velocidade da última linha = quadros que faltam; no começo do loop volta a velocidade
      if (G.length === 1 && loopFix.rem !== G[0]) { cell(0, lastRow).fx[0x0F] = loopFix.rem; cell(0, loopRow).fx[0x0F] = G[0]; }
    } else if (res.loopSamples > 0 && res.totalSamples >= res.loopSamples) {   // (igual: a música inteira se repete)
      var lf = Math.round((res.totalSamples - res.loopSamples) / spt);
      loopRow = Math.max(0, rowOf(lf + lead, G).r);
      if (loopRow > lastRow) loopRow = -1;
    }
    if (edFM) { edAcerta(); edEscreve(); edVolume(); edTimbres(); }
    // velocidades alternadas não voltam ao começo no pulo: o trecho repetido precisa ter número par de linhas
    if (G.length > 1 && loopRow >= 0 && (lastRow + 1 - loopRow) % G.length) {
      lastRow += G.length - (lastRow + 1 - loopRow) % G.length;
      nOrd = Math.ceil((lastRow + 1) / patLen);
      if (nOrd > 256) { lastRow -= G.length; nOrd = 256; }
    }
    var endCell = cell(0, lastRow);
    if (loopRow >= 0) { endCell.fx[0x0B] = Math.floor(loopRow / patLen); endCell.fx[0x0D] = loopRow % patLen; }
    else endCell.fx[0xFF] = 0;

    // RG: mais de 8 efeitos numa linha (o driver troca o timbre inteiro num quadro: ~30 ajustes de operador) não cabem:
    // ficam primeiro os de estrutura (atraso, legato, fim/pulo) e depois os de menor
    // código, como antes (o legato EAFF vinha depois na ordem e era cortado: a troca de altura virava nota nova).
    // (passar o resto para a linha seguinte foi testado: os ajustes valem até o próximo instrumento diferente e
    // estragavam a nota seguinte do mesmo instrumento; Super Monaco GP)
    // RG: canal 3 estendido: a troca de modo 18xx vale depois da nota da linha no Furnace; com nota junto vai para a linha
    // anterior (senão a nota normal que vem com a saída do modo especial não soava — Hang-On aos 34 s)
    if (L.ext3) grid.forEach(function (m, ch) {
      m.forEach(function (x, r) { if (x.fx[0x18] != null && x.note != null && x.note !== 180 && r > 0) { var xp = cell(ch, r - 1); if (xp.fx[0x18] == null) xp.fx[0x18] = x.fx[0x18]; delete x.fx[0x18]; } });
    });
    var FXPRI = [0xED, 0xEA, 0x0B, 0x0D, 0xFF];
    var fxRank = function (k) { var i = FXPRI.indexOf(k); return i < 0 ? 100 + k : i; };
    grid.forEach(function (m) {
      m.forEach(function (x0) {
        var ks = Object.keys(x0.fx).map(Number); if (ks.length <= 8) return;
        ks.sort(function (a, b) { return fxRank(a) - fxRank(b); });
        ks.slice(8).forEach(function (k) { delete x0.fx[k]; });
      });
    });
    var fxStats = {};
    grid.forEach(function (m, ch) { m.forEach(function (x) { Object.keys(x.fx).forEach(function (k) { var kk = ch + ':' + (+k).toString(16); fxStats[kk] = (fxStats[kk] || 0) + 1; }); }); });
    // colunas de efeito por canal
    var fxCols = [];
    for (c = 0; c < L.chans; c++) {
      var mx = 1;
      grid[c].forEach(function (x) { mx = Math.max(mx, Object.keys(x.fx).length); });
      fxCols.push(Math.min(8, mx));
    }

    // padrões por canal (iguais são reaproveitados)
    var pats = []; // {ch, idx, bytes}
    var orders = []; // orders[ch][o]
    for (c = 0; c < L.chans; c++) {
      var seen = {}, list = [];
      orders.push([]);
      for (var o = 0; o < nOrd; o++) {
        var pw = new Wr(), skip = 0;
        var flush = function () {
          while (skip > 0) {
            if (skip === 1) { pw.c(0); skip = 0; }
            else { var k = Math.min(skip, 128); pw.c(0x80 | (k - 2)); skip -= k; }
          }
        };
        for (var r = 0; r < patLen; r++) {
          var x = grid[c].get(o * patLen + r);
          var codes = x ? Object.keys(x.fx).map(Number) : [];
          if (!x || (x.note == null && x.ins == null && x.vol == null && !codes.length)) { skip++; continue; }
          flush();
          // ordem fixa das colunas: atraso primeiro, depois o resto
          codes.sort(function (a, b) { return (a === 0xED ? -1 : 0) - (b === 0xED ? -1 : 0) || a - b; });
          codes = codes.slice(0, fxCols[c]);
          var mask = 0, em = 0;
          if (x.note != null) mask |= 1;
          if (x.ins != null) mask |= 2;
          if (x.vol != null) mask |= 4;
          codes.forEach(function (cd, k) { em |= 3 << (k * 2); });
          if (em & 0xFF) mask |= 32;
          if (em & 0xFF00) mask |= 64;
          pw.c(mask);
          if (mask & 32) pw.c(em & 0xFF);
          if (mask & 64) pw.c(em >> 8);
          if (mask & 1) pw.c(x.note);
          if (mask & 2) pw.c(x.ins);
          if (mask & 4) pw.c(x.vol);
          codes.forEach(function (cd) { pw.c(cd & 0xFF); pw.c(x.fx[cd]); });   // chave > 0xFF: mesmo efeito em outro operador (16xy, 50-55xy)
        }
        pw.c(0xFF);
        var body = pw.out(), key = Array.prototype.join.call(body, ',');
        if (seen[key] == null) {
          if (list.length >= 256) throw new Error('Padrões demais no canal ' + L.names[c] + '.');
          seen[key] = list.length; list.push(body);
        }
        orders[c].push(seen[key]);
      }
      list.forEach(function (b, k) { pats.push({ ch: c, idx: k, body: b }); });
    }

    // ---------- arquivo ----------
    var info = res.info || {};
    var w = new Wr();
    w.tag('-Furnace module-'); w.s(228); w.s(0); var infoPtrAt = w.n; w.i(0); w.i(0); w.i(0);
    var infoAt = w.n; w.patchI(infoPtrAt, infoAt);
    var ib = w.block('INFO');
    w.c(0); w.c(S1); w.c(S2); w.c(1);
    w.f(hz);
    w.s(patLen); w.s(nOrd);
    w.c(4); w.c(16);
    w.s(insList.length); w.s(waves.length); w.s(smpList.length);
    w.i(pats.length);
    var k;
    for (k = 0; k < 32; k++) w.c(k < L.sys.length ? L.sys[k].id : 0);
    for (k = 0; k < 32; k++) w.c(64);
    for (k = 0; k < 32; k++) w.c(0);
    var flagPtr = w.n; for (k = 0; k < 32; k++) w.i(0);   // ponteiros das configurações de cada chip (FLAG)
    w.str(info.title || ''); w.str(info.author || '');
    w.f(440);
    [edFM && edPausa ? 1 : 0, edFM ? 1 : 2, 2, 1, 0, 0, edFM ? 0 : 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1].forEach(function (v) { w.c(v); });
    var insPtr = w.n; for (k = 0; k < insList.length; k++) w.i(0);
    var wavPtr = w.n; for (k = 0; k < waves.length; k++) w.i(0);
    var smpPtr = w.n; for (k = 0; k < smpList.length; k++) w.i(0);
    var patPtr = w.n; for (k = 0; k < pats.length; k++) w.i(0);
    for (c = 0; c < L.chans; c++) for (o = 0; o < nOrd; o++) w.c(orders[c][o]);
    for (c = 0; c < L.chans; c++) w.c(fxCols[c]);
    for (c = 0; c < L.chans; c++) w.c(3);
    for (c = 0; c < L.chans; c++) w.c(0);
    for (c = 0; c < L.chans; c++) w.str(L.names[c]);
    for (c = 0; c < L.chans; c++) w.str(L.shorts[c]);
    w.str(tr('Convertido de VGM pelo Chiptune Studio (Registro Gamer).', 'Converted from VGM by Chiptune Studio (Registro Gamer).') + (info.game ? tr('\nJogo: ', '\nGame: ') + info.game : '') +
      tr('\nLinha = ', '\nRow = ') + (G.length === 1 ? R : G.join(' ')) + tr(' quadro(s) a ', ' frame(s) at ') + hz + ' Hz.' +
      (L.fallback.length ? tr('\nSem equivalente no Furnace (viraram samples no ES5506): ', '\nNo Furnace equivalent (turned into samples on the ES5506): ') + L.fallback.join(', ') + '.' : ''));
    w.f(1);
    [0, 0, 0, 0, 0, 1, 1, 0, 0, 1, edFM && edPausa ? 1 : 0, 0, 1, 4, 0, 0, 1, 1, 0, 0, 0, 0, 2, 0, 1, 0, 0, 0].forEach(function (v) { w.c(v); });
    w.s(150); w.s(150);
    w.str(''); w.str(''); w.c(0); w.c(0); w.c(0); w.c(0);
    w.str(L.system); w.str(info.game || ''); w.str(''); w.str(''); w.str(''); w.str('');
    L.sys.forEach(function (s) { w.f(s.vol); w.f(s.pan); w.f(s.fr); });
    w.i(0); w.c(1);
    for (k = 0; k < 8; k++) w.c(0);
    w.c(G.length); for (k = 0; k < 16; k++) w.c(k < G.length ? G[k] : 0);
    w.c(0);
    var adirPtr = w.n; w.i(0); w.i(0); w.i(0);
    w.end(ib);

    for (k = 0; k < 3; k++) { w.patchI(adirPtr + k * 4, w.n); var ab = w.block('ADIR'); w.i(0); w.end(ab); }
    L.sys.forEach(function (sy, j) { if (!sy.flags) return; w.patchI(flagPtr + j * 4, w.n); var fbk = w.block('FLAG'); w.str(sy.flags + '\n'); w.end(fbk); });

    insList.forEach(function (it, j) {
      w.patchI(insPtr + j * 4, w.n);
      insBlock(w, it.t || {}, it.name, it.x);
    });
    waves.forEach(function (wv, j) {
      w.patchI(wavPtr + j * 4, w.n);
      var wb = w.block('WAVE'); w.str(''); w.i(wv.data.length); w.i(0); w.i(wv.max);
      wv.data.forEach(function (v) { w.i(v); }); w.end(wb);
    });
    smpList.forEach(function (s, j) { w.patchI(smpPtr + j * 4, w.n); sampleBlock(w, s); });
    pats.forEach(function (p, j) {
      w.patchI(patPtr + j * 4, w.n);
      var pb = w.block('PATN');
      w.c(0); w.c(p.ch); w.s(p.idx); w.str('');
      w.bytes(p.body);
      w.end(pb);
    });

    return { bytes: w.out(), autoLoop: autoLoop ? { start: autoLoop.start / hz, end: autoLoop.end / hz } : null, rowFrames: R, rowFramesAvg: Rf, rowMode: opts.rowFrames ? 'manual' : rowMode, channels: per.length, totalFrames: totalF, speeds: G.slice(), hz: hz, patLen: patLen, orders: nOrd, rows: lastRow + 1, loopRow: loopRow,
      names: L.names.slice(), sysVols: L.sys.map(function (x) { return { name: x.name, key: x.key, n: x.n, vol: x.vol, flags: x.flags }; }), fxStats: opts.debug ? fxStats : undefined, grid: opts.debug ? grid : undefined, lead: lead, missing: [], sampled: (L.fallback || []).filter(function (v, k, a) { return a.indexOf(v) === k; }), instruments: insList.length, merged: 0, samples: smpList.length, patterns: pats.length, system: L.system, waves: waves.length };
  }

  function fileName(res, fb) {
    var i = (res && res.info) || {};
    var n = (i.game ? i.game + ' - ' : '') + (i.title || fb || 'musica');
    return n.replace(/[\\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 120) + '.fur';
  }

  // ---------- instrumento avulso do Furnace (.fui) — usado pelo editor de timbres ----------
  var DT_INV = [7, 6, 5, 0, 1, 2, 3, 3];  // dt do Furnace (3 = sem desafinação) → nosso (bit 2 = negativo)
  function fui(t, name) {
    var w = new Wr();
    w.tag('FINS'); w.s(228);
    // Mikey (Lynx): leva a realimentação e o valor inicial do LFSR, que é o que dá o timbre no Furnace
    insBody(w, t, name, t.chipKind === 'mikey' && t.mk ? { vmax: 127, mac: [[2, [t.mk.duty], 2], [5, [t.mk.lfsr], 2]] } : {});
    return w.out();
  }
  // lê um .fui (ou o INS2 de dentro de um .fur) e devolve o timbre FM no formato do Chiptune Studio
  function readFui(u8) {
    var p = 0, dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    function tag() { return String.fromCharCode(u8[p], u8[p + 1]); }
    var magic = String.fromCharCode(u8[0], u8[1], u8[2], u8[3]);
    if (magic !== 'FINS') throw new Error('not a Furnace instrument (.fui)');
    p = 4; var ver = dv.getUint16(p, true); p += 2; var type = u8[p]; p += 2;
    var t = null, name = '';
    while (p + 4 <= u8.length) {
      var tg = tag(); p += 2; if (tg === 'EN') break;
      var len = dv.getUint16(p, true); p += 2; var end = p + len;
      if (tg === 'NA') { var q = p; while (q < end && u8[q]) q++; name = new TextDecoder().decode(u8.subarray(p, q)); }
      else if (tg === 'FM' && (type === 13 || type === 14)) {
        // OPL / OPLL do Furnace → timbre OPL do Chiptune Studio
        var oen = u8[p], ocnt = (oen & 15) === 4 && type === 14 ? 4 : 2, ox = u8[p + 1], oo = p + 4 + (ver >= 224 ? 1 : 0), OP = [];
        for (var oi = 0; oi < ocnt; oi++) {
          var ob = u8.subarray(oo + oi * 8, oo + oi * 8 + 8);
          OP.push({ ksr: ob[0] >> 7, mul: ob[0] & 15, egt: type === 13 ? ((ob[6] & 8) ? 1 : 0) : ob[1] >> 7, tl: ob[1] & 63, vib: (ob[2] >> 5) & 1, ar: ob[2] & 15,
                    am: ob[3] >> 7, ksl: (ob[3] >> 5) & 3, dr: ob[3] & 15, sl: ob[5] >> 4, rr: ob[5] & 15, ws: ob[7] & 7, off: !(oen & (16 << oi)) });
        }
        var okind = type === 13 ? 'opll' : (OP.some(function (q) { return q.ws > 3; }) || ocnt === 4 ? 'opl3' : 'opl2'), oc = okind === 'opl3' ? 14318180 : 3579545;
        t = { type: 'opl', oplKind: okind, clock: oc, rate: okind === 'opl3' ? oc / 288 : oc / 72, alg: (ox >> 4) & (ocnt === 4 ? 3 : 1), fb: ox & 7,
              four: ocnt === 4, dam: 0, dvb: 0, tune: 0, ops: ocnt === 4 ? [OP[0], OP[2], OP[1], OP[3]] : OP, chip: { opll: 'YM2413', opl2: 'YM3812', opl3: 'YMF262' }[okind] };
      }
      else if (tg === 'FM') {
        var en = u8[p], cnt = en & 15, x = u8[p + 1];
        t = { type: 'fm', fmKind: type === 33 ? 'opm' : 'opn', alg: (x >> 4) & 7, fb: x & 7, ams: (u8[p + 2] >> 3) & 3, fms: u8[p + 2] & 7, lfo: -1, opmLfo: null, tune: 0, ops: [] };
        var o = p + 4 + (ver >= 224 ? 1 : 0), F = [];
        for (var i = 0; i < 4; i++) {
          var b = i < cnt ? u8.subarray(o + i * 8, o + i * 8 + 8) : new Uint8Array(8);
          F.push({ dt: DT_INV[(b[0] >> 4) & 7], mul: b[0] & 15, tl: b[1] & 127, ks: (b[2] >> 6) & 3, ar: b[2] & 31, am: (b[3] >> 7) & 1, d1r: b[3] & 31,
                   d2r: b[4] & 31, sl: (b[5] >> 4) & 15, rr: b[5] & 15, ssg: b[6] & 15, dt2: (b[7] >> 3) & 3, off: !(en & (16 << i)) });
        }
        t.ops = [F[0], F[2], F[1], F[3]];
      }
      p = end;
    }
    if (!t) throw new Error('only FM instruments can be opened for now');
    t.name = name;
    return t;
  }
  root.RGFUR = { build: build, fileName: fileName, fui: fui, readFui: readFui };
})(typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : this);
if (typeof module !== 'undefined') module.exports = (typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : this).RGFUR;
