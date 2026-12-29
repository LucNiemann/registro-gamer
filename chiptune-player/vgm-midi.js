// Leitor de VGM + conversores para MIDI e Furnace (Chiptune Studio · Registro Gamer)
// Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer · SPDX-License-Identifier: GPL-3.0-or-later (com os termos de ADDITIONAL-TERMS.md)
/*
 * Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Licença GPL 3 com termos adicionais de crédito (seção 7): veja ADDITIONAL-TERMS.md no repositório.
 * GPL 3 license with additional attribution terms (section 7): see ADDITIONAL-TERMS.md in the repository.
 */
/* SID (Commodore 64): roda o programa da música (6502) e grava cada escrita no chip de som.
   Só PSID/RSID simples: init + play (ou a interrupção que o próprio programa instala), a 50 Hz (PAL) ou no tempo do timer da CIA.
   Devolve o mesmo registro que o rg-rip.wasm: [tempo (s), chip 20, registrador, valor] ... */
var RGSID = (function () {
  'use strict';
  function u16be(b, o) { return (b[o] << 8) | b[o + 1]; }

  function CPU(mem) {
    this.m = mem; this.a = 0; this.x = 0; this.y = 0; this.s = 0xFF; this.pc = 0; this.p = 0x24; this.cyc = 0;
  }
  var C = 1, Z = 2, I = 4, D = 8, B = 16, U = 32, V = 64, N = 128;
  // tabela de ciclos (aproximada; o tempo da música vem dos quadros, não de cada instrução)
  var CYC = [7,6,2,8,3,3,5,5,3,2,2,2,4,4,6,6, 2,5,2,8,4,4,6,6,2,4,2,7,4,4,7,7, 6,6,2,8,3,3,5,5,4,2,2,2,4,4,6,6, 2,5,2,8,4,4,6,6,2,4,2,7,4,4,7,7,
    6,6,2,8,3,3,5,5,3,2,2,2,3,4,6,6, 2,5,2,8,4,4,6,6,2,4,2,7,4,4,7,7, 6,6,2,8,3,3,5,5,4,2,2,2,5,4,6,6, 2,5,2,8,4,4,6,6,2,4,2,7,4,4,7,7,
    2,6,2,6,3,3,3,3,2,2,2,2,4,4,4,4, 2,6,2,6,4,4,4,4,2,5,2,5,5,5,5,5, 2,6,2,6,3,3,3,3,2,2,2,2,4,4,4,4, 2,5,2,5,4,4,4,4,2,4,2,4,4,4,4,4,
    2,6,2,8,3,3,5,5,2,2,2,2,4,4,6,6, 2,5,2,8,4,4,6,6,2,4,2,7,4,4,7,7, 2,6,2,8,3,3,5,5,2,2,2,2,4,4,6,6, 2,5,2,8,4,4,6,6,2,4,2,7,4,4,7,7];
  CPU.prototype.rd = function (a) { return this.m.rd(a & 0xFFFF); };
  CPU.prototype.wr = function (a, v) { this.m.wr(a & 0xFFFF, v & 255); };
  CPU.prototype.push = function (v) { this.m.ram[0x100 | this.s] = v & 255; this.s = (this.s - 1) & 255; };
  CPU.prototype.pull = function () { this.s = (this.s + 1) & 255; return this.m.ram[0x100 | this.s]; };
  CPU.prototype.nz = function (v) { this.p = (this.p & ~(Z | N)) | (v & 255 ? 0 : Z) | (v & N); return v & 255; };
  CPU.prototype.step = function () {
    var op = this.rd(this.pc), pc = this.pc + 1, ad = 0, v, t, self = this;
    this.cyc += CYC[op];
    var mode = MODE[op];
    switch (mode) {   // endereço do operando
      case 1: ad = pc; pc += 1; break;                                                         // imediato
      case 2: ad = this.rd(pc); pc += 1; break;                                               // página zero
      case 3: ad = (this.rd(pc) + this.x) & 255; pc += 1; break;                              // zp,X
      case 4: ad = (this.rd(pc) + this.y) & 255; pc += 1; break;                              // zp,Y
      case 5: ad = this.rd(pc) | (this.rd(pc + 1) << 8); pc += 2; break;                      // absoluto
      case 6: ad = ((this.rd(pc) | (this.rd(pc + 1) << 8)) + this.x) & 0xFFFF; pc += 2; break;
      case 7: ad = ((this.rd(pc) | (this.rd(pc + 1) << 8)) + this.y) & 0xFFFF; pc += 2; break;
      case 8: t = (this.rd(pc) + this.x) & 255; ad = this.rd(t) | (this.rd((t + 1) & 255) << 8); pc += 1; break;      // (zp,X)
      case 9: t = this.rd(pc); ad = ((this.rd(t) | (this.rd((t + 1) & 255) << 8)) + this.y) & 0xFFFF; pc += 1; break; // (zp),Y
      case 10: t = this.rd(pc) | (this.rd(pc + 1) << 8); ad = this.rd(t) | (this.rd((t & 0xFF00) | ((t + 1) & 255)) << 8); pc += 2; break; // (ind)
      case 11: ad = pc; pc += 1; break;                                                        // relativo
    }
    this.pc = pc & 0xFFFF;
    var nm = NAME[op];
    switch (nm) {
      case 'LDA': this.a = this.nz(this.rd(ad)); break;
      case 'LDX': this.x = this.nz(this.rd(ad)); break;
      case 'LDY': this.y = this.nz(this.rd(ad)); break;
      case 'LAX': this.a = this.x = this.nz(this.rd(ad)); break;
      case 'STA': this.wr(ad, this.a); break;
      case 'STX': this.wr(ad, this.x); break;
      case 'STY': this.wr(ad, this.y); break;
      case 'SAX': this.wr(ad, this.a & this.x); break;
      case 'TAX': this.x = this.nz(this.a); break; case 'TAY': this.y = this.nz(this.a); break;
      case 'TXA': this.a = this.nz(this.x); break; case 'TYA': this.a = this.nz(this.y); break;
      case 'TSX': this.x = this.nz(this.s); break; case 'TXS': this.s = this.x; break;
      case 'PHA': this.push(this.a); break; case 'PHP': this.push(this.p | B | U); break;
      case 'PLA': this.a = this.nz(this.pull()); break; case 'PLP': this.p = (this.pull() & ~B) | U; break;
      case 'AND': this.a = this.nz(this.a & this.rd(ad)); break;
      case 'ORA': this.a = this.nz(this.a | this.rd(ad)); break;
      case 'EOR': this.a = this.nz(this.a ^ this.rd(ad)); break;
      case 'ADC': this.adc(this.rd(ad)); break;
      case 'SBC': this.adc(this.rd(ad) ^ 255); break;
      case 'CMP': this.cmp(this.a, this.rd(ad)); break; case 'CPX': this.cmp(this.x, this.rd(ad)); break; case 'CPY': this.cmp(this.y, this.rd(ad)); break;
      case 'BIT': v = this.rd(ad); this.p = (this.p & ~(Z | V | N)) | (v & this.a ? 0 : Z) | (v & (V | N)); break;
      case 'INC': v = this.nz(this.rd(ad) + 1); this.wr(ad, v); break;
      case 'DEC': v = this.nz(this.rd(ad) - 1); this.wr(ad, v); break;
      case 'INX': this.x = this.nz(this.x + 1); break; case 'INY': this.y = this.nz(this.y + 1); break;
      case 'DEX': this.x = this.nz(this.x - 1); break; case 'DEY': this.y = this.nz(this.y - 1); break;
      case 'ASL': case 'LSR': case 'ROL': case 'ROR':
        v = mode === 0 ? this.a : this.rd(ad);
        var c0 = this.p & C, res;
        if (nm === 'ASL') { res = v << 1; this.p = (this.p & ~C) | (v >> 7); }
        else if (nm === 'LSR') { res = v >> 1; this.p = (this.p & ~C) | (v & 1); }
        else if (nm === 'ROL') { res = (v << 1) | c0; this.p = (this.p & ~C) | (v >> 7); }
        else { res = (v >> 1) | (c0 << 7); this.p = (this.p & ~C) | (v & 1); }
        res = this.nz(res);
        if (mode === 0) this.a = res; else this.wr(ad, res);
        break;
      case 'SLO': v = this.rd(ad); this.p = (this.p & ~C) | (v >> 7); v = (v << 1) & 255; this.wr(ad, v); this.a = this.nz(this.a | v); break;
      case 'RLA': v = this.rd(ad); t = this.p & C; this.p = (this.p & ~C) | (v >> 7); v = ((v << 1) | t) & 255; this.wr(ad, v); this.a = this.nz(this.a & v); break;
      case 'SRE': v = this.rd(ad); this.p = (this.p & ~C) | (v & 1); v >>= 1; this.wr(ad, v); this.a = this.nz(this.a ^ v); break;
      case 'RRA': v = this.rd(ad); t = this.p & C; this.p = (this.p & ~C) | (v & 1); v = (v >> 1) | (t << 7); this.wr(ad, v); this.adc(v); break;
      case 'DCP': v = (this.rd(ad) - 1) & 255; this.wr(ad, v); this.cmp(this.a, v); break;
      case 'ISB': v = (this.rd(ad) + 1) & 255; this.wr(ad, v); this.adc(v ^ 255); break;
      case 'ANC': this.a = this.nz(this.a & this.rd(ad)); this.p = (this.p & ~C) | (this.a >> 7); break;
      case 'ALR': this.a &= this.rd(ad); this.p = (this.p & ~C) | (this.a & 1); this.a = this.nz(this.a >> 1); break;
      case 'ARR': this.a &= this.rd(ad); this.a = this.nz((this.a >> 1) | ((this.p & C) << 7)); this.p = (this.p & ~(C | V)) | ((this.a >> 6) & 1) | (((this.a >> 6) ^ (this.a >> 5)) & 1 ? V : 0); break;
      case 'AXS': v = (this.a & this.x) - this.rd(ad); this.p = (this.p & ~C) | (v >= 0 ? C : 0); this.x = this.nz(v); break;
      case 'JMP': this.pc = ad; break;
      case 'JSR': t = (this.pc - 1) & 0xFFFF; this.push(t >> 8); this.push(t); this.pc = ad; break;
      case 'RTS': t = this.pull(); t |= this.pull() << 8; this.pc = (t + 1) & 0xFFFF; break;
      case 'RTI': this.p = (this.pull() & ~B) | U; t = this.pull(); t |= this.pull() << 8; this.pc = t; break;
      case 'BRK': t = (this.pc + 1) & 0xFFFF; this.push(t >> 8); this.push(t); this.push(this.p | B | U); this.p |= I; this.pc = this.rd(0xFFFE) | (this.rd(0xFFFF) << 8); break;
      case 'BPL': this.br(!(this.p & N), ad); break; case 'BMI': this.br(this.p & N, ad); break;
      case 'BVC': this.br(!(this.p & V), ad); break; case 'BVS': this.br(this.p & V, ad); break;
      case 'BCC': this.br(!(this.p & C), ad); break; case 'BCS': this.br(this.p & C, ad); break;
      case 'BNE': this.br(!(this.p & Z), ad); break; case 'BEQ': this.br(this.p & Z, ad); break;
      case 'CLC': this.p &= ~C; break; case 'SEC': this.p |= C; break; case 'CLI': this.p &= ~I; break; case 'SEI': this.p |= I; break;
      case 'CLV': this.p &= ~V; break; case 'CLD': this.p &= ~D; break; case 'SED': this.p |= D; break;
      case 'NOP': if (mode) this.rd(ad); break;
      case 'KIL': this.pc = (this.pc - 1) & 0xFFFF; this.jam = true; break;
    }
  };
  CPU.prototype.br = function (cond, ad) { if (cond) { var o = this.rd(ad); this.pc = (this.pc + ((o << 24) >> 24)) & 0xFFFF; this.cyc++; } };
  CPU.prototype.cmp = function (r, v) { var t = r - v; this.p = (this.p & ~(C | Z | N)) | (t >= 0 ? C : 0) | (t & 255 ? 0 : Z) | (t & N); };
  CPU.prototype.adc = function (v) {
    if (this.p & D) {   // modo decimal (BCD)
      var lo = (this.a & 15) + (v & 15) + (this.p & C), hi = (this.a >> 4) + (v >> 4);
      if (lo > 9) { lo += 6; hi++; }
      if (hi > 9) hi += 6;
      var r = ((hi << 4) | (lo & 15)) & 255;
      this.p = (this.p & ~(C | Z | N | V)) | (hi > 15 ? C : 0) | (r ? 0 : Z) | (r & N);
      this.a = r; return;
    }
    var s = this.a + v + (this.p & C);
    this.p = (this.p & ~(C | V)) | (s > 255 ? C : 0) | ((~(this.a ^ v) & (this.a ^ s) & 0x80) ? V : 0);
    this.a = this.nz(s);
  };
  // decodificação: nome e modo de cada opcode (0 implícito/acumulador)
  var NAME = [], MODE = [];
  (function () {
    var t = {
      LDA: [[0xA9, 1], [0xA5, 2], [0xB5, 3], [0xAD, 5], [0xBD, 6], [0xB9, 7], [0xA1, 8], [0xB1, 9]], LDX: [[0xA2, 1], [0xA6, 2], [0xB6, 4], [0xAE, 5], [0xBE, 7]],
      LDY: [[0xA0, 1], [0xA4, 2], [0xB4, 3], [0xAC, 5], [0xBC, 6]], STA: [[0x85, 2], [0x95, 3], [0x8D, 5], [0x9D, 6], [0x99, 7], [0x81, 8], [0x91, 9]],
      STX: [[0x86, 2], [0x96, 4], [0x8E, 5]], STY: [[0x84, 2], [0x94, 3], [0x8C, 5]],
      ADC: [[0x69, 1], [0x65, 2], [0x75, 3], [0x6D, 5], [0x7D, 6], [0x79, 7], [0x61, 8], [0x71, 9]], SBC: [[0xE9, 1], [0xEB, 1], [0xE5, 2], [0xF5, 3], [0xED, 5], [0xFD, 6], [0xF9, 7], [0xE1, 8], [0xF1, 9]],
      AND: [[0x29, 1], [0x25, 2], [0x35, 3], [0x2D, 5], [0x3D, 6], [0x39, 7], [0x21, 8], [0x31, 9]], ORA: [[0x09, 1], [0x05, 2], [0x15, 3], [0x0D, 5], [0x1D, 6], [0x19, 7], [0x01, 8], [0x11, 9]],
      EOR: [[0x49, 1], [0x45, 2], [0x55, 3], [0x4D, 5], [0x5D, 6], [0x59, 7], [0x41, 8], [0x51, 9]], CMP: [[0xC9, 1], [0xC5, 2], [0xD5, 3], [0xCD, 5], [0xDD, 6], [0xD9, 7], [0xC1, 8], [0xD1, 9]],
      CPX: [[0xE0, 1], [0xE4, 2], [0xEC, 5]], CPY: [[0xC0, 1], [0xC4, 2], [0xCC, 5]], BIT: [[0x24, 2], [0x2C, 5]],
      INC: [[0xE6, 2], [0xF6, 3], [0xEE, 5], [0xFE, 6]], DEC: [[0xC6, 2], [0xD6, 3], [0xCE, 5], [0xDE, 6]],
      ASL: [[0x0A, 0], [0x06, 2], [0x16, 3], [0x0E, 5], [0x1E, 6]], LSR: [[0x4A, 0], [0x46, 2], [0x56, 3], [0x4E, 5], [0x5E, 6]],
      ROL: [[0x2A, 0], [0x26, 2], [0x36, 3], [0x2E, 5], [0x3E, 6]], ROR: [[0x6A, 0], [0x66, 2], [0x76, 3], [0x6E, 5], [0x7E, 6]],
      JMP: [[0x4C, 5], [0x6C, 10]], JSR: [[0x20, 5]], RTS: [[0x60, 0]], RTI: [[0x40, 0]], BRK: [[0x00, 0]],
      BPL: [[0x10, 11]], BMI: [[0x30, 11]], BVC: [[0x50, 11]], BVS: [[0x70, 11]], BCC: [[0x90, 11]], BCS: [[0xB0, 11]], BNE: [[0xD0, 11]], BEQ: [[0xF0, 11]],
      TAX: [[0xAA, 0]], TAY: [[0xA8, 0]], TXA: [[0x8A, 0]], TYA: [[0x98, 0]], TSX: [[0xBA, 0]], TXS: [[0x9A, 0]], PHA: [[0x48, 0]], PHP: [[0x08, 0]], PLA: [[0x68, 0]], PLP: [[0x28, 0]],
      INX: [[0xE8, 0]], INY: [[0xC8, 0]], DEX: [[0xCA, 0]], DEY: [[0x88, 0]],
      CLC: [[0x18, 0]], SEC: [[0x38, 0]], CLI: [[0x58, 0]], SEI: [[0x78, 0]], CLV: [[0xB8, 0]], CLD: [[0xD8, 0]], SED: [[0xF8, 0]],
      LAX: [[0xA7, 2], [0xB7, 4], [0xAF, 5], [0xBF, 7], [0xA3, 8], [0xB3, 9], [0xAB, 1]], SAX: [[0x87, 2], [0x97, 4], [0x8F, 5], [0x83, 8]],
      SLO: [[0x07, 2], [0x17, 3], [0x0F, 5], [0x1F, 6], [0x1B, 7], [0x03, 8], [0x13, 9]], RLA: [[0x27, 2], [0x37, 3], [0x2F, 5], [0x3F, 6], [0x3B, 7], [0x23, 8], [0x33, 9]],
      SRE: [[0x47, 2], [0x57, 3], [0x4F, 5], [0x5F, 6], [0x5B, 7], [0x43, 8], [0x53, 9]], RRA: [[0x67, 2], [0x77, 3], [0x6F, 5], [0x7F, 6], [0x7B, 7], [0x63, 8], [0x73, 9]],
      DCP: [[0xC7, 2], [0xD7, 3], [0xCF, 5], [0xDF, 6], [0xDB, 7], [0xC3, 8], [0xD3, 9]], ISB: [[0xE7, 2], [0xF7, 3], [0xEF, 5], [0xFF, 6], [0xFB, 7], [0xE3, 8], [0xF3, 9]],
      ANC: [[0x0B, 1], [0x2B, 1]], ALR: [[0x4B, 1]], ARR: [[0x6B, 1]], AXS: [[0xCB, 1]],
      NOP: [[0xEA, 0], [0x1A, 0], [0x3A, 0], [0x5A, 0], [0x7A, 0], [0xDA, 0], [0xFA, 0], [0x80, 1], [0x82, 1], [0x89, 1], [0xC2, 1], [0xE2, 1], [0x04, 2], [0x44, 2], [0x64, 2],
        [0x14, 3], [0x34, 3], [0x54, 3], [0x74, 3], [0xD4, 3], [0xF4, 3], [0x0C, 5], [0x1C, 6], [0x3C, 6], [0x5C, 6], [0x7C, 6], [0xDC, 6], [0xFC, 6]]
    };
    for (var i = 0; i < 256; i++) { NAME[i] = 'KIL'; MODE[i] = 0; }
    for (var k in t) t[k].forEach(function (x) { NAME[x[0]] = k; MODE[x[0]] = x[1]; });
  })();

  // ───── memória do C64 (RAM + E/S: SID, CIA, VIC) ─────
  function Mem(log) {
    this.ram = new Uint8Array(0x10000); this.sid = new Uint8Array(32); this.log = log; this.t = 0; this.s2 = 0; this.s3 = 0;
    this.ciaLat = 0x4025; this.ciaCtl = 0; this.raster = 0;
  }
  Mem.prototype.io = function () { var b = this.ram[1] & 7; return b !== 0 && b !== 4 && (b & 4); };   // E/S visível em $D000-$DFFF
  Mem.prototype.rd = function (a) {
    if (a >= 0xD000 && a < 0xE000 && this.io()) {
      if (a >= 0xD400 && a < 0xD800) { var r = a & 31; if (r === 0x1B) return (Math.random() * 256) | 0; if (r === 0x1C) return 0; return 0; }
      if (a === 0xD012) { this.raster = (this.raster + 1) % 312; return this.raster & 255; }
      if (a === 0xD011) return (this.raster >> 1) & 0x80;
      if (a === 0xDC04) return this.ciaLat & 255; if (a === 0xDC05) return this.ciaLat >> 8;
      if (a === 0xDC0D || a === 0xDD0D) return 0;
      return 0;
    }
    return this.ram[a];
  };
  Mem.prototype.wr = function (a, v) {
    if (a >= 0xD000 && a < 0xE000 && this.io()) {
      if (a >= 0xD400 && a < 0xD800) { var r = a & 31, a5 = a & 0xFFE0; if (r < 25) { if (this.s2 && a5 === this.s2) { this.log(r | 32, v); return; } if (this.s3 && a5 === this.s3) { this.log(r | 64, v); return; } this.sid[r] = v; this.log(r, v); } return; }
      if (a >= 0xDE00 && (this.s2 && (a & 0xFFE0) === this.s2 || this.s3 && (a & 0xFFE0) === this.s3)) { if ((a & 31) < 25) this.log((a & 31) | ((a & 0xFFE0) === this.s2 ? 32 : 64), v); return; }
      if (a === 0xDC04) { this.ciaLat = (this.ciaLat & 0xFF00) | v; return; }
      if (a === 0xDC05) { this.ciaLat = (this.ciaLat & 0xFF) | (v << 8); return; }
      if (a === 0xDC0E) { this.ciaCtl = v; return; }
      return;
    }
    this.ram[a] = v;
  };

  // roda o programa: devolve { log: Float64Array, seconds, tracks, info }
  function rip(b, track, seconds) {
    var magic = String.fromCharCode(b[0], b[1], b[2], b[3]);
    if (magic !== 'PSID' && magic !== 'RSID') throw new Error('não é SID');
    var ver = u16be(b, 4), dataO = u16be(b, 6), load = u16be(b, 8), init = u16be(b, 10), play = u16be(b, 12), songs = u16be(b, 14), start = u16be(b, 16);
    var speed = ((b[18] << 24) | (b[19] << 16) | (b[20] << 8) | b[21]) >>> 0;
    var flags = ver >= 2 && b.length > 0x77 ? u16be(b, 0x76) : 0, ntsc = ((flags >> 2) & 3) === 2;
    var str = function (o) { var s = ''; for (var i = 0; i < 32 && b[o + i]; i++) s += String.fromCharCode(b[o + i]); return s; };
    var info = { song: str(0x16), author: str(0x36), game: '', system: 'Commodore 64', model: ((flags >> 4) & 3) === 2 ? '8580' : '6581' };
    var p = dataO; if (!load) { load = b[p] | (b[p + 1] << 8); p += 2; }
    var song = track == null ? (start ? start - 1 : 0) : track; if (song >= songs) song = 0;
    var clock = ntsc ? 1022727 : 985248, L = [], cyc = 0, base = 0;
    // o volume geral ($D418) escrito milhares de vezes por segundo é sample digitalizado (digi): fica de fora
    var last18 = -1, t18 = -1;
    var mem = new Mem(function (r, v) {
      var tt = (base + cpu.cyc) / clock;
      if (r === 0x18) { if (v === last18 || tt - t18 < 0.002) return; last18 = v; t18 = tt; }
      if (L.length < 4e6) L.push(tt, 20, r, v);
    });
    // PSID v3 e v4: o endereço do 2º e do 3º SID (de $D420 a $D7E0; de $DE00 a $DFE0)
    var ends = function (o, v) { var x = ver >= v && dataO > o ? b[o] : 0; return x && !(x & 1) && (x >= 0x42 && x <= 0x7E || x >= 0xE0 && x <= 0xFE) ? 0xD000 | x << 4 : 0; };
    mem.s2 = ends(0x7A, 3); mem.s3 = ends(0x7B, 4);
    mem.ram.set(b.subarray(p, Math.min(b.length, p + 0x10000 - load)), load);
    // ROM do KERNAL não existe: rotinas de saída de interrupção viram "PLA TAY PLA TAX PLA RTI"
    // (só onde a música não tem código: o player do Sidplayer, no MUS, fica em $E000-$EC95)
    var fimCarga = load + Math.min(b.length - p, 0x10000 - load);
    [0xEA31, 0xEA81, 0xEA7E, 0xFEBC].forEach(function (a) { if (a + 6 <= load || a >= fimCarga) mem.ram.set([0x68, 0xA8, 0x68, 0xAA, 0x68, 0x40], a); });
    mem.ram[0x0314] = 0x31; mem.ram[0x0315] = 0xEA; mem.ram[0xFFFE] = 0x48; mem.ram[0xFFFF] = 0xFF;
    mem.ram.set([0x48, 0x8A, 0x48, 0x98, 0x48, 0x6C, 0x14, 0x03], 0xFF48);   // entrada da IRQ do KERNAL
    mem.ram[1] = magic === 'PSID' && play && (init < 0xA000 || init >= 0xE000) ? 0x37 : 0x37;
    var cpu = new CPU(mem);
    var SENT = 0xFFF0; mem.ram[SENT] = 0x02;   // fim da chamada: instrução que trava (KIL)
    function call(addr, a, irq) {
      cpu.jam = false; cpu.s = 0xFF;
      var r = SENT - 1; cpu.push(r >> 8); cpu.push(r & 255);
      if (irq) { cpu.push(SENT >> 8); cpu.push(SENT & 255); cpu.push(cpu.p & ~16); }
      cpu.a = a || 0; cpu.pc = addr; cpu.p |= 4;
      var lim = cpu.cyc + 400000;
      while (!cpu.jam && cpu.pc !== SENT && cpu.cyc < lim) cpu.step();
    }
    call(init, song); base = 0;
    var useCia = speed & (1 << Math.min(31, song)), frames = 0, total = seconds * clock;
    var irqVec = function () { return (mem.ram[1] & 2) ? 0xFF48 : (mem.ram[0xFFFE] | (mem.ram[0xFFFF] << 8)); };
    var lastCyc = 0;
    while (cyc < total && frames < 60 * 60 * 20) {
      var period = useCia || (!play && mem.ciaLat !== 0x4025) ? (mem.ciaLat || 0x4025) + 1 : (ntsc ? 17045 : 19656);
      base = cyc; cyc += period; cpu.cyc = 0; frames++;
      if (play) call(play, 0); else call(irqVec(), 0, true);
    }
    return { log: new Float64Array(L), blob: new Uint8Array(0), info: info, seconds: seconds, tracks: songs, start: start ? start - 1 : 0, clock: clock };
  }
  function tracks(b) { return u16be(b, 14); }
  return { rip: rip, tracks: tracks };
})();


// Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer
// SPDX-License-Identifier: GPL-3.0-or-later
// Licença GPL 3 com termos adicionais de crédito (seção 7): veja ADDITIONAL-TERMS.md no repositório.
//
// XGM, XGM2 e XGC (música do SGDK, Mega Drive) -> VGM na memória.  Extensões: .xgm, .xgc, .xg2/.xgm2 (XGM2) e .xgz (gzip).
// Formatos e driver do Z80: Stephane Dallongeville (SGDK, licença MIT): bin/xgm.txt, bin/xgm2.txt e src/snd.
// Refaz, quadro a quadro, o que o driver faz no console: escritas no YM2612 e no SN76489, variações (delta) do XGM2, prioridade dos
// samples e a mistura dos canais de PCM no DAC do FM 6 (XGM: 4 a 14 kHz; XGM2: 3 a 13,3 kHz ou 6,65 kHz).
// RGXGM.detect(bytes, extensao) -> '' | 'xgm' | 'xgc' | 'xgm2'      RGXGM.tracks(bytes, ext) -> quantas músicas
// RGXGM.toVgm(bytes, { ext, track }) -> Uint8Array com o VGM
var RGXGM = (function () {
  'use strict';
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u24(b, o) { return b[o] | (b[o + 1] << 8) | (b[o + 2] << 16); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  function tag(b, o, s) { for (var i = 0; i < s.length; i++) if (b[o + i] !== s.charCodeAt(i)) return false; return true; }
  // XGM2 compilado: igual ao .xgm sem os 4 bytes "XGM2"
  function pareceX2(b, o) {
    if (b.length < o + 0x104 || b[o] !== 0x10 || b[o + 1] > 15) return false;
    var f = b[o + 1], n = o + 0x100 + ((f & 2) ? 0x300 : 0) + (u16(b, o + 2) + u16(b, o + 4) + u16(b, o + 6)) * 256;
    return u16(b, o + 4) > 0 && n <= b.length + 512;
  }
  function pareceXgc(b) {
    if (b.length < 0x108 || b[0xFE] > 2 || b[0xFF] > 7) return false;
    var s = u16(b, 0xFC) * 256, m = 0x100 + s; if (m + 8 > b.length) return false;
    var n = u32(b, m); if (n < 4 || m + 4 + n > b.length + 256) return false;
    for (var i = 0; i < 63; i++) { var a = u16(b, i * 4), t = u16(b, i * 4 + 2); if (a !== 0xFFFF && (a + t) * 256 > s) return false; }
    return b[m + 4] > 0;
  }
  function detect(b, ext) {
    if (!b || b.length < 0x108) return '';
    if (tag(b, 0, 'XGM ')) return 'xgm';
    if (tag(b, 0, 'XGM2')) return 'xgm2';
    if (/^(xgc|bin|xgm|xg2|xgm2|xgz)$/i.test(ext || '')) { if (pareceX2(b, 0)) return 'xgm2'; if (pareceXgc(b)) return 'xgc'; }
    return '';
  }

  // ── leitura: cada música vira { pal, amostras: {id: Uint8Array com sinal}, quadros, laco } ──
  // quadro = lista de ações: [porta, reg, valor] (0/1 = YM2612, 2 = SN76489) ou [3, canal, id, prioridade, meia]
  function leAmostras1(b, tab, base) {
    var r = {};
    for (var i = 0; i < 63; i++) { var a = u16(b, tab + i * 4), n = u16(b, tab + i * 4 + 2); if (a === 0xFFFF || !n) continue; var x = b.subarray(base + a * 256, base + (a + n) * 256); if (x.length) r[i + 1] = x; }
    return r;
  }
  function leXgm(b, trk) {
    var S = u16(b, 0x100) * 256, fl = b[0x103], p = 0x104 + S, am = leAmostras1(b, 4, 0x104), t = 0, gd = null;
    for (;;) {
      var n = u32(b, p), q = p + 4; p = q + n; gd = null;
      if ((fl & 2) && tag(b, p, 'Gd3 ')) { var g = 12 + u32(b, p + 8); gd = b.subarray(p, p + g); p += g; }
      if (t++ >= trk || !(fl & 4) || p + 8 > b.length) return { pal: fl & 1, am: am, gd3: gd, m: corre1(b.subarray(q, q + n)) };
    }
  }
  function contaXgm(b) {
    var fl = b[0x103], p = 0x104 + u16(b, 0x100) * 256, t = 0;
    while (p + 5 <= b.length) { var n = u32(b, p); if (n < 1 || p + 4 + n > b.length + 256) break; t++; p += 4 + n; if ((fl & 2) && tag(b, p, 'Gd3 ')) p += 12 + u32(b, p + 8); if (!(fl & 4)) break; }
    return Math.max(1, t);
  }
  function corre1(d) {   // comandos do XGM
    var o = 0, Q = [], q = [], onde = {}, laco = -1, i, n; onde[0] = 0;
    while (o < d.length) {
      var c = d[o], k = c >> 4; onde[o] = Q.length; n = (c & 15) + 1;
      if (c === 0) { Q.push(q); q = []; o++; }
      else if (k === 1) { for (i = 0; i < n; i++) q.push([2, 0, d[o + 1 + i]]); o += 1 + n; }
      else if (k === 2 || k === 3) { for (i = 0; i < n; i++) q.push([k - 2, d[o + 1 + i * 2], d[o + 2 + i * 2]]); o += 1 + 2 * n; }
      else if (k === 4) { for (i = 0; i < n; i++) q.push([0, 0x28, d[o + 1 + i]]); o += 1 + n; }
      else if (k === 5) { q.push([3, c & 3, d[o + 1], c & 12, 0]); o += 2; }
      else if (c === 0x7E) { laco = u24(d, o + 1); break; }
      else break;   // 7F: fim
    }
    if (q.length) { if (laco >= 0 && onde[laco] != null && onde[laco] < Q.length) { Q.resto = q; } else Q.push(q); }
    return { Q: Q, laco: laco >= 0 && onde[laco] != null ? onde[laco] : -1 };
  }
  function leXgc(b) {
    var S = u16(b, 0xFC) * 256, p = 0x100 + S, n = u32(b, p), d = b.subarray(p + 4, p + 4 + n), o = 0, Q = [], q = [], onde = {}, laco = -1, fim = false, i, m;
    while (o < d.length && !fim) {
      var tam = d[o], f = o + tam, pula = false; onde[o] = Q.length; if (!tam) break; o++;
      while (o < f && o < d.length) {
        var c = d[o] >> 1, k = c >> 4; m = (c & 15) + 1;
        if (c === 0x7E) { laco = u24(d, o + 1); fim = true; break; }
        if (c === 0x7F) { fim = true; break; }
        if (c === 0x7D) { pula = true; o++; continue; }   // quadro longo demais: continua no próximo bloco, no mesmo quadro
        if (k === 1) { m = (c & 8) ? (c & 3) + 1 : (c & 7) + 1; for (i = 0; i < m; i++) q.push([2, 0, d[o + 1 + i]]); o += 1 + m; }
        else if (k === 2 || k === 3) { for (i = 0; i < m; i++) q.push([k - 2, d[o + 1 + i * 2], d[o + 2 + i * 2]]); o += 1 + 2 * m; }
        else if (k === 4) { for (i = 0; i < m; i++) q.push([0, 0x28, d[o + 1 + i]]); o += 1 + m; }
        else if (k === 5) { q.push([3, c & 3, d[o + 1], c & 12, 0]); o += 2; }
        else if (k === 6) o += 1 + 2 * m;   // (estado que o driver guarda para pausar a música)
        else { o = f; }
      }
      if (fim) { if (q.length) { if (laco >= 0) Q.resto = q; else Q.push(q); } break; }
      o = f; if (!pula) { Q.push(q); q = []; }
    }
    return { pal: b[0xFF] & 1, am: leAmostras1(b, 0, 0x100), gd3: null, m: alinha(Q, b[0xFF] & 1 ? 2 : 3, laco >= 0 && onde[laco] != null ? onde[laco] : -1) };
  }

  // O .xgc guarda os samples "s" quadros antes da música (3 em NTSC, 2 em PAL), porque o driver leva esse tempo para tocar a memória
  // de PCM, e abre com quadros vazios para caber. Aqui o som sai na hora: junta de novo e tira os quadros vazios do começo.
  function alinha(Q, s, laco) {
    var n = Q.length, R = [], v = 0, i;
    function ehPcm(a) { return a[0] === 3; } function naoPcm(a) { return a[0] !== 3; }
    for (i = 0; i < n; i++) R.push(Q[i].filter(naoPcm).concat(i >= s ? Q[i - s].filter(ehPcm) : []));
    // sample guardado bem no fim: soa já na volta do laço
    for (i = Math.max(0, n - s); i < n; i++) { var x = Q[i].filter(ehPcm); if (!x.length) continue; if (laco >= 0) { var k = laco + (i + s - n); if (k < n) R[k] = R[k].concat(x); } else { while (R.length <= i + s) R.push([]); R[i + s] = R[i + s].concat(x); } }
    while (v < 3 && v < R.length - 1 && !R[v].length && (laco < 0 || laco > v)) v++;
    R = R.slice(v); if (Q.resto) R.resto = Q.resto;
    return { Q: R, laco: laco >= 0 ? laco - v : -1 };
  }

  // ── XGM2 ──
  function abre2(d) {   // descompacta; "de" leva o endereço compactado ao aberto (o ponto de laço vem no compactado)
    var r = [], de = {}, i = 0, k;
    while (i < d.length) {
      de[i] = r.length; var h = d[i++], L = h >> 5, M = h & 31; if (!h) continue;   // (0: fim de quadro)
      // (o xgm2.txt diz que o deslocamento vem antes dos literais; o empacotador grava depois, e negativo)
      for (k = 0; k < L; k++) r.push(d[i++]); if (M > 1) { var s = r.length - (256 - d[i++]); for (k = 0; k < M; k++) r.push(s + k >= 0 ? r[s + k] : 0); }
    }
    return { d: Uint8Array.from(r), de: de };
  }
  function correFM(d, de) {
    var o = 0, Q = [], q = [], onde = {}, laco = -1, i, fr = {}, tl = {}, n;
    function W(p, r, v) { q.push([p, r, v]); if (r >= 0x40 && r < 0x50) tl[p << 8 | r] = v; else if (r >= 0xA0 && r < 0xB0) fr[p << 8 | r] = v; }
    function espera(k) { Q.push(q); q = []; while (--k > 0) Q.push([]); }
    function freq(c, h, l) {   // canal normal ou operador do canal 3 especial
      var p = c >> 2 & 1, x = c & 3;
      if (c & 8) { W(0, 0xAC + x, h & 0x3F); W(0, 0xA8 + x, l); return; }
      if (h & 0x40) W(0, 0x28, x | p << 2); W(p, 0xA4 + x, h & 0x3F); W(p, 0xA0 + x, l); if (h & 0x80) W(0, 0x28, 0xF0 | x | p << 2);
    }
    while (o < d.length) {
      onde[o] = Q.length; var c = d[o++], k = c >> 4, x = c & 15, p = x >> 2 & 1, ch = x & 3, v, b;
      if (k === 0) { if (x === 15) espera(16 + d[o++]); else espera(x + 1); }
      else if (k === 1) q.push([3, ch, d[o++], x & 8, x >> 2 & 1]);
      else if (k === 2) { for (var g = 0; g < 7; g++) for (i = 0; i < 4; i++) W(p, 0x30 + (g << 4) + (i << 2) + ch, d[o++]); W(p, 0xB0 + ch, d[o++]); W(p, 0xB4 + ch, d[o++]); }
      else if (k === 3 || k === 8) { freq(x, d[o], d[o + 1]); o += 2; if (k === 8) espera(1); }
      else if (k === 4) W(0, 0x28, (x & 8 ? 0xF0 : 0) | (x & 7));
      else if (k === 5) { W(0, 0x28, (x & 8 ? 0xF0 : 0) | (x & 7)); W(0, 0x28, (x & 8 ? 0 : 0xF0) | (x & 7)); }
      else if (k === 6 || k === 7) { W(k - 6, 0xB4 + ch, (x >> 2) << 6 | (pan[(k - 6) << 2 | ch] || 0)); }
      else if (k === 9) { v = d[o++]; W(v & 1, 0x40 + x, v >> 1); }
      else if (k === 0xA || k === 0xB) {
        v = d[o++]; var P = (x & 8) ? 0 : p, rh = ((x & 8) ? 0xAC : 0xA4) + ch, a = ((fr[P << 8 | rh] || 0) << 8 | (fr[P << 8 | rh - 4] || 0)) + ((v >> 1) + 1) * (v & 1 ? -1 : 1);
        W(P, rh, a >> 8 & 0x3F); W(P, rh - 4, a & 255); if (k === 0xB) espera(1);
      }
      else if (k === 0xC || k === 0xD) { v = d[o++]; b = (v & 1) << 8 | 0x40 + x; W(v & 1, 0x40 + x, ((tl[b] || 0) + ((v >> 2) + 1) * (v & 2 ? -1 : 1)) & 127); if (k === 0xD) espera(1); }
      else if (k === 0xE) { n = (x & 7) + 1; for (i = 0; i < n; i++) { W(x >> 3, d[o], d[o + 1]); o += 2; } }
      else if (c === 0xF0) { }   // quadro longo: segue no mesmo quadro
      else if (c === 0xF8) W(0, 0x28, d[o++]);
      else if (c === 0xF9) W(0, 0x22, d[o++]);
      else if (c === 0xFA || c === 0xFB) W(0, 0x27, c === 0xFA ? 0x40 : 0);
      else if (c === 0xFC || c === 0xFD) W(0, 0x2B, c === 0xFC ? 0x80 : 0);
      else if (c === 0xFF) { laco = u24(d, o); break; }
      if (k === 2 || k === 0xE) for (i = Math.max(0, q.length - 30); i < q.length; i++) if (q[i][1] >= 0xB4 && q[i][1] < 0xB7 && q[i][0] < 2) pan[q[i][0] << 2 | (q[i][1] & 3)] = q[i][2] & 0x37;
    }
    return fecha(Q, q, laco, onde, de);
  }
  var pan = {};   // AMS/FMS de cada canal (6x/7x só trocam o lado)
  function correPSG(d, de) {
    var o = 0, Q = [], q = [], onde = {}, laco = -1, fr = [0, 0, 0, 0], ev = [15, 15, 15, 15], v, c9;
    function espera(k) { Q.push(q); q = []; while (--k > 0) Q.push([]); }
    function W(v) { q.push([2, 0, v]); }
    function tom(ch) { W(0x80 | ch << 5 | fr[ch] & 15); if (ch < 3) W(fr[ch] >> 4 & 63); }   // (ruído: uma escrita só)
    while (o < d.length) {
      onde[o] = Q.length; var c = d[o++], k = c >> 4, x = c & 15;
      if (k === 0) { if (x === 15) { laco = u24(d, o); break; } if (x === 14) espera(15 + d[o++]); else espera(x + 1); }
      else if (k === 1) { v = d[o++]; W(v); c9 = v >> 5 & 3; fr[c9] = fr[c9] & 0x3F0 | v & 15; if (x & 1) espera(1); }
      else if (k === 2 || k === 3) { c9 = x >> 2; fr[c9] = (x & 3) << 8 | d[o++]; tom(c9); if (k === 3) espera(1); }
      else if (k < 8) { c9 = k - 4; fr[c9] = (fr[c9] + ((x & 3) + 1) * (x & 4 ? -1 : 1)) & 1023; tom(c9); if (x & 8) espera(1); }
      else if (k < 12) { ev[k - 8] = x; W(0x90 | (k - 8) << 5 | x); }
      else { c9 = k - 12; ev[c9] = (ev[c9] + ((x & 3) + 1) * (x & 4 ? -1 : 1)) & 255; W(0x90 | c9 << 5 | Math.min(15, ev[c9])); if (x & 8) espera(1); }
    }
    return fecha(Q, q, laco, onde, de);
  }
  function fecha(Q, q, laco, onde, de) {
    if (laco === 0xFFFFFF) laco = -1;
    if (q.length) { if (laco >= 0) Q.resto = q; else Q.push(q); }   // (o que vem junto do laço toca na volta, sem gastar quadro)
    if (laco >= 0 && de) laco = de[laco] != null ? de[laco] : -1;   // arquivo compactado: o laço aponta para o compactado
    return { Q: Q, laco: laco >= 0 && onde[laco] != null ? onde[laco] : -1 };
  }
  function leXgm2(b, trk) {
    if (tag(b, 0, 'XGM2')) b = b.subarray(4);   // daqui em diante, igual ao compilado
    var f = b[1], S = u16(b, 2) * 256, F = u16(b, 4) * 256, P = u16(b, 6) * 256, mt = f & 2, nT = mt ? 252 : 124, base = mt ? 0x400 : 0x100, am = {}, i;
    for (i = 0; i < nT - 1; i++) { var a = u16(b, 8 + i * 2), z = u16(b, 10 + i * 2); if (a === 0xFFFF || z === 0xFFFF || z <= a) continue; am[i + 1] = b.subarray(base + a * 256, base + z * 256); }
    var f0 = 0, f1 = F, p0 = 0, p1 = P;
    if (mt) {
      var tF = 0x200, tP = 0x300, prox = function (t, a, fim) { var m = fim; for (var j = 0; j < 128; j++) { var y = u16(b, t + j * 2); if (y !== 0xFFFF && y * 256 > a && y * 256 < m) m = y * 256; } return m; };
      f0 = u16(b, tF + trk * 2) * 256; p0 = u16(b, tP + trk * 2) * 256; f1 = prox(tF, f0, F); p1 = prox(tP, p0, P);
    }
    var df = b.subarray(base + S + f0, base + S + f1), dp = b.subarray(base + S + F + p0, base + S + F + p1), rf, rp; pan = {};
    if (f & 8) { var x = abre2(df), y = abre2(dp); rf = correFM(x.d, x.de); rp = correPSG(y.d, y.de); } else { rf = correFM(df); rp = correPSG(dp); }
    // junta os dois; se os laços não têm o mesmo tamanho, vale o do FM e o PSG é repetido por dentro
    var Q = [], nQ = rf.laco >= 0 ? rf.Q.length : Math.max(rf.Q.length, rp.Q.length);
    for (i = 0; i < nQ; i++) { var ip = i; if (ip >= rp.Q.length && rp.laco >= 0) ip = rp.laco + (i - rp.laco) % (rp.Q.length - rp.laco); Q.push((rf.Q[i] || []).concat(rp.Q[ip] || [])); }
    if (rf.laco >= 0 && (rf.Q.resto || rp.Q.resto)) Q.resto = (rf.Q.resto || []).concat(rp.Q.resto || []);
    var gd = null, og = base + S + F + P; if (mt) og += 256 + u16(b, og + trk * 2);
    if ((f & 4) && og + 12 < b.length) gd = tag(b, og, 'Gd3 ') ? b.subarray(og, og + 12 + u32(b, og + 8)) : xd3(b, og + 4);
    return { pal: f & 1, am: am, gd3: gd, v2: 1, m: { Q: Q, laco: rf.laco } };
  }
  function xd3(b, o) {   // XD3: textos ASCII terminados em zero -> GD3
    var t = [], i; for (i = 0; i < 6; i++) { var s = ''; while (o < b.length && b[o]) s += String.fromCharCode(b[o++]); o++; t.push(s); }
    return gd3([t[0], '', t[1], '', 'Sega Mega Drive / Genesis', '', t[2], '', t[3], t[4], t[5]]);
  }
  function gd3(L) {
    var s = L.join('\0') + '\0', r = new Uint8Array(12 + s.length * 2), i; [0x47, 0x64, 0x33, 0x20, 0, 1, 0, 0].forEach(function (v, k) { r[k] = v; });
    var n = s.length * 2; r[8] = n; r[9] = n >> 8; r[10] = n >> 16; for (i = 0; i < s.length; i++) { r[12 + i * 2] = s.charCodeAt(i); r[13 + i * 2] = s.charCodeAt(i) >> 8; } return r;
  }

  // ── escrita do VGM ──
  function monta(M, semPcm) {
    var am = semPcm ? {} : M.am, Q = M.m.Q, laco = M.m.laco, resto = Q.resto || null, spf = M.pal ? 882 : 735, tx = M.v2 ? 13300 : 14000, nC = M.v2 ? 3 : 4;
    var banco = [], bN = 0, ini = {}, id;
    function poe(x) { banco.push(x); bN += x.length; return bN - x.length; }
    for (id in am) { var y = new Uint8Array(am[id].length); for (var i = 0; i < y.length; i++) y[i] = am[id][i] ^ 128; ini[id] = poe(y); }
    var out = [], nO = 0, buf = new Uint8Array(1 << 16), bp = 0;
    function B(v) { if (bp === buf.length) { out.push(buf); buf = new Uint8Array(1 << 16); bp = 0; } buf[bp++] = v & 255; nO++; }
    var C = []; for (i = 0; i < nC; i++) C.push({ id: 0, pos: 0, pr: 0, meia: 0 });
    var t = 0, tE = 0, nPcm = 0, dac = 0, salvo = 0, ptr = -1, mix = null, pend = -1;
    function espera(ate) {   // completa o tempo até "ate" (o 0x8n pendente leva até 15 junto)
      var d = ate - tE; if (pend >= 0) { var k = Math.min(15, d); B(0x80 | k); d -= k; pend = -1; }
      while (d > 0) { if (d === 735) { B(0x62); d = 0; } else if (d === 882) { B(0x63); d = 0; } else if (d <= 16) { B(0x70 | d - 1); d = 0; } else { var n = Math.min(65535, d); B(0x61); B(n); B(n >> 8); d -= n; } }
      tE = ate;
    }
    function ativo() { for (var i = 0; i < nC; i++) if (C[i].id) return true; return false; }
    function dacPara(v) { if (v !== dac) { B(0x52); B(0x2B); B(v); dac = v; } }
    function vai(e) { B(0xE0); B(e); B(e >> 8); B(e >> 16); B(e >> 24); }
    function amostra() {   // uma saída do DAC
      var vivos = 0, um = null, i, c; for (i = 0; i < nC; i++) if (C[i].id) { vivos++; um = C[i]; }
      if (!vivos) return;
      if (vivos === 1) {
        if (mix) { fechaMix(); }
        if (!um.meia || !um.f) { var e = ini[um.id] + um.pos; if (ptr !== e) vai(e); pend = 1; ptr = e + 1; }
      } else {
        if (!mix) { mix = []; vai(0); mix.at = [out.length, bp - 4]; ptr = -1; }
        var s = 0; for (i = 0; i < nC; i++) { c = C[i]; if (!c.id) continue; s += am[c.id][c.pos] << 24 >> 24; s = Math.max(-128, Math.min(127, s)); }   // (o driver satura a cada soma)
        mix.push(s + 128); pend = 1;
      }
      for (i = 0; i < nC; i++) { c = C[i]; if (!c.id) continue; if (c.meia && !c.f) { c.f = 1; continue; } c.f = 0; if (++c.pos >= am[c.id].length) { c.id = 0; c.pr = 0; } }
    }
    function fechaMix() { var e = poe(Uint8Array.from(mix)), a = mix.at; escreve32(a, e); mix = null; ptr = -1; }
    function escreve32(a, v) { for (var k = 0; k < 4; k++) { var bl = a[0], p = a[1] + k; if (p < 0) { bl--; p += 65536; } if (p >= 65536) { bl++; p -= 65536; } (bl < out.length ? out[bl] : buf)[p] = v >> (8 * k) & 255; } }
    function toca(q) {
      for (var i = 0; i < q.length; i++) {
        var a = q[i];
        if (a[0] === 3) {
          var c = C[a[1]]; if (!c || semPcm) continue;
          if (!a[2] || !am[a[2]]) { if (a[3] >= c.pr || !c.id) { c.id = 0; c.pr = 0; } }
          else if (a[3] >= c.pr) { c.id = a[2]; c.pos = 0; c.pr = a[3]; c.meia = a[4]; c.f = 0; }
        } else if (a[0] === 2) { B(0x50); B(a[2]); }
        else if (a[0] === 0 && a[1] === 0x2B) salvo = a[2] & 0x80;
        else if (a[0] === 0 && a[1] === 0x2A) { if (!ativo()) { B(0x52); B(0x2A); B(a[2]); } }
        else { B(0x52 + a[0]); B(a[1]); B(a[2]); }
      }
      dacPara(ativo() ? 0x80 : salvo);
    }
    function quadros(de, ate) {
      for (var f = de; f < ate; f++) {
        espera(t); toca(Q[f]);
        var fim = t + spf, tP;
        while ((tP = Math.round(nPcm * 44100 / tx)) < fim) { if (tP >= t) { if (ativo()) { espera(tP); amostra(); } } nPcm++; }
        t = fim;
      }
    }
    var lo = -1, lt = 0, temL = laco >= 0 && laco < Q.length;
    function marca() { if (mix) fechaMix(); espera(t); ptr = -1; lo = nO; lt = t; }
    function sobra(q) {   // sample em curso que o quadro q não troca
      var v = C.map(function (c) { return c.id; }); q.forEach(function (a) { if (a[0] === 3 && a[1] < nC) v[a[1]] = 0; }); return v.some(Boolean);
    }
    function fimL() { if (resto) { if (mix) fechaMix(); espera(t); toca(resto); } }
    if (!temL) { quadros(0, Q.length); fimL(); }
    else {
      quadros(0, laco); var s0 = sobra(Q[laco]); marca(); quadros(laco, Q.length); fimL();
      // sample atravessando a volta: o laço é escrito uma 2ª vez inteiro, para o som em curso ficar como no console
      if (s0 || sobra(Q[laco])) { marca(); quadros(laco, Q.length); fimL(); }
    }
    if (mix) fechaMix(); espera(t); B(0x66); out.push(buf.subarray(0, bp));
    // cabeçalho 1.51 + bloco de dados + comandos + GD3
    var H = 0x80, tam = H + 7 + bN + nO + (M.gd3 ? M.gd3.length : 0), r = new Uint8Array(tam), dv = new DataView(r.buffer), p = H;
    r[0] = 0x56; r[1] = 0x67; r[2] = 0x6D; r[3] = 0x20; dv.setUint32(4, tam - 4, true); dv.setUint32(8, 0x151, true);
    dv.setUint32(0x0C, M.pal ? 3546893 : 3579545, true); dv.setUint32(0x18, t, true); dv.setUint32(0x24, M.pal ? 50 : 60, true);
    dv.setUint16(0x28, 9, true); r[0x2A] = 16; dv.setUint32(0x2C, M.pal ? 7600489 : 7670454, true); dv.setUint32(0x34, H - 0x34, true);
    r[p++] = 0x67; r[p++] = 0x66; r[p++] = 0; dv.setUint32(p, bN, true); p += 4; banco.forEach(function (x) { r.set(x, p); p += x.length; });
    var ic = p; out.forEach(function (x) { r.set(x, p); p += x.length; });
    if (lo >= 0) { dv.setUint32(0x1C, ic + lo - 0x1C, true); dv.setUint32(0x20, t - lt, true); }
    if (M.gd3) { dv.setUint32(0x14, p - 0x14, true); r.set(M.gd3, p); }
    return r;
  }
  function le(b, o) { o = o || {}; var k = detect(b, o.ext), t = o.track | 0; if (!k) throw new Error('XGM não reconhecido'); return k === 'xgm' ? leXgm(b, t) : k === 'xgc' ? leXgc(b) : leXgm2(b, t); }
  return {
    detect: detect, read: le,
    tracks: function (b, ext) { var k = detect(b, ext); if (k === 'xgm') return contaXgm(b); if (k !== 'xgm2') return 1; if (b[0] === 0x58) b = b.subarray(4); if (!(b[1] & 2)) return 1; var n = 0; while (n < 128 && u16(b, 0x200 + n * 2) !== 0xFFFF) n++; return Math.max(1, n); },
    toVgm: function (b, o) { return monta(le(b, o), o && o.semPcm); },
    // cada sample no seu canal (Tracker): { v2, taxa, amostras: {id: Uint8Array sem sinal}, toques: [{ t, c, id (0 = para), meia }] }, t em 1/44100 s
    pcm: function (b, o) {
      var M = le(b, o), spf = M.pal ? 882 : 735, n = M.v2 ? 3 : 4, tx = M.v2 ? 13300 : 14000, C = [], T = [], am = {}, i;
      for (i = 0; i < n; i++) C.push({ fim: 0, pr: 0 });
      M.m.Q.forEach(function (q, f) {
        var t = f * spf;
        q.forEach(function (a) {
          if (a[0] !== 3 || a[1] >= n) return; var c = C[a[1]], vivo = c.fim > t; if (!vivo) c.pr = 0;
          if (!a[2] || !M.am[a[2]]) { if (vivo && a[3] >= c.pr) { T.push({ t: t, c: a[1], id: 0 }); c.fim = 0; } return; }
          if (a[3] < c.pr) return;
          if (!am[a[2]]) am[a[2]] = M.am[a[2]].map(function (x) { return x ^ 128; });
          c.pr = a[3]; c.fim = t + M.am[a[2]].length * (a[4] ? 2 : 1) * 44100 / tx; T.push({ t: t, c: a[1], id: a[2], meia: a[4] ? 1 : 0 });
        });
      });
      return { v2: !!M.v2, n: n, taxa: tx, amostras: am, toques: T };
    }
  };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = RGXGM; else if (typeof self !== 'undefined') self.RGXGM = RGXGM;

/*
 * Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Licença GPL 3 com termos adicionais de crédito (seção 7): veja ADDITIONAL-TERMS.md no repositório.
 * GPL 3 license with additional attribution terms (section 7): see ADDITIONAL-TERMS.md in the repository.
 */
/* Outros formatos para o Chiptune Studio (teclado, piano roll e timbres):
   módulos de tracker (MOD, S3M, XM, IT/MPTM), MIDI (com os sons do SoundFont do player) e S98 (log de registradores, vira VGM).
   Devolve o mesmo formato do leitor de VGM: { info, chips, timbres, midi: { chans, events }, ... } */
var RGFMT_MAKE = function (api) {
  'use strict';
  var SR = 44100;
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  function s8(v) { return (v << 24) >> 24; }
  function str(b, o, n) { var s = ''; for (var i = 0; i < n && o + i < b.length; i++) { var c = b[o + i]; if (!c) break; s += String.fromCharCode(c < 32 ? 32 : c); } return s.replace(/\s+$/, ''); }
  function tag(b, o, n) { return String.fromCharCode.apply(null, Array.prototype.slice.call(b, o, o + n)); }

  // ───────────── detectar o formato ─────────────
  function detect(b, name) {
    var ext = String(name || '').toLowerCase().replace(/^.*\./, '');
    if (b.length >= 4 && tag(b, 0, 4) === 'MThd') return 'mid';
    if (b.length >= 20 && tag(b, 0, 4) === 'RIFF' && tag(b, 8, 4) === 'RMID') return 'mid';
    if (b.length >= 17 && tag(b, 0, 17) === 'Extended Module: ') return 'xm';
    if (b.length >= 4 && tag(b, 0, 4) === 'IMPM') return 'it';
    if (b.length >= 0x30 && tag(b, 0x2C, 4) === 'SCRM') return 's3m';
    if (b.length >= 3 && tag(b, 0, 3) === 'S98') return 's98';
    if (b.length >= 16 && tag(b, 0, 8) === 'DBRAWOPL') return 'dro';
    if (b.length >= 428 && tag(b, 0, 4) === 'GYMX') return 'gym';
    if (ext === 'gym' && b.length > 0) return 'gym';
    if (typeof RGXGM !== 'undefined' && RGXGM.detect(b, /^xg/.test(ext) ? ext : '')) return 'xgm';
    if (b.length >= 1084) {
      var t = tag(b, 1080, 4);
      if (/^(M\.K\.|M!K!|M&K!|FLT[48]|EXO[48]|OKTA|OCTA|CD81|CD61|N\.T\.|FEST|\d\dCH|\d\dCN|\dCHN|TDZ\d)$/.test(t)) return 'mod';
    }
    if (ext === 'mod' && b.length > 600) return 'mod15';
    return null;
  }

  // ───────────── resultado no formato do Studio ─────────────
  function Builder(fmtName) {
    this.col = new api.Collector(); this.REC = []; this.mchans = []; this.seen = {}; this.fmt = fmtName;
  }
  Builder.prototype.chan = function (id, chip, label, kind) { if (!this.seen[id]) { this.seen[id] = 1; this.mchans.push({ id: id, chip: chip, label: label, kind: kind }); } };
  Builder.prototype.finish = function (info, chips, total, loopAt) {
    var col = this.col, REC = this.REC;
    REC.sort(function (a, b) { return a.t - b.t || (a.k === 'off' ? -1 : b.k === 'off' ? 1 : 0); });
    col.list.forEach(function (x) {
      x.median = x.notes.length ? x.notes.slice().sort(function (a, b) { return a - b; })[x.notes.length >> 1] : 60;
      x.role = api.roleOf(x);
    });
    var list = col.list.slice().sort(function (a, b) { return b.count - a.count; });
    var num = {};
    list.forEach(function (x) {
      num[x.chip] = (num[x.chip] || 0) + 1; x.n = num[x.chip];
      x.chanList = Object.keys(x.chans).sort(function (a, b) { return x.chans[b] - x.chans[a]; });
      delete x.notes; delete x.key;
    });
    var used = {}; REC.forEach(function (e) { if (e.k === 'on') used[e.c] = (used[e.c] || 0) + 1; });
    var mch = this.mchans.filter(function (m) { return used[m.id]; }).map(function (m) { m.notes = used[m.id]; return m; });
    return { info: info, chips: chips, unsupported: [], timbres: list, seconds: total / SR, totalSamples: total, loopSamples: loopAt >= 0 ? total - loopAt : 0,
      midi: { events: REC, chans: mch }, format: this.fmt };
  };

  // sample (Float32 de -1 a 1) → timbre de sample do Studio, tocando na altura certa quando a nota é "base"
  function pcmTimbre(B, chip, key, data, rate, loop, base, name, chLabel, note) {
    // nomes vazios ou só de traços/sublinhados (comuns em módulos, que usam os nomes para recados) viram "Sample N"
    if (!name || !/[A-Za-z0-9\u00C0-\u024F].*[A-Za-z0-9\u00C0-\u024F]/.test(name)) name = 'Sample ' + ((String(key).match(/\d+/) || [''])[0]);
    return B.col.add(chip + '|' + key, function () {
      var s = api.store(data, rate, loop);
      var ratio = s.rate / rate;   // o leitor pode ter reduzido a taxa (acima de 32 kHz)
      return { type: 'pcm', pcmId: s.id, rate: s.rate, len: s.len, loop: s.loop, base: base, drum: null, tune: 0, name: name || undefined, refRate: rate * ratio };
    }, chLabel, note, chip);
  }
  // loop de ida e volta (ping-pong) vira loop normal: o trecho do loop é copiado ao contrário no fim
  function unrollPingPong(d, ls, le) {
    var seg = le - ls; if (seg < 2) return { data: d.subarray(0, le), loop: ls };
    var out = new Float32Array(le + seg - 1); out.set(d.subarray(0, le));
    for (var i = 0; i < seg - 1; i++) out[le + i] = d[le - 2 - i];
    return { data: out, loop: ls };
  }

  // ═════════════ motor de tracker (comum a MOD, S3M, XM e IT) ═════════════
  // S: { fmt, chip, nch, orders[], pats[] (rows → células {n, i, v, fx, p}), speed, tempo, linear, pan[], smp(ins, note) }
  // n: nota MIDI (60 = toca o sample na taxa de referência), 254 = corta, 255 = solta (key off), -1 = vazio
  // fx: letra no padrão do Impulse Tracker (A speed, B pula, C quebra, D volume, E/F porta, G porta p/ nota, H vibrato, J arpejo, K, L, O, Q, S…, T tempo, U, X pan)
  function runTracker(S, B) {
    var ch = [], i, total = 0, maxT = SR * 60 * 20;
    for (i = 0; i < S.nch; i++) ch.push({ id: S.chip + ' · ' + (S.label || 'Canal') + ' ' + (i + 1), lbl: (S.label || 'Canal') + ' ' + (i + 1), on: false, tb: null, sm: null, pm: 60, base: 60, vol: 64, pan: S.pan ? S.pan[i] : 64,
      gp: 0, gs: 0, gt: null, vs: 0, vd: 0, vp: 0, lastD: 0, lastEF: 0, lastJ: 0, lastQ: 0, loopRow: 0, loopCnt: 0, offAt: Infinity, ePm: null, eVol: null, cv: S.chanVol ? S.chanVol[i] : 64, muted: S.mute && S.mute[i] });
    var speed = S.speed || 6, tempo = S.tempo || 125, t = 0;
    var ord = 0, row = 0, visited = {}, loopAt = -1, guard = 0;
    function tickLen() { return SR * 2.5 / Math.max(32, tempo); }
    function P4(pm) { return 1712 * Math.pow(2, (60 - pm) / 12); }
    function fromP4(p) { return 60 + 12 * Math.log(1712 / Math.max(1, p)) / Math.LN2; }
    function slide(c, units) {   // units > 0 = sobe (na unidade do formato: período ×4 ou 1/64 de semitom)
      if (S.linear) c.pm += units / 64; else c.pm = fromP4(Math.max(56, P4(c.pm) - units));
    }
    function emitOff(c, at) { if (c.on) { B.REC.push({ c: c.id, t: Math.round(at), k: 'off' }); c.on = false; c.offAt = Infinity; } }
    function vOut(c) { return Math.max(0, Math.min(1, c.vol / 64 * (c.sv == null ? 1 : c.sv) * c.cv / 64)); }
    function noteOn(c, at) {
      if (!c.tb || c.muted) return;
      if (c.on) emitOff(c, at);
      B.chan(c.id, S.chip, c.lbl, c.tb.type === 'opl' ? 'fm' : 'psg');
      var n = c.pm;
      B.REC.push({ c: c.id, t: Math.round(at), k: 'on', n: n, v: vOut(c), pan: c.pan, tb: c.tb });
      c.on = true; c.ePm = n; c.eVol = vOut(c);
      // sample sem loop: a nota acaba quando o sample acaba
      if (c.sm && c.sm.loop < 0 && c.sm.len > 0) { var hz = c.sm.refRate * Math.pow(2, (n - c.base) / 12); c.offAt = at + c.sm.len / Math.max(1, hz) * SR; }
      else c.offAt = Infinity;
    }
    function track(c, at) {   // altura e volume que mudaram durante a nota
      if (!c.on) return;
      var p = c.pm + (c.arp || 0) + (c.vib || 0);
      if (Math.abs(p - c.ePm) > 0.02) { B.REC.push({ c: c.id, t: Math.round(at), k: 'pitch', n: p }); c.ePm = p; }
      var v = vOut(c);
      if (Math.abs(v - c.eVol) > 0.02) { B.REC.push({ c: c.id, t: Math.round(at), k: 'vol', v: v }); c.eVol = v; }
    }
    var SINE = []; for (i = 0; i < 64; i++) SINE.push(Math.sin(2 * Math.PI * i / 64));
    while (ord < S.orders.length && t < maxT && guard++ < 100000) {
      var pi = S.orders[ord];
      if (pi === 254) { ord++; row = 0; continue; }
      if (pi === 255 || pi == null) break;
      var pat = S.pats[pi];
      if (!pat || !pat.rows) { ord++; row = 0; continue; }
      if (row >= pat.rows) { ord++; row = 0; continue; }
      var key = ord * 256 + row, inLoop = ch.some(function (c) { return c.loopCnt > 0; });
      if (visited[key] != null && !inLoop) { loopAt = visited[key]; break; }
      if (visited[key] == null) visited[key] = t;
      var cells = pat.data[row] || [], jumpOrd = -1, breakRow = -1, patDelay = 0, loopTo = -1;
      // linha: primeiro os comandos que valem para a linha toda
      for (i = 0; i < S.nch; i++) {
        var x = cells[i]; if (!x || !x.fx) continue;
        if (x.fx === 'A' && x.p) speed = x.p;
        else if (x.fx === 'T' && x.p >= 0x20) tempo = x.p;
        else if (x.fx === 'B') { jumpOrd = x.p; if (breakRow < 0) breakRow = 0; }
        else if (x.fx === 'C') { breakRow = x.p; if (jumpOrd < 0) jumpOrd = ord + 1; }
        else if (x.fx === 'S' && (x.p >> 4) === 0xE && !patDelay) patDelay = x.p & 15;
        else if (x.fx === 'STOP') { jumpOrd = S.orders.length; breakRow = 0; }
      }
      var ticks = speed * (1 + patDelay);
      for (var tk = 0; tk < ticks; tk++) {
        var tick = tk % speed, at = t + tk * tickLen();
        for (i = 0; i < S.nch; i++) {
          var c = ch[i], cl = cells[i] || {}, fx = cl.fx || '', p = cl.p || 0, hi = p >> 4, lo = p & 15;
          if (c.on && c.offAt <= at) emitOff(c, c.offAt);
          var delay = fx === 'S' && hi === 0xD ? lo : 0;
          if (tk === delay && tk < speed && (cl.n != null && cl.n >= 0 || cl.i)) {
            // nota nova (ou só instrumento: volta o volume padrão)
            if (cl.i) { var ins = cl.i; c.ins = ins; }
            if (cl.n === 254 || cl.n === 255) { emitOff(c, at); }
            else {
              var porta = fx === 'G' || fx === 'L' || (cl.vfx === 'G');
              if (cl.n != null && cl.n >= 0) {
                var info = S.smp(c.ins, cl.n);
                if (porta && c.on) { c.gt = cl.n + (info ? info.rel || 0 : 0); }
                else if (info) {
                  c.tb = info.tb; c.sm = info.sm; c.base = info.base; c.sv = info.gv == null ? 1 : info.gv;
                  c.pm = cl.n + (info.rel || 0); c.vib = 0; c.arp = 0;
                  if (cl.i) c.vol = info.vol == null ? 64 : info.vol;
                  if (cl.v != null && cl.v >= 0) c.vol = cl.v;
                  if (info.pan != null) c.pan = info.pan;
                  noteOn(c, at);
                }
              } else if (cl.i) { var inf2 = S.smp(c.ins, null); if (inf2 && inf2.vol != null) c.vol = inf2.vol; }
            }
          }
          if (tk === 0 && cl.v != null && cl.v >= 0 && !(cl.n >= 0 && cl.n < 254)) c.vol = cl.v;
          // efeitos
          c.arp = 0;
          if (fx === 'D' || fx === 'K' || fx === 'L') {
            var dp = p || c.lastD; c.lastD = dp; var dh = dp >> 4, dl = dp & 15;
            if (dl === 0xF && dh) { if (tick === 0) c.vol += dh; }
            else if (dh === 0xF && dl) { if (tick === 0) c.vol -= dl; }
            else if (tick > 0 || (S.fmt === 'it' && false)) { if (dh) c.vol += dh; else c.vol -= dl; }
            c.vol = Math.max(0, Math.min(64, c.vol));
          }
          if (fx === 'E' || fx === 'F') {
            var ep = p || c.lastEF; c.lastEF = ep; var sg = fx === 'F' ? 1 : -1, eh = ep >> 4;
            if (eh === 0xF) { if (tick === 0) slide(c, sg * 4 * (ep & 15)); }
            else if (eh === 0xE) { if (tick === 0) slide(c, sg * (ep & 15)); }
            else if (tick > 0) slide(c, sg * 4 * ep);
          }
          if (fx === 'G' || fx === 'L' || cl.vfx === 'G') {
            var gp = fx === 'G' ? p : cl.vfx === 'G' ? cl.vp : 0; if (gp) c.gs = gp;
            if (tick > 0 && c.gt != null) {
              var tgt = c.gt, step = c.gs * 4;
              if (S.linear) { var dd = step / 64; c.pm = c.pm < tgt ? Math.min(tgt, c.pm + dd) : Math.max(tgt, c.pm - dd); }
              else { var a = P4(c.pm), b4 = P4(tgt); a = a > b4 ? Math.max(b4, a - step) : Math.min(b4, a + step); c.pm = fromP4(a); }
              if (Math.abs(c.pm - tgt) < 0.001) c.gt = null;
            }
          }
          if (fx === 'H' || fx === 'K' || fx === 'U') {
            if (fx !== 'K') { if (hi) c.vs = hi; if (lo) c.vd = lo; }
            if (tick > 0) c.vp = (c.vp + c.vs) & 63;
            c.vib = SINE[c.vp] * c.vd * (fx === 'U' ? 0.03 : 0.12);
          } else c.vib = 0;
          if (fx === 'J') { var jp = p || c.lastJ; c.lastJ = jp; var m3 = tick % 3; c.arp = m3 === 1 ? jp >> 4 : m3 === 2 ? jp & 15 : 0; }
          if (fx === 'M' && tick === 0) c.cv = Math.min(64, p);
          if (fx === 'X' && tick === 0) c.pan = Math.round(p * 127 / 255);
          if (fx === 'S' && tick === 0 && hi === 8) c.pan = Math.round(lo * 127 / 15);
          if (fx === 'S' && hi === 0xC && tick === lo && lo > 0) { c.vol = 0; emitOff(c, at); }
          if (fx === 'Q') { var qp = p || c.lastQ; c.lastQ = qp; var qn = qp & 15; if (qn && tick > 0 && tick % qn === 0 && c.on) noteOn(c, at); }
          if (fx === 'S' && tick === 0 && tk === 0 && hi === 0xB) {
            if (lo === 0) c.loopRow = row;
            else if (c.loopCnt === 0) { c.loopCnt = lo; loopTo = c.loopRow; }
            else if (--c.loopCnt > 0) loopTo = c.loopRow;
          }
          if (fx === 'KOFF' && tick === p) emitOff(c, at);
          // coluna de volume do XM/IT com slides
          if (cl.vfx === 'D' && tick > 0) c.vol = Math.max(0, Math.min(64, c.vol + cl.vp));
          if (cl.vfx === 'FD' && tick === 0) c.vol = Math.max(0, Math.min(64, c.vol + cl.vp));
          if (fx === 'T' && p < 0x20 && tick > 0) tempo = Math.max(32, Math.min(255, tempo + ((p >> 4) === 1 ? (p & 15) : -(p & 15))));
          track(c, at);
        }
      }
      t += ticks * tickLen();
      if (loopTo >= 0) { row = loopTo; continue; }
      if (jumpOrd >= 0) {
        if (jumpOrd <= ord && breakRow <= row && jumpOrd === ord && false) {}
        ord = jumpOrd; row = Math.max(0, breakRow);
        if (ord >= S.orders.length) break;
        continue;
      }
      row++;
      if (row >= pat.rows) { ord++; row = 0; }
    }
    total = Math.round(t);
    ch.forEach(function (c) { if (c.on) emitOff(c, Math.min(c.offAt, total)); });
    return { total: total, loopAt: loopAt >= 0 ? Math.round(loopAt) : -1 };
  }

  // ═════════════ MOD (ProTracker e parentes) ═════════════
  function readMOD(b, b15) {
    var nS = b15 ? 15 : 31, nch = 4;
    if (!b15) {
      var tg = tag(b, 1080, 4), m;
      if ((m = /^(\d)CHN$/.exec(tg))) nch = +m[1];
      else if ((m = /^(\d\d)C[HN]$/.exec(tg))) nch = +m[1];
      else if ((m = /^TDZ(\d)$/.exec(tg))) nch = +m[1];
      else if (/^(FLT8|EXO8|OKTA|OCTA|CD81)$/.test(tg)) nch = 8;
      else if (tg === 'CD61') nch = 6;
    }
    var smps = [], o = 20;
    for (var i = 0; i < nS; i++, o += 30) {
      smps.push({ name: str(b, o, 22), len: ((b[o + 22] << 8) | b[o + 23]) * 2, ft: s8((b[o + 24] & 15) << 4) >> 4, vol: Math.min(64, b[o + 25]),
        ls: ((b[o + 26] << 8) | b[o + 27]) * 2, ll: ((b[o + 28] << 8) | b[o + 29]) * 2 });
    }
    var songLen = b[o], orders = Array.prototype.slice.call(b, o + 2, o + 2 + 128).slice(0, songLen || 1);
    var nPat = 0; Array.prototype.slice.call(b, o + 2, o + 2 + 128).forEach(function (x) { if (x + 1 > nPat && x < 128) nPat = x + 1; });
    var po = b15 ? 600 : 1084, pats = [];
    for (var pidx = 0; pidx < nPat; pidx++) {
      var data = [];
      for (var r = 0; r < 64; r++) {
        var rowc = [];
        for (var c = 0; c < nch; c++) {
          var q = po + (pidx * 64 * nch + r * nch + c) * 4; if (q + 3 >= b.length) { rowc.push({}); continue; }
          var smp = (b[q] & 0xF0) | (b[q + 2] >> 4), per = ((b[q] & 15) << 8) | b[q + 1], ef = b[q + 2] & 15, pr = b[q + 3];
          var cell = { i: smp, n: per ? 60 + 12 * Math.log(428 / per) / Math.LN2 : -1 };
          if (cell.n >= 0) cell.n = Math.round(cell.n * 8) / 8;
          modFx(cell, ef, pr, false);
          rowc.push(cell);
        }
        data.push(rowc);
      }
      pats.push({ rows: 64, data: data });
    }
    var so = po + nPat * 64 * nch * 4;
    smps.forEach(function (s) { s.off = so; so += s.len; });
    return { title: str(b, 0, 20), nch: nch, smps: smps, orders: orders, pats: pats, b: b };
  }
  // efeito de MOD/XM → letra do Impulse Tracker
  function modFx(cell, ef, p, xm) {
    var hi = p >> 4, lo = p & 15;
    switch (ef) {
      case 0: if (p) { cell.fx = 'J'; cell.p = p; } break;
      case 1: cell.fx = 'F'; cell.p = Math.min(0xDF, p); break;
      case 2: cell.fx = 'E'; cell.p = Math.min(0xDF, p); break;
      case 3: cell.fx = 'G'; cell.p = p; break;
      case 4: cell.fx = 'H'; cell.p = p; break;
      case 5: cell.fx = 'L'; cell.p = hi ? hi << 4 : lo; break;
      case 6: cell.fx = 'K'; cell.p = hi ? hi << 4 : lo; break;
      case 8: cell.fx = 'X'; cell.p = p; break;
      case 9: cell.fx = 'O'; cell.p = p; break;
      case 0xA: cell.fx = 'D'; cell.p = hi ? hi << 4 : lo; break;
      case 0xB: cell.fx = 'B'; cell.p = p; break;
      case 0xC: cell.v = Math.min(64, p); break;
      case 0xD: cell.fx = 'C'; cell.p = xm ? hi * 10 + lo : hi * 10 + lo; break;
      case 0xE:
        switch (hi) {
          case 1: cell.fx = 'F'; cell.p = 0xF0 | lo; break;
          case 2: cell.fx = 'E'; cell.p = 0xF0 | lo; break;
          case 6: cell.fx = 'S'; cell.p = 0xB0 | lo; break;
          case 8: cell.fx = 'S'; cell.p = 0x80 | lo; break;
          case 9: cell.fx = 'Q'; cell.p = lo; break;
          case 0xA: cell.fx = 'D'; cell.p = (lo << 4) | 0xF; break;
          case 0xB: cell.fx = 'D'; cell.p = 0xF0 | lo; break;
          case 0xC: cell.fx = 'S'; cell.p = 0xC0 | lo; break;
          case 0xD: cell.fx = 'S'; cell.p = 0xD0 | lo; break;
          case 0xE: cell.fx = 'S'; cell.p = 0xE0 | lo; break;
        }
        break;
      case 0xF: if (p === 0 && !xm) { cell.fx = 'STOP'; } else if (p < 0x20) { cell.fx = 'A'; cell.p = p; } else { cell.fx = 'T'; cell.p = p; } break;
      case 0x14: if (xm) { cell.fx = 'KOFF'; cell.p = p; } break;   // XM: Kxx (solta a nota no tick xx)
      case 0x1B: if (xm) { cell.fx = 'Q'; cell.p = p; } break;     // XM: Rxy (repete a nota)
      case 0x21: if (xm) { cell.fx = hi === 1 ? 'F' : hi === 2 ? 'E' : ''; cell.p = 0xE0 | lo; } break; // X1/X2: porta extra fina
    }
  }
  function parseMOD(b, b15) {
    var M = readMOD(b, b15), B = new Builder('MOD');
    var chip = 'MOD', tbs = [];
    var S = { fmt: 'mod', chip: chip, nch: M.nch, orders: M.orders, pats: M.pats, speed: 6, tempo: 125, linear: false,
      pan: [], smp: function (ins, n) {
        var s = M.smps[(ins || 0) - 1]; if (!s || s.len < 4) return null;
        if (!tbs[ins]) {
          var len = Math.min(s.len, b.length - s.off); if (len < 4) return null;
          var d = new Float32Array(len); for (var k = 0; k < len; k++) d[k] = s8(b[s.off + k]) / 128;
          var lp = s.ll > 2 ? s.ls : -1; if (lp >= 0) d = d.subarray(0, Math.min(len, s.ls + s.ll));
          var base = 60 - s.ft / 8;
          tbs[ins] = { s: s, len: d.length, loop: lp, data: d, base: base };
        }
        var e = tbs[ins];
        var tb = pcmTimbre(B, chip, 'smp' + ins, e.data, 8363, e.loop, e.base, e.s.name || ('Sample ' + ins), null, n != null ? n : 0);
        return { tb: tb, sm: { refRate: 8363, len: e.len, loop: e.loop }, base: e.base, vol: e.s.vol, rel: 0 };
      } };
    for (var c = 0; c < M.nch; c++) S.pan.push((c & 3) === 0 || (c & 3) === 3 ? 32 : 96);   // Amiga: canais 1 e 4 à esquerda, 2 e 3 à direita
    var r = runTracker(S, B);
    fixChans(B);
    return B.finish({ title: M.title, system: M.nch + ' ' + 'canais' }, [chip + ' · ' + M.nch + ' ch'], r.total, r.loopAt);
  }
  // o Collector conta canais pelo rótulo passado na hora do add: acerta com os canais onde cada timbre tocou de verdade
  function fixChans(B) {
    var per = new Map(), lblOf = {};
    B.mchans.forEach(function (m) { lblOf[m.id] = m.label; });
    B.REC.forEach(function (e) {
      if (e.k !== 'on' || !e.tb) return;
      var m = per.get(e.tb); if (!m) per.set(e.tb, m = {});
      var lbl = lblOf[e.c] || e.c; m[lbl] = (m[lbl] || 0) + 1;
    });
    B.col.list.forEach(function (t) {
      var m = per.get(t);
      t.chans = m || {}; t.count = 0; t.notes = []; t.lo = 999; t.hi = -999;
    });
    B.REC.forEach(function (e) {
      if (e.k !== 'on' || !e.tb) return;
      var t = e.tb; t.count++;
      if (t.type !== 'pcm' || t.base != null) { t.lo = Math.min(t.lo, e.n); t.hi = Math.max(t.hi, e.n); if (t.notes.length < 400) t.notes.push(Math.round(e.n)); }
    });
    B.col.list = B.col.list.filter(function (t) { return t.count > 0; });
  }

  // ═════════════ S3M (Scream Tracker 3) ═════════════
  function parseS3M(b) {
    var B = new Builder('S3M');
    var ordNum = u16(b, 0x20), insNum = u16(b, 0x22), patNum = u16(b, 0x24), flags = u16(b, 0x26), ffi = u16(b, 0x2A);
    var speed = b[0x31] || 6, tempo = b[0x32] || 125, mv = b[0x33];
    var chset = [], chMap = [], nch = 0;
    for (var i = 0; i < 32; i++) { chset.push(b[0x40 + i]); if (b[0x40 + i] < 32) { chMap[i] = nch++; } else chMap[i] = -1; }
    var orders = Array.prototype.slice.call(b, 0x60, 0x60 + ordNum);
    var io = 0x60 + ordNum, insPtr = [], patPtr = [];
    for (i = 0; i < insNum; i++) insPtr.push(u16(b, io + i * 2) * 16);
    for (i = 0; i < patNum; i++) patPtr.push(u16(b, io + insNum * 2 + i * 2) * 16);
    var panO = io + insNum * 2 + patNum * 2, pan = [];
    for (i = 0; i < 32; i++) {
      if (chMap[i] < 0) continue;
      var p0 = chset[i] < 8 ? 3 : chset[i] < 16 ? 12 : 7;
      if (b[0x35] === 252 && (b[panO + i] & 0x20)) p0 = b[panO + i] & 15;
      if (!(mv & 0x80)) p0 = 7;   // mono
      pan[chMap[i]] = Math.round(p0 * 127 / 15);
    }
    var ins = [];
    for (i = 0; i < insNum; i++) {
      var o = insPtr[i]; if (!o || o + 0x50 > b.length) { ins.push(null); continue; }
      var typ = b[o], name = str(b, o + 0x30, 28) || str(b, o + 1, 12);
      if (typ === 1) {
        var mem = ((b[o + 0x0D] << 16) | u16(b, o + 0x0E)) * 16, len = u32(b, o + 0x10), ls = u32(b, o + 0x14), le = u32(b, o + 0x18);
        var fl = b[o + 0x1F], c2 = u32(b, o + 0x20) || 8363, w16 = fl & 4, st = fl & 2;
        var bps = (w16 ? 2 : 1) * (st ? 2 : 1); len = Math.min(len, Math.floor((b.length - mem) / bps));
        if (len < 2) { ins.push(null); continue; }
        var d = new Float32Array(len);
        for (var k = 0; k < len; k++) {
          var q = mem + k * (w16 ? 2 : 1);
          if (w16) { var v16 = u16(b, q); d[k] = (ffi === 2 ? v16 - 32768 : (v16 << 16) >> 16) / 32768; }
          else { var v8 = b[q]; d[k] = (ffi === 2 ? v8 - 128 : s8(v8)) / 128; }
        }
        var lp = (fl & 1) && le > ls && le <= len ? ls : -1; if (lp >= 0) d = d.subarray(0, le);
        ins.push({ pcm: true, name: name, d: d, loop: lp, rate: c2, vol: Math.min(64, b[o + 0x1C]) });
      } else if (typ === 2) {
        var R = function (k2) { return b[o + 0x10 + k2]; };
        var op = function (k2) {
          return { am: R(k2) >> 7, vib: (R(k2) >> 6) & 1, egt: (R(k2) >> 5) & 1, ksr: (R(k2) >> 4) & 1, mul: R(k2) & 15, ksl: R(2 + k2) >> 6, tl: R(2 + k2) & 63,
            ar: R(4 + k2) >> 4, dr: R(4 + k2) & 15, sl: R(6 + k2) >> 4, rr: R(6 + k2) & 15, ws: R(8 + k2) & 3 };
        };
        ins.push({ opl: { type: 'opl', oplKind: 'opl2', clock: 3579545, rate: 3579545 / 72, alg: R(10) & 1, fb: (R(10) >> 1) & 7, four: false, ops: [op(0), op(1)], dam: 0, dvb: 0, tune: 0, name: name },
          vol: Math.min(64, b[o + 0x1C]), rate: u32(b, o + 0x20) || 8363, name: name });
      } else ins.push(null);
    }
    var pats = [];
    for (i = 0; i < patNum; i++) {
      var po = patPtr[i], data = [];
      if (!po) { pats.push(null); continue; }
      var p = po + 2;
      for (var r = 0; r < 64; r++) {
        var rowc = [];
        while (p < b.length) {
          var w = b[p++]; if (!w) break;
          var cn = chMap[w & 31], cell = {};
          if (w & 32) { var nt = b[p++], ii = b[p++]; cell.n = nt === 255 ? -1 : nt === 254 ? 254 : (nt >> 4) * 12 + (nt & 15) + 12; cell.i = ii; }
          if (w & 64) { cell.v = Math.min(64, b[p++]); }
          if (w & 128) { var cmd = b[p++], inf = b[p++]; if (cmd >= 1 && cmd <= 26) { cell.fx = String.fromCharCode(64 + cmd); cell.p = inf; } }
          if (cell.fx === 'C') cell.p = (cell.p >> 4) * 10 + (cell.p & 15);
          if (cell.fx === 'V' || cell.fx === 'Z') delete cell.fx;
          if (cn >= 0) rowc[cn] = cell;
        }
        data.push(rowc);
      }
      pats.push({ rows: 64, data: data });
    }
    var tbs = {};
    var S = { fmt: 's3m', chip: 'S3M', nch: nch, orders: orders, pats: pats, speed: speed, tempo: tempo, linear: false, pan: pan,
      smp: function (ii, n) {
        var I = ins[(ii || 0) - 1]; if (!I) return null;
        if (I.opl) {
          var key = 'opl' + ii, tb = tbs[key];
          if (!tb) tb = tbs[key] = B.col.add('OPL2|' + key, function () { var x = JSON.parse(JSON.stringify(I.opl)); x.tune = oplTune(x); return x; }, null, 0, 'OPL2 (AdLib)');
          return { tb: tb, sm: null, base: 60, vol: I.vol, rel: 12 * Math.log(I.rate / 8363) / Math.LN2 };
        }
        var tb2 = pcmTimbre(B, 'S3M', 'smp' + ii, I.d, I.rate, I.loop, 60, I.name || ('Sample ' + ii), null, n != null ? n : 0);
        return { tb: tb2, sm: { refRate: I.rate, len: I.d.length, loop: I.loop }, base: 60, vol: I.vol, rel: 0 };
      } };
    var r2 = runTracker(S, B);
    fixChans(B);
    var chips = ['S3M · ' + nch + ' ch']; if (ins.some(function (x) { return x && x.opl; }) && B.col.list.some(function (t) { return t.type === 'opl'; })) chips.push('OPL2 (AdLib)');
    return B.finish({ title: str(b, 0, 28) }, chips, r2.total, r2.loopAt);
  }
  var OPL_MUL = [0.5, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 12, 12, 15, 15];
  function oplTune(t) {
    var car = t.alg ? [0, 1] : [1], best = null;
    car.forEach(function (i) { var o = t.ops[i]; if (!best || o.tl < best.tl) best = o; });
    var mv = OPL_MUL[best.mul]; return [0.5, 1, 2, 4, 8].indexOf(mv) >= 0 ? -12 * Math.log(mv) / Math.LN2 : 0;
  }

  // ═════════════ XM (FastTracker 2) ═════════════
  function parseXM(b) {
    var B = new Builder('XM');
    var hs = u32(b, 60), songLen = u16(b, 64), nch = u16(b, 68), nPat = u16(b, 70), nIns = u16(b, 72), flags = u16(b, 74);
    var speed = u16(b, 76) || 6, tempo = u16(b, 78) || 125;
    var orders = Array.prototype.slice.call(b, 80, 80 + Math.min(256, songLen));
    var o = 60 + hs, pats = [];
    for (var pi = 0; pi < nPat; pi++) {
      var phl = u32(b, o), rows = u16(b, o + 5) || 64, psz = u16(b, o + 7), p = o + phl, end = p + psz, data = [];
      for (var r = 0; r < rows; r++) {
        var rowc = [];
        for (var c = 0; c < nch; c++) {
          var cell = {};
          if (p >= end) { rowc.push(cell); continue; }
          var f = b[p], nt = 0, ii = 0, vv = 0, ef = 0, pr = 0;
          if (f & 0x80) { p++; if (f & 1) nt = b[p++]; if (f & 2) ii = b[p++]; if (f & 4) vv = b[p++]; if (f & 8) ef = b[p++]; if (f & 16) pr = b[p++]; }
          else { nt = b[p]; ii = b[p + 1]; vv = b[p + 2]; ef = b[p + 3]; pr = b[p + 4]; p += 5; }
          if (nt === 97) cell.n = 255; else if (nt >= 1 && nt <= 96) cell.n = nt + 11;
          if (ii) cell.i = ii;
          if (vv >= 0x10 && vv <= 0x50) cell.v = vv - 0x10;
          else if (vv >= 0x60 && vv < 0x70) { cell.vfx = 'D'; cell.vp = -(vv & 15); }
          else if (vv >= 0x70 && vv < 0x80) { cell.vfx = 'D'; cell.vp = vv & 15; }
          else if (vv >= 0x80 && vv < 0x90) { cell.vfx = 'FD'; cell.vp = -(vv & 15); }
          else if (vv >= 0x90 && vv < 0xA0) { cell.vfx = 'FD'; cell.vp = vv & 15; }
          else if (vv >= 0xF0) { cell.vfx = 'G'; cell.vp = (vv & 15) << 4; }
          if (ef || pr) modFx(cell, ef, pr, true);
          rowc.push(cell);
        }
        data.push(rowc);
      }
      pats.push({ rows: rows, data: data });
      o = end;
    }
    var insts = [];
    for (var ii2 = 0; ii2 < nIns && o + 29 <= b.length; ii2++) {
      var isz = u32(b, o), iname = str(b, o + 4, 22), ns = u16(b, o + 27), I = { name: iname, smps: [], map: null };
      if (!ns) { o += isz; insts.push(I); continue; }
      var shs = u32(b, o + 29); I.map = Array.prototype.slice.call(b, o + 33, o + 33 + 96);
      var so = o + isz, sh = [];
      for (var s = 0; s < ns; s++, so += shs) {
        sh.push({ len: u32(b, so), ls: u32(b, so + 4), ll: u32(b, so + 8), vol: Math.min(64, b[so + 12]), ft: s8(b[so + 13]), type: b[so + 14], pan: b[so + 15], rel: s8(b[so + 16]), name: str(b, so + 18, 22) });
      }
      sh.forEach(function (S2) {
        var w16 = S2.type & 16, n = w16 ? S2.len >> 1 : S2.len, d = new Float32Array(n), acc = 0;
        for (var k = 0; k < n && so + (w16 ? k * 2 + 1 : k) < b.length; k++) {
          if (w16) { acc = (acc + ((u16(b, so + k * 2) << 16) >> 16)) & 0xFFFF; d[k] = ((acc << 16) >> 16) / 32768; }
          else { acc = (acc + b[so + k]) & 0xFF; d[k] = s8(acc) / 128; }
        }
        so += S2.len;
        var lt = S2.type & 3, ls = w16 ? S2.ls >> 1 : S2.ls, ll = w16 ? S2.ll >> 1 : S2.ll, lp = -1;
        if (lt && ll > 1 && ls + ll <= n) {
          if (lt === 2) { var u = unrollPingPong(d, ls, ls + ll); d = u.data; lp = u.loop; } else { d = d.subarray(0, ls + ll); lp = ls; }
        }
        I.smps.push({ d: d, loop: lp, vol: S2.vol, ft: S2.ft, rel: S2.rel, pan: S2.pan, name: S2.name });
      });
      o = so; insts.push(I);
    }
    var S = { fmt: 'xm', chip: 'XM', nch: nch, orders: orders, pats: pats, speed: speed, tempo: tempo, linear: !!(flags & 1), pan: [],
      smp: function (ii, n) {
        var I2 = insts[(ii || 0) - 1]; if (!I2 || !I2.smps.length) return null;
        var si = I2.map && n != null ? I2.map[Math.max(0, Math.min(95, Math.round(n) - 12))] || 0 : 0, sm = I2.smps[si] || I2.smps[0];
        if (!sm || sm.d.length < 2) return null;
        var base = 60 - sm.rel - sm.ft / 128;
        var tb = pcmTimbre(B, 'XM', 'i' + ii + 's' + si, sm.d, 8363, sm.loop, base, sm.name || I2.name || ('Instrumento ' + ii), null, n != null ? n : 0);
        return { tb: tb, sm: { refRate: 8363, len: sm.d.length, loop: sm.loop }, base: base, vol: sm.vol, pan: Math.round(sm.pan * 127 / 255), rel: 0 };
      } };
    for (var c2 = 0; c2 < nch; c2++) S.pan.push(64);
    var r2 = runTracker(S, B);
    fixChans(B);
    return B.finish({ title: str(b, 17, 20) }, ['XM · ' + nch + ' ch'], r2.total, r2.loopAt);
  }

  // ═════════════ IT / MPTM (Impulse Tracker, OpenMPT) ═════════════
  // descompressão IT 2.14/2.15 (amostras comprimidas)
  function itDecompress(b, off, len, w16, it215) {
    var out = new Float32Array(len), o = 0, p = off;
    while (o < len && p + 2 <= b.length) {
      var blkLen = u16(b, p); p += 2; var bp = p, bit = 0, end = p + blkLen; p = end;
      var blockN = Math.min(len - o, w16 ? 0x4000 : 0x8000), width = w16 ? 17 : 9, d1 = 0, d2 = 0, n = 0;
      function rd(nb) { var v = 0; for (var k = 0; k < nb; k++) { if (bp >= end) return v; v |= ((b[bp] >> bit) & 1) << k; if (++bit === 8) { bit = 0; bp++; } } return v; }
      while (n < blockN) {
        var v = rd(width), maxW = w16 ? 17 : 9;
        if (width < 7) {
          if (v === 1 << (width - 1)) { var nw = rd(w16 ? 4 : 3) + 1; width = nw < width ? nw : nw + 1; continue; }
        } else if (width < maxW) {
          var border = w16 ? (0xFFFF >> (17 - width)) - 8 : (0xFF >> (9 - width)) - 4;
          if (v > border && v <= border + (w16 ? 16 : 8)) { var nw2 = v - border; width = nw2 < width ? nw2 : nw2 + 1; continue; }
        } else {
          if (v & (w16 ? 0x10000 : 0x100)) { width = (v + 1) & (w16 ? 0xFF : 0xFF); continue; }
        }
        // valor com sinal na largura atual
        var sh = (w16 ? 32 : 32) - width, sv = (v << sh) >> sh;
        d1 += sv; d2 += d1;
        var val = it215 ? d2 : d1;
        out[o + n] = w16 ? ((val << 16) >> 16) / 32768 : ((val << 24) >> 24) / 128;
        n++;
      }
      o += blockN;
    }
    return out;
  }
  function parseIT(b) {
    var B = new Builder('IT');
    var ordNum = u16(b, 0x20), insNum = u16(b, 0x22), smpNum = u16(b, 0x24), patNum = u16(b, 0x26), cmwt = u16(b, 0x2A), flags = u16(b, 0x2C);
    var speed = b[0x32] || 6, tempo = b[0x33] || 125, useIns = flags & 4, linear = !!(flags & 8);
    var orders = Array.prototype.slice.call(b, 0xC0, 0xC0 + ordNum);
    var o = 0xC0 + ordNum, insOff = [], smpOff = [], patOff = [], i;
    for (i = 0; i < insNum; i++) insOff.push(u32(b, o + i * 4));
    for (i = 0; i < smpNum; i++) smpOff.push(u32(b, o + insNum * 4 + i * 4));
    for (i = 0; i < patNum; i++) patOff.push(u32(b, o + insNum * 4 + smpNum * 4 + i * 4));
    var pan = [], chVol = [], mute = [], nch = 0;
    for (i = 0; i < 64; i++) { var cp = b[0x40 + i]; mute.push(!!(cp & 128)); pan.push(cp === 100 ? 64 : Math.round(Math.min(64, cp & 127) * 127 / 64)); chVol.push(Math.min(64, b[0x80 + i])); }
    var smps = smpOff.map(function (so) {
      if (!so || tag(b, so, 4) !== 'IMPS') return null;
      var fl = b[so + 0x12], len = u32(b, so + 0x30), ls = u32(b, so + 0x34), le = u32(b, so + 0x38), c5 = u32(b, so + 0x3C) || 8363, sp = u32(b, so + 0x48), cvt = b[so + 0x2E];
      var ss = u32(b, so + 0x40), se = u32(b, so + 0x44);
      if (!(fl & 1) || !len) return { name: str(b, so + 0x14, 26), empty: true };
      var w16 = fl & 2, d;
      if (fl & 8) d = itDecompress(b, sp, len, w16, cvt & 4);
      else {
        d = new Float32Array(len); var sgn = cvt & 1;
        for (var k = 0; k < len; k++) {
          var q = sp + k * (w16 ? 2 : 1); if (q + (w16 ? 1 : 0) >= b.length) break;
          d[k] = w16 ? (sgn ? (u16(b, q) << 16) >> 16 : u16(b, q) - 32768) / 32768 : (sgn ? s8(b[q]) : b[q] - 128) / 128;
        }
      }
      var lp = -1;
      var lpFlag = fl & 16, ppFlag = fl & 64;
      if (!lpFlag && (fl & 32)) { lpFlag = 1; ls = ss; le = se; ppFlag = fl & 128; }   // só o loop de sustentação
      if (lpFlag && le > ls && le <= len) {
        if (ppFlag) { var u = unrollPingPong(d, ls, le); d = u.data; lp = u.loop; } else { d = d.subarray(0, le); lp = ls; }
      }
      return { name: str(b, so + 0x14, 26), d: d, loop: lp, rate: c5, vol: Math.min(64, b[so + 0x13]), gv: Math.min(64, b[so + 0x11]) / 64, dfp: b[so + 0x2F] };
    });
    var insts = insOff.map(function (io) {
      if (!io || tag(b, io, 4) !== 'IMPI') return null;
      var map = []; for (var k = 0; k < 120; k++) map.push([b[io + 0x40 + k * 2], b[io + 0x41 + k * 2]]);
      return { name: str(b, io + 0x20, 26), map: map, gv: cmwt >= 0x200 ? Math.min(128, b[io + 0x18]) / 128 : 1 };
    });
    var pats = patOff.map(function (po) {
      if (!po) return { rows: 64, data: [] };
      var plen = u16(b, po), rows = u16(b, po + 2), p = po + 8, end = p + plen, data = [], lastMask = [], last = [];
      for (var r = 0; r < rows; r++) {
        var rowc = [];
        while (p < end) {
          var cv = b[p++]; if (!cv) break;
          var c = (cv - 1) & 63, mask = lastMask[c] || 0, L = last[c] || (last[c] = {}), cell = {};
          if (cv & 128) mask = lastMask[c] = b[p++];
          if (mask & 1) { L.n = b[p++]; }
          if (mask & 2) { L.i = b[p++]; }
          if (mask & 4) { L.v = b[p++]; }
          if (mask & 8) { L.c = b[p++]; L.p = b[p++]; }
          if (mask & 17) cell.n = L.n > 119 ? (L.n === 254 ? 254 : 255) : L.n;
          if (mask & 34) cell.i = L.i;
          if (mask & 68) {
            var vv = L.v;
            if (vv <= 64) cell.v = vv;
            else if (vv >= 65 && vv <= 74) { cell.vfx = 'FD'; cell.vp = vv - 65; }
            else if (vv >= 75 && vv <= 84) { cell.vfx = 'FD'; cell.vp = -(vv - 75); }
            else if (vv >= 85 && vv <= 94) { cell.vfx = 'D'; cell.vp = vv - 85; }
            else if (vv >= 95 && vv <= 104) { cell.vfx = 'D'; cell.vp = -(vv - 95); }
            else if (vv >= 193 && vv <= 202) { cell.vfx = 'G'; cell.vp = [0, 1, 4, 8, 16, 32, 64, 96, 128, 255][vv - 193]; }
          }
          if (mask & 136) { if (L.c >= 1 && L.c <= 26) { cell.fx = String.fromCharCode(64 + L.c); cell.p = L.p; } }
          if (cell.fx === 'V' || cell.fx === 'W' || cell.fx === 'Y' || cell.fx === 'Z' || cell.fx === 'N' || cell.fx === 'P') delete cell.fx;
          if (c + 1 > nch) nch = c + 1;
          rowc[c] = cell;
        }
        data.push(rowc);
      }
      return { rows: rows, data: data };
    });
    nch = Math.max(1, nch);
    var S = { fmt: 'it', chip: 'IT', nch: nch, orders: orders, pats: pats, speed: speed, tempo: tempo, linear: linear, pan: pan.slice(0, nch), chanVol: chVol.slice(0, nch), mute: mute.slice(0, nch),
      smp: function (ii, n) {
        var si = ii, nn = n, iname = '';
        if (useIns) {
          var I = insts[(ii || 0) - 1]; if (!I) return null; iname = I.name;
          if (n == null) { var any = I.map.filter(function (m) { return m[1]; })[0]; si = any ? any[1] : 0; }
          else { var m2 = I.map[Math.max(0, Math.min(119, Math.round(n)))]; si = m2[1]; nn = m2[0] + (n - Math.round(n)); }
        }
        var sm = smps[(si || 0) - 1]; if (!sm || sm.empty || !sm.d || sm.d.length < 2) return null;
        var tb = pcmTimbre(B, 'IT', 's' + si, sm.d, sm.rate, sm.loop, 60, sm.name || iname || ('Sample ' + si), null, nn != null ? nn : 0);
        return { tb: tb, sm: { refRate: sm.rate, len: sm.d.length, loop: sm.loop }, base: 60, vol: sm.vol, gv: sm.gv, rel: nn != null && n != null ? nn - n : 0,
          pan: sm.dfp & 128 ? Math.round((sm.dfp & 127) * 127 / 64) : null };
      } };
    var r2 = runTracker(S, B);
    fixChans(B);
    return B.finish({ title: str(b, 4, 26) }, [(tag(b, 0x3C, 4) === 'OMPT' || /\.mptm$/i.test('') ? 'MPTM' : 'IT') + ' · ' + nch + ' ch'], r2.total, r2.loopAt);
  }

  // ═════════════ MIDI ═════════════
  // timbres: o sample de cada instrumento no SoundFont do player (o mesmo som que se ouve ao tocar a música)
  var GM = ['Piano de cauda', 'Piano acústico', 'Piano elétrico de cauda', 'Piano honky-tonk', 'Piano elétrico 1', 'Piano elétrico 2', 'Cravo', 'Clavinete', 'Celesta', 'Glockenspiel', 'Caixa de música', 'Vibrafone', 'Marimba', 'Xilofone', 'Sinos tubulares', 'Dulcimer',
    'Órgão de tubos (drawbar)', 'Órgão percussivo', 'Órgão de rock', 'Órgão de igreja', 'Harmônio', 'Acordeão', 'Gaita', 'Bandoneón', 'Violão de nylon', 'Violão de aço', 'Guitarra jazz', 'Guitarra limpa', 'Guitarra abafada', 'Guitarra com overdrive', 'Guitarra distorcida', 'Harmônicos de guitarra',
    'Baixo acústico', 'Baixo de dedo', 'Baixo com palheta', 'Baixo fretless', 'Baixo slap 1', 'Baixo slap 2', 'Baixo sintetizado 1', 'Baixo sintetizado 2', 'Violino', 'Viola', 'Violoncelo', 'Contrabaixo', 'Cordas em tremolo', 'Cordas em pizzicato', 'Harpa', 'Tímpanos',
    'Cordas 1', 'Cordas 2', 'Cordas sintetizadas 1', 'Cordas sintetizadas 2', 'Coro "aah"', 'Voz "ooh"', 'Voz sintetizada', 'Orquestra (golpe)', 'Trompete', 'Trombone', 'Tuba', 'Trompete com surdina', 'Trompa', 'Metais', 'Metais sintetizados 1', 'Metais sintetizados 2',
    'Sax soprano', 'Sax alto', 'Sax tenor', 'Sax barítono', 'Oboé', 'Corne inglês', 'Fagote', 'Clarinete', 'Flautim', 'Flauta', 'Flauta doce', 'Flauta de Pã', 'Garrafa soprada', 'Shakuhachi', 'Apito', 'Ocarina',
    'Lead quadrada', 'Lead serra', 'Lead calliope', 'Lead chiff', 'Lead charango', 'Lead voz', 'Lead quintas', 'Lead baixo+lead', 'Pad new age', 'Pad quente', 'Pad polissintetizador', 'Pad coro', 'Pad arco', 'Pad metálico', 'Pad halo', 'Pad varredura',
    'FX chuva', 'FX trilha sonora', 'FX cristal', 'FX atmosfera', 'FX brilho', 'FX goblins', 'FX ecos', 'FX ficção', 'Sitar', 'Banjo', 'Shamisen', 'Koto', 'Kalimba', 'Gaita de foles', 'Rabeca', 'Shanai',
    'Sininho', 'Agogô', 'Tambor de aço', 'Bloco de madeira', 'Taiko', 'Tom melódico', 'Tambor sintetizado', 'Prato invertido', 'Ruído de traste', 'Respiração', 'Mar', 'Pássaro', 'Telefone', 'Helicóptero', 'Aplausos', 'Tiro'];
  var GMD = { 35: 'Bumbo acústico', 36: 'Bumbo', 37: 'Aro', 38: 'Caixa', 39: 'Palmas', 40: 'Caixa elétrica', 41: 'Tom chão grave', 42: 'Chimbal fechado', 43: 'Tom chão', 44: 'Chimbal no pé', 45: 'Tom grave', 46: 'Chimbal aberto', 47: 'Tom médio-grave', 48: 'Tom médio-agudo',
    49: 'Prato de ataque', 50: 'Tom agudo', 51: 'Prato de condução', 52: 'Prato chinês', 53: 'Cúpula do prato', 54: 'Pandeirola', 55: 'Prato splash', 56: 'Cowbell', 57: 'Prato de ataque 2', 59: 'Prato de condução 2', 60: 'Bongô agudo', 61: 'Bongô grave', 62: 'Conga abafada', 63: 'Conga aberta', 64: 'Conga grave', 69: 'Cabasa', 70: 'Maracas', 75: 'Claves', 76: 'Bloco agudo', 77: 'Bloco grave', 81: 'Triângulo aberto' };
  function parseSF2(buf) {
    var b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    if (tag(b, 0, 4) !== 'RIFF' || tag(b, 8, 4) !== 'sfbk') return null;
    var ck = {}, smpl = null;
    (function walk(o, end) {
      while (o + 8 <= end) {
        var id = tag(b, o, 4), sz = u32(b, o + 4);
        if (id === 'LIST') walk(o + 12, o + 8 + sz);
        else if (id === 'smpl') smpl = { o: o + 8, n: sz >> 1 };
        else ck[id] = { o: o + 8, sz: sz };
        o += 8 + sz + (sz & 1);
      }
    })(12, b.length);
    function recs(id, size) { var c = ck[id], a = []; if (!c) return a; for (var o = c.o; o + size <= c.o + c.sz; o += size) a.push(o); return a; }
    var phdr = recs('phdr', 38).map(function (o) { return { name: str(b, o, 20), prog: u16(b, o + 20), bank: u16(b, o + 22), bag: u16(b, o + 24) }; });
    var pbag = recs('pbag', 4).map(function (o) { return u16(b, o); });
    var pgen = recs('pgen', 4).map(function (o) { return [u16(b, o), u16(b, o + 2)]; });
    var inst = recs('inst', 22).map(function (o) { return { name: str(b, o, 20), bag: u16(b, o + 20) }; });
    var ibag = recs('ibag', 4).map(function (o) { return u16(b, o); });
    var igen = recs('igen', 4).map(function (o) { return [u16(b, o), u16(b, o + 2)]; });
    var shdr = recs('shdr', 46).map(function (o) { return { name: str(b, o, 20), st: u32(b, o + 20), en: u32(b, o + 24), ls: u32(b, o + 28), le: u32(b, o + 32), rate: u32(b, o + 36), key: b[o + 40], corr: s8(b[o + 41]) }; });
    function zones(bags, gens, from, to) {
      var out = [];
      for (var z = from; z < to; z++) {
        var g = {}; for (var k = bags[z]; k < bags[z + 1]; k++) if (gens[k]) g[gens[k][0]] = gens[k][1];
        out.push(g);
      }
      return out;
    }
    // procura o sample de (banco, programa, tecla)
    function find(bank, prog, key) {
      var p = -1; for (var i = 0; i < phdr.length - 1; i++) if (phdr[i].bank === bank && phdr[i].prog === prog) { p = i; break; }
      if (p < 0 && bank !== 128) for (i = 0; i < phdr.length - 1; i++) if (phdr[i].bank === 0 && phdr[i].prog === prog) { p = i; break; }
      if (p < 0 && bank === 128) for (i = 0; i < phdr.length - 1; i++) if (phdr[i].bank === 128) { p = i; break; }
      if (p < 0) return null;
      var pz = zones(pbag, pgen, phdr[p].bag, phdr[p + 1].bag);
      function inRange(g, k) { var r = g[43]; if (r == null) return true; return k >= (r & 255) && k <= (r >> 8); }
      for (var a = 0; a < pz.length; a++) {
        var g = pz[a]; if (g[41] == null || !inRange(g, key)) continue;
        var I = g[41]; if (!inst[I + 1]) continue;
        var iz = zones(ibag, igen, inst[I].bag, inst[I + 1].bag), glob = iz[0] && iz[0][53] == null ? iz[0] : {};
        for (var c = 0; c < iz.length; c++) {
          var h = iz[c]; if (h[53] == null || !inRange(h, key)) continue;
          var sh = shdr[h[53]]; if (!sh) continue;
          var m = {}; for (var kk in glob) m[kk] = glob[kk]; for (kk in h) m[kk] = h[kk];
          var root = m[58] != null && m[58] !== 65535 ? m[58] : sh.key, fine = (m[52] != null ? s8(m[52] & 255) : 0) + sh.corr + (g[52] != null ? s8(g[52] & 255) : 0);
          var coarse = (m[51] != null ? s8(m[51] & 255) : 0) + (g[51] != null ? s8(g[51] & 255) : 0);
          var st = sh.st + (m[0] || 0) + ((m[4] || 0) << 15), en = sh.en + ((m[1] || 0) - 0) + ((m[12] || 0) << 15);
          var ls = sh.ls + ((m[2] || 0)) + ((m[45] || 0) << 15), le = sh.le + ((m[3] || 0)) + ((m[50] || 0) << 15);
          var mode = (m[54] || 0) & 3;
          return { name: sh.name, inst: inst[I].name, st: st, en: en, ls: ls, le: le, rate: sh.rate, base: root - coarse - fine / 100, loop: mode === 1 || mode === 3 };
        }
      }
      return null;
    }
    function data(z) {
      var n = Math.max(0, Math.min(z.en, smpl.n) - z.st), d = new Float32Array(n);
      for (var i = 0; i < n; i++) { var q = smpl.o + (z.st + i) * 2; d[i] = ((u16(b, q) << 16) >> 16) / 32768; }
      return d;
    }
    return smpl ? { find: find, data: data } : null;
  }
  var SF2CACHE = null;
  function parseMID(b, opts) {
    var B = new Builder('MIDI');
    if (tag(b, 0, 4) === 'RIFF') { var q = 12; while (q + 8 < b.length && tag(b, q, 4) !== 'data') q += 8 + u32(b, q + 4); b = b.subarray(q + 8); }
    var ntrk = (b[10] << 8) | b[11], div = (b[12] << 8) | b[13], o = 8 + ((b[4] << 24) | (b[5] << 16) | (b[6] << 8) | b[7]);
    var evs = [], title = '';
    for (var tr = 0; tr < ntrk && o + 8 <= b.length; tr++) {
      if (tag(b, o, 4) !== 'MTrk') break;
      var len = ((b[o + 4] << 24) | (b[o + 5] << 16) | (b[o + 6] << 8) | b[o + 7]) >>> 0, p = o + 8, end = Math.min(b.length, p + len), tick = 0, run = 0, seq = 0;
      function vlq() { var v = 0, c; do { c = b[p++]; v = (v << 7) | (c & 127); } while (c & 128 && p < end); return v; }
      while (p < end) {
        tick += vlq();
        var st = b[p];
        if (st & 0x80) { p++; if (st < 0xF0) run = st; } else st = run;
        var t4 = st >> 4, chn = st & 15;
        if (st === 0xFF) { var mt = b[p++], ml = vlq(); if (mt === 0x51) evs.push({ tk: tick, k: 'tempo', us: (b[p] << 16) | (b[p + 1] << 8) | b[p + 2], s: seq++ }); if (mt === 3 && !title && tr === 0) title = str(b, p, ml); p += ml; if (mt === 0x2F) break; }
        else if (st === 0xF0 || st === 0xF7) { p += vlq(); }
        else if (t4 === 8 || t4 === 9) { var nt = b[p++], vel = b[p++]; evs.push({ tk: tick, k: t4 === 9 && vel ? 'on' : 'off', ch: chn, n: nt, v: vel, s: seq++, tr: tr }); }
        else if (t4 === 0xA) p += 2;
        else if (t4 === 0xB) { var cc = b[p++], cv = b[p++]; evs.push({ tk: tick, k: 'cc', ch: chn, cc: cc, v: cv, s: seq++ }); }
        else if (t4 === 0xC) { evs.push({ tk: tick, k: 'prog', ch: chn, v: b[p++], s: seq++ }); }
        else if (t4 === 0xD) p += 1;
        else if (t4 === 0xE) { var lsb = b[p++], msb = b[p++]; evs.push({ tk: tick, k: 'bend', ch: chn, v: ((msb << 7) | lsb) - 8192, s: seq++ }); }
        else p++;
      }
      o += 8 + len;
    }
    evs.sort(function (a, c) { return a.tk - c.tk || a.s - c.s; });
    // ticks → amostras (44,1 kHz) pelo mapa de tempo
    var us = 500000, lastTk = 0, lastT = 0, smpte = div & 0x8000;
    function at(tk) { if (smpte) { var fps = 256 - (div >> 8), tpf = div & 255; return tk / (fps * tpf) * SR; } return lastT + (tk - lastTk) * us / div / 1e6 * SR; }
    var C = []; for (var i = 0; i < 16; i++) C.push({ prog: 0, bank: 0, vol: 100, expr: 127, pan: 64, bend: 0, range: 2, rpn: 16383, voices: [] });
    var sf = opts && opts.sf2 ? (SF2CACHE && SF2CACHE.src === opts.sf2 ? SF2CACHE.sf : (SF2CACHE = { src: opts.sf2, sf: parseSF2(opts.sf2) }).sf) : null;
    var tbBy = {}, keysOf = {};
    // nota do meio de cada instrumento: o sample do SoundFont é o da região onde ele mais toca
    (function () {
      var pr = [], bk = []; for (var q2 = 0; q2 < 16; q2++) { pr.push(0); bk.push(0); }
      evs.forEach(function (e) {
        if (e.k === 'prog') pr[e.ch] = e.v; else if (e.k === 'cc' && e.cc === 0) bk[e.ch] = e.v;
        else if (e.k === 'on' && e.ch !== 9) { var kk = 'p' + bk[e.ch] + ':' + pr[e.ch]; (keysOf[kk] || (keysOf[kk] = [])).push(e.n); }
      });
    })();
    function timbreFor(chn, prog, bank, key) {
      var drum = chn === 9, k = drum ? 'd' + key : 'p' + bank + ':' + prog, chip = drum ? 'Bateria (GM)' : 'MIDI · GM';
      if (tbBy[k] !== undefined) return tbBy[k];
      var ks = keysOf[k]; if (ks && ks.length) { ks = ks.slice().sort(function (a, c) { return a - c; }); key = ks[ks.length >> 1]; }
      var z = sf ? sf.find(drum ? 128 : bank, drum ? (prog || 0) : prog, key) : null;
      var name = drum ? (GMD[key] || ('Percussão ' + key)) : (GM[prog] || ('Programa ' + (prog + 1)));
      if (!z) { tbBy[k] = null; return null; }
      var d = sf.data(z); if (d.length < 16) { tbBy[k] = null; return null; }
      var lp = z.loop && z.le > z.ls && z.le - z.st <= d.length ? z.ls - z.st : -1; if (lp >= 0) d = d.subarray(0, z.le - z.st);
      var tb = B.col.add(chip + '|' + k, function () {
        var s = api.store(d, z.rate, lp);
        return { type: 'pcm', pcmId: s.id, rate: s.rate, len: s.len, loop: s.loop, base: drum ? null : z.base, drum: drum ? key : null, tune: 0, name: name, gm: drum ? null : prog };
      }, null, 0, chip);
      tbBy[k] = tb; return tb;
    }
    var vc = 0;
    function voice(chn, n) {   // canais do MIDI tocam várias notas juntas: cada nota simultânea vai para uma "voz" do canal
      var c = C[chn];
      for (var vi = 0; vi < c.voices.length; vi++) if (c.voices[vi] == null) break;
      c.voices[vi] = n;
      var id = 'MIDI · ' + (chn === 9 ? 'Bateria' : 'Canal ' + (chn + 1)) + (vi ? ' · voz ' + (vi + 1) : '');
      B.chan(id, chn === 9 ? 'Bateria (GM)' : 'MIDI · GM', (chn === 9 ? 'Bateria' : 'Canal ' + (chn + 1)) + (vi ? ' · voz ' + (vi + 1) : ''), chn === 9 ? 'noise' : 'psg');
      return { id: id, vi: vi };
    }
    var open = {}, tEnd = 0;
    evs.forEach(function (e) {
      var t = Math.round(at(e.tk));
      if (e.k === 'tempo') { lastT = at(e.tk); lastTk = e.tk; us = e.us || 500000; return; }
      tEnd = Math.max(tEnd, t);
      var c = C[e.ch];
      if (e.k === 'prog') c.prog = e.v;
      else if (e.k === 'cc') {
        if (e.cc === 0) c.bank = e.v; else if (e.cc === 7) c.vol = e.v; else if (e.cc === 11) c.expr = e.v; else if (e.cc === 10) c.pan = e.v;
        else if (e.cc === 101) c.rpn = (e.v << 7) | (c.rpn & 127); else if (e.cc === 100) c.rpn = (c.rpn & 0x3F80) | e.v;
        else if (e.cc === 6 && c.rpn === 0) c.range = e.v;
        else if (e.cc === 123 || e.cc === 120) { Object.keys(open).forEach(function (kk) { if (+kk.split(':')[0] === e.ch) { var x = open[kk]; B.REC.push({ c: x.id, t: t, k: 'off' }); c.voices[x.vi] = null; delete open[kk]; } }); }
      } else if (e.k === 'bend') {
        c.bend = e.v / 8192 * c.range;
        Object.keys(open).forEach(function (kk) { var x = open[kk]; if (+kk.split(':')[0] === e.ch && e.ch !== 9) B.REC.push({ c: x.id, t: t, k: 'pitch', n: x.n + c.bend }); });
      } else if (e.k === 'on') {
        var kk2 = e.ch + ':' + e.n;
        if (open[kk2]) { var x0 = open[kk2]; B.REC.push({ c: x0.id, t: t, k: 'off' }); c.voices[x0.vi] = null; delete open[kk2]; }
        var tb = timbreFor(e.ch, c.prog, c.bank, e.n); if (!tb) return;
        var v = voice(e.ch, e.n), vel = e.v / 127 * (c.vol / 127) * (c.expr / 127);
        var ev = { c: v.id, t: t, k: 'on', n: e.ch === 9 ? e.n : e.n + c.bend, v: Math.max(0.05, vel), pan: c.pan, tb: tb };
        if (e.ch === 9) ev.noise = { ck: 'drum', d: e.n };
        B.REC.push(ev); open[kk2] = { id: v.id, vi: v.vi, n: e.n };
      } else if (e.k === 'off') {
        var kk3 = e.ch + ':' + e.n, x1 = open[kk3]; if (!x1) return;
        B.REC.push({ c: x1.id, t: t, k: 'off' }); c.voices[x1.vi] = null; delete open[kk3];
      }
    });
    Object.keys(open).forEach(function (kk) { B.REC.push({ c: open[kk].id, t: tEnd, k: 'off' }); });
    fixChans(B);
    var chips = ['MIDI']; if (!sf) chips.push('sem SoundFont');
    return B.finish({ title: title }, chips, tEnd + SR, -1);
  }

  // ═════════════ S98 (log de registradores de PC-88/98, X68000…) → VGM ═════════════
  function s98toVGM(b) {
    var ver = b[3] - 48, tn = u32(b, 4) || 10, td = u32(b, 8) || 1000, dumpO = u32(b, 0x14), loopO = u32(b, 0x18);
    var devs = [];
    if (ver >= 3 && u32(b, 0x1C)) { var n = u32(b, 0x1C); for (var i = 0; i < n; i++) { var o = 0x20 + i * 16; devs.push({ type: u32(b, o), clock: u32(b, o + 4) }); } }
    else if (ver >= 2 && u32(b, 0x1C)) { n = u32(b, 0x1C); for (i = 0; i < n; i++) { o = 0x20 + i * 16; devs.push({ type: u32(b, o), clock: u32(b, o + 4) }); } }
    if (!devs.length) devs.push({ type: 4, clock: 7987200 });
    // tipo do S98 → (deslocamento do clock no cabeçalho do VGM, comando da porta 0, comando da porta 1)
    var MAP = { 1: [0x74, 0xA0, 0xA0, 'ay'], 15: [0x74, 0xA0, 0xA0, 'ay'], 2: [0x44, 0x55, 0x55], 3: [0x2C, 0x52, 0x53], 4: [0x48, 0x56, 0x57], 5: [0x30, 0x54, 0x54], 6: [0x10, 0x51, 0x51], 7: [0x54, 0x5B, 0x5B], 8: [0x50, 0x5A, 0x5A], 9: [0x5C, 0x5E, 0x5F], 16: [0x0C, 0x50, 0x50, 'sn'] };
    var hdr = new Uint8Array(0x100), body = [], used = {}, devMap = [];
    devs.forEach(function (d, k) {
      var m = MAP[d.type]; if (!m) { devMap.push(null); return; }
      var second = !!used[m[0]]; used[m[0]] = (used[m[0]] || 0) + 1;
      if (used[m[0]] > 2) { devMap.push(null); return; }
      var clk = d.clock; if (m[3] === 'ay' && clk > 2500000) clk = Math.round(clk / 2);
      var cur = u32(hdr, m[0]); if (!cur) { hdr[m[0]] = clk & 255; hdr[m[0] + 1] = (clk >> 8) & 255; hdr[m[0] + 2] = (clk >> 16) & 255; hdr[m[0] + 3] = ((clk >>> 24) & 0x3F); }
      else hdr[m[0] + 3] |= 0x40;   // dois chips iguais
      devMap.push({ m: m, second: second });
    });
    var spt = SR * tn / td, acc = 0, p = dumpO, loopVgm = -1, total = 0, guard = 0;
    function wait(nTicks) { acc += nTicks * spt; var w = Math.floor(acc); acc -= w; total += w; while (w > 0) { var k = Math.min(65535, w); body.push(0x61, k & 255, k >> 8); w -= k; } }
    while (p < b.length && guard++ < 5e7) {
      if (p === loopO && loopO) loopVgm = body.length;
      var c = b[p];
      if (c === 0xFF) { wait(1); p++; continue; }
      if (c === 0xFE) { p++; var v = 0, sh = 0, x; do { x = b[p++]; v |= (x & 127) << sh; sh += 7; } while (x & 128); wait(v + 2); continue; }
      if (c === 0xFD) break;
      var dv = devMap[c >> 1], port = c & 1, reg = b[p + 1], val = b[p + 2]; p += 3;
      if (!dv) continue;
      var m2 = dv.m;
      if (m2[3] === 'sn') { body.push(dv.second ? 0x30 : 0x50, val); continue; }
      if (m2[3] === 'ay') { body.push(0xA0, (reg & 0x7F) | (dv.second ? 0x80 : 0), val); continue; }
      var cmd = port ? m2[2] : m2[1];
      if (m2[1] === m2[2] && port) continue;   // chip de uma porta só
      body.push(dv.second ? cmd + 0x50 : cmd, reg, val);
    }
    body.push(0x66);
    var out = new Uint8Array(0x100 + body.length);
    out.set(hdr); out.set(body, 0x100);
    out[0] = 0x56; out[1] = 0x67; out[2] = 0x6D; out[3] = 0x20;
    var eof = out.length - 4; out[4] = eof & 255; out[5] = (eof >> 8) & 255; out[6] = (eof >> 16) & 255; out[7] = eof >>> 24;
    out[8] = 0x71; out[9] = 0x01;   // versão 1.71
    out[0x18] = total & 255; out[0x19] = (total >> 8) & 255; out[0x1A] = (total >> 16) & 255; out[0x1B] = total >>> 24;
    out[0x34] = 0x100 - 0x34;
    if (loopVgm >= 0) { var lo2 = 0x100 + loopVgm - 0x1C; out[0x1C] = lo2 & 255; out[0x1D] = (lo2 >> 8) & 255; out[0x1E] = (lo2 >> 16) & 255; out[0x1F] = lo2 >>> 24; }
    // título (tag do S98 v3: "[S98]" seguido de linhas chave=valor)
    var info = {};
    if (ver >= 3 && u32(b, 0x10)) { try { var to = u32(b, 0x10), txt = new TextDecoder('utf-8').decode(b.subarray(to, Math.min(b.length, to + 4096))).split('\0')[0]; if (/^\[S98\]/.test(txt)) txt.replace(/^\[S98\]/, '').split(/\n/).forEach(function (l) { var mm = /^(\w+)=(.*)$/.exec(l.trim()); if (mm) info[mm[1].toLowerCase()] = mm[2]; }); } catch (e) {} }
    return { vgm: out, info: info };
  }

  // ── VGM montado à mão: cabeçalho 1.71 com os relógios dados ([deslocamento, relógio]) + comandos + fim ──
  function vgmMonta(clocks, body, total, loopAt) {
    body.push(0x66);
    var out = new Uint8Array(0x100 + body.length);
    out.set(body, 0x100);
    out[0] = 0x56; out[1] = 0x67; out[2] = 0x6D; out[3] = 0x20;
    var eof = out.length - 4; out[4] = eof & 255; out[5] = (eof >> 8) & 255; out[6] = (eof >> 16) & 255; out[7] = eof >>> 24;
    out[8] = 0x71; out[9] = 0x01;
    clocks.forEach(function (c) { var v = c[1] >>> 0; out[c[0]] = v & 255; out[c[0] + 1] = (v >> 8) & 255; out[c[0] + 2] = (v >> 16) & 255; out[c[0] + 3] = v >>> 24; });
    out[0x18] = total & 255; out[0x19] = (total >> 8) & 255; out[0x1A] = (total >> 16) & 255; out[0x1B] = total >>> 24;
    out[0x34] = 0x100 - 0x34;
    if (loopAt != null && loopAt >= 0) { var lo = 0x100 + loopAt - 0x1C; out[0x1C] = lo & 255; out[0x1D] = (lo >> 8) & 255; out[0x1E] = (lo >> 16) & 255; out[0x1F] = lo >>> 24; }
    return out;
  }
  function vgmEspera(body, w) { while (w > 0) { var k = Math.min(65535, w); body.push(0x61, k & 255, k >> 8); w -= k; } }

  // ── GYM (Mega Drive, Gens): 0x00 espera 1/60 s · 0x01 rr dd YM2612 porta 0 · 0x02 rr dd porta 1 · 0x03 dd PSG ──
  // (o GYMX traz título, jogo e o quadro do loop num cabeçalho de 428 bytes; comprimido, o RGVGM.inflate abre antes)
  function gymToVGM(b) {
    var info = {}, p = 0, loopF = -1;
    if (tag(b, 0, 4) === 'GYMX') {
      var st = function (o, n) { var t = ''; for (var i = o; i < o + n && b[i]; i++) t += String.fromCharCode(b[i]); return t.trim(); };
      info.title = st(4, 32); info.game = st(36, 32); info.copyright = st(68, 32); info.dumper = st(132, 32);
      loopF = u32(b, 420) ? u32(b, 420) - 1 : -1;
      if (u32(b, 424)) throw new Error('GYM comprimido');
      p = 428;
    }
    var body = [], total = 0, acc = 0, frame = 0, loopAt = -1, spf = SR / 60;
    while (p < b.length) {
      var c = b[p++];
      if (c === 0x00) { if (frame === loopF) loopAt = body.length; frame++; acc += spf; var w = Math.floor(acc); acc -= w; total += w; vgmEspera(body, w); }
      else if (c === 0x01) { body.push(0x52, b[p], b[p + 1]); p += 2; }
      else if (c === 0x02) { body.push(0x53, b[p], b[p + 1]); p += 2; }
      else if (c === 0x03) { body.push(0x50, b[p]); p += 1; }
      else break;   // comando desconhecido: o resto não é GYM
    }
    return { vgm: vgmMonta([[0x2C, 7670453], [0x0C, 3579545]], body, total, loopAt), info: info };
  }

  // ── DRO (DOSBox Raw OPL): v0/v1 (bytes de controle 0-4) e v2 (pares código/valor com a tabela de registradores) ──
  // tipo do hardware: v1 0 OPL2, 1 OPL3, 2 dois OPL2 · v2 0 OPL2, 1 dois OPL2, 2 OPL3
  function droToVGM(b) {
    var maj = b[8] | (b[9] << 8), min = b[10] | (b[11] << 8), body = [], total = 0, acc = 0, hw = 0, p;
    function espera(ms) { acc += ms * SR / 1000; var w = Math.floor(acc); acc -= w; total += w; vgmEspera(body, w); }
    var ops = [];   // [banco, registrador, valor] ou [-1, ms]
    if (maj === 2) {
      var pares = u32(b, 12); hw = b[20]; var sd = b[23], ld = b[24], cml = b[25], cm = b.subarray(26, 26 + cml);
      p = 26 + cml;
      for (var i = 0; i < pares && p + 1 < b.length; i++, p += 2) {
        var c = b[p], v = b[p + 1];
        if (c === sd) ops.push([-1, v + 1]); else if (c === ld) ops.push([-1, (v + 1) << 8]);
        else ops.push([c & 0x80 ? 1 : 0, cm[c & 0x7F], v]);
      }
      hw = hw === 1 ? 2 : hw === 2 ? 1 : 0;   // para a numeração do v1
    } else {
      p = maj === 0 && min === 1 ? 12 : 8;   // v0 não tem o campo da versão
      var bytes = u32(b, p + 4); hw = b[p + 8]; p += 9;
      if (b[p] === 0 && b[p + 1] === 0 && b[p + 2] === 0 && hw <= 2) p += 3;   // (alguns v1 guardam o tipo em 32 bits)
      var fim = Math.min(b.length, p + (bytes || b.length)), banco = 0;
      while (p < fim) {
        var x = b[p++];
        if (x === 0x00) ops.push([-1, b[p++] + 1]);
        else if (x === 0x01) { ops.push([-1, (b[p] | (b[p + 1] << 8)) + 1]); p += 2; }
        else if (x === 0x02) banco = 0;
        else if (x === 0x03) banco = 1;
        else if (x === 0x04) { ops.push([banco, b[p], b[p + 1]]); p += 2; }
        else { ops.push([banco, x, b[p++]]); }
      }
    }
    var opl3 = hw === 1, dual = hw === 2;
    ops.forEach(function (o) {
      if (o[0] < 0) { espera(o[1]); return; }
      if (opl3) body.push(o[0] ? 0x5F : 0x5E, o[1], o[2]);
      else if (o[0] && dual) body.push(0xAA, o[1], o[2]);
      else if (!o[0]) body.push(0x5A, o[1], o[2]);
    });
    var clocks = opl3 ? [[0x5C, 14318180]] : [[0x50, dual ? (3579545 | 0x40000000) : 3579545]];
    return { vgm: vgmMonta(clocks, body, total, -1), info: { system: opl3 ? 'AdLib (OPL3)' : dual ? 'AdLib (2 × OPL2)' : 'AdLib (OPL2)' } };
  }

  // ── MUS (Commodore 64, Sidplayer da Compute!): vira um PSID com o player do Sidplayer em $E000 (o mesmo do
  // libsidplayfp, sidplayer1.a65 de Simon White e colaboradores, GPL 2+) e os dados em $0900; init $EC60, play $EC80 ──
  var SIDPLAYER1 = 'AOAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABh4WABAgQABw4CAv4CAv7+AAEA/wACBAUHCQseGIt++gas8+aP+C6GjpafqLO9yNTh7v2MeGRQPCgUAAACAwUHCAoMDQ8REgDgAAUKD/kA9QAAABAAACAAADAAAEAAAFAAAGAAAHAAAIAAAJAAAKAAqQCNAOCilaBCraYC8ASiJaBAjlvhjFzh6urq6urq6urq6urq6urq6urq6urq6urqYKkAjQDghmGEYqC8mQDgiND6oHKZvOCI0PqNFdSNFtSpCI0l4I0X1I0m4I0Y1KmQjSfgqWCNKOCpDI0p4K1b4Y0t4K1c4Y0u4Kn/jczgqdSFZKICqf+dC+CpAZ0w4J0q4IqdM+CdruCpBJ054L2o4Z264KlbnX7gvWXhhWOpAKiRY8iRY8iRY6kInRfgnZzgyJFjyJFjqUCdGuCRY6kgnR3gyJFjqfWdIODIkWPKEKSKohedPuHKEPqlYRhpBoVjqQCqqGVihWSdq+CdtOClY52o4J2x4BhxYYVjpWTIcWHI6OAD0OCmY6hgqQCNBNSNC9SNEtSNAdSNCNSND9SpCI0X1K1b4Y0E3K1c4Y0F3GDq6urq6urq6urq6urq6mCpCI0A4Gxd4erq6q0A4DDwCYCoKQfw7tiMAODqpfuNVuGl/I1X4aX9jVjhpf6NWeGl/41a4a0j4Bht2eBIKQeordzgaQCF/2hG/2pG/2pG/2oYbSTgjBXUjRbUrSXgjRfUrSbgjRjUqdSF/KIArQDgPWLh8FG9ZeGF+70O4Bh9UeCovRHgfVTgSJgYfc3goACR+2h90ODIkfu9FOAYfWnghf+9F+B9bOBIpf8YfdPgyJH7aH3W4MiR+70d4MjIkfu9IODIkfvo4APQoqwa4K4b4K0c4IwE1I4L1I0S1K4t4Kwu4I4E3IwF3K0b1I2+4K0c1I2/4KIArQDgPWLh8BCOL+AgNuWtAOApePADTAzl6OAD0OOtyeDQUq3K4A3L4PB4rd/g0CityuDwKBhtveCwB83M4JBg8F6pAI3f4K3L4PBU7t/grb3g7cvgTLTkrcvg8NOtveA47cvgsDqpAI3f4K3K4NAw7t/g0CjO4ODQKa3f4NAR7t/grcvg0AKpII3g4KkA8BDO3+CtyuDQAqkgjeDgrczgjb3gogC9w+DwRKkAhf+8wOC5veC8xuDwDjAICib/iND68ARKyND8vMPgiNALnc3gpf+d0OBMAuWI0Aud0+Cl/53W4EwC5Y3Z4KX/jdzg6OAD0LKtAOApf40A4K1W4YX7rVfhhfytWOGF/a1Z4YX+rVrhhf9sXeG9YODQA0yf5ky65d4w4NADTKDmvTbgMOjQGr0/4PAF3j/g0BC9OeDdMOCQCL0a4Cn+nRrgvULg8FYKvQ7gsB19ReCdDuCovRHgfUjgnRHgSJjdjeBo/ZDgsB+QLv1F4J0O4L0R4P1I4J0R4L2N4N0O4L2Q4P0R4JARvY3gnQ7gvZDgnRHgqQCdQuC9YODwVb1L4PBLoADeTuDQMb1R4B1U4NAbvV3gnVfgnU7gvUvgCr1a4JAESf9pAJ1L4NAQvVfgnU7gmDj9S+CdS+DJABABiBh9UeCdUeCYfVTgnVTgvTbgMBW9k+DwEBh9FOCdFOC9luB9F+CdF+C9Y+DwS6AA3mbg0DG9aeAdbODQG71y4J1v4J1m4L1j4Aq9deCQBEn/aQCdY+DQEL1v4J1m4Jg4/WPgnWPgyQAQAYgYfWngnWngmH1s4J1s4L024BADTJ/moAC9ouDwHBAByBhtI+BIKQeNI+BoakpKGHmm4RhtJOCNJOBgvajghf29q+CF/tAEYCCY6K0A4D1i4fD0oACx/YX/yLH9qKX9GGkChf2dqOCl/mkAhf6dq+Cl/ykD0NK9jeCdDuC9kOCdEeCl/50F4JidAuApB6i5Z+GNb+G9AuApOEpKSn2B4IX9vQLgKcAKKiqouW/hhf69AuApB/BiqLly4WX+GH2E4BAFGGkM5v3JDJAE6QzG/YX+qLmG4YX/uXrhpP2IMAZG/2qIEPoYfYfgnY3gpf99iuCdkOC9BeDQA0yg5r1F4B1I4PAWvQ7g3Y3gvRHg/ZDgqf5qnULgkBHwSp1C4L2N4J0O4L2Q4J0R4L024ArQNb2T4PAMvZngnRTgvZzgnRfgvZ/g8A+k/Rh5kuGk/hh5muEYkAi9ouDwC72l4I0k4KkAjSPgvTzgnT/gvQXgKUCdNuC9BeBKSikH0DC9BeAwFK0n4Ck80B6tJ+AKKirQAqkETHDorSjg8AwpP9AIrSjgCioq0GapEI0A4GDJAdATvQXgKSDQBq0p4Exw6L0q4Exw6Ki9BeApoMmA8DCF/xitJ+DQATiIiPAGarBOiND6pP+F//AmRv+wQfBCZf+wPsgQGUb/sDRl/5ARsDGtKODwKYiI8AZKsCKI0PqdMOC9GuAp9p0a4Di9AuApB9ADfjbgvRrgaQCdGuBgqRAsqRiNAOBgmEil/0qQA0xC6kpKsB5KsA6dnOCdF+BonZngnRTgYEqQAgn4nYrgaJ2H4GBKsANMSulKsGFKsA/QCGidpeCNJOBgaJ084GDQSGidfuDJW/AzqEpKSjjpCxh9hOAwDMkMkBHpDN6B4EwL6cn1sAVpDP6B4J2E4JgpBzjpAxh9geCdgeBgvXjgnYHgvXvgnYTgYGidxuBgSrAInQvgaJ0I4GBKamptW+GNLeBobVzhjS7gYEqQA0zT6UqwQEqwF0qwD2iNJ+BKSkqoua/hjSjgYGidXeBgSrAFaI0B4GBo8BGddeC8Y+DQCJ1j4KkBnWbgYJ1j4J1p4J1s4GBKsDBKsAVonTngYGigAEqQAsgYSCkHeazhnXjgnYHgaEpKShh5reGde+CdhOCpW51+4GBKsAVonaLgYGiNzOBgSrAnSrANSrAFaI0p4GBonZ/gYEqwD2idk+CgAAqQAYiYnZbgYGidcuBgSrAcSrAVaJ234KX9nbHgpf6dtOC9M+CdruBgaGxf4UqwHmjQCp1L4J1R4J1U4GCdWuC8S+DQCJ1L4KkBnU7gYGidKuBgSpAInUjgaJ1F4GBoSrBhSrAlSrAFSqDw0AYKCgoKoA+F/5iwCT0d4AX/nR3gYD0g4AX/nSDgYEqwOEqwZIX/vbrg3anh8FT+uuCopf2Z4eCl/pnw4L0z4Jkv4aT/uRfh8DaF/rn/4IX9uT7hnTPgYLBLSrA8qKX9mf/gpf6ZF+G9M+CZPuG9uuDdqeHwDf664KipAJnw4GCpMCypKI0A4GAKCgoKTSXgKfBNJeCNJeBgTSbgKQ9NJuCNJuBgSrALSrAEjcrgYI3L4GBKkANMpetKqPAhiPA0iPBCiPBKiPBSiPBciPBmiPBzKQcJELADTLfqTH/qrCbgsAfImCkP0AdgmCkP8ASIjCbgYL1i4Un/LSXgkAMdYuGNJeBgvRrgKfuQVQkEsFG9GuAp/ZBKCQKwRq0l4Cn3kAIJCI0l4GCtJuApf5ACCYCNJuBgmI294I3f4MiM4OAqjcngYJgqnWDgYEqwJ0qwFNACqQgKCgoKXRrgKfBdGuCdGuBgCgoKCk0m4ClwTSbgjSbgYEqQBJ3A4GCo8CCI8ECI8GMpA53D4KkAnc3gndDgndPgndbgjdngjdzgYL234PAF3rfg8BK9M+DdruDQC72x4IX9vbTghf5gqTiNAOBgvbrg3ajh8BjeuuCoiLnw4PANhf654eCF/bkv4Z0z4GCpII0A4GCtAOBdYuGNAOCpAZ0w4GCtAOApB42B7NADIOniYACiUaDsjl3hjF7hIM/hogCgCSAA4qkHjQDgjYHsYAAAAKkAKf/w9kwp46kHjQDgYAAAAAAAAA==';
  function musDetecta(b) {
    if (!b || b.length < 8) return -1;
    var v1 = 8 + (b[2] | (b[3] << 8)), v2 = v1 + (b[4] | (b[5] << 8)), v3 = v2 + (b[6] | (b[7] << 8));
    if (v3 > b.length) return -1;
    var hlt = function (o) { return o >= 2 && ((b[o - 2] << 8) | b[o - 1]) === 0x14F; };
    return hlt(v1) && hlt(v2) && hlt(v3) ? v3 : -1;
  }
  var SIDPLAYER2 = 'APAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABh8WABAgQABw4CAv4CAv7+AAEA/wACBAUHCQseGIt++gas8+aP+C6GjpafqLO9yNTh7v2MeGRQPCgUAAACAwUHCAoMDQ8REgDgAAUKD/kA9QAAABAAACAAADAAAEAAAFAAAGAAAHAAAIAAAJAAAKAAqQCNAPCilaBCraYC8ASiJaBAjlvxjFzx6urq6urq6urq6urq6urq6urq6urq6urqYKkAjQDwhmGEYqC8mQDwiND6oHKZvPCI0PqNFdWNFtWpCI0l8I0X1Y0m8I0Y1amQjSfwqWCNKPCpDI0p8K1b8Y0t8K1c8Y0u8Kn/jczwqdWFZKICqf+dC/CpAZ0w8J0q8IqdM/CdrvCpBJ058L2o8Z268KlbnX7wvWXxhWOpAKiRY8iRY8iRY6kInRfwnZzwyJFjyJFjqUCdGvCRY6kgnR3wyJFjqfWdIPDIkWPKEKSKohedPvHKEPqlYRhpBoVjqQCqqGVihWSdq/CdtPClY52o8J2x8BhxYYVjpWTIcWHI6OAD0OCmY6hgqQCNBNWNC9WNEtWNAdWNCNWND9WpCI0X1a1b8Y0E3K1c8Y0F3GDq6urq6urq6urq6urq6mCpCI0A8Gxd8erq6q0A8DDwCYCoKQfw7tiMAPDqpfuNVvGl/I1X8aX9jVjxpf6NWfGl/41a8a0j8Bht2fBIKQeordzwaQCF/2hG/2pG/2pG/2oYbSTwjBXVjRbVrSXwjRfVrSbwjRjVqdWF/KIArQDwPWLx8FG9ZfGF+70O8Bh9UfCovRHwfVTwSJgYfc3woACR+2h90PDIkfu9FPAYfWnwhf+9F/B9bPBIpf8YfdPwyJH7aH3W8MiR+70d8MjIkfu9IPDIkfvo4APQoqwa8K4b8K0c8IwE1Y4L1Y0S1a4t8Kwu8I4E3IwF3K0b1Y2+8K0c1Y2/8KIArQDwPWLx8BCOL/AgNvWtAPApePADTAz16OAD0OOtyfDQUq3K8A3L8PB4rd/w0CityvDwKBhtvfCwB83M8JBg8F6pAI3f8K3L8PBU7t/wrb3w7cvwTLT0rcvw8NOtvfA47cvwsDqpAI3f8K3K8NAw7t/w0CjO4PDQKa3f8NAR7t/wrcvw0AKpII3g8KkA8BDO3/CtyvDQAqkgjeDwrczwjb3wogC9w/DwRKkAhf+8wPC5vfC8xvDwDjAICib/iND68ARKyND8vMPwiNALnc3wpf+d0PBMAvWI0Aud0/Cl/53W8EwC9Y3Z8KX/jdzw6OAD0LKtAPApf40A8K1W8YX7rVfxhfytWPGF/a1Z8YX+rVrxhf9sXfG9YPDQA0yf9ky69d4w8NADTKD2vTbwMOjQGr0/8PAF3j/w0BC9OfDdMPCQCL0a8Cn+nRrwvULw8FYKvQ7wsB19RfCdDvCovRHwfUjwnRHwSJjdjfBo/ZDwsB+QLv1F8J0O8L0R8P1I8J0R8L2N8N0O8L2Q8P0R8JARvY3wnQ7wvZDwnRHwqQCdQvC9YPDwVb1L8PBLoADeTvDQMb1R8B1U8NAbvV3wnVfwnU7wvUvwCr1a8JAESf9pAJ1L8NAQvVfwnU7wmDj9S/CdS/DJABABiBh9UfCdUfCYfVTwnVTwvTbwMBW9k/DwEBh9FPCdFPC9lvB9F/CdF/C9Y/DwS6AA3mbw0DG9afAdbPDQG71y8J1v8J1m8L1j8Aq9dfCQBEn/aQCdY/DQEL1v8J1m8Jg4/WPwnWPwyQAQAYgYfWnwnWnwmH1s8J1s8L028BADTJ/2oAC9ovDwHBAByBhtI/BIKQeNI/BoakpKGHmm8RhtJPCNJPBgvajwhf29q/CF/tAEYCCY+K0A8D1i8fD0oACx/YX/yLH9qKX9GGkChf2dqPCl/mkAhf6dq/Cl/ykD0NK9jfCdDvC9kPCdEfCl/50F8JidAvApB6i5Z/GNb/G9AvApOEpKSn2B8IX9vQLwKcAKKiqouW/xhf69AvApB/BiqLly8WX+GH2E8BAFGGkM5v3JDJAE6QzG/YX+qLmG8YX/uXrxpP2IMAZG/2qIEPoYfYfwnY3wpf99ivCdkPC9BfDQA0yg9r1F8B1I8PAWvQ7w3Y3wvRHw/ZDwqf5qnULwkBHwSp1C8L2N8J0O8L2Q8J0R8L028ArQNb2T8PAMvZnwnRTwvZzwnRfwvZ/w8A+k/Rh5kvGk/hh5mvEYkAi9ovDwC72l8I0k8KkAjSPwvTzwnT/wvQXwKUCdNvC9BfBKSikH0DC9BfAwFK0n8Ck80B6tJ/AKKirQAqkETHD4rSjw8AwpP9AIrSjwCioq0GapEI0A8GDJAdATvQXwKSDQBq0p8Exw+L0q8Exw+Ki9BfApoMmA8DCF/xitJ/DQATiIiPAGarBOiND6pP+F//AmRv+wQfBCZf+wPsgQGUb/sDRl/5ARsDGtKPDwKYiI8AZKsCKI0PqdMPC9GvAp9p0a8Di9AvApB9ADfjbwvRrwaQCdGvBgqRAsqRiNAPBgmEil/0qQA0xC+kpKsB5KsA6dnPCdF/BonZnwnRTwYEqQAgn4nYrwaJ2H8GBKsANMSvlKsGFKsA/QCGidpfCNJPBgaJ088GDQSGidfvDJW/AzqEpKSjjpCxh9hPAwDMkMkBHpDN6B8EwL+cn1sAVpDP6B8J2E8JgpBzjpAxh9gfCdgfBgvXjwnYHwvXvwnYTwYGidxvBgSrAInQvwaJ0I8GBKamptW/GNLfBobVzxjS7wYEqQA0zT+UqwQEqwF0qwD2iNJ/BKSkqoua/xjSjwYGidXfBgSrAFaI0B8GBo8BGddfC8Y/DQCJ1j8KkBnWbwYJ1j8J1p8J1s8GBKsDBKsAVonTnwYGigAEqQAsgYSCkHeazxnXjwnYHwaEpKShh5rfGde/CdhPCpW51+8GBKsAVonaLwYGiNzPBgSrAnSrANSrAFaI0p8GBonZ/wYEqwD2idk/CgAAqQAYiYnZbwYGidcvBgSrAcSrAVaJ238KX9nbHwpf6dtPC9M/CdrvBgaGxf8UqwHmjQCp1L8J1R8J1U8GCdWvC8S/DQCJ1L8KkBnU7wYGidKvBgSpAInUjwaJ1F8GBoSrBhSrAlSrAFSqDw0AYKCgoKoA+F/5iwCT0d8AX/nR3wYD0g8AX/nSDwYEqwOEqwZIX/vbrw3anx8FT+uvCopf2Z4fCl/pnw8L0z8Jkv8aT/uRfx8DaF/rn/8IX9uT7xnTPwYLBLSrA8qKX9mf/wpf6ZF/G9M/CZPvG9uvDdqfHwDf668KipAJnw8GCpMCypKI0A8GAKCgoKTSXwKfBNJfCNJfBgTSbwKQ9NJvCNJvBgSrALSrAEjcrwYI3L8GBKkANMpftKqPAhiPA0iPBCiPBKiPBSiPBciPBmiPBzKQcJELADTLf6TH/6rCbwsAfImCkP0AdgmCkP8ASIjCbwYL1i8Un/LSXwkAMdYvGNJfBgvRrwKfuQVQkEsFG9GvAp/ZBKCQKwRq0l8Cn3kAIJCI0l8GCtJvApf5ACCYCNJvBgmI298I3f8MiM4PAqjcnwYJgqnWDwYEqwJ0qwFNACqQgKCgoKXRrwKfBdGvCdGvBgCgoKCk0m8ClwTSbwjSbwYEqQBJ3A8GCo8CCI8ECI8GMpA53D8KkAnc3wndDwndPwndbwjdnwjdzwYL238PAF3rfw8BK9M/DdrvDQC72x8IX9vbTwhf5gqTiNAPBgvbrw3ajx8BjeuvCoiLnw8PANhf654fCF/bkv8Z0z8GCpII0A8GCtAPBdYvGNAPCpAZ0w8GCtAPApB42B/NADIOnyYACiUaD8jl3xjF7xIM/xogCgCSAA8qkHjQDwjYH8YAAAAKkAKf/w9kwp86kHjQDwYAAgYOxMYPwggOxMgPwAAAAAAAA=';   // o da 2ª parte (.str): toca no segundo SID, em $D500
  function musToPSID(b, st) {   // st: a segunda parte (.str), se houver; ou as duas já juntas em b
    var v3 = musDetecta(b); if (v3 < 0) return null;
    var n1 = b.length;
    if (!(st && musDetecta(st) >= 0)) { st = null; var f1 = v3; while (f1 < b.length && b[f1]) f1++; f1++; if (f1 + 8 < b.length && musDetecta(b.subarray(f1)) >= 0) n1 = f1; }   // (coladas numa só: a 2ª começa depois do texto)
    if (st) { var bj = new Uint8Array(b.length + st.length); bj.set(b); bj.set(st, b.length); b = bj; }
    var de64 = function (t) { return typeof atob === 'function' ? Uint8Array.from(atob(t), function (c) { return c.charCodeAt(0); }) : new Uint8Array(Buffer.from(t, 'base64')); }, est = n1 < b.length, pl = de64(SIDPLAYER1);
    var dest = pl[0] | (pl[1] << 8), code = pl.subarray(2);
    if (0x0900 + b.length > dest) return null;   // (não cabe antes do player)
    var pl2 = est ? de64(SIDPLAYER2) : null, de2 = est ? pl2[0] | (pl2[1] << 8) : 0, mem = new Uint8Array(est ? de2 + pl2.length - 2 - 0x0900 : dest + code.length - 0x0900);
    mem.set(b, 0); mem.set(code, dest - 0x0900);
    for (var k = 0; k < 12; k++) mem[dest - 0x0900 + 0x424 - 29 + k] = 0xEA;   // leituras inúteis do SID viram NOP (como o libsidplayfp)
    mem[dest - 0x0900 + 0xC6E] = 0x02; mem[dest - 0x0900 + 0xC70] = 0x09;   // o player aponta para os dados ($0902)
    if (est) {
      mem.set(pl2.subarray(2), de2 - 0x0900); for (k = 0; k < 12; k++) mem[de2 - 0x0900 + 0x424 - 29 + k] = 0xEA;
      mem[de2 - 0x0900 + 0xC6E] = (0x0902 + n1) & 0xFF; mem[de2 - 0x0900 + 0xC70] = (0x0902 + n1) >> 8;
    }
    // créditos: linhas em PETSCII depois da 3ª voz
    var linhas = [], q = v3, cur = '';
    while (q < b.length && b[q]) { var ch = b[q++]; if (ch === 0x0D) { linhas.push(cur.trim()); cur = ''; } else if (ch === 0x9D) cur = cur.slice(0, -1); else if (ch >= 0x20 && ch < 0x60) cur += String.fromCharCode(ch); else if ((ch >= 0xC1 && ch <= 0xDA) || (ch >= 0x61 && ch <= 0x7A)) cur += String.fromCharCode((ch & 0x1F) + 0x40); }   // (como o libsidplayfp: maiúsculas; 0x9D apaga)
    if (cur.trim()) linhas.push(cur.trim());
    linhas = linhas.filter(function (x) { return x; });
    var h = new Uint8Array(0x7C), str = function (o, t) { for (var i = 0; i < 31 && i < t.length; i++) h[o + i] = t.charCodeAt(i) & 0x7F; };
    h.set([0x50, 0x53, 0x49, 0x44, 0, 2, 0, 0x7C, 0x09, 0x00, 0xEC, 0x60, 0xEC, 0x80, 0, 1, 0, 1, 0, 0, 0, 1]);
    str(0x16, linhas[0] || ''); str(0x36, linhas[1] || ''); str(0x56, linhas[2] || '');
    h[0x77] = 0x14;   // PAL, 6581
    if (est) { h[5] = 3; h.set([0xFC, 0x90, 0xFC, 0x96], 0x0A); h[0x7A] = 0x50; h[0x77] = 0x54; }   // dois SID
    var out = new Uint8Array(0x7C + mem.length); out.set(h); out.set(mem, 0x7C);
    return out;
  }

  // MDX: título (Shift-JIS, até 0D 0A 1A) e o nome do PDX (até o 0)
  function mdxInfo(b) {
    var i = 0; while (i + 2 < b.length && !(b[i] === 0x0D && b[i + 1] === 0x0A && b[i + 2] === 0x1A)) i++;
    if (i + 2 >= b.length) return null;
    var titulo = ''; try { titulo = new TextDecoder('shift_jis').decode(b.subarray(0, i)); } catch (e) { for (var k = 0; k < i; k++) titulo += String.fromCharCode(b[k]); }
    var j = i + 3, pdx = ''; while (j < b.length && b[j]) pdx += String.fromCharCode(b[j++]);
    if (pdx && !/\.pdx$/i.test(pdx)) pdx += '.pdx';   // (como o mdxmini: sem .pdx no fim, ganha .pdx em minúsculas)
    return { title: titulo.trim(), pdx: pdx };
  }

  // ═════════════ formatos com CPU (NSF, GBS, KSS, SAP, HES, AY, SPC) ═════════════
  // O rg-rip.wasm (game-music-emu) roda o programa da música e grava cada escrita nos chips de som.
  // Aqui o registro vira um VGM (chips que o VGM tem) com alguns comandos próprios, no tamanho padrão do VGM:
  // 0xD7 00 aa dd VRC6 · 0xD8 00 aa dd N163 · 0xD9 00 rr dd S-DSP · 0xDA 00 rr dd SID · 0xF0 vv il ih 00 S-DSP liga a voz com o sample n
  function ripKind(b) {
    var t4 = tag(b, 0, 4);
    if (tag(b, 0, 5) === 'NESM\x1a') return 'nsf';
    if (t4 === 'NSFE') return 'nsfe';
    if (tag(b, 0, 3) === 'GBS') return 'gbs';
    if (tag(b, 0, 5) === 'SAP\r\n') return 'sap';
    if (t4 === 'KSCC' || t4 === 'KSSX') return 'kss';
    if (t4 === 'HESM') return 'hes';
    if (tag(b, 0, 8) === 'ZXAYEMUL') return 'ay';
    if (tag(b, 0, 27) === 'SNES-SPC700 Sound File Data') return 'spc';
    if (t4 === 'PSID' || t4 === 'RSID') return 'sid';
    if (tag(b, 0, 3) === 'PSF' && b[3] === 0x01) return 'psf';
    if (tag(b, 0, 3) === 'PSF' && b[3] === 0x02) return 'psf2';
    if (tag(b, 0, 3) === 'PSF' && b[3] === 0x23) return 'snsf';
    if (tag(b, 0, 3) === 'PSF' && b[3] === 0x24) return '2sf';
    if (tag(b, 0, 3) === 'PSF' && b[3] === 0x22) return 'gsf';
    if (tag(b, 0, 3) === 'PSF' && b[3] === 0x11) return 'ssf';
    if (tag(b, 0, 3) === 'PSF' && b[3] === 0x12) return 'dsf';
    if (tag(b, 0, 3) === 'PSF' && b[3] === 0x41) return 'qsf';
    if (tag(b, 0, 3) === 'PSF' && b[3] === 0x25) return 'ncsf';
    if (tag(b, 0, 3) === 'SPU' && b.length >= 0x80208) return 'spu';   // registro do SPU do PlayStation (Audio Overload)
    return null;
  }
  // ── PSF: cabeçalho, tags ([TAG]chave=valor) e o programa comprimido (zlib) ──
  function psfInfo(b) {
    if (tag(b, 0, 3) !== 'PSF') return null;
    var res = u32(b, 4), cs = u32(b, 8), o = 16 + res + cs, tags = {};
    if (o + 5 <= b.length && tag(b, o, 5) === '[TAG]') {
      var txt = ''; for (var i = o + 5; i < b.length; i++) txt += String.fromCharCode(b[i]);
      try { txt = decodeURIComponent(escape(txt)); } catch (e) {}
      txt.split(/\n/).forEach(function (l) { var m = /^\s*([^=]+?)\s*=\s*(.*?)\s*$/.exec(l); if (m) { var k = m[1].toLowerCase(); tags[k] = tags[k] ? tags[k] + '\n' + m[2] : m[2]; } });
    }
    return { ver: b[3], exe: b.subarray(16 + res, 16 + res + cs), res: b.subarray(16, 16 + res), tags: tags };
  }
  function psfSecs(tags) {   // "length" (m:ss.ms) + "fade"
    function p(x) { if (!x) return 0; var a = String(x).split(':'), s = 0; a.forEach(function (y) { s = s * 60 + parseFloat(String(y).replace(',', '.')) || s * 60; }); return s; }
    var l = p(tags.length), f = p(tags.fade); return l ? l + f : 0;
  }
  // ordem do PSF: _lib (e as libs dela), o próprio programa, depois _lib2, _lib3...
  // getFile(nome) → Promise<Uint8Array>; inflate(Uint8Array) → Promise<Uint8Array>
  function psfLoad(b, getFile, inflate, depth) {
    depth = depth || 0; if (depth > 8) return Promise.reject(new Error('_lib demais'));
    var I = psfInfo(b); if (!I) return Promise.reject(new Error('PSF inválido'));
    var out = [], resv = [], chain = Promise.resolve();
    function addLib(name) { chain = chain.then(function () { return getFile(name); }).then(function (lb) { return psfLoad(lb, getFile, inflate, depth + 1); }).then(function (r) { out = out.concat(r.sections); resv = resv.concat(r.reserved); }); }
    if (I.tags._lib) addLib(I.tags._lib);
    chain = chain.then(function () { return I.exe.length ? inflate(I.exe) : null; }).then(function (x) { if (x) out.push(x); resv.push(I.res); });
    for (var k = 2; k < 10 && I.tags['_lib' + k]; k++) addLib(I.tags['_lib' + k]);
    return chain.then(function () {
      // PSF1 com _refresh (50/60): o aopsf só olha a região escrita no executável (Europa = 50 Hz). a faixa manda: a
      // região do 1º executável é trocada para a que dá a mesma taxa (Crash Team Racing: lib da versão europeia, _refresh=60)
      var rf = parseInt(I.tags._refresh, 10);
      if (!depth && I.ver === 1 && (rf === 50 || rf === 60) && out.length && out[0].length > 0x90) {
        var reg = rf === 50 ? 'Europe area' : 'North America area', x0 = out[0];
        for (var q = 113; q < 0x800 && q < x0.length; q++) x0[q] = q - 113 < reg.length ? reg.charCodeAt(q - 113) : 0;
      }
      return { sections: out, reserved: resv, tags: I.tags, ver: I.ver };
    });
  }
  // arquivos PSF inteiros na ordem de carga (_lib, a faixa, _lib2...): para os tocadores que leem o arquivo todo (SNSF)
  function psfCadeia(b, getFile, depth) {
    depth = depth || 0; if (depth > 8) return Promise.reject(new Error('_lib demais'));
    var I = psfInfo(b); if (!I) return Promise.reject(new Error('PSF inválido'));
    var out = [], chain = Promise.resolve();
    function lib(n) { chain = chain.then(function () { return getFile(n); }).then(function (lb) { return psfCadeia(lb, getFile, depth + 1); }).then(function (l) { out = out.concat(l); }); }
    if (I.tags._lib) lib(I.tags._lib);
    chain = chain.then(function () { out.push(b); });
    for (var k = 2; k < 10 && I.tags['_lib' + k]; k++) lib(I.tags['_lib' + k]);
    return chain.then(function () { return out; });
  }
  // PSF2: não há programa; a área reservada de cada arquivo (a _lib antes da faixa) é o sistema de arquivos virtual.
  // O extrator (rg-rip2.js) recebe cada uma como um PSF2 só com a área reservada
  function psf2Files(ld) {
    return ld.reserved.filter(function (r) { return r && r.length; }).map(function (r) {
      var f = new Uint8Array(16 + r.length); f.set([0x50, 0x53, 0x46, 0x02]);
      f[4] = r.length & 255; f[5] = (r.length >> 8) & 255; f[6] = (r.length >> 16) & 255; f[7] = (r.length >>> 24) & 255;
      f.set(r, 16); return f;
    });
  }
  // 2SF: cada seção é [deslocamento u32][tamanho u32][dados] sobre a ROM do DS; a área reservada traz blocos 'SAVE' (zlib) do estado salvo
  function ndsImage(ld, inflate) {
    function lay(parts) {
      var n = 0; parts.forEach(function (p) { n = Math.max(n, p.o + p.d.length); });
      // a 2sflib costuma trazer a ROM inteira (dezenas de MB) num pedaço só: escreve os outros por cima dele, sem cópia nova
      if (parts.length && parts[0].o === 0 && parts[0].d.length >= n) { for (var j = 1; j < parts.length; j++) parts[0].d.set(parts[j].d, parts[j].o); return parts[0].d; }
      var o = new Uint8Array(n); parts.forEach(function (p) { o.set(p.d, p.o); }); return o;
    }
    var rom = [], save = [], chain = Promise.resolve();
    ld.sections.forEach(function (x) { if (x.length >= 8) { var ofs = u32(x, 0), sz = Math.min(u32(x, 4), x.length - 8); rom.push({ o: ofs, d: x.subarray(8, 8 + sz) }); } });
    ld.reserved.forEach(function (r) {
      var q = 0;
      while (q + 12 <= r.length) {
        var sz = u32(r, q + 4);
        if (tag(r, q, 4) === 'SAVE' && q + 12 + sz <= r.length) (function (z) { chain = chain.then(function () { return inflate(z); }).then(function (x) { if (x.length >= 8) save.push({ o: u32(x, 0), d: x.subarray(8, 8 + Math.min(u32(x, 4), x.length - 8)) }); }); })(r.subarray(q + 12, q + 12 + sz));
        q += 12 + sz;
      }
    });
    function num(k, d) { var v = ld.tags[k]; if (v == null || v === '') return d; v = parseInt(v, 10); return isNaN(v) ? d : v; }
    return chain.then(function () {
      return { rom: lay(rom), save: lay(save), frames: num('_frames', -1), clockdown: num('_clockdown', 0), a7: num('_vio2sf_arm7_clockdown_level', 0), a9: num('_vio2sf_arm9_clockdown_level', 0), sync: num('_vio2sf_sync_type', 0) };
    });
  }
  // GSF: cada seção é [entrada u32][endereço u32][tamanho u32][dados]; a 1ª (a _lib) diz onde o programa começa
  function gbaImage(ld) {
    var parts = [], n = 0;
    ld.sections.forEach(function (x) { if (x.length >= 12) { var o = u32(x, 4) & 0x1FFFFFF, sz = Math.min(u32(x, 8), x.length - 12); parts.push({ o: o, d: x.subarray(12, 12 + sz) }); n = Math.max(n, o + sz); } });
    if (!parts.length) return null;
    var img;
    if (parts[0].o === 0 && parts[0].d.length >= n) { img = parts[0].d; for (var j = 1; j < parts.length; j++) img.set(parts[j].d, parts[j].o); }
    else { img = new Uint8Array(n); parts.forEach(function (p) { img.set(p.d, p.o); }); }
    return { img: img, entry: u32(ld.sections[0], 0) };
  }
  function VgmW() { this.h = new Uint8Array(0x100); this.b = []; this.t = 0; }
  VgmW.prototype.clock = function (off, hz, flags) {
    var v = (Math.round(hz) & 0x3FFFFFFF) | (flags || 0);
    this.h[off] = v & 255; this.h[off + 1] = (v >> 8) & 255; this.h[off + 2] = (v >> 16) & 255; this.h[off + 3] = (v >>> 24) & 255;
  };
  VgmW.prototype.at = function (sec) {
    var to = Math.round(sec * SR), w = to - this.t;
    while (w > 0) { var k = Math.min(65535, w); this.b.push(0x61, k & 255, k >> 8); w -= k; }
    if (to > this.t) this.t = to;
  };
  VgmW.prototype.put = function () { for (var i = 0; i < arguments.length; i++) this.b.push(arguments[i] & 255); };
  VgmW.prototype.block = function (type, addr, bytes) {   // bloco de dados (RAM do NES etc.)
    var sz = bytes.length + 2; this.b.push(0x67, 0x66, type, sz & 255, (sz >> 8) & 255, (sz >> 16) & 255, (sz >>> 24) & 0x7F, addr & 255, (addr >> 8) & 255);
    for (var i = 0; i < bytes.length; i++) this.b.push(bytes[i]);
  };
  VgmW.prototype.rom = function (type, bytes) {   // bloco de ROM (samples do QSound etc.): [tamanho da ROM][início][dados]
    var n = bytes.length, sz = n + 8; this.b.push(0x67, 0x66, type, sz & 255, (sz >> 8) & 255, (sz >> 16) & 255, (sz >>> 24) & 0x7F);
    this.b.push(n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24, 0, 0, 0, 0);
    for (var i = 0; i < n; i++) this.b.push(bytes[i]);
  };
  VgmW.prototype.laco = function () { this.lp = this.b.length; this.lt = this.t; };   // a música volta para cá
  VgmW.prototype.out = function () {
    this.b.push(0x66);
    var o = new Uint8Array(0x100 + this.b.length); o.set(this.h); o.set(this.b, 0x100);
    o[0] = 0x56; o[1] = 0x67; o[2] = 0x6D; o[3] = 0x20;
    var eof = o.length - 4; o[4] = eof & 255; o[5] = (eof >> 8) & 255; o[6] = (eof >> 16) & 255; o[7] = eof >>> 24;
    o[8] = 0x71; o[9] = 0x01; o[0x34] = 0x100 - 0x34;
    o[0x18] = this.t & 255; o[0x19] = (this.t >> 8) & 255; o[0x1A] = (this.t >> 16) & 255; o[0x1B] = this.t >>> 24;
    if (this.hz) o[0x24] = this.hz;
    if (this.lp != null && this.t > this.lt) { var lo = 0x100 + this.lp - 0x1C, ls = this.t - this.lt; for (var q = 0; q < 4; q++) { o[0x1C + q] = (lo >>> (8 * q)) & 255; o[0x20 + q] = (ls >>> (8 * q)) & 255; } }
    return o;
  };
  var NES_NTSC = 1789773, NES_PAL = 1662607;
  // R = { log: Float64Array [t, chip, addr, data]..., blob: Uint8Array, info: {song, game, author, system} }
  function ripToVGM(kind, b, R) {
    var V = new VgmW(), L = R.log, n = L.length >> 2, i, info = { title: R.info.song || R.info.game || '', game: R.info.game || '', author: R.info.author || '', system: R.info.system || '' };
    var has = {}; for (i = 0; i < n; i++) has[L[i * 4 + 1]] = 1;
    if (kind === 'nsf' || kind === 'nsfe') {
      var pal = false, xf = 0;
      if (kind === 'nsf') { pal = (b[0x7A] & 3) === 1; xf = b[0x7B]; }
      else { var q = 4; while (q + 8 <= b.length) { var cid = tag(b, q + 4, 4), cl = u32(b, q); if (cid === 'INFO') { pal = (b[q + 8 + 6] & 3) === 1; xf = cl > 7 ? b[q + 8 + 7] : 0; } if (cid === 'NEND') break; q += 8 + cl; } }
      // só vale o chip extra que o cabeçalho anuncia E que a música usa de fato (cabeçalhos de NSF piratas trazem lixo)
      var used = 0;
      for (i = 0; i < n; i++) {
        if (L[i * 4 + 1] !== 2) continue; var ua = L[i * 4 + 2];
        if (ua >= 0x4040 && ua <= 0x409E) used |= 4; else if (ua >= 0x5000 && ua <= 0x5015) used |= 8;
        else if (ua >= 0x9000 && ua <= 0xB002 && (ua & 0x0FFF) <= 2) used |= 1; else if ((ua & 0xF800) === 0x4800) used |= 16;
        else if ((ua & 0xE000) === 0xE000 || (ua & 0xE000) === 0xC000) used |= 32; else if (ua === 0x9030) used |= 2;
      }
      xf &= used;
      var clk = pal ? NES_PAL : NES_NTSC;
      V.clock(0x84, clk, ((xf & 4) ? 0x80000000 : 0) | ((xf & 8) ? 0x40000000 : 0));
      if (xf & 2) V.clock(0x10, 3579545, 0x80000000);          // VRC7: YM2413 com os instrumentos do VRC7 (bit 31)
      if (xf & 32) { V.clock(0x74, clk, 0); V.h[0x78] = 0x10; }  // Sunsoft 5B (FME-7): AY/YM2149
      var nAddr = 0, fmeLatch = 0, vrc7Reg = 0, last4015 = 0, dmcMem = new Int16Array(65536).fill(-1), dmcFeito = {};
      function dmcBloco(i, t) {
        var a = L[i * 4 + 2], off = L[i * 4 + 3], len = L[i * 4 + 4 + 2], by = R.blob.subarray(off, off + len), novo = false;
        // compara com o que já está na memória: com troca de banco, um sample pode ter coberto parte de outro (Hellpath)
        for (var k = 0; k < by.length; k++) if (dmcMem[(a + k) & 65535] !== by[k]) { novo = true; dmcMem[(a + k) & 65535] = by[k]; }
        if (novo) { V.at(t); V.block(0xC2, a, by); }
      }
      for (i = 0; i < n; i++) {
        var t = L[i * 4], c = L[i * 4 + 1], a = L[i * 4 + 2], d = L[i * 4 + 3];
        if (c === 14) {   // bytes do DPCM: vira bloco de RAM do NES antes de o sample começar
          if (!dmcFeito[i]) dmcBloco(i, t);
          i++; continue;
        }
        // o registro traz os bytes logo depois da escrita que dispara o sample: o bloco tem de vir antes dela (senão a
        // 1ª vez de cada sample saía muda ou com os bytes do anterior)
        if (c === 1 && a === 0x4015 && (d & 16)) for (var jd = i + 1; jd < n && jd < i + 64 && L[jd * 4] - t < 0.002; jd++) {
          if (L[jd * 4 + 1] === 14) { dmcFeito[jd] = 1; dmcBloco(jd, t); break; }
          if (L[jd * 4 + 1] === 1 && L[jd * 4 + 2] === 0x4015) break;
        }
        V.at(t);
        if (c === 1) { if (a >= 0x4000 && a <= 0x4017) V.put(0xB4, a - 0x4000, d); continue; }
        if (c !== 2) continue;
        if ((xf & 4) && a >= 0x4040 && a <= 0x407F) V.put(0xB4, a - 0x4000, d);                    // FDS: onda
        else if ((xf & 4) && a >= 0x4080 && a <= 0x409E) V.put(0xB4, 0x20 + (a - 0x4080), d);     // FDS: registradores
        else if ((xf & 4) && a === 0x4023) V.put(0xB4, 0x3F, d);
        else if ((xf & 8) && a >= 0x5000 && a <= 0x5007) V.put(0xB4, 0x80 | (a - 0x5000), d);     // MMC5: 2 pulsos → 2º NES
        else if ((xf & 8) && a === 0x5015) V.put(0xB4, 0x80 | 0x15, d & 3);
        else if ((xf & 1) && a >= 0x9000 && a <= 0xB002 && (a & 0x0FFF) <= 2) V.put(0xD7, 0, (((a >> 12) - 9) << 4) | (a & 3), d);   // VRC6
        else if ((xf & 16) && (a & 0xF800) === 0xF800) nAddr = d;                                   // N163: endereço (bit 7 = auto-incremento)
        else if ((xf & 16) && (a & 0xF800) === 0x4800) { V.put(0xD8, 0, nAddr & 0x7F, d); if (nAddr & 0x80) nAddr = 0x80 | ((nAddr + 1) & 0x7F); }
        else if ((xf & 32) && (a & 0xE000) === 0xC000) fmeLatch = d & 15;
        else if ((xf & 32) && (a & 0xE000) === 0xE000) V.put(0xA0, fmeLatch, d);
        else if ((xf & 2) && a === 0x9010) vrc7Reg = d;
        else if ((xf & 2) && a === 0x9030) V.put(0x51, vrc7Reg, d);
      }
      info.system = info.system || (pal ? 'NES (PAL)' : 'NES');
      if (xf & 8) var rename = { 'NES APU #2': 'MMC5' };   // os 2 pulsos do MMC5 entram como 2º NES
    } else if (kind === 'gbs') {
      V.clock(0x80, 4194304);
      for (i = 0; i < n; i++) { if (L[i * 4 + 1] !== 3) continue; var a2 = L[i * 4 + 2]; if (a2 < 0xFF10 || a2 > 0xFF3F) continue; V.at(L[i * 4]); V.put(0xB3, a2 - 0xFF10, L[i * 4 + 3]); }
      info.system = info.system || 'Game Boy';
    } else if (kind === 'sap') {
      var txt = ''; for (i = 0; i < Math.min(b.length, 4096); i++) { if (b[i] === 0xFF && b[i + 1] === 0xFF) break; txt += String.fromCharCode(b[i]); }
      var ntsc = /\nNTSC/.test(txt), stereo = /\nSTEREO/.test(txt);
      V.clock(0xB0, ntsc ? NES_NTSC : 1773447, stereo ? 0x40000000 : 0);
      for (i = 0; i < n; i++) { if (L[i * 4 + 1] !== 4) continue; var a3 = L[i * 4 + 2] - 0xD200; if (a3 < 0 || a3 > 0x1F) continue; V.at(L[i * 4]); V.put(0xBB, (a3 & 15) | (a3 & 16 ? 0x80 : 0), L[i * 4 + 3]); }
      info.system = info.system || 'Atari 8-bit';
    } else if (kind === 'kss') {
      var latch = 0, opllA = 0, mA = 0;
      var used = { ay: 0, sn: 0, opll: 0, ma: 0, scc: 0 };
      for (i = 0; i < n; i++) {
        var c3 = L[i * 4 + 1], p3 = L[i * 4 + 2];
        if (c3 === 6) used.scc = 1;
        else if (c3 === 5) { if (p3 === 0xA1) used.ay = 1; else if (p3 === 0x7E || p3 === 0x7F) used.sn = 1; else if (p3 === 0x7D || p3 === 0xF1) used.opll = 1; else if (p3 === 0xC1) used.ma = 1; }
      }
      if (used.ay) V.clock(0x74, 1789773); if (used.sn) V.clock(0x0C, 3579545); if (used.opll) V.clock(0x10, 3579545); if (used.ma) V.clock(0x58, 3579545); if (used.scc) V.clock(0x9C, 1789773);
      for (i = 0; i < n; i++) {
        var c4 = L[i * 4 + 1], a4 = L[i * 4 + 2], d4 = L[i * 4 + 3];
        V.at(L[i * 4]);
        if (c4 === 6) {
          if (a4 < 0x80) V.put(0xD2, 0, a4, d4);
          else if (a4 < 0x8A) V.put(0xD2, 1, a4 - 0x80, d4);
          else if (a4 < 0x8F) V.put(0xD2, 2, a4 - 0x8A, d4);
          else if (a4 === 0x8F) V.put(0xD2, 3, 0, d4);
          continue;
        }
        if (c4 !== 5) continue;
        if (a4 === 0xA0) latch = d4 & 15; else if (a4 === 0xA1) V.put(0xA0, latch, d4);
        else if (a4 === 0x7E || a4 === 0x7F) V.put(0x50, d4); else if (a4 === 0x06) V.put(0x4F, d4);
        else if (a4 === 0x7C || a4 === 0xF0) opllA = d4; else if (a4 === 0x7D || a4 === 0xF1) V.put(0x51, opllA, d4);
        else if (a4 === 0xC0) mA = d4; else if (a4 === 0xC1) V.put(0x5C, mA, d4);
      }
      info.system = info.system || 'MSX';
    } else if (kind === 'hes') {
      V.clock(0xA4, 3579545);
      for (i = 0; i < n; i++) { if (L[i * 4 + 1] !== 7) continue; var a5 = L[i * 4 + 2] & 0x1FFF; if (a5 < 0x800 || a5 > 0x809) continue; V.at(L[i * 4]); V.put(0xB9, a5 - 0x800, L[i * 4 + 3]); }
      info.system = info.system || 'PC Engine';
    } else if (kind === 'spc' || kind === 'snsf') {
      // SNES (SPC, e o SNSF pelo rg-rip2.js, com o mesmo registro): registradores do DSP e "voz liga com o sample n"; os samples BRR (copiados da RAM na hora do KEY ON) vão à parte
      var smp = [];
      for (i = 0; i < n; i++) {
        var c6 = L[i * 4 + 1];
        if (c6 === 11) { smp[L[i * 4 + 2]] = { off: L[i * 4 + 3], len: L[i * 4 + 4 + 2], loop: L[i * 4 + 4 + 3] }; i++; continue; }
        V.at(L[i * 4]);
        if (c6 === 9) V.put(0xD9, 0, L[i * 4 + 2], L[i * 4 + 3]);
        else if (c6 === 10) V.put(0xF0, L[i * 4 + 2], L[i * 4 + 3] & 255, L[i * 4 + 3] >> 8, 0);
        else if (c6 === 13) V.put(0xF1, L[i * 4 + 2], L[i * 4 + 3] & 255, L[i * 4 + 3] >> 8, 0);   // S-DSP: troca de sample sem KEY ON
      }
      var spc = { blob: R.blob, smp: smp };
      if (kind === 'spc' && b.length >= 0x2E && b[0x23] === 0x1A) {   // ID666: título, jogo, autor
        info.title = info.title || str(b, 0x2E, 32); info.game = info.game || str(b, 0x4E, 32);
      }
      info.system = info.system || 'Super Nintendo';
    } else if (kind === 'mdx') {
      // Sharp X68000 (mdxmini no rg-rip2.js): 70 escrita no YM2151 · 71 PCM liga (canal, sample do PDX) · 72 desliga
      // · 73 taxa (índice) · 74 pan. O ADPCM vem da tabela do PDX (R.pdx) e vai num bloco só para o OKIM6258, tocado
      // em fluxo (0x93: deslocamento e tamanho), como nos VGM do X68000
      V.clock(0x30, 4000000);
      var pdx = R.pdx, usaT = {}, onde = {}, adp = [], TX = [3900, 5200, 7800, 10400, 15600], txC = [];
      for (i = 0; i < 16; i++) txC.push(4);
      var be = function (o) { return ((pdx[o] << 24) | (pdx[o + 1] << 16) | (pdx[o + 2] << 8) | pdx[o + 3]) >>> 0; };
      for (i = 0; i < n; i++) if (L[i * 4 + 1] === 71) usaT[L[i * 4 + 3]] = 1;
      if (pdx) Object.keys(usaT).forEach(function (k) {
        var o = (+k) * 8; if (o + 8 > pdx.length) return;
        var of = be(o), ln = be(o + 4); if (!ln || of + ln > pdx.length || ln >= 2 * 1024 * 1024) return;   // (PCM de 16 bits cru: fica de fora)
        onde[k] = { off: adp.length, len: ln }; for (var q = 0; q < ln; q++) adp.push(pdx[of + q]);
      });
      if (adp.length) {
        V.clock(0x90, 8000000);
        var sz = adp.length; V.b.push(0x67, 0x66, 0x04, sz & 255, (sz >> 8) & 255, (sz >> 16) & 255, (sz >>> 24) & 0x7F);
        for (i = 0; i < sz; i++) V.b.push(adp[i]);
        V.put(0x90, 0, 0x17, 0, 0); V.put(0x91, 0, 0x04, 1, 0);
      }
      var panO = -1;
      for (i = 0; i < n; i++) {
        var cm = L[i * 4 + 1], ma = L[i * 4 + 2], md = L[i * 4 + 3];
        if (cm < 70 || cm > 74) continue;
        V.at(L[i * 4]);
        if (cm === 70) V.put(0x54, ma, md);
        else if (cm === 73) txC[ma & 15] = md;
        else if (cm === 74 && adp.length) { var pv = md === 1 ? 1 : md === 2 ? 2 : md === 3 ? 0 : 3; if (pv !== panO) { panO = pv; V.put(0xB7, 0x02, pv); } }
        else if (cm === 71 && onde[md] && txC[ma & 15] < 5) {
          var tx = TX[txC[ma & 15]], w = onde[md], f2 = Math.round(tx / 2);
          V.put(0x92, 0, f2 & 255, (f2 >> 8) & 255, (f2 >> 16) & 255, f2 >>> 24);
          V.put(0x93, 0, w.off & 255, (w.off >> 8) & 255, (w.off >> 16) & 255, w.off >>> 24, 1, w.len & 255, (w.len >> 8) & 255, (w.len >> 16) & 255, w.len >>> 24);
        }
      }
      info.system = info.system || 'Sharp X68000';
    } else if (kind === 'psf' || kind === 'psf2' || kind === 'spu') {   // (SPU: o mesmo registro do PSF, do rg-rip2.js)
      // PSF2 (PS2): os dois núcleos do SPU2 com os registradores no formato do PS1 (rg-rip2.js); o núcleo 1 vai em
      // 0xF2 (escrita) e 0xF3 (voz liga), o SPU nº 2; os samples tocam a 48 kHz
      var psmp = [], p2 = kind === 'psf2';
      for (i = 0; i < n; i++) {
        var c7 = L[i * 4 + 1];
        if (c7 === 32) { psmp[L[i * 4 + 2]] = { off: L[i * 4 + 3], len: L[i * 4 + 4 + 2], loop: L[i * 4 + 4 + 3] }; i++; continue; }
        V.at(L[i * 4]);
        if (c7 === 30) { var ra = L[i * 4 + 2], rd = L[i * 4 + 3], n1 = p2 && ra >= 0x1000; ra &= 0xFFF; V.put(n1 ? 0xF2 : 0xE2, ra & 255, ra >> 8, rd & 255, rd >> 8); }
        else if (c7 === 31) { var vi = L[i * 4 + 3], vz = L[i * 4 + 2], v1 = p2 && vz >= 24; V.put(v1 ? 0xF3 : 0xE3, v1 ? vz - 24 : vz, vi & 255, vi >> 8, 0); }
      }
      var psx = { blob: R.blob, smp: psmp, hz: p2 ? 48000 : 44100, ps2: p2 };
      info.system = info.system || (p2 ? 'PlayStation 2' : 'PlayStation');
    } else if (kind === 'ssf') {
      // Saturn: escritas no SCSP, "slot liga com o sample n" e "slot desliga"; os samples (copiados da RAM no key on) vão à parte
      var ssmp = [];
      for (i = 0; i < n; i++) {
        var c9 = L[i * 4 + 1];
        if (c9 === 42) { var f43 = L[i * 4 + 4 + 3]; ssmp[L[i * 4 + 2]] = { off: L[i * 4 + 3], len: L[i * 4 + 4 + 2], loop: f43 & 0xFFFF, pcm8: (f43 >> 16) & 1, lp: (f43 >> 17) & 3 }; i++; continue; }
        V.at(L[i * 4]);
        if (c9 === 40) { var sa9 = L[i * 4 + 2], sd9 = L[i * 4 + 3]; V.put(0xEC, sa9 & 255, sa9 >> 8, sd9 & 255, sd9 >> 8); }
        else if (c9 === 41) { var si9 = L[i * 4 + 3]; V.put(0xED, L[i * 4 + 2], si9 & 255, si9 >> 8, 0); }
        else if (c9 === 44) V.put(0xEE, L[i * 4 + 2], 0, 0, 0);
      }
      var scsp = { blob: R.blob, smp: ssmp };
      info.system = info.system || 'Sega Saturn';
    } else if (kind === 'dsf') {
      // Dreamcast: escritas no AICA (rg-rip2.js), "canal liga com o sample n" e "canal desliga"; os samples vão à parte
      var dsmp = [];
      for (i = 0; i < n; i++) {
        var cd = L[i * 4 + 1];
        if (cd === 42) { var fd = L[i * 4 + 4 + 3]; dsmp[L[i * 4 + 2]] = { off: L[i * 4 + 3], len: L[i * 4 + 4 + 2], loop: fd & 0xFFFF, pcm8: (fd >> 16) & 1, lp: (fd >> 17) & 1 }; i++; continue; }
        V.at(L[i * 4]);
        if (cd === 40) { var da = L[i * 4 + 2], dd = L[i * 4 + 3]; V.put(0xF4, da & 255, da >> 8, dd & 255, dd >> 8); }
        else if (cd === 41) { var di = L[i * 4 + 3]; V.put(0xF5, L[i * 4 + 2], di & 255, di >> 8, 0); }
        else if (cd === 44) V.put(0xF6, L[i * 4 + 2], 0, 0, 0);
      }
      var aica = { blob: R.blob, smp: dsmp };
      info.system = info.system || 'Sega Dreamcast';
    } else if (kind === 'rgxopl') {
      // AdLib (AdPlug, no rg-extra.wasm): escritas no OPL3; a = banco<<8 | registrador
      V.clock(0x5C, R.chipClock || 14318180);
      for (i = 0; i < n; i++) { if (L[i * 4 + 1] !== 90) continue; var oa = L[i * 4 + 2]; V.at(L[i * 4]); V.put(oa >= 256 ? 0x5F : 0x5E, oa & 255, L[i * 4 + 3]); }
      info.system = info.system || 'AdLib (OPL3)';
    } else if (kind === 'rgxay') {
      // AY-3-8910 / YM2149 (YM, SNDH, PT3, VTX, PSG): a = chip<<8 | registrador; o 2º chip (TurboSound) vai no AY nº 2 do VGM
      var dois = false; for (i = 0; i < n; i++) if (L[i * 4 + 1] === 91 && L[i * 4 + 2] >= 256) { dois = true; break; }
      V.clock(0x74, R.chipClock || 1773400, dois ? 0x40000000 : 0); V.h[0x78] = R.chipType ? 0x10 : 0x00;
      for (i = 0; i < n; i++) { if (L[i * 4 + 1] !== 91) continue; var ya = L[i * 4 + 2]; V.at(L[i * 4]); V.put(0xA0, (ya & 15) | (ya >= 256 ? 0x80 : 0), L[i * 4 + 3]); }
      info.system = info.system || (R.chipType ? 'YM2149' : 'AY-3-8910');
    } else if (kind === 'rgxws') {
      // WonderSwan (WSR, in_wsr no rg-extra.wasm): 93 = porta do som (0x80-0x9F), 94 = byte da RAM das ondas
      V.clock(0xC0, 3072000);
      for (i = 0; i < n; i++) {
        var wc = L[i * 4 + 1]; if (wc !== 93 && wc !== 94) continue; V.at(L[i * 4]);
        if (wc === 93) { var wp = L[i * 4 + 2]; if (wp >= 0x80 && wp < 0xA0) V.put(0xBC, wp - 0x80, L[i * 4 + 3]); }
        else { var wm = L[i * 4 + 2] & 0x3FFF; V.put(0xC6, wm >> 8, wm & 255, L[i * 4 + 3]); }
      }
      info.system = info.system || 'WonderSwan';
    } else if (kind === 'rgxrg') {
      // RG: os formatos que o Tracker exporta (PRG do VIC-20/PET/Plus4, ROM do PV-1000, programa do Enterprise, ROM do
      // Supervision), tocados pelo motor rgx: 95-100 = escrita no chip → comando 0xFA chip reg valor do leitor
      var RGCK = { 95: 1, 96: 2, 97: 3, 98: 4, 99: 5, 100: 6 };
      for (i = 0; i < n; i++) { var rk = RGCK[L[i * 4 + 1]]; if (!rk) continue; V.at(L[i * 4]); V.put(0xFA, rk, L[i * 4 + 2] & 255, L[i * 4 + 3] & 255, 0); }
      var rgrom = b;   // a ROM do Supervision: as amostras que o DMA toca
      info.system = info.system || 'Registro Gamer';
    } else if (kind === 'rgxopna') {
      // PC-98 (PMD): escritas no YM2608; a = porta<<8 | registrador
      V.clock(0x48, R.chipClock || 7987200);
      for (i = 0; i < n; i++) { if (L[i * 4 + 1] !== 92) continue; var pa = L[i * 4 + 2]; V.at(L[i * 4]); V.put(pa >= 256 ? 0x57 : 0x56, pa & 255, L[i * 4 + 3]); }
      info.system = info.system || 'PC-98 (YM2608)';
    } else if (kind === 'qsf') {
      // Capcom QSound: o blob é a ROM de samples; cada escrita no chip vira o comando do VGM (0xC4 mm ll rr)
      V.clock(0xB4, 4000000);
      if (R.blob && R.blob.length) V.rom(0x8F, R.blob);
      for (i = 0; i < n; i++) { if (L[i * 4 + 1] !== 80) continue; var qd = L[i * 4 + 3]; V.at(L[i * 4]); V.put(0xC4, qd >> 8, qd, L[i * 4 + 2]); }
      info.system = info.system || 'Capcom QSound';
    } else if (kind === '2sf' || kind === 'ncsf') {
      // Nintendo DS: 16 canais; escritas nos registradores 0x400-0x4FF e "canal liga" com o sample copiado da RAM
      // no tamanho padrão (5 bytes): 0xE4 ss rr lo hi escrita (ss = 1/2 bytes, rr = registrador - 0x400) · 0xE6 parâmetros (32 bits)
      // 0xE7 início do loop · 0xE8 tamanho · 0xE9 timer · 0xE5 cc il ih 00 canal liga com o sample n (usa os 4 anteriores)
      var nsmp = [];
      for (i = 0; i < n; i++) {
        var c8 = L[i * 4 + 1];
        if (c8 === 50) { nsmp[L[i * 4 + 2]] = { off: L[i * 4 + 3], len: L[i * 4 + 4 + 2] }; i++; continue; }
        if (c8 >= 42 && c8 <= 44) {
          V.at(L[i * 4]); var na = L[i * 4 + 2] - 0x400, nv = L[i * 4 + 3] >>> 0;
          if (c8 === 42) V.put(0xE4, 1, na, nv, 0);
          else { V.put(0xE4, 2, na, nv, nv >> 8); if (c8 === 44) V.put(0xE4, 2, na + 2, nv >> 16, nv >>> 24); }
          continue;
        }
        if (c8 === 45 && i + 2 < n) {
          V.at(L[i * 4]); var nid = L[i * 4 + 3], tmr = L[i * 4 + 4 + 2], pk = L[i * 4 + 4 + 3] >>> 0, lps = L[i * 4 + 8 + 2], lln = L[i * 4 + 8 + 3] >>> 0;
          V.put(0xE6, pk, pk >> 8, pk >> 16, pk >>> 24); V.put(0xE7, lps, lps >> 8, 0, 0); V.put(0xE8, lln, lln >> 8, lln >> 16, lln >>> 24); V.put(0xE9, tmr, tmr >> 8, 0, 0);
          if (nid < 0) nid = 0xFFFF;
          V.put(0xE5, L[i * 4 + 2], nid, nid >> 8, 0);
          i += 2;
        }
      }
      var nds = { blob: R.blob, smp: nsmp };
      info.system = info.system || 'Nintendo DS';
    } else if (kind === 'paula') {
      // formatos raros do Amiga (rg-raros.wasm: nuade e TFMX): o que cada voz da Paula tocou, em comandos próprios:
      // 0xEA v0 v1 v2 v3 (valor) · 0xEF cc op il ih: op 1 = taxa (Hz x 256) · 3 = volume (0-65535) · 4 = liga com a amostra n · 5 = cala
      var asmp = []; for (i = 0; i + 3 < R.tab.length; i += 4) asmp.push({ off: R.tab[i], len: R.tab[i + 1], ls: R.tab[i + 2], le: R.tab[i + 3] });
      var CKP = {}, LGP = {}, ligaP = function (c, off, hz) { if (!LGP[c]) { LGP[c] = 1; V.clock(off, CKP[c] || hz); if (c === 112) { V.h[0x28] = CKP[115] ? 3 : 9; V.h[0x2A] = CKP[115] ? 15 : 16; } } };
      for (i = 0; i < n; i++) {
        if (R.loopAt >= 0 && V.lp == null && L[i * 4] >= R.loopAt - 1e-4) { V.at(R.loopAt); V.laco(); }
        var cP = L[i * 4 + 1], vP = L[i * 4 + 2], xP = L[i * 4 + 3] >>> 0;
        V.at(L[i * 4]);
        if (cP >= 109) {   // formatos com chip de som (FMP, Euphony, SGC, TFMX do Atari ST...): 109 = relógio; os outros, escritas no chip
          if (cP === 109) CKP[vP] = xP;
          else if (cP === 110) { ligaP(110, 0x48, 7987200); V.put(vP >= 256 ? 0x57 : 0x56, vP & 255, xP & 255); }
          else if (cP === 111) { ligaP(111, 0x2C, 8000000); V.put(vP >= 256 ? 0x53 : 0x52, vP & 255, xP & 255); }
          else if (cP === 112) { ligaP(112, 0x0C, 3579545); V.put(vP ? 0x4F : 0x50, xP & 255); }
          else if (cP === 113) { ligaP(113, 0x10, 3579545); V.put(0x51, vP & 255, xP & 255); }
          else if (cP === 114) { ligaP(114, 0x74, 2000000); V.h[0x78] = 0x10; V.put(0xA0, vP & 15, xP & 255); }
          continue;
        }
        if (cP === 99) { V.put(0xEF, vP, 6, xP, 0); continue; }
        if (cP === 95 || cP === 96) { V.put(0xEA, xP, xP >> 8, xP >> 16, xP >>> 24); V.put(0xEF, vP, cP === 95 ? 1 : 3, 0, 0); }
        else if (cP === 97) V.put(0xEF, vP, 4, xP, xP >> 8);
        else if (cP === 98) V.put(0xEF, vP, 5, 0, 0);
      }
      if (R.seconds > 0) V.at(R.seconds);
      // passo da música: quase sempre 50 Hz (o quadro do Amiga); com o relógio próprio (CIA) fica a grade de costume
      var c50 = 0, cT = 0; for (i = 0; i < n; i++) if (L[i * 4 + 1] === 97 || L[i * 4 + 1] === 96) { var f50 = L[i * 4] * 50; cT++; if (Math.abs(f50 - Math.round(f50)) < 0.12) c50++; }
      if (cT && c50 / cT > 0.8) V.hz = 50;
      var paula = { blob: R.blob, smp: asmp, oito: false, chip: R.chipPcm | 0 };
      for (i = 0; i < n; i++) if (L[i * 4 + 1] === 97 && L[i * 4 + 2] > 3) { paula.oito = true; break; }
    } else if (kind === 'gsf') {
      // Game Boy Advance: os 4 canais "de Game Boy" viram o Game Boy do VGM; os canais de sample do driver MP2K vêm em comandos próprios:
      // 0xEA v0 v1 v2 v3 (valor) · 0xEB cc op il ih: op 1 = frequência (Hz) · 2 = nota · 3 = estado/volume · 4 = liga com o sample n · 5 = cala
      var GBM = { 0x60: 0, 0x62: 1, 0x63: 2, 0x64: 3, 0x65: 4, 0x68: 6, 0x69: 7, 0x6C: 8, 0x6D: 9, 0x70: 0x0A, 0x72: 0x0B, 0x73: 0x0C, 0x74: 0x0D, 0x75: 0x0E, 0x78: 0x10, 0x79: 0x11, 0x7C: 0x12, 0x7D: 0x13, 0x80: 0x14, 0x81: 0x15, 0x84: 0x16 };
      var gsmp = [], gbOn = false, bank = [new Uint8Array(16), new Uint8Array(16)], play = 0, sent = null, pcmF = 0, gsLast = null;
      for (i = 0; i < n; i++) if (L[i * 4 + 1] === 60 || L[i * 4 + 1] === 61) { gbOn = true; break; }
      if (gbOn) V.clock(0x80, 4194304);
      var gbW = function (a, d) {
        if (a >= 0x90 && a <= 0x9F) { bank[play ^ 1][a - 0x90] = d; return; }   // escrita vai ao banco que não está tocando
        var r = GBM[a]; if (r == null) return;
        if (a === 0x70) { play = (d >> 6) & 1; d &= 0x80; }
        if (a === 0x70 || (a === 0x75 && (d & 0x80))) {   // onda que vai tocar → RAM de onda do Game Boy
          var w = bank[play], same = sent && sent.every(function (x, k) { return x === w[k]; });
          if (!same) { for (var k = 0; k < 16; k++) V.put(0xB3, 0x20 + k, w[k]); sent = Array.prototype.slice.call(w); }
        }
        V.put(0xB3, r, d);
      };
      var gv = function (v) { v >>>= 0; V.put(0xEA, v, v >> 8, v >> 16, v >>> 24); };
      for (i = 0; i < n; i++) {
        var c9 = L[i * 4 + 1], a9 = L[i * 4 + 2], d9 = L[i * 4 + 3];
        if (c9 === 70) { gsLast = { off: d9, len: L[i * 4 + 4 + 2] }; gsmp[a9] = gsLast; i++; continue; }
        if (c9 === 72) { if (gsLast) { gsLast.freq = a9 >>> 0; gsLast.ls = (d9 >>> 0) & 0x7FFFFFFF; gsLast.loop = (d9 >>> 0) >= 0x80000000; } continue; }
        if (c9 === 73) { if (gsLast) { gsLast.size = a9 >>> 0; gsLast.type = d9; } continue; }
        if (c9 === 69) { pcmF = a9; continue; }
        V.at(L[i * 4]);
        if (c9 === 60) gbW(a9, d9);
        else if (c9 === 61) { if (a9 !== 0x82) { gbW(a9, d9 & 255); gbW(a9 + 1, (d9 >> 8) & 255); } }
        else if (c9 === 63) { gv(d9); V.put(0xEB, a9, 1, 0, 0); }
        else if (c9 === 64) { gv(d9); V.put(0xEB, a9, 2, 0, 0); }
        else if (c9 === 62) { gv(d9); V.put(0xEB, a9, 3, 0, 0); }
        else if (c9 === 65) { var gid = d9 < 0 ? 0xFFFF : d9; V.put(0xEB, a9, 4, gid, gid >> 8); }
        else if (c9 === 66) V.put(0xEB, a9, 5, 0, 0);
      }
      var gba = { blob: R.blob, smp: gsmp, pcm: pcmF };
      info.system = info.system || 'Game Boy Advance';
    } else if (kind === 'sid') {
      for (i = 0; i < n; i++) { if (L[i * 4 + 1] !== 20) continue; V.at(L[i * 4]); V.put(0xDA, L[i * 4 + 2] >> 5, L[i * 4 + 2] & 31, L[i * 4 + 3]); }
      info.system = 'Commodore 64 (SID ' + (R.info.model || '6581') + ')';
    } else if (kind === 'ay') {
      V.clock(0x74, 1773400);
      for (i = 0; i < n; i++) { if (L[i * 4 + 1] !== 8) continue; V.at(L[i * 4]); V.put(0xA0, L[i * 4 + 2] & 15, L[i * 4 + 3]); }
      info.system = info.system || 'ZX Spectrum';
    }
    V.at(R.seconds || (n ? L[(n - 1) * 4] : 0));
    return { vgm: V.out(), info: info, rename: typeof rename !== 'undefined' ? rename : null, spc: typeof spc !== 'undefined' ? spc : null, psx: typeof psx !== 'undefined' ? psx : null, scsp: typeof scsp !== 'undefined' ? scsp : null, aica: typeof aica !== 'undefined' ? aica : null, nds: typeof nds !== 'undefined' ? nds : null, gba: typeof gba !== 'undefined' ? gba : null, paula: typeof paula !== 'undefined' ? paula : null, rgrom: typeof rgrom !== 'undefined' ? rgrom : null };
  }

  // ═════════════ formatos que vêm pelo rg-extra.wasm (motor rgx; só na versão do site) ═════════════
  // módulos que o libxmp abre (MED, MTM, 669, OKT, STM, ULT, FAR...), Organya, PxTone e os de sintetizador próprio
  // (HVL/AHX, klystrack). M = o módulo do rg-extra.js já carregado.
  var EXT_XMPMOD = /^(med|mmd0|mmd1|mmd2|mmd3|mtm|669|okt|okta|stm|stx|stp|ult|far|dbm|digi|psm|amf|ams|dsm|gdm|mdl|ptm|umx|mt2|ice|st26|wow|j2b|plm|c67|sfx|mms|m15|nst|emod|rtm|abk|fnk|liq|mgt|coco)$/i;
  function extDe(name) { return String(name || '').toLowerCase().replace(/^.*\./, ''); }
  function rgxStr(M, txt) { var n = M.lengthBytesUTF8(txt) + 1, p = M._malloc(n); M.stringToUTF8(txt, p, n); return p; }
  // efeito do libxmp → letra do Impulse Tracker (os de 0x00 a 0x21 são os do MOD/XM)
  function xmpFx(cell, t, p) {
    if (!t && !p) return;
    if (t <= 0x0F || t === 0x14 || t === 0x1B || t === 0x21) { modFx(cell, t, p, true); return; }
    var hi = p >> 4, lo = p & 15;
    switch (t) {
      case 0xA3: case 0xA2: if (p) { cell.fx = 'A'; cell.p = p; } break;            // S3M/ICE: velocidade
      case 0xAB: case 0x87: if (p >= 0x20) { cell.fx = 'T'; cell.p = p; } break;     // BPM
      case 0x7E: if (p) { cell.fx = p < 0x20 ? 'A' : 'T'; cell.p = p; } break;
      case 0x8E: cell.fx = 'C'; cell.p = p; break;                                     // quebra (hexadecimal)
      case 0xA4: cell.fx = 'D'; cell.p = p; break;
      case 0xA0: cell.fx = 'D'; cell.p = (p & 15) << 4; break;
      case 0xA1: cell.fx = 'D'; cell.p = p & 15; break;
      case 0xAD: cell.fx = 'D'; cell.p = ((p & 15) << 4) | 0xF; break;              // MED: volume fino
      case 0xAE: cell.fx = 'D'; cell.p = 0xF0 | (p & 15); break;
      case 0xAF: cell.fx = 'F'; cell.p = 0xF0 | (p & 15); break;                     // MED: porta fina
      case 0xB0: cell.fx = 'E'; cell.p = 0xF0 | (p & 15); break;
      case 0xB3: cell.fx = 'S'; cell.p = 0xE0 | Math.min(15, p); break;              // atraso do padrão
      case 0xB4: cell.fx = 'J'; cell.p = p; break;
      case 0xAC: cell.fx = 'U'; cell.p = p; break;
      case 0x60: cell.fx = 'F'; cell.p = p; break;                                    // 669
      case 0x61: cell.fx = 'E'; cell.p = p; break;
      case 0x62: cell.fx = 'G'; cell.p = p; break;
      case 0x64: cell.fx = 'H'; cell.p = p; break;
      case 0x70: case 0x71: case 0x72: if (p) { cell.fx = 'J'; cell.p = p; } break;  // OKT: arpejos
      case 0x8F: case 0x8D: break;
    }
  }
  function parseXmpMod(M, b, name) {
    var pd = M._malloc(b.length); M.HEAPU8.set(b, pd);
    var ok = M._rgx_xmp_load(pd, b.length); M._free(pd);
    if (ok) return null;
    var J = JSON.parse(M.UTF8ToString(M._rgx_xmp_json()));
    var ext = extDe(name).toUpperCase(), chip = ext || 'MOD', B = new Builder(ext || 'MOD'), nch = J.chn;
    var pats = J.pats.map(function (P) {
      var rows = P[0], data = [];
      for (var r = 0; r < rows; r++) {
        var rowc = [];
        for (var c = 0; c < nch; c++) {
          var tr = J.trks[P[1 + c]], o = r * 7, cell = {};
          if (tr && o + 6 < tr.length) {
            var nt = tr[o], ins = tr[o + 1], vol = tr[o + 2];
            if (nt === 0x81 || nt === 0x83) cell.n = 255; else if (nt === 0x82) cell.n = 254; else if (nt > 0 && nt < 0x80) cell.n = nt - 1;
            if (ins) cell.i = ins;
            if (vol) cell.v = Math.min(64, vol - 1);
            xmpFx(cell, tr[o + 5], tr[o + 6]); xmpFx(cell, tr[o + 3], tr[o + 4]);
          }
          rowc.push(cell);
        }
        data.push(rowc);
      }
      return { rows: rows, data: data };
    });
    var cache = {};
    function amostra(sid) {
      if (cache[sid] !== undefined) return cache[sid];
      var sm = J.smp[sid], ptr = M._rgx_xmp_sample(sid);
      if (!sm || !ptr || sm.len < 2) return (cache[sid] = null);
      var w16 = sm.flg & 1, d = new Float32Array(sm.len), k;
      if (w16) { var h = new Int16Array(M.HEAPU8.buffer.slice(ptr, ptr + sm.len * 2)); for (k = 0; k < sm.len; k++) d[k] = h[k] / 32768; }
      else { var h8 = M.HEAP8; for (k = 0; k < sm.len; k++) d[k] = h8[ptr + k] / 128; }
      var lp = -1;
      if ((sm.flg & 2) && sm.lpe > sm.lps + 1 && sm.lpe <= sm.len) {
        if (sm.flg & 4) { var u = unrollPingPong(d, sm.lps, sm.lpe); d = u.data; lp = u.loop; } else { d = d.subarray(0, sm.lpe); lp = sm.lps; }
      }
      return (cache[sid] = { d: d, loop: lp, name: sm.name });
    }
    var S = { fmt: ext.toLowerCase(), chip: chip, nch: nch, orders: J.ord, pats: pats, speed: J.spd || 6, tempo: J.bpm || 125, linear: !!J.linear,
      pan: J.pan.map(function (x) { return Math.round(x * 127 / 255); }),
      smp: function (ins, n) {
        var I = J.ins[(ins || 0) - 1]; if (!I || !I.sub.length) return null;
        var key = n == null ? 60 : Math.max(0, Math.min(120, Math.round(n))), mi = I.map[key * 2], mx = I.map[key * 2 + 1] || 0;
        if (mi == null || mi === 0xFF || mi >= I.sub.length) mi = 0;
        var sub = I.sub[mi], sid = sub[4], a = amostra(sid); if (!a) return null;
        var base = 60 - sub[2] - sub[3] / 128;
        var tb = pcmTimbre(B, chip, 'i' + ins + 's' + sid, a.d, 8363, a.loop, base, a.name || I.name || ('Instrumento ' + ins), null, n != null ? n : 0);
        return { tb: tb, sm: { refRate: 8363, len: a.d.length, loop: a.loop }, base: base, vol: sub[0], pan: sub[1] >= 0 ? Math.round(sub[1] * 127 / 255) : null, rel: mx };
      } };
    var r = runTracker(S, B);
    fixChans(B);
    return B.finish({ title: J.title, system: J.type }, [chip + ' · ' + nch + ' ch'], r.total, r.loopAt);
  }

  // notas soltas (Organya, PxTone, HVL, klystrack) → resultado do Studio
  function notaOn(B, chip, ch, lbl, at, n, v, pan, tb) {
    B.chan(ch, chip, lbl, 'psg');
    B.REC.push({ c: ch, t: Math.round(at), k: 'on', n: n, v: Math.max(0, Math.min(1, v)), pan: pan == null ? 64 : pan, tb: tb });
  }
  function notaOff(B, ch, at) { B.REC.push({ c: ch, t: Math.round(at), k: 'off' }); }
  function i32(b, o) { return u32(b, o) | 0; }

  // Organya (Cave Story): 8 trilhas de melodia (ondas de 256 pontos do banco) e 8 de bateria (amostras do banco)
  function parseOrg(M, b) {
    if (b.length < 114 || tag(b, 0, 5) !== 'Org-0') return null;
    var wdb = M.HEAPU8.slice(M._rgx_wdb(), M._rgx_wdb() + M._rgx_wdb_len());
    var wait = u16(b, 6), ls = i32(b, 10), le = i32(b, 14), o = 18, tr = [], i, k;
    for (i = 0; i < 16; i++, o += 6) tr.push({ freq: u16(b, o), wave: b[o + 2], pipi: b[o + 3], n: u16(b, o + 4) });
    var drums = [], dp = 100 * 256;
    while (dp + 4 <= wdb.length && drums.length < 64) { var dl = u32(wdb, dp); dp += 4; drums.push({ off: dp, len: dl }); dp += dl; }
    var B = new Builder('ORG'), chip = 'Organya', tbs = {}, tick = wait / 1000 * SR, total = Math.max(1, le) * tick;
    function timbre(t, isDrum) {
      var key = (isDrum ? 'd' : 'w') + t.wave;
      if (tbs[key]) return tbs[key];
      var d, rate, base = 60, loop;
      if (!isDrum) { d = new Float32Array(256); for (k = 0; k < 256; k++) d[k] = s8(wdb[t.wave * 256 + k]) / 128; rate = 256 * 261.6256; loop = 0; }
      else {
        var dr = drums[t.wave]; if (!dr || !dr.len) return null;
        d = new Float32Array(dr.len); for (k = 0; k < dr.len; k++) d[k] = (wdb[dr.off + k] - 128) / 128; rate = 22050; loop = -1;
      }
      return (tbs[key] = { tb: pcmTimbre(B, chip, key, d, rate, loop, base, (isDrum ? 'Bateria ' : 'Onda ') + t.wave, null, 60), len: d.length, rate: rate });
    }
    for (i = 0; i < 16; i++) {
      var t = tr[i], n = t.n, pos = [], keys = [], lens = [], vols = [], pans = [], isDrum = i >= 8;
      for (k = 0; k < n; k++) pos.push(i32(b, o + k * 4)); o += n * 4;
      for (k = 0; k < n; k++) keys.push(b[o + k]); o += n;
      for (k = 0; k < n; k++) lens.push(b[o + k]); o += n;
      for (k = 0; k < n; k++) vols.push(b[o + k]); o += n;
      for (k = 0; k < n; k++) pans.push(b[o + k]); o += n;
      if (!n) continue;
      var ch = chip + ' · ' + (isDrum ? 'Bateria ' + (i - 7) : 'Melodia ' + (i + 1)), lbl = isDrum ? 'Bateria ' + (i - 7) : 'Melodia ' + (i + 1);
      var T = timbre(t, isDrum); if (!T) continue;
      var vol = 200, pan = 6, fimAt = -1, tocando = false;
      for (k = 0; k < n; k++) {
        var at = pos[k] * tick;
        if (vols[k] !== 255) vol = vols[k];
        if (pans[k] !== 255) pan = pans[k];
        if (tocando && fimAt <= at) { notaOff(B, ch, fimAt); tocando = false; }
        var g = Math.pow(10, (vol - 255) * 8 / 2000);
        if (keys[k] !== 255) {
          if (tocando) notaOff(B, ch, at);
          var nn = isDrum ? 60 + 12 * Math.log((keys[k] * 800 + 100) / 22050) / Math.LN2 : keys[k] + 24;
          notaOn(B, chip, ch, lbl, at, nn, g, Math.round(Math.max(0, Math.min(12, pan)) / 12 * 127), T.tb);
          tocando = true;
          fimAt = isDrum ? at + T.len / ((keys[k] * 800 + 100) || 1) * SR : at + Math.max(1, lens[k]) * tick;
        } else if (tocando) B.REC.push({ c: ch, t: Math.round(at), k: 'vol', v: g });
      }
      if (tocando) notaOff(B, ch, Math.min(fimAt, total));
    }
    fixChans(B);
    return B.finish({ title: '', system: 'Organya (Cave Story)' }, [chip + ' · 16 ch'], total, ls >= 0 && ls < le ? ls * tick : -1);
  }

  // PxTone: os eventos do arquivo (notas, alturas, volumes) e as vozes já prontas pelo libpxtone
  function parsePxt(M, b, name) {
    var nm = rgxStr(M, name || 'musica.ptcop'), pd = M._malloc(b.length); M.HEAPU8.set(b, pd);
    var r = M._rgx_open(nm, pd, b.length, 44100); M._free(nm); M._free(pd);
    if (r) return null;
    var J = JSON.parse(M.UTF8ToString(M._rgx_pxt_json()));
    var B = new Builder('PTCOP'), chip = 'PxTone', tbs = [], k;
    var clk = function (c) { return c / Math.max(1, J.beatClock) * 60 / Math.max(1, J.tempo) * SR; };
    J.woices.forEach(function (w, i) {
      var p = M._rgx_pxt_voice(i); if (!p || w.len < 2) return;
      var h = new Int16Array(M.HEAPU8.buffer.slice(p, p + w.len * 4)), d = new Float32Array(w.len);
      for (k = 0; k < w.len; k++) d[k] = (h[2 * k] + h[2 * k + 1]) / 65536;
      var onda = w.type === 0 || w.type === 1, loop = onda || (w.flags & 1) ? 0 : -1;
      var base = w.key / 256 - 24 - 12 * Math.log(Math.max(0.01, w.tuning || 1)) / Math.LN2;
      tbs[i] = { tb: pcmTimbre(B, chip, 'w' + i, d, 44100, loop, base, w.name || ('Voz ' + (i + 1)), null, 60), base: base };
    });
    var U = J.units.map(function () { return { key: 0x6000, vel: 104, vol: 104, pan: 64, voz: 0, fim: -1 }; });
    var E = J.events, total = 0;
    for (k = 0; k + 3 < E.length; k += 4) {
      var c = E[k], u = E[k + 1], kind = E[k + 2], v = E[k + 3], st = U[u]; if (!st) continue;
      var at = clk(c), ch = chip + ' · ' + (J.units[u] || ('Unidade ' + (u + 1))), lbl = J.units[u] || ('Unidade ' + (u + 1));
      if (st.fim >= 0 && st.fim <= at) { notaOff(B, ch, st.fim); st.fim = -1; }
      if (kind === 1) {   // nota (valor = duração em clocks)
        var T = tbs[st.voz]; if (!T) continue;
        if (st.fim >= 0) notaOff(B, ch, at);
        notaOn(B, chip, ch, lbl, at, st.key / 256 - 24, st.vel / 128 * st.vol / 128, Math.round(st.pan * 127 / 128), T.tb);
        st.fim = clk(c + v); total = Math.max(total, st.fim);
      } else if (kind === 2) { st.key = v; if (st.fim > at) B.REC.push({ c: ch, t: Math.round(at), k: 'pitch', n: v / 256 - 24 }); }
      else if (kind === 3) st.pan = v;
      else if (kind === 4) st.vel = v;
      else if (kind === 5) { st.vol = v; if (st.fim > at) B.REC.push({ c: ch, t: Math.round(at), k: 'vol', v: st.vel / 128 * v / 128 }); }
      else if (kind === 12) st.voz = v;
    }
    U.forEach(function (st, u) { if (st.fim >= 0) notaOff(B, chip + ' · ' + (J.units[u] || ('Unidade ' + (u + 1))), st.fim); });
    var meas = J.beatNum * J.beatClock, fimC = (J.lastMeas || J.measNum) * meas;
    if (fimC > 0) total = clk(fimC);
    fixChans(B);
    return B.finish({ title: M.UTF8ToString(M._rgx_str(0)), system: 'PxTone Collage' }, [chip + ' · ' + J.units.length + ' ch'], total, J.repeatMeas > 0 ? clk(J.repeatMeas * meas) : -1);
  }

  // HVL/AHX e klystrack: o tocador conta as notas; cada instrumento vira a amostra da 1ª vez que tocou (o canal tocando
  // sozinho, até a nota seguinte, no máximo 2 s) — o timbre é o de verdade, mas fica "parado" nas outras notas
  function parseSynth(M, b, name) {
    var nm = rgxStr(M, name || 'musica'), pd = M._malloc(b.length); M.HEAPU8.set(b, pd);
    var r = M._rgx_open(nm, pd, b.length, 44100); M._free(nm); M._free(pd);
    if (r) return null;
    var ip = M._rgx_info(0) >> 3, h = M.HEAPF64, dur = h[ip + 3] > 0 ? h[ip + 1] + h[ip + 2] : h[ip];
    var secs = Math.min(300, dur > 0 ? dur / 1000 : 180), cnt = M._rgx_notes(0, secs);
    var L = new Float64Array(M.HEAPF64.buffer, M._rgx_notes_log(), cnt * 4).slice();
    var kt = /\.kt$/i.test(name || ''), nov = (/\.(xrns|bbsong|psy)$/i.exec(name || '') || [])[1], pk8 = !!nov || /\.(ptk|ntk)$/i.test(name || ''), chip = nov ? { xrns: 'Renoise', bbsong: 'Beeper', psy: 'Psycle' }[nov.toLowerCase()] : pk8 ? 'ProTrekkr' : kt ? 'klystrack' : 'HivelyTracker', B = new Builder(nov ? nov.toUpperCase() : pk8 ? 'PTK' : kt ? 'KT' : 'HVL'), off = pk8 ? 12 : kt ? 12 : 23, solta = [];
    var notas = [], ult = {}, k;
    for (k = 0; k < cnt; k++) {
      if (pk8 && L[k * 4 + 2] < 0) { solta.push({ t: L[k * 4], ch: L[k * 4 + 1] }); continue; }
      var ch = L[k * 4 + 1], ins = nov ? L[k * 4 + 3] : pk8 ? (L[k * 4 + 3] < 128 || L[k * 4 + 3] > 511 ? L[k * 4 + 3] : ult[ch] || 0) : L[k * 4 + 3] || ult[ch] || 0; ult[ch] = ins;
      notas.push({ t: L[k * 4], ch: ch, n: L[k * 4 + 2] + off, ins: ins });
    }
    // o fim de cada nota: a próxima do mesmo canal
    var porCanal = {};
    notas.forEach(function (x) { (porCanal[x.ch] = porCanal[x.ch] || []).push(x); });
    Object.keys(porCanal).forEach(function (c) { var l = porCanal[c]; for (var i = 0; i < l.length; i++) l[i].fim = i + 1 < l.length ? l[i + 1].t : secs; });
    solta.forEach(function (s) { var l = porCanal[s.ch] || []; for (var i = l.length - 1; i >= 0; i--) if (l[i].t <= s.t + 1e-6) { if (s.t < l[i].fim && s.t > l[i].t) l[i].fim = s.t; break; } });
    // primeira vez de cada instrumento
    var prim = {};
    // (ProTrekkr: canal = canal * 8 + subcanal; melhor a vez em que a nota soa sozinha no canal, e mais comprida)
    if (pk8) notas.forEach(function (x, i) { x.so = true; for (var j = i - 1; j >= 0 && j > i - 40; j--) { var y = notas[j]; if (y.ch !== x.ch && y.ch >> 3 === x.ch >> 3 && y.fim > x.t + 0.01) { x.so = false; y.so = false; } } });
    if (pk8) notas.forEach(function (x) { var p = prim[x.ins], q = function (z) { return (z.so ? 10 : 0) + Math.min(3, z.fim - z.t) - z.t / 200; }; if (!p || q(x) > q(p)) prim[x.ins] = x; }); else
    notas.forEach(function (x) { if (!prim[x.ins]) prim[x.ins] = x; });
    var pedidos = {};
    Object.keys(prim).forEach(function (ins) { var x = prim[ins]; var cq = pk8 ? x.ch >> 3 : x.ch; (pedidos[cq] = pedidos[cq] || []).push(x); });
    var tbs = {};
    Object.keys(pedidos).forEach(function (c) {
      var l = pedidos[c].sort(function (a, z) { return a.t - z.t; }), segs = [], tot = 0;
      l.forEach(function (x) { var a = x.t, z = Math.min(x.fim, x.t + (pk8 ? 6 : 2)); if (z - a < 0.05) z = a + 0.05; if (pk8 && segs.length && a < segs[segs.length - 1]) segs[segs.length - 1] = a, l[l.indexOf(x) - 1].ns = Math.round((a - segs[segs.length - 2]) * 44100); segs.push(a, z); x.ns = Math.round((z - a) * 44100); tot += x.ns + 2; });
      var sp = M._malloc(segs.length * 8), op = M._malloc(tot * 4);
      M.HEAPF64.set(segs, sp >> 3);
      M._rgx_solo(0, +c, sp, l.length, op);
      var all = M.HEAPF32.slice(op >> 2, (op >> 2) + tot), pos = 0;
      M._free(sp); M._free(op);
      l.forEach(function (x) {
        var d = all.slice(pos, pos + x.ns); pos += x.ns;
        var pk = 0; for (var i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i]));
        if (pk > 0.0001) for (var j = 0; j < d.length; j++) d[j] /= pk;
        tbs[x.ins] = { tb: pcmTimbre(B, chip, 'i' + x.ins, d, 44100, -1, x.n, (nov === 'psy' || nov === 'bbsong' ? (M.UTF8ToString(M._rgx_voice_name(x.ch >> 3)) || 'Máquina') + (x.ins & 255 && x.ins > 15 ? ' ' + (x.ins & 255) : '') : x.ins > 511 ? 'TB-303 ' + ((x.ins >> 5 & 1) + 1) + ' \u00b7 sequ\u00eancia ' + ((x.ins & 31) + 1) : 'Instrumento ' + x.ins), null, x.n), pk: pk };
      });
    });
    notas.forEach(function (x) {
      var T = tbs[x.ins]; if (!T) return;
      var cn = 'Canal ' + (pk8 ? (x.ch >> 3) + 1 + (x.ch & 7 ? '.' + ((x.ch & 7) + 1) : '') : x.ch + 1), ch = chip + ' · ' + cn;
      notaOn(B, chip, ch, cn, x.t * SR, x.n, Math.min(1, T.pk * 1.5 + 0.2), 64, T.tb);
      notaOff(B, ch, x.fim * SR);
    });
    fixChans(B);
    return B.finish({ title: M.UTF8ToString(M._rgx_str(0)), system: M.UTF8ToString(M._rgx_str(2)) }, [chip + ' · ' + Object.keys(porCanal).length + ' ch'], Math.round(secs * SR), h[ip + 3] > 0 && dur > 0 ? Math.round(h[ip + 1] / 1000 * SR) : -1);
  }

  // entrada única: o arquivo e o rg-extra.js carregado
  function fromRgx(M, b, name) {
    var e = extDe(name);
    if (EXT_XMPMOD.test(e)) return parseXmpMod(M, b, name);
    if (e === 'org') return parseOrg(M, b);
    if (e === 'ptcop' || e === 'pttune') return parsePxt(M, b, name);
    if (/^(hvl|ahx|thx|kt|ptk|ntk|xrns|bbsong|psy)$/.test(e)) return parseSynth(M, b, name);
    return null;
  }

  function parse(b, opts) {
    var f = detect(b, opts && opts.name);
    if (f === 'mod') return parseMOD(b, false);
    if (f === 'mod15') return parseMOD(b, true);
    if (f === 's3m') return parseS3M(b);
    if (f === 'xm') return parseXM(b);
    if (f === 'it') return parseIT(b);
    if (f === 'mid') return parseMID(b, opts);
    return null;
  }
  return { detect: detect, parse: parse, fromRgx: fromRgx, EXT_XMPMOD: EXT_XMPMOD, s98toVGM: s98toVGM, gymToVGM: gymToVGM, droToVGM: droToVGM, parseSF2: parseSF2, ripKind: ripKind, ripToVGM: ripToVGM, psfInfo: psfInfo, psfLoad: psfLoad, psfSecs: psfSecs, psf2Files: psf2Files, psfCadeia: psfCadeia, mdxInfo: mdxInfo, musToPSID: musToPSID, musDetecta: musDetecta, ndsImage: ndsImage, gbaImage: gbaImage };
};

/*
 * Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Licença GPL 3 com termos adicionais de crédito (seção 7): veja ADDITIONAL-TERMS.md no repositório.
 * GPL 3 license with additional attribution terms (section 7): see ADDITIONAL-TERMS.md in the repository.
 */
// ===== Extrator de timbres de arquivos VGM =====
// Lê os registros dos chips e devolve os instrumentos que a música usa.
var RGVGM = (function () {
  'use strict';
  var FRAME = 735; // 1/60 s em amostras de 44100 Hz

  var Y08_B64 = 'iAgICACIFnaZuCI6hDyxVBCpmDKAM5qnSrRYvBUpipebRKyAEt4TG8BYyBEKohqgAJgLk56SCoi+FBuYCKFKwTDZM5gQiRcagik3DINQmiQagxAjGbNyihYQCpNwmSOZAiCRGAJBqyQYgZlK6CiamaEvqJ2QCMyjHcqCC9gIuQm8uAC+kBvKAJuKqJEPsz24MQulChGhSJIQUJEwIwk3OaJyiZIwgxyWKLkkjKExrakTnLqoC7+4m8qI27gZ/JIKuomruKvYCK26M52qgzrAQLkVOaJSiQJjiBMjA1ICVAARIyM1IAFEQYAkQKlFGYESgQIRIRkCYYoTOhASI4s3GJEkEIE0IAUyglMgFDMxNFIAQzITUiITUhFDETIyMiICExKJIhmBgQioCIuQG7qKm7mJyrmrypvKuavamay7m6yquqyrmqqquripupmpmqCKqQiKqQCZiYiYCJkAiYAImACIiICQgJCAgZkIiJkJABqoEJqICAqKiZmomKmZmamZqoqqm4qaqZq6mZqqmYmpmZiamIgJiQkICAkYGAASABERERISISEiIiIiIiIyMTIxMjIhMSEyIRIAgICAgICAgArcFAu6vAEP9S+HGckkG6ExmZAyMv6DSKipIxm8kQJB3oEoqAqxctojvAQZuCGKAym6FCELwEMIkVCTD4YakRghyycKoUKMqSEQCKuUKtoCi5EJmK6AqQIK6SG7FSC+kkIJqRE0CBIKJymhUhKOkiiSK9Ejv4EQmagKxDu5sABiz5IpkiuxHLJyqogRGIATngMYsGChKIgIBBCPlhmQAQnIUJGKAasDULqdk2i6gCLLQbySYLkalUrIIIgzrJI4gwmAFgkp0FSMoiiRiZNgzYUboUmQioA0DMkUGZigQKkh2TQKqRAjyyWqJZsTzRYJoIABGZCIIawzi9gnO7iBMYCvlwqCCqAhiYqiMo27hxkhybxFCZAJoSQa0BAIEakh6GCpFAzRMqsEDIGQKYObAY+XC4IYiLoGOcgjvAQJkggau3SMgRiBnYNBzYFAmpAQEpyhaNgznJEBEr4CCRKZmjYKsDCIoy0SvAM6Eb0IyGKAi9gjOPkSCJmRIZmFL7IwkIjZU6yCGZEgzJYpySSJgJkSCBiImSOrc8sznwQrsQgDG8khMvoz2wIzrrlUi6EgiZARiAmYI743jYEgqjS7Exi5QLEYg46ycryCMKmaJIsnDpEgkAiwMrkhsKxFmqFQqYAKJpsRuyNxyxIQuECppTnAMLIgqrp2HMFImIAYgaojnKIyrJpDnBKtgnK8AII50Tq4NZsQQPkiCsBRuYIYmKN50CCICQGZghE4/DMJyECpESmqlDrCSsCJUrwRCAm4cakIqGKNkhAAnpQ4uhOIkEriMLoCABnZYrsEC6NouSGInQQQjMhimaokGoCaFJsmjJIwuQmjcbsQGYI52wJEnxAH/3w8McbEu39/e4KKTV98PkTSs6AZG2yBKMShHEsYACqiCnwqAAGJmEiKPCgqWz46Gjs9SztKCCoaLEo7gpk8XSkrOQsjqxpMeaMBwSoKOKe5Eh8pCIKhCKlCqpWzkIEJ1BqAGwe4Eo5JgZLTkKEqAuGjmQKzlLOw9JiTkBPhgZk4kabTmZTBg7GSmEnEsqSj0BowulkC1KCkoooBALeoGCorHiPIGgA5oBiSTy1aEImBKotqAgmzjUgbgBk0+CkKeyoogQwCHikJEsKU4RiYAsSJkRogqQIbSI4giC0IWRsCo7GKHliAwraIkYgRoaPiAbAZEQn0iAmIGYkS8SoojCWZpJg5oQDQWKpZAQwAKwAIiWtpkAGQmBKz86CJAjsMUKlOaxkoCaIILyCIkooRxJPxGIgR8oCSqAKot7OjoIgaQOKRGYgYkYPBtZKpxpABwoGYA/AALCqSLIMfOikAuHCraRiJEA0SC4hKOptwqCgvKjobhYiLaikAkZEbfCkBiJAZKysAOaheIYmRCTpvKhgYi1CJKxlJiCn1iQgJEqoVsIKsOAA/gRCwSaKBOsiHkMSjmRmD4YTiopCAk7XEs6EKGJLEoJMMOhgBHiCxgowDtS6CGbIbG2tMGRKLWhEMOiwYPQgqXBgAiD0pgCoJAHoKEAtpmBCBPwAYGZG3miiKSJLzooiYh6GIgIGV0aMbHDkQoSoLekuAE8HRKyqFsqKTstOA0RgICLeYgT8BiAHiAJpZCBDDmYSppZGRkYC1lMABmAmEsIB6CBiQqGocOSq3mBkQKqEQvTkYLTk/ED8BCRkKOIxAs7STrSAr1IHDsDmgI9gEsZunGpIIpYiB4gG4AYHBx5CSgKGXoKKCuBgAnHiYgwsLMn0ZEKEZCQp4qBAbKSkaFC+IShsQEKt5DUkYoAIfGTorEYqIeYogSZtYCygYqTp9ACmIgj0aOLoVCapRi4M8ilgbtQG7UBmZJMohG6KHqLFooaaiqCmLJLTikooAGZO1tLGBsQOagqeQ1qCAGykBpOEYCiopkseogRmJMBDgMLgQDBp5G6eAoAALKBixhR4AIKkYGBwTvBWZLhIA4QALOyGQBskqSQoYINE8CACDyUGOGAgCoAmke5AZKhAqqHG6EEoOIrKyG4x4GrWTqRtJGSmjxoiqMg0bIgjCGLl5PwEQqYQcCSGwpwqZUAyBKItILgAImThbiBSpCBGqcsGzCYoFkfKBoQkC8pKZGkmAxZCQGAkSofKBmMaRoBGglLTygYsDgNKTqIhpoAO4iDK8l4CxOxqmANEBCzswmzE+khmK01wbQaCToq85TAGSqIE8DXiYABkKIC0pPBtIiJl6LSkqgoCoST4ZEZiCmjsoLyBMkCkZmnopKJiIM80ROsGkoMSCyFCYsiHAtpiCgJwjAPgwqBpoqIaaASoKl5HBGIkCg+ABiykw4pELGDscESiseICTkalJi4eQmT1agQihES8aIZsVorARwJFbmCSi8pKLahiBtbGITAAApMErGlkKAoAeAgizgJojuPKEqwFIkKeQCikJlZmgWSsAl7ApiSoD0LcbgQCmsZAJSMARAIoAW4OaGC88GBGpBBpPAZiBCQlKGLSiC1mQO0m8QGqIOgg+OoCTsOFaAKSz45ANOAmCxKGxTBgQkbIT6jSZiKaJkpHBILLChtKzgLIICYeRwBGJkCi5eRmkgtADDKOlsrIbKRPxtIGdOADEoYlZGoGkqRxqGQKxGkoLeImBHCopSqM+HEkaCCGuKEsZIIwQOqsmixhZmROiq3kvGBCygBtNWoCCmIGACaWQkQPC4oGoggnGo7EIWwgF0aKJKiiRpoiwSYAJCIgHuAWZgYgY4gDDGA0QMNCTigkQLxGQoSCbsXPIlJg7AQwwGfgSkLp4ChGYoHmKMCvCEQ0JegCCuQF6iSEJoQp8EIi1iAoraRoQoFsZGhAZGmwgkKWYGwppgtEYCRkqk9SaAUmiooLYIqqXqS04KraAkAo8gpS4IQ4qIrgATys6gaEpLGoT0aKYKAwB1QipMbOwp7ApG4eiobJKiRHD85gIA6CjxZCztbS4ApGR06TBG4IopNGUiigIA+CA1JCRoTs9AuShkokaS5WzkJlqCjChk6aphYuCELGjlPg4mjAai6eJAVsZGBHwGBw5GQwSHCp7OogrGCtcIJKNOIo6Wy46KxASu2pNGBCxgSqLeYABCglbLYSKCAKikYLoUJuFo7CjGwIY86KIq1PRtKMJCRjUCLAJWNGCiYEaGAW5wzDAlYDDiYkTiPKTDhgBkqW4KjmqM5qxEfWhoQpQuAPEoE4pEIjCGjkdKJiUDhAqPAItG0s7SRmpSC8pEIkCDBAJuXAbilCoK0mJaYiViZCSTBmCwQGAoCt6gRDCt5iIGSwDsaShDDt4iIWxoBs6SgiUgfGAAAxZCRiQppKMGnmSqACBLioTorCliIiJERmg84Kwg18qAaGUsAl4mKOmoJGAk5jBEhjJF6CgGiGAmdQwnQAQLwgcIQi0wyupUtKj0QkQiySS0YAZoCwSSaq2lbgIOisB87MLCXkYoqSgGAwgCKkWDAAbCCt7AQG5WRmLRaiADBpBHgAoqFoAwUmZIR0IhZmViZARkNEosqeZgQKsE4GypqkoHLEz0cFYqBSwt5GggonCKKGySdKUyBKAmYUI0wmisx4IIbkjtKtBrIcJosULKlqRIJqJeJsxiYApCrc8mEgdAAGwIC8pSomUHIgoKxCImnGaCEovGCsYAqhLeplIgKggHUCoEAioxYjCGIgqEvOC2CAKCaaYBLkRGMPhKaERwQPimjOptZiSoQL4IagQAsG3G5BbPIOT4BkaERHxkokZLCxBmZKQPxhLAAjSAbKqeAkBkaKYLzosAQCT4CgsKwES4YCzPToKUJjCoBGqMIeQwimIOMi1kLpwGgKU0IAagqawkRizABPxosGCsAAVC9MCqJErH0mIpoCICBulgLkGC5AhnUgYoBXJgisaQprEObxpAKApjDlZCAlJqWuBAJiwaD2BiBgZHRKAsjo/hZLQAAoZEvECmxlAuREC8hoIlArCgwu0pMAy2IaYkJWJo4PCkuGSgtkDCKmFkqKA4DCLs4eJkIOgCJKTPqtDieOAgy8Ao4DJIj8IgQszmqN7DClKGyGqcBsNSBqBiLE5PwhYoIEaGittEQqRARqYWgwDsYSjrVgqoYSxoFwrE6iVg+gQgbAAwpagkQAskDDygKg5IcEDrDl8KZEaABksOpOwKY8oApPzqQED4AgJHVihg6lrKjwhicIsS4pQgZioMgyOJAsagZKhTxg6CrQYLjmCGdPQKBsRmAeqKACItIkbHyIAs8kzqyu1SJiYpxDSwSPKk8aAoYgCieIJOLpAiSHYSRCNApDDmiSJCISlnBARnIgwPKGUWIwLaSmagRIri3mUsMGEwpklmRGik+SZgAoAELewMbo8IbPxGKAqIKMG6CihtAgLEUu3kKWYPRkCocSyGSjApZKxowoKCCtwxLMAvEs5EuOgAD8YKZTRGQkAoYOZmzWAxLFqGhwpOA4ZWhqCilkqLiCIqDo4PQCzKa1JEAwBAaOPhQkbiBCj0pA8XDkD0aAAKgsEp5CgEZCZg7Sx8YSIkBgY09KzoBohp7KzkpoiuSg4vYcqsRMNCjjJJMAZIw8BiMAqghgo8BgqKUs1uKOdGBtAAJpcOgkvOIo7OxFcGStKCAo9IE86GSoYTRs6EQ06PEuTgaprShgAw8OaWSobp6GBiIhYsrErg9SBCA8AIMLigAgcKQSxogEckQAMSbBD8pk5PwCBlMEJGmmQgJSqICqRsTl6ONEQioxaAbWYgCoLMpLxgZojiqO3CQMI0JSaCQGTt8KMOoOZBaALKZPlgIk4kIrXoRkbSJiSw6EJPwIMIsOyoQGfSgGj07AoPykgosKxCFqYE9LBAbKAPQPBiZaQkDoamjK2oo5KKIqEoootSQmIGDCdLCOxDJItOYLELhAaELlIGTm6NNotSBqmmIOaHTgE0BiQLBGT05oRCILxAaAqk9O0uIIvEaOzqDsJI5bIOz+TgqGQPyiB0ZMILRiRs7WYKiuEsVuKMRiAi345KwLBi2xJCRChCAEMIKEJTxgAAaBcG1sQkpArWj0YkRmYLTmJLTpILBG1mhlbKJCVmIkrQAiQ8woIpoCRsqAC8qG3iYGCkbEhqzLpBKKNEpGjo9KLOdGE4pAAKymj1KGRHVoIGRGZCBhJDxgQgvEAiS86AbPCgT8pCBChoTtdGSgLOIKRGb07eoASs+ALagGIpAgLCFmAgB1JiQCEmRorMuO0qTqZMeOqWDuIlcAYSgkw8qMcG0kA07KgGBGS07KRgOehkZgZIsLSGI07EKWRmAI+gAGQqhPxAtEIGUm0kbSZKgwywAWIC4AsgRALUakZBb8oIOGQgCgZCCaxoRiIKvASirMUG9TYEAiKF6CYKzopSKSZDkoSizGLThoRtYmRKYnCl5AKGRGRwdUIiSCRsRotGCnSOz46KpCCHEk7k7bITAKRk/KILSiBgsGJLWsZgoAYizk5yDpqCiLSCSwaaJLiiSoqMMKjtB0qCZMY8okoswGPGBGhk5DReiDDoqiIHSiloqILKSuHwYAKGQES8RCAChgIL0oCiRspXUwIgqEKOkspxsMJCYg5mIKlGjARvT8SiyjDiD8rO0ihgIpNOQGTovEZGQoCsosk0ksSyC4QtYkBCRwqA9SRmJkRK+QAAAHgpYmZMRjQt5gYChCUwpAYAJmHoJAqPAK4wXkaIAih0hwpA9EpmSxQs9EICTwQBLINK1mAkAEPOhgBoptbPYED0phZkIGStIsbQLK1CEsBCdGRi3oQs8OZSRoptaKrQIEZt7AgK9SIoZE8gjfTsYobMLP0oZEJEAPQg6mPEAGQGIAgK/EomSpB8BKqg4LRwQiJWQmDh7AqTRgJGbNLPzkZCQGJAx8AGgsQaKAYjGoJCJehgRsrTAO0qJJLPKGBlaiBEruSRbmT9IgKLSgAo6OKP0ixkrSoMIDTgNEZO8SBwSkNIBPItEwJAILCOw0wCxLwGyAKpoAKSkqAlLEuOxoQkxBMPQiCyRlqKzjRCBkqWoKxjSl4CYIKLBsZQbiMeSsRiIKR3CgRsBEYyWKhkZg7OrD0AcApOfiVkYiIkQOh4hiC0aLRgBkgg7HjgJFNGgOyCRjRGQmSpqC2sos4EELT0KggLBABsbSrW3mAEBqoPRggs48YAQAJ84lpiIGRCOEaCBGBHimgAQCQPnsYgsOhKixbgaWQgQALGhwsMsDzgC0qEALkwYlKCQED0pgqOYqJJrGyEsAKWhiY85KZmXkBtaGAgJCDoOKBKZOKCmofGALIARk7SpgXqA04oZEQoitMpoG6IUyAIdGSLAgwn5MqiQOLhwoNEpikk7tZGKEy6YQIigKhkUu0IIjwOhqIh7GSCghrg8ORwCt5CIqEoIlAG6E5mBfCohLNIImSJbAtOotYKqBMCDCuglmJGhDCGCxAHgGjioEsKSmpE1GtEomPGCw5AMEQPCpByKKRCmwQEojoMJGB2AEbDQcAqJIKKNLDAqqUgbSzGgsT+RahilkZAsGRiz0YO6SUgJmIHHkKAgP4kDlbGQLDkLtYagkCiZGIGmmKGRWgogCaa0mIo5K7az04AZiRPwkYIJCArHCRm1EJiJkUi5iDeaCZEwEZ4IMLsAwxlbXCijkggDnzsRCIXhiUoYihmBWqOdSEwKKiDIGGtaGxFBuxApLD4IgRqmkYgaOwAb8qMZPxAIkYGRHT4BAYsRgkmiukwLAxbBm0EqjqWBCLk4KImkEQw+pBqZw0oSp5ogGosyjMQZqzS7Mni4MrLwgosoAsMF4JEpsJIlsZihFZmaQyzRgIEIWztB6IKIoRCcB5gJE7gBAPAYCRGT2SKKg3mgo6ikWppACqCT1ZIOEImJBZEAmjw5OZK2kR0bGkkTyJg/AQkaGJWQWZk5TICAoJF7GDwZFAosKYw7ooIw+AULgZEJaYjAWYGSkrOwriAQ88OAgJgUpsCACImDgsWhsgGjmwCctbSQlxAMEOCDgMAhAOEIpIGZCSDaOYO3kZARDhgBkrEPICq4SaKbSAkgOIldADkKDHobCiAhi11AHACKKTqKDDIPOQANUIiaWAoIGCwgnRE8sDhJHhGxIIq4cYq1iJKIHJM6mALiCDuSA7nnoIgRgLiHmAiwASDolRG4GgOgGvESi6NZiIUsCDL6kRChkl0DCcCCGYgSrzKoC2KwiT6QKBjCEApqmUAY+AlJiTtAAIwBSYs7TBCRinAKPICjwZloPBmRlKhYDBkZmQKheVmYgSrjkIkoSwqHkJGQGyo48oK6JAgqBMqTmNgXCIoBpJLRomqJgIKQsSlrGyOhObYKCIsjTqGip5mBAEjByBBIyDGS+Bk5gQCDAq+gUIKomRo/oREQCMBIoqtRCpwj0bMgQKGglAH5IdKpEQMC8LaJmikoh4qSAo4pIamUsZIqHiIS+YKRiRCLB5GoI7saeKs5hbI8pCg/CQGJgItCCjwEPYgIGjmdmnGZAQBbGLAqS9I5OKmUsDwfg4CSsU0AOKKjm5l5CqUAGZUdEJGrUAi5MImBH5hSsIlomQKhJK2IUrDhAAAbGbaRqQQLgBCAosCRRL4oKIsXgKAcKTGc4gPIK0GyCMOymrhiPYgZpaSbAWoLAoGxOT5KKpCFqzEsHhEIgBDJIIibeIgRCaF6CwE5ngOTHSsoALLUmAAbAGCQw6aaAIsqFpK1qBkrohsX0QgAiIgjINsBocIZSpWLlaSqATqYB8ACCKBAwAgiqyrEtpoKaBmxk4ixeygSq7lCmiFbqXo7l5AbIC8ZAKKRGI5aCBGZGQKLMU0LWRmikLB6KzAZ0oQdCRkIIaqESaqSHjqUsZeImDo7laPYCCoqBsECCLk4sOM6mxaIoxrJS0izILtIGRHTPZMeGLOzASSdKOKRiKkgKqWRwyiAEj+4Mp2lkBgZLhGIodMJPxAAELOZKJoBFb4IIJE6q0FtiRKimEG8WYmDGYmRepIJLDGJ0gPYmUohxcKTmgswAMTEiSCpGFmgGCHxCZFcGgORodhbSQGipLAbKTvhKDyRgJIHjxCBmIOoOzqZN6CpaYAKg6MJLymz04kpLDuGspAQGyLwkZGAE7exChkDkPOAq1pImLaisSyJBAKp4iiBgJOsPoCVkIEpTQGiw4AKGD6Ag6CBCegx2SGSw5O1kE4YAIjSGBsrICmZGk1piZA4CYp5EJobKz4RKSsYEGmQojxLHyiRk6lILgiTgLpKWAgIw0uakjE7nBxxuJECAR46hLC0CRkBtfKhiCkQtKKMpAgFssE7CKqVpYiYKILjsxoZsBeiwBkZM/iDkQ8ZGLSAoS46gYKJKXmJkZoRG2iDsQ08OhKopJBPGRAoqJBPGYgBgS44GYgAGz8pkSKrWzkqoZULLDktAraJOZwCw+gCAIkw0qMY0CK5EICgMsPFK5oBK/OikBiMBqPApJGAs5K2kKhCoqHCrDjBlQCZGnjRgaKACglBAfIJCKEtAaWoEEvCMQ4JCQGBqmErHQSgiCkraaChKIw8WKiSC1kwsYAAnyiCpKCAWyqTtdKKSxABkZeqOzCpChxIC6UBPBwpoqeyiEwQk7TiCRoRireRC0CJoRK/CTqgFqAZOAuCpbEICJSluSFbKgLxmTuJWAHCGpAgugWhiYORtoAJGRnDk+GISzm3oIGAq1kQsoORmQClCsEQGriFIbg8SimqsDkBmTgQiSmmiYGTnBkoo4TgKxkMMYKwTD0pGQgYkT8YiTogCRwFshmZMGmhtImbeQiRgbEaSygZoIl5iRELgGoqApKyHC0RAaSinxmCkbMRCgoR1aKbKCqA8oIQmRgk0Qo7CJTDmgpKGJHigpo8MtGQFJAZsMIcKik3wqEJB18qt9flw7SzxNSgKzxefjkrPEs8OKO11cOoTCkaTn9/f0oRtJpbEef1oAiTm3qD1KhOf34i1MOk59BLAtSxCAo5kQDlmTxLGBxKKyiAg/Oyimw6KixcE/fjmBk8Kj5dKAk7htSYLUoZABoAkE47KRt7OoKgPzoZLFw7ILMLOObUoBtLTEw5k7EuOhiIK0mlw6GJPDs7SoGQTzqDsQooilsgttSxCRiTwYGKbEw5gZKyCRoE4ok7PCkqlalsTCCQHEoZLEoYkQo6GQHFoBxaGS1LPExMOhiBooiTw6PSkAk7A9KICRguOZKhHWw5kpgsTDoQo7PToCw6KZOyx8KIGjsqOxCBo8GC5MOaWztMKICBkKSbezoqGSoZOxDH05k7OxGhldKKbEspAJKhgbWyiILCmCoBiRLSkrXEw7TCiAkpAJKygdaxHFsgs5CU0oiAAbKJTjoBootbSzspPikZLUoBtKAaGILVw7KAiT1LKRtKA+O0s7KQiTm3s6GQCAgKB3J4cBLU/DwZKRiVmDGjLClbGBiIFKPRGeC4gMGDsREZEAoOIKSBMkgUgbORyDhKHRjooLwJiSuDmQEJLwtYgySVEhA4IQinoJAKLKG8wcuY6JiaGJkikRYEAUIjJ4QAECkIGrCwCvmcyr2qmZGzAUkiIZaDIUJhMjIyASmqi5+qrKzAyoroi5iKACIVBDA4EqETRjJDMiOIvqrpmgkIIAib+K6KmQARITEgipqskiY2MSRAAQiJyYoYUDMjaAidvbu7m6AYEoGcv6vAkTNzQ0IzEgEAAAKDgQiOyNy7zMu7vJmQAAMxEigQdBVDQ0IjEAiJqbmKuOm72cvLvaqqmZGDhgIDETE1EUMVMzNSIBipypysmoABCBnJ6rzKu6mDBSA4EInKysGBEDUWFBMTECASAkQ0RAMBC8vsvbq7qZmJmqvarIkBFTNyNDNDMzMxEoABmpmsvOu+u8u8q6qIgREiEgIiYmIyNDJCIyIDGBmry8y72aqZCYuszLvIuIIjUjEpmLqqqJgpMxQiMjITIRIBMTJCQkIhGKnqysqrqqq728y8upqJESRENENDRCM0IhERGIgKoLrMvsrLrKq5qZgJEJCBAiRENEM0MiEyEiIAmIuci7q6upqZubmZCQAIEACAmKmqqpqZmQgAGAAAkxMkQzQzQzJCIjEhAJm6vKzLvL2sqryqupqJISQ1M1IzNDQ1IiIiEBCYmpu728y9qrq6uqqZmoCQERNCUjM1EiMRIgIRIQgJmamZmICACIqZmZgIAQAQCaqru6uqmZmYmZmQABMzUkIzQjMzQzQzIhiKu9u9ururvau8u7vKiQARIjQ1M0NDmACAgICAgICAgAD/9zjnHNAEkQkCFJoNsCOuMKUJjAWaKZCSKigBCoW9KIIQmWqBAK4AhIGatSqJIMAxniChLCgR4B0EiImAFJkaosJYmItYGimhKeODuBm1kBk8pKIaA9Cjk9Eqg/GAGSHACySLmUoxlPGbIykLoB5pGAwaQqCKGxJdKImSGAiIA=';
  var Y08_BIN = null;
  function Y08_ROM() { if (!Y08_BIN) { var bs = atob(Y08_B64); Y08_BIN = new Uint8Array(bs.length); for (var i = 0; i < bs.length; i++) Y08_BIN[i] = bs.charCodeAt(i); } return Y08_BIN; }
  var PCMSTORE = { n: 0, map: {}, brr: {}, raw: {}, mode: {} };   // brr: os bytes originais do sample do SNES (para exportar idêntico)   // samples decodificados (fora do timbre, que vai e volta como JSON)
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  function midiOf(f) { return f > 0 ? 69 + 12 * Math.log2(f / 440) : 0; }

  function gd3(b) {
    try {
      var off = u32(b, 0x14); if (!off) return {};
      off += 0x14;
      if (String.fromCharCode(b[off], b[off + 1], b[off + 2], b[off + 3]) !== 'Gd3 ') return {};
      var len = u32(b, off + 8), p = off + 12, end = p + len, out = [], s = '';
      while (p + 1 < end && out.length < 11) {
        var c = b[p] | (b[p + 1] << 8); p += 2;
        if (c === 0) { out.push(s); s = ''; } else s += String.fromCharCode(c);
      }
      return { title: out[0] || '', game: out[2] || '', system: out[4] || '', author: out[6] || '' };
    } catch (e) { return {}; }
  }

  // ───────────── FM: família OPN (YM2612/2203/2608/2610) e OPM (YM2151) ─────────────
  var CARRIERS = [[3], [3], [3], [3], [1, 3], [1, 2, 3], [1, 2, 3], [0, 1, 2, 3]];
  var OPN_OFF = [0, 8, 4, 12];      // op1..op4 → deslocamento no registrador
  var OPM_OFF = [0, 16, 8, 24];

  function FMChip(kind, chipName, clock, nch) {
    this.kind = kind; this.chip = chipName; this.clock = clock; this.nch = nch;
    this.regs = [new Uint8Array(256), new Uint8Array(256)];
    this.keyed = new Uint8Array(8);
    this.rate = kind === 'opm' ? clock / 64 : (chipName === 'YM2203' ? clock / 72 : clock / 144);
    this.dac = false;
  }
  FMChip.prototype.snapshotOPN = function (ch) {
    var port = ch >= 3 ? 1 : 0, c = ch % 3, R = this.regs[port], R0 = this.regs[0];
    var ops = [];
    for (var i = 0; i < 4; i++) {
      var o = OPN_OFF[i] + c;
      ops.push({
        dt: (R[0x30 + o] >> 4) & 7, mul: R[0x30 + o] & 15, tl: R[0x40 + o] & 127,
        ks: R[0x50 + o] >> 6, ar: R[0x50 + o] & 31, am: R[0x60 + o] >> 7, d1r: R[0x60 + o] & 31,
        d2r: R[0x70 + o] & 31, sl: R[0x80 + o] >> 4, rr: R[0x80 + o] & 15, ssg: R[0x90 + o] & 15, dt2: 0
      });
    }
    var fbalg = R[0xB0 + c], lr = R[0xB4 + c];
    var fnum = ((R[0xA4 + c] & 7) << 8) | R[0xA0 + c], block = (R[0xA4 + c] >> 3) & 7;
    var freq = fnum * this.rate * Math.pow(2, block - 1) / 1048576;
    var lfo = R0[0x22];
    return {
      alg: fbalg & 7, fb: (fbalg >> 3) & 7, ams: (lr >> 4) & 3, fms: lr & 7, ops: ops,
      lfo: (lfo & 8) ? (lfo & 7) : -1, note: midiOf(freq)
    };
  };
  FMChip.prototype.snapshotOPM = function (ch) {
    var R = this.regs[0], ops = [];
    for (var i = 0; i < 4; i++) {
      var o = OPM_OFF[i] + ch;
      ops.push({
        dt: (R[0x40 + o] >> 4) & 7, mul: R[0x40 + o] & 15, tl: R[0x60 + o] & 127,
        ks: R[0x80 + o] >> 6, ar: R[0x80 + o] & 31, am: R[0xA0 + o] >> 7, d1r: R[0xA0 + o] & 31,
        d2r: R[0xC0 + o] & 31, dt2: R[0xC0 + o] >> 6, sl: R[0xE0 + o] >> 4, rr: R[0xE0 + o] & 15, ssg: 0
      });
    }
    var con = R[0x20 + ch], kc = R[0x28 + ch], pa = R[0x38 + ch];
    var idx = [0, 1, 2, 2, 3, 4, 5, 5, 6, 7, 8, 8, 9, 10, 11, 11][kc & 15];
    var note = 61 + 12 * (((kc >> 4) & 7) - 4) + idx + 12 * Math.log2(this.clock / 3579545);
    return {
      alg: con & 7, fb: (con >> 3) & 7, ams: pa & 3, fms: (pa >> 4) & 7, ops: ops,
      lfo: -1, opmLfo: { frq: R[0x18], pmd: this.pmd || 0, amd: this.amd || 0, w: R[0x1B] & 3 }, note: note
    };
  };

  // ───────────── PSG: gravador genérico de envelopes (60 quadros/s) ─────────────
  // Cada canal informa, a cada quadro, volume (0..1), forma de onda e frequência.
  function PSGChan(owner, label, chip, rec) {
    this.owner = owner; this.label = label; this.chip = chip; this.REC = rec || null; this.id = chip + ' · ' + label;
    this.mOn = false; this.mNote = 0; this.mV = 0;
    this.vol = 0; this.freq = 0; this.wave = null; this.trig = false;
    this.rec = null; this.prevVol = 0; this.prevFreq = 0;
  }
  PSGChan.prototype.frame = function () {
    var v = this.vol, f = this.freq, w = this.wave;
    var audible = v > 0.001 && w;
    var start = false;
    if (audible) {
      if (this.trig) start = true;
      // RG: NES: triângulo já soando e regravado no mesmo período não é ataque (muitos jogos regravam o canal a cada quadro)
      if (start && w.ck === 'nes' && w.k === 'tri' && this.rec && this.prevVol > 0.001 && this.prevFreq === f) start = false;
      else if (start) start = true;
      else if (!this.rec) start = true;
      else if (this.prevVol <= 0.001) start = true;
      else if (v - this.prevVol > 0.25) start = true;
      else if (this.prevFreq > 0 && f > 0 && Math.abs(Math.log2(f / this.prevFreq)) > 0.045 && this.rec.v.length >= Math.max(4, Math.round(4 * 735 / FRAME)) && w.k !== 'noise') start = true;   // 4/60 s em qualquer tique (a 250 Hz eram 16 ms e o arpejo virava notas)
    }
    // RG: NES com o envelope do próprio chip (reg 0 sem o bit 4): a volta do envelope em laço não é nota nova, e a nota guarda
    // modo, período e duração para o conversor usar o envelope de hardware (a queda anda a 240 Hz, 4 passos por quadro)
    if (w && w.hw && this.rec && this.rec.hw && w.hw.k === this.rec.hw.k && !this.trig) start = false;
    if (this.rec && !start && audible && this.rec.hw && !(w.hw && w.hw.k === this.rec.hw.k)) this.rec.hw = null;
    var tg = this.trig; this.trig = false;
    if (start) {
      this.finish();
      this.rec = { w: w, hw: tg && w.hw || null /* (só se o envelope recomeçou aqui) */, v: [], d: [], note: w.k === 'noise' ? (w.nrate || 0) : midiOf(f) };
    }
    if (this.REC) {
      // notas para o MIDI: início, fim, afinação e volume a cada quadro
      var R = this.REC, ft = this.owner.ft;
      // RG: a nota/volume visto neste quadro aconteceu na última escrita do canal dentro dele (SN76489); antes ia com a
      // hora do fim do quadro (até 1 quadro de atraso em músicas que escrevem no meio do quadro)
      var p0 = this.owner.pft != null ? this.owner.pft : ft - FRAME;
      if (this.lastW != null && this.lastW >= p0 && this.lastW < ft) { ft = this.lastW; this.owner.ooo = true; }
      if (start && this.gap && this.mOn) { R.push({ c: this.id, t: this.gap.off, k: 'off' }); this.mOn = false; ft = this.gap.on; this.owner.ooo = true; }
      this.gap = null;
      if (start) {
        if (this.mOn) R.push({ c: this.id, t: ft, k: 'off' });
        var ev = { c: this.id, t: ft, k: 'on', n: w.k === 'noise' ? 0 : midiOf(f), v: v, pan: 64 };
        if (w.k === 'noise') ev.noise = { ck: w.ck, r: w.nrate || 0, m: w.nmode, f: w.tf || 0 };
        this.mTf = w.k === 'noise' && w.c3 ? w.tf : 0;
        // NES, triângulo: a nota acabou na segunda metade do quadro (contador linear). Se a pausa até a próxima é maior que um
        // quadro, o fim vai para o quadro seguinte (mais perto do original); pausa de um quadro só fica como está
        if (this.offMeio) { if (ft - this.offMeio.t > FRAME * 1.5) { if (this.offN != null && Math.abs(this.offN - this.offA) > 0.008) R.push({ c: this.id, t: this.offMeio.t, k: 'pitch', n: this.offN }); this.offMeio.t += Math.round(FRAME); this.owner.ooo = true; } else if (ft - FRAME - this.offT < FRAME * 0.4) { this.offMeio.t = ft; this.owner.ooo = true; } this.offMeio = null; }   // (pausa de menos de meio quadro: notas emendadas)
        R.push(ev); this.rec.evOn = ev;
        this.mOn = true; this.mNote = ev.n; this.mV = v;
      } else if (this.mOn) {
        if (v <= 0.001) { var evF = { c: this.id, t: ft, k: 'off' }; R.push(evF); this.mOn = false; this.offMeio = this.meio ? evF : null; this.offT = this.meioT || 0; this.offN = f > 0 ? midiOf(f) : null; this.offA = this.mNote; }
        else {
          if (w && w.k !== 'noise' && f > 0) { var nn = midiOf(f); if (Math.abs(nn - this.mNote) > (w.ck === 'nes' ? 0.008 : 0.02)) { R.push({ c: this.id, t: ft, k: 'pitch', n: nn }); this.mNote = nn; } }
          // ruído do SN76489 afinado pelo canal 3: a altura muda com o ruído soando (bumbo que desce, ruído que alterna). Evento
          // próprio ('nzf'): só o Tracker usa; no MIDI o ruído continua sendo bateria
          if (w && w.c3 && w.tf > 0 && this.mTf > 0 && Math.abs(Math.log2(w.tf / this.mTf)) * 12 > 0.02) { R.push({ c: this.id, t: ft, k: 'nzf', n: midiOf(w.tf) }); this.mTf = w.tf; }
          if (Math.abs(v - this.mV) > 0.01 || (v > 0 && this.mV > 0 && Math.abs(Math.log(v / this.mV)) > 0.05)) { R.push({ c: this.id, t: ft, k: 'vol', v: v }); this.mV = v; }   // passos pequenos no volume baixo (log)
        }
      }
    }
    if (this.rec) {
      if (this.rec.v.length < 240) {
        this.rec.v.push(v); this.rec.d.push(w ? (w.duty == null ? -1 : w.duty) : -1);
        // RG: ruído do NES: a taxa e o modo mudam no meio da batida (tambores com queda): viram macros do instrumento
        if (w && w.k === 'noise' && w.ck === 'nes') { var RN = this.rec; if (!RN.nr) { RN.nr = []; RN.nm = []; } var iN = RN.nr.length; RN.nr.push(v > 0.001 || !iN ? w.nrate : RN.nr[iN - 1]); RN.nm.push(v > 0.001 || !iN ? (w.nmode === 'periodic' ? 1 : 0) : RN.nm[iN - 1]); }
      }
      if (v <= 0.001 && this.rec.v.length > 1) { var z = 0, a = this.rec.v; for (var i = a.length - 1; i >= 0 && a[i] <= 0.001; i--) z++; if (z > 12) this.finish(); }
    }
    this.prevVol = v; this.prevFreq = f;
  };
  PSGChan.prototype.finish = function () {
    var r = this.rec; this.rec = null;
    if (!r || !r.v.length) return;
    var tb = this.owner.addPSG(this, r);
    if (r.evOn && tb) r.evOn.tb = tb;
  };

  function q(x) { return Math.round(x * 15); }
  // RG: AY/SSG: o volume anda em degraus de 1,5 dB; em 15 passos lineares os degraus de baixo se juntavam e notas com
  // quedas em tempos diferentes viravam um timbre só (a queda saía no tempo da 1ª nota; Ys II do PC-88)
  function qAy(x) { return x <= 0.001 ? 'z' : Math.round(-20 * Math.log10(x) / 1.5); }

  function Collector() { this.map = {}; this.list = []; }
  Collector.prototype.add = function (key, make, chLabel, note, chip) {
    var t = this.map[key];
    if (!t) { t = make(); t.key = key; t.count = 0; t.chans = {}; t.lo = 999; t.hi = -999; t.chip = chip; t.notes = []; this.map[key] = t; this.list.push(t); }
    t.count++; t.chans[chLabel] = (t.chans[chLabel] || 0) + 1;
    if (note > 0) { t.lo = Math.min(t.lo, note); t.hi = Math.max(t.hi, note); if (t.notes.length < 400) t.notes.push(Math.round(note)); }
    return t;
  };
  Collector.prototype.addPSG = function (ch, r) {
    // corta silêncio do fim e repetições finais (o último valor fica "segurando" a nota)
    var v = r.v.slice(), d = r.d.slice();
    // volume da música (dinâmica) não muda o timbre: normaliza o pico para 1
    var pk = 0; v.forEach(function (x) { if (x > pk) pk = x; });
    if (pk <= 0.001) return;
    var w = r.w, nr = r.nr, nm = r.nm;
    if (w.ck === 'nes') {
      // RG: NES: o Furnace faz volume = piso(coluna x macro / 15). Com a coluna no pico da nota e o macro arredondado para
      // cima, a conta devolve o volume original exato em todos os passos (antes metade dos degraus saía 1 abaixo)
      var pi = Math.max(1, Math.round(pk * 15)); if (r.evOn) { r.evOn.pk = pi; if (r.hw && !(nr && nr.some(function (x) { return x !== nr[0]; }))) r.evOn.hw = r.hw; }   // (taxa do ruído mudando: o Furnace religaria o envelope a cada passo)
      v = v.map(function (x) { return Math.min(15, Math.ceil(Math.round(x * 15) * 15 / pi - 1e-9)) / 15; });
      while (v.length > 1 && v[v.length - 1] <= 0.001 && v[v.length - 2] <= 0.001) { v.pop(); d.pop(); }
      while (v.length > 1 && v[v.length - 1] === v[v.length - 2] && d[d.length - 1] === d[d.length - 2] && !(nr && (nr[v.length - 1] !== nr[v.length - 2] || nm[v.length - 1] !== nm[v.length - 2]))) { v.pop(); d.pop(); }
      if (w.k === 'tri') while (v.length > 1 && v[v.length - 1] <= 0.001) { v.pop(); d.pop(); }   // (quem termina a nota é o OFF, no tempo certo)
      if (w.k === 'tri') while (v.length > 1 && v[v.length - 1] === v[v.length - 2]) { v.pop(); d.pop(); }
      if (nr) { nr = nr.slice(0, v.length); nm = nm.slice(0, v.length); }
    } else {
    v = v.map(function (x) { return x / pk; });
    while (v.length > 1 && v[v.length - 1] <= 0.001 && v[v.length - 2] <= 0.001) { v.pop(); d.pop(); }
    while (v.length > 1 && q(v[v.length - 1]) === q(v[v.length - 2]) && d[d.length - 1] === d[d.length - 2]) { v.pop(); d.pop(); }
    if (v.length > 90) { v.length = 90; d.length = 90; }
    }
    // (macro da taxa do ruído: diferença para a da nota; só quando muda)
    var na = null, nmm = null;
    if (nr && nr.some(function (x) { return x !== nr[0]; })) na = nr.map(function (x) { return nr[0] - x; });
    if (nm && nm.some(function (x) { return x !== nm[0]; })) nmm = nm;
    var key = ch.chip + '|' + w.k + '|' + (w.k === 'wave' ? w.tbl.join('') : '') + '|' + (w.nmode || '') + (w.c3 ? ':c3' : '') + '|' + (w.mk ? w.mk.duty + ':' + w.mk.lfsr + '|' : '') + (w.sd ? w.sd.ad + ':' + w.sd.sr + ':' + w.sd.wf + ':' + w.sd.ring + w.sd.sync + '|' : '') +
      v.map(w.ck === 'ay' ? qAy : q).join(',') + '|' + d.join(',') + (na ? '|na' + na.join(',') : '') + (nmm ? '|nm' + nmm.join('') : '');
    var env = v.map(function (x) { return Math.round(x * 1000) / 1000; });
    return this.add(key, function () {
      return { type: 'psg', wave: w.k, chipKind: w.ck, tbl: w.tbl || null, nmode: w.nmode || '', c3: !!w.c3, env: env, duty: d, raw: w.raw || null, rmax: w.rmax || 15, mk: w.mk || null, np: w.np || null, sd: w.sd || null, na: na || undefined, nmm: nmm || undefined };
    }, ch.label, r.note, ch.chip);
  };

  // ───────────── leitura principal ─────────────
  function parse1(buf, opts) {
    var REC = opts && opts.events ? [] : null;   // notas no tempo, para converter em MIDI
    var mchans = [];                            // canais encontrados (ordem de criação)
    var b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    if (String.fromCharCode(b[0], b[1], b[2], b[3]) !== 'Vgm ') throw new Error('Arquivo não é VGM');
    var ver = u32(b, 8);
    var hdrLen = ver >= 0x150 ? 0x34 + u32(b, 0x34) : 0x40;
    if (ver >= 0x150 && u32(b, 0x34) === 0) hdrLen = 0x40;
    function hclk(o) { return (o + 4 <= hdrLen) ? (u32(b, o) & 0x3FFFFFFF) : 0; }
    // bit 30 do clock = a música usa dois chips iguais (ex.: arcade SegaSonic com dois YM2612)
    function hdual(o) { return (o + 4 <= hdrLen) && !!(u32(b, o) & 0x40000000) && hclk(o) > 0; }
    var info = gd3(b);
    var col = new Collector();
    col.ft = 0;
    function mchan(id, chip, label, kind) { if (REC) mchans.push({ id: id, chip: chip, label: label, kind: kind }); }
    var chans = [];
    var unsupported = [];

    var clk = {
      sn: hclk(0x0C), ym2413: hclk(0x10), ym2612: ver >= 0x110 ? hclk(0x2C) : hclk(0x10), ym2151: ver >= 0x110 ? hclk(0x30) : hclk(0x10),
      ym2203: hclk(0x44), ym2608: hclk(0x48), ym2610: hclk(0x4C), ay: hclk(0x74), gb: hclk(0x80), nes: hclk(0x84),
      huc: hclk(0xA4), ym3812: hclk(0x50), ym3526: hclk(0x54), y8950: hclk(0x58), ymf262: hclk(0x5C),
      okim6295: hclk(0x98), okim6258: hclk(0x90)   // (RG: relógio dos OKI: a taxa sai dele)
    };
    var dual = { ym3812: hdual(0x50), sn: hdual(0x0C), ym2612: ver >= 0x110 && hdual(0x2C), ym2151: ver >= 0x110 && hdual(0x30), ym2203: hdual(0x44), ay: hdual(0x74) };
    // antes da v1.10 o campo 0x10 vale para YM2413, YM2612 e YM2151: o que aparece nos comandos decide
    [['YM2413', 0x10]].forEach(function (x) {
      if (x[0] === 'YM2413') return;
      if (hclk(x[1])) unsupported.push(x[0]);
    });

    // FM
    var fm = {};
    if (clk.ym2612) fm.ym2612 = new FMChip('opn', 'YM2612', clk.ym2612, 6);
    if (clk.ym2151) fm.ym2151 = new FMChip('opm', 'YM2151', clk.ym2151, 8);
    if (clk.ym2203) fm.ym2203 = new FMChip('opn', 'YM2203', clk.ym2203, 3);
    if (clk.ym2608) fm.ym2608 = new FMChip('opn', 'YM2608', clk.ym2608, 6);
    if (clk.ym2610) fm.ym2610 = new FMChip('opn', 'YM2610', clk.ym2610, 6);
    if (dual.ym2612) fm.ym2612b = new FMChip('opn', 'YM2612 #2', clk.ym2612, 6);
    if (dual.ym2151) fm.ym2151b = new FMChip('opm', 'YM2151 #2', clk.ym2151, 8);
    if (dual.ym2203) fm.ym2203b = new FMChip('opn', 'YM2203 #2', clk.ym2203, 3);
    Object.keys(fm).forEach(function (k) { fm[k].mcur = []; fm[k].mseen = []; });

    // RG: parâmetros do canal FM (OPN) na forma dos efeitos do Furnace, para seguir mudanças no meio da nota:
    // 11 feedback, 61 algoritmo, 62 FMS, 63 AMS; por operador (S1..S4 = efeito op 1..4): 12-15 TL, 1A-1D AR, 57-5A DR,
    // 5C-5F D2R e, com o operador no valor (chave + 256*op), 16 MULT, 50 AM, 51 SL, 52 RR, 53 DT, 54 RS, 55 SSG-EG
    var FDT = [3, 4, 5, 6, 3, 2, 1, 0];
    function fmPk(snap) {
      var p = {}; p[0x11] = snap.fb; p[0x61] = snap.alg; p[0x62] = snap.fms; p[0x63] = snap.ams;
      snap.ops.forEach(function (o, m) {
        var j = m + 1, J = j * 256;
        p[0x12 + m] = o.tl; p[0x1A + m] = o.ar; p[0x57 + m] = o.d1r; p[0x5C + m] = o.d2r;
        p[0x16 + J] = (j << 4) | o.mul; p[0x50 + J] = (j << 4) | o.am; p[0x51 + J] = (j << 4) | o.sl; p[0x52 + J] = (j << 4) | o.rr;
        p[0x53 + J] = (j << 4) | FDT[o.dt & 7]; p[0x54 + J] = (j << 4) | o.ks;
        // 55xy: SSG-EG no OPN; no OPM (YM2151) é o DT2
        p[0x55 + J] = (j << 4) | (snap.opmLfo ? o.dt2 & 3 : (8 ^ (o.ssg & 15)));
      });
      return p;
    }
    function fmSnapN(chip, ch) {
      var snap = chip.kind === 'opm' ? chip.snapshotOPM(ch) : chip.snapshotOPN(ch), car = CARRIERS[snap.alg], minTL = 127;
      car.forEach(function (i) { minTL = Math.min(minTL, snap.ops[i].tl); });
      snap.ops.forEach(function (op, i) { if (car.indexOf(i) >= 0) op.tl -= minTL; });
      return snap;
    }
    // LFO do OPN (0x22) é do chip todo: vai como efeito global 10xy (o Furnace começa com ele ligado, 0x22 = 8)
    function fmLfo(chip, id, tt) {
      // RG: YM2151: LFO (velocidade 17xx, forma 18xx, profundidade AM 1Exx e PM 1Fxx) e ruído do canal 8 (10xx), na ordem do tempo
      if (chip.kind === 'opm') {
        var R1 = chip.regs[0], ls = chip.lfoSentO || (chip.lfoSentO = {});
        [[0x17, R1[0x18]], [0x18, R1[0x1B] & 3], [0x1E, chip.amd || 0], [0x1F, chip.pmd || 0]].forEach(function (x) {
          if (ls[x[0]] !== x[1]) { ls[x[0]] = x[1]; REC.push({ c: id, t: tt, k: 'fx', fx: x[0], v: x[1], g: 1 }); }
        });
        var nz = R1[0x0F] & 0x80 ? (R1[0x0F] & 0x1F) + 1 : 0;
        if (ls.nz !== nz) { ls.nz = nz; REC.push({ c: chip.chip + ' · FM 8', t: tt, k: 'fx', fx: 0x10, v: nz }); }
        return;
      }
      if (chip.kind !== 'opn' || /2203/.test(chip.chip)) return;
      var l = chip.regs[0][0x22], lv = (l & 8) ? 0x10 | (l & 7) : 0;
      if (lv !== chip.lfoSent) { chip.lfoSent = lv; REC.push({ c: id, t: tt, k: 'fx', fx: 0x10, v: lv, g: 1 }); }
    }
    // RG: timbre do canal agora (o mesmo que o KEY ON gravaria), para a troca de instrumento na soltura do OPM
    function fmTimbreNow(chip, ch) {
      var snap = chip.kind === 'opm' ? chip.snapshotOPM(ch) : chip.snapshotOPN(ch);
      var car = CARRIERS[snap.alg], minTL = 127;
      car.forEach(function (i) { minTL = Math.min(minTL, snap.ops[i].tl); });
      snap.ops.forEach(function (op, i) { if (car.indexOf(i) >= 0) op.tl -= minTL; });
      var key = chip.chip + '|' + snap.alg + '|' + snap.fb + '|' + snap.ams + '|' + snap.fms + '|' +
        snap.ops.map(function (o) { return [o.dt, o.mul, o.tl, o.ks, o.ar, o.am, o.d1r, o.d2r, o.sl, o.rr, o.ssg, o.dt2].join('.'); }).join('/');
      return col.add(key, function () {
        var best = null;
        car.forEach(function (i) { var o = snap.ops[i]; if (!best || o.tl < best.tl || (o.tl === best.tl && (o.mul || 0.5) < (best.mul || 0.5))) best = o; });
        var mv = best.mul || 0.5, tune = 0;
        if ([0.5, 1, 2, 4, 8].indexOf(mv) >= 0) tune = -12 * Math.log2(mv);
        return { type: 'fm', tune: tune, fmKind: chip.kind, clock: chip.clock, rate: chip.rate, alg: snap.alg, fb: snap.fb, ams: snap.ams, fms: snap.fms,
                 ops: snap.ops, lfo: snap.lfo, opmLfo: snap.opmLfo || null };
      }, 'FM ' + (ch + 1), snap.note, chip.chip);
    }
    function fmKey(chip, ch, on, sub, soMod) {
      var snap = chip.kind === 'opm' ? chip.snapshotOPM(ch) : chip.snapshotOPN(ch);
      // canal 3 expandido (YM2612/OPN): cada operador tem a própria frequência; a nota é a do operador
      if (sub != null) snap.note = midiOf(ext3Freq(chip, sub));
      var car = CARRIERS[snap.alg], minTL = 127;
      car.forEach(function (i) { minTL = Math.min(minTL, snap.ops[i].tl); });
      // volume da música mexe no TL das portadoras: normaliza para a mais alta = 0
      snap.ops.forEach(function (op, i) { if (car.indexOf(i) >= 0) op.tl -= minTL; });
      var key = chip.chip + '|' + snap.alg + '|' + snap.fb + '|' + snap.ams + '|' + snap.fms + '|' +
        snap.ops.map(function (o) { return [o.dt, o.mul, o.tl, o.ks, o.ar, o.am, o.d1r, o.d2r, o.sl, o.rr, o.ssg, o.dt2].join('.'); }).join('/');
      var lbl = 'FM ' + (ch + 1);
      var tbObj = col.add(key, function () {
        // afinação: se a portadora principal soa uma oitava acima/abaixo (MUL 0, 2, 4, 8), corrige o teclado
        var best = null;
        car.forEach(function (i) { var o = snap.ops[i]; if (!best || o.tl < best.tl || (o.tl === best.tl && (o.mul || 0.5) < (best.mul || 0.5))) best = o; });
        var mv = best.mul || 0.5, tune = 0;
        if ([0.5, 1, 2, 4, 8].indexOf(mv) >= 0) tune = -12 * Math.log2(mv);
        return { type: 'fm', tune: tune, fmKind: chip.kind, clock: chip.clock, rate: chip.rate, alg: snap.alg, fb: snap.fb, ams: snap.ams, fms: snap.fms,
                 ops: snap.ops, lfo: snap.lfo, opmLfo: snap.opmLfo || null };
      }, lbl, snap.note, chip.chip);
      if (REC) {
        var id = chip.chip + ' · ' + lbl, st = fmState(chip, ch);
        if (!chip.mseen[ch]) { chip.mseen[ch] = 1; mchan(id, chip.chip, lbl, 'fm'); }
        if (sub != null) {
          // canal 3 expandido: várias notas ao mesmo tempo no mesmo canal (sub = operador)
          st.n = midiOf(ext3Freq(chip, sub)); st.tl0 = snap.ops[sub] ? snap.ops[sub].tl : 0; st.v = ext3Vol(chip, sub, st.tl0);
          var evS = { c: id, sub: sub, t: t, k: 'on', n: st.n, v: st.v, pan: st.pan, tb: tbObj }; if (st.mute) evS.mute = true; if (soMod) evS.mod = 1; R0push(evS);
          (chip.mext || (chip.mext = []))[sub] = st;
          if (chip.pend) chip.pend[ch] = null;   // (a troca de timbre pendente era desta nota: o modo especial do canal 3 também)
          return;
        }
        var pk0 = null;
        // RG: parâmetros no meio da nota e na soltura também no OPM (YM2151; antes só no OPN)
        if (chip.kind === 'opn' || chip.kind === 'opm') { fmLfo(chip, id, t); pk0 = fmPk(snap); (chip.mpk || (chip.mpk = []))[ch] = pk0; if (chip.pend) chip.pend[ch] = null; }
        var onEv = pk0 ? { c: id, t: t, k: 'on', n: st.n, v: st.v, pan: st.pan, mute: st.mute, tb: tbObj, fxBase: pk0 } : { c: id, t: t, k: 'on', n: st.n, v: st.v, pan: st.pan, mute: st.mute, tb: tbObj };
        if (chip.sobK) onEv.k = 'sob';
        if (chip.volta) onEv.k = 'volta';   // não é ataque: a nota que estava por baixo do DAC reaparece
        R0push(onEv);
        if (pk0) { (chip.onEv || (chip.onEv = []))[ch] = onEv; }
        chip.mcur[ch] = st;
      }
    }
    // canal 3 expandido do OPN: frequência de cada operador (op1 A9/AD, op2 AA/AE, op3 A8/AC, op4 A2/A6)
    var EXT3_LO = [0xA9, 0xAA, 0xA8, 0xA2], EXT3_HI = [0xAD, 0xAE, 0xAC, 0xA6];
    function ext3Freq(chip, op) {
      var R = chip.regs[0], hi = R[EXT3_HI[op]], fnum = ((hi & 7) << 8) | R[EXT3_LO[op]], block = (hi >> 3) & 7;
      return fnum * chip.rate * Math.pow(2, block - 1) / 1048576;
    }
    // (tl0: o TL do operador no timbre; o volume da voz é o que sobra, como o volume do canal de operador do Furnace)
    function ext3Vol(chip, op, tl0) { return Math.pow(10, -Math.max(0, (chip.regs[0][0x40 + OPN_OFF[op] + 2] & 127) - (tl0 || 0)) * 0.75 / 20); }
    function ext3Off(chip, op) {
      if (REC && chip.mext && chip.mext[op]) { REC.push({ c: chip.chip + ' · FM 3', sub: op, t: t, k: 'off' }); chip.mext[op] = null; }
    }
    // operadores ligados que soam (portadoras), sem repetir a mesma frequência: cada um é uma voz
    function ext3Key(chip, bits) {
      var alg = chip.regs[0][0xB2] & 7, car = CARRIERS[alg], prev = chip.ext3bits || 0, seen = {};
      for (var op = 0; op < 4; op++) {
        var on = (bits >> op) & 1, was = (prev >> op) & 1;
        if (!on && was) ext3Off(chip, op);
      }
      for (var op2 = 0; op2 < 4; op2++) {
        // (vai para o canal 3 estendido do Furnace, onde cada operador só soa com nota própria: todos ganham nota. Antes só o
        // YM2203: no Mega Drive os moduladores ficavam mudos e o timbre saía outro; Big Boss, Super Hang-On, Fantasy Area)
        var allOps = /^YM(2203|2612|2608|2610)/.test(chip.chip);
        if (!((bits >> op2) & 1) || (!allOps && car.indexOf(op2) < 0)) continue;
        var f = Math.round(ext3Freq(chip, op2) * 10);
        if (seen[f] && !allOps) { if ((prev >> op2) & 1) continue; continue; }
        var soMod = chip.chip !== 'YM2203' && (car.indexOf(op2) < 0 || seen[f]);   // só modula (ou repete a altura de outro): não é nota para o MIDI
        if (car.indexOf(op2) >= 0) seen[f] = 1;
        if (!((prev >> op2) & 1) || !(chip.mext && chip.mext[op2])) fmKey(chip, 2, 1, op2, soMod);
      }
      chip.ext3bits = bits;
    }
    function R0push(e) { REC.push(e); }
    // estado atual de um canal FM: nota (com fração), volume (0..1) e pan (0..127)
    function fmState(chip, ch) {
      var R, n, alg, pan, lr;
      if (chip.kind === 'opm') {
        R = chip.regs[0];
        var kc = R[0x28 + ch], kf = R[0x30 + ch] >> 2;
        var idx = [0, 1, 2, 2, 3, 4, 5, 5, 6, 7, 8, 8, 9, 10, 11, 11][kc & 15];
        n = 61 + 12 * (((kc >> 4) & 7) - 4) + idx + kf / 64 + 12 * Math.log2(chip.clock / 3579545);
        alg = R[0x20 + ch] & 7; lr = R[0x20 + ch] >> 6;
      } else {
        var port = ch >= 3 ? 1 : 0, c = ch % 3; R = chip.regs[port];
        var fnum = ((R[0xA4 + c] & 7) << 8) | R[0xA0 + c], block = (R[0xA4 + c] >> 3) & 7;
        n = midiOf(fnum * chip.rate * Math.pow(2, block - 1) / 1048576);
        alg = R[0xB0 + c] & 7; lr = R[0xB4 + c] >> 6;
      }
      pan = lr === 3 || lr === 0 ? 64 : (lr === 2 ? (chip.kind === 'opm' ? 127 : 0) : (chip.kind === 'opm' ? 0 : 127));
      var minTL = 127, car = CARRIERS[alg];
      for (var i = 0; i < car.length; i++) {
        var o = car[i], tl = chip.kind === 'opm' ? R[0x60 + OPM_OFF[o] + ch] & 127 : R[0x40 + OPN_OFF[o] + (ch % 3)] & 127;
        if (tl < minTL) minTL = tl;
      }
      return { n: n, v: Math.pow(10, -minTL * 0.75 / 20), pan: pan, tl: minTL, mute: lr === 0 };   // L e R desligados = canal mudo
    }
    function fmFrame(chip) {
      // RG: a mudança vista neste quadro aconteceu na última escrita do chip dentro dele (antes ia com a hora do quadro
      // seguinte: volume, altura, pan e parâmetros entravam 1 quadro atrasados; ida e volta do Mega Drive)
      var ts = chip.lastW != null && chip.lastW >= (col.pft != null ? col.pft : col.ft - FRAME) && chip.lastW < col.ft ? chip.lastW : col.ft;
      if (ts < col.ft) pcmOutOfOrder = true;   // os eventos saem com a hora da escrita: reordena no fim
      // mudanças de parâmetro (OPN) esperando 1 quadro: se vier KEY ON nesse meio-tempo, eram do instrumento da próxima nota
      if (chip.pend) for (var pc = 0; pc < chip.nch; pc++) {
        var pd = chip.pend[pc]; if (!pd || col.ft - (pd.tf != null ? pd.tf : pd.t) < FRAME) continue;
        var pid = chip.chip + ' · FM ' + (pc + 1);
        // OPM: instrumento inteiro trocado na soltura (mais de 2 parâmetros) = troca de instrumento sem ataque (legato no
        // Furnace, que regrava o timbre todo; efeitos não cabem: são até 8 colunas); 1 quadro depois do OFF, no mínimo
        if (pd.tb && Object.keys(pd.d).length > (pd.mid ? 6 /* 8 colunas, e a altura e o legato também gastam: com 8 ajustes o último ficava de fora e o envelope seguia errado nas notas seguintes (Golden Axe do arcade, Battle Field) */ : 2)) REC.push({ c: pid, t: Math.max(pd.t, (pd.rel || 0) + FRAME), k: 'swap', n: pd.n, tb: pd.tb });
        else for (var pkk in pd.d) REC.push({ c: pid, t: pd.t, k: 'fx', fx: +pkk, v: pd.d[pkk] });
        pcmOutOfOrder = true; chip.pend[pc] = null;
      }
      // canal 3 expandido: altura e volume de cada voz (operador)
      if (chip.ch3sp && chip.mext) for (var eo = 0; eo < 4; eo++) {
        var ec = chip.mext[eo]; if (!ec) continue;
        var en = midiOf(ext3Freq(chip, eo)), ev = ext3Vol(chip, eo, ec.tl0), eid = chip.chip + ' · FM 3';
        if (Math.abs(en - ec.n) > 0.02 && en > 0) { REC.push({ c: eid, sub: eo, t: ts, k: 'pitch', n: en }); ec.n = en; }
        if (Math.abs(ev - ec.v) > 0.01) { REC.push({ c: eid, sub: eo, t: ts, k: 'vol', v: ev }); ec.v = ev; }
      }
      for (var ch = 0; ch < chip.nch; ch++) {
        var cur = chip.mcur[ch];
        // RG: soltura: o jogo pode trocar o instrumento (RR, SL, TL...) com a nota anterior ainda soando depois do KEY OFF
        // (Golden Axe grava o próximo timbre 0,3 s depois do OFF e 1,3 s antes da nota: RR 0 congela a cauda). Vai como efeito
        // se nenhum KEY ON vier no quadro seguinte (o mesmo "pendente" de abaixo); até 2 s depois do OFF
        if (!chip.keyed[ch] && chip.mpk && chip.mpk[ch] && chip.relT && chip.relT[ch] != null && col.ft - chip.relT[ch] < 88200) {
          var rpk = fmPk(fmSnapN(chip, ch)), rold = chip.mpk[ch], rdif = null;
          for (var rk in rpk) if (rpk[rk] !== rold[rk]) (rdif || (rdif = {}))[rk] = rpk[rk];
          if (rdif) {
            chip.mpk[ch] = rpk; chip.pend = chip.pend || [];
            var rpe = chip.pend[ch] || (chip.pend[ch] = { t: ts, tf: col.ft, d: {} });
            for (rk in rdif) rpe.d[rk] = rdif[rk];
            if (chip.kind === 'opm') { rpe.tb = fmTimbreNow(chip, ch); rpe.n = fmState(chip, ch).n; rpe.rel = chip.relT[ch]; }
          }
        }
        if (!cur || !chip.keyed[ch]) continue;
        var st = fmState(chip, ch), id = chip.chip + ' · FM ' + (ch + 1);
        if (Math.abs(st.n - cur.n) > 0.02 && st.n > 0) { REC.push({ c: id, t: ts, k: 'pitch', n: st.n }); cur.n = st.n; }
        // RG: KEY ON com o canal mudo (TL 127) e o volume escrito logo depois, no mesmo tique (Lotus II): é o volume da nota
        var oV = chip.onEv && chip.onEv[ch];
        if (oV && chip.chip === 'YM2612' && oV.c === id && oV.v < 0.001 && st.v > 0.001 && ts - oV.t < FRAME * 0.9) { oV.v = st.v; cur.v = st.v; cur.tl = st.tl; }
        if (cur.tl != null ? st.tl !== cur.tl : Math.abs(st.v - cur.v) > 0.01) { REC.push({ c: id, t: ts, k: 'vol', v: st.v }); cur.v = st.v; cur.tl = st.tl; }
        if (st.pan !== cur.pan || st.mute !== cur.mute) { REC.push({ c: id, t: ts, k: 'pan', pan: st.pan, mute: st.mute }); cur.pan = st.pan; cur.mute = st.mute; }
        if ((chip.kind === 'opn' || chip.kind === 'opm') && chip.mpk && chip.mpk[ch]) {
          fmLfo(chip, id, ts);
          var pk = fmPk(fmSnapN(chip, ch)), old = chip.mpk[ch], dif = null;
          for (var kk in pk) if (pk[kk] !== old[kk]) (dif || (dif = {}))[kk] = pk[kk];
          // RG: parâmetro trocado logo depois do KEY ON (até 15 ms): é o instrumento da nota. Como efeito ele caía na
          // linha da nota e o Furnace aplica o efeito antes da nota, que regrava o instrumento (Hang-On, Name Entry: o MUL
          // do operador 3 trocado 3 ms depois do KEY ON só valia na nota seguinte). Até 0,9 quadro: a 120/250 Hz o macro do tique
          // seguinte (8 ms depois) não é da nota (ida e volta do arcade a 120 Hz: algoritmo do macro entrava no instrumento)
          var oe = chip.onEv && chip.onEv[ch];
          if (dif && oe && oe.c === id && ts - oe.t < Math.min(661, FRAME * 0.9) && !(chip.pend && chip.pend[ch])) {
            oe.tb = fmTimbreNow(chip, ch); oe.fxBase = pk; chip.mpk[ch] = pk; dif = null;
          }
          if (dif) {
            chip.mpk[ch] = pk; chip.pend = chip.pend || [];
            var pe = chip.pend[ch] || (chip.pend[ch] = { t: ts, tf: col.ft, d: {} });
            for (kk in dif) pe.d[kk] = dif[kk];
            // RG: instrumento trocado com a nota presa (o driver MDX do X68000 carrega outro timbre sem KEY OFF): mais de
            // 8 parâmetros não cabem nas colunas de efeito — vira troca de instrumento sem ataque
            pe.tb = fmTimbreNow(chip, ch); pe.n = fmState(chip, ch).n; pe.mid = true;
          }
        }
      }
    }
    function fmOff(chip, ch) {
      // soltura (RR) trocada junto com o KEY OFF (52xy na linha do OFF)
      if (REC && chip.mcur[ch] && (chip.kind === 'opn' || chip.kind === 'opm') && chip.mpk && chip.mpk[ch]) {
        var pk = fmPk(fmSnapN(chip, ch)), old = chip.mpk[ch], pe = null;
        // RG: (OPM) e o resto do instrumento trocado junto com o OFF também vale para a cauda (Golden Axe troca TL e algoritmo
        // 1 ms antes do OFF): vai como pendente; se a nota seguinte vier no próximo quadro, era dela e sai
        var allK = chip.kind === 'opm';
        for (var kk in pk) if (pk[kk] !== old[kk] && (allK || (kk & 0xFF) === 0x52)) { chip.pend = chip.pend || []; pe = pe || chip.pend[ch] || (chip.pend[ch] = { t: t, d: {} }); pe.d[kk] = pk[kk]; }
        if (pe) { chip.mpk[ch] = pk; if (allK) { pe.tb = fmTimbreNow(chip, ch); pe.n = fmState(chip, ch).n; pe.rel = t; } }
      }
      if (REC && chip.mcur[ch]) { REC.push({ c: chip.chip + ' · FM ' + (ch + 1), t: t, k: 'off' }); chip.mcur[ch] = null; (chip.relT || (chip.relT = []))[ch] = t; }
    }
    var seenOPLL = false;
    // ───────────── FM de 2 operadores: OPL (YM3526), OPL2 (YM3812), Y8950, OPL3 (YMF262) e OPLL (YM2413) ─────────────
    // cada canal tem 2 operadores (ou 4, no modo 4-op do OPL3) com forma de onda própria (seno, meio seno...)
    var OPL_SLOT = [0, 1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 13, 16, 17, 18, 19, 20, 21]; // operador → deslocamento no registrador
    var OPL_CHOP = [0, 1, 2, 6, 7, 8, 12, 13, 14];                                   // canal → 1º operador (o 2º é +3)
    var OPL_MUL = [0.5, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 12, 12, 15, 15];
    // instrumentos de fábrica do YM2413 (1 a 15): o chip só deixa 1 timbre "do usuário"; os outros vêm prontos
    var OPLL_ROM = [null,
      [0x71, 0x61, 0x1e, 0x17, 0xd0, 0x78, 0x00, 0x17], [0x13, 0x41, 0x1a, 0x0d, 0xd8, 0xf7, 0x23, 0x13], [0x13, 0x01, 0x99, 0x00, 0xf2, 0xc4, 0x21, 0x23],
      [0x11, 0x61, 0x0e, 0x07, 0x8d, 0x64, 0x70, 0x27], [0x32, 0x21, 0x1e, 0x06, 0xe1, 0x76, 0x01, 0x28], [0x31, 0x22, 0x16, 0x05, 0xe0, 0x71, 0x00, 0x18],
      [0x21, 0x61, 0x1d, 0x07, 0x82, 0x81, 0x11, 0x07], [0x33, 0x21, 0x2d, 0x13, 0xb0, 0x70, 0x00, 0x07], [0x61, 0x61, 0x1b, 0x06, 0x64, 0x65, 0x10, 0x17],
      [0x41, 0x61, 0x0b, 0x18, 0x85, 0xf0, 0x81, 0x07], [0x33, 0x01, 0x83, 0x11, 0xea, 0xef, 0x10, 0x04], [0x17, 0xc1, 0x24, 0x07, 0xf8, 0xf8, 0x22, 0x12],
      [0x61, 0x50, 0x0c, 0x05, 0xd2, 0xf5, 0x40, 0x42], [0x01, 0x01, 0x55, 0x03, 0xe9, 0x90, 0x03, 0x02], [0x41, 0x41, 0x89, 0x03, 0xf1, 0xe4, 0xc0, 0x13]];
    // VRC7 (Konami): o mesmo FM do YM2413, com outros 15 instrumentos de fábrica (Nuke.YKT)
    var VRC7_ROM = [null,
      [0x03, 0x21, 0x05, 0x06, 0xe8, 0x81, 0x42, 0x27], [0x13, 0x41, 0x14, 0x0d, 0xd8, 0xf6, 0x23, 0x12], [0x11, 0x11, 0x08, 0x08, 0xfa, 0xb2, 0x20, 0x12],
      [0x31, 0x61, 0x0c, 0x07, 0xa8, 0x64, 0x61, 0x27], [0x32, 0x21, 0x1e, 0x06, 0xe1, 0x76, 0x01, 0x28], [0x02, 0x01, 0x06, 0x00, 0xa3, 0xe2, 0xf4, 0xf4],
      [0x21, 0x61, 0x1d, 0x07, 0x82, 0x81, 0x11, 0x07], [0x23, 0x21, 0x22, 0x17, 0xa2, 0x72, 0x01, 0x17], [0x35, 0x11, 0x25, 0x00, 0x40, 0x73, 0x72, 0x01],
      [0xb5, 0x01, 0x0f, 0x0f, 0xa8, 0xa5, 0x51, 0x02], [0x17, 0xc1, 0x24, 0x07, 0xf8, 0xf8, 0x22, 0x12], [0x71, 0x23, 0x11, 0x06, 0x65, 0x74, 0x18, 0x16],
      [0x01, 0x02, 0xd3, 0x05, 0xc9, 0x95, 0x03, 0x02], [0x61, 0x63, 0x0c, 0x00, 0x94, 0xc0, 0x33, 0xf6], [0x21, 0x72, 0x0d, 0x00, 0xc1, 0xd5, 0x56, 0x06]];
    var OPLL_NAMES = ['', 'Violino', 'Violão', 'Piano', 'Flauta', 'Clarinete', 'Oboé', 'Trompete', 'Órgão', 'Trompa', 'Sintetizador', 'Cravo', 'Vibrafone', 'Baixo sintetizado', 'Baixo acústico', 'Guitarra'];
    // bateria do modo ritmo (BD, SD, TOM, CY, HH) → notas de bateria do General MIDI
    var OPL_DRUM = [[16, 36, 'Bumbo'], [8, 38, 'Caixa'], [4, 45, 'Tom'], [2, 49, 'Prato'], [1, 42, 'Chimbal']];

    function OPLChip(kind, name, clock, nch) {
      this.kind = kind; this.chip = name; this.clock = clock; this.nch = nch;
      this.regs = [new Uint8Array(256), new Uint8Array(256)];
      this.keyed = new Uint8Array(nch); this.mcur = []; this.mseen = []; this.used = false; this.rhy = 0; this.drumSeen = false;
      // taxa interna (amostras/s) do chip: OPL/OPL2/OPLL = clock/72, OPL3 = clock/288
      this.rate = kind === 'opl3' ? clock / 288 : clock / 72;
    }
    function oplOp(R, slot) { // lê um operador dos registradores do OPL
      var o = OPL_SLOT[slot];
      return { am: R[0x20 + o] >> 7, vib: (R[0x20 + o] >> 6) & 1, egt: (R[0x20 + o] >> 5) & 1, ksr: (R[0x20 + o] >> 4) & 1, mul: R[0x20 + o] & 15,
        ksl: R[0x40 + o] >> 6, tl: R[0x40 + o] & 63, ar: R[0x60 + o] >> 4, dr: R[0x60 + o] & 15, sl: R[0x80 + o] >> 4, rr: R[0x80 + o] & 15, ws: R[0xE0 + o] & 7 };
    }
    function opllPatch(chip, ch) {
      var R = chip.regs[0], inst = R[0x30 + ch] >> 4, P = inst ? (chip.vrc7 ? VRC7_ROM : OPLL_ROM)[inst] : [R[0], R[1], R[2], R[3], R[4], R[5], R[6], R[7]];
      function op(m) {
        var b0 = P[m], ar = P[4 + m];
        return { am: b0 >> 7, vib: (b0 >> 6) & 1, egt: (b0 >> 5) & 1, ksr: (b0 >> 4) & 1, mul: b0 & 15,
          ksl: m ? P[3] >> 6 : P[2] >> 6, tl: m ? 0 : P[2] & 63,   // (RG: a portadora fica em 0: o volume do canal é à parte)
          ar: ar >> 4, dr: ar & 15, sl: P[6 + m] >> 4, rr: P[6 + m] & 15,
          ws: m ? (P[3] >> 4) & 1 : (P[3] >> 3) & 1 };
      }
      return { inst: inst, fb: P[3] & 7, ops: [op(0), op(1)] };
    }
    // OPL3: o canal está ligado em 4 operadores? (devolve o canal par 0..2 / 9..11, ou -1)
    function opl4of(chip, ch) {
      if (chip.kind !== 'opl3' || !(chip.regs[1][5] & 1)) return -1;
      var bank = ch >= 9 ? 1 : 0, c = ch % 9, en = chip.regs[1][4];
      for (var k = 0; k < 3; k++) if ((en >> (k + bank * 3)) & 1) { if (c === k) return ch; if (c === k + 3) return ch - 3; }
      return -1;
    }
    function oplSnapshot(chip, ch) {
      var snap;
      if (chip.kind === 'opll') {
        var pt = opllPatch(chip, ch);
        snap = { alg: 0, fb: pt.fb, ops: pt.ops, four: false, inst: pt.inst, sus: (chip.regs[0][0x20 + ch] >> 5) & 1 };
      } else {
        var bank = ch >= 9 ? 1 : 0, c = ch % 9, R = chip.regs[bank], s0 = OPL_CHOP[c];
        var four = opl4of(chip, ch) === ch;
        if (four) {
          var R2 = R, c2 = c + 3, t0 = OPL_CHOP[c2];
          snap = { four: true, fb: (R[0xC0 + c] >> 1) & 7, alg: (R[0xC0 + c] & 1) | ((R2[0xC0 + c2] & 1) << 1),
            ops: [oplOp(R, s0), oplOp(R, s0 + 3), oplOp(R2, t0), oplOp(R2, t0 + 3)] };
        } else snap = { four: false, fb: (R[0xC0 + c] >> 1) & 7, alg: R[0xC0 + c] & 1, ops: [oplOp(R, s0), oplOp(R, s0 + 3)] };
        // forma de onda: OPL2 só tem 4 (e só com o bit de liberar); OPL e Y8950, só seno
        snap.ops.forEach(function (o) {
          if (chip.kind === 'opl' || chip.kind === 'y8950') o.ws = 0;
          else if (chip.kind === 'opl2') o.ws = (chip.regs[0][1] & 0x20) ? o.ws & 3 : 0;
          else if (!(chip.regs[1][5] & 1)) o.ws &= 3;
        });
      }
      snap.dam = (chip.regs[0][0xBD] >> 7) & 1; snap.dvb = (chip.regs[0][0xBD] >> 6) & 1;
      return snap;
    }
    var OPL_CAR = [[1], [0, 1]], OPL_CAR4 = [[3], [0, 3], [1, 3], [0, 2, 3]];
    function oplCar(snap) { return snap.four ? OPL_CAR4[snap.alg] : OPL_CAR[snap.alg]; }
    // estado atual do canal agora: nota, volume (0..1) e pan (RG: e o TL/atenuação inteiros, para seguir volumes baixos —
    // a diferença de 0,01 no volume linear não pegava os passos abaixo de -40 dB; ida e volta do OPL2)
    function oplState(chip, ch) {
      if (ch >= chip.nch) return oplDrumState(chip, ch - chip.nch);
      var bank = ch >= 9 ? 1 : 0, c = ch % 9, R = chip.regs[bank], fnum, block, f, pan = 64, v, tl, mute = false;
      if (chip.kind === 'opll') {
        R = chip.regs[0]; fnum = R[0x10 + ch] | ((R[0x20 + ch] & 1) << 8); block = (R[0x20 + ch] >> 1) & 7;
        f = fnum * chip.rate * Math.pow(2, block) / 524288;
        tl = R[0x30 + ch] & 15; v = Math.pow(10, -tl * 3 / 20);
      } else {
        fnum = R[0xA0 + c] | ((R[0xB0 + c] & 3) << 8); block = (R[0xB0 + c] >> 2) & 7;
        f = fnum * chip.rate * Math.pow(2, block) / 1048576;
        var snap = oplSnapshot(chip, ch), car = oplCar(snap), minTL = 63;
        car.forEach(function (i) { minTL = Math.min(minTL, snap.ops[i].tl); });
        tl = minTL; v = Math.pow(10, -minTL * 0.75 / 20);
        if (chip.kind === 'opl3') { var lr = (R[0xC0 + c] >> 4) & 3; pan = lr === 1 ? 0 : lr === 2 ? 127 : 64; mute = lr === 0; }
      }
      return { n: midiOf(f), f: f, v: v, pan: pan, tl: tl, mute: mute, fn: fnum, blk: block };
    }
    // RG: bateria do modo ritmo, uma peça por canal (como no Furnace): BD = canal 7 (2 operadores), SD = op2 do canal 8,
    // TOM = op1 do 9, TC (prato) = op2 do 9, HH = op1 do 8; a altura é a do canal da peça. No OPLL o volume é o dos
    // registradores 0x36-0x38 e o timbre é fixo
    var OPLD_NAME = ['BD', 'SD', 'TOM', 'TC', 'HH'], OPLD_BIT = [16, 8, 4, 2, 1], OPLD_CH = [6, 7, 8, 8, 7];
    var OPLD_OP = [null, [7, 1], [8, 0], [8, 1], [7, 0]];   // [canal, operador] das peças de 1 operador
    function DOPL() { return { am: 0, vib: 0, egt: 0, ksr: 0, mul: 1, ksl: 0, tl: 0, ar: 15, dr: 0, sl: 0, rr: 0, ws: 0 }; }
    function oplDrumSnap(chip, k) {
      if (chip.kind === 'opll') return { alg: 0, fb: 0, four: false, ops: [DOPL(), DOPL()], inst: 16, drum: k };
      if (!k) { var s0 = oplSnapshot(chip, 6); s0.drum = 0; return s0; }
      var R = chip.regs[0], o = oplOp(R, OPL_CHOP[OPLD_OP[k][0]] + 3 * OPLD_OP[k][1]);
      if (chip.kind === 'opl' || chip.kind === 'y8950') o.ws = 0; else if (chip.kind === 'opl2') o.ws = (R[1] & 0x20) ? o.ws & 3 : 0; else if (!(chip.regs[1][5] & 1)) o.ws &= 3;
      return { alg: 0, fb: 0, four: false, ops: [o, Object.assign({}, o)], drum: k, dam: (R[0xBD] >> 7) & 1, dvb: (R[0xBD] >> 6) & 1 };
    }
    function oplDrumState(chip, k) {
      var R = chip.regs[0], c = OPLD_CH[k], fnum, block, f, tl, v;
      if (chip.kind === 'opll') {
        fnum = R[0x10 + c] | ((R[0x20 + c] & 1) << 8); block = (R[0x20 + c] >> 1) & 7; f = fnum * chip.rate * Math.pow(2, block) / 524288;
        tl = [R[0x36] & 15, R[0x37] & 15, R[0x38] >> 4, R[0x38] & 15, R[0x37] >> 4][k]; v = Math.pow(10, -tl * 3 / 20);
      } else {
        fnum = R[0xA0 + c] | ((R[0xB0 + c] & 3) << 8); block = (R[0xB0 + c] >> 2) & 7; f = fnum * chip.rate * Math.pow(2, block) / 1048576;
        if (!k) { var s0 = oplSnapshot(chip, 6), car = oplCar(s0); tl = 63; car.forEach(function (i) { tl = Math.min(tl, s0.ops[i].tl); }); }
        else tl = R[0x40 + OPL_SLOT[OPL_CHOP[OPLD_OP[k][0]] + 3 * OPLD_OP[k][1]]] & 63;
        v = Math.pow(10, -tl * 0.75 / 20);
      }
      var pan = 64, mute = false;
      if (chip.kind === 'opl3') { var lr = (R[0xC0 + c] >> 4) & 3; pan = lr === 1 ? 0 : lr === 2 ? 127 : 64; mute = lr === 0; }
      return { n: midiOf(f), f: f, v: v, pan: pan, tl: tl, mute: mute, fn: fnum, blk: block };
    }
    function oplLabel(chip, ch) { return ch >= chip.nch ? 'Bateria ' + OPLD_NAME[ch - chip.nch] : 'FM ' + (ch + 1); }
    // instantâneo do canal (melódico ou peça da bateria) com o TL das portadoras normalizado (a mais alta = 0)
    function oplSnapN(chip, ch) {
      var snap = ch >= chip.nch ? oplDrumSnap(chip, ch - chip.nch) : oplSnapshot(chip, ch);
      if (chip.kind === 'opll') return snap;
      var car = snap.drum ? [0, 1] : oplCar(snap), minTL = 63;
      car.forEach(function (i) { minTL = Math.min(minTL, snap.ops[i].tl); });
      snap.ops.forEach(function (o, i) { if (car.indexOf(i) >= 0) o.tl -= minTL; });
      return snap;
    }
    // RG: parâmetros do canal na forma dos efeitos do Furnace, para seguir mudanças no meio da nota (como no OPN).
    // OPL: 11 feedback; por operador (ordem do chip) 12-15 TL, 1A-1D ataque, 57-5A decaimento e, com o operador no valor
    // (chave + 256*op): 16 MULT, 50 AM, 51 SL, 52 RR, 53 vibrato, 54 KSL, 55 sustentar (EGT), 5B KSR, 2A forma de onda.
    // OPLL: 10 instrumento de fábrica; no do usuário, os mesmos (sem forma de onda; 12 = TL do modulador)
    function oplPk(chip, snap) {
      var p = {};
      if (chip.kind === 'opll') { if (snap.drum != null) return p; p[0x10] = snap.inst; if (snap.inst) return p; }
      if (snap.drum == null || snap.drum === 0) p[0x11] = snap.fb;
      var nop = snap.drum ? 1 : snap.ops.length;
      snap.ops.slice(0, nop).forEach(function (o, m) {
        var j = m + 1, J = j * 256;
        if (chip.kind !== 'opll' || m === 0) p[0x12 + m] = o.tl;
        p[0x1A + m] = o.ar; p[0x57 + m] = o.dr;
        p[0x16 + J] = (j << 4) | o.mul; p[0x50 + J] = (j << 4) | o.am; p[0x51 + J] = (j << 4) | o.sl; p[0x52 + J] = (j << 4) | o.rr;
        p[0x53 + J] = (j << 4) | o.vib; p[0x54 + J] = (j << 4) | o.ksl; p[0x55 + J] = (j << 4) | o.egt; p[0x5B + J] = (j << 4) | o.ksr;
        if (chip.kind === 'opl2' || chip.kind === 'opl3') p[0x2A + J] = (j << 4) | o.ws;
      });
      return p;
    }
    // o que não tem efeito no Furnace (algoritmo, 4 operadores; no OPLL meia onda e sustentar): muda o instrumento (legato)
    function oplCore(chip, snap) { return chip.kind === 'opll' ? (snap.inst ? '' : snap.ops[0].ws + '.' + snap.ops[1].ws) + '|' + (snap.sus || 0) : snap.alg + '|' + (snap.four ? 4 : 2); }
    // timbre (instrumento) do canal agora
    function oplTimbre(chip, ch, snap) {
      var car = snap.drum ? [0] : oplCar(snap);
      var key = chip.chip + '|opl|' + snap.alg + '|' + snap.fb + '|' + (snap.four ? 4 : 2) + '|' + (snap.inst || 0) + '|' + (snap.sus || 0) + '|' + (snap.drum != null ? 'd' + snap.drum : '') + '|' +
        snap.ops.map(function (o) { return [o.am, o.vib, o.egt, o.ksr, o.mul, o.ksl, o.tl, o.ar, o.dr, o.sl, o.rr, o.ws].join('.'); }).join('/');
      return col.add(key, function () {
        // afinação: se a portadora soa uma oitava acima/abaixo (MUL 0, 2, 4, 8), corrige o teclado
        var best = null;
        car.forEach(function (i) { var o = snap.ops[i]; if (!best || o.tl < best.tl) best = o; });
        var mv = OPL_MUL[best.mul], tune = [0.5, 1, 2, 4, 8].indexOf(mv) >= 0 ? -12 * Math.log2(mv) : 0;
        return { type: 'opl', oplKind: chip.kind, clock: chip.clock, rate: chip.rate, alg: snap.alg, fb: snap.fb, four: snap.four, ops: snap.ops,
          dam: snap.dam, dvb: snap.dvb, tune: tune, opllInst: chip.kind === 'opll' ? snap.inst : undefined, sus: snap.sus || 0, drum: snap.drum,
          presetName: chip.kind === 'opll' && snap.inst && snap.inst < 16 ? (chip.vrc7 ? 'Instrumento ' + snap.inst + ' do VRC7' : OPLL_NAMES[snap.inst]) : undefined };
      }, oplLabel(chip, ch), oplState(chip, ch).n, chip.chip);
    }
    // profundidade do AM (10xx) e do vibrato (17xx) do chip todo (registrador 0xBD), na ordem do tempo
    function oplLfo(chip, id, tt) {
      if (chip.kind === 'opll') return;
      var bd = chip.regs[0][0xBD], ls = chip.lfoSent || (chip.lfoSent = {});
      [[0x10, bd >> 7], [0x17, (bd >> 6) & 1]].forEach(function (x) { if (ls[x[0]] !== x[1]) { ls[x[0]] = x[1]; REC.push({ c: id, t: tt, k: 'fx', fx: x[0], v: x[1], g: 1 }); } });
    }
    function oplKey(chip, ch) {
      var snap = oplSnapN(chip, ch), lbl = oplLabel(chip, ch);
      var tbObj = oplTimbre(chip, ch, snap);
      if (REC) {
        var id = chip.chip + ' · ' + lbl, st = oplState(chip, ch);
        if (!chip.mseen[ch]) { chip.mseen[ch] = 1; mchan(id, chip.chip, lbl, ch >= chip.nch ? 'noise' : 'fm'); if (ch >= chip.nch) chip.drumSeen = true; }
        oplLfo(chip, id, t);
        var pk0 = oplPk(chip, snap);
        (chip.mpk || (chip.mpk = []))[ch] = pk0; (chip.mcore || (chip.mcore = []))[ch] = oplCore(chip, snap);
        if (chip.pend) chip.pend[ch] = null;
        var onEv = { c: id, t: t, k: 'on', n: st.n, v: st.v, pan: st.pan, mute: st.mute, tb: tbObj, fxBase: pk0, fn: st.fn, blk: st.blk };
        REC.push(onEv);
        (chip.onEv || (chip.onEv = []))[ch] = onEv;
        chip.mcur[ch] = st;
      }
    }
    function oplOff(chip, ch) {
      if (REC && chip.mcur[ch]) {
        // soltura (RR) trocada junto com o KEY OFF (52xy na linha do OFF)
        if (chip.mpk && chip.mpk[ch]) {
          var pk = oplPk(chip, oplSnapN(chip, ch)), old = chip.mpk[ch], pe = null;
          for (var kk in pk) if (pk[kk] !== old[kk] && (kk & 0xFF) === 0x52) { chip.pend = chip.pend || []; pe = pe || chip.pend[ch] || (chip.pend[ch] = { t: t, d: {} }); pe.d[kk] = pk[kk]; }
          if (pe) chip.mpk[ch] = pk;
        }
        REC.push({ c: chip.chip + ' · ' + oplLabel(chip, ch), t: t, k: 'off' }); chip.mcur[ch] = null; (chip.relT || (chip.relT = []))[ch] = t;
      }
    }
    function oplFrame(chip) {
      // (a mudança vista neste quadro aconteceu na última escrita do chip dentro dele, como no OPN)
      var ts = chip.lastW != null && chip.lastW >= (col.pft != null ? col.pft : col.ft - FRAME) && chip.lastW < col.ft ? chip.lastW : col.ft;
      if (ts < col.ft) pcmOutOfOrder = true;
      // mudanças de parâmetro esperando 1 quadro: se vier KEY ON nesse meio-tempo, eram do instrumento da próxima nota
      if (chip.pend) for (var pc = 0; pc < chip.pend.length; pc++) {
        var pd = chip.pend[pc]; if (!pd || col.ft - (pd.tf != null ? pd.tf : pd.t) < FRAME) continue;
        var pid = chip.chip + ' · ' + oplLabel(chip, pc);
        for (var pkk in pd.d) REC.push({ c: pid, t: pd.t, k: 'fx', fx: +pkk, v: pd.d[pkk] });
        pcmOutOfOrder = true; chip.pend[pc] = null;
      }
      var nAll = chip.nch + 5;
      for (var ch = 0; ch < nAll; ch++) {
        var cur = chip.mcur[ch];
        // soltura: parâmetros trocados com a nota anterior ainda soando depois do KEY OFF (até 2 s)
        if (!cur && chip.mpk && chip.mpk[ch] && chip.relT && chip.relT[ch] != null && col.ft - chip.relT[ch] < 88200) {
          var rsn = oplSnapN(chip, ch);
          if (oplCore(chip, rsn) === chip.mcore[ch]) {
            var rpk = oplPk(chip, rsn), rold = chip.mpk[ch], rdif = null;
            for (var rk in rpk) if (rpk[rk] !== rold[rk]) (rdif || (rdif = {}))[rk] = rpk[rk];
            if (rdif) {
              chip.mpk[ch] = rpk; chip.pend = chip.pend || [];
              var rpe = chip.pend[ch] || (chip.pend[ch] = { t: ts, tf: col.ft, d: {} });
              for (rk in rdif) rpe.d[rk] = rdif[rk];
            }
          }
        }
        if (!cur) continue;
        var st = oplState(chip, ch), id = chip.chip + ' · ' + oplLabel(chip, ch);
        // RG: altura/volume escritos logo depois do KEY ON, no mesmo quadro (o OPLL tem o KEY ON no mesmo registrador do
        // bloco: o jogo liga a nota e só depois escreve o F-num baixo e o volume — Columns do MSX): são da nota
        var oeS = chip.onEv && chip.onEv[ch], same = oeS && oeS.c === id && oeS.t >= (col.pft != null ? col.pft : col.ft - FRAME) && !cur.moved;
        if (Math.abs(st.n - cur.n) > 0.02 && st.f > 0) { if (same) { oeS.n = st.n; oeS.fn = st.fn; oeS.blk = st.blk; } else { REC.push({ c: id, t: ts, k: 'pitch', n: st.n, fn: st.fn, blk: st.blk }); cur.moved = 1; } cur.n = st.n; }   // (abaixo do MIDI 0 também)
        // (nota que começa calada — volume mínimo — e ganha volume no quadro seguinte: o volume é da nota; Columns liga a
        // nota com o volume 15 e só depois põe o volume)
        var silent0 = oeS && oeS.c === id && !cur.moved && cur.tl === (chip.kind === 'opll' ? 15 : 63) && oeS.t >= (col.pft != null ? col.pft : col.ft - FRAME) - FRAME * 1.05;
        if (st.tl !== cur.tl) { if (same || silent0) oeS.v = st.v; else { REC.push({ c: id, t: ts, k: 'vol', v: st.v }); cur.moved = 1; } cur.v = st.v; cur.tl = st.tl; }
        if (st.pan !== cur.pan || st.mute !== cur.mute) { REC.push({ c: id, t: ts, k: 'pan', pan: st.pan, mute: st.mute }); cur.pan = st.pan; cur.mute = st.mute; }
        if (chip.mpk && chip.mpk[ch]) {
          oplLfo(chip, id, ts);
          var sn = oplSnapN(chip, ch), core = oplCore(chip, sn), oe = chip.onEv && chip.onEv[ch];
          var pk = oplPk(chip, sn), old = chip.mpk[ch], dif = null;
          for (var kk in pk) if (pk[kk] !== old[kk]) (dif || (dif = {}))[kk] = pk[kk];
          // parâmetro trocado logo depois do KEY ON (até 15 ms): é o instrumento da nota
          if ((dif || core !== chip.mcore[ch]) && oe && oe.c === id && ts - oe.t < Math.min(661, FRAME * 0.9) && !(chip.pend && chip.pend[ch])) {
            oe.tb = oplTimbre(chip, ch, sn); oe.fxBase = pk; chip.mpk[ch] = pk; chip.mcore[ch] = core; dif = null;
          } else if (core !== chip.mcore[ch]) {
            // algoritmo (ou 4 operadores, meia onda, sustentar do OPLL) trocado: instrumento novo sem ataque
            REC.push({ c: id, t: ts, k: 'swap', n: st.n, tb: oplTimbre(chip, ch, sn), fn: st.fn, blk: st.blk });
            chip.mpk[ch] = pk; chip.mcore[ch] = core; dif = null; if (chip.pend) chip.pend[ch] = null; pcmOutOfOrder = true;
          }
          if (dif) {
            chip.mpk[ch] = pk; chip.pend = chip.pend || [];
            var pe = chip.pend[ch] || (chip.pend[ch] = { t: ts, tf: col.ft, d: {} });
            for (kk in dif) pe.d[kk] = dif[kk];
          }
        }
      }
    }
    // modo ritmo ligado/desligado: 18xx do Furnace (o sistema com bateria começa ligado). RG: muitos jogos escrevem 0 no
    // registrador do ritmo entre as batidas (Double Dragon do Master System: desliga o modo e liga de novo a cada batida)
    // — só vira 1800 quando os canais 7-9 tocam nota com o modo desligado; vai para o REC no fim, se a bateria tocou
    function oplRhythm(chip, on) {
      on = on ? 1 : 0;
      if ((chip.rhyOn || 0) === on) return;
      chip.rhyOn = on;
      if (!on) chip.rhyOffT = t;
      else if (chip.rhyFur === 0) { (chip.rhyTog || (chip.rhyTog = [])).push({ t: t, v: 1 }); chip.rhyFur = 1; }
      // canais 7-9 e a bateria trocam de papel: fecha o que estava tocando
      for (var c = 6; c < 9; c++) if (chip.keyed[c]) { oplOff(chip, c); chip.keyed[c] = 0; }
      for (var k = 0; k < 5; k++) if (chip.mcur[chip.nch + k]) oplOff(chip, chip.nch + k);
      chip.rhy = 0;
    }
    // nota melódica nos canais 7-9 com o modo ritmo desligado: no Furnace precisa do 1800
    function oplMel69(chip) {
      if (chip.rhyFur === 0) return;
      chip.rhyFur = 0; (chip.rhyTog || (chip.rhyTog = [])).push({ t: chip.rhyOffT || 0, v: 0 });
    }
    function oplDrums(chip, bits) { // modo ritmo: cada peça que bateu vira uma nota no canal dela; a que soltou, OFF
      var prev = chip.rhy || 0; chip.rhy = bits;
      if (!REC) return;
      for (var k = 0; k < 5; k++) {
        var b = OPLD_BIT[k], ch = chip.nch + k;
        if ((bits & b) && !(prev & b)) oplKey(chip, ch);
        else if (!(bits & b) && (prev & b)) oplOff(chip, ch);
      }
    }
    function oplWrite(chip, port, a, d) {
      chip.used = true; chip.lastW = t;
      var R = chip.regs[port]; R[a] = d;
      if (chip.kind === 'opll') {
        if (a === 0x0E) { oplRhythm(chip, d & 0x20); oplDrums(chip, (d & 0x20) ? d & 31 : 0); return; }
        if (a >= 0x20 && a <= 0x28) {
          var ch = a - 0x20, on = (d >> 4) & 1;
          if ((R[0x0E] & 0x20) && ch >= 6) return; // canais 7-9 viram bateria no modo ritmo
          if (on && ch >= 6) oplMel69(chip);
          if (on && !chip.keyed[ch]) oplKey(chip, ch);
          if (!on && chip.keyed[ch]) oplOff(chip, ch);
          chip.keyed[ch] = on;
        }
        return;
      }
      if (port === 0 && a === 0xBD) { oplRhythm(chip, d & 0x20); oplDrums(chip, (d & 0x20) ? d & 31 : 0); return; }
      if (a >= 0xB0 && a <= 0xB8) {
        var c = a - 0xB0, ch2 = c + port * 9, on2 = (d >> 5) & 1;
        if (ch2 >= chip.nch) return;
        if (port === 0 && (chip.regs[0][0xBD] & 0x20) && c >= 6) return;
        var p4 = opl4of(chip, ch2);
        if (p4 >= 0 && p4 !== ch2) return;    // 2ª metade de um par de 4 operadores: quem manda é o 1º canal
        if (on2 && port === 0 && c >= 6) oplMel69(chip);
        if (on2 && !chip.keyed[ch2]) oplKey(chip, ch2);
        if (!on2 && chip.keyed[ch2]) oplOff(chip, ch2);
        chip.keyed[ch2] = on2;
      }
    }
    // fim da música: as trocas do modo ritmo entram como 18xx se a bateria tocou (e 1800 no começo se os canais 7-9
    // tocaram notas antes do modo ritmo ligar)
    function oplRhyEnd(chip) {
      if (!REC || !chip.drumSeen || !chip.rhyTog) return;
      var id = chip.chip + ' · Bateria BD';
      chip.rhyTog.forEach(function (x) { REC.push({ c: id, t: x.t, k: 'fx', fx: 0x18, v: x.v, g: 1 }); });
      pcmOutOfOrder = true;
    }
    var opl = {};
    if (clk.ym3812) opl.ym3812 = new OPLChip('opl2', 'YM3812', clk.ym3812, 9);
    if (dual.ym3812) opl.ym3812b = new OPLChip('opl2', 'YM3812 #2', clk.ym3812, 9);
    if (clk.ym3526) opl.ym3526 = new OPLChip('opl', 'YM3526', clk.ym3526, 9);
    if (clk.y8950) opl.y8950 = new OPLChip('y8950', 'Y8950', clk.y8950, 9);
    if (clk.ymf262) opl.ymf262 = new OPLChip('opl3', 'YMF262', clk.ymf262, 18);

    function ch3Curto(b, p) {
      var w = 0, L3 = { 0x4F: 2, 0x50: 2, 0x68: 12, 0x90: 5, 0x91: 5, 0x92: 6, 0x93: 11, 0x94: 2, 0x95: 5 };
      p += 3;
      for (var g = 0; g < 4000 && w < 132 && p < b.length; g++) {
        var c = b[p];
        if (c === 0x66) return false;
        if (c === 0x52 && b[p + 1] === 0x27 && !(b[p + 2] & 0xC0)) return true;
        if (c === 0x67) { p += 7 + (u32(b, p + 3) & 0x7FFFFFFF); continue; }
        if (c === 0x61) { w += b[p + 1] | (b[p + 2] << 8); p += 3; continue; }
        if (c === 0x62) { w += 735; p++; continue; }
        if (c === 0x63) { w += 882; p++; continue; }
        if (c >= 0x70 && c <= 0x7F) { w += (c & 15) + 1; p++; continue; }
        if (c >= 0x80 && c <= 0x8F) { w += c & 15; p++; continue; }
        p += L3[c] || (c >= 0x30 && c <= 0x3F ? 2 : c >= 0x40 && c <= 0x5F ? 3 : c >= 0xA0 && c <= 0xBF ? 3 : c >= 0xC0 && c <= 0xDF ? 4 : c >= 0xE0 ? 5 : 1);
      }
      return false;
    }
    // o DAC desliga logo depois do ataque, na mesma rajada (Alien 3)? então é uma nota comum
    function dacSai(b, p) {
      p += 3;
      for (var w = 0, g = 0; g < 400 && w < 350 && p < b.length; g++) {
        var c = b[p];
        if (c === 0x52 && b[p + 1] === 0x2B) return !(b[p + 2] & 0x80);
        if (c === 0x52 || c === 0x53) p += 3;
        else if (c === 0x50 || c === 0x4F) p += 2;
        else if (c === 0x61) { w += b[p + 1] | (b[p + 2] << 8); p += 3; }
        else if (c >= 0x70 && c <= 0x7F) { w += (c & 15) + 1; p++; }
        else if (c >= 0x80 && c <= 0x8F) { w += c & 15; p++; }
        else return false;
      }
      return false;
    }
    // o DAC religa (ou a tecla do FM 6 muda) em menos de um quadro? então não dá para ouvir a nota de baixo
    function dacVolta(b, p) {
      var w = 0, L3 = { 0x4F: 2, 0x50: 2, 0x68: 12, 0x90: 5, 0x91: 5, 0x92: 6, 0x93: 11, 0x94: 2, 0x95: 5 };
      p += 3;
      for (var g = 0; g < 4000 && w < 735 && p < b.length; g++) {
        var c = b[p];
        if (c === 0x66) return true;
        if (c === 0x52 && ((b[p + 1] === 0x2B && (b[p + 2] & 0x80)) || (b[p + 1] === 0x28 && (b[p + 2] & 0xF7) === 6))) return true;   // (reapertar tecla já presa não é nota nova: Puggsy)
        if (c === 0x67) { p += 7 + (u32(b, p + 3) & 0x7FFFFFFF); continue; }
        if (c === 0x61) { w += b[p + 1] | (b[p + 2] << 8); p += 3; continue; }
        if (c === 0x62) { w += 735; p++; continue; }
        if (c === 0x63) { w += 882; p++; continue; }
        if (c >= 0x70 && c <= 0x7F) { w += (c & 15) + 1; p++; continue; }
        if (c >= 0x80 && c <= 0x8F) { w += c & 15; p++; continue; }
        p += L3[c] || (c >= 0x30 && c <= 0x3F ? 2 : c >= 0x40 && c <= 0x5F ? 3 : c >= 0xA0 && c <= 0xBF ? 3 : c >= 0xC0 && c <= 0xDF ? 4 : c >= 0xE0 ? 5 : 1);
      }
      return false;
    }
    function opnWrite(chip, port, a, d) {
      chip.used = true; chip.lastW = t;
      chip.regs[port][a] = d;
      opnGlob(chip, port, a, d);
      // pan do canal 6 com o DAC ligado: vale para a percussão (Alien 3 joga cada batida para um lado); L e R desligados é o jogo
      // calando o canal entre as batidas
      if (REC && port === 1 && a === 0xB6 && chip.chip === 'YM2612' && chip.dac && (d & 0xC0) && (d >> 6) !== chip.panDac) {
        if (chip.panDac != null || (d >> 6) !== 3) REC.push({ c: 'YM2612 · DAC', t: t, k: 'pan', pan: [64, 127, 0, 64][d >> 6] });
        chip.panDac = d >> 6;
      }
      if (port === 0 && a === 0x2B) {
        // RG: o DAC toca por cima do FM 6 sem soltar a tecla: ao desligar, a nota que ficou por baixo volta a soar (Wiz 'n' Liz,
        // Puggsy, Lotus II, Zool). A que foi atacada com o DAC ligado entra aqui, quando começa a ser ouvida
        var dac0 = chip.dac; chip.dac = !!(d & 0x80);
        if (dac0 && !chip.dac && REC && chip.chip === 'YM2612' && chip.keyed[5] && !dacVolta(b, p)) {
          var alg6 = chip.regs[1][0xB2] & 7, tl6 = 127; CARRIERS[alg6].forEach(function (o) { tl6 = Math.min(tl6, chip.regs[1][0x40 + OPN_OFF[o] + 2] & 127); });
          if (tl6 < 0x60 && (chip.regs[1][0xB6] & 0xC0)) { chip.volta = !!chip.mcur[5]; fmKey(chip, 5); chip.volta = false; if (DS) (DS.fm6 = DS.fm6 || []).push(t); }
        }
      }
      if (DS && port === 0 && a === 0x2A && chip.chip === 'YM2612' && chip.dac) dsPush(t, d);
      // canal 3 em modo especial (bits 6-7 do 0x27): os 4 operadores viram vozes separadas
      if (port === 0 && a === 0x27) {
        var sp = (d & 0xC0) !== 0;
        // ligado e desligado em menos de 3 ms, a cada tique (Sonic 3D, Little Money Avenue): a nota toca no modo normal
        if (sp && !chip.ch3sp && chip.chip === 'YM2612' && ch3Curto(b, p)) sp = false;
        if (sp !== !!chip.ch3sp) {
          if (chip.ch3sp) { for (var eo = 0; eo < 4; eo++) ext3Off(chip, eo); chip.ext3bits = 0; }
          else if (chip.keyed[2]) { fmOff(chip, 2); chip.keyed[2] = 0; }
          chip.ch3sp = sp;
          // RG: YM2203, YM2612, YM2608 e YM2610 vão para o Furnace no sistema de canal 3 estendido (FM 3 OP1-OP4): a troca
          // de modo vai em 18xx
          if (sp) chip.ext3Used = true;
          if (REC) REC.push({ c: chip.chip + ' · FM 3', t: t, k: 'fx', fx: 0x18, v: sp ? 1 : 0, g: 1 });
        }
      }
      if (port === 0 && a === 0x28) {
        var c = d & 7, ch = c >= 4 ? c - 1 : c;
        if (c === 3 || c === 7 || ch >= chip.nch) return;
        var on = (d >> 4) & 15;
        if (ch === 2 && chip.ch3sp && chip.kind !== 'opm') { ext3Key(chip, on); chip.keyed[2] = on ? 1 : 0; return; }
        if (on && !chip.keyed[ch] && !(chip.dac && ch === 5 && chip.chip === 'YM2612')) fmKey(chip, ch);
        // nota pressionada com o DAC ligado: não se ouve agora, mas pode aparecer quando ele desligar, já no meio da queda
        else if (on && !chip.keyed[ch] && REC) { chip.sobK = !dacSai(b, p); fmKey(chip, ch); chip.sobK = false; }
        if (DS && on && ch === 5 && chip.chip === 'YM2612' && !chip.keyed[5]) (DS.fm6 = DS.fm6 || []).push(t);   // (separa os blocos do DAC)
        if (!on && chip.keyed[ch]) fmOff(chip, ch);
        chip.keyed[ch] = on ? 1 : 0;
      }
    }
    function opmWrite(chip, a, d) {
      chip.used = true; chip.lastW = t;
      if (a === 0x19) { if (d & 0x80) chip.pmd = d & 127; else chip.amd = d & 127; }
      chip.regs[0][a] = d;
      if (a === 0x08) {
        var ch = d & 7, on = (d >> 3) & 15;
        if (on && !chip.keyed[ch]) fmKey(chip, ch);
        if (!on && chip.keyed[ch]) fmOff(chip, ch);
        chip.keyed[ch] = on ? 1 : 0;
      }
    }

    // ── SN76489 ──
    // SN76489 (um objeto por chip: a música pode ter dois)
    function makeSN(name) {
      // período 0: no PSG da Sega vale 1 (frequência máxima); no SN da TI vale 0x400 (bit 0 das flags, VGM 1.51+)
      var o = { clock: clk.sn, att: [15, 15, 15, 15], per: [0, 0, 0, 0], latch: 0, ltype: 0, noise: 0, ch: [],
        zero: ver >= 0x151 && b.length > 0x2B && (b[0x2B] & 1) ? 1024 : 1 };
      for (var i = 0; i < 4; i++) { var pc = new PSGChan(col, i < 3 ? 'PSG ' + (i + 1) : 'Ruído', name, REC); mchan(pc.id, pc.chip, pc.label, i < 3 ? 'psg' : 'noise'); o.ch.push(pc); chans.push(pc); }
      return o;
    }
    var sn = clk.sn ? makeSN('SN76489') : null;
    var sn2 = dual.sn ? makeSN('SN76489 #2') : null;
    function snVol(a) { return a >= 15 ? 0 : Math.pow(10, -2 * a / 20); }
    function snUpdate(sn) {
      for (var i = 0; i < 3; i++) {
        var c = sn.ch[i], p = sn.per[i] || sn.zero;   // período 0: 1024 no chip da TI, 1 (mudo) no PSG da Sega (cabeçalho 0x2B)
        c.vol = p <= 1 ? 0 : snVol(sn.att[i]); c.freq = sn.clock / (32 * p);
        c.wave = { k: 'pulse', ck: 'sn', duty: 2 };
      }
      var n = sn.ch[3]; n.vol = snVol(sn.att[3]);
      n.wave = { k: 'noise', ck: 'sn', nmode: (sn.noise & 4) ? 'white' : 'periodic', nrate: sn.noise & 3, c3: (sn.noise & 3) === 3,
        tf: (sn.noise & 3) === 3 ? sn.clock / (32 * (sn.per[2] || sn.zero)) : 0 };
      n.freq = 0;
    }
    function snWrite(d, sn) {
      if (d & 0x80) sn.ch[(d >> 5) & 3].lastW = t; else if (sn.ch[sn.latch]) sn.ch[sn.latch].lastW = t;
      // RG: silêncio curto entre notas (atenuação 15 e volta dentro do mesmo quadro): guarda as duas horas, senão o
      // leitor (que olha uma vez por quadro) não via a pausa (Gauntlet IV: o PSG cala 17 ms antes de cada nota)
      function snAtt(ch, v) {
        var c = sn.ch[ch], old = sn.att[ch]; sn.att[ch] = v;
        if (old < 15 && v === 15) c.offW = t;
        else if (old === 15 && v < 15 && c.offW != null && c.prevVol > 0.001) { c.gap = { off: c.offW, on: t }; c.trig = true; }
      }
      if (d & 0x80) {
        sn.latch = (d >> 5) & 3; sn.ltype = (d >> 4) & 1;
        if (sn.ltype) snAtt(sn.latch, d & 15);
        else if (sn.latch === 3) { sn.noise = d & 7; sn.ch[3].trig = true; }
        else sn.per[sn.latch] = (sn.per[sn.latch] & 0x3F0) | (d & 15);
      } else {
        if (sn.ltype) snAtt(sn.latch, d & 15);
        else if (sn.latch < 3) sn.per[sn.latch] = (sn.per[sn.latch] & 15) | ((d & 63) << 4);
        else { sn.noise = d & 7; sn.ch[3].trig = true; }
      }
      snUpdate(sn);
    }

    // ── NES APU ──
    var nes = null;
    var LEN = [10, 254, 20, 2, 40, 4, 80, 6, 160, 8, 60, 10, 14, 12, 26, 14, 12, 16, 24, 18, 48, 20, 96, 22, 192, 24, 72, 26, 16, 28, 32, 30];
    var NNOISE = [4, 8, 16, 32, 64, 96, 128, 160, 202, 254, 380, 508, 762, 1016, 2034, 4068];
    if (clk.nes) {
      // (os canais começam ligados: o Legacy of the Wizard nunca escreve em $4015 e saía "sem notas")
      nes = { clock: clk.nes, r: new Uint8Array(32), en: 15, ch: [], env: [], len: [0, 0, 0, 0], lin: 0, linReload: false, per: [0, 0], sw: [{ r: false, d: 0 }, { r: false, d: 0 }], q: 0,
        qs: Math.abs(clk.nes - 1662607) < 5000 ? 220.5 : 183.75, tq: Math.abs(clk.nes - 1662607) < 5000 ? 220.5 : 183.75 };
      ['Pulso 1', 'Pulso 2', 'Triângulo', 'Ruído NES'].forEach(function (l) { var pc = new PSGChan(col, l, 'NES APU', REC); mchan(pc.id, pc.chip, l, /Ruído/.test(l) ? 'noise' : 'psg'); nes.ch.push(pc); chans.push(pc); });
      for (var k = 0; k < 4; k++) nes.env.push({ v: 0, d: 0, s: false });
    }
    // DMC: samples de 1 bit (delta) lidos da memória do NES (bloco de dados 0xC2 do VGM)
    var DMC_RATE = [428, 380, 340, 320, 286, 254, 226, 214, 190, 160, 142, 128, 106, 84, 72, 54];
    var nesRam = null, dmcCh = null, dmcUntil = 0;
    function nesBloco(b, p, bsz) { if (!nesRam) nesRam = new Uint8Array(0x10000); var na = b[p + 7] | (b[p + 8] << 8); nesRam.set(b.subarray(p + 9, p + 7 + bsz).subarray(0, 0x10000 - na), na); }
    // muitos VGMs trazem os bytes do sample logo DEPOIS da escrita que o dispara, no mesmo instante (o chip só os lê
    // conforme toca): sem olhar à frente, a 1ª batida saía muda ou com o sample anterior
    function nesBlocoDepois(b, p) {
      for (var q = 0; q < 12; q++) {
        if (b[p] === 0x67) { var z = u32(b, p + 3) & 0x7FFFFFFF; if (b[p + 2] === 0xC2 && z > 2) nesBloco(b, p, z); p += 7 + z; }
        else if (b[p] === 0xB4 && b[p + 1] !== 0x15) p += 3;
        else break;
      }
    }
    function dmcStart() {
      if (!nesRam) return;
      var st = 0xC000 + nes.r[0x12] * 64, len = nes.r[0x13] * 16 + 1, lvl = nes.r[0x11] & 127, loop = !!(nes.r[0x10] & 0x40);
      var rate = nes.clock / DMC_RATE[nes.r[0x10] & 15];
      if (!dmcCh) dmcCh = pcmChanSet('NES APU', 1, 'DPCM')[0];
      // RG: os bytes originais (o Furnace usa direto como DPCM: refazer a partir do som decodificado mudava o sample); a
      // identidade é o conteúdo (o jogo pode trocar o banco de memória no mesmo endereço) e a taxa vai na nota
      var raw = new Uint8Array(len), hh = 5381; for (var ri = 0; ri < len; ri++) { var ra = st + ri; if (ra > 0xFFFF) ra -= 0x8000; raw[ri] = nesRam[ra]; hh = ((hh * 33) ^ raw[ri]) >>> 0; }
      var s = pcmSample('NES APU', len + ':' + hh + ':' + (nes.r[0x10] & 0x40), function () {
        var out = new Float32Array(len * 8), v = lvl, o = 0;
        for (var i = 0; i < len; i++) { var by = raw[i]; for (var k = 0; k < 8; k++) { if ((by >> k) & 1) { if (v <= 125) v += 2; } else if (v >= 2) v -= 2; out[o++] = (v - 64) / 64; } }
        return { data: out, loop: loop ? 0 : -1, raw: raw, rawK: 1 };
      }, rate);
      dmcCh.keyOn(s, rate, 1); if (s && dmcCh.lastEv) dmcCh.lastEv.dmc = nes.r[0x10] & 15;
      dmcUntil = loop ? 1e15 : t + len * 8 / rate * 44100;
    }
    // ── canal extra do Famicom Disk System (FDS): onda desenhada de 64 passos (6 bits) com envelope de volume ──
    var fds = null;
    function fdsInit() {
      if (fds) return;
      fds = { w: new Uint8Array(64), ww: false, freq: 0, halt: true, envHalt: false, envDis: true, envUp: false, envSpd: 0, envOut: 0, envT: 0, mes: 0xE8, mv: 0, ch: null };
      fds.ch = new PSGChan(col, 'FDS', 'NES FDS', REC); mchan(fds.ch.id, fds.ch.chip, fds.ch.label, 'psg'); chans.push(fds.ch);
    }
    if (clk.nes && (u32(b, 0x84) & 0x80000000)) fdsInit();
    function fdsWrite(a, d) {   // VGM: 0x20-0x3E = $4080-$409E, 0x3F = $4023, 0x40-0x7F = $4040-$407F (onda)
      fdsInit();
      if (a >= 0x40) { if (fds.ww) fds.w[a - 0x40] = d & 63; return; }
      if (a === 0x3F) return;
      switch (a - 0x20) {
        case 0: fds.envDis = !!(d & 0x80); fds.envUp = !!(d & 0x40); fds.envSpd = d & 63; fds.envT = 0; if (fds.envDis) fds.envOut = fds.envSpd; break;
        case 2: fds.freq = (fds.freq & 0xF00) | d; break;
        case 3: fds.freq = (fds.freq & 0xFF) | ((d & 15) << 8); var wasH = fds.halt; fds.halt = !!(d & 0x80); fds.envHalt = !!(d & 0x40); if (wasH && !fds.halt) fds.ch.trig = true; break;
        case 9: fds.ww = !!(d & 0x80); fds.mv = d & 3; break;
        case 10: fds.mes = d; fds.envT = 0; break;
      }
    }
    function fdsFrame() {
      var cpu = nes ? nes.clock : 1789773;
      if (!fds.envDis && !fds.envHalt && !fds.halt && fds.mes) {
        fds.envT += cpu / 60; var per = (fds.envSpd + 1) * fds.mes * 8;
        while (fds.envT >= per) { fds.envT -= per; if (fds.envUp) { if (fds.envOut < 32) fds.envOut++; } else if (fds.envOut > 0) fds.envOut--; }
      }
      var pc = fds.ch, vol = Math.min(32, fds.envOut) / 32 * [1, 2 / 3, 0.5, 0.4][fds.mv];
      pc.vol = fds.halt || !fds.freq ? 0 : vol;
      pc.freq = cpu * fds.freq / 65536 / 64;
      var tbl = []; for (var i = 0; i < 32; i++) tbl.push(Math.round((fds.w[i * 2] + fds.w[i * 2 + 1]) / 2 * 15 / 63));
      pc.wave = { k: 'wave', ck: 'fds', tbl: tbl, duty: null, raw: Array.prototype.slice.call(fds.w), rmax: 63 };
    }
    // RG: o APU anda no tempo certo (contador de quadro a 240 Hz, zerado pelo $4017): envelope, contador de duração, contador
    // linear e o sweep de hardware, que antes não existia aqui (deslizes por hardware saíam como nota parada)
    function nesHw(c, b0) { var r0 = nes.r[b0]; if (r0 & 0x10) return null; var m = (r0 >> 4) & 2, l = m ? 1 : nes.r[b0 + 3] >> 3; return { m: m, p: r0 & 15, l: l, k: m + ':' + (r0 & 15) + ':' + l + ':' + (c < 2 ? nes.per[c] >> 8 : '') }; }
    function nesAlvo(c) { var s = nes.r[c * 4 + 1], ch = nes.per[c] >> (s & 7); return (s & 8) ? nes.per[c] - ch - (c === 0 ? 1 : 0) : nes.per[c] + ch; }
    function nesQuarto() {
      for (var c = 0; c < 4; c++) { if (c === 2) continue; var e = nes.env[c], r0 = nes.r[c * 4]; if (e.s) { e.s = false; e.v = 15; e.d = r0 & 15; } else if (e.d-- <= 0) { e.d = r0 & 15; if (e.v) e.v--; else if (r0 & 0x20) e.v = 15; } }
      if (nes.linReload) nes.lin = nes.r[8] & 127; else if (nes.lin > 0 && !--nes.lin) nes.linT = nes.tq;
      if (!(nes.r[8] & 0x80)) nes.linReload = false;
    }
    function nesMeio() {
      for (var c = 0; c < 4; c++) if (!(c === 2 ? nes.r[8] & 0x80 : nes.r[c * 4] & 0x20) && nes.len[c] > 0) nes.len[c]--;
      for (c = 0; c < 2; c++) {
        var s = nes.r[c * 4 + 1], w = nes.sw[c];
        if (w.d === 0 && (s & 0x80) && (s & 7) && nes.per[c] >= 8 && nesAlvo(c) <= 0x7FF) nes.per[c] = Math.max(0, nesAlvo(c));
        if (w.d === 0 || w.r) { w.d = (s >> 4) & 7; w.r = false; } else w.d--;
      }
    }
    // meio do quadro: envelope, duração e contador linear do hardware mudam até 4 vezes por quadro. No fim do quadro uma batida
    // curta já tinha sumido (e a nota se perdia); o valor do meio é o que melhor representa o quadro
    function nesFoto() { nes.em = [0, 1, 2, 3].map(function (c) { return { v: c === 2 ? 0 : nes.env[c].s ? 15 : nes.env[c].v, l: nes.len[c] > 0, t: nes.lin > 0 || (nes.linReload && (nes.r[8] & 127) > 0) }; }); }
    function nesAnda(T, fimQ) { var mid = fimQ - FRAME * 0.5; if (!nes.em && T >= mid) { nesAnda0(mid); nesFoto(); } nesAnda0(T); }
    function nesAnda0(T) { while (nes.tq <= T) { nesQuarto(); if (nes.q & 1) nesMeio(); nes.q = (nes.q + 1) & 3; nes.tq += nes.qs; } }
    function nesWrite(a, d) {
      if (a >= 0x20) { fdsWrite(a, d); return; }
      if (a > 0x17) return;
      nesAnda(t, nextFrame);
      if (a === 0x15) { if (!(d & 0x10)) { if (dmcCh) dmcCh.keyOff(); dmcUntil = 0; } else if (t >= dmcUntil) { nes.r[0x15] = d; dmcStart(); } }
      nes.r[a] = d;
      var ch = a >> 2;
      if (a === 0x15) { if (nes.em) nes.em = [null, null, null, null]; nes.en = d; for (var i = 0; i < 4; i++) if (!(d & (1 << i))) nes.len[i] = 0; return; }
      if (a === 0x17) { nes.q = 0; nes.tq = t + nes.qs; if (d & 0x80) { nesQuarto(); nesMeio(); } return; }
      if (a < 8) { if ((a & 3) === 1) nes.sw[ch].r = true; else if ((a & 3) === 2) nes.per[ch] = (nes.per[ch] & 0x700) | d; else if ((a & 3) === 3) nes.per[ch] = (nes.per[ch] & 0xFF) | ((d & 7) << 8); }
      if (ch < 4 && (a & 3) === 3) {
        if (nes.em) nes.em[ch] = null;   // religado depois do meio: vale o estado do fim
        if (nes.en & (1 << ch)) nes.len[ch] = LEN[d >> 3];
        if (ch === 2) nes.linReload = true; else nes.env[ch].s = true;
        nes.ch[ch].trig = true;
      }
    }
    function nesFrame() {
      nesAnda(col.ft, col.ft);
      // (envelope religado ou contador linear recarregado que ainda não chegou ao próximo quarto de quadro: já vale)
      var c;
      for (c = 0; c < 4; c++) {
        var pc = nes.ch[c], b0 = c * 4, em = c !== 2 && nes.em && nes.em[c], on = (nes.en & (1 << c)) && (em ? em.l : nes.len[c] > 0);
        if (c < 2) {
          var t = nes.per[c];
          var vv = (nes.r[b0] & 0x10) ? (nes.r[b0] & 15) : em ? em.v : nes.env[c].s ? 15 : nes.env[c].v;
          pc.vol = (on && t >= 8 && ((nes.r[b0 + 1] & 8) || nesAlvo(c) <= 0x7FF)) ? vv / 15 : 0; pc.freq = nes.clock / (16 * (t + 1));
          pc.wave = { k: 'pulse', ck: 'nes', duty: nes.r[b0] >> 6, hw: nesHw(c, b0) }; if (pc.wave.hw && on && pc.vol === 0 && (nes.r[b0] & 0x20) && t >= 8) pc.vol = 1 / 15;
        } else if (c === 2) {
          var tt = nes.r[10] | ((nes.r[11] & 7) << 8);
          pc.vol = (on && (nes.lin > 0 || (nes.linReload && (nes.r[8] & 127))) && tt >= 2) ? 1 : 0; pc.freq = nes.clock / (32 * (tt + 1));
          pc.wave = { k: 'tri', ck: 'nes', duty: null }; pc.meioT = nes.linT || 0; pc.meio = !!(nes.em && nes.em[2] && nes.em[2].t && nes.em[2].l && (nes.en & 4) && tt >= 2);
        } else {
          var nv = (nes.r[12] & 0x10) ? (nes.r[12] & 15) : em ? em.v : nes.env[3].s ? 15 : nes.env[3].v;
          pc.vol = on ? nv / 15 : 0;
          pc.wave = { k: 'noise', ck: 'nes', nmode: (nes.r[14] & 0x80) ? 'periodic' : 'white', nrate: nes.r[14] & 15, hw: nesHw(3, 12) }; if (pc.wave.hw && on && pc.vol === 0 && (nes.r[12] & 0x20)) pc.vol = 1 / 15;
          pc.freq = nes.clock / NNOISE[nes.r[14] & 15];
        }
      }
      nes.em = null;
    }

    // ── Game Boy (DMG) ──
    var gb = null;
    if (clk.gb) {
      gb = { r: new Uint8Array(0x30), ch: [], env: [], len: [0, 0, 0, 0] };
      ['Pulso 1', 'Pulso 2', 'Onda', 'Ruído GB'].forEach(function (l) { var pc = new PSGChan(col, l, 'Game Boy', REC); mchan(pc.id, pc.chip, l, /Ruído/.test(l) ? 'noise' : 'psg'); gb.ch.push(pc); chans.push(pc); });
      for (var g = 0; g < 4; g++) gb.env.push({ v: 0, acc: 0, on: false });
    }
    function gbWrite(a, d) {
      if (a >= 0x30) return;
      gb.r[a] = d;
      var trigRegs = { 0x04: 0, 0x09: 1, 0x0E: 2, 0x13: 3 };
      if (a in trigRegs && (d & 0x80)) {
        var c = trigRegs[a], e = gb.env[c];
        e.on = true; e.acc = 0;
        if (c !== 2) { var nr2 = gb.r[[0x02, 0x07, 0, 0x11][c]]; e.v = nr2 >> 4; if ((nr2 & 0xF8) === 0) e.on = false; }
        else e.on = !!(gb.r[0x0A] & 0x80);
        var lr = [0x01, 0x06, 0x0B, 0x10][c];
        gb.len[c] = c === 2 ? 256 - gb.r[lr] : 64 - (gb.r[lr] & 63);
        gb.ch[c].trig = true;
      }
    }
    function gbFrame() {
      for (var c = 0; c < 4; c++) {
        var e = gb.env[c];
        if (c !== 2) {
          var nr2 = gb.r[[0x02, 0x07, 0, 0x11][c]], per = nr2 & 7;
          if (per && e.on) { e.acc += 64 / 60; while (e.acc >= per) { e.acc -= per; if (nr2 & 8) { if (e.v < 15) e.v++; } else if (e.v > 0) e.v--; } }
        }
        var lenEn = gb.r[[0x04, 0x09, 0x0E, 0x13][c]] & 0x40;
        if (lenEn && gb.len[c] > 0) { gb.len[c] -= 256 / 60; if (gb.len[c] <= 0) { gb.len[c] = 0; e.on = false; } }
      }
      for (c = 0; c < 2; c++) {
        var b0 = c ? 0x05 : 0x00, x = gb.r[b0 + 3] | ((gb.r[b0 + 4] & 7) << 8);
        gb.ch[c].vol = gb.env[c].on ? gb.env[c].v / 15 : 0; gb.ch[c].freq = 131072 / (2048 - x);
        gb.ch[c].wave = { k: 'pulse', ck: 'gb', duty: gb.r[b0 + 1] >> 6 };
      }
      var wx = gb.r[0x0D] | ((gb.r[0x0E] & 7) << 8), lvl = (gb.r[0x0C] >> 5) & 3;
      var tbl = []; for (var i = 0; i < 16; i++) { tbl.push(gb.r[0x20 + i] >> 4); tbl.push(gb.r[0x20 + i] & 15); }
      gb.ch[2].vol = (gb.env[2].on && (gb.r[0x0A] & 0x80)) ? [0, 1, 0.5, 0.25][lvl] : 0;
      gb.ch[2].freq = 65536 / (2048 - wx);
      gb.ch[2].wave = { k: 'wave', ck: 'gb', tbl: tbl, duty: null, raw: tbl.slice(), rmax: 15 };
      var n3 = gb.r[0x12];
      gb.ch[3].vol = gb.env[3].on ? gb.env[3].v / 15 : 0;
      gb.ch[3].wave = { k: 'noise', ck: 'gb', nmode: (n3 & 8) ? 'periodic' : 'white', nrate: n3 >> 4 };
      gb.ch[3].freq = 0;
    }

    // ── HuC6280 (PC Engine / TurboGrafx-16): 6 canais de onda desenhada (32 passos de 5 bits); 5 e 6 também fazem ruído ──
    var huc = null;
    if (clk.huc) {
      huc = { clock: clk.huc, sel: 0, main: 0xFF, ch: [], c: [] };
      for (var hh = 0; hh < 6; hh++) {
        var hp = new PSGChan(col, 'Canal ' + (hh + 1), 'HuC6280', REC); mchan(hp.id, hp.chip, hp.label, 'psg'); huc.ch.push(hp); chans.push(hp);
        huc.c.push({ freq: 0, ctl: 0, bal: 0xFF, wave: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], idx: 0, noise: 0 });
      }
    }
    function hucWrite(a, d) {
      if (a === 0) { huc.sel = d & 7; return; }
      if (a === 1) { huc.main = d; return; }
      if (huc.sel > 5) return;
      var c = huc.c[huc.sel];
      if (a === 2) c.freq = (c.freq & 0xF00) | d;
      else if (a === 3) c.freq = (c.freq & 0xFF) | ((d & 15) << 8);
      else if (a === 4) {
        if ((c.ctl & 0x40) && !(d & 0x40)) c.idx = 0;          // saiu do modo DDA: volta ao começo da onda
        if (!(c.ctl & 0x80) && (d & 0x80)) huc.ch[huc.sel].trig = true;
        c.ctl = d;
      }
      else if (a === 5) c.bal = d;
      else if (a === 6) { if (!(c.ctl & 0x40)) { c.wave[c.idx & 31] = d & 31; c.idx = (c.idx + 1) & 31; } }
      else if (a === 7) { if (huc.sel >= 4) c.noise = d; }
    }
    function hucFrame() {
      var m = Math.max(huc.main >> 4, huc.main & 15);
      for (var i = 0; i < 6; i++) {
        var c = huc.c[i], pc = huc.ch[i];
        var on = (c.ctl & 0x80) && !(c.ctl & 0x40), vol = c.ctl & 31, bl = Math.max(c.bal >> 4, c.bal & 15);
        // 1,5 dB por passo no volume do canal; 3 dB por passo no balanço e no volume geral
        var att = (31 - vol) * 1.5 + (15 - bl) * 3 + (15 - m) * 3;
        pc.vol = on && vol && bl && m ? Math.pow(10, -att / 20) : 0;
        if (i >= 4 && (c.noise & 0x80)) { pc.wave = { k: 'noise', ck: 'pce', nmode: 'white', nrate: c.noise & 31 }; pc.freq = 0; }
        else {
          pc.freq = huc.clock / (32 * (c.freq || 0x1000));
          pc.wave = { k: 'wave', ck: 'pce', tbl: c.wave.map(function (x) { return Math.round(x * 15 / 31); }), duty: null, raw: c.wave.slice(), rmax: 31 };
        }
      }
    }

    // ── K051649 / K052539 (SCC da Konami, cartuchos de MSX): 5 canais de onda desenhada (32 passos de 8 bits) ──
    var scc = null;
    if (hclk(0x9C)) {
      var sccName = (u32(b, 0x9C) & 0x80000000) ? 'K052539' : 'K051649';
      scc = { clock: hclk(0x9C), plus: sccName === 'K052539', w: [], per: [0, 0, 0, 0, 0], vol: [0, 0, 0, 0, 0], key: 0, ch: [] };
      for (var si = 0; si < 5; si++) {
        var spc = new PSGChan(col, 'Canal ' + (si + 1), sccName, REC); mchan(spc.id, spc.chip, spc.label, 'psg'); scc.ch.push(spc); chans.push(spc);
        scc.w.push(new Int8Array(32));
      }
    }
    function sccWrite(port, a, d) {
      if (port === 0 || port === 4) {          // forma de onda (no SCC comum, o canal 5 usa a onda do 4)
        var wc = a >> 5; if (wc > 4 || (port === 0 && wc > 3)) return;
        scc.w[wc][a & 31] = (d << 24) >> 24;
        if (port === 0 && !scc.plus && wc === 3) scc.w[4][a & 31] = (d << 24) >> 24;
      } else if (port === 1) {                  // frequência (12 bits)
        var fc = a >> 1; if (fc > 4) return;
        scc.per[fc] = (a & 1) ? (scc.per[fc] & 0xFF) | ((d & 15) << 8) : (scc.per[fc] & 0xF00) | d;
      } else if (port === 2) { if (a < 5) scc.vol[a] = d & 15; }
      else if (port === 3) {                    // liga / desliga
        for (var i = 0; i < 5; i++) if ((d & (1 << i)) && !(scc.key & (1 << i))) scc.ch[i].trig = true;
        scc.key = d;
      }
    }
    function sccFrame() {
      for (var i = 0; i < 5; i++) {
        var pc = scc.ch[i], on = (scc.key & (1 << i)) && scc.per[i] > 8;
        pc.vol = on ? scc.vol[i] / 15 : 0;
        pc.freq = scc.clock / (32 * (scc.per[i] + 1));
        pc.wave = { k: 'wave', ck: 'scc', tbl: Array.prototype.map.call(scc.w[i], function (x) { return Math.round((x + 128) * 15 / 255); }), duty: null, raw: Array.prototype.map.call(scc.w[i], function (x) { return x + 128; }), rmax: 255 };
      }
    }

    // ── VRC6 (Konami, cartucho do Famicom): 2 pulsos com 8 larguras (1/16 a 8/16) e 1 dente de serra ──
    // (só vem de NSF: o conversor grava como comando 0xD7 aa dd, aa = canal × 16 + registrador)
    var vrc6 = null;
    function vrc6Init() {
      vrc6 = { clock: (clk.nes || 1789773), r: [new Uint8Array(3), new Uint8Array(3), new Uint8Array(3)], ch: [] };
      ['Pulso 1', 'Pulso 2', 'Serra'].forEach(function (l) { var pc = new PSGChan(col, l, 'VRC6', REC); mchan(pc.id, pc.chip, l, 'psg'); vrc6.ch.push(pc); chans.push(pc); });
    }
    function vrc6Write(a, d) {
      var c = a >> 4, k = a & 15; if (c > 2 || k > 2) return;
      var was = vrc6.r[c][2] & 0x80; vrc6.r[c][k] = d;
      if (k === 2 && (d & 0x80) && !was) vrc6.ch[c].trig = true;
    }
    var SAW7 = []; for (var sw = 0; sw < 32; sw++) SAW7.push(Math.round(Math.floor(sw * 7 / 32) * 15 / 6));
    function vrc6Frame() {
      for (var c = 0; c < 3; c++) {
        var R = vrc6.r[c], pc = vrc6.ch[c], per = R[1] | ((R[2] & 15) << 8), on = (R[2] & 0x80) && per > 0;
        if (c < 2) {
          var mode = R[0] & 0x80;
          pc.vol = on ? (R[0] & 15) / 15 : 0;
          pc.freq = vrc6.clock / (16 * (per + 1));
          pc.wave = mode ? { k: 'wave', ck: 'vrc6', tbl: SAW7.map(function () { return 15; }), duty: null } : { k: 'pulse', ck: 'vrc6', duty: (R[0] >> 4) & 7 };
        } else {
          var acc = R[0] & 63;
          pc.vol = on ? Math.min(1, acc / 42) : 0;
          pc.freq = vrc6.clock / (14 * (per + 1));
          pc.wave = { k: 'wave', ck: 'vrc6', tbl: SAW7.slice(), duty: null };
        }
      }
    }
    // ── SID do Commodore 64 (vem de .sid): 3 vozes com triângulo, serra, pulso de largura variável e ruído, e envelope ADSR ──
    // (comando próprio 0xDA 00 rr dd; o envelope roda dentro do chip, então é refeito aqui quadro a quadro)
    var sid = null, sids = [], SID_ATK = [2, 8, 16, 24, 38, 56, 68, 80, 100, 250, 500, 800, 1000, 3000, 5000, 8000];
    var SAW32 = []; for (var sw2 = 0; sw2 < 32; sw2++) SAW32.push(Math.round(sw2 * 15 / 31));
    function sidInit(q) {   // q: 0, ou 1 e 2 (músicas com dois ou três SID)
      var nq = q ? 'SID #' + (q + 1) : 'SID', sid = { clock: (opts && opts.sidClock) || 985248, r: new Uint8Array(32), ch: [], env: [] };
      for (var k = 0; k < 3; k++) { var pc = new PSGChan(col, 'Voz ' + (k + 1), nq, REC); mchan(pc.id, pc.chip, pc.label, 'psg'); sid.ch.push(pc); chans.push(pc); sid.env.push({ lvl: 0, st: 'rel' }); }
      return sid;
    }
    function sidWrite(q, a, d) {
      if (!sids[0]) sid = sids[0] = sidInit(0);
      if (q > 2) return; if (!sids[q]) { while (sids.length <= q) sids.push(sidInit(sids.length)); }
      var S = sids[q];
      a &= 31; if (a > 24) return;
      var v = Math.floor(a / 7);
      if (v < 3 && a % 7 === 4) {
        var old = S.r[a];
        if ((d & 1) && !(old & 1)) { S.env[v].st = 'atk'; S.ch[v].trig = true; }
        else if (!(d & 1) && (old & 1)) S.env[v].st = 'rel';
      }
      S.r[a] = d;
    }
    function sidFrame(sid) {
      var dt = FRAME / 44100 * 1000, master = (sid.r[0x18] & 15) / 15;
      for (var v = 0; v < 3; v++) {
        var o = v * 7, R = sid.r, e = sid.env[v], pc = sid.ch[v], ad = R[o + 5], sr = R[o + 6];
        var S = (sr >> 4) / 15, dec = SID_ATK[ad & 15] * 3, rel = SID_ATK[sr & 15] * 3;
        if (e.st === 'atk') { e.lvl += dt / SID_ATK[ad >> 4]; if (e.lvl >= 1) { e.lvl = 1; e.st = 'dec'; } }
        else if (e.st === 'dec') { e.lvl = S + (e.lvl - S) * Math.exp(-dt * 5 / dec); if (Math.abs(e.lvl - S) < 0.01) { e.lvl = S; e.st = 'sus'; } }
        else if (e.st === 'sus') { if (e.lvl > S) e.lvl = S; }
        else { e.lvl *= Math.exp(-dt * 5 / rel); if (e.lvl < 0.005) e.lvl = 0; }
        var ctl = R[o + 4], wf = ctl >> 4, F = R[o] | (R[o + 1] << 8), hz = F * sid.clock / 16777216;
        var pw = (R[o + 2] | ((R[o + 3] & 15) << 8)) / 4096, sd = { ad: ad, sr: sr, pw: R[o + 2] | ((R[o + 3] & 15) << 8), wf: wf, ring: (ctl >> 2) & 1, sync: (ctl >> 1) & 1 };
        pc.freq = hz;
        pc.vol = wf && !(ctl & 8) && F > 0 ? e.lvl * Math.max(0.25, master) : 0;
        if (wf & 8) pc.wave = { k: 'noise', ck: 'sid', nmode: 'white', nrate: Math.min(15, Math.round(Math.log2(hz + 1))), tf: hz, sd: sd };
        else if (wf & 4) pc.wave = { k: 'pulse', ck: 'sid', duty: Math.max(0, Math.min(15, Math.round((pw > 0.5 ? 1 - pw : pw) * 16) - 1)), sd: sd };
        else if (wf & 2) pc.wave = { k: 'wave', ck: 'sid', tbl: SAW32.slice(), duty: null, sd: sd };
        else pc.wave = { k: 'tri', ck: 'sid', duty: null, sd: sd };
      }
    }

    // ── Namco 163 (N163): até 8 canais de onda desenhada (amostras de 4 bits na RAM interna de 128 bytes) ──
    // (só vem de NSF: comando 0xD8 aa dd, aa = endereço na RAM interna)
    var n163 = null;
    function n163Init() {
      n163 = { clock: (clk.nes || 1789773), ram: new Uint8Array(128), ch: [] };
      for (var k = 0; k < 8; k++) { var pc = new PSGChan(col, 'Canal ' + (k + 1), 'N163', REC); mchan(pc.id, pc.chip, pc.label, 'psg'); n163.ch.push(pc); chans.push(pc); }
    }
    function n163Frame() {
      var R = n163.ram, nch = ((R[0x7F] >> 4) & 7) + 1;
      for (var k = 0; k < 8; k++) {
        var pc = n163.ch[k], act = k >= 8 - nch, o = 0x40 + k * 8;
        var F = R[o] | (R[o + 2] << 8) | ((R[o + 4] & 3) << 16), L = 256 - (R[o + 4] & 0xFC), wa = R[o + 6], v = R[o + 7] & 15;
        pc.vol = act && F > 0 ? v / 15 : 0;
        pc.freq = F * n163.clock / (15 * 65536 * nch * L);
        var raw = []; for (var i = 0; i < L; i++) { var q = (wa + i) & 255, by = R[(q >> 1) & 127]; raw.push(q & 1 ? by >> 4 : by & 15); }
        var tbl = []; for (i = 0; i < 32; i++) tbl.push(raw[Math.floor(i * L / 32)]);
        pc.wave = { k: 'wave', ck: 'n163', tbl: tbl, duty: null, raw: L !== 32 ? raw : null, rmax: 15, np: { pos: wa, len: L, nch: nch } };
      }
    }

    // ── VSU (Virtual Boy): 5 canais de onda desenhada (32 passos de 6 bits) + 1 de ruído, com envelope ──
    var vsu = null;
    if (hclk(0xC4)) {
      vsu = { clock: hclk(0xC4), w: [], r: [], env: [], ch: [] };
      for (var vi = 0; vi < 6; vi++) {
        var vpc = new PSGChan(col, vi < 5 ? 'Canal ' + (vi + 1) : 'Ruído', 'VSU', REC); mchan(vpc.id, vpc.chip, vpc.label, vi < 5 ? 'psg' : 'noise'); vsu.ch.push(vpc); chans.push(vpc);
        vsu.r.push(new Uint8Array(8)); vsu.env.push({ v: 0, acc: 0 });
        if (vi < 5) vsu.w.push(new Uint8Array(32));
      }
    }
    function vsuWrite(A, d) {
      A = (A << 2) & 0x7FF;                      // o VGM grava o endereço dividido por 4
      if (A < 0x280) { var i = A >> 2; vsu.w[i >> 5][i & 31] = d & 63; return; }
      if (A === 0x580) { if (d & 1) for (var s = 0; s < 6; s++) vsu.r[s][0] &= 0x7F; return; }
      if (A < 0x400 || A >= 0x580) return;
      var c = (A - 0x400) >> 6, k = (A >> 2) & 15; if (c > 5 || k > 7) return;
      vsu.r[c][k] = d;
      if (k === 0 && (d & 0x80)) { vsu.ch[c].trig = true; vsu.env[c].v = vsu.r[c][4] >> 4; vsu.env[c].acc = 0; }
      if (k === 4) { vsu.env[c].v = d >> 4; vsu.env[c].acc = 0; }
    }
    function vsuFrame() {
      for (var c = 0; c < 6; c++) {
        var R = vsu.r[c], e = vsu.env[c], pc = vsu.ch[c];
        if (R[5] & 1) {                          // envelope: um passo a cada (n+1) × 15,4 ms
          e.acc += 1000 / 60; var per = ((R[4] & 7) + 1) * 15.4;
          while (e.acc >= per) { e.acc -= per; if (R[4] & 8) { if (e.v < 15) e.v++; else if (R[5] & 2) e.v = R[4] >> 4; } else { if (e.v > 0) e.v--; else if (R[5] & 2) e.v = R[4] >> 4; } }
        }
        var lr = Math.max(R[1] >> 4, R[1] & 15), fq = R[2] | ((R[3] & 7) << 8);
        pc.vol = (R[0] & 0x80) && lr ? (e.v / 15) * (lr / 15) : 0;
        if (c === 5) { pc.wave = { k: 'noise', ck: 'vsu', nmode: 'white', nrate: (R[5] >> 4) & 7 }; pc.freq = 0; continue; }
        pc.freq = vsu.clock / ((2048 - fq) * 32);
        var wv = vsu.w[Math.min(4, R[6] & 7)];
        pc.wave = { k: 'wave', ck: 'vsu', tbl: Array.prototype.map.call(wv, function (x) { return Math.round(x * 15 / 63); }), duty: null, raw: Array.prototype.slice.call(wv), rmax: 63 };
      }
    }

    // ── WonderSwan: 4 canais de onda (32 passos de 4 bits, na RAM do console); o 4 também faz ruído ──
    var ws = null;
    if (hclk(0xC0)) {
      ws = { clock: hclk(0xC0), r: new Uint8Array(0x100), ram: new Uint8Array(0x4000), ch: [] };
      for (var wi = 0; wi < 4; wi++) { var wpc = new PSGChan(col, 'Canal ' + (wi + 1), 'WonderSwan', REC); mchan(wpc.id, wpc.chip, wpc.label, wi === 3 ? 'noise' : 'psg'); ws.ch.push(wpc); chans.push(wpc); }
    }
    function wsWrite(a, d) {
      var p = 0x80 + (a & 0x7F), old = ws.r[p]; ws.r[p] = d;
      if (p === 0x90) for (var i = 0; i < 4; i++) if ((d & (1 << i)) && !(old & (1 << i))) ws.ch[i].trig = true;
    }
    function wsFrame() {
      var R = ws.r, ctl = R[0x90], base = (R[0x8F] << 6) & 0x3FFF;
      for (var c = 0; c < 4; c++) {
        var pc = ws.ch[c], v = R[0x88 + c], on = (ctl & (1 << c)) && !(c === 1 && (ctl & 0x20));
        pc.vol = on ? Math.max(v >> 4, v & 15) / 15 : 0;
        if (c === 3 && (ctl & 0x80)) { pc.wave = { k: 'noise', ck: 'ws', nmode: 'white', nrate: R[0x8E] & 7 }; pc.freq = 0; continue; }
        var f = R[0x80 + c * 2] | ((R[0x81 + c * 2] & 7) << 8);
        pc.freq = ws.clock / ((2048 - f) * 32);
        var tbl = []; for (var i = 0; i < 16; i++) { var by = ws.ram[(base + c * 16 + i) & 0x3FFF]; tbl.push(by & 15); tbl.push(by >> 4); }
        pc.wave = { k: 'wave', ck: 'ws', tbl: tbl, duty: null, raw: tbl.slice(), rmax: 15 };
      }
    }

    // ── SAA1099 (Philips, SAM Coupé e placas de PC): 6 canais quadrados com 2 geradores de ruído ──
    var saa = null;
    if (hclk(0xC8)) {
      saa = { clock: hclk(0xC8), r: new Uint8Array(32), ch: [] };
      for (var sa = 0; sa < 6; sa++) { var spc2 = new PSGChan(col, 'Canal ' + (sa + 1), 'SAA1099', REC); mchan(spc2.id, spc2.chip, spc2.label, 'psg'); saa.ch.push(spc2); chans.push(spc2); }
    }
    function saaWrite(a, d) { if (a & 0x80) return; a &= 0x1F; var old = saa.r[a]; saa.r[a] = d; if (a === 0x14 || a === 0x15) for (var i = 0; i < 6; i++) if ((d & (1 << i)) && !(old & (1 << i))) saa.ch[i].trig = true; }
    function saaFrame() {
      var R = saa.r, en = R[0x1C] & 1;
      for (var c = 0; c < 6; c++) {
        var pc = saa.ch[c], amp = R[c], tone = R[0x14] & (1 << c), nz = R[0x15] & (1 << c);
        pc.vol = en && (tone || nz) ? Math.max(amp & 15, amp >> 4) / 15 : 0;
        if (tone) {
          var oc = (R[0x10 + (c >> 1)] >> ((c & 1) * 4)) & 7;
          pc.freq = saa.clock / 512 * Math.pow(2, oc) / (511 - R[0x08 + c]);
          pc.wave = { k: 'pulse', ck: 'saa', duty: 2 };
        } else { pc.wave = { k: 'noise', ck: 'saa', nmode: 'white', nrate: (R[0x16] >> (c < 3 ? 0 : 4)) & 3 }; pc.freq = 0; }
      }
    }

    // ── RG: chips dos formatos que o Tracker exporta (PRG do VIC-20/PET/Plus4, ROM do PV-1000, programa do Enterprise,
    // ROM do Supervision), tocados pelo motor rgx: comando 0xFA cc aa dd 00 (cc = chip, aa = registrador, dd = valor).
    // a frequência sai como o Furnace a calcula (relógio / (divisor × período)), para a nota voltar a mesma
    var RGC_DEF = {
      1: { nome: 'VIC-20', n: 4, nz: 3 }, 2: { nome: 'TED', n: 2, nz: -1 }, 3: { nome: 'PET', n: 1, nz: -1 },
      4: { nome: 'PV-1000', n: 3, nz: -1 }, 5: { nome: 'DAVE', n: 4, nz: 3 }, 6: { nome: 'Supervision', n: 3, nz: 2 }
    };
    var rgc = {}, rgcLista = [];
    function rgcChip(k) {
      if (rgc[k]) return rgc[k];
      var d = RGC_DEF[k]; if (!d) return null;
      var o = { k: k, d: d, r: new Uint8Array(256), ch: [] };
      for (var i = 0; i < d.n; i++) { var c = new PSGChan(col, 'Canal ' + (i + 1), d.nome, REC); mchan(c.id, c.chip, c.label, i === d.nz ? 'noise' : 'psg'); o.ch.push(c); chans.push(c); }
      rgc[k] = o; rgcLista.push(o); return o;
    }
    function rgcWrite(k, a, v) {
      var o = rgcChip(k); if (!o) return;
      var old = o.r[a]; o.r[a] = v;
      if (k === 6 && (a === 0x13 || a === 0x17)) o.ch[(a - 0x13) >> 2].trig = true;          // Supervision: duração da nota
      if (k === 6 && a === 0x29) o.ch[2].trig = true;
      if (k === 6 && a === 0x1C && (v & 0x80) && opts && opts.rgrom) {
        // Supervision: o DMA toca 4 bits (o de cima primeiro) da ROM: banco (1B bits 4-6) e endereço de 14 bits (18/19);
        // 1A × 16 bytes; taxa = 4 MHz / (256 << (1B bits 0-1))
        var R6 = o.r, rom = opts.rgrom, off = ((R6[0x18] | (R6[0x19] << 8)) & 0x3FFF) | (((R6[0x1B] >> 4) & 7) << 14);
        var nb = (R6[0x1A] || 256) * 16, hz = 4000000 / (256 << (R6[0x1B] & 3));
        if (!o.pcm) o.pcm = pcmChanSet('Supervision', 1, 'PCM')[0];
        var smp = pcmSample('Supervision', off + ':' + nb, function () {
          var n2 = Math.max(0, Math.min(nb, rom.length - off)), out = new Float32Array(n2 * 2);
          for (var q = 0; q < n2; q++) { var by = rom[off + q]; out[q * 2] = ((by >> 4) - 7.5) / 7.5; out[q * 2 + 1] = ((by & 15) - 7.5) / 7.5; }
          return { data: out, loop: -1 };
        }, hz);
        if (smp) o.pcm.keyOn(smp, hz, 1);
      }
      if (k === 1 && a >= 0x0A && a <= 0x0D && (v & 0x80) && !(old & 0x80)) o.ch[a - 0x0A].trig = true;
    }
    function rgcFrame(o) {
      var R = o.r, k = o.k, i, pc;
      if (k === 1) {   // VIC-20: 900A-900D = 255 - período (bit 7 liga), 900E = volume geral
        for (i = 0; i < 4; i++) {
          pc = o.ch[i]; var rv = R[0x0A + i], per = (255 - rv) << (i < 3 ? 2 - i : 1);
          pc.vol = (rv & 0x80) && per > 0 ? (R[0x0E] & 15) / 15 : 0;
          if (i === 3) { pc.wave = { k: 'noise', ck: 'vic', nmode: 'white', nrate: rv & 0x7F }; pc.freq = 0; }
          else { pc.freq = per > 0 ? 1108405 / (32 * per) : 0; pc.wave = { k: 'pulse', ck: 'vic', duty: 2 }; }
        }
      } else if (k === 2) {   // TED: período 10 bits (FF0E/FF12 e FF0F/FF10), FF11 = volume e canais ligados
        var c11 = R[0x11];
        for (i = 0; i < 2; i++) {
          pc = o.ch[i]; var tv = i ? (R[0x0F] | ((R[0x10] & 3) << 8)) : (R[0x0E] | ((R[0x12] & 3) << 8));
          var on = i ? (c11 & 0x60) : (c11 & 0x10), nz = i && (c11 & 0x40) && !(c11 & 0x20);
          pc.vol = on ? Math.min(8, c11 & 15) / 8 : 0;
          pc.freq = 1773447.5 / (8 * Math.max(1, 1023 - tv));
          pc.wave = nz ? { k: 'noise', ck: 'ted', nmode: 'white', nrate: tv >> 4 } : { k: 'pulse', ck: 'ted', duty: 2 };
          if (nz) pc.freq = 0;
        }
      } else if (k === 3) {   // PET: período (8, 9) + 2, padrão do registrador de deslocamento (10), ACR (11), modo do programa (20h)
        pc = o.ch[0]; pc.vol = ((R[11] & 0x1C) === 0x10 || R[0x20]) && R[10] ? 1 : 0;   // 20h: modo do programa (CB2)
        pc.freq = 1000000 / (16 * ((R[8] | (R[9] << 8)) + 2)); pc.wave = { k: 'pulse', ck: 'pet', duty: 2 };
      } else if (k === 4) {   // PV-1000: 3Fh - período (3Fh desliga)
        for (i = 0; i < 3; i++) {
          pc = o.ch[i]; var pp = 0x3F - (R[i] & 0x3F);
          pc.vol = pp > 0 ? 1 : 0; pc.freq = pp > 0 ? 17897725 / (1024 * pp) : 0; pc.wave = { k: 'pulse', ck: 'pv1000', duty: 2 };
        }
      } else if (k === 5) {   // DAVE: período 12 bits (0-5), volumes 6 bits à esquerda (8-11) e à direita (12-15)
        for (i = 0; i < 4; i++) {
          pc = o.ch[i]; pc.vol = Math.max(R[8 + i] & 63, R[12 + i] & 63) / 63;
          if (i === 3) { pc.wave = { k: 'noise', ck: 'dave', nmode: 'white', nrate: R[6] & 3 }; pc.freq = 0; continue; }
          var df = R[i * 2] | ((R[i * 2 + 1] & 15) << 8);
          pc.freq = df > 0 ? 8000000 / (32 * df) : 0; pc.wave = { k: 'pulse', ck: 'dave', duty: 2 };
          if (!df) pc.vol = 0;
        }
      } else if (k === 6) {   // Supervision: período 11 bits, controle (4-5 largura, 0-3 volume); ruído 28-2A
        for (i = 0; i < 2; i++) {
          pc = o.ch[i]; var sf = R[0x10 + i * 4] | ((R[0x11 + i * 4] & 7) << 8), sc = R[0x12 + i * 4];
          pc.vol = sf ? (sc & 15) / 15 : 0; pc.freq = sf ? 4000000 / (16 * sf) : 0;   // toca enquanto o contador de duração (13/17) corre, com ou sem o bit 6
          pc.wave = { k: 'pulse', ck: 'sv', duty: [1, 2, 4, 6][(sc >> 4) & 3] };
        }
        pc = o.ch[2]; var nc = R[0x2A];
        pc.vol = (nc & 0x10) && (nc & 0x0C) ? (R[0x28] & 15) / 15 : 0;
        pc.wave = { k: 'noise', ck: 'sv', nmode: (nc & 1) ? 'white' : 'periodic', nrate: R[0x28] >> 4 }; pc.freq = 0;
      }
    }

    // ── Pokey (Atari 8 bits e arcades da Atari): 4 canais de onda quadrada ou ruído ──
    var pokey = null;
    if (hclk(0xB0)) {
      pokey = { clock: hclk(0xB0), r: new Uint8Array(16), ch: [] };
      for (var pk = 0; pk < 4; pk++) { var ppc = new PSGChan(col, 'Canal ' + (pk + 1), 'Pokey', REC); mchan(ppc.id, ppc.chip, ppc.label, 'psg'); pokey.ch.push(ppc); chans.push(ppc); }
    }
    function pokeyWrite(a, d) { if (a & 0x80) return; a &= 15; var old = pokey.r[a]; pokey.r[a] = d; if (a < 8 && (a & 1) && !(old & 15) && (d & 15)) pokey.ch[a >> 1].trig = true; }
    function pokeyFrame() {
      var R = pokey.r, ac = R[8], base = (ac & 1) ? pokey.clock / 114 : pokey.clock / 28;
      for (var c = 0; c < 4; c++) {
        var pc = pokey.ch[c], audc = R[c * 2 + 1], dist = audc >> 5;
        var joined = (c === 1 && (ac & 0x10)) || (c === 3 && (ac & 0x08));
        var hidden = (c === 0 && (ac & 0x10)) || (c === 2 && (ac & 0x08));  // o canal de baixo do par só dá o tempo
        pc.vol = hidden || (audc & 0x10) ? 0 : (audc & 15) / 15;
        var fast = (c === 0 && (ac & 0x40)) || (c === 2 && (ac & 0x20)) || (joined && (ac & (c === 1 ? 0x40 : 0x20)));
        var per = joined ? (R[c * 2 - 2] | (R[c * 2] << 8)) : R[c * 2];
        var div = fast ? per + (joined ? 7 : 4) : per + 1;
        var clk = fast ? pokey.clock : base;
        if (dist === 5 || dist === 7) { pc.freq = clk / (2 * div); pc.wave = { k: 'pulse', ck: 'pokey', duty: 2 }; }
        else { pc.freq = 0; pc.wave = { k: 'noise', ck: 'pokey', nmode: dist === 6 || dist === 2 ? 'periodic' : 'white', nrate: Math.min(15, Math.round(Math.log2(clk / (2 * div)))) }; }
      }
    }

    // ── AY-3-8910 / SSG dos chips OPN ──
    function makeAY(clock, chipName, is8930) {
      var ay = { clock: clock, r: new Uint8Array(32), ch: [], x: !!is8930, mode: 0 };
      for (var i = 0; i < 3; i++) { var pc = new PSGChan(col, 'SSG ' + 'ABC'[i], chipName, REC); mchan(pc.id, chipName, pc.label, 'psg'); ay.ch.push(pc); chans.push(pc); }
      return ay;
    }
    // AY8930: no modo expandido (registrador 13 com 101x no nibble de cima) ganha um 2º banco de registradores,
    // período de 16 bits, volume de 5 bits, largura de pulso por canal (3,125% a 96,875%) e máscaras de ruído
    function ayX(ay) { return ay.x && (ay.mode & 0xE) === 0xA; }
    function ayW(ay, a, d) {
      a &= 15;
      if (a === 13) { ay.envW = (ay.envW || 0) + 1; var was = ayX(ay); ay.r[13] = d; if (ay.x) { ay.mode = d >> 4; if (was !== ayX(ay)) for (var i = 0; i < 13; i++) { ay.r[i] = 0; ay.r[i + 16] = 0; } } return; }
      ay.r[a + (ayX(ay) ? (ay.mode & 1) << 4 : 0)] = d;
    }
    // RG: tom acima de 20 kHz (período 0 a ~5: o chip toca 125 kHz com o período 0) não se ouve: o 20xx sai com o tom
    // desligado (o Furnace não chega tão alto e tocava a nota mais aguda que tem, 15 kHz audível; música do PC-98 deixa o
    // período em 0). Com o tom desligado o canal fica no nível do volume, como no chip (samples por volume do Atari ST)
    function ayUltra(ay, i) { var p = ay.r[i * 2] | ((ay.r[i * 2 + 1] & (ayX(ay) ? 0xFF : 15)) << 8); return ay.clock / (16 * (p || 1)) > 20000; }
    function ayFrame(ay) {
      var X = ayX(ay);
      for (var i = 0; i < 3; i++) {
        var p = ay.r[i * 2] | ((ay.r[i * 2 + 1] & (X ? 0xFF : 15)) << 8), mix = ay.r[7], amp = ay.r[8 + i];
        var toneOn = !(mix & (1 << i)), noiseOn = !(mix & (8 << i));   // (tom acima de 20 kHz: a nota fica — o volume ainda soa como nível, o "digi" do Atari ST — e o 20xx desliga o tom)
        var v = X ? ((amp & 0x20) ? 1 : (amp & 31) ? Math.pow(10, -(31 - (amp & 31)) * 0.75 / 20) : 0)
                  : ((amp & 16) ? 1 : (amp & 15) ? Math.pow(10, -(15 - (amp & 15)) * 1.5 / 20) : 0);
        var c = ay.ch[i];
        c.vol = (toneOn || noiseOn) ? v : 0;
        c.freq = ay.clock / (16 * (p || 1));
        if (toneOn) c.wave = X ? { k: 'pulse', ck: 'ay8930', duty: Math.min(8, ay.r[0x16 + i] & 15) } : { k: 'pulse', ck: 'ay', duty: 2 };
        else c.wave = { k: 'noise', ck: 'ay', nmode: 'white', nrate: ay.r[6] & (X ? 0xFF : 31) };
      }
      if (REC && !X) ayFx(ay);
    }
    // RG: o estado do AY/SSG vai em efeitos do Furnace, exatos: 20xx modo (tom/ruído/envelope; o Furnace soma 1 ao valor),
    // 21xx ruído (o Furnace escreve 31 - xx), 23/24 período do envelope e 22xy forma do envelope só quando o
    // registrador 13 foi escrito (é o que reinicia o envelope no chip). Ida e volta do YM2203.
    function ayFx(ay) {
      var ls = ay.ls || (ay.ls = { m: [-1, -1, -1], on: [0, 0, 0], nz: -1, el: -1, eh: -1, ew: 0 }), t0 = col.ft, R = ay.r, envCh = -1;
      for (var i = 0; i < 3; i++) {
        var mix = R[7], amp = R[8 + i], tone = !(mix & (1 << i)) && !ayUltra(ay, i), noise = !(mix & (8 << i)), env = !!(amp & 16);
        var val = (((tone ? 1 : 0) | (noise ? 2 : 0) | (env ? 4 : 0)) + 7) & 7, on = ay.ch[i].vol > 0;
        if (env && envCh < 0) envCh = i;
        if (val !== ls.m[i] || (on && !ls.on[i])) { ls.m[i] = val; REC.push({ c: ay.ch[i].id, t: t0, k: 'fx', fx: 0x20, v: val, force: 1 }); }
        ls.on[i] = on;
      }
      var id0 = ay.ch[0].id, nz = 31 - (R[6] & 31);
      if (nz !== ls.nz) { ls.nz = nz; REC.push({ c: id0, t: t0, k: 'fx', fx: 0x21, v: nz, g: 1 }); }
      if (R[11] !== ls.el) { ls.el = R[11]; REC.push({ c: id0, t: t0, k: 'fx', fx: 0x23, v: R[11], g: 1 }); }
      if (R[12] !== ls.eh) { ls.eh = R[12]; REC.push({ c: id0, t: t0, k: 'fx', fx: 0x24, v: R[12], g: 1 }); }
      if ((ay.envW || 0) !== ls.ew) { ls.ew = ay.envW || 0; var k = envCh < 0 ? 0 : envCh; REC.push({ c: ay.ch[k].id, t: t0, k: 'fx', fx: 0x22, v: ((R[13] & 15) << 4) | (envCh < 0 ? 0 : 1), force: 1 }); }
    }
    var ays = [];
    var is8930 = hdrLen > 0x78 && b[0x78] === 0x03, ayName = is8930 ? 'AY8930' : 'AY-3-8910';
    var ay = clk.ay ? makeAY(clk.ay, ayName, is8930) : null; if (ay) ays.push(ay);
    var ay2 = dual.ay ? makeAY(clk.ay, ayName + ' #2', is8930) : null; if (ay2) ays.push(ay2);
    var ssg = {};
    // SSG embutido: no YM2203 ele roda à metade do relógio do chip; no YM2608 e no YM2610, a um quarto
    ['ym2203', 'ym2608', 'ym2610'].forEach(function (n) { if (clk[n]) { ssg[n] = makeAY(clk[n] / (n === 'ym2203' ? 2 : 4), fm[n].chip + ' SSG'); ays.push(ssg[n]); } });

    // ───────────── chips de sample (PCM / ADPCM) ─────────────
    // O "timbre" é o próprio sample do jogo. A nota sai da afinação do sample (detectada) e da velocidade em que o chip toca;
    // sample sem afinação definida (bateria, voz) vira nota de bateria.
    var ROM = {};                  // tipo do bloco de dados do VGM → memória do chip (ROM de samples)
    function romPut(type, total, start, data) {
      var r = ROM[type];
      if (!r || r.length < Math.max(total, start + data.length)) { var nr = new Uint8Array(Math.max(total, start + data.length, r ? r.length : 0)); if (r) nr.set(r); r = ROM[type] = nr; }
      r.set(data, start);
    }
    var STREAMBLK = {};            // tipo do bloco (0x00-0x3F) → lista de blocos {data}
    var smpDone = {};              // amostras já decodificadas (pelo endereço)
    function pcmSample(chipName, key, decode, rate) {
      var k = chipName + '|' + key;
      if (smpDone[k]) return smpDone[k];
      var d = decode(); if (!d || d.data.length < 16) return (smpDone[k] = null);
      return (smpDone[k] = storeSmp(d, rate));
    }
    // guarda um sample decodificado (Float32 de -1 a 1) e descobre a nota (ou a peça de bateria)
    function storeSmp(d, rate) {
      var data = d.data, srate = rate;
      // no máximo 4 s (e no máximo 48 kHz) para não pesar o navegador. antes o teto era 32 kHz: samples de 44,1 kHz
      // (PlayStation, DS...) caíam para 22 kHz pegando uma amostra a cada duas, sem filtro — som abafado e chiado de
      // serrilhado. agora só reduz acima de 48 kHz, e com média das amostras (filtro simples) em vez de pular
      if (srate > 48000 && !d.full) { var f = Math.ceil(srate / 48000), nd = new Float32Array(Math.floor(data.length / f)); for (var i = 0; i < nd.length; i++) { var acc = 0; for (var q = 0; q < f; q++) acc += data[i * f + q]; nd[i] = acc / f; } data = nd; srate /= f; d.loop = d.loop >= 0 ? Math.floor(d.loop / f) : -1; }
      var maxSec = d.long ? 180 : d.raw ? 60 : 4;   // (ADPCM do YM2610 com os bytes originais: a música inteira pode ser um sample de 5 s)   // áudio em fluxo (gravado do jeito que tocou) pode ser longo
      if (data.length > srate * maxSec) data = data.subarray(0, Math.floor(srate * maxSec));
      var id = 's' + (PCMSTORE.n++);
      var lp0 = d.loop >= 0 && d.loop < data.length ? d.loop : -1, info = pcmPitch(data, srate);
      if (!info.pitched && lp0 >= 0 && data.length - lp0 <= 1024 && data.length - lp0 >= 8) info = { pitched: true, note: midiOf(srate / (data.length - lp0)) };
      var s = { id: id, r0: rate, rate: srate, len: data.length, loop: d.loop >= 0 && d.loop < data.length ? d.loop : -1, base: info.pitched ? info.note : null, drum: info.pitched ? null : drumOf(data, srate) };
      PCMSTORE.map[id] = data;
      // sample do SNES inteiro, sem corte nem troca de taxa: guarda também o BRR original (o Furnace usa direto, sem recomprimir)
      if (d.brr && data.length === d.data.length && srate === rate) PCMSTORE.brr[id] = d.brr;
      // RG: ADPCM-A/B do YM2608/2610: também os bytes originais (recomprimir mudava os trechos que estouram o limite do chip)
      if (d.raw && data.length === d.data.length && srate === rate) PCMSTORE.raw[id] = { b: d.raw, k: d.rawK };
      // RG: SCSP do Saturn: tipo do loop (1 para trás, 2 vai e volta) e sample de 8 bits
      if (d.lmode || d.pcm8) PCMSTORE.mode[id] = { lmode: d.lmode || 0, pcm8: !!d.pcm8 };
      return s;
    }
    // afinação do sample: autocorrelação num trecho depois do ataque
    function pcmPitch(x, rate) {
      var n = x.length, st = Math.min(Math.floor(rate * 0.03), Math.floor(n * 0.2)), W = Math.min(2048, n - st);
      if (W < 256) return { pitched: false };
      var minLag = Math.floor(rate / 1200), maxLag = Math.min(Math.floor(rate / 40), Math.floor(W / 2));
      var e0 = 0; for (var i = 0; i < W; i++) e0 += x[st + i] * x[st + i];
      if (e0 < 1e-6) return { pitched: false };
      var best = 0, bestLag = 0, prev = 1, rising = false, first = 0;
      for (var lag = minLag; lag <= maxLag; lag++) {
        var c = 0, e1 = 0;
        for (i = 0; i < W - lag; i++) { c += x[st + i] * x[st + i + lag]; e1 += x[st + i + lag] * x[st + i + lag]; }
        var r = c / Math.sqrt(e0 * e1 + 1e-12);
        if (r > prev) rising = true;
        if (rising && r < prev && prev > 0.8 && !first) { first = lag - 1; best = prev; bestLag = lag - 1; break; }
        if (r > best) { best = r; bestLag = lag; }
        prev = r;
      }
      if (best < 0.8 || !bestLag) return { pitched: false };
      // um som com altura f cruza o zero pelo menos ~2f vezes por segundo: se cruza bem menos, a "altura" achada é falsa (bumbo, por exemplo)
      var mean = 0; for (i = 0; i < W; i++) mean += x[st + i]; mean /= W;
      var rms = Math.sqrt(e0 / W), hy = 0.25 * rms, side = 0, zc = 0; // cruzamentos com histerese: o chiado em volta do zero não conta
      for (i = 0; i < W; i++) { var xv = x[st + i] - mean; if (xv > hy && side <= 0) { if (side < 0) zc++; side = 1; } else if (xv < -hy && side >= 0) { if (side > 0) zc++; side = -1; } }
      if (rate / bestLag > 3 * (zc * rate / (2 * W))) return { pitched: false };
      return { pitched: true, note: midiOf(rate / bestLag) };
    }
    // peça de bateria pelo "brilho" (cruzamentos de zero) e pela duração
    function drumOf(x, rate) {
      var n = Math.min(x.length, Math.floor(rate * 0.25)), z = 0;
      for (var i = 1; i < n; i++) if ((x[i - 1] < 0) !== (x[i] < 0)) z++;
      var zcr = z * rate / (2 * Math.max(1, n)), dur = x.length / rate;
      if (zcr < 250) return 36;               // bumbo
      if (zcr < 1500) return dur > 0.35 ? 45 : 38;  // tom / caixa
      return dur > 0.5 ? 49 : 42;             // prato / chimbal
    }
    // um canal de chip de sample: registra as notas (com o sample como timbre)
    function PCMChan(chipName, label) { this.chip = chipName; this.label = label; this.id = chipName + ' · ' + label; this.on = null; this.seen = false; this.nDrum = 0; this.nTone = 0; }
    // env: envelope do próprio chip na hora do KEY ON (ex.: ADSR do SPU do PlayStation, [adsr1, adsr2]); vira parte do timbre
    PCMChan.prototype.keyOn = function (s, playRate, vol, pan, at, env) {
      if (!s) return;
      if (at != null) { var tsave = t; t = at; this.keyOn(s, playRate, vol, pan, null, env); t = tsave; pcmOutOfOrder = true; return; }
      this.keyOff();
      var drum = s.base == null, note = drum ? 60 : s.base + 12 * Math.log2(playRate / (s.r0 || s.rate)); // r0: taxa antes de reduzir para 32 kHz
      var self = this; this.lastEv = null;
      var tbObj = col.add(this.chip + '|pcm|' + s.id + (env ? '|env' + env.join(',') : ''), function () {
        var o = { type: 'pcm', pcmId: s.id, rate: s.rate, len: s.len, loop: s.loop, base: s.base, drum: s.drum, tune: 0 };
        if (env) o.env = env.slice();
        return o;
      }, this.label, drum ? 0 : note, this.chip);
      if (drum) this.nDrum++; else this.nTone++;
      if (!REC) return;
      if (!this.seen) { this.seen = true; mchan(this.id, this.chip, this.label, 'pcm'); }
      var ev = { c: this.id, t: t, k: 'on', n: drum ? s.drum : note, v: vol, pan: pan == null ? 64 : pan, tb: tbObj };
      // sample sem altura reconhecida ("bateria") tocado mais grave ou agudo que o natural: guarda quantos semitons
      // (o PlayStation do Crash toca o bumbo/baixo uma oitava abaixo; tocar sempre na taxa natural deixava tudo uma oitava acima)
      if (drum) { ev.noise = { ck: 'drum', d: s.drum }; ev.dn = 12 * Math.log2(playRate / (s.r0 || s.rate)); }
      REC.push(ev);
      this.lastEv = ev; this.lastTb = tbObj;
      this.on = { s: s, rate: playRate, n: note, v: vol, drum: drum, dn: drum ? 60 + 12 * Math.log2(playRate / (s.r0 || s.rate)) : null }; this.rel = null;
    };
    // RG: troca de sample sem novo ataque (o jogo muda o SRCN do S-DSP no meio da nota): timbre novo, mesma nota soando
    PCMChan.prototype.swap = function (s, playRate, env) {
      var o = this.on; if (!o || !s || !REC) return;
      var drum = s.base == null, note = drum ? 60 : s.base + 12 * Math.log2(playRate / (s.r0 || s.rate));
      var tbObj = col.add(this.chip + '|pcm|' + s.id + (env ? '|env' + env.join(',') : ''), function () {
        var x = { type: 'pcm', pcmId: s.id, rate: s.rate, len: s.len, loop: s.loop, base: s.base, drum: s.drum, tune: 0 };
        if (env) x.env = env.slice();
        return x;
      }, this.label, drum ? 0 : note, this.chip);
      var ev = { c: this.id, t: t, k: 'swap', n: drum ? 60 + 12 * Math.log2(playRate / (s.r0 || s.rate)) : note, tb: tbObj };
      REC.push(ev);
      o.s = s; o.n = note; o.drum = drum; if (drum) o.dn = ev.n;
    };
    PCMChan.prototype.keyOff = function (at, auto) { if (this.on && REC) REC.push({ c: this.id, t: at != null ? at : t, k: 'off', auto: !!auto }); /* RG: PSX: a altura muda durante a soltura (RE3 MAIN20): segue até 2 s */ this.rel = this.on && this.relPitch && !auto ? { o: this.on, t: at != null ? at : t } : null; this.on = null; };
    var pcmOutOfOrder = false;
    PCMChan.prototype.setRate = function (r) {
      var o = this.on, rel = false;
      if (!o && this.rel) { if (t - this.rel.t > 88200) this.rel = null; else { o = this.rel.o; rel = true; } }
      if (!o || !REC || !r) return;
      // RG: sample de bateria cuja altura o driver muda depois de disparar (SNES do Torchkas, voz 2 aos 78 s: 0x1001 no
      // KEY ON e 0x100C logo depois, 5–7 cents): segue a altura em relação ao natural (C-4 = 60) — só onde ligado
      if (o.drum) {
        if (!this.drumPitch) return;
        var dn = 60 + 12 * Math.log2(r / (o.s.r0 || o.s.rate));
        if (Math.abs(dn - o.dn) > 0.005) { REC.push(rel ? { c: this.id, t: t, k: 'pitch', n: dn, drum: true, rel: true } : { c: this.id, t: t, k: 'pitch', n: dn, drum: true }); o.dn = dn; }
        return;
      }
      var n = o.s.base + 12 * Math.log2(r / (o.s.r0 || o.s.rate));
      if (Math.abs(n - o.n) > (this.pitchEps || 0.05)) { REC.push(rel ? { c: this.id, t: t, k: 'pitch', n: n, rel: true } : { c: this.id, t: t, k: 'pitch', n: n }); o.n = n; }
    };
    PCMChan.prototype.setVol = function (v, eps) { var o = this.on; if (!o || !REC) return; if (Math.abs(v - o.v) > (eps || 0.02)) { REC.push({ c: this.id, t: t, k: 'vol', v: v }); o.v = v; } };
    // RG: volume esquerda/direita exato durante a nota (S-DSP): o crescendo do driver muda os dois lados em passos diferentes
    PCMChan.prototype.setLR = function (lr, pan) { var o = this.on; if (!o || !REC || !lr) return; if (!o.lr || o.lr[0] !== lr[0] || o.lr[1] !== lr[1]) { REC.push({ c: this.id, t: t, k: 'pan', pan: pan, lr: lr.slice() }); o.lr = lr.slice(); } };
    var pcmChans = [];
    function pcmChanSet(chipName, n, label) { var a = []; for (var i = 0; i < n; i++) { var c = new PCMChan(chipName, label + ' ' + (i + 1)); a.push(c); pcmChans.push(c); } return a; }

    // ADPCM da OKI (Dialogic, 4 bits): OKIM6295 lê o nibble alto primeiro; OKIM6258, o baixo
    var OKI_STEP = [16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552];
    var OKI_IDX = [-1, -1, -1, -1, 2, 4, 6, 8];
    function okiDecode(mem, start, end, lowFirst) {
      var n = Math.max(0, Math.min(end, mem.length) - start), out = new Float32Array(n * 2), sig = 0, idx = 0, o = 0;
      function nib(v) {
        var step = OKI_STEP[idx], diff = ((2 * (v & 7) + 1) * step) >> 3;
        sig += (v & 8) ? -diff : diff; if (sig > 2047) sig = 2047; else if (sig < -2048) sig = -2048;
        idx += OKI_IDX[v & 7]; if (idx < 0) idx = 0; else if (idx > 48) idx = 48;
        out[o++] = sig / 2048;
      }
      for (var i = 0; i < n; i++) { var by = mem[start + i]; if (lowFirst) { nib(by & 15); nib(by >> 4); } else { nib(by >> 4); nib(by & 15); } }
      // RG: também os bytes originais (o Furnace usa direto como VOX, nibble alto primeiro): recomprimir mudava o som e o
      // tamanho (ida e volta do OKIM6295/6258)
      var raw = new Uint8Array(n); for (var j = 0; j < n; j++) { var bj = mem[start + j]; raw[j] = lowFirst ? ((bj & 15) << 4) | (bj >> 4) : bj; }
      return { data: out, loop: -1, raw: raw, rawK: 10 };
    }

    // ── S-DSP do Super Nintendo (vem de SPC): 8 vozes de sample BRR, cada uma com volume esquerdo/direito e altura ──
    // comandos próprios: 0xD9 rr dd (registrador do DSP) e 0xF0 vv il ih (voz vv liga com o sample il|ih, guardado pelo rg-rip.wasm)
    var sdsp = null, SPCB = opts && opts.spc;
    var BRR_SH = [13, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 16, 16, 16, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 11, 11, 11];
    function brrDecode(buf, off, len, loopOff) {
      var nb = Math.floor(len / 9), out = new Float32Array(nb * 16), p1 = 0, p2 = 0, o = 0, loopFlag = false;
      for (var k = 0; k < nb; k++) {
        var q = off + k * 9, h = buf[q], rs = BRR_SH[h >> 4], ls = BRR_SH[(h >> 4) + 16], f = h & 0x0C;
        if (k === nb - 1) loopFlag = !!(h & 2);
        for (var j = 1; j < 9; j++) {
          var by = buf[q + j];
          for (var hn = 0; hn < 2; hn++) {
            var nyb = hn ? by & 15 : by >> 4, n16 = (nyb << 28) >> 16;
            var s16 = ((((n16 >> rs) & 0xFFFF) << ls) << 16) >> 16, pp2 = p2 >> 1;
            if (f >= 8) { s16 += p1 - pp2; if (f === 8) { s16 += pp2 >> 4; s16 += (p1 * -3) >> 6; } else { s16 += (p1 * -13) >> 7; s16 += (pp2 * 3) >> 4; } }
            else if (f) { s16 += p1 >> 1; s16 += (-p1) >> 5; }
            if (s16 > 32767) s16 = 32767; else if (s16 < -32768) s16 = -32768;
            s16 = ((s16 * 2) << 16) >> 16;
            out[o++] = s16 / 32768; p2 = p1; p1 = s16;
          }
        }
      }
      var lp = loopFlag && loopOff >= 0 && loopOff < len ? Math.floor(loopOff / 9) * 16 : -1;
      return { data: out, loop: lp, brr: buf.slice(off, off + nb * 9) };
    }
    // sample com loop sem altura detectada: o trecho do loop repete a forma de onda um número inteiro de vezes;
    // acha quantas (a maior divisão do loop que ainda se repete) e daí a nota
    function loopPitch(s) {
      s.loopTried = true;
      var d = PCMSTORE.map[s.id]; if (!d) return;
      var L0 = s.loop, Lp = d.length - L0; if (Lp < 32) return;
      var seg = d.subarray(L0), e = 0, i; for (i = 0; i < Lp; i++) e += seg[i] * seg[i];
      if (e / Lp < 1e-5) return;
      // autocorrelação circular do trecho do loop (ele toca em volta): o 1º pico forte é o período
      var tMin = Math.max(8, Math.floor(s.rate / 2500)), tMax = Math.min(Math.floor(Lp / 2), Math.floor(s.rate / 30)), R = [], mx = 0, tau;
      for (tau = tMin; tau <= tMax; tau++) { var c = 0; for (i = 0; i < Lp; i++) c += seg[i] * seg[(i + tau) % Lp]; c /= e; R[tau] = c; if (c > mx) mx = c; }
      if (mx < 0.55) return;
      var pick = -1;
      for (tau = tMin + 1; tau < tMax; tau++) if (R[tau] >= 0.9 * mx && R[tau] >= R[tau - 1] && R[tau] >= R[tau + 1]) { pick = tau; break; }
      if (pick < 0) return;
      var y0 = R[pick - 1], y1 = R[pick], y2 = R[pick + 1], den = y0 - 2 * y1 + y2, fr = den ? 0.5 * (y0 - y2) / den : 0;   // pico com interpolação
      var f0 = s.rate / (pick + fr); if (f0 < 20 || f0 > 4000) return;
      s.base = midiOf(f0); s.drum = null;
    }
    // ── SPU do PlayStation (vem de PSF): 24 vozes de sample ADPCM ──
    // comandos próprios: 0xE2 aL aH dL dH (registrador do SPU, 16 bits) e 0xE3 vv il ih 00 (voz vv liga com o sample n)
    // um SPU (PSF: o do PS1, 44,1 kHz; PSF2: os dois núcleos do SPU2 do PS2, 48 kHz, o 2º como 'SPU #2')
    var PSXB = opts && opts.psx;
    function mkPsx(NOME, HZ) {
      var psxs = null;
      var PSX_F0 = [0, 60, 115, 98, 122], PSX_F1 = [0, 0, -52, -55, -60];
      function psxAdpcm(buf, off, len, loopOff) {
        var nb = len >> 4, out = new Float32Array(nb * 28), o1 = 0, o2 = 0, o = 0;
        for (var k = 0; k < nb; k++) {
          var q = off + k * 16, sh = buf[q] & 15, f = Math.min(4, (buf[q] >> 4) & 7); if (sh > 12) sh = 9;
          for (var j = 2; j < 16; j++) for (var hn = 0; hn < 2; hn++) {
            var nyb = hn ? buf[q + j] >> 4 : buf[q + j] & 15, sv = ((nyb << 28) >> 16) >> sh;
            sv += (o1 * PSX_F0[f] + o2 * PSX_F1[f] + 32) >> 6;
            if (sv > 32767) sv = 32767; else if (sv < -32768) sv = -32768;
            out[o++] = sv / 32768; o2 = o1; o1 = sv;
          }
        }
        return { data: out, loop: loopOff >= 0 ? (loopOff >> 4) * 28 : -1 };
      }
      function psxInit() { psxs = { r: new Uint16Array(256), ch: pcmChanSet(NOME, 24, 'Voz'), on: new Uint8Array(24), until: new Float64Array(24), kt: new Float64Array(24).fill(-1e9), ended: new Uint8Array(24), adsrPend: new Float64Array(24).fill(-1), adsrCur: new Uint16Array(48) }; psxs.ch.forEach(function (c) { c.drumPitch = !(typeof self !== "undefined" && self.RG_NODRUMPITCH); c.relPitch = true; }); /* RG: percussão com glissando (RE3 MAIN20, voz 2) */ }
      function psxRate(v) { return HZ * Math.min(0x3FFF, psxs.r[v * 8 + 2]) / 4096; }
      // volume da voz; 0,8: com o envelope (ADSR) original a nota fica no nível cheio (o padrão do Furnace caía à metade
      // no decaimento, por isso era 1,4); medido contra o aopsf: volume ~1,0
      // RG: volume e pan exatos (esquerda/direita de 14 bits, como no S-DSP): o maior lado é o volume e o outro vira o pan
      // (antes: média dos dois x 0,8 -> a ida e volta saía com 63% do volume e o pan arredondado; teste de ida e volta do PSF)
      function psxVol(v) {
        var f = function (x) { return x & 0x8000 ? 0x3FFF : Math.abs((x << 17) >> 17); };
        var l = f(psxs.r[v * 8]), r = f(psxs.r[v * 8 + 1]);
        return { lr: [l, r], v: Math.min(1, Math.max(l, r) / 0x3FFF), pan: l + r ? Math.round(64 + 63 * (r - l) / (l + r)) : 64 };
      }
      function psxWrite(a, d) {
        if (!psxs) psxInit();
        a &= 0x1FE; psxs.r[a >> 1] = d;
        if (a < 0x180) {
          var v = a >> 4, k = a & 15;
          if (v < 24 && psxs.on[v]) {
            if (k === 4) psxs.ch[v].setRate(psxRate(v));
            // envelope mudando com a nota tocando (no acervo, sempre 50 ms ou mais depois do KEY ON): conferido no fim do
            // quadro — se vier KEY ON logo em seguida, era o envelope da próxima nota (vai no instrumento dela)
            else if (k === 8 || k === 10) { if (psxs.adsrPend[v] < 0) psxs.adsrPend[v] = t; }
            else if (k < 4) {
              // muitos drivers ligam a voz e só depois escrevem o volume: logo depois do KEY ON, vale para a própria nota
              var pv = psxVol(v), le = psxs.ch[v].lastEv;
              if (t - psxs.kt[v] < 441 && le && le.t === psxs.kt[v]) { le.v = pv.v; le.pan = pv.pan; le.lr = pv.lr; if (psxs.ch[v].on) { psxs.ch[v].on.v = pv.v; psxs.ch[v].on.lr = pv.lr; } }
              else { psxs.ch[v].setVol(pv.v, 0.5 / 127); psxs.ch[v].setLR(pv.lr, pv.pan); }
            }
          } else if (v < 24 && k === 4 && psxs.ch[v].rel) psxs.ch[v].setRate(psxRate(v));   // altura mudando na soltura
        } else if (a === 0x198 || a === 0x19A) {
          // voz tocando que entra ou sai do reverb (muitos drivers escrevem o EON logo depois do KEY ON, ou a cada quadro)
          if (!psxs.eon) psxs.eon = new Uint8Array(24);
          for (var ei = 0; ei < 16; ei++) {
            var ev = ei + (a === 0x19A ? 16 : 0); if (ev >= 24 || !psxs.on[ev]) continue;
            var eb = (d >> ei) & 1;
            if (eb !== psxs.eon[ev]) {
              if (eb && !psxRev) { var rr1 = []; for (var rj = 0; rj < 32; rj++) rr1.push(psxs.r[0xE0 + rj]); psxRev = { base: psxs.r[0xD1], regs: rr1, volL: (psxs.r[0xC2] << 16) >> 16, volR: (psxs.r[0xC3] << 16) >> 16, master: !!(psxs.r[0xD5] & 0x80) }; psxs.evl = psxs.r[0xC2]; psxs.evr = psxs.r[0xC3]; }
              psxFx(ev, 0x12, eb); psxs.eon[ev] = eb;
            }
          }
        } else if (a >= 0x1C0 && a < 0x200 && psxRev) {
          // configuração do reverb mudou depois da 1ª nota: se bater com um dos tipos prontos, 19xx (conferido no fim do quadro)
          psxs.rvDirty = t;
        } else if ((a === 0x184 || a === 0x186) && psxRev) {
          // volume de saída do reverb mudando no meio da música: 1Axx/1Bxx (8 bits de cima)
          var key = a === 0x184 ? 'evl' : 'evr';
          if (d !== psxs[key]) { psxs[key] = d; psxFx(0, a === 0x184 ? 0x1A : 0x1B, (d >> 8) & 255, true); /* na voz 1: canal sem nota some do projeto */ }
        } else if (a === 0x18C || a === 0x18E) {
          for (var i = 0; i < 16; i++) if (d & (1 << i)) {
            var vv = i + (a === 0x18E ? 16 : 0); if (vv >= 24) continue;
            if (psxs.on[vv]) { psxs.ch[vv].keyOff(); psxs.on[vv] = 0; }
            // KEY OFF do jogo depois de o sample sem loop já ter acabado: vira um OFF de verdade (como no S-DSP)
            else if (psxs.ended[vv] && REC) { REC.push({ c: psxs.ch[vv].id, t: t, k: 'off' }); psxs.ended[vv] = 0; }
          }
        }
      }
      // reverb do SPU: configuração (área, 32 registradores, volumes) guardada quando a 1ª nota vai para o reverb;
      // por voz, o efeito 12xx quando a voz entra ou sai do reverb (EON)
      var psxRev = null;
      // os 10 tipos de reverb da Sony (os mesmos do chip no Furnace, efeito 19xx): troca no meio da música vira 19xx
      var PSX_RV_PRESETS = [
        [0x007D,0x005B,0x6D80,0x54B8,0xBED0,0x0000,0x0000,0xBA80,0x5800,0x5300,0x04D6,0x0333,0x03F0,0x0227,0x0374,0x01EF,0x0334,0x01B5,0x0000,0x0000,0x0000,0x0000,0x0000,0x0000,0x0000,0x0000,0x01B4,0x0136,0x00B8,0x005C,0x8000,0x8000],
        [0x0033,0x0025,0x70F0,0x4FA8,0xBCE0,0x4410,0xC0F0,0x9C00,0x5280,0x4EC0,0x03E4,0x031B,0x03A4,0x02AF,0x0372,0x0266,0x031C,0x025D,0x025C,0x018E,0x022F,0x0135,0x01D2,0x00B7,0x018F,0x00B5,0x00B4,0x0080,0x004C,0x0026,0x8000,0x8000],
        [0x00B1,0x007F,0x70F0,0x4FA8,0xBCE0,0x4510,0xBEF0,0xB4C0,0x5280,0x4EC0,0x0904,0x076B,0x0824,0x065F,0x07A2,0x0616,0x076C,0x05ED,0x05EC,0x042E,0x050F,0x0305,0x0462,0x02B7,0x042F,0x0265,0x0264,0x01B2,0x0100,0x0080,0x8000,0x8000],
        [0x00E3,0x00A9,0x6F60,0x4FA8,0xBCE0,0x4510,0xBEF0,0xA680,0x5680,0x52C0,0x0DFB,0x0B58,0x0D09,0x0A3C,0x0BD9,0x0973,0x0B59,0x08DA,0x08D9,0x05E9,0x07EC,0x04B0,0x06EF,0x03D2,0x05EA,0x031D,0x031C,0x0238,0x0154,0x00AA,0x8000,0x8000],
        [0x01A5,0x0139,0x6000,0x5000,0x4C00,0xB800,0xBC00,0xC000,0x6000,0x5C00,0x15BA,0x11BB,0x14C2,0x10BD,0x11BC,0x0DC1,0x11C0,0x0DC3,0x0DC0,0x09C1,0x0BC4,0x07C1,0x0A00,0x06CD,0x09C2,0x05C1,0x05C0,0x041A,0x0274,0x013A,0x8000,0x8000],
        [0x0017,0x0013,0x70F0,0x4FA8,0xBCE0,0x4510,0xBEF0,0x8500,0x5F80,0x54C0,0x0371,0x02AF,0x02E5,0x01DF,0x02B0,0x01D7,0x0358,0x026A,0x01D6,0x011E,0x012D,0x00B1,0x011F,0x0059,0x01A0,0x00E3,0x0058,0x0040,0x0028,0x0014,0x8000,0x8000],
        [0x033D,0x0231,0x7E00,0x5000,0xB400,0xB000,0x4C00,0xB000,0x6000,0x5400,0x1ED6,0x1A31,0x1D14,0x183B,0x1BC2,0x16B2,0x1A32,0x15EF,0x15EE,0x1055,0x1334,0x0F2D,0x11F6,0x0C5D,0x1056,0x0AE1,0x0AE0,0x07A2,0x0464,0x0232,0x8000,0x8000],
        [0x0001,0x0001,0x7FFF,0x7FFF,0x0000,0x0000,0x0000,0x8100,0x0000,0x0000,0x1FFF,0x0FFF,0x1005,0x0005,0x0000,0x0000,0x1005,0x0005,0x0000,0x0000,0x0000,0x0000,0x0000,0x0000,0x0000,0x0000,0x1004,0x1002,0x0004,0x0002,0x8000,0x8000],
        [0x0001,0x0001,0x7FFF,0x7FFF,0x0000,0x0000,0x0000,0x0000,0x0000,0x0000,0x1FFF,0x0FFF,0x1005,0x0005,0x0000,0x0000,0x1005,0x0005,0x0000,0x0000,0x0000,0x0000,0x0000,0x0000,0x0000,0x0000,0x1004,0x1002,0x0004,0x0002,0x8000,0x8000],
        [0x0000,0x0000,0x0000,0x0000,0x0000,0x0000,0x0000,0x0000,0x0000,0x0000,0x0001,0x0001,0x0001,0x0001,0x0001,0x0001,0x0000,0x0000,0x0001,0x0001,0x0001,0x0001,0x0001,0x0001,0x0000,0x0000,0x0001,0x0001,0x0001,0x0001,0x0000,0x0000]];

      function psxFx(v, code, val, g) {
        if (!REC) return;
        var ch = psxs.ch[v]; if (!ch.seen) { ch.seen = true; mchan(ch.id, ch.chip, ch.label, 'pcm'); }
        REC.push({ c: ch.id, t: t, k: 'fx', fx: code, v: val & 255, g: !!g });
      }
      function psxKon(v, idx) {
        if (!psxs) psxInit();
        if (!PSXB || !PSXB.smp[idx] || v >= 24) return;
        var eon = ((psxs.r[0xCC] | (psxs.r[0xCD] << 16)) >> v) & 1;
        if (eon && !psxRev) {
          var rr0 = []; for (var ri = 0; ri < 32; ri++) rr0.push(psxs.r[0xE0 + ri]);
          psxRev = { base: psxs.r[0xD1], regs: rr0, volL: (psxs.r[0xC2] << 16) >> 16, volR: (psxs.r[0xC3] << 16) >> 16, master: !!(psxs.r[0xD5] & 0x80) };
          psxs.evl = psxs.r[0xC2]; psxs.evr = psxs.r[0xC3];
        }
        if (!psxs.eon) psxs.eon = new Uint8Array(24);
        if (eon !== psxs.eon[v]) { psxFx(v, 0x12, eon); psxs.eon[v] = eon; }
        var S = PSXB.smp[idx];
        var s = pcmSample(NOME, 'adpcm' + idx, function () { return psxAdpcm(PSXB.blob, S.off, S.len, S.loop); }, HZ);
        if (!s) return;
        var rate = psxRate(v), vv = psxVol(v); if (rate <= 0) return;
        if (s.base == null && s.loop >= 0 && !s.loopTried) loopPitch(s);
        // ADSR da voz (registradores +8 e +A): ataque, decaimento, sustentação e o tempo que a nota leva para sumir depois de soltar
        psxs.ch[v].keyOn(s, rate, vv.v, vv.pan, null, [psxs.r[v * 8 + 4], psxs.r[v * 8 + 5]]); psxs.on[v] = 1; psxs.kt[v] = t; psxs.ended[v] = 0;
        psxs.adsrCur[v * 2] = psxs.r[v * 8 + 4]; psxs.adsrCur[v * 2 + 1] = psxs.r[v * 8 + 5]; psxs.adsrPend[v] = -1;
        if (psxs.ch[v].lastEv) psxs.ch[v].lastEv.lr = vv.lr;
        if (psxs.ch[v].on) psxs.ch[v].on.lr = vv.lr;
        psxs.until[v] = s.loop >= 0 ? 1e15 : t + s.len * (s.r0 || s.rate) / s.rate / rate * 44100;
      }
      // sample sem loop acabou: a voz cala sozinha (o jogo não mandou KEY OFF); 'auto' para a ida e volta não escrever um OFF
      function psxFrame() {
        if (psxs.rvDirty != null && t >= psxs.rvDirty) {
          var tNow = t; t = psxs.rvDirty; psxs.rvDirty = null;
          for (var pk = 0; pk < 10; pk++) {
            var same = true; for (var pj = 0; pj < 32 && same; pj++) if (PSX_RV_PRESETS[pk][pj] !== psxs.r[0xE0 + pj]) same = false;
            if (same) { if (psxs.rvPreset !== pk) { psxFx(0, 0x19, pk, true); psxs.rvPreset = pk; } break; }
          }
          t = tNow;
        }
        for (var av = 0; av < 24; av++) {
          var ap = psxs.adsrPend[av]; if (ap < 0 || t - ap < 44) continue;
          psxs.adsrPend[av] = -1;
          // (a voz pode ter sido solta logo depois: a soltura nova vale para ela — o caso mais comum, trocar a soltura e
          // mandar KEY OFF no mesmo quadro)
          if (psxs.kt[av] >= ap) continue;
          var tSave = t; t = ap; pcmOutOfOrder = true;
          for (var aw = 0; aw < 2; aw++) {
            var nv = psxs.r[av * 8 + 4 + aw], ov = psxs.adsrCur[av * 2 + aw];
            if ((nv ^ ov) & 0xFF00) psxFx(av, 0x20 + aw * 2, nv >> 8);
            if ((nv ^ ov) & 0xFF) psxFx(av, 0x21 + aw * 2, nv & 0xFF);
            psxs.adsrCur[av * 2 + aw] = nv;
          }
          t = tSave;
        }
        psxFrame0();
      }
      function psxFrame0() { for (var v = 0; v < 24; v++) if (psxs.on[v] && t >= psxs.until[v]) { psxs.ch[v].keyOff(psxs.until[v], true); psxs.on[v] = 0; psxs.ended[v] = 1; } }
      return { write: psxWrite, kon: psxKon, frame: function () { if (psxs) psxFrame(); }, ativo: function () { return !!psxs; }, rev: function () { return psxRev; } };
    }
    var PSX1 = mkPsx('SPU', PSXB && PSXB.hz || 44100), PSX2 = PSXB && PSXB.ps2 ? mkPsx('SPU #2', PSXB.hz) : null;
    // ── SCSP do Saturn (vem de SSF): 32 slots de sample PCM (16 ou 8 bits) ──
    // comandos próprios: 0xEC al ah dl dh (escrita no registrador), 0xED ss il ih 00 (slot liga com o sample n), 0xEE ss (slot desliga)
    // altura: OCT/FNS; volume: TL (0,375 dB por passo, vai para a coluna de volume); envelope: registradores +8/+A no
    // instrumento (EX1/EX2), trocas no meio da nota viram 10-17; o resto do slot (LFO, FM, saídas, DSP, fonte) vira os
    // efeitos 18-2B quando muda, e o volume geral (MVOL), 2C
    var scsps = null, SCSPB = opts && opts.scsp;
    var SCSP_FX = [
      // [registrador, deslocamento, máscara, efeito]
      [0x12, 10, 31, 0x18], [0x12, 8, 3, 0x19], [0x12, 5, 7, 0x1A], [0x12, 3, 3, 0x1B], [0x12, 0, 7, 0x1C], [0x12, 15, 1, 0x1D],
      [0x0E, 12, 15, 0x1E], [0x0E, 6, 63, 0x1F], [0x0E, 0, 63, 0x20],
      [0x16, 13, 7, 0x21], [0x16, 8, 31, 0x22], [0x16, 5, 7, 0x23], [0x16, 0, 31, 0x24], [0x14, 3, 15, 0x25], [0x14, 0, 7, 0x26],
      [0x00, 7, 3, 0x28], [0x00, 9, 3, 0x29], [0x0C, 9, 1, 0x2A], [0x0C, 8, 1, 0x2B]];
    var SCSP_ENV = [[0x08, 0, 31, 0x10], [0x08, 6, 31, 0x11], [0x08, 11, 31, 0x12], [0x0A, 0, 31, 0x13], [0x0A, 5, 31, 0x14], [0x0A, 10, 15, 0x15], [0x08, 5, 1, 0x16], [0x0A, 14, 1, 0x17]];
    function satInit() {
      scsps = { r: new Uint16Array(0x800), ch: pcmChanSet('SCSP', 32, 'Slot'), on: new Uint8Array(32), until: new Float64Array(32), kt: new Float64Array(32).fill(-1e9), ended: new Uint8Array(32),
        st: [], envPend: new Float64Array(32).fill(-1), envCur: new Uint16Array(64), lp: new Int8Array(32).fill(-1), lpS: new Int8Array(32), mvol: 15, dspUsed: false };
      for (var i = 0; i < 32; i++) scsps.st.push({ 0x00: 0, 0x0C: 0, 0x0E: 0, 0x12: 0, 0x14: 0, 0x16: 0xE000 });
      // (altura: cada passo do FNS conta, ~1 cent: o padrão de 5 cents deixava o slide andar aos saltos)
      scsps.ch.forEach(function (c) { c.drumPitch = !(typeof self !== "undefined" && self.RG_NODRUMPITCH); c.pitchEps = 0.004; });
    }
    function satR(v, k) { return scsps.r[(v * 0x20 + k) >> 1]; }
    function satRate(v) { var p = satR(v, 0x10), oc = (p >> 11) & 15; if (oc & 8) oc -= 16; return 44100 * Math.pow(2, oc) * (1024 + (p & 0x3FF)) / 1024; }
    function satVol(v) { return Math.pow(10, -0.375 * (satR(v, 0x0C) & 255) / 20); }
    function satFx(v, code, val, g) {
      if (!REC) return;
      var ch = scsps.ch[v]; if (!ch.seen) { ch.seen = true; mchan(ch.id, ch.chip, ch.label, 'pcm'); }
      REC.push({ c: ch.id, t: t, k: 'fx', fx: code, v: val & 255, g: !!g });
    }
    // o que mudou no slot desde o último efeito (o Furnace guarda esses registradores no canal)
    function satSync(v) {
      var S = scsps.st[v];
      SCSP_FX.forEach(function (f) {
        var nv = (satR(v, f[0]) >> f[1]) & f[2], ov = (S[f[0]] >> f[1]) & f[2];
        if (nv !== ov) { satFx(v, f[3], nv); S[f[0]] = (S[f[0]] & ~(f[2] << f[1])) | (nv << f[1]); }
      });
      if (scsps.dspUsed === false && (((satR(v, 0x16) >> 5) & 7) || (satR(v, 0x14) & 7))) scsps.dspUsed = true;
    }
    function satWrite(a, d) {
      if (!scsps) satInit();
      a &= 0xFFE; scsps.r[a >> 1] = d;
      if (a < 0x400) {
        var v = a >> 5, k = a & 0x1E;
        if (k === 0x00) {
          // tipo do loop trocado com a nota tocando: 27xx (4 = volta ao do sample)
          if (scsps.on[v]) { var lp = (d >> 5) & 3; var want = lp === scsps.lpS[v] ? -1 : lp; if (want !== scsps.lp[v]) { satFx(v, 0x27, want < 0 ? 4 : want); scsps.lp[v] = want; } }
          if (scsps.on[v] || scsps.ch[v].seen) satSync(v);
        } else if (k === 0x10) { if (scsps.on[v]) scsps.ch[v].setRate(satRate(v)); else if (scsps.ch[v].rel) scsps.ch[v].setRate(satRate(v)); }
        else if (k === 0x0C) { if (scsps.on[v]) { var vl = satVol(v); scsps.ch[v].setVol(vl, vl * 0.02); } if (scsps.on[v] || scsps.ch[v].seen) satSync(v); }
        else if (k === 0x08 || k === 0x0A) { if (scsps.on[v] && scsps.envPend[v] < 0) scsps.envPend[v] = t; }
        else if (k === 0x0E || k === 0x12 || k === 0x14 || k === 0x16) { if (scsps.on[v] || scsps.ch[v].seen) satSync(v); }
      } else if (a === 0x400) {
        var mv = d & 15;
        if (mv !== scsps.mvol) { scsps.mvol = mv; satFx(0, 0x2C, mv, true); }
      }
    }
    function satKon(v, idx) {
      if (!scsps) satInit();
      if (!SCSPB || !SCSPB.smp[idx] || v >= 32) return;
      var S = SCSPB.smp[idx];
      var s = pcmSample('SCSP', 'pcm' + idx, function () {
        var n = S.len, out = new Float32Array(n), B = SCSPB.blob;
        if (S.pcm8) for (var i = 0; i < n; i++) out[i] = ((B[S.off + i] << 24) >> 24) / 128;
        else for (var j = 0; j < n; j++) out[j] = ((B[S.off + 2 * j] | (B[S.off + 2 * j + 1] << 8)) << 16 >> 16) / 32768;
        return { data: out, loop: S.lp ? S.loop : -1, lmode: S.lp === 2 ? 1 : S.lp === 3 ? 2 : 0, pcm8: S.pcm8, full: true, long: true };
      }, 44100);
      if (!s) return;
      var rate = satRate(v); if (rate <= 0) return;
      satSync(v);
      // tipo do loop: o do sample; se o anterior foi trocado com 27xx, volta
      scsps.lpS[v] = S.lp; if (scsps.lp[v] !== -1) { satFx(v, 0x27, 4); scsps.lp[v] = -1; }
      if (s.base == null && s.loop >= 0 && !s.loopTried) loopPitch(s);
      scsps.ch[v].keyOn(s, rate, satVol(v), 0, null, [satR(v, 0x08), satR(v, 0x0A) & 0x7FFF]); scsps.on[v] = 1; scsps.kt[v] = t; scsps.ended[v] = 0;
      scsps.envCur[v * 2] = satR(v, 0x08); scsps.envCur[v * 2 + 1] = satR(v, 0x0A) & 0x7FFF; scsps.envPend[v] = -1;
      scsps.until[v] = S.lp ? 1e15 : t + s.len * (s.r0 || s.rate) / s.rate / rate * 44100;
    }
    function satKoff(v) {
      if (!scsps || v >= 32) return;
      if (scsps.on[v]) { scsps.ch[v].keyOff(); scsps.on[v] = 0; }
      else if (scsps.ended[v] && REC) { REC.push({ c: scsps.ch[v].id, t: t, k: 'off' }); scsps.ended[v] = 0; }
    }
    function satFrame() {
      for (var av = 0; av < 32; av++) {
        var ap = scsps.envPend[av]; if (ap < 0 || t - ap < 44) continue;
        scsps.envPend[av] = -1;
        if (scsps.kt[av] >= ap) continue;
        var tSave = t; t = ap; pcmOutOfOrder = true;
        var e1 = satR(av, 0x08), e2 = satR(av, 0x0A) & 0x7FFF, o1 = scsps.envCur[av * 2], o2 = scsps.envCur[av * 2 + 1];
        SCSP_ENV.forEach(function (f) { var nv = ((f[0] === 0x08 ? e1 : e2) >> f[1]) & f[2], ov = ((f[0] === 0x08 ? o1 : o2) >> f[1]) & f[2]; if (nv !== ov) satFx(av, f[3], nv); });
        scsps.envCur[av * 2] = e1; scsps.envCur[av * 2 + 1] = e2;
        t = tSave;
      }
      for (var v = 0; v < 32; v++) if (scsps.on[v] && t >= scsps.until[v]) { scsps.ch[v].keyOff(scsps.until[v], true); scsps.on[v] = 0; scsps.ended[v] = 1; }
    }
    // ── AICA do Dreamcast (vem de DSF): 64 canais de sample PCM (16 ou 8 bits; o ADPCM chega já em 16 bits) ──
    // comandos próprios: 0xF4 al ah dl dh (escrita no registrador), 0xF5 cc il ih 00 (canal liga com o sample n), 0xF6 cc (canal desliga)
    // mesma lógica do SCSP acima, nas posições do AICA (canal a cada 0x80, registrador a cada 4 bytes): altura +18, volume TL
    // (+28, bits 8-15), envelope +10/+14 no instrumento (EX1/EX2, com os bits do SCSP); LFO, saída, DSP, fonte e o filtro
    // passa-baixa (+28 a +44) viram os efeitos do chip "Sega Dreamcast AICA" do Tracker quando mudam; MVOL, 2C
    var aicas = null, AICAB = opts && opts.aica;
    var AICA_FX = [
      // [registrador, deslocamento, máscara, efeito, invertido]
      [0x1C, 10, 31, 0x18], [0x1C, 8, 3, 0x19], [0x1C, 5, 7, 0x1A], [0x1C, 3, 3, 0x1B], [0x1C, 0, 7, 0x1C], [0x1C, 15, 1, 0x1D],
      [0x24, 8, 15, 0x21], [0x24, 0, 31, 0x22], [0x20, 0, 15, 0x25], [0x20, 4, 15, 0x26], [0x00, 10, 1, 0x28],
      [0x28, 5, 1, 0x30, 1], [0x28, 0, 31, 0x31], [0x2C, 5, 255, 0x32], [0x34, 5, 255, 0x33], [0x40, 8, 31, 0x34], [0x44, 0, 31, 0x35]];
    var AICA_ENV = [[0x10, 0, 31, 0x10], [0x10, 6, 31, 0x11], [0x10, 11, 31, 0x12], [0x14, 0, 31, 0x13], [0x14, 5, 31, 0x14], [0x14, 10, 15, 0x15], [0x14, 14, 1, 0x17]];
    function aicaInit() {
      aicas = { r: new Uint16Array(0xC00), ch: pcmChanSet('AICA', 64, 'Channel'), on: new Uint8Array(64), until: new Float64Array(64), kt: new Float64Array(64).fill(-1e9), ended: new Uint8Array(64),
        st: [], envPend: new Float64Array(64).fill(-1), envCur: new Uint16Array(128), lp: new Int8Array(64).fill(-1), lpS: new Int8Array(64), mvol: 15 };
      // (o que o canal do Tracker tem ao começar: saída direta 15, filtro desligado e aberto)
      for (var i = 0; i < 64; i++) aicas.st.push({ 0x00: 0, 0x1C: 0, 0x20: 0, 0x24: 0x0F00, 0x28: 0x24, 0x2C: 0x1FF8, 0x34: 0x1FF8, 0x40: 0x1F00, 0x44: 0x1F });
      aicas.ch.forEach(function (c) { c.drumPitch = !(typeof self !== "undefined" && self.RG_NODRUMPITCH); c.pitchEps = 0.004; });
    }
    function aicaR(v, k) { return aicas.r[(v * 0x80 + k) >> 2]; }
    function aicaRate(v) { var p = aicaR(v, 0x18), oc = (p >> 11) & 15; if (oc & 8) oc -= 16; return 44100 * Math.pow(2, oc) * (1024 + (p & 0x3FF)) / 1024; }
    function aicaVol(v) { return Math.pow(10, -0.375 * ((aicaR(v, 0x28) >> 8) & 255) / 20); }
    function aicaFx(v, code, val, g) {
      if (!REC) return;
      var ch = aicas.ch[v]; if (!ch.seen) { ch.seen = true; mchan(ch.id, ch.chip, ch.label, 'pcm'); }
      REC.push({ c: ch.id, t: t, k: 'fx', fx: code, v: val & 255, g: !!g });
    }
    function aicaSync(v) {
      var S = aicas.st[v];
      AICA_FX.forEach(function (f) {
        var nv = (aicaR(v, f[0]) >> f[1]) & f[2], ov = (S[f[0]] >> f[1]) & f[2];
        if (nv !== ov) { aicaFx(v, f[3], f[4] ? 1 - nv : nv); S[f[0]] = (S[f[0]] & ~(f[2] << f[1])) | (nv << f[1]); }
      });
    }
    function aicaWrite(a, d) {
      if (!aicas) aicaInit();
      a &= 0x3FFC; if (a >= 0x3000) return;
      aicas.r[a >> 2] = d;
      if (a < 0x2000) {
        var v = a >> 7, k = a & 0x7C, on = aicas.on[v], vis = on || aicas.ch[v].seen;
        if (k === 0x00) {
          // loop trocado com a nota tocando: 27xx (4 = volta ao do sample)
          if (on) { var lp = (d >> 9) & 1; var want = lp === aicas.lpS[v] ? -1 : lp; if (want !== aicas.lp[v]) { aicaFx(v, 0x27, want < 0 ? 4 : want); aicas.lp[v] = want; } }
          if (vis) aicaSync(v);
        } else if (k === 0x18) { if (on || aicas.ch[v].rel) aicas.ch[v].setRate(aicaRate(v)); }
        else if (k === 0x28) { if (on) { var vl = aicaVol(v); aicas.ch[v].setVol(vl, vl * 0.02); } if (vis) aicaSync(v); }
        else if (k === 0x10 || k === 0x14) { if (on && aicas.envPend[v] < 0) aicas.envPend[v] = t; }
        else if (k >= 0x1C && k <= 0x44) { if (vis) aicaSync(v); }
      } else if (a === 0x2800) {
        var mv = d & 15;
        if (mv !== aicas.mvol) { aicas.mvol = mv; aicaFx(0, 0x2C, mv, true); }
      }
    }
    function aicaKon(v, idx) {
      if (!aicas) aicaInit();
      if (!AICAB || !AICAB.smp[idx] || v >= 64) return;
      var S = AICAB.smp[idx];
      var s = pcmSample('AICA', 'pcm' + idx, function () {
        var n = S.len, out = new Float32Array(n), B = AICAB.blob;
        if (S.pcm8) for (var i = 0; i < n; i++) out[i] = ((B[S.off + i] << 24) >> 24) / 128;
        else for (var j = 0; j < n; j++) out[j] = ((B[S.off + 2 * j] | (B[S.off + 2 * j + 1] << 8)) << 16 >> 16) / 32768;
        return { data: out, loop: S.lp ? S.loop : -1, lmode: 0, pcm8: S.pcm8, full: true, long: true };
      }, 44100);
      if (!s) return;
      var rate = aicaRate(v); if (rate <= 0) return;
      aicaSync(v);
      aicas.lpS[v] = S.lp; if (aicas.lp[v] !== -1) { aicaFx(v, 0x27, 4); aicas.lp[v] = -1; }
      if (s.base == null && s.loop >= 0 && !s.loopTried) loopPitch(s);
      var e1 = aicaR(v, 0x10) & 0xFFDF, e2 = aicaR(v, 0x14) & 0x7FFF;
      aicas.ch[v].keyOn(s, rate, aicaVol(v), 0, null, [e1, e2]); aicas.on[v] = 1; aicas.kt[v] = t; aicas.ended[v] = 0;
      aicas.envCur[v * 2] = e1; aicas.envCur[v * 2 + 1] = e2; aicas.envPend[v] = -1;
      aicas.until[v] = S.lp ? 1e15 : t + s.len * (s.r0 || s.rate) / s.rate / rate * 44100;
    }
    function aicaKoff(v) {
      if (!aicas || v >= 64) return;
      if (aicas.on[v]) { aicas.ch[v].keyOff(); aicas.on[v] = 0; }
      else if (aicas.ended[v] && REC) { REC.push({ c: aicas.ch[v].id, t: t, k: 'off' }); aicas.ended[v] = 0; }
    }
    function aicaFrame() {
      for (var av = 0; av < 64; av++) {
        var ap = aicas.envPend[av]; if (ap < 0 || t - ap < 44) continue;
        aicas.envPend[av] = -1;
        if (aicas.kt[av] >= ap) continue;
        var tSave = t; t = ap; pcmOutOfOrder = true;
        var e1 = aicaR(av, 0x10) & 0xFFDF, e2 = aicaR(av, 0x14) & 0x7FFF, o1 = aicas.envCur[av * 2], o2 = aicas.envCur[av * 2 + 1];
        AICA_ENV.forEach(function (f) { var nv = ((f[0] === 0x10 ? e1 : e2) >> f[1]) & f[2], ov = ((f[0] === 0x10 ? o1 : o2) >> f[1]) & f[2]; if (nv !== ov) aicaFx(av, f[3], nv); });
        aicas.envCur[av * 2] = e1; aicas.envCur[av * 2 + 1] = e2;
        t = tSave;
      }
      for (var v = 0; v < 64; v++) if (aicas.on[v] && t >= aicas.until[v]) { aicas.ch[v].keyOff(aicas.until[v], true); aicas.on[v] = 0; aicas.ended[v] = 1; }
    }
    // ── SPU do Nintendo DS (vem de 2SF): 16 canais de sample (PCM8, PCM16, IMA-ADPCM); 8-13 também onda quadrada, 14-15 ruído ──
    // comandos próprios: 0xE4 ss rr lo hi (escrita), 0xE6/E7/E8/E9 (parâmetros, loop, tamanho, timer do KEY ON), 0xE5 cc il ih 00 (canal liga)
    var ndss = null, NDSB = opts && opts.nds, NDS_K = { p: 0, ls: 0, ln: 0, tm: 0 };
    var IMA_STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
    var IMA_IDX = [-1, -1, -1, -1, 2, 4, 6, 8];
    function ndsDecode(buf, off, len, fmt, lsWords, rep) {
      var out, lp = -1, i;
      if (fmt === 0) { out = new Float32Array(len); for (i = 0; i < len; i++) out[i] = ((buf[off + i] << 24) >> 24) / 128; lp = lsWords * 4; }
      else if (fmt === 1) { var n2 = len >> 1; out = new Float32Array(n2); for (i = 0; i < n2; i++) out[i] = (((buf[off + 2 * i] | (buf[off + 2 * i + 1] << 8)) << 16) >> 16) / 32768; lp = lsWords * 2; }
      else {
        if (len < 4) return null;
        var sig = ((buf[off] | (buf[off + 1] << 8)) << 16) >> 16, idx = Math.min(88, buf[off + 2] & 127), o = 0;
        out = new Float32Array((len - 4) * 2);
        for (i = 4; i < len; i++) for (var hn = 0; hn < 2; hn++) {
          var v = hn ? buf[off + i] >> 4 : buf[off + i] & 15, st = IMA_STEP[idx], df = st >> 3;
          if (v & 1) df += st >> 2; if (v & 2) df += st >> 1; if (v & 4) df += st;
          sig += (v & 8) ? -df : df; if (sig > 32767) sig = 32767; else if (sig < -32768) sig = -32768;
          idx += IMA_IDX[v & 7]; if (idx < 0) idx = 0; else if (idx > 88) idx = 88;
          out[o++] = sig / 32768;
        }
        lp = Math.max(0, lsWords * 4 - 4) * 2;
      }
      return { data: out, loop: rep === 1 && lp < out.length ? lp : -1 };
    }
    function ndsPsg(duty) {   // onda quadrada de 8 passos (4 ciclos) em loop; tocada a 8× a frequência
      var o = new Float32Array(32); for (var i = 0; i < 32; i++) o[i] = (i & 7) <= duty ? 0.7 : -0.7; return { data: o, loop: 0 };
    }
    function ndsNoise() { var o = new Float32Array(32768), x = 0x7FFF; for (var i = 0; i < o.length; i++) { var c = x & 1; x >>= 1; if (c) x ^= 0x6000; o[i] = c ? -0.7 : 0.7; } return { data: o, loop: 0 }; }
    function ndsInit() { ndss = { r: new Uint8Array(256), ch: pcmChanSet('NDS', 16, 'Canal'), on: new Uint8Array(16), until: new Float64Array(16), mul: new Float64Array(16).fill(1) }; }
    var NDS_SH = [1, 0.5, 0.25, 0.0625];
    function ndsVol(c) { var r = ndsss(c), v = r & 127, ds = (r >> 8) & 3, pan = (r >> 16) & 127; return { v: Math.min(1, v / 127 * NDS_SH[ds] * 1.2), pan: pan }; }
    function ndsss(c) { var q = c * 16; return (ndss.r[q] | (ndss.r[q + 1] << 8) | (ndss.r[q + 2] << 16) | (ndss.r[q + 3] << 24)) >>> 0; }
    function ndsTmr(c) { return ndss.r[c * 16 + 8] | (ndss.r[c * 16 + 9] << 8); }
    function ndsWrite(sz, a, d) {
      if (!ndss) ndsInit();
      var was = [], c;
      c = a >> 4; var k = a & 15;
      ndss.r[a] = d & 255; if (sz === 2) ndss.r[(a + 1) & 255] = (d >> 8) & 255;
      if (c > 15 || !ndss.on[c]) return;
      var hi = k + sz - 1;
      if (k <= 3 && hi >= 0) {
        if (!(ndsss(c) & 0x80000000)) { ndss.ch[c].keyOff(); ndss.on[c] = 0; return; }
        if (k <= 2) { var vv = ndsVol(c); ndss.ch[c].setVol(vv.v); }
      } else if (k >= 8 && k <= 9) { var tm = ndsTmr(c); if (tm < 0x10000) ndss.ch[c].setRate(16756991 / (0x10000 - tm) * ndss.mul[c]); }
    }
    function ndsKon(c, idx) {
      if (!ndss) ndsInit(); if (c > 15) return;
      var P = NDS_K.p, vol = P & 127, ds = (P >> 7) & 3, pan = (P >> 9) & 127, rep = (P >> 16) & 3, fmt = (P >> 18) & 3, duty = (P >> 20) & 7;
      var tm = NDS_K.tm & 0xFFFF, rate = 16756991 / (0x10000 - tm), s = null, mul = 1;
      if (fmt === 3) {
        if (c >= 14) { s = pcmSample('NDS', 'noise', ndsNoise, 32768); if (s) { s.base = null; s.drum = 42; s.loopTried = true; } }
        else if (c >= 8) { s = pcmSample('NDS', 'psg' + duty, function () { return ndsPsg(duty); }, 8 * 440); if (s) { s.base = 69; s.drum = null; } }   // 8 passos por ciclo: a 3520 Hz, lá 440
      } else {
        if (!NDSB || idx === 0xFFFF || !NDSB.smp[idx]) return;
        var S = NDSB.smp[idx];
        s = pcmSample('NDS', 'smp' + idx + '_' + fmt + '_' + NDS_K.ls + '_' + rep, function () { return ndsDecode(NDSB.blob, S.off, S.len, fmt, NDS_K.ls, rep); }, rate);
      }
      if (!s || rate <= 0) return;
      if (ndss.on[c]) ndss.ch[c].keyOff();
      if (s.base == null && s.loop >= 0 && !s.loopTried) loopPitch(s);
      var v = Math.min(1, vol / 127 * NDS_SH[ds] * 1.2);
      ndss.mul[c] = mul;
      ndss.ch[c].keyOn(s, rate, v, pan); ndss.on[c] = 1;
      ndss.until[c] = s.loop >= 0 ? 1e15 : t + s.len * (s.r0 || s.rate) / s.rate / rate * 44100;
    }
    function ndsFrame() { for (var c = 0; c < 16; c++) if (ndss.on[c] && t >= ndss.until[c]) { ndss.ch[c].keyOff(ndss.until[c]); ndss.on[c] = 0; } }
    // ── Game Boy Advance (vem de GSF): os 12 canais de sample do driver MP2K, lidos da RAM do jogo ──
    // 0xEA valor de 32 bits · 0xEB cc op: 1 frequência (Hz), 2 nota, 3 estado/volume, 4 liga com o sample n, 5 cala
    // ── Paula do Amiga (vem do rg-raros.wasm): 4 vozes de sample; os formatos com 7 ou 8 vozes ocupam uma segunda Paula ──
    var paus = null, PAUB = opts && opts.paula;
    function pauCmd(c, op, id) {
      if (!paus) {   // (o PPZ8 do PC-98 vai no C140 e o RF5C68 do FM Towns nele mesmo: esses têm posição por voz)
        var pk = PAUB && PAUB.chip || 0, qn = pk === 1 ? pcmChanSet('RF5C68', 8, 'Canal') : pk === 2 ? pcmChanSet('C140', 24, 'Canal') : pcmChanSet('Paula', 4, 'Canal').concat(PAUB && PAUB.oito ? pcmChanSet('Paula #2', 4, 'Canal') : []);
        paus = { nome: ['Paula', 'RF5C68', 'C140'][pk], ch: qn, on: new Uint8Array(24), fr: new Float64Array(24), vol: new Float64Array(24), pan: new Uint8Array(24).fill(64), fim: new Float64Array(24) };
      }
      if (!paus.ch[c]) return;
      if (op === 1) { paus.fr[c] = GBA_V / 256; if (paus.on[c] && paus.fr[c] > 0) paus.ch[c].setRate(paus.fr[c]); }
      else if (op === 3) { paus.vol[c] = GBA_V / 65535; if (paus.on[c]) paus.ch[c].setVol(paus.vol[c]); }
      else if (op === 4) {
        var S = PAUB && PAUB.smp[id]; if (!S || !S.len) return;
        var rate = paus.fr[c] || 8287, s = pcmSample(paus.nome, 'a' + id, function () {
          var n = S.ls >= 0 ? Math.min(S.len, S.le) : S.len, o = new Float32Array(n); for (var i = 0; i < n; i++) o[i] = ((PAUB.blob[S.off + i] << 24) >> 24) / 128;
          return { data: o, loop: S.ls >= 0 && S.ls < n ? S.ls : -1 };
        }, rate);
        if (!s) return;
        if (paus.on[c]) paus.ch[c].keyOff();
        if (s.base == null && s.loop >= 0 && !s.loopTried) loopPitch(s);
        paus.ch[c].keyOn(s, rate, paus.vol[c], paus.pan[c]); paus.on[c] = 1; paus.fim[c] = S.ls >= 0 ? 1e15 : t + S.len / rate * 44100;
      } else if (op === 5) { if (paus.on[c]) { paus.ch[c].keyOff(); paus.on[c] = 0; } }
      else if (op === 6) paus.pan[c] = id & 127;
    }
    function pauFrame() { for (var c = 0; c < paus.ch.length; c++) if (paus.on[c] && t >= paus.fim[c]) { paus.ch[c].keyOff(paus.fim[c]); paus.on[c] = 0; } }
    var gbas = null, GBAB = opts && opts.gba, GBA_V = 0;
    function gbaDecode(S) {
      var buf = GBAB.blob, o = S.off, out, i;
      if (S.type & 1) {   // comprimido: blocos de 33 bytes = 1º valor + 64 diferenças de 4 bits
        var DT = [0, 1, 4, 9, 16, 25, 36, 49, -64, -49, -36, -25, -16, -9, -4, -1], nb = Math.floor(S.len / 33);
        out = new Float32Array(Math.min(S.size, nb * 64));
        for (var bk = 0, k = 0; bk < nb && k < out.length; bk++) {
          var q = o + bk * 33, v = (buf[q] << 24) >> 24;
          for (var j = 0; j < 64 && k < out.length; j++) {
            if (j) { var by = buf[q + 1 + (j >> 1)], nb4 = j & 1 ? by & 15 : by >> 4; v = (((v + DT[nb4]) << 24) >> 24); }
            out[k++] = v / 128;
          }
        }
      } else { var n0 = Math.min(S.size, S.len); out = new Float32Array(n0); for (i = 0; i < n0; i++) out[i] = ((buf[o + i] << 24) >> 24) / 128; }
      return { data: out, loop: S.loop && S.ls < out.length ? S.ls : -1 };
    }
    function gbaInit() { gbas = { ch: pcmChanSet('GBA', 12, 'Canal'), on: new Uint8Array(12), fr: new Float64Array(12), ev: new Uint32Array(12), key: new Uint32Array(12) }; }
    function gbaVol(c) { var e = gbas.ev[c], l = (e >> 8) & 255, r = (e >> 16) & 255; return { v: Math.min(1, (l + r) / 255 * 0.9), pan: l + r ? Math.round(64 + 63 * (r - l) / (l + r)) : 64 }; }
    function gbaCmd(c, op, id) {
      if (!gbas) gbaInit(); if (c > 11) return;
      if (op === 1) { gbas.fr[c] = GBA_V; if (gbas.on[c] && GBA_V > 0) gbas.ch[c].setRate(GBA_V); }
      else if (op === 2) gbas.key[c] = GBA_V;
      else if (op === 3) {
        gbas.ev[c] = GBA_V;
        if (gbas.on[c]) { var vv = gbaVol(c); gbas.ch[c].setVol(vv.v); }
      } else if (op === 4) {
        if (!GBAB || id === 0xFFFF || !GBAB.smp[id]) return;
        var S = GBAB.smp[id], fixed = (gbas.ev[c] >>> 24) & 8, rate = gbas.fr[c];
        var s = pcmSample('GBA', 'mp' + id, function () { return gbaDecode(S); }, S.freq > 0 ? S.freq / 1024 : GBAB.pcm || 13379);
        if (!s || rate <= 0) return;
        // o MP2K toca o sample na taxa do cabeçalho quando a nota é dó 4 (60): a nota do timbre é exata, sem adivinhar
        if (!fixed && S.freq > 0 && !s.gbaBase) { s.base = 60; s.drum = null; s.gbaBase = true; }
        if (gbas.on[c]) gbas.ch[c].keyOff();
        var v0 = gbaVol(c);
        gbas.ch[c].keyOn(s, rate, v0.v, v0.pan); gbas.on[c] = 1;
      } else if (op === 5) { if (gbas.on[c]) { gbas.ch[c].keyOff(); gbas.on[c] = 0; } }
    }
    function sdspInit() { sdsp = { ended: 0, r: new Uint8Array(128), ch: pcmChanSet('S-DSP', 8, 'Voz'), until: [0, 0, 0, 0, 0, 0, 0, 0], on: [0, 0, 0, 0, 0, 0, 0, 0] }; sdsp.ch.forEach(function (c) { c.drumPitch = !(typeof self !== "undefined" && self.RG_NODRUMPITCH); }); }
    // eco do SNES (global): guarda a configuração que a música usa (volume, atraso, retorno e filtro) quando o eco está ligado
    var snesEcho = null;
    function sdspEchoSnap() {
      var r = sdsp.r, sg = function (x) { return (x << 24) >> 24; };
      if (r[0x6C] & 0x20) return;   // escrita do eco desligada
      var vl = sg(r[0x2C]), vr = sg(r[0x3C]); if (!vl && !vr) return;
      snesEcho = { volL: vl, volR: vr, delay: r[0x7D] & 15, fb: sg(r[0x0D]), fir: [0, 1, 2, 3, 4, 5, 6, 7].map(function (i) { return sg(r[i * 16 + 15]); }) };
    }
    function sdspRate(v) { return 32000 * (((sdsp.r[v * 16 + 3] & 0x3F) << 8) | sdsp.r[v * 16 + 2]) / 4096; }
    // volume = lado mais alto (o SNES do Furnace usa o lado mais alto como volume e o outro pela proporção do pan)
    function sdspVol(v) { var l = (sdsp.r[v * 16] << 24) >> 24, r = (sdsp.r[v * 16 + 1] << 24) >> 24; return { lr: [Math.abs(l), Math.abs(r)], v: Math.min(1, Math.max(Math.abs(l), Math.abs(r)) / 127), pan: Math.abs(l) + Math.abs(r) ? Math.round(64 + 63 * (Math.abs(r) - Math.abs(l)) / (Math.abs(l) + Math.abs(r))) : 64 }; }
    // RG: altura (2 bytes) e volume (esquerda/direita) são escritos um registrador de cada vez: no instante entre as duas
    // escritas o registrador tem meio valor velho e meio novo (ex.: 0x10B7 -> 0x1052 -> 0x1652). tratado na hora, isso virava
    // uma nota falsa "entre notas" (o arpejo do canal 5 do Torchkas desafinava). agora espera o par (até 1 ms) e só então muda.
    function sdspFlush() {
      if (!sdsp || !sdsp.pend) return;
      var P = sdsp.pend; sdsp.pend = null;
      var tsave = t; t = P.t;
      for (var v = 0; v < 8; v++) {
        if (!sdsp.on[v]) continue;
        if (P.p & (1 << v)) sdsp.ch[v].setRate(sdspRate(v));
        if (P.v & (1 << v)) { var vv = sdspVol(v); sdsp.ch[v].setVol(vv.v, 0.5 / 127); sdsp.ch[v].setLR(vv.lr, vv.pan); }
      }
      t = tsave;
    }
    // RG: ajustes do S-DSP que o jogo muda no meio da música viram efeitos do Furnace na hora (antes só valiam no KEY ON
    // da nota, ou uma vez para a música toda, como o eco). por voz, com a nota soando: 11 ruído, 12 eco, 13 modulação de
    // altura, 14 inversão; globais: 18 eco ligado, 19 atraso, 1A/1B volume do eco, 1C retorno, 1D frequência do ruído,
    // 1E/1F volume geral, 30-37 filtro. (teste de ida e volta do SNES: essas seções saíam diferentes)
    function sdspFx(v, code, val) {
      if (!REC) return;
      var ch = sdsp.ch[v]; if (!ch.seen) { ch.seen = true; mchan(ch.id, ch.chip, ch.label, 'pcm'); }
      REC.push({ c: ch.id, t: t, k: 'fx', fx: code, v: val & 255, g: v === -1 });
    }
    // globais: cada código num canal fixo (no máximo 2 por canal numa linha, para não passar de 8 colunas de efeito)
    var SDSP_GCH = { 0x18: 0, 0x19: 0, 0x1A: 1, 0x1B: 1, 0x1C: 2, 0x1D: 2, 0x1E: 3, 0x1F: 3, 0x30: 4, 0x31: 4, 0x32: 5, 0x33: 5, 0x34: 6, 0x35: 6, 0x36: 7, 0x37: 7 };
    function sdspGfx(code, val) { if (!REC) return; var ch = sdsp.ch[SDSP_GCH[code]]; if (!ch.seen) { ch.seen = true; mchan(ch.id, ch.chip, ch.label, 'pcm'); } REC.push({ c: ch.id, t: t, k: 'fx', fx: code, v: val & 255, g: true }); }
    function sdspWatch(a, old, d) {
      var i, b;
      if (a === 0x3D || a === 0x4D || a === 0x2D) {
        var code = a === 0x3D ? 0x11 : a === 0x4D ? 0x12 : 0x13;
        for (i = 0; i < 8; i++) { b = 1 << i; if (((old ^ d) & b) && sdsp.on[i]) sdspFx(i, code, (d & b) ? 1 : 0); }
        return;
      }
      if ((a & 15) < 2 && (a >> 4) < 8) {
        var v = a >> 4; if (!sdsp.on[v]) return;
        if (((old ^ d) & 0x80)) {
          var r = sdsp.r, il = (a & 15) === 0 ? d & 0x80 : r[v * 16] & 0x80, ir = (a & 15) === 1 ? d & 0x80 : r[v * 16 + 1] & 0x80;
          sdspFx(v, 0x14, (il ? 0x10 : 0) | (ir ? 1 : 0));
        }
        return;
      }
      if ((a >> 4) < 8 && (a & 15) >= 4 && (a & 15) <= 7) {
        var vv2 = a >> 4;
        if (!sdsp.on[vv2] || old === d || t - (sdsp.kt ? sdsp.kt[vv2] : -1e9) < 0.003 * 44100) return;
        if ((a & 15) === 4) return;   // a troca de sample vem pelo comando 0xF1 (com o sample capturado)
        // envelope no meio da nota: ADSR (15 00 + 20-23) ou GAIN (15 modo + 16 valor)
        var r5 = sdsp.r[vv2 * 16 + 5], r6 = sdsp.r[vv2 * 16 + 6], r7 = sdsp.r[vv2 * 16 + 7];
        if (r5 & 0x80) { sdspFx(vv2, 0x15, 0); sdspFx(vv2, 0x20, r5 & 15); sdspFx(vv2, 0x21, (r5 >> 4) & 7); sdspFx(vv2, 0x22, r6 >> 5); sdspFx(vv2, 0x23, r6 & 31); }
        else if (r7 & 0x80) { sdspFx(vv2, 0x15, [2, 3, 4, 5][(r7 >> 5) & 3]); sdspFx(vv2, 0x16, r7 & 31); }
        else { sdspFx(vv2, 0x15, 1); sdspFx(vv2, 0x16, r7 & 127); }
        return;
      }
      if (old === d) return;
      if (a === 0x6C) { if ((old ^ d) & 0x20) sdspGfx(0x18, d & 0x20 ? 0 : 1); if ((old ^ d) & 31) sdspGfx(0x1D, d & 31); return; }
      if (a === 0x7D) { sdspGfx(0x19, d & 15); return; }
      if (a === 0x2C) { sdspGfx(0x1A, d); return; }
      if (a === 0x3C) { sdspGfx(0x1B, d); return; }
      if (a === 0x0D) { sdspGfx(0x1C, d); return; }
      if (a === 0x0C) { sdspGfx(0x1E, d); return; }
      if (a === 0x1C) { sdspGfx(0x1F, d); return; }
      if ((a & 15) === 15) { sdspGfx(0x30 + (a >> 4), d); return; }
    }
    function sdspWrite(a, d) {
      if (!sdsp) sdspInit();
      if (sdsp.pend && t - sdsp.pend.t > 44) sdspFlush();
      a &= 127;
      var old = sdsp.r[a]; if (!sdsp.wr) sdsp.wr = new Uint8Array(128);
      // 1ª escrita de um registrador global também conta (estado inicial; o Furnace começa com os valores padrão)
      if (!sdsp.wr[a]) { sdsp.wr[a] = 1; if (a !== 0x3D && a !== 0x4D && a !== 0x2D && ((a & 15) >= 2 || (a >> 4) >= 8 || (a & 15) === 15 || a === 0x0C || a === 0x1C)) old = (~d) & 255; }
      sdsp.r[a] = d;
      sdspWatch(a, old, d);
      var v = a >> 4, k = a & 15;
      if (k < 4 && v < 8 && sdsp.on[v]) {
        if (!sdsp.pend) sdsp.pend = { t: t, p: 0, v: 0 };
        if (k >= 2) sdsp.pend.p |= 1 << v; else sdsp.pend.v |= 1 << v;
      }
      if (a === 0x5C) {
        if (d) sdspFlush();
        for (var i = 0; i < 8; i++) {
          if ((d & (1 << i)) && sdsp.on[i]) { sdsp.ch[i].keyOff(); sdsp.on[i] = 0; }
          // KEY OFF do jogo depois que o sample sem loop já acabou: também vale (o original manda; no Furnace vira OFF)
          else if ((d & (1 << i)) && (sdsp.ended & (1 << i)) && REC) { REC.push({ c: sdsp.ch[i].id, t: t, k: 'off' }); sdsp.ended &= ~(1 << i); }
        }
      }
      if (a === 0x2C || a === 0x3C || a === 0x7D || a === 0x0D || a === 0x6C || (a & 15) === 15) sdspEchoSnap();
    }
    function sdspSwap(v, idx) {
      if (!SPCB || !SPCB.smp[idx]) return;
      var S = SPCB.smp[idx];
      var s = pcmSample('S-DSP', 'brr' + idx, function () { return brrDecode(SPCB.blob, S.off, S.len, S.loop); }, 32000);
      if (!s) return;
      var rate = sdspRate(v); if (rate <= 0) return;
      if (s.base == null && s.loop >= 0 && !s.loopTried) loopPitch(s);
      var er = sdsp.r, env = [er[v * 16 + 5], er[v * 16 + 6], er[v * 16 + 7], (er[0x4D] >> v) & 1, (er[0x3D] >> v) & 1, er[0x6C] & 31, (er[0x2D] >> v) & 1, (er[v * 16] & 0x80 ? 16 : 0) | (er[v * 16 + 1] & 0x80 ? 8 : 0)];
      sdsp.ch[v].swap(s, rate, env);
      sdsp.until[v] = s.loop >= 0 ? 1e15 : t + s.len * (s.r0 || s.rate) / s.rate / rate * 44100;
    }
    function sdspKon(v, idx) {
      if (!sdsp) sdspInit();
      // altura/volume escritos logo antes do KEY ON são da nota nova, não uma mudança da nota que está acabando
      // (virava um blip de altura no fim da nota anterior; teste de ida e volta do SNES, slides)
      if (sdsp.pend) { sdsp.pend.p &= ~(1 << v); sdsp.pend.v &= ~(1 << v); }
      sdspFlush();
      if (REC) { var cid = sdsp.ch[v].id, lim = t - 0.012 * 44100; for (var q = REC.length - 1; q >= 0 && REC[q].t >= lim; q--) if (REC[q].c === cid && (REC[q].k === 'pitch' || REC[q].k === 'vol' || REC[q].k === 'pan' || REC[q].k === 'swap' || (REC[q].k === 'fx' && !REC[q].g && REC[q].fx >= 0x15 && REC[q].fx <= 0x23))) REC.splice(q, 1); }
      if (!SPCB || !SPCB.smp[idx]) return;
      var S = SPCB.smp[idx];
      var s = pcmSample('S-DSP', 'brr' + idx, function () { return brrDecode(SPCB.blob, S.off, S.len, S.loop); }, 32000);
      if (!s) return;
      var rate = sdspRate(v), vv = sdspVol(v);
      if (rate <= 0) return;
      if (s.base == null && s.loop >= 0 && !s.loopTried) loopPitch(s);
      // envelope da voz (ADSR1, ADSR2, GAIN) e se ela vai para o eco (EON): fazem parte do timbre
      var er = sdsp.r, env = [er[v * 16 + 5], er[v * 16 + 6], er[v * 16 + 7], (er[0x4D] >> v) & 1, (er[0x3D] >> v) & 1, er[0x6C] & 31, (er[0x2D] >> v) & 1, (er[v * 16] & 0x80 ? 16 : 0) | (er[v * 16 + 1] & 0x80 ? 8 : 0)];   // + modulação de altura (PMON) e inversão (volume negativo)   // + ruído (NON) e a frequência do ruído (FLG)
      sdsp.ch[v].keyOn(s, rate, vv.v, vv.pan, null, env); sdsp.on[v] = 1; sdsp.ended &= ~(1 << v);
      if (!sdsp.kt) sdsp.kt = [0, 0, 0, 0, 0, 0, 0, 0]; sdsp.kt[v] = t;
      if (sdsp.ch[v].lastEv) sdsp.ch[v].lastEv.lr = vv.lr;   // volume esquerda/direita exato (o pan 0-127 arredonda)
      if (sdsp.ch[v].on) sdsp.ch[v].on.lr = vv.lr;
      sdsp.until[v] = s.loop >= 0 ? 1e15 : t + s.len * (s.r0 || s.rate) / s.rate / rate * 44100;   // sample sem loop: a voz cala no fim
    }
    function sdspFrame() { if (sdsp.pend && t - sdsp.pend.t > 44) sdspFlush(); for (var v = 0; v < 8; v++) if (sdsp.on[v] && t >= sdsp.until[v]) { sdsp.ch[v].keyOff(sdsp.until[v], true); sdsp.on[v] = 0; sdsp.ended |= 1 << v; } }   // auto: o sample acabou (o jogo não mandou KEY OFF)

    // ── OKIM6295: 4 vozes, frases (samples) numa tabela na ROM ──
    var oki = null;
    if (hclk(0x98)) {
      var okc = hclk(0x98);
      oki = { clock: okc, pin7: (u32(b, 0x98) >> 31) & 1, cmd: -1, bank: 0, ch: pcmChanSet('OKIM6295', 4, 'Voz') };
    }
    function okiRate() { return oki.clock / (oki.pin7 ? 132 : 165); }
    var OKI_ATT = [0, -3.2, -6, -9.2, -12, -14.5, -18, -20.5, -24, -24, -24, -24, -24, -24, -24, -24];
    function okiWrite(a, d) {
      if (a === 0x0C) { oki.pin7 = d & 1; return; }
      if (a === 0x0E || a === 0x0F) { oki.bank = d; return; }
      if (a !== 0) return;
      if (oki.cmd >= 0) {
        var ph = oki.cmd, mem = ROM[0x8B]; oki.cmd = -1;
        if (!mem) return;
        var base = (oki.bank & 0x0F) * 0x40000, o = base + ph * 8;
        if (o + 6 > mem.length) return;
        var st = base + (((mem[o] << 16) | (mem[o + 1] << 8) | mem[o + 2]) & 0x3FFFF), en = base + (((mem[o + 3] << 16) | (mem[o + 4] << 8) | mem[o + 5]) & 0x3FFFF);
        if (en <= st) return;
        var s = pcmSample('OKIM6295', st, function () { return okiDecode(mem, st, en + 1, false); }, okiRate());
        var vol = Math.pow(10, OKI_ATT[d & 15] / 20);
        // RG: taxa do chip (pino 7: clock/132 ou /165) = 20xx do Furnace (0 = /132, o padrão; 1 = /165), antes da nota
        if (REC && (d & 0xF0) && oki.pin7Sent !== oki.pin7) { oki.pin7Sent = oki.pin7; REC.push({ c: 'OKIM6295 · Voz 1', t: t, k: 'fx', fx: 0x20, v: oki.pin7 ? 0 : 1, g: 1 }); }
        // RG: voz ainda tocando ignora o começo de frase (é o chip: o driver da Capcom manda o comando de novo e só a primeira
        // vale; antes cada comando virava nota e o Furnace, que para e recomeça, tocava a outra frase)
        oki.busy = oki.busy || [0, 0, 0, 0];
        for (var v = 0; v < 4; v++) if (d & (0x10 << v)) { if (t < oki.busy[v]) continue; oki.busy[v] = t + (en - st + 1) * 2 / okiRate() * 44100; oki.ch[v].keyOn(s, okiRate(), vol); }
        return;
      }
      if (d & 0x80) { oki.cmd = d & 0x7F; return; }
      for (var w = 0; w < 4; w++) if (d & (0x08 << w)) { oki.ch[w].keyOff(); if (oki.busy) oki.busy[w] = 0; }
    }

    // ── OKIM6258 (X68000): ADPCM mandado em fluxo (stream) pelo VGM: cada bloco iniciado = um sample ──
    var oki58 = null;
    if (hclk(0x90)) {
      var o58f = b.length > 0x94 ? b[0x94] : 0;
      oki58 = { clock: hclk(0x90), div: [1024, 768, 512, 512][o58f & 3], ch: pcmChanSet('OKIM6258', 1, 'ADPCM'), buf: new Uint8Array(1 << 16), tt: new Float64Array(1 << 16), n: 0 };
    }
    function oki58Rate() { return oki58.clock / oki58.div; }
    // RG: taxa do OKIM6258 no Furnace = relógio / ((21xx + 1) × 256 × [4, 3, 2][20xx]): escolhe o par que dá a taxa tocada
    // (os bytes ADPCM vão como estão, então a taxa tem de ser a mesma); manda só quando muda (o Furnace começa em 2 e 0)
    function oki58Fx(rate) {
      if (!REC) return;
      var best = null; for (var cs = 0; cs < 2; cs++) for (var dv = 0; dv < 3; dv++) { var er = Math.abs(oki58.clock / ((cs + 1) * 256 * [4, 3, 2][dv]) - rate); if (!best || er < best.e) best = { e: er, d: dv, c: cs }; }
      if (oki58.dvS == null) { oki58.dvS = 2; oki58.csS = 0; }   // (o Furnace começa no divisor 2)
      if (best.d !== oki58.dvS) { oki58.dvS = best.d; REC.push({ c: 'OKIM6258 · ADPCM 1', t: t, k: 'fx', fx: 0x20, v: best.d, g: 1 }); }
      if (best.c !== oki58.csS) { oki58.csS = best.c; REC.push({ c: 'OKIM6258 · ADPCM 1', t: t, k: 'fx', fx: 0x21, v: best.c, g: 1 }); }
    }
    function oki58Write(a, d) {
      if (a === 0x0C) { oki58.div = [1024, 768, 512, 512][d & 3]; return; }
      // RG: pan (registrador 2: bit 0 cala a direita, bit 1 a esquerda)
      if (a === 0x02) { var pv = (d & 3) === 1 ? 0 : (d & 3) === 2 ? 127 : 64; if (oki58.panV !== pv) { oki58.panV = pv; if (REC && oki58.ch[0].on) REC.push({ c: 'OKIM6258 · ADPCM 1', t: t, k: 'pan', pan: pv, mute: (d & 3) === 3 }); } return; }
      if (a !== 1) return;
      if (oki58.n === oki58.buf.length) { var nb = new Uint8Array(oki58.n * 2); nb.set(oki58.buf); oki58.buf = nb; var nt = new Float64Array(oki58.n * 2); nt.set(oki58.tt); oki58.tt = nt; }
      oki58.buf[oki58.n] = d; oki58.tt[oki58.n] = t; oki58.n++;
    }
    // o driver manda ADPCM sem parar (silêncio entre os sons): recorta cada som pelo volume do sinal decodificado
    function oki58Finish() {
      if (!oki58 || oki58.n < 64) return;
      var N = oki58.n, sig = okiDecode(oki58.buf, 0, N, true).data, W = 32, nw = Math.floor(sig.length / W), rms = new Float32Array(nw), i, k;
      // tira o "desvio" lento do decodificador (o sinal anda devagar mesmo no silêncio)
      var avg = 0; for (i = 0; i < sig.length; i++) { avg += (sig[i] - avg) * 0.002; sig[i] -= avg; }
      for (k = 0; k < nw; k++) { var e = 0; for (i = 0; i < W; i++) e += sig[k * W + i] * sig[k * W + i]; rms[k] = Math.sqrt(e / W); }
      var sorted = Array.prototype.slice.call(rms).sort(function (a, b2) { return a - b2; });
      var thr = Math.max(0.01, sorted[Math.floor(nw * 0.3)] * 4, sorted[Math.floor(nw * 0.98)] * 0.08);
      var rate = oki58Rate(), regs = [], on = -1, quiet = 0;
      for (k = 0; k < nw; k++) {
        if (rms[k] > thr) { if (on < 0) on = k; quiet = 0; }
        else if (on >= 0 && ++quiet >= 12) { regs.push([on, k - quiet + 1]); on = -1; quiet = 0; }
      }
      if (on >= 0) regs.push([on, nw]);
      // RG: a cauda do som continua até cair 20 dB abaixo do limiar (ou até o som seguinte): cortar no limiar calava o fim
      // que ainda se ouve (-43 dB no Street Fighter II do X68000)
      regs.forEach(function (r, ri) { var lim = ri + 1 < regs.length ? regs[ri + 1][0] : nw; var loud = function (k) { for (var q = k; q < Math.min(lim, k + 4); q++) if (rms[q] > thr * 0.1) return true; return false; }; while (r[1] < lim && loud(r[1])) r[1]++; r.push(lim); });   // (4 janelas: um vale de uma janela não corta a cauda)
      regs.forEach(function (r) {
        // (o fim nunca passa do começo do som seguinte: o OFF depois dele calava o som novo)
        var a0 = r[0] * W, a1 = Math.min(sig.length, r[1] * W + W * 4, r[2] * W), b0 = a0 >> 1;
        if (a1 - a0 < rate * 0.02) return;
        // mesmo som = mesmos bytes no começo
        // (RG: com o trecho inteiro e o tamanho: o começo — muitas vezes o fim mudo do som anterior — se repetia entre sons
        // diferentes, e o segundo tocava o sample do primeiro; Street Fighter II do X68000)
        var fp = [a1 - a0], fh = 0; for (var q = b0; q < Math.min(N, a1 >> 1); q++) fh = (fh * 31 + oki58.buf[q]) >>> 0; fp.push(fh);
        var seg = sig.slice(a0, a1);
        var s = pcmSample('OKIM6258', fp.join('.'), function () { return { data: seg, loop: -1 }; }, rate);
        // (RG: a taxa do chip no Furnace: 20xx/21xx como no fluxo)
        var tKeep = t; t = oki58.tt[Math.min(N - 1, b0)]; oki58Fx(rate); t = tKeep; pcmOutOfOrder = true;
        oki58.ch[0].keyOn(s, rate, 1, 64, oki58.tt[Math.min(N - 1, b0)]);
        oki58.ch[0].keyOff(oki58.tt[Math.min(N - 1, (a1 >> 1))]);
      });
    }

    // ── SegaPCM (arcades da Sega): 16 canais de 8 bits, afinação pelo registrador "delta" ──
    var spcm = null;
    if (hclk(0x38)) {
      spcm = { clock: hclk(0x38), ifr: u32(b, 0x3C), r: new Uint8Array(0x100), ch: pcmChanSet('SegaPCM', 16, 'Canal') };
      for (var spi = 0; spi < 16; spi++) spcm.r[0x86 + 8 * spi] = 1; // começa tudo desligado
      // banco: bits do registrador 0x86 (máscara e deslocamento vêm do cabeçalho)
      spcm.bshift = (spcm.ifr & 0x0F) || 12; spcm.bmask = 0x70 | ((spcm.ifr >> 16) & 0xFC);
    }
    // (o endereço anda em 8.8: cada saída, a cada 128 ciclos, soma delta/256 — com /128 todo sample saía uma oitava acima)
    function spcmRate(c) { return spcm.clock / 128 * spcm.r[0x07 + 8 * c] / 256; }
    function spcmWrite(a, d) {
      a &= 0x7FF; if (a >= 0x100) return;
      var old = spcm.r[a]; spcm.r[a] = d;
      var c = (a >> 3) & 15, reg = a & 0x87;
      if (reg === 0x84 || reg === 0x85) spcm.dirty = (spcm.dirty || 0) | (1 << c);
      if (reg === 0x86) {
        var was = !(old & 1), now = !(d & 1), dirty = (spcm.dirty || 0) & (1 << c);
        if (now && (!was || dirty)) {
          spcm.dirty &= ~(1 << c);
          var mem = ROM[0x80]; if (!mem) return;
          var bank = (d & spcm.bmask) << spcm.bshift;
          var st = bank + ((spcm.r[0x85 + 8 * c] << 8) | spcm.r[0x84 + 8 * c]), en = bank + ((spcm.r[0x06 + 8 * c] + 1) << 8);
          var lp = bank + ((spcm.r[0x05 + 8 * c] << 8) | spcm.r[0x04 + 8 * c]), loops = !(d & 2);
          if (en <= st || st >= mem.length) return;
          var s = pcmSample('SegaPCM', st + ':' + en + ':' + (loops ? lp : -1), function () {
            var n = Math.min(en, mem.length) - st, out = new Float32Array(n);
            for (var i = 0; i < n; i++) out[i] = (mem[st + i] - 128) / 128;
            return { data: out, loop: loops && lp >= st && lp < en ? lp - st : -1, full: true };   // (8 bits, pequeno: fica na taxa do chip mesmo a 62,5 kHz)
          }, spcm.clock / 128);
          var vl = spcm.r[0x02 + 8 * c] & 0x7F, vr = spcm.r[0x03 + 8 * c] & 0x7F;
          spcm.ch[c].keyOn(s, Math.max(spcmRate(c), spcm.clock / 128 / 1024), Math.max(vl, vr) / 127, vl + vr ? Math.round(64 + 63 * (vr - vl) / (vl + vr)) : 64);
          // RG: L e R exatos (o SegaPCM tem volume independente em cada lado)
          var sle = spcm.ch[c].lastEv; if (sle && sle.t === t) { sle.lr = [vl, vr]; sle.raw = spcm.r[0x07 + 8 * c]; } if (spcm.ch[c].on) spcm.ch[c].on.lr = [vl, vr];
        } else if (!now && was) spcm.ch[c].keyOff();
      } else if (reg === 0x07) {
        var nRec = REC ? REC.length : 0;
        spcm.ch[c].setRate(Math.max(spcmRate(c), spcm.clock / 128 / 1024));   // (delta 0 = parado: altura finita bem grave, o 20xx leva o 0)
        // delta cru junto (o conversor usa no modo fiel); logo depois do KEY ON vale para a própria nota
        if (REC && REC.length > nRec && REC[REC.length - 1].k === 'pitch') REC[REC.length - 1].raw = d;
        else { var sle3 = spcm.ch[c].lastEv; if (sle3 && sle3.k === 'on' && t - sle3.t < 441) sle3.raw = d; }
      }
      else if (reg === 0x02 || reg === 0x03) {
        var svl = spcm.r[0x02 + 8 * c] & 0x7F, svr = spcm.r[0x03 + 8 * c] & 0x7F;
        // volume logo depois do KEY ON (o driver liga e depois escreve) vale para a própria nota
        var sle2 = spcm.ch[c].lastEv;
        if (sle2 && sle2.k === 'on' && t - sle2.t < 441 && spcm.ch[c].on) { sle2.v = Math.max(svl, svr) / 127; sle2.lr = [svl, svr]; sle2.pan = svl + svr ? Math.round(64 + 63 * (svr - svl) / (svl + svr)) : 64; spcm.ch[c].on.v = sle2.v; spcm.ch[c].on.lr = [svl, svr]; }
        else { spcm.ch[c].setVol(Math.max(svl, svr) / 127, 0.5 / 127); if (svl + svr) spcm.ch[c].setLR([svl, svr], Math.round(64 + 63 * (svr - svl) / (svl + svr))); }
      }
    }

    // ── K053260 (Konami): 4 canais, PCM de 8 bits ou ADPCM de 4 bits ──
    var k53 = null;
    var K53_DPCM = [0, 1, 2, 4, 8, 16, 32, 64, -128, -64, -32, -16, -8, -4, -2, -1];
    if (hclk(0xAC)) k53 = { clock: hclk(0xAC), r: new Uint8Array(0x40), ch: pcmChanSet('K053260', 4, 'Canal') };
    function k53Rate(c) { var o = 0x08 + c * 8, p = ((k53.r[o + 1] & 0x0F) << 8) | k53.r[o]; return k53.clock / (0x1000 - p) / 2; }
    function k53Write(a, d) {
      if (a >= 0x40) return;
      var old = k53.r[a]; k53.r[a] = d;
      if (a === 0x28) {
        for (var c = 0; c < 4; c++) {
          var on = d & (1 << c), was = old & (1 << c);
          if (on && !was) {
            var mem = ROM[0x8E]; if (!mem) continue;
            var o = 0x08 + c * 8, len = (k53.r[o + 3] << 8) | k53.r[o + 2], st = (k53.r[o + 6] << 16) | (k53.r[o + 5] << 8) | k53.r[o + 4];
            var adpcm = (k53.r[0x2A] >> (4 + c)) & 1, loops = (k53.r[0x2A] >> c) & 1;
            if (!len || st >= mem.length) continue;
            var s = pcmSample('K053260', st + ':' + len + ':' + adpcm, function () {
              var n = Math.min(len, mem.length - st), out, i;
              if (adpcm) { out = new Float32Array(n * 2); var acc = 0; for (i = 0; i < n * 2; i++) { var by = mem[st + (i >> 1)], nb = (i & 1) ? by >> 4 : by & 15; acc = ((acc + K53_DPCM[nb]) << 24) >> 24; out[i] = acc / 128; } }
              else { out = new Float32Array(n); for (i = 0; i < n; i++) out[i] = ((mem[st + i] << 24) >> 24) / 128; }
              return { data: out, loop: loops ? 0 : -1 };
            }, k53Rate(c));
            k53.ch[c].keyOn(s, k53Rate(c), (k53.r[o + 7] & 0x7F) / 127);
          } else if (!on && was) k53.ch[c].keyOff();
        }
      } else if (a >= 0x08 && a < 0x28) {
        var cc = (a - 0x08) >> 3, rr = (a - 0x08) & 7;
        if (rr <= 1) k53.ch[cc].setRate(k53Rate(cc)); else if (rr === 7) k53.ch[cc].setVol((d & 0x7F) / 127);
      }
    }

    // ── RF5C68 (Sega CD / System 18): 8 canais tocando de uma RAM de 64 KB; 0xFF marca o fim (e volta ao loop) ──
    // o RF5C164 (Sega CD) é o mesmo chip com outro comando no VGM: os dois usam este código
    function makeRF(name, clock) {
      // wt: quando cada byte da RAM foi escrito; cap: o que cada canal está tocando de fato (para o áudio mandado em fluxo)
      var o = { name: name, clock: clock, ram: new Uint8Array(0x10000), wt: new Float64Array(0x10000).fill(-1), cap: [], sel: 0, bank: 0, on: 0xFF, c: [], ch: pcmChanSet(name, 8, 'Canal') };
      for (var i = 0; i < 8; i++) o.c.push({ env: 255, pan: 255, fd: 0, ls: 0, st: 0 });
      return o;
    }
    var rf = hclk(0x40) ? makeRF('RF5C68', hclk(0x40)) : null;
    var rf2 = hclk(0x6C) ? makeRF('RF5C164', hclk(0x6C)) : null;
    function rfRate(rf, c) { return rf.clock / 384 * rf.c[c].fd / 2048; }
    function rfWrite(rf, a, d) {
      var cur = rf.c[rf.sel];
      switch (a) {
        case 0x00: cur.env = d; rf.ch[rf.sel].setVol(d / 255); break;
        case 0x01: cur.pan = d; break;
        case 0x02: cur.fd = (cur.fd & 0xFF00) | d; rf.ch[rf.sel].setRate(rfRate(rf, rf.sel)); break;
        case 0x03: cur.fd = (cur.fd & 0xFF) | (d << 8); rf.ch[rf.sel].setRate(rfRate(rf, rf.sel)); break;
        case 0x04: cur.ls = (cur.ls & 0xFF00) | d; break;
        case 0x05: cur.ls = (cur.ls & 0xFF) | (d << 8); break;
        case 0x06: cur.st = d << 8; break;
        case 0x07: if (d & 0x40) rf.sel = d & 7; else rf.bank = (d & 15) << 12; break;
        case 0x08:
          var old = rf.on; rf.on = d;
          for (var c = 0; c < 8; c++) {
            var now = !(d & (1 << c)), was = !(old & (1 << c));
            if (now && !was) {
              var ch = rf.c[c], st = ch.st, ls = ch.ls;
              var fp = st + ':' + ls; for (var fq = 0; fq < 96; fq += 3) fp += ',' + rf.ram[(st + fq) & 0xFFFF];
              var s = pcmSample(rf.name, fp, function () {
                // até achar o 0xFF (fim do sample); o byte tem sinal e módulo (bit 7 = positivo)
                var out = [], i = st;
                while (i < 0x10000 && rf.ram[i] !== 0xFF && out.length < 0x10000) { var v = rf.ram[i]; out.push((v & 0x80 ? (v & 0x7F) : -(v & 0x7F)) / 128); i++; }
                return { data: new Float32Array(out), loop: ls >= st && ls < i ? ls - st : -1 };
              }, rf.clock / 384);
              var pl = ch.pan & 15, pr = ch.pan >> 4;
              rf.ch[c].keyOn(s, rfRate(rf, c), ch.env / 255, pl + pr ? Math.round(64 + 63 * (pr - pl) / (pl + pr)) : 64);
              rf.cap[c] = { t0: t, addr: st, ls: ls, frac: 0, rate: rfRate(rf, c), buf: [], dirty: false, done: false, ev: s ? rf.ch[c].lastEv : null, tb: s ? rf.ch[c].lastTb : null,
                vol: ch.env / 255, pan: pl + pr ? Math.round(64 + 63 * (pr - pl) / (pl + pr)) : 64 };
            } else if (!now && was) { rfCapEnd(rf, c); rf.ch[c].keyOff(); }
          }
          break;
      }
    }
    var rfVer = 0; // muda quando a RAM é reescrita (o mesmo endereço pode ter outro sample)
    function rfMem(rf, a, d) { if (rf.ram[a & 0xFFFF] !== d) rfVer++; rf.ram[a & 0xFFFF] = d; rf.wt[a & 0xFFFF] = t; }
    // áudio em fluxo: o jogo vai escrevendo na RAM à frente do que o canal está tocando (Moonwalker, jogos de Sega CD...).
    // Cada canal ligado anda pela RAM no ritmo do chip e guarda os bytes que passam; se tocou algo escrito depois da nota começar,
    // a nota vira um sample com o áudio do jeito que tocou de fato
    function rfCapAdv(rf, n) {
      for (var c = 0; c < 8; c++) {
        var k = rf.cap[c]; if (!k || k.done) continue;
        k.frac += n * rfRate(rf, c) / 44100;
        while (k.frac >= 1) {
          k.frac--;
          var v = rf.ram[k.addr];
          if (v === 0xFF) { k.addr = k.ls & 0xFFFF; v = rf.ram[k.addr]; if (v === 0xFF) { k.done = true; break; } }
          if (rf.wt[k.addr] > k.t0) k.dirty = true;
          k.buf.push(v); k.addr = (k.addr + 1) & 0xFFFF;
          if (k.buf.length >= k.rate * 180) { k.done = true; break; }
        }
      }
    }
    function rfCapEnd(rf, c) {
      var k = rf.cap[c]; rf.cap[c] = null;
      if (!k || !k.dirty || k.buf.length < 64) return;
      var data = new Float32Array(k.buf.length);
      for (var i = 0; i < data.length; i++) { var v = k.buf[i]; data[i] = (v & 0x80 ? (v & 0x7F) : -(v & 0x7F)) / 128; }
      // o mesmo trecho tocado de novo (batida repetida, cortada em pontos diferentes) reaproveita o sample:
      // se um é o começo do outro, fica o mais longo (o fim da nota corta na hora certa)
      var B = k.buf, s2 = null, rr = Math.round(k.rate);
      rf.caps = rf.caps || [];
      for (var ci = 0; ci < rf.caps.length && !s2; ci++) {
        var A = rf.caps[ci]; if (A.rate !== rr) continue;
        var m = Math.min(A.buf.length, B.length), same = true;
        for (var j = 0; j < m; j++) if (A.buf[j] !== B[j]) { same = false; break; }
        if (!same) continue;
        if (B.length > A.buf.length) {   // o novo é mais longo: o sample guardado cresce
          A.buf = B; var sm = A.s, nd = data; if (sm.rate !== k.rate) { var ff = k.rate / sm.rate; nd = new Float32Array(Math.floor(data.length / ff)); for (j = 0; j < nd.length; j++) nd[j] = data[Math.floor(j * ff)]; }
          if (nd.length > sm.rate * 180) nd = nd.subarray(0, Math.floor(sm.rate * 180));
          PCMSTORE.map[sm.id] = nd; sm.len = nd.length; A.tbs.forEach(function (x) { x.len = nd.length; });
        }
        s2 = A.s;
      }
      var entry = null;
      if (!s2) {
        s2 = storeSmp({ data: data, loop: -1, long: true }, k.rate);
        if (!s2) return;
        entry = { rate: rr, buf: B, s: s2, tbs: [] }; rf.caps.push(entry);
      } else entry = rf.caps.filter(function (x) { return x.s === s2; })[0];
      if (s2.base != null) { s2.base = null; s2.drum = drumOf(PCMSTORE.map[s2.id], s2.rate); }   // toca na velocidade em que foi gravado
      var pc = rf.ch[c];
      if (!k.tb) {   // no começo da nota a RAM ainda não tinha um sample inteiro: a nota nasce agora, no tempo em que começou
        if (rf.ch[c].on) rf.ch[c].keyOff();
        pc.keyOn(s2, k.rate, k.vol, k.pan, k.t0);
        if (entry && pc.lastTb && entry.tbs.indexOf(pc.lastTb) < 0) entry.tbs.push(pc.lastTb);
        return;
      }
      var tb2 = col.add(pc.chip + '|pcm|' + s2.id, function () { return { type: 'pcm', pcmId: s2.id, rate: s2.rate, len: s2.len, loop: -1, base: null, drum: s2.drum, tune: 0, stream: true }; }, pc.label, 0, pc.chip);
      if (entry && entry.tbs.indexOf(tb2) < 0) entry.tbs.push(tb2);
      pc.nDrum++;
      // o sample de antes (o que estava na RAM quando a nota começou) sai, se ficou sem uso
      var old = k.tb;
      if (old && --old.count <= 0) { var li = col.list.indexOf(old); if (li >= 0) col.list.splice(li, 1); delete col.map[old.key]; }
      if (k.ev) { k.ev.tb = tb2; k.ev.n = s2.drum; k.ev.noise = { ck: 'drum', d: s2.drum }; }
    }

    // ── C352 (Namco): 32 vozes, PCM de 8 bits ou mu-law ──
    var c352 = null;
    if (hclk(0xDC)) c352 = { clock: hclk(0xDC), div: (hdrLen > 0xD6 && b[0xD6]) ? b[0xD6] * 4 : 288, r: new Uint16Array(0x208), ch: pcmChanSet('C352', 32, 'Voz') };
    function c352Rate(v) { return c352.clock / c352.div * c352.r[v * 8 + 2] / 65536; }
    function c352Mulaw(x) { var s = x & 0x80 ? -1 : 1, e = (x >> 4) & 7, m = x & 15; return s * (((m << 1) + 33) << e) / 8192; }
    function c352Write(a, d) {
      if (a >= 0x208) return;
      c352.r[a] = d;
      if (a < 0x100) {
        var v = a >> 3, reg = a & 7;
        if (reg === 2) c352.ch[v].setRate(c352Rate(v));
        if (reg === 0) c352.ch[v].setVol(Math.max(d >> 8, d & 0xFF) / 255);
        if (reg === 3 && (d & 0x2000)) c352.ch[v].keyOff();
        return;
      }
      if (a === 0x202) { // dispara as vozes marcadas com KEYON
        var mem = ROM[0x92]; if (!mem) return;
        for (var vv = 0; vv < 32; vv++) {
          var fl = c352.r[vv * 8 + 3];
          if (!(fl & 0x4000)) continue;
          c352.r[vv * 8 + 3] = (fl & ~0x4000) | 0x8000;
          if (fl & 0x0010) continue; // ruído
          var bank = c352.r[vv * 8 + 4] & 0xFF, st = (bank << 16) | c352.r[vv * 8 + 5], en = (bank << 16) | c352.r[vv * 8 + 6], lp = (bank << 16) | c352.r[vv * 8 + 7];
          if (en <= st || st >= mem.length) continue;
          var mu = !!(fl & 0x0008), loops = !!(fl & 0x0003), pingpong = !!(fl & 0x0002);
          var s = pcmSample('C352', st + ':' + en + ':' + mu + ':' + (fl & 3), function () {
            var n = Math.min(en + 1, mem.length) - st, out = new Float32Array(pingpong ? n * 2 : n);
            for (var i = 0; i < n; i++) out[i] = mu ? c352Mulaw(mem[st + i]) : ((mem[st + i] << 24) >> 24) / 128;
            if (pingpong) for (i = 0; i < n; i++) out[n + i] = out[n - 1 - i]; // loop de ida e volta vira ida + volta
            var l0 = lp >= st && lp <= en ? lp - st : 0;
            return { data: out, loop: loops ? l0 : -1 };
          }, c352.clock / c352.div);
          var vr = c352.r[vv * 8];
          c352.ch[vv].keyOn(s, c352Rate(vv), Math.max(vr >> 8, vr & 0xFF) / 255);
        }
      }
    }

    // ── ADPCM dos YM2608 (PC-98) e YM2610 (Neo Geo) ──
    // ADPCM-B (DELTA-T): 1 voz com afinação; ADPCM-A (só YM2610): 6 vozes de samples fixos (bateria, vozes)
    var YDT_F = [57, 57, 57, 57, 77, 102, 128, 153];
    function ymDeltaT(mem, st, en) {
      var n = Math.max(0, Math.min(en, mem.length) - st), out = new Float32Array(n * 2), acc = 0, step = 127, o = 0;
      function nib(v) {
        var diff = ((2 * (v & 7) + 1) * step) >> 3;
        acc += (v & 8) ? -diff : diff; if (acc > 32767) acc = 32767; else if (acc < -32768) acc = -32768;
        step = (step * YDT_F[v & 7]) >> 6; if (step < 127) step = 127; else if (step > 24576) step = 24576;
        out[o++] = acc / 32768;
      }
      for (var i = 0; i < n; i++) { var by = mem[st + i]; nib(by >> 4); nib(by & 15); }
      return { data: out, loop: -1, raw: mem.slice(st, st + n), rawK: 6 };
    }
    var YA_INC = [-1, -1, -1, -1, 2, 5, 7, 9];
    function ymAdpcmA(mem, st, en) {
      var n = Math.max(0, Math.min(en, mem.length) - st), out = new Float32Array(n * 2), acc = 0, idx = 0, o = 0;
      function nib(v) {
        var diff = ((2 * (v & 7) + 1) * OKI_STEP[idx]) >> 3;
        acc = (((acc + ((v & 8) ? -diff : diff)) & 0xFFF) << 20) >> 20;
        idx += YA_INC[v & 7]; if (idx < 0) idx = 0; else if (idx > 48) idx = 48;
        out[o++] = acc / 2048;
      }
      for (var i = 0; i < n; i++) { var by = mem[st + i]; nib(by >> 4); nib(by & 15); }
      return { data: out, loop: -1, raw: mem.slice(st, st + n), rawK: 5 };
    }
    function panLR(v) { var l = v & 0x80, r = v & 0x40; return l && !r ? 0 : r && !l ? 127 : 64; }
    // RG: pan do ADPCM/bateria do OPN (liga/desliga cada lado): com os dois desligados o canal fica mudo (08 00 no Furnace)
    function opnMute(ch, v) { if (ch.lastEv && ch.lastEv.k === 'on') ch.lastEv.mute = !(v & 0xC0); }
    function opnPanEv(ch, v) { if (!REC || !ch.on) return; var pn = panLR(v), mu = !(v & 0xC0); if (ch.opnPan !== pn + ':' + mu) { ch.opnPan = pn + ':' + mu; REC.push({ c: ch.id, t: t, k: 'pan', pan: pn, mute: mu }); } }
    // volume global do ADPCM-A / bateria (0 a 3F): efeito 1Fxx do Furnace, à parte do volume de cada canal
    function opnTot(ch, tot, st) { if (!REC) return; if (st.tot !== tot) { st.tot = tot; REC.push({ c: ch.id, t: t, k: 'fx', fx: 0x1F, v: tot, g: 1 }); } }
    function DeltaT(chipName, clock, romType, fixedShift, div, mono) {
      this.div = div || 144; this.mono = !!mono;
      this.chip = chipName; this.clock = clock; this.rom = romType; this.fs = fixedShift; this.r = new Uint8Array(16); this.ch = pcmChanSet(chipName, 1, 'ADPCM-B'); this.used = false;
    }
    DeltaT.prototype.rate = function () { return this.clock / this.div * ((this.r[0x0A] << 8) | this.r[0x09]) / 65536; };
    DeltaT.prototype.write = function (a, d) {
      var R = this.r; R[a] = d; var ch = this.ch[0];
      if (a === 0x09 || a === 0x0A) { if (this.pendT === t && this.rate() >= 500) { this.pendT = -1; this.write(0, this.pendD); return; } ch.setRate(this.rate()); return; }
      if (a === 0x01 && !this.mono) { opnPanEv(ch, d); return; }
      if (a === 0x0B) { ch.setVol(d / 255, 1e-4); return; }   // (cada passo do registrador conta: 0 → 5 é 0,02 e sumia)
      if (a !== 0x00) return;
      this.pendT = -1;
      if ((d & 1) || !(d & 0x80)) { ch.keyOff(); return; }
      var mem = ROM[this.rom], sh = this.fs || ((R[1] & 3) ? 5 : 2), self = this;
      var st = ((R[3] << 8) | R[2]) << sh, en = (((R[5] << 8) | R[4]) + 1) << sh, rt = this.rate();
      // RG: o driver pode mandar começar antes de escrever a taxa (YM2610: 10=80 e depois 19/1A no mesmo instante): espera a taxa
      if (rt < 500 && mem && en > st) { this.pendT = t; this.pendD = d; return; }
      if (!mem || en <= st || st >= mem.length || rt < 500) return;
      var rep = !!(d & 0x10);
      var s = pcmSample(this.chip, 'b' + st + ':' + en + ':' + rep, function () { var x = ymDeltaT(mem, st, en); x.loop = rep ? 0 : -1; return x; }, rt);
      this.used = true;
      ch.keyOn(s, rt, R[0x0B] / 255, this.mono ? 64 : panLR(R[1])); if (!this.mono) { opnMute(ch, R[1]); ch.opnPan = panLR(R[1]) + ':' + !(R[1] & 0xC0); }
    };
    var y08b = fm.ym2608 ? new DeltaT('YM2608', clk.ym2608, 0x81, 0) : null;
    var y10b = fm.ym2610 ? new DeltaT('YM2610', clk.ym2610, 0x83, 8) : null;
    var y89b = opl.y8950 ? new DeltaT('Y8950', clk.y8950, 0x88, 0, 72, true) : null; // Y8950 (MSX-Audio): ADPCM nos registradores 0x07-0x12 do OPL
    var y10a = fm.ym2610 ? { r: new Uint8Array(0x30), ch: pcmChanSet('YM2610', 6, 'ADPCM-A'), used: false } : null;
    function y10aWrite(a, d) {
      var R = y10a.r; R[a] = d;
      if (a === 0x01) opnTot(y10a.ch[0], d & 63, y10a);
      if (a !== 0x00) return;
      for (var i = 0; i < 6; i++) {
        if (!(d & (1 << i))) continue;
        if (d & 0x80) { y10a.ch[i].keyOff(); continue; }
        var mem = ROM[0x82]; if (!mem) return;
        var st = ((R[0x18 + i] << 8) | R[0x10 + i]) << 8, en = (((R[0x28 + i] << 8) | R[0x20 + i]) + 1) << 8;
        if (en <= st || st >= mem.length) continue;
        var rt = clk.ym2610 / 432;
        var s = pcmSample('YM2610', 'a' + st + ':' + en, function () { return ymAdpcmA(mem, st, en); }, rt);
        // RG: o volume do canal (0 a 1F) vai na nota; o global (0 a 3F) vai em 1Fxx (antes iam somados e o global se perdia)
        var att = (31 - (R[0x08 + i] & 31)) * 0.75;
        y10a.used = true;
        opnTot(y10a.ch[i], R[0x01] & 63, y10a);
        y10a.ch[i].keyOn(s, rt, Math.pow(10, -att / 20), panLR(R[0x08 + i])); opnMute(y10a.ch[i], R[0x08 + i]);
      }
    }
    // bateria interna do YM2608: 6 samples ADPCM gravados dentro do chip (não vêm no VGM).
    // Os dados abaixo são os mesmos que o Furnace usa (refeitos a partir da saída do chip real).
    var Y08_DRUM = [36, 38, 49, 42, 45, 37]; // bumbo, caixa, prato, chimbal, tom, aro
    var Y08_NAME = ['Bumbo', 'Caixa', 'Prato', 'Chimbal', 'Tom', 'Aro'];
    var Y08_POS = [0, 448, 1088, 7040, 7424, 8064, 8192];
    var y08r = null;
    function y08Init() { if (!y08r) { y08r = { ch: [] }; for (var c = 0; c < 6; c++) { var pc = new PCMChan('YM2608', 'Bateria · ' + Y08_NAME[c]); pcmChans.push(pc); y08r.ch.push(pc); } } }
    // RG: o volume geral da bateria (0x11) e o LFO (0x22) vão na hora da escrita (o Furnace começa com 3F e LFO ligado)
    function opnGlob(chip, port, a, d) {
      if (!REC || chip.kind !== 'opn' || port !== 0) return;
      if (a === 0x22) fmLfo(chip, chip.chip + ' · FM 2', t);
      if (a === 0x11 && chip === fm.ym2608) { y08Init(); opnTot(y08r.ch[0], d & 63, y08r); }
    }
    function y08Rhythm(d) {
      if (!fm.ym2608) return;
      y08Init();
      for (var i = 0; i < 6; i++) {
        if (!(d & (1 << i))) continue;
        if (d & 0x80) { y08r.ch[i].keyOff(); continue; }
        var rom = Y08_ROM(), st = Y08_POS[i], en = Y08_POS[i + 1];
        var rt = clk.ym2608 / (i < 4 ? 432 : 864);     // bumbo, caixa, prato e chimbal a clock/432; tom e aro na metade
        var s = pcmSample('YM2608', 'ritmo' + i, function () { return ymAdpcmA(rom, st, en); }, rt);
        if (!s) continue;
        s.base = null; s.drum = Y08_DRUM[i];
        var R = fm.ym2608.regs[0], att = (31 - (R[0x18 + i] & 31)) * 0.75;
        opnTot(y08r.ch[i], R[0x11] & 63, y08r);
        y08r.ch[i].keyOn(s, rt, Math.pow(10, -att / 20), panLR(R[0x18 + i])); opnMute(y08r.ch[i], R[0x18 + i]);
      }
    }

    // ── QSound (Capcom CPS2): 16 vozes de PCM de 8 bits ──
    // escrita: 1 (endereço) marca uma nota nova, que começa quando 2 (passo) deixa de ser 0;
    // o banco de cada voz fica no registrador 0 da voz anterior (peculiaridade do chip)
    var qs = null;
    if (hclk(0xB4)) qs = { clock: hclk(0xB4), r: new Uint16Array(0x100), pend: [], pan: [], ch: pcmChanSet('QSound', 16, 'Voz') };
    function qsBase() { return qs.clock / 166; }
    function qsRate(c) { return qsBase() * qs.r[c * 8 + 2] / 4096; }
    function qsWrite(reg, d) {
      if (reg >= 0x80 && reg < 0x90) { var pp = Math.min(32, (d - 0x10) & 0x3F); qs.pan[reg - 0x80] = Math.round(pp * 127 / 32); return; }
      if (reg >= 0x80) return;
      qs.r[reg] = d;
      var c = reg >> 3, k = reg & 7, ch = qs.ch[c];
      if (k === 1) { qs.pend[c] = true; return; }
      if (k === 6) { if (!d) ch.keyOff(); else ch.setVol(Math.min(1, d / 4096)); return; }
      if (k !== 2 || !d) return;
      if (!qs.pend[c]) { ch.setRate(qsRate(c)); return; }
      qs.pend[c] = false;
      var mem = ROM[0x8F]; if (!mem || !qs.r[c * 8 + 6]) return;
      var bank = (qs.r[((c + 15) & 15) * 8] & 0x7F) << 16;
      var st = bank | qs.r[c * 8 + 1], en = bank | qs.r[c * 8 + 5], ll = qs.r[c * 8 + 4];
      if (en <= st) return;
      var s = pcmSample('QSound', st + ':' + en + ':' + ll, function () {
        var n = en - st, out = new Float32Array(n);
        for (var i = 0; i < n; i++) out[i] = ((mem[(st + i) % mem.length] << 24) >> 24) / 128;
        var lp = ll ? Math.max(0, n - ll) : -1;
        if (lp >= 0) { var mx = 0; for (i = lp; i < n; i++) mx = Math.max(mx, Math.abs(out[i])); if (mx < 0.03) lp = -1; } // laço mudo no fim = toca uma vez
        return { data: out, loop: lp };
      }, qsBase());
      ch.keyOn(s, qsRate(c), Math.min(1, qs.r[c * 8 + 6] / 4096), qs.pan[c]);
    }

    // ── YMZ280B (Yamaha, arcades da Cave e outros): 8 vozes de ADPCM / PCM de 8 ou 16 bits ──
    var ymz = null;
    if (hclk(0x68)) ymz = { clock: hclk(0x68), r: new Uint8Array(256), ch: pcmChanSet('YMZ280B', 8, 'Voz') };
    function ymzRate(c) { return ymz.clock / 384 * ((ymz.r[c * 4] | ((ymz.r[c * 4 + 1] & 1) << 8)) + 1) / 256; }
    function ymzPan(p) { p &= 15; return p <= 8 ? Math.round(p * 8) : Math.round(64 + (p - 8) * 9); }
    function ymzWrite(a, d) {
      var old = ymz.r[a]; ymz.r[a] = d;
      if (a >= 0x20) return;
      var c = a >> 2, k = a & 3, ch = ymz.ch[c];
      if (k === 0) { ch.setRate(ymzRate(c)); return; }
      if (k === 2) { ch.setVol(d / 255); return; }
      if (k !== 1) return;
      ch.setRate(ymzRate(c));
      if ((old & 0x80) && !(d & 0x80)) { ch.keyOff(); return; }
      if (!(d & 0x80) || (old & 0x80)) return;
      var mem = ROM[0x86], R = ymz.r, mode = (d >> 5) & 3, loopOn = !!(d & 0x10);
      if (!mem || !mode) return;
      function ad(o) { return (R[0x20 + c * 4 + o] << 16) | (R[0x40 + c * 4 + o] << 8) | R[0x60 + c * 4 + o]; }
      var st = ad(0), ls = ad(1), en = ad(3);
      if (en <= st || st >= mem.length) return;
      var per = mode === 1 ? 2 : mode === 2 ? 1 : 0.5; // amostras por byte
      var s = pcmSample('YMZ280B', st + ':' + en + ':' + mode + ':' + (loopOn ? ls : -1), function () {
        var x;
        if (mode === 1) x = ymDeltaT(mem, st, en);
        else {
          var n = Math.floor((Math.min(en, mem.length) - st) * per), out = new Float32Array(Math.max(0, n));
          for (var i = 0; i < n; i++) out[i] = mode === 2 ? ((mem[st + i] << 24) >> 24) / 128 : ((((mem[st + i * 2] << 8) | mem[st + i * 2 + 1]) << 16) >> 16) / 32768;
          x = { data: out };
        }
        x.loop = loopOn && ls >= st && ls < en ? Math.floor((ls - st) * per) : -1;
        return x;
      }, ymzRate(c));
      ch.keyOn(s, ymzRate(c), R[c * 4 + 2] / 255, ymzPan(R[c * 4 + 3]));
    }

    // ── YMF278B (OPL4, MSX Moonsound): parte FM igual ao OPL3 + 24 vozes de sample (ROM da Yamaha e RAM) ──
    var opl4 = null;
    if (hclk(0x60)) {
      opl4 = { clock: hclk(0x60), r: new Uint8Array(256), addr: 0, ch: pcmChanSet('YMF278B', 24, 'PCM') };
      // a parte FM roda a 33,8688 MHz / 684; o OPL3 a 14,318 MHz / 288: converte para a mesma conta
      opl.ymf278b = new OPLChip('opl3', 'YMF278B', opl4.clock * 288 / 684, 18);
    }
    function opl4Byte(a) {
      a &= 0x3FFFFF;
      var m = a < 0x200000 ? ROM[0x84] : ROM[0x87]; if (a >= 0x200000) a -= 0x200000;
      return m && a < m.length ? m[a] : 0;
    }
    function opl4Rate(c) {
      var R = opl4.r, fn = ((R[0x38 + c] & 7) << 7) | (R[0x20 + c] >> 1), oc = R[0x38 + c] >> 4; if (oc & 8) oc -= 16;
      return opl4.clock / 768 * Math.pow(2, oc) * (1024 + fn) / 1024;
    }
    function opl4Pan(p) { p &= 15; return p === 8 ? 64 : p < 8 ? Math.round(64 + p * 9) : Math.round(64 - (16 - p) * 9); }
    function opl4Write(a, d) {
      var R = opl4.r, old = R[a]; R[a] = d;
      if (a >= 0x03 && a <= 0x05) { opl4.addr = ((R[3] & 0x3F) << 16) | (R[4] << 8) | R[5]; return; }
      if (a === 0x06) {                          // escrita do processador na RAM de samples
        if (opl4.addr >= 0x200000) { var ra = opl4.addr - 0x200000; if (!ROM[0x87] || ROM[0x87].length <= ra) romPut(0x87, Math.max(0x200000, ra + 1), ra, new Uint8Array([d])); else ROM[0x87][ra] = d; }
        opl4.addr = (opl4.addr + 1) & 0x3FFFFF; return;
      }
      if (a < 0x08 || a >= 0xF8) return;
      var c = (a - 0x08) % 24, g = Math.floor((a - 0x08) / 24), ch = opl4.ch[c];
      if (g === 1 || g === 2) { ch.setRate(opl4Rate(c)); return; }
      if (g === 3) { ch.setVol(Math.pow(10, -((d >> 1) * 0.375) / 20)); return; }
      if (g !== 4) return;
      if ((old & 0x80) && !(d & 0x80)) { ch.keyOff(); return; }
      if (!(d & 0x80) || (old & 0x80)) return;
      var wn = R[0x08 + c] | ((R[0x20 + c] & 1) << 8);
      var ha = wn < 384 ? wn * 12 : ((R[2] >> 2) & 7) * 0x80000 + (wn - 384) * 12, h = [];
      for (var i = 0; i < 12; i++) h.push(opl4Byte(ha + i));
      var fmt = h[0] >> 6, st = ((h[0] & 0x3F) << 16) | (h[1] << 8) | h[2], lp = (h[3] << 8) | h[4], en = ((h[5] << 8) | h[6]) ^ 0xFFFF;
      if (!en || fmt === 3) return;
      var rt = opl4Rate(c);
      var s = pcmSample('YMF278B', fmt + ':' + st + ':' + lp + ':' + en, function () {
        var out = new Float32Array(en);
        for (var n = 0; n < en; n++) {
          var v;
          if (fmt === 0) v = ((opl4Byte(st + n) << 24) >> 24) * 256;
          else if (fmt === 2) v = ((opl4Byte(st + n * 2) << 8) | opl4Byte(st + n * 2 + 1)) << 16 >> 16;
          else { var o = st + (n >> 1) * 3, b1 = opl4Byte(o + 1); v = ((n & 1) ? (opl4Byte(o + 2) << 8) | ((b1 & 15) << 4) : (opl4Byte(o) << 8) | (b1 & 0xF0)) << 16 >> 16; }
          out[n] = v / 32768;
        }
        var l0 = lp < en ? lp : -1;
        if (l0 >= 0) { var mx = 0; for (n = l0; n < en; n++) mx = Math.max(mx, Math.abs(out[n])); if (mx < 0.02) l0 = -1; } // laço mudo no fim = toca uma vez
        return { data: out, loop: l0 };
      }, rt);
      ch.keyOn(s, rt, Math.pow(10, -((R[0x50 + c] >> 1) * 0.375) / 20), opl4Pan(d));
    }

    // ── GA20 (Irem): 4 vozes de PCM de 8 bits; o byte 0 marca o fim do sample ──
    var ga20 = null;
    if (hclk(0xE0)) ga20 = { clock: hclk(0xE0), r: new Uint8Array(32), ch: pcmChanSet('GA20', 4, 'Voz') };
    function ga20Rate(c) { return ga20.clock / 4 / Math.max(1, 0x100 - ga20.r[c * 8 + 4]); }
    function ga20Write(a, d) {
      a &= 0x1F; var R = ga20.r; R[a] = d; var c = a >> 3, k = a & 7, ch = ga20.ch[c];
      if (k === 4) { ch.setRate(ga20Rate(c)); return; }
      if (k === 5) { ch.setVol(d / (d + 10)); return; }
      if (k !== 6) return;
      if (!(d & 2)) { ch.keyOff(); return; }
      var mem = ROM[0x93]; if (!mem) return;
      var st = (R[c * 8] | (R[c * 8 + 1] << 8)) << 4;
      if (st >= mem.length) return;
      var s = pcmSample('GA20', st, function () {
        var out = [], i = st; while (i < mem.length && mem[i] !== 0 && out.length < 0x40000) { out.push((mem[i] - 0x80) / 128); i++; }
        return { data: new Float32Array(out), loop: -1 };
      }, ga20Rate(c));
      ch.keyOn(s, ga20Rate(c), R[c * 8 + 5] / (R[c * 8 + 5] + 10));
    }

    // ── X1-010 (Seta): 16 vozes; cada uma toca sample (PCM de 8 bits) ou onda desenhada de 128 passos com envelope ──
    var x1 = null;
    if (hclk(0xD8)) {
      x1 = { clock: hclk(0xD8), m: new Uint8Array(0x2000), ch: pcmChanSet('X1-010', 16, 'Voz'), w: [], env: new Float64Array(16) };
      for (var xi = 0; xi < 16; xi++) { var xpc = new PSGChan(col, 'Onda ' + (xi + 1), 'X1-010', REC); mchan(xpc.id, xpc.chip, xpc.label, 'psg'); x1.w.push(xpc); chans.push(xpc); }
    }
    function x1Tick() { return x1.clock / 512; }
    function x1Write(a, d) {
      a &= 0x1FFF; var M = x1.m, old = M[a]; M[a] = d;
      if (a >= 0x80) return;                       // 0x80+: formas de onda e envelopes (memória)
      var v = a >> 3, k = a & 7, o = v * 8, ch = x1.ch[v];
      if (k !== 0) { if (k === 1 && !(M[o] & 2)) ch.setVol(Math.max(d >> 4, d & 15) / 15); return; }
      var on = d & 1, was = old & 1;
      if (on && !was) {
        x1.env[v] = 0;
        if (d & 2) { x1.w[v].trig = true; return; } // onda desenhada: o quadro a quadro cuida
        var mem = ROM[0x91]; if (!mem) return;
        var st = M[o + 4] << 12, en = ((0xFF ^ M[o + 5]) + 1) << 12, rt = x1Tick() * (M[o + 2]) * ((d & 0x80) ? 1 : 2) / 32;
        if (en <= st || st >= mem.length || rt <= 0) return;
        var s = pcmSample('X1-010', st + ':' + en, function () {
          var n = Math.min(en, mem.length) - st, out = new Float32Array(n);
          for (var i = 0; i < n; i++) out[i] = ((mem[st + i] << 24) >> 24) / 128;
          return { data: out, loop: -1 };
        }, rt);
        ch.keyOn(s, rt, Math.max(M[o + 1] >> 4, M[o + 1] & 15) / 15);
      } else if (!on && was) ch.keyOff();
    }
    function x1Frame() {
      var M = x1.m, tk = x1Tick() / 60;
      for (var v = 0; v < 16; v++) {
        var o = v * 8, fl = M[o], pc = x1.w[v];
        if (!(fl & 1) || !(fl & 2)) { pc.vol = 0; continue; }
        var ev = 0x80 + (M[o + 5] & 0x1F) * 128 + ((x1.env[v] / 1024) & 127), eb = M[ev & 0x1FFF];
        x1.env[v] += M[o + 4] * tk;
        if ((fl & 4) && x1.env[v] >= 131072) { M[o] &= ~1; pc.vol = 0; continue; }
        x1.env[v] %= 131072;
        pc.vol = Math.max(eb >> 4, eb & 15) / 15;
        var fr = M[o + 2] | (M[o + 3] << 8);
        pc.freq = x1Tick() * fr * ((fl & 0x80) ? 1 : 2) / 262144;
        var wb = 0x1000 + (M[o + 1] & 0x1F) * 128, tbl = [];
        for (var i = 0; i < 32; i++) tbl.push(Math.round((((M[wb + i * 4] << 24) >> 24) + 128) * 15 / 255));
        var raw1 = []; for (i = 0; i < 128; i++) raw1.push(((M[wb + i] << 24) >> 24) + 128);
        pc.wave = { k: 'wave', ck: 'x1', tbl: tbl, duty: null, raw: raw1, rmax: 255 };
      }
    }

    // ── C140 (Namco System 2 / 21) e C219 (Namco NA-1/NA-2): 24 / 16 vozes de PCM de 8 bits ou comprimido ──
    var c140 = null;
    if (hclk(0xA8)) {
      var ctype = hdrLen > 0x96 ? b[0x96] : 0, cclk = hclk(0xA8);
      c140 = { type: ctype, base: cclk > 1000000 ? cclk / 384 : cclk, r: new Uint8Array(0x200), ch: pcmChanSet(ctype === 2 ? 'C219' : 'C140', ctype === 2 ? 16 : 24, 'Voz') };
    }
    // tabelas de compressão (as mesmas do Furnace / MAME)
    var C140_LAW = new Int16Array(256), C219_LAW = new Int16Array(256);
    (function () {
      for (var i = 0; i < 256; i++) {
        var ex = i & 7, ma = (i >> 3) & 15;
        C140_LAW[i] = (i & 0x80) ? (((ex ? 0xFE00 : 0xFF00) | (ma << 4)) << (ex ? ex - 1 : 0)) : (((ex ? 0x100 : 0) | (ma << 4)) << (ex ? ex - 1 : 0));
      }
      for (i = 0; i < 128; i++) {
        var cs = i < 16 ? 0x20 * i : i < 24 ? 0x200 + 0x40 * i - 0x400 : i < 48 ? 0x400 + 0x80 * i - 0xC00 : i < 100 ? 0x1000 + 0x100 * i - 0x3000 : 0x4400 + 0x200 * i - 0xC800;
        C219_LAW[i] = cs; C219_LAW[i + 128] = (~cs) & 0xFFE0;
      }
    })();
    function c140Rate(v) { return c140.base * 2 * ((c140.r[v * 16 + 2] << 8) | c140.r[v * 16 + 3]) / 65536; }
    function c140Write(a, d) {
      a &= 0x1FF; var R = c140.r; R[a] = d;
      if (a >= 0x180) return;
      var v = a >> 4, k = a & 15, ch = c140.ch[v], o = v * 16; if (!ch) return;
      if (k === 2 || k === 3) { ch.setRate(c140Rate(v)); return; }
      if (k === 0 || k === 1) { ch.setVol(Math.max(R[o], R[o + 1]) / 255); return; }
      if (k !== 5) return;
      if (!(d & 0x80)) { ch.keyOff(); return; }
      var mem = ROM[0x8D]; if (!mem) return;
      var c219 = c140.type === 2, st = (R[o + 6] << 8) | R[o + 7], en = (R[o + 8] << 8) | R[o + 9], lp = (R[o + 10] << 8) | R[o + 11];
      var comp = c219 ? !!(d & 1) : !!(d & 8), loop = !!(d & 0x10), inv = c219 && !!(d & 0x40);
      if (c219 && (d & 4)) return;                // voz de ruído: sem sample
      var bk = R[o + 4], bank = c140.type === 0 ? ((bk & 0x20) >> 2) | (bk & 7) : c140.type === 1 ? ((bk & 0x30) >> 1) | (bk & 7) : 0;
      function rd(x) { // x = posição do sample
        if (c219) return mem[(((R[[0x1F7, 0x1F1, 0x1F3, 0x1F5][v >> 2]] & 3) << 17) | ((x ^ 1) & 0x1FFFF)) % mem.length];
        return mem[((bank << 16) | (x & 0xFFFF)) % mem.length];
      }
      if (en <= st) return;
      var s0 = c219 ? st * 2 : st, n0 = c219 ? (en - st) * 2 : en - st;
      var s = pcmSample(c219 ? 'C219' : 'C140', bank + ':' + s0 + ':' + n0 + ':' + comp + ':' + inv + ':' + (loop ? lp : -1), function () {
        var out = new Float32Array(n0);
        for (var i = 0; i < n0; i++) {
          var x = rd(s0 + i), sv = comp ? (c219 ? C219_LAW[x] : C140_LAW[x]) : ((x << 24) >> 24) << 8;
          out[i] = (inv ? -sv : sv) / 32768;
        }
        var l0 = loop ? (c219 ? lp * 2 : lp) - s0 : -1;
        return { data: out, loop: l0 >= 0 && l0 < n0 ? l0 : -1 };
      }, c140.base * 2);
      var lv = R[o + 1], rv = R[o];
      ch.keyOn(s, c140Rate(v), Math.max(lv, rv) / 255, lv + rv ? Math.round(64 + 63 * (rv - lv) / (lv + rv)) : 64);
    }

    // ── K054539 (Konami): 8 vozes de PCM de 8/16 bits ou DPCM de 4 bits ──
    var k539 = null;
    if (hclk(0xA0)) k539 = { clock: hclk(0xA0), r: new Uint8Array(0x230), ch: pcmChanSet('K054539', 8, 'Voz') };
    var K539_DPCM = [0, 1, 4, 9, 16, 25, 36, 49, -64, -49, -36, -25, -16, -9, -4, -1];
    function k539Rate(c) { var o = c * 0x20, R = k539.r; return 48000 * (R[o] | (R[o + 1] << 8) | (R[o + 2] << 16)) / 65536; }
    function k539Vol(c) { return Math.pow(10, -36 * Math.min(0x40, k539.r[c * 0x20 + 3]) / 64 / 20); }
    function k539Write(a, d) {
      if (a >= 0x230) return;
      var R = k539.r; R[a] = d;
      if (a < 0x100) { var c0 = a >> 5, k = a & 0x1F; if (c0 < 8) { if (k <= 2) k539.ch[c0].setRate(k539Rate(c0)); else if (k === 3) k539.ch[c0].setVol(k539Vol(c0)); } return; }
      if (a === 0x215) { for (var j = 0; j < 8; j++) if (d & (1 << j)) k539.ch[j].keyOff(); return; }
      if (a !== 0x214) return;
      var mem = ROM[0x8C]; if (!mem) return;
      for (var c = 0; c < 8; c++) {
        if (!(d & (1 << c))) continue;
        var o = c * 0x20, st = R[o + 0x0C] | (R[o + 0x0D] << 8) | (R[o + 0x0E] << 16), lp = R[o + 8] | (R[o + 9] << 8) | (R[o + 10] << 16);
        var typ = (R[0x200 + c * 2] >> 2) & 3, loop = R[0x201 + c * 2] & 1;
        st %= mem.length;
        var s = pcmSample('K054539', st + ':' + typ + ':' + (loop ? lp : -1), function () {
          var out = [], i = st, lpi = -1;
          if (typ === 0) { while (mem[i % mem.length] !== 0x80 && out.length < 0x40000) { if (i === lp) lpi = out.length; out.push(((mem[i % mem.length] << 24) >> 24) / 128); i++; } }
          else if (typ === 1) { while (out.length < 0x40000) { var w = mem[i % mem.length] | (mem[(i + 1) % mem.length] << 8); if (w === 0x8000) break; if (i === lp) lpi = out.length; out.push(((w << 16) >> 16) / 32768); i += 2; } }
          else { var cur = 0; while (out.length < 0x40000) { var by = mem[i % mem.length]; if (by === 0x88) break; if (i === lp) lpi = out.length; for (var h = 0; h < 2; h++) { cur += K539_DPCM[h ? by >> 4 : by & 15] << 8; cur = Math.max(-32768, Math.min(32767, cur)); out.push(cur / 32768); } i++; } }
          return { data: new Float32Array(out), loop: loop ? Math.max(0, lpi) : -1 };
        }, k539Rate(c) || 48000);
        k539.ch[c].keyOn(s, k539Rate(c) || 48000, k539Vol(c));
      }
    }

    // ── MultiPCM (Sega Model 1/2): 28 vozes; cada sample tem um cabeçalho de 12 bytes na ROM (como no OPL4) ──
    var mpcm = null;
    if (hclk(0x88)) mpcm = { clock: hclk(0x88), slot: 0, reg: 0, r: [], bank0: 0, bank1: 0, ch: pcmChanSet('MultiPCM', 28, 'Voz') };
    if (mpcm) for (var mi = 0; mi < 28; mi++) mpcm.r.push(new Uint8Array(8));
    var MPCM_SLOT = [0, 1, 2, 3, 4, 5, 6, -1, 7, 8, 9, 10, 11, 12, 13, -1, 14, 15, 16, 17, 18, 19, 20, -1, 21, 22, 23, 24, 25, 26, 27, -1];
    function mpcmRate(c) { var R = mpcm.r[c], oc = R[3] >> 4, fn = ((R[3] & 15) << 6) | (R[2] >> 2); if (oc & 8) oc -= 16; return mpcm.clock / 224 * Math.pow(2, oc) * (1024 + fn) / 1024; }
    function mpcmWrite(port, d) {
      if (port === 1) { mpcm.slot = MPCM_SLOT[d & 0x1F]; return; }
      if (port === 2) { mpcm.reg = d > 7 ? 7 : d; return; }
      var c = mpcm.slot; if (c < 0) return;
      var R = mpcm.r[c], k = mpcm.reg, old = R[k], ch = mpcm.ch[c]; R[k] = d;
      if (k === 2 || k === 3) { ch.setRate(mpcmRate(c)); return; }
      if (k === 5) { ch.setVol(Math.pow(10, -((d >> 1) * 0.375) / 20)); return; }
      if (k !== 4) return;
      if ((old & 0x80) && !(d & 0x80)) { ch.keyOff(); return; }
      if (!(d & 0x80) || (old & 0x80)) return;
      var mem = ROM[0x89]; if (!mem) return;
      var sn = R[1] | ((R[2] & 1) << 8), h = mem.subarray(sn * 12, sn * 12 + 12); if (h.length < 12) return;
      var fmt = h[0] >> 6, st = ((h[0] & 0x3F) << 16) | (h[1] << 8) | h[2], lp = (h[3] << 8) | h[4], en = ((h[5] << 8) | h[6]) ^ 0xFFFF;
      if (st & 0x100000) st = (st & 0xFFFFF) | ((st & 0x080000) ? mpcm.bank1 : mpcm.bank0);
      if (!en) return;
      var rt = mpcmRate(c);
      var s = pcmSample('MultiPCM', fmt + ':' + st + ':' + lp + ':' + en, function () {
        var out = new Float32Array(en);
        for (var n = 0; n < en; n++) {
          var v;
          if (fmt & 1) { var o2 = st + (n >> 1) * 3, b1 = mem[(o2 + 1) % mem.length]; v = ((n & 1) ? (mem[(o2 + 2) % mem.length] << 8) | ((b1 & 15) << 4) : (mem[o2 % mem.length] << 8) | (b1 & 0xF0)) << 16 >> 16; }
          else v = ((mem[(st + n) % mem.length] << 24) >> 24) * 256;
          out[n] = v / 32768;
        }
        var l0 = lp < en ? lp : -1;
        if (l0 >= 0) { var mx = 0; for (n = l0; n < en; n++) mx = Math.max(mx, Math.abs(out[n])); if (mx < 0.02) l0 = -1; }
        return { data: out, loop: l0 };
      }, rt);
      var pn = R[0] >> 4;
      ch.keyOn(s, rt, Math.pow(10, -((R[5] >> 1) * 0.375) / 20), pn === 0 ? 64 : pn < 8 ? Math.round(64 + pn * 9) : Math.round(64 - (16 - pn) * 9));
    }

    // ── ES5506 (Ensoniq OTTO: Taito F3 e outros): 32 vozes de PCM de 16 bits; registradores de 32 bits escritos byte a byte ──
    var es6 = null;
    if (hclk(0xD0) && (u32(b, 0xD0) & 0x80000000)) {
      es6 = { clock: hclk(0xD0), latch: 0, page: 0, act: 0x1F, cr: new Uint32Array(32), fc: new Uint32Array(32), lv: new Uint32Array(32), rv: new Uint32Array(32), st: new Uint32Array(32), en: new Uint32Array(32), acc: new Uint32Array(32), on: [], ch: pcmChanSet('ES5506', 32, 'Voz') };
      for (var ei = 0; ei < 32; ei++) es6.cr[ei] = 3;
    }
    function es6Out() { return es6.clock / (16 * (es6.act + 1)); }
    function es6Rate(v) { return es6Out() * es6.fc[v] / 2048; }
    function es6Vol(x) { return Math.pow(2, (((x >>> 4) & 0xFFF) - 0xFFF) / 256); } // volume em escala logarítmica (6 dB a cada 256)
    function es6Write(a, d) {
      var sh = 24 - ((a & 3) << 3);
      es6.latch = ((es6.latch & ~(0xFF << sh)) | (d << sh)) >>> 0;
      if ((a & 3) !== 3) return;
      var reg = (a >> 2) & 15, v = es6.latch; es6.latch = 0;
      if (reg === 15) { es6.page = v & 0x7F; return; }
      if (reg >= 13 || (es6.page & 0x40)) return;
      var vc = es6.page & 31, ch = es6.ch[vc];
      if (es6.page & 0x20) {
        if (reg === 0) es6Cr(vc, v); else if (reg === 1) es6.st[vc] = v; else if (reg === 2) es6.en[vc] = v; else if (reg === 3) es6.acc[vc] = v;
        return;
      }
      if (reg === 0) es6Cr(vc, v);
      else if (reg === 1) { es6.fc[vc] = v & 0x1FFFF; ch.setRate(es6Rate(vc)); }
      else if (reg === 2 || reg === 4) { if (reg === 2) es6.lv[vc] = v; else es6.rv[vc] = v; ch.setVol(Math.max(es6Vol(es6.lv[vc]), es6Vol(es6.rv[vc]))); }
      else if (reg === 11) es6.act = Math.max(4, v & 31);
    }
    function es6Cr(vc, v) {
      es6.cr[vc] = v;
      var on = (v & 3) === 0, ch = es6.ch[vc];
      if (!on) { if (es6.on[vc]) ch.keyOff(); es6.on[vc] = false; return; }
      if (es6.on[vc]) return;
      es6.on[vc] = true;
      var mem = ROM['es' + ((v >> 14) & 3)]; if (!mem) return;
      var s0 = es6.acc[vc] >>> 11, ls = es6.st[vc] >>> 11, e0 = es6.en[vc] >>> 11, loop = !!(v & 8), rt = es6Rate(vc);
      if (e0 <= s0 || s0 * 2 >= mem.length || rt <= 0) return;
      var s = pcmSample('ES5506', ((v >> 14) & 3) + ':' + s0 + ':' + e0 + ':' + (loop ? ls : -1), function () {
        var n = Math.min(e0, (mem.length >> 1) - 1) - s0 + 1, out = new Float32Array(Math.max(0, n));
        for (var i = 0; i < n; i++) { var o = (s0 + i) * 2; out[i] = (((mem[o] | (mem[o + 1] << 8)) << 16) >> 16) / 32768; }
        return { data: out, loop: loop && ls >= s0 && ls < e0 ? ls - s0 : -1 };
      }, rt);
      var l = es6Vol(es6.lv[vc]), r = es6Vol(es6.rv[vc]);
      ch.keyOn(s, rt, Math.max(l, r), l + r ? Math.round(64 + 63 * (r - l) / (l + r)) : 64);
    }

    // ── YMF271 (OPX, Yamaha: arcades da Seibu, Jaleco...): 12 grupos de 4 slots; cada grupo é FM de 4, 3+1 ou 2×2 operadores
    //    (com 8 ligações a 16 algoritmos e várias formas de onda) ou PCM. FM vira timbre "opx"; PCM vira sample ──
    var OPX_FMTAB = [0, 1, 2, -1, 3, 4, 5, -1, 6, 7, 8, -1, 9, 10, 11, -1], OPX_PCMTAB = [0, 4, 8, -1, 12, 16, 20, -1, 24, 28, 32, -1, 36, 40, 44, -1];
    var opx = null;
    if (hclk(0x64)) {
      opx = { clock: hclk(0x64), latch: new Uint8Array(8), s: [], sync: new Uint8Array(12), rec: {}, pcm: {} };
      for (var oi = 0; oi < 48; oi++) opx.s.push({ kon: 0, dt: 0, mul: 0, tl: 127, ks: 0, ar: 0, d1r: 0, d2r: 0, d1l: 0, rr: 0, fnum: 0, block: 0, latch: 0, fb: 0, wave: 0, acc: 0, alg: 0, lv: [0, 0, 0, 0], pst: 0, pen: 0, plp: 0, pfs: 0, p12: 0 });
    }
    function opxVoice(bank, g) {
      switch (opx.sync[g]) {
        case 0: return bank === 0 ? [g, g + 12, g + 24, g + 36] : null;
        case 1: return bank === 0 ? [g, g + 24] : bank === 1 ? [g + 12, g + 36] : null;
        case 2: return bank === 0 ? [g, g + 12, g + 24] : bank === 3 ? [g + 36] : null;
        default: return [12 * bank + g];
      }
    }
    function opxBlock(s) { return ((s.block ^ 8) - 8); }
    function opxHz(s) { return 2 * s.fnum * Math.pow(2, opxBlock(s) - 7) * (opx.clock / 384) / 32768; }
    function opxRec(bank, g) { // um "canal" por (grupo, banco) que dá nota
      var id = 'YMF271 · G' + (g + 1) + (bank ? '.' + (bank + 1) : '');
      var r = opx.rec[id]; if (!r) r = opx.rec[id] = { id: id, label: 'Grupo ' + (g + 1) + (bank ? '.' + (bank + 1) : ''), seen: false, on: null };
      return r;
    }
    function opxOff(r) { if (r.on && REC) REC.push({ c: r.id, t: t, k: 'off' }); r.on = null; }
    function opxKeyOn(bank, g) {
      var sl = opxVoice(bank, g); if (!sl) return;
      var head = opx.s[sl[0]], r = opxRec(bank, g);
      var vol = Math.pow(2, -(head.lv[0] < 13 ? head.lv[0] : 16) / 2) * (head.lv[0] & 1 ? 0.75 : 1);
      var lvl = Math.max(head.lv[0] < 13 ? 1 : 0, head.lv[1] < 13 ? 1 : 0); if (!lvl) vol = 0;
      if (sl.length === 1 && head.wave === 7 && (sl[0] & 3) === 0) { opxPcm(sl[0], bank, g); return; }
      if (head.wave === 7) return;
      var n = sl.length, alg = n === 4 ? head.alg & 15 : n === 3 ? head.alg & 7 : n === 2 ? head.alg & 3 : 0;
      var ops = sl.map(function (k) { var s = opx.s[k]; return { ar: s.ar, d1r: s.d1r, d2r: s.d2r, rr: s.rr, sl: s.d1l, tl: s.tl, ks: s.ks, mul: s.mul, dt: s.dt, ws: s.wave > 6 ? 0 : s.wave, fb: s.fb, acc: s.acc }; });
      var note = midiOf(opxHz(head));
      var key = 'YMF271|opx|' + n + ':' + alg + '|' + ops.map(function (o) { return [o.ar, o.d1r, o.d2r, o.rr, o.sl, o.tl, o.ks, o.mul, o.dt, o.ws, o.fb, o.acc].join(','); }).join('|');
      var tbObj = col.add(key, function () { return { type: 'opx', mode: n, alg: alg, ops: ops, rate: opx.clock / 384, tune: 0 }; }, r.label, note, 'YMF271');
      opxOff(r);
      if (!REC) return;
      if (!r.seen) { r.seen = true; mchan(r.id, 'YMF271', r.label, 'fm'); }
      var ev = { c: r.id, t: t, k: 'on', n: note, v: Math.max(0.05, vol), pan: 64, tb: tbObj };
      REC.push(ev); r.on = { n: note, head: sl[0] };
    }
    function opxPcm(k, bank, g) {
      var s = opx.s[k], mem = ROM[0x85]; if (!mem) return;
      var key = 'pcm' + k;
      if (!opx.pcm[key]) opx.pcm[key] = pcmChanSet('YMF271', 1, 'PCM ' + (g + 1) + (bank ? '.' + (bank + 1) : ''))[0];
      var ch = opx.pcm[key], fs = opx.clock / 384;
      var step = (((s.fnum & 0x7FF) | 0x800) / 2048) * Math.pow(2, opxBlock(s)) * (s.mul ? s.mul : 0.5) / Math.pow(2, s.pfs);
      var rt = fs * step, st = s.pst, en = s.pen, lp = s.plp, b12 = s.p12;
      if (!en || st >= mem.length) return;
      var smp = pcmSample('YMF271', st + ':' + en + ':' + lp + ':' + b12, function () {
        var out = new Float32Array(en);
        for (var i = 0; i < en; i++) {
          var v;
          if (!b12) v = ((mem[(st + i) % mem.length] << 24) >> 24) << 4;
          else { var a3 = st + (i >> 1) * 3; v = (i & 1) ? (mem[(a3 + 2) % mem.length] << 4) | (mem[(a3 + 1) % mem.length] >> 4) : (mem[a3 % mem.length] << 4) | (mem[(a3 + 1) % mem.length] & 15); v = ((v & 0xFFF) ^ 0x800) - 0x800; }
          out[i] = v / 2048;
        }
        var l0 = lp < en ? lp : -1;
        if (l0 >= 0) { var mx = 0; for (i = l0; i < en; i++) mx = Math.max(mx, Math.abs(out[i])); if (mx < 0.02 || en - l0 < 4) l0 = -1; } // laço mudo no fim = toca uma vez
        return { data: out, loop: l0 };
      }, fs * (s.pfs ? 1 / Math.pow(2, s.pfs) : 1));
      ch.keyOn(smp, rt, Math.pow(10, -(s.tl * 0.75) / 20));
    }
    function opxSlotReg(k, reg, d) {
      var s = opx.s[k];
      switch (reg) {
        case 0x3: s.mul = d & 15; s.dt = (d >> 4) & 7; break;
        case 0x4: s.tl = d & 0x7F; break;
        case 0x5: s.ar = d & 31; s.ks = (d >> 5) & 7; break;
        case 0x6: s.d1r = d & 31; break;
        case 0x7: s.d2r = d & 31; break;
        case 0x8: s.rr = d & 15; s.d1l = (d >> 4) & 15; break;
        case 0x9: s.fnum = ((s.latch & 15) << 8) | d; s.block = s.latch >> 4; break;
        case 0xA: s.latch = d; break;
        case 0xB: s.wave = d & 7; s.fb = (d >> 4) & 7; s.acc = (d >> 7) & 1; break;
        case 0xC: s.alg = d & 15; break;
        case 0xD: s.lv[0] = d >> 4; s.lv[1] = d & 15; break;
        case 0xE: s.lv[2] = d >> 4; s.lv[3] = d & 15; break;
      }
    }
    function opxWrite(port, a, d) {
      if (port === 4) {                                   // atributos de PCM
        var k = OPX_PCMTAB[a & 15]; if (k < 0) return; var s = opx.s[k];
        switch (a >> 4) {
          case 0: s.pst = (s.pst & 0xFFFF00) | d; break; case 1: s.pst = (s.pst & 0xFF00FF) | (d << 8); break; case 2: s.pst = (s.pst & 0xFFFF) | ((d & 0x7F) << 16); break;
          case 3: s.pen = (s.pen & 0xFFFF00) | d; break; case 4: s.pen = (s.pen & 0xFF00FF) | (d << 8); break; case 5: s.pen = (s.pen & 0xFFFF) | ((d & 0x7F) << 16); break;
          case 6: s.plp = (s.plp & 0xFFFF00) | d; break; case 7: s.plp = (s.plp & 0xFF00FF) | (d << 8); break; case 8: s.plp = (s.plp & 0xFFFF) | ((d & 0x7F) << 16); break;
          case 9: s.pfs = d & 3; s.p12 = (d >> 2) & 1; break;
        }
        return;
      }
      if (port === 6) { if ((a & 0xF0) === 0) { var gg = OPX_FMTAB[a & 15]; if (gg >= 0) opx.sync[gg] = d & 3; } return; }
      if (port > 3) return;
      var g = OPX_FMTAB[a & 15], reg = a >> 4; if (g < 0) return;
      var bank = port, sl = opxVoice(bank, g);
      var bcast = (reg === 0 || reg === 9 || reg === 0xA || reg === 0xC || reg === 0xD || reg === 0xE) && sl && opx.sync[g] !== 3;
      if (reg !== 0) {
        if (bcast) sl.forEach(function (k) { opxSlotReg(k, reg, d); }); else opxSlotReg(12 * bank + g, reg, d);
        if (reg === 9 && sl) { var r = opxRec(bank, g); if (r.on && REC) { var nn = midiOf(opxHz(opx.s[sl[0]])); if (Math.abs(nn - r.on.n) > 0.05) { REC.push({ c: r.id, t: t, k: 'pitch', n: nn }); r.on.n = nn; } } }
        return;
      }
      if (!sl) { opx.s[12 * bank + g].kon = d & 1; return; }
      sl.forEach(function (k) { opx.s[k].kon = d & 1; });
      if (d & 1) opxKeyOn(bank, g);
      else { var hs = opx.s[sl[0]]; if (sl.length === 1 && hs.wave === 7) { var pc = opx.pcm['pcm' + sl[0]]; if (pc) pc.keyOff(); } else opxOff(opxRec(bank, g)); }
    }

    // ── ES5505 (Ensoniq OTTO, versão de 16 bits): 32 vozes; registradores de 16 bits ──
    var es5 = null;
    if (hclk(0xD0) && !(u32(b, 0xD0) & 0x80000000)) {
      es5 = { clock: hclk(0xD0), page: 0, act: 0x1F, cr: new Uint16Array(32), fc: new Uint16Array(32), lv: new Uint8Array(32), rv: new Uint8Array(32), st: new Uint32Array(32), en: new Uint32Array(32), acc: new Uint32Array(32), on: [], ch: pcmChanSet('ES5505', 32, 'Voz') };
      for (var e5 = 0; e5 < 32; e5++) es5.cr[e5] = 3;
    }
    function es5Rate(v) { return es5.clock / (16 * (es5.act + 1)) * es5.fc[v] / 512; }
    function es5Vol(x) { return Math.pow(2, (x - 255) / 16); }
    function es5Write(a, d) {
      var reg = a & 15;
      if (reg >= 12) { if (reg === 13) es5.act = Math.max(7, d & 31); else if (reg === 15) es5.page = d & 0x7F; return; }
      if (es5.page & 0x60) return;
      var vc = es5.page & 31, ch = es5.ch[vc];
      switch (reg) {
        case 0: es5Cr(vc, d); break;
        case 1: es5.fc[vc] = (d >> 1) & 0x7FFF; ch.setRate(es5Rate(vc)); break;
        case 2: es5.st[vc] = (es5.st[vc] & 0xFFFF) | ((d & 0x1FFF) << 16); break;
        case 3: es5.st[vc] = (es5.st[vc] & 0x1FFF0000) | (d & 0xFFE0); break;
        case 4: es5.en[vc] = (es5.en[vc] & 0xFFFF) | ((d & 0x1FFF) << 16); break;
        case 5: es5.en[vc] = (es5.en[vc] & 0x1FFF0000) | (d & 0xFFE0); break;
        case 8: es5.lv[vc] = d >> 8; ch.setVol(Math.max(es5Vol(es5.lv[vc]), es5Vol(es5.rv[vc]))); break;
        case 9: es5.rv[vc] = d >> 8; ch.setVol(Math.max(es5Vol(es5.lv[vc]), es5Vol(es5.rv[vc]))); break;
        case 10: es5.acc[vc] = (es5.acc[vc] & 0xFFFF) | ((d & 0x1FFF) << 16); break;
        case 11: es5.acc[vc] = (es5.acc[vc] & 0x1FFF0000) | d; break;
      }
    }
    function es5Cr(vc, v) {
      es5.cr[vc] = v;
      var on = (v & 3) === 0, ch = es5.ch[vc];
      if (!on) { if (es5.on[vc]) ch.keyOff(); es5.on[vc] = false; return; }
      if (es5.on[vc]) return;
      es5.on[vc] = true;
      var bk = (v >> 2) & 1, mem = ROM['es' + bk] || ROM['es0']; if (!mem) return;
      var s0 = es5.acc[vc] >>> 9, ls = es5.st[vc] >>> 9, e0 = es5.en[vc] >>> 9, loop = !!(v & 8), rt = es5Rate(vc);
      if (e0 <= s0 || s0 * 2 >= mem.length || rt <= 0) return;
      var s = pcmSample('ES5505', bk + ':' + s0 + ':' + e0 + ':' + (loop ? ls : -1), function () {
        var n = Math.min(e0, (mem.length >> 1) - 1) - s0 + 1, out = new Float32Array(Math.max(0, n));
        for (var i = 0; i < n; i++) { var o = (s0 + i) * 2; out[i] = (((mem[o] | (mem[o + 1] << 8)) << 16) >> 16) / 32768; }
        return { data: out, loop: loop && ls >= s0 && ls < e0 ? ls - s0 : -1 };
      }, rt);
      var l = es5Vol(es5.lv[vc]), r = es5Vol(es5.rv[vc]);
      ch.keyOn(s, rt, Math.max(l, r), l + r ? Math.round(64 + 63 * (r - l) / (l + r)) : 64);
    }

    // ── ES5503 (Ensoniq DOC: Apple IIgs): 32 osciladores lendo ondas/samples de 8 bits da RAM; o byte 0 encerra ──
    var es3 = null;
    if (hclk(0xCC)) es3 = { clock: hclk(0xCC), r: new Uint8Array(0x100), osc: 1, ram: new Uint8Array(0x20000), ch: pcmChanSet('ES5503', 32, 'Oscilador') };
    var ES3_SIZE = [256, 512, 1024, 2048, 4096, 8192, 16384, 32768], ES3_WMASK = [0x1FF00, 0x1FE00, 0x1FC00, 0x1F800, 0x1F000, 0x1E000, 0x1C000, 0x18000];
    function es3Out() { return es3.clock / 8 / (es3.osc + 2); }
    function es3Step(o) { var R = es3.r, sz = (R[0xC0 + o] >> 3) & 7, res = R[0xC0 + o] & 7; return es3Out() * ((R[0x20 + o] << 8) | R[o]) / Math.pow(2, 9 + res - sz); } // amostras de onda por segundo
    function es3Write(a, d) {
      var R = es3.r, old = R[a]; R[a] = d;
      if (a === 0xE1) { es3.osc = ((d >> 1) & 0x1F) + 1; return; }
      if (a >= 0xE0) return;
      var o = a & 0x1F, g = a & 0xE0, ch = es3.ch[o];
      if (g === 0x00 || g === 0x20) { ch.setRate(es3Step(o)); return; }
      if (g === 0x40) { ch.setVol(d / 255); return; }
      if (g !== 0xA0) return;
      if ((d & 1) && !(old & 1)) { ch.keyOff(); return; }
      if ((d & 1) || !(old & 1)) return;   // liga quando o bit de parada (halt) cai
      var sz = (R[0xC0 + o] >> 3) & 7, len = ES3_SIZE[sz], base = (((R[0x80 + o] << 8) | ((R[0xC0 + o] & 0x40) ? 0x10000 : 0)) & ES3_WMASK[sz]);
      var mode = (d >> 1) & 3, rt = es3Step(o);
      if (rt <= 0) return;
      var s = pcmSample('ES5503', base + ':' + len + ':' + (mode === 0 ? 'L' : 'O') + ':' + es3.ram[base] + ':' + es3.ram[base + (len >> 1)], function () {
        var out = [], i = 0;
        for (; i < len; i++) { var x = es3.ram[(base + i) & 0x1FFFF]; if (!x) break; out.push((x - 0x80) / 128); }
        return { data: new Float32Array(out), loop: mode === 0 && i === len ? 0 : -1 }; // modo livre: a onda repete
      }, rt);
      ch.keyOn(s, rt, R[0x40 + o] / 255, (d >> 4) & 1 ? 127 : 0);
    }

    // ── uPD7759 (NEC: Sega System 16/18, Mega Drive Pico...): ADPCM com tabela de samples na ROM ──
    var UPD_STEP = [
      [0, 0, 1, 2, 3, 5, 7, 10, 0, 0, -1, -2, -3, -5, -7, -10], [0, 1, 2, 3, 4, 6, 8, 13, 0, -1, -2, -3, -4, -6, -8, -13],
      [0, 1, 2, 4, 5, 7, 10, 15, 0, -1, -2, -4, -5, -7, -10, -15], [0, 1, 3, 4, 6, 9, 13, 19, 0, -1, -3, -4, -6, -9, -13, -19],
      [0, 2, 3, 5, 8, 11, 15, 23, 0, -2, -3, -5, -8, -11, -15, -23], [0, 2, 4, 7, 10, 14, 19, 29, 0, -2, -4, -7, -10, -14, -19, -29],
      [0, 3, 5, 8, 12, 16, 22, 33, 0, -3, -5, -8, -12, -16, -22, -33], [1, 4, 7, 10, 15, 20, 29, 43, -1, -4, -7, -10, -15, -20, -29, -43],
      [1, 4, 8, 13, 18, 25, 35, 53, -1, -4, -8, -13, -18, -25, -35, -53], [1, 6, 10, 16, 22, 31, 43, 64, -1, -6, -10, -16, -22, -31, -43, -64],
      [2, 7, 12, 19, 27, 37, 51, 76, -2, -7, -12, -19, -27, -37, -51, -76], [2, 9, 16, 24, 34, 46, 64, 96, -2, -9, -16, -24, -34, -46, -64, -96],
      [3, 11, 19, 29, 41, 57, 79, 117, -3, -11, -19, -29, -41, -57, -79, -117], [4, 13, 24, 36, 50, 69, 96, 143, -4, -13, -24, -36, -50, -69, -96, -143],
      [4, 16, 29, 44, 62, 85, 118, 175, -4, -16, -29, -44, -62, -85, -118, -175], [6, 20, 36, 54, 76, 104, 144, 214, -6, -20, -36, -54, -76, -104, -144, -214]];
    var UPD_STATE = [-1, -1, 0, 0, 1, 2, 2, 3, -1, -1, 0, 0, 1, 2, 2, 3];
    // decodifica um sample a partir dos blocos (cabeçalho: silêncio / 256 nibbles / n nibbles / repetição); taxa de saída = clock / 4
    function updDecode(rd) {
      var out = [], smp = 0, st = 0, rep = 0, repAt = 0, pos = 0, firstValid = false, guard = 0;
      function nib(n, rate) { smp += UPD_STEP[st][n]; st += UPD_STATE[n]; if (st < 0) st = 0; else if (st > 15) st = 15; for (var k = 0; k < rate; k++) out.push(Math.max(-1, Math.min(1, smp / 256))); }
      while (out.length < 160000 * 3 && guard++ < 100000) {
        if (rep) { rep--; pos = repAt; }
        var h = rd(pos++); if (h == null) break;
        var kind = h & 0xC0;
        if (kind === 0x00) { if (h === 0 && firstValid) break; for (var z = 0; z < 256 * ((h & 0x3F) + 1); z++) out.push(0); smp = 0; st = 0; }
        else if (kind === 0xC0) { rep = (h & 7) + 1; repAt = pos; }
        else {
          var rate = (h & 0x3F) + 1, cnt = kind === 0x40 ? 256 : (rd(pos++) || 0) + 1;
          for (var i = 0; i < cnt; i += 2) { var by = rd(pos++); if (by == null) break; nib(by >> 4, rate); if (i + 1 < cnt) nib(by & 15, rate); }
        }
        if (h) firstValid = true;
      }
      return { data: new Float32Array(out), loop: -1 };
    }
    var upd = null;
    if (hclk(0x8C)) upd = { clock: hclk(0x8C), master: !!(u32(b, 0x8C) & 0x80000000), reset: 1, start: 1, fifo: 0, bank: 0, buf: null, until: 0, ch: pcmChanSet('uPD7759', 1, 'ADPCM') };
    function updFlush() { // modo escravo: o jogo mandou o sample byte a byte pela porta
      var B = upd.buf; upd.buf = null;
      if (!B || B.length < 8) return;
      var fp = B.length + ':'; for (var q = 5; q < Math.min(B.length, 45); q++) fp += B[q] + ',';
      var s = pcmSample('uPD7759', fp, function () { return updDecode(function (i) { return i + 5 < B.length ? B[i + 5] : null; }); }, upd.clock / 4);
      upd.ch[0].keyOn(s, upd.clock / 4, 1, 64, B.t);
    }
    function updWrite(a, d) {
      if (a === 0) { var o0 = upd.reset; upd.reset = d ? 1 : 0; if (o0 && !upd.reset) { if (upd.buf) updFlush(); upd.ch[0].keyOff(); upd.until = 0; } return; }
      if (a === 3) { upd.bank = d << 17; return; }
      if (a === 2) { upd.fifo = d; if (upd.buf) upd.buf.push(d); return; }
      if (a !== 1) return;
      var o1 = upd.start; upd.start = d ? 1 : 0;
      if (o1 || !upd.start || !upd.reset) return;
      if (!upd.master || !ROM[0x8A]) { if (upd.buf) updFlush(); upd.buf = []; upd.buf.t = t; return; }
      if (t < upd.until) return;                 // ainda tocando: o chip ignora
      var mem = ROM[0x8A], bs = upd.bank, req = upd.fifo;
      function rb(i) { var x = bs + i; return x < mem.length ? mem[x] : null; }
      if (req > rb(0)) return;
      var off = ((rb(req * 2 + 5) << 9) | (rb(req * 2 + 6) << 1)) + 1;
      var s = pcmSample('uPD7759', bs + ':' + req, function () { return updDecode(function (i) { return rb((off + i) & 0x1FFFF); }); }, upd.clock / 4);
      if (!s) return;
      upd.ch[0].keyOn(s, upd.clock / 4, 1);
      upd.until = t + s.len / s.rate * 44100;
    }

    // ── SCSP (Sega Saturn / ST-V): 32 slots de PCM de 8/16 bits lidos da RAM de som ──
    var scsp = null;
    if (hclk(0xB8)) scsp = { clock: hclk(0xB8), r: new Uint16Array(0x200), on: [], ch: pcmChanSet('SCSP', 32, 'Slot') };
    function scspRate(s) { var w = scsp.r[s * 16 + 8], oc = (w >> 11) & 15; if (oc & 8) oc -= 16; return 44100 * Math.pow(2, oc) * (1024 + (w & 0x3FF)) / 1024; }
    function scspVol(s) { var R = scsp.r, tl = R[s * 16 + 6] & 0xFF, dl = (R[s * 16 + 0xB] >> 13) & 7; return dl ? Math.pow(10, -(tl * 0.375 + (7 - dl) * 6) / 20) : Math.pow(10, -tl * 0.375 / 20); }
    function scspPan(s) { var p = (scsp.r[s * 16 + 0xB] >> 8) & 31; return p < 16 ? Math.round(64 + p * 4) : Math.round(64 - (p - 16) * 4); }
    function scspWrite(a, d) {
      if (a >= 0x400) return;
      var w = a >> 1, R = scsp.r;
      R[w] = (a & 1) ? (R[w] & 0xFF00) | d : (R[w] & 0x00FF) | (d << 8);
      var s = w >> 4, k = w & 15;
      if (k === 8) { scsp.ch[s].setRate(scspRate(s)); return; }
      if (k === 6 || k === 0xB) { scsp.ch[s].setVol(scspVol(s)); return; }
      if (k !== 0 || !(R[w] & 0x1000)) return;
      R[w] &= ~0x1000;                            // KYONEX: executa o liga/desliga de todos os slots
      var mem = ROM['scsp'];
      for (var i = 0; i < 32; i++) {
        var w0 = R[i * 16], kb = !!(w0 & 0x800);
        if (!kb) { if (scsp.on[i]) scsp.ch[i].keyOff(); scsp.on[i] = false; continue; }
        if (scsp.on[i]) continue;
        scsp.on[i] = true;
        if (!mem || ((w0 >> 7) & 3)) continue;     // 1 = ruído, 2/3 = silêncio
        var b8 = !!(w0 & 0x10), sa = ((w0 & 0xF) << 16) | R[i * 16 + 1], lsa = R[i * 16 + 2], lea = R[i * 16 + 3], lp = (w0 >> 5) & 3, rt = scspRate(i);
        if (!b8) sa &= 0x7FFFE;
        if (!lea) continue;
        var smp = pcmSample('SCSP', sa + ':' + b8 + ':' + lsa + ':' + lea + ':' + lp, function () {
          var n = lea + 1, out = new Float32Array(n);
          for (var j = 0; j < n; j++) {
            var o = b8 ? sa + j : sa + j * 2;
            out[j] = b8 ? ((mem[o % mem.length] << 24) >> 24) / 128 : ((((mem[o % mem.length] << 8) | mem[(o + 1) % mem.length]) << 16) >> 16) / 32768;
          }
          return { data: out, loop: lp && lsa < lea ? lsa : -1 };
        }, rt);
        scsp.ch[i].keyOn(smp, rt, scspVol(i), scspPan(i));
      }
    }

    // ── Mikey (Atari Lynx): 4 canais; cada um é um registrador de deslocamento (LFSR) com realimentação escolhida ──
    // dependendo das realimentações, o padrão repete rápido (vira uma onda com altura) ou demora (vira ruído)
    var mikey = null;
    if (hclk(0xE4)) {
      mikey = { r: new Uint8Array(0x60), ch: [] };
      for (var mk = 0; mk < 4; mk++) { var mpc = new PSGChan(col, 'Canal ' + (mk + 1), 'Mikey', REC); mchan(mpc.id, mpc.chip, mpc.label, 'psg'); mikey.ch.push(mpc); chans.push(mpc); }
    }
    var mikeyCache = {};
    function mikeyPattern(taps, shift, integ) {   // simula o LFSR até repetir; devolve o ciclo em níveis de 0 a 1 (ou null se for longo = ruído)
      var key = taps + ':' + shift + ':' + integ;
      if (key in mikeyCache) return mikeyCache[key];
      var seen = {}, sr = shift & 0xFFF, seq = [], res = null;
      for (var i = 0; i < 4200; i++) {
        if (seen[sr] != null) { var cyc = seq.slice(seen[sr]); res = cyc.length <= 256 ? cyc : null; break; }
        seen[sr] = i;
        var x = taps & sr, par = 0; while (x) { par ^= x & 1; x >>= 1; }
        sr = ((sr << 1) & 0xFFE) | (par ^ 1); seq.push(sr & 1);
      }
      if (res && integ) { // modo integrador: cada bit sobe ou desce o nível (vira triângulo/serra)
        var acc = 0, lv = [];
        for (var r2 = 0; r2 < 2; r2++) for (var j = 0; j < res.length; j++) { acc = Math.max(-1, Math.min(1, acc + (res[j] ? 0.25 : -0.25))); if (r2) lv.push((acc + 1) / 2); }
        res = lv;
      }
      return (mikeyCache[key] = res);
    }
    function mikeyWrite(a, d) {
      if (a >= 0x60) return;
      var old = mikey.r[a]; mikey.r[a] = d;
      if (a >= 0x20 && a < 0x40 && (a & 7) === 5 && (d & 8) && !(old & 8)) mikey.ch[(a >> 3) & 3].trig = true;
    }
    function mikeyFrame() {
      for (var c = 0; c < 4; c++) {
        var o = 0x20 + c * 8, R = mikey.r, pc = mikey.ch[c];
        var vol = Math.abs((R[o] << 24) >> 24), ctl = R[o + 5], fb = R[o + 1], other = R[o + 7];
        var taps = (fb & 0x3F) | ((fb & 0xC0) << 4) | (ctl & 0x80), shift = R[o + 3] | ((other & 0xF0) << 4);
        var clk = ctl & 7, rate = clk === 7 ? 0 : 1000000 / Math.pow(2, clk) / (R[o + 4] + 1);
        pc.vol = (ctl & 8) && rate ? vol / 127 : 0;
        var pat = mikeyPattern(taps, shift || 1, (ctl & 0x20) ? 1 : 0);
        // para o Furnace (Lynx): realimentação no formato do macro de duty (bits 0-5, 7, 10, 11 + integrador) e o valor inicial do LFSR
        var mk = { duty: (taps & 0x3F) | (((taps >> 7) & 1) << 6) | (((taps >> 10) & 1) << 7) | (((taps >> 11) & 1) << 8) | ((ctl & 0x20) ? 0x200 : 0), lfsr: (shift || 1) & 0xFFF, plen: pat ? pat.length : 0 };
        if (pat && pat.length >= 2) {
          pc.freq = rate / pat.length;
          var tbl = []; for (var i = 0; i < 32; i++) tbl.push(Math.round(pat[Math.floor(i * pat.length / 32)] * 15));
          pc.wave = { k: 'wave', ck: 'mikey', tbl: tbl, duty: null, mk: mk };
        } else { pc.freq = 0; pc.wave = { k: 'noise', ck: 'mikey', nmode: 'white', nrate: Math.min(15, Math.round(Math.log2(rate + 1))), tf: rate, mk: mk }; }
      }
    }

    // fluxos (streams) do VGM para chips de sample que não são o DAC do YM2612
    var strm = {}, strmF = {};
    function streamHit(sid, blk, len, freq, pNext) {
      var chipT = streamChip[sid];
      if (chipT === 0x17 && oki58) { // OKIM6258
        // RG: a taxa (0x92) pode vir logo depois do disparo, no mesmo instante (o Furnace grava assim): olha adiante
        if (pNext != null) { var pq = pNext; while (pq < b.length) { var cq = b[pq]; if (cq === 0x61 || cq === 0x62 || cq === 0x63 || cq === 0x66 || (cq >= 0x70 && cq <= 0x8F)) break; if (cq === 0x92 && b[pq + 1] === sid) { freq = u32(b, pq + 2); break; } pq += cmdLen(b, pq); } }
        var key = 'b' + blk.id + ':' + blk.off + ':' + len, r58 = freq ? freq * 2 : oki58Rate();
        var s = pcmSample('OKIM6258', key, function () { return okiDecode(blk.data, blk.off, Math.min(blk.data.length, blk.off + len), true); }, r58);
        oki58Fx(r58);
        oki58.ch[0].keyOn(s, r58, 1, oki58.panV);
      } else if (chipT === 0x21 && ws) { // WonderSwan: voz de PCM de 8 bits mandada em fluxo
        if (!ws.pcm) ws.pcm = pcmChanSet('WonderSwan', 1, 'PCM')[0];
        var fr = freq || 24000;
        var s2 = pcmSample('WonderSwan', 'b' + blk.id + ':' + blk.off + ':' + len, function () {
          var out = new Float32Array(len); for (var i = 0; i < len; i++) out[i] = (blk.data[blk.off + i] - 128) / 128; return { data: out, loop: -1 };
        }, fr);
        ws.pcm.keyOn(s2, fr, 1);
      }
    }

    // ── percorre os comandos ──
    var UNSUP = {};
    // RG: VGM do Furnace grava o tique da música no campo "rate" (0x24); os macros do Furnace andam por tique, então o
    // envelope do PSG e as mudanças do FM são lidos nesse tique (antes sempre 60/s: a 120 e 250 Hz o retrigger, o
    // vibrato e os cortes rápidos se perdiam; ida e volta do Mega Drive). VGM comum (0, 50 ou 60) continua a 60/s
    var rate0 = ver >= 0x101 ? u32(b, 0x24) : 0;
    FRAME = rate0 > 60 && rate0 <= 300 && !(opts && opts.frame60) ? 44100 / rate0 : 735;   // até 300 Hz (IMF do DOS a 560/700 Hz fica em 60)
    // RG: VGM gravado numa grade própria (os do PC-98 vêm a 100/s): todas as escritas caem em múltiplos de 1/100 s e o
    // tique de 1/60 misturava as notas do SSG (na grade de 60) com as do FM (na de 100): nenhuma taxa encaixava e as notas
    // saíam até 18 ms fora. Lê na grade do arquivo (o conversor usa a mesma)
    var GRIDO = FRAME === 735 && !(opts && opts.frame60) && !(typeof self !== 'undefined' && self.RG_NOGRID) ? (clk.nes && nesGrid(b, hdrLen, opts && opts.nesHz)) || writeGrid(b, hdrLen) : null, h60 = false;
    if (!GRIDO && FRAME === 735 && !(opts && opts.frame60) && clk.ym2612 && !clk.nes && !(typeof self !== 'undefined' && self.RG_NOGRID)) { GRIDO = mdGrid(b, hdrLen); if (GRIDO && GRIDO.h60) { h60 = true; GRIDO = null; } }
    var GRID = GRIDO ? GRIDO.F : 0;
    if (GRID) FRAME = GRID;
    // RG: fase do tique do jogo. O driver escreve tudo de um tique em rajada, mas a rajada nem sempre começa na fronteira
    // de 1/60 s do VGM: no Sonic 1 ela começa 0,6 ms antes, e a fronteira cortava o tique ao meio (o volume do 2º quadro do
    // chimbal caía no 1º e a nota acabava um quadro antes). Mede onde as escritas se juntam e põe a fronteira logo antes
    var PH = (opts && opts.noPhase) || (typeof self !== 'undefined' && self.RG_NOPHASE) ? 0 : tickPhase(b, hdrLen, FRAME);
    if (GRIDO && GRIDO.ph != null) { var phx = ((GRIDO.ph % FRAME) + FRAME) % FRAME; if (phx > FRAME / 2) phx -= FRAME; PH = Math.round(phx - 4); }   // tique próprio: a fronteira um pouco antes da rajada seguinte (o 1º quadro fica com a 1ª rajada)
    var p = hdrLen, t = 0, nextFrame = Math.floor(FRAME) + PH, frameK = 1, end = b.length, guard = 0;
    var dacSeek = null, dacPtr = null, dacLast = -1e9, dacSeen = false, streamChip = {};
    var PCM = opts && opts.pcm ? { bank: [], blocks: [], ids: {}, streamFreq: {}, streamBank: {} } : null;
    // PWM do 32X: o som sai como um fluxo de valores (como o DAC); vira 8 bits centrado em 128 para recortar igual
    var PW = PCM && hclk(0x70) ? { v: new Uint8Array(1 << 16), t: new Float64Array(1 << 16), n: 0, seeks: [], cyc: 0, L: 0, R: 0 } : null;
    function pwmWrite(r, v) {
      if (r === 1) { PW.cyc = v; return; }
      if (r === 2) { PW.L = v; return; }
      if (r === 3) PW.R = v; else if (r === 4) PW.L = PW.R = v; else return;
      var cy = PW.cyc || 0x5C3, x = Math.max(0, Math.min(255, Math.round((PW.L + PW.R) / 2 * 256 / cy)));
      if (PW.n === PW.v.length) { var nv = new Uint8Array(PW.n * 2); nv.set(PW.v); PW.v = nv; var nt = new Float64Array(PW.n * 2); nt.set(PW.t); PW.t = nt; }
      PW.v[PW.n] = x; PW.t[PW.n] = t; PW.n++;
    }
    var pcmLen = 0, dacCur = null; // sample que o DAC está tocando agora (via 0x8n)
    // fluxo completo do DAC (valor + tempo de cada escrita), para recortar em samples exatos
    var DS = PCM ? { v: new Uint8Array(1 << 16), t: new Float64Array(1 << 16), n: 0, seeks: [], ptr: 0, st: null } : null;
    function dsPush(tt, v) {
      if (DS.n === DS.v.length) {
        var nv = new Uint8Array(DS.n * 2); nv.set(DS.v); DS.v = nv;
        var nt = new Float64Array(DS.n * 2); nt.set(DS.t); DS.t = nt;
      }
      DS.v[DS.n] = v; DS.t[DS.n] = tt; DS.n++;
    }
    function dacDesliza(D) {
      var a = 0, si = 0, sk = D.seeks || [];
      while (si < sk.length && sk[si] <= D.t[0]) si++;
      for (var i = 1; i <= D.n; i++) {
        var corta = i === D.n || D.t[i] - D.t[i - 1] > 220 || (si < sk.length && sk[si] <= D.t[i]); if (!corta) continue;
        while (si < sk.length && i < D.n && sk[si] <= D.t[i]) si++;
        var n = i - 1 - a, d = D.t[i - 1] - D.t[a];
        if (d > 44100 && n > 1000) for (var k = a; k < i; k += 64) if (Math.abs(D.t[k] - D.t[a] - d * (k - a) / n) > 882) return true;   // 20 ms
        a = i;
      }
      return false;
    }
    function dacBlocos(D, F, ph) {
      var hz = 22050, regs = [], a = 0, tot = 0, hits = [], list = [];
      // (o FM 6 que soa no intervalo entre duas batidas também separa os trechos: um bloco por cima calaria a nota)
      var v6 = D.fm6 || [], i6 = 0, fm9 = false, fmA = false;
      function fmNoMeio(a, z) { while (i6 < v6.length && v6[i6] < a) i6++; return i6 < v6.length && v6[i6] <= z; }
      for (var i = 1; i <= D.n; i++) {
        var gp0 = i === D.n ? 1e9 : D.t[i] - D.t[i - 1]; if (gp0 <= 400) continue;
        fm9 = i < D.n && fmNoMeio(D.t[i - 1], D.t[i]); if (gp0 <= 2205 && !fm9) continue;
        if (i - a > 40) { regs.push([a, i, fmA]); tot += D.t[i - 1] - D.t[a]; fmA = false; }
        a = i; fmA = fmA || fm9;
      }
      var tq = Math.max(1, Math.ceil(Math.max(22050, tot / 170) / F));   // tamanho do bloco em tiques
      // no máximo 200 blocos: trechos curtos também gastam um; pausas menores se juntam ao trecho antes
      function conta() { return regs.reduce(function (s, r) { return s + Math.ceil((D.t[r[1] - 1] - D.t[r[0]] + F) / (tq * F)); }, 0); }
      while (conta() > 200) {
        var mg = 1, me = 1e18;   // (juntar por cima de uma nota do FM 6 só em último caso)
        for (var g = 1; g < regs.length; g++) { var gp = D.t[regs[g][0]] - D.t[regs[g - 1][1] - 1] + (regs[g][2] ? 1e12 : 0); if (gp < me) { me = gp; mg = g; } }
        if (regs.length > (me < 1e12 ? 120 : 190)) { regs[mg - 1][1] = regs[mg][1]; regs.splice(mg, 1); }
        else tq = Math.ceil(tq * 1.1) + 1;
      }
      regs.forEach(function (r) {
        var k0 = Math.floor((D.t[r[0]] - ph) / F), fim = D.t[r[1] - 1] + 6, j = r[0];
        for (var t0 = k0 * F + ph, resto = false; t0 < fim && !resto; t0 += tq * F) {
          resto = fim - (t0 + tq * F) < F * 0.9;   // (sobra de menos de um tique fica neste bloco: um disparo só para ela calava a nota do FM 6 que volta ali; Alien 3, Stage Five)
          var t1 = resto ? fim : Math.min(fim, t0 + tq * F + 220), n = Math.max(8, Math.floor((t1 - t0) / 44100 * hz)), o = new Uint8Array(n), q = j, v = 128;
          while (q > r[0] && D.t[q] > t0) q--;
          for (var s = 0; s < n; s++) { var ts = t0 + s * 44100 / hz; while (q < r[1] && D.t[q] <= ts) { v = D.v[q]; q++; } o[s] = v; }
          j = Math.max(r[0], q - 1); while (j > r[0] && D.t[j] > t0 + tq * F) j--;
          var id = 'b' + list.length; list.push({ id: id, data: o, uses: 1, rate: hz }); hits.push({ t: Math.max(0, Math.round(t0 + 6)), id: id });
        }
      });
      return { hits: hits, list: list, bySeek: false, blocos: true };
    }
    function dsBank() { // banco de dados PCM até agora (em pedaços)
      return PCM.bank;
    }
    function bankByte(off) {
      var o = off;
      for (var k = 0; k < PCM.bank.length; k++) { var x = PCM.bank[k]; if (o < x.length) return x[o]; o -= x.length; }
      return 128;
    }
    // stream do VGM (0x93/0x95): gera as escritas até 'ate' (ou até o fim do bloco)
    function dsFlushStream(ate) {
      var S = DS.st; if (!S) return;
      var step = 44100 / S.f;
      while (S.i < S.len) {
        var tt = S.t0 + S.i * step;
        if (tt >= ate) return;
        if (fm.ym2612 && fm.ym2612.dac) dsPush(tt, bankByte(S.off + S.i));
        S.i++;
      }
      DS.st = null;
    }
    function dacEnd(seguida) {   // seguida: outra batida começa logo em seguida (ela corta esta; um OFF no mesmo quadro a mataria)
      if (!PCM || !dacCur) return;
      var c = dacCur; dacCur = null;
      // batida de menos de 8 bytes não soa (o Sonic 1 escreve 1 byte no seek e só toca na nota seguinte): sai dos eventos
      // (e a escrita de uma vez só, sem tempo entre os bytes, como o Sonic 2 faz no começo da música: não soa)
      if (c.n < 8 || c.t1 - c.t0 < 44) { if (c.ev && REC) { var ix = REC.lastIndexOf(c.ev); if (ix >= 0) REC.splice(ix, 1); if (dacHit.last === c.id) { dacHit.last = null; dacLast = -1e9; } } return; }
      var info = PCM.ids[c.id] || (PCM.ids[c.id] = { start: c.start, len: 0, rates: [] });
      if (c.n > info.len) info.len = c.n;
      if (c.t1 > c.t0) info.rates.push((c.n - 1) * 44100 / (c.t1 - c.t0));
      // RG: cada disparo com a taxa em que tocou (o driver do Sonic toca o mesmo bumbo a 14,7 e a 7,9 kHz: é a altura) e
      // OFF onde o jogo parou de escrever (antes: uma taxa só por sample e o sample tocava até o fim)
      if (c.ev && REC && c.t1 > c.t0 && c.n >= 8) {
        var rt = (c.n - 1) * 44100 / (c.t1 - c.t0); c.ev.rate = rt;
        if (!seguida) { REC.push({ c: 'YM2612 · DAC', t: c.t1 + 44100 / rt, k: 'off', dacEnd: true }); pcmOutOfOrder = true; }
      }
    }
    // RG: disparo por stream (0x93/0x95) traz a taxa (a altura da nota) e o loop; 0x94 com o sample ainda soando = OFF
    var dacLoopIds = {}, dacAct = null;
    function dacHit(id, rate, loop, len) {
      if (!REC || !fm.ym2612 || !fm.ym2612.dac) return;
      if (t - dacLast < 300 && id === dacHit.last) return;
      dacLast = t; dacHit.last = id;
      if (!dacSeen) { dacSeen = true; mchan('YM2612 · DAC', 'YM2612', 'DAC (samples)', 'dac'); }
      if (loop) dacLoopIds[id] = true;
      dacAct = rate ? { t0: t, end: loop ? 1e15 : t + (len || 0) * 44100 / rate } : null;
      var hev = rate ? { c: 'YM2612 · DAC', t: t, k: 'hit', id: id, rate: rate, loop: !!loop } : { c: 'YM2612 · DAC', t: t, k: 'hit', id: id };
      REC.push(hev); return hev;
    }
    function dacStop() {
      if (REC && dacAct && t < dacAct.end - 1) REC.push({ c: 'YM2612 · DAC', t: t, k: 'off' });
      dacAct = null;
    }
    var eofOff = u32(b, 4) + 4; if (eofOff > 4 && eofOff < end) end = eofOff;
    function advance(n) {
      if (rf) rfCapAdv(rf, n); if (rf2) rfCapAdv(rf2, n);
      t += n;
      while (t >= nextFrame) {
        col.pft = col.ft; col.ft = nextFrame;
        // fronteira = floor(k × quadro): com quadro fracionário (120 Hz = 367,5 amostras) o tique gravado arredondado
        // nunca cai antes dela (antes duas escritas seguidas às vezes caíam no mesmo quadro e uma se perdia)
        nextFrame = Math.floor(++frameK * FRAME) + PH;
        if (REC) for (var fk in fm) if (fm[fk].mcur.length || fm[fk].mext) fmFrame(fm[fk]);
        if (REC) for (var ok in opl) if (opl[ok].mcur.length) oplFrame(opl[ok]);
        if (nes) nesFrame();
        if (fds) fdsFrame();
        if (gb) gbFrame();
        if (huc) hucFrame();
        if (scc) sccFrame();
        if (mikey) mikeyFrame();
        if (ws) wsFrame();
        if (saa) saaFrame();
        if (pokey) pokeyFrame();
        for (var rgi = 0; rgi < rgcLista.length; rgi++) rgcFrame(rgcLista[rgi]);
        if (x1) x1Frame();
        if (vsu) vsuFrame();
        if (vrc6) vrc6Frame();
        if (sdsp) sdspFrame();
        sids.forEach(sidFrame);
        PSX1.frame(); if (PSX2) PSX2.frame();
        if (scsps) satFrame();
        if (aicas) aicaFrame();
        if (ndss) ndsFrame();
        if (paus) pauFrame();
        if (n163) n163Frame();
        for (var a = 0; a < ays.length; a++) ayFrame(ays[a]);
        for (var c = 0; c < chans.length; c++) chans[c].frame();
        if (++guard > 60 * 60 * 15 && t > 44100 * 60 * 15) throw 'longo';   // 15 min (em tempo: o quadro pode ser menor que 1/60 s)
      }
    }
    try {
      while (p < end) {
        var c = b[p];
        if (c === 0x66) break;
        if (c === 0x51) {
          seenOPLL = true;
          if (!opl.ym2413 && clk.ym2413) { var isV7 = !!(u32(b, 0x10) & 0x80000000); opl.ym2413 = new OPLChip('opll', isV7 ? 'VRC7' : 'YM2413', clk.ym2413, isV7 ? 6 : 9); opl.ym2413.vrc7 = isV7; }
          if (opl.ym2413) oplWrite(opl.ym2413, 0, b[p + 1], b[p + 2]);
          p += 3; continue;
        }
        if (c === 0x5A) { if (opl.ym3812) oplWrite(opl.ym3812, 0, b[p + 1], b[p + 2]); p += 3; continue; }
        if (c === 0xAA) { if (opl.ym3812b) oplWrite(opl.ym3812b, 0, b[p + 1], b[p + 2]); p += 3; continue; }
        if (c === 0x5B) { if (opl.ym3526) oplWrite(opl.ym3526, 0, b[p + 1], b[p + 2]); p += 3; continue; }
        if (c === 0x5C) { if (y89b && b[p + 1] >= 0x07 && b[p + 1] <= 0x12) y89b.write(b[p + 1] - 0x07, b[p + 1] === 0x08 ? (b[p + 2] & 0x0F) | 0x80 : b[p + 2]); if (opl.y8950) oplWrite(opl.y8950, 0, b[p + 1], b[p + 2]); p += 3; continue; }
        if (c === 0x5E || c === 0x5F) { if (opl.ymf262) oplWrite(opl.ymf262, c - 0x5E, b[p + 1], b[p + 2]); p += 3; continue; }
        if (c === 0x50) { if (sn) snWrite(b[p + 1], sn); p += 2; continue; }
        if (c === 0x30) { if (sn2) snWrite(b[p + 1], sn2); p += 2; continue; }
        if (c === 0xA2 || c === 0xA3) { if (fm.ym2612b) opnWrite(fm.ym2612b, c - 0xA2, b[p + 1], b[p + 2]); p += 3; continue; }
        if (c === 0xA4) { if (fm.ym2151b) opmWrite(fm.ym2151b, b[p + 1], b[p + 2]); p += 3; continue; }
        if (c === 0xA5) { aa = b[p + 1]; if (fm.ym2203b && aa >= 0x10) opnWrite(fm.ym2203b, 0, aa, b[p + 2]); p += 3; continue; }
        if (c === 0xB7) { aa = b[p + 1]; if (oki58 && !(aa & 0x80)) oki58Write(aa & 0x7F, b[p + 2]); p += 3; continue; }
        if (c === 0xB8) { aa = b[p + 1]; if (oki && !(aa & 0x80)) okiWrite(aa & 0x7F, b[p + 2]); p += 3; continue; }
        if (c === 0xC0) { if (spcm && !(b[p + 2] & 0x80)) spcmWrite(b[p + 1] | (b[p + 2] << 8), b[p + 3]); p += 4; continue; }
        if (c === 0xBA) { aa = b[p + 1]; if (k53 && !(aa & 0x80)) k53Write(aa & 0x7F, b[p + 2]); p += 3; continue; }
        if (c === 0xB0) { if (rf && !(b[p + 1] & 0x80)) rfWrite(rf, b[p + 1], b[p + 2]); p += 3; continue; }
        if (c === 0xB1) { if (rf2 && !(b[p + 1] & 0x80)) rfWrite(rf2, b[p + 1], b[p + 2]); p += 3; continue; }
        if (c === 0xC1) { if (rf && !(b[p + 2] & 0x80)) rfMem(rf, rf.bank + ((b[p + 1] | (b[p + 2] << 8)) & 0x0FFF), b[p + 3]); p += 4; continue; }
        if (c === 0xC2) { if (rf2 && !(b[p + 2] & 0x80)) rfMem(rf2, rf2.bank + ((b[p + 1] | (b[p + 2] << 8)) & 0x0FFF), b[p + 3]); p += 4; continue; }
        if (c === 0xD6) { if (es5 && !(b[p + 1] & 0x80)) es5Write(b[p + 1], (b[p + 2] << 8) | b[p + 3]); p += 4; continue; }
        if (c === 0xD5) { if (es3 && !(b[p + 1] & 0x80)) es3Write(b[p + 2], b[p + 3]); p += 4; continue; }
        if (c === 0xB6) { if (upd && !(b[p + 1] & 0x80)) updWrite(b[p + 1], b[p + 2]); p += 3; continue; }
        if (c === 0xC5) { if (scsp && !(b[p + 1] & 0x80)) scspWrite(((b[p + 1] & 0x7F) << 8) | b[p + 2], b[p + 3]); p += 4; continue; }
        if (c === 0x40) { if (mikey) mikeyWrite(b[p + 1], b[p + 2]); p += 3; continue; }
        if (c === 0xD1) { if (opx && !(b[p + 1] & 0x80)) opxWrite(b[p + 1] & 0x7F, b[p + 2], b[p + 3]); p += 4; continue; }
        if (c === 0xBE) { if (es6 && !(b[p + 1] & 0x80)) es6Write(b[p + 1], b[p + 2]); p += 3; continue; }
        if (c === 0xBC) { if (ws && !(b[p + 1] & 0x80)) wsWrite(b[p + 1], b[p + 2]); p += 3; continue; }
        if (c === 0xC6) { if (ws && !(b[p + 1] & 0x80)) ws.ram[((b[p + 1] << 8) | b[p + 2]) & 0x3FFF] = b[p + 3]; p += 4; continue; }
        if (c === 0xBD) { if (saa) saaWrite(b[p + 1], b[p + 2]); p += 3; continue; }
        if (c === 0xFA) { rgcWrite(b[p + 1], b[p + 2], b[p + 3]); p += 5; continue; }   // RG: chips dos formatos do Tracker
        if (c === 0xBB) { if (pokey) pokeyWrite(b[p + 1], b[p + 2]); p += 3; continue; }
        if (c === 0xBF) { if (ga20 && !(b[p + 1] & 0x80)) ga20Write(b[p + 1], b[p + 2]); p += 3; continue; }
        if (c === 0xC8) { if (x1 && !(b[p + 1] & 0x80)) x1Write((b[p + 1] << 8) | b[p + 2], b[p + 3]); p += 4; continue; }
        if (c === 0xD4) { if (c140 && !(b[p + 1] & 0x80)) c140Write((b[p + 1] << 8) | b[p + 2], b[p + 3]); p += 4; continue; }
        if (c === 0xD3) { if (k539 && !(b[p + 1] & 0x80)) k539Write((b[p + 1] << 8) | b[p + 2], b[p + 3]); p += 4; continue; }
        if (c === 0xB5) { if (mpcm && !(b[p + 1] & 0x80)) mpcmWrite(b[p + 1], b[p + 2]); p += 3; continue; }
        if (c === 0xC3) { if (mpcm && !(b[p + 1] & 0x80)) { var mbo = (b[p + 2] | (b[p + 3] << 8)) << 16; if (b[p + 1] & 1) mpcm.bank0 = mbo; if (b[p + 1] & 2) mpcm.bank1 = mbo; } p += 4; continue; }
        if (c === 0xB2) { if (PW && !(b[p + 1] & 0x80)) pwmWrite(b[p + 1] >> 4, ((b[p + 1] & 15) << 8) | b[p + 2]); p += 3; continue; }
        if (c === 0xD2) { if (scc && !(b[p + 1] & 0x80)) sccWrite(b[p + 1] & 0x7F, b[p + 2], b[p + 3]); p += 4; continue; }
        if (c === 0xD9) { sdspWrite(b[p + 2], b[p + 3]); p += 4; continue; }                                   // S-DSP do SNES (comando próprio, vindo de SPC)
        if (c === 0xF0) { sdspKon(b[p + 1] & 7, b[p + 2] | (b[p + 3] << 8)); p += 5; continue; }
        if (c === 0xF1) { if (sdsp && sdsp.on[b[p + 1] & 7] && t - (sdsp.kt ? sdsp.kt[b[p + 1] & 7] : -1e9) >= 0.003 * 44100) sdspSwap(b[p + 1] & 7, b[p + 2] | (b[p + 3] << 8)); p += 5; continue; }   // S-DSP: troca de sample sem KEY ON              // S-DSP: voz liga com o sample n
        if (c === 0xD7) { if (!vrc6) vrc6Init(); vrc6Write(b[p + 2], b[p + 3]); p += 4; continue; }      // VRC6 (comando próprio, vindo de NSF)
        if (c === 0xD8) { if (!n163) n163Init(); n163.ram[b[p + 2] & 127] = b[p + 3]; p += 4; continue; }
        if (c === 0xEC) { satWrite(b[p + 1] | (b[p + 2] << 8), b[p + 3] | (b[p + 4] << 8)); p += 5; continue; }   // SCSP do Saturn (vindo de SSF)
        if (c === 0xED) { satKon(b[p + 1], b[p + 2] | (b[p + 3] << 8)); p += 5; continue; }
        if (c === 0xEE) { satKoff(b[p + 1]); p += 5; continue; }
        if (c === 0xF4) { aicaWrite(b[p + 1] | (b[p + 2] << 8), b[p + 3] | (b[p + 4] << 8)); p += 5; continue; }   // AICA do Dreamcast (vindo de DSF)
        if (c === 0xF5) { aicaKon(b[p + 1], b[p + 2] | (b[p + 3] << 8)); p += 5; continue; }
        if (c === 0xF6) { aicaKoff(b[p + 1]); p += 5; continue; }
        if (c === 0xE2) { PSX1.write(b[p + 1] | (b[p + 2] << 8), b[p + 3] | (b[p + 4] << 8)); p += 5; continue; }     // SPU do PlayStation (vindo de PSF)
        if (c === 0xE3) { PSX1.kon(b[p + 1], b[p + 2] | (b[p + 3] << 8)); p += 5; continue; }
        if (c === 0xF2) { if (PSX2) PSX2.write(b[p + 1] | (b[p + 2] << 8), b[p + 3] | (b[p + 4] << 8)); p += 5; continue; }   // PS2: núcleo 1 do SPU2 (vindo de PSF2)
        if (c === 0xF3) { if (PSX2) PSX2.kon(b[p + 1], b[p + 2] | (b[p + 3] << 8)); p += 5; continue; }
        if (c === 0xE4) { ndsWrite(b[p + 1], b[p + 2], b[p + 3] | (b[p + 4] << 8)); p += 5; continue; }        // SPU do Nintendo DS (vindo de 2SF)
        if (c === 0xE6) { NDS_K.p = (b[p + 1] | (b[p + 2] << 8) | (b[p + 3] << 16) | (b[p + 4] << 24)) >>> 0; p += 5; continue; }
        if (c === 0xE7) { NDS_K.ls = b[p + 1] | (b[p + 2] << 8); p += 5; continue; }
        if (c === 0xE8) { NDS_K.ln = (b[p + 1] | (b[p + 2] << 8) | (b[p + 3] << 16)) >>> 0; p += 5; continue; }
        if (c === 0xE9) { NDS_K.tm = b[p + 1] | (b[p + 2] << 8); p += 5; continue; }
        if (c === 0xE5) { ndsKon(b[p + 1], b[p + 2] | (b[p + 3] << 8)); p += 5; continue; }
        if (c === 0xEA) { GBA_V = (b[p + 1] | (b[p + 2] << 8) | (b[p + 3] << 16) | (b[p + 4] << 24)) >>> 0; p += 5; continue; }   // GBA: driver MP2K (vindo de GSF)
        if (c === 0xEF) { pauCmd(b[p + 1], b[p + 2], b[p + 3] | (b[p + 4] << 8)); p += 5; continue; }   // Paula do Amiga (rg-raros.wasm)
        if (c === 0xEB) { gbaCmd(b[p + 1], b[p + 2], b[p + 3] | (b[p + 4] << 8)); p += 5; continue; }
        if (c === 0xDA) { sidWrite(b[p + 1], b[p + 2], b[p + 3]); p += 4; continue; }                                    // SID do C64 (comando próprio, vindo de .sid) // N163 (comando próprio, vindo de NSF)
        if (c === 0xC7) { if (vsu && !(b[p + 1] & 0x80)) vsuWrite((b[p + 1] << 8) | b[p + 2], b[p + 3]); p += 4; continue; }
        if (c === 0x5D) { if (ymz) ymzWrite(b[p + 1], b[p + 2]); p += 3; continue; }
        if (c === 0xD0) { var op4 = b[p + 1] & 0x7F; if (opl4 && !(b[p + 1] & 0x80)) { if (op4 < 2) oplWrite(opl.ymf278b, op4, b[p + 2], b[p + 3]); else if (op4 === 2) opl4Write(b[p + 2], b[p + 3]); } p += 4; continue; }
        if (c === 0xC4) { if (qs) qsWrite(b[p + 3], (b[p + 1] << 8) | b[p + 2]); p += 4; continue; }
        if (c === 0xE1) { if (c352) c352Write((b[p + 1] << 8) | b[p + 2], (b[p + 3] << 8) | b[p + 4]); p += 5; continue; }
        if (c === 0xB9) { aa = b[p + 1]; if (huc && !(aa & 0x80)) hucWrite(aa & 0x7F, b[p + 2]); p += 3; continue; }
        if (c === 0x52 || c === 0x53) {
          if (fm.ym2612) opnWrite(fm.ym2612, c - 0x52, b[p + 1], b[p + 2]);
          // RG: DAC desligado (2B) encerra a batida que tocava: o som para ali (Bubble and Squeak corta o bumbo assim)
          if (c === 0x52 && b[p + 1] === 0x2B && !(b[p + 2] & 0x80) && dacCur) dacEnd();
          // DAC religado com a batida ainda tocando: candidato a nota nova sem seek (o VGM otimizado tira o E0 quando o
          // ponteiro já está no lugar; o Sonic 1 toca o bumbo a 7,9 kHz e segue no sample seguinte a 23 kHz). Só vira batida
          // nova se a taxa mudar depois (abaixo, nas escritas)
          if (c === 0x52 && b[p + 1] === 0x2B && (b[p + 2] & 0x80) && dacCur && dacCur.n >= 32) dacCur.cand = { n: dacCur.n, t1: dacCur.t1, ptr: dacPtr, tw: -1 };
          p += 3; continue;
        }
        if (c === 0x54) { if (fm.ym2151) opmWrite(fm.ym2151, b[p + 1], b[p + 2]); p += 3; continue; }
        if (c === 0x55) { var aa = b[p + 1]; if (fm.ym2203) { if (aa < 0x10) { ssg.ym2203.r[aa] = b[p + 2]; if (aa === 13) ssg.ym2203.envW = (ssg.ym2203.envW || 0) + 1; } else opnWrite(fm.ym2203, 0, aa, b[p + 2]); } p += 3; continue; }
        if (c === 0x56 || c === 0x57) { aa = b[p + 1]; if (fm.ym2608) { if (c === 0x57 && aa < 0x10) y08b.write(aa, b[p + 2]); else if (c === 0x56 && aa === 0x10) y08Rhythm(b[p + 2]); if (c === 0x56 && aa < 0x10) { ssg.ym2608.r[aa] = b[p + 2]; if (aa === 13) ssg.ym2608.envW = (ssg.ym2608.envW || 0) + 1; } else if (aa >= 0x20 || c === 0x56) opnWrite(fm.ym2608, c - 0x56, aa, b[p + 2]); } p += 3; continue; }
        if (c === 0x58 || c === 0x59) { aa = b[p + 1]; if (fm.ym2610) { if (c === 0x58 && aa >= 0x10 && aa < 0x20) y10b.write(aa - 0x10, b[p + 2]); else if (c === 0x59 && aa < 0x30) y10aWrite(aa, b[p + 2]); if (c === 0x58 && aa < 0x10) { ssg.ym2610.r[aa] = b[p + 2]; if (aa === 13) ssg.ym2610.envW = (ssg.ym2610.envW || 0) + 1; } else if (aa >= 0x20) opnWrite(fm.ym2610, c - 0x58, aa, b[p + 2]); } p += 3; continue; }
        if (c === 0xA0) { aa = b[p + 1]; if (aa & 0x80) { if (ay2) ayW(ay2, aa, b[p + 2]); } else if (ay) ayW(ay, aa, b[p + 2]); p += 3; continue; }
        if (c === 0xB3) { aa = b[p + 1]; if (gb && !(aa & 0x80)) gbWrite(aa & 0x7F, b[p + 2]); p += 3; continue; }
        if (c === 0xB4) { aa = b[p + 1]; if (nes && aa === 0x15 && (b[p + 2] & 0x10)) nesBlocoDepois(b, p + 3); if (nes && !(aa & 0x80)) nesWrite(aa & 0x7F, b[p + 2]); p += 3; continue; }
        if (c === 0x61) { advance(b[p + 1] | (b[p + 2] << 8)); p += 3; continue; }
        if (c === 0x62) { advance(735); p++; continue; }
        if (c === 0x63) { advance(882); p++; continue; }
        if (c >= 0x70 && c <= 0x7F) { advance((c & 15) + 1); p++; continue; }
        if (c >= 0x80 && c <= 0x8F) {
          // RG: sem seek, o driver pode seguir para o sample seguinte do banco (Bubble and Squeak guarda bumbo e caixa juntos e
          // só religa o DAC): escrita depois de uma pausa (DAC religado ou mais de 10 ms sem escrever) é uma batida nova, daqui
          // (se a batida anterior foi só um ou dois bytes antes da pausa, como o Sonic 1 faz ao preparar o sample, ela é esta mesma)
          if (dacSeek === null && dacPtr !== null && fm.ym2612 && fm.ym2612.dac && (!dacCur || t - dacCur.t1 > 441)) dacSeek = dacCur && dacCur.n < 8 ? dacCur.start : dacPtr;
          if (dacSeek !== null) {
            var hev0 = dacHit('o' + dacSeek);
            if (PCM && fm.ym2612 && fm.ym2612.dac) {
              // depois de uma pausa o som parou onde as escritas pararam: OFF lá (Sonic 2: o bumbo e a caixa ficam juntos no
              // banco; sem o OFF o bumbo seguia tocando a caixa na pausa e soava uma batida a mais)
              dacEnd(!(dacCur && t - dacCur.t1 > 441));
              dacCur = { id: 'o' + dacSeek, start: dacSeek, n: 0, t0: t, t1: t, ev: hev0 }; }
            dacPtr = dacSeek; dacSeek = null;
          }
          if (dacCur) { dacCur.n++; dacCur.t1 = t; }
          if (dacCur && dacCur.cand) {
            var cd = dacCur.cand;
            if (cd.tw < 0) cd.tw = t;
            if (dacCur.n - cd.n >= 48) {
              dacCur.cand = null;
              var rB = cd.t1 > dacCur.t0 ? (cd.n - 1) * 44100 / (cd.t1 - dacCur.t0) : 0, rA = t > cd.tw ? (dacCur.n - cd.n - 1) * 44100 / (t - cd.tw) : 0;
              if (rB > 0 && rA > 0 && Math.abs(rA / rB - 1) > 0.1) {
                var nTot = dacCur.n, tNow = t;
                dacCur.n = cd.n; dacCur.t1 = cd.t1; dacEnd(true);
                t = cd.tw; var hev1 = dacHit('o' + cd.ptr); t = tNow; pcmOutOfOrder = true;
                dacCur = { id: 'o' + cd.ptr, start: cd.ptr, n: nTot - cd.n, t0: cd.tw, t1: tNow, ev: hev1 };
              }
            }
          }
          if (dacPtr !== null) dacPtr++;
          if (DS && fm.ym2612 && fm.ym2612.dac) dsPush(t, bankByte(DS.ptr));
          if (DS) DS.ptr++;
          advance(c & 15); p++; continue;
        }
        if (c === 0xE0) { dacSeek = u32(b, p + 1); dacEnd(!!dacCur && t - dacCur.t1 < 441); if (DS) { DS.ptr = dacSeek; DS.seeks.push(t); } p += 5; continue; }
        if (c === 0x90) { streamChip[b[p + 1]] = (b[p + 2] & 0x80) ? -1 : b[p + 2]; p += 5; continue; } // bit 7 = 2º chip (lido na 2ª passada)
        if (c === 0x91) { if (PCM) PCM.streamBank[b[p + 1]] = b[p + 2]; strm[b[p + 1]] = b[p + 2]; p += 5; continue; }
        if (c === 0x92) { if (PCM) PCM.streamFreq[b[p + 1]] = u32(b, p + 2); strmF[b[p + 1]] = u32(b, p + 2); if (oki58 && streamChip[b[p + 1]] === 0x17 && oki58.ch[0].on && u32(b, p + 2)) oki58Fx(u32(b, p + 2) * 2); p += 6; continue; }   // (RG: OKIM6258: taxa trocada com o som tocando)
        if (c === 0x95 && streamChip[b[p + 1]] !== 2) {
          var blks = STREAMBLK[strm[b[p + 1]]];
          var bk = blks && blks[b[p + 2] | (b[p + 3] << 8)];
          if (bk) streamHit(b[p + 1], bk, bk.data.length, strmF[b[p + 1]] || 0, p + 5);
          p += 5; continue;
        }
        if (c === 0x93 && streamChip[b[p + 1]] !== 2) {
          var bl2 = STREAMBLK[strm[b[p + 1]]];
          if (bl2 && bl2.length) {
            // o deslocamento é dentro do banco todo (blocos do mesmo tipo em sequência)
            var whole = bl2.whole; if (!whole) { var tot = 0; bl2.forEach(function (x) { tot += x.data.length; }); whole = bl2.whole = { id: 'w', data: new Uint8Array(tot), off: 0 }; var oo = 0; bl2.forEach(function (x) { whole.data.set(x.data, oo); oo += x.data.length; }); }
            var so = u32(b, p + 2), lm = b[p + 6], sl = u32(b, p + 7), fq = strmF[b[p + 1]] || 0;
            var lnb = (lm & 15) === 2 ? Math.round(sl * (fq || 15625) / 1000 / 2) : (lm & 15) === 3 ? whole.data.length - so : sl;
            streamHit(b[p + 1], { id: 'w' + so, data: whole.data, off: so }, Math.max(0, Math.min(lnb, whole.data.length - so)), fq, p + 11);
          }
          p += 11; continue;
        }
        if (c === 0x95) {
          var stid = b[p + 1], bid = b[p + 2] | (b[p + 3] << 8);
          if (streamChip[stid] === 2) {
            dacHit('b' + bid, PCM && PCM.streamFreq[stid], b[p + 4] & 1, PCM && PCM.blocks[bid] ? PCM.blocks[bid].len : 0);
            if (DS && PCM.blocks[bid]) {
              dsFlushStream(t); DS.seeks.push(t);
              DS.st = { t0: t, f: PCM.streamFreq[stid] || 8000, off: PCM.blocks[bid].start, len: PCM.blocks[bid].len, i: 0 };
            }
            if (PCM && !PCM.ids['b' + bid]) PCM.ids['b' + bid] = { block: bid, rates: [PCM.streamFreq[stid] || 0] };
          }
          p += 5; continue;
        }
        if (c === 0x93) {
          if (streamChip[b[p + 1]] === 2) {
            var lm93 = b[p + 6], fr93 = PCM && PCM.streamFreq[b[p + 1]], ln93 = u32(b, p + 7);
            dacHit('s' + u32(b, p + 2), fr93, lm93 & 0x80, (lm93 & 15) === 2 ? ln93 * (fr93 || 8000) / 1000 : (lm93 & 15) === 3 ? 1e9 : ln93);
            if (DS) {
              var sOff = u32(b, p + 2), lm = b[p + 6], sLen = u32(b, p + 7);
              // modo de tamanho: 1 = comandos (bytes), 2 = ms, 3 = até o fim do banco
              var ln = (lm & 15) === 2 ? Math.round(sLen * (PCM.streamFreq[b[p + 1]] || 8000) / 1000) : (lm & 15) === 3 ? 1e9 : sLen;
              dsFlushStream(t); DS.seeks.push(t);
              DS.st = { t0: t, f: PCM.streamFreq[b[p + 1]] || 8000, off: sOff, len: Math.min(ln, Math.max(0, pcmLen - sOff)), i: 0 };
            }
          }
          p += 11; continue;
        }
        if (c === 0x94 && oki58 && streamChip[b[p + 1]] === 0x17) oki58.ch[0].keyOff();   // (RG: OKIM6258: fluxo parado = OFF)
        if (c === 0x94) { if (streamChip[b[p + 1]] === 2 || b[p + 1] === 0xFF) dacStop(); if (DS && DS.st) { dsFlushStream(t); DS.st = null; } p += 2; continue; }
        if (c === 0x67) {
          var bsz = u32(b, p + 3) & 0x7FFFFFFF, btype = b[p + 2];
          if ((u32(b, p + 3) & 0x80000000) && btype >= 0x40) { p += 7 + bsz; continue; } // dados do 2º chip: ficam para a 2ª passada
          if (PCM && btype === 0x00) { PCM.blocks.push({ start: pcmLen, len: bsz }); PCM.bank.push(b.subarray(p + 7, p + 7 + bsz)); pcmLen += bsz; }
          // bloco 0x40: as mesmas amostras com menos bits cada (Mortal Kombat de arcade: 7 bits); antes a percussão ficava muda
          if (PCM && btype === 0x40 && bsz > 10 && b[p + 7] === 0 && b[p + 12] === 8 && b[p + 13] <= 8 && b[p + 14] < 2) {
            var dsc = descompacta(b, p + 7, bsz); PCM.blocks.push({ start: pcmLen, len: dsc.length }); PCM.bank.push(dsc); pcmLen += dsc.length;
          }
          if (btype === 0x90 && bsz > 8) { var esa = u32(b, p + 11); romPut('es' + ((esa >>> 28) & 3), Math.min(u32(b, p + 7), 0x800000), esa & 0x0FFFFFFF, b.subarray(p + 15, p + 7 + bsz)); } // ES5506: 4 bancos
          else if (btype >= 0x80 && btype < 0xC0 && bsz > 8) romPut(btype, u32(b, p + 7), u32(b, p + 11), b.subarray(p + 15, p + 7 + bsz));
          if (btype === 0xC2 && nes && bsz > 2) nesBloco(b, p, bsz);
          if (btype === 0xE0 && bsz > 4) romPut('scsp', 0x80000, u32(b, p + 7), b.subarray(p + 11, p + 7 + bsz));
          if (btype === 0xE1 && es3 && bsz > 4) { var e3a = u32(b, p + 7); es3.ram.set(b.subarray(p + 11, p + 7 + bsz).subarray(0, Math.max(0, 0x20000 - e3a)), e3a & 0x1FFFF); }
          var rfB = btype === 0xC0 ? rf : btype === 0xC1 ? rf2 : null;
          if (rfB && bsz > 2) { var ra = b[p + 7] | (b[p + 8] << 8); for (var ri = 0; ri < bsz - 2; ri++) rfMem(rfB, ra + ri, b[p + 9 + ri]); }
          if (btype < 0x40 && btype !== 0x00) { (STREAMBLK[btype] = STREAMBLK[btype] || []).push({ id: (STREAMBLK[btype] || []).length, data: b.subarray(p + 7, p + 7 + bsz), off: 0 }); }
          p += 7 + bsz; continue;
        }
        if (c === 0x68) {
          // copia um pedaço do banco de dados para a RAM do chip (usado pelo RF5C68 do Sega CD / System 18)
          var ct = b[p + 2], rd = b[p + 3] | (b[p + 4] << 8) | (b[p + 5] << 16), wr = b[p + 6] | (b[p + 7] << 8) | (b[p + 8] << 16), cl = b[p + 9] | (b[p + 10] << 8) | (b[p + 11] << 16);
          if (!cl) cl = 0x1000000;
          var src = STREAMBLK[ct];
          var rfC = ct === 0x01 ? rf : ct === 0x02 ? rf2 : null;
          if (rfC && src) {
            if (!src.whole || src.whole.n !== src.length) { var tot2 = 0; src.forEach(function (x) { tot2 += x.data.length; }); var wd = new Uint8Array(tot2), o2 = 0; src.forEach(function (x) { wd.set(x.data, o2); o2 += x.data.length; }); src.whole = { id: 'w', data: wd, off: 0, n: src.length }; }
            var W2 = src.whole.data;
            for (var ci = 0; ci < cl && rd + ci < W2.length; ci++) rfMem(rfC, wr + ci, W2[rd + ci]);
          }
          p += 12; continue;
        }
        if (UNSUP[c] && unsupported.indexOf(UNSUP[c]) < 0) unsupported.push(UNSUP[c]); // chip que ainda não vira timbre
        if (c >= 0x90 && c <= 0x95) { p += [5, 5, 6, 11, 2, 5][c - 0x90]; continue; }
        if (c >= 0x30 && c <= 0x3F) { p += 2; continue; }
        if (c >= 0x40 && c <= 0x4E) { p += 3; continue; }
        if (c === 0x4F) { p += 2; continue; }
        if (c >= 0x51 && c <= 0x5F) { p += 3; continue; }
        if (c >= 0xA1 && c <= 0xBF) { p += 3; continue; }
        if (c >= 0xC0 && c <= 0xDF) { p += 4; continue; }
        if (c >= 0xE0) { p += 5; continue; }
        p++; // comando desconhecido
      }
    } catch (e) { if (e !== 'longo') throw e; }
    if (DS) dsFlushStream(t + 1);
    try { advance(FRAME); } catch (e2) { if (e2 !== 'longo') throw e2; }
    chans.forEach(function (c) { c.finish(); });
    [rf, rf2].forEach(function (r) { if (r) for (var rc = 0; rc < 8; rc++) rfCapEnd(r, rc); });
    dacEnd();
    if (REC) {
      for (var fk2 in fm) for (var ch2 = 0; ch2 < fm[fk2].nch; ch2++) fmOff(fm[fk2], ch2);
      for (var ok2 in opl) { for (var ch3 = 0; ch3 < opl[ok2].nch + 5; ch3++) oplOff(opl[ok2], ch3); oplRhyEnd(opl[ok2]); }
      if (upd && upd.buf) updFlush();
      if (opx) Object.keys(opx.rec).forEach(function (k) { opxOff(opx.rec[k]); });
      pcmChans.forEach(function (c) { c.keyOff(); });
      oki58Finish();
      if (pcmOutOfOrder || col.ooo) REC.sort(function (x, y) { return x.t - y.t; });
      // canal de sample: se a maioria das notas for bateria, vai para o canal 10 do MIDI
      mchans.forEach(function (m) { if (m.kind !== 'pcm') return; var pc = pcmChans.filter(function (c) { return c.id === m.id; })[0]; m.kind = pc && pc.nDrum > pc.nTone ? 'noise' : 'psg'; });
      chans.forEach(function (c) { if (c.mOn) { REC.push({ c: c.id, t: t, k: 'off' }); c.mOn = false; } });
    }
    // papel (Melodia/Baixo/...) de todos os timbres, inclusive os que não vão para a lista
    col.list.forEach(function (x) {
      x.median = x.notes.length ? x.notes.slice().sort(function (a, b2) { return a - b2; })[x.notes.length >> 1] : 60;
      x.role = roleOf(x);
    });

    // ── organiza: os mais usados primeiro, nomes amigáveis ──
    var list = col.list.filter(function (x) {
      if (x.type === 'psg') return x.count >= 2 || col.list.length < 12;
      return true;
    });
    list.sort(function (a, b2) { return b2.count - a.count; });
    var perChip = {};
    list = list.filter(function (x) { perChip[x.chip] = (perChip[x.chip] || 0) + 1; return perChip[x.chip] <= (x.type === 'fm' || x.type === 'opl' || x.type === 'pcm' ? 40 : 16); });
    var num = {};
    list.forEach(function (x) {
      num[x.chip] = (num[x.chip] || 0) + 1;
      x.n = num[x.chip];
      x.chanList = Object.keys(x.chans).sort(function (a, b2) { return x.chans[b2] - x.chans[a]; });
      delete x.notes; delete x.key;
    });
    var chips = [];
    Object.keys(fm).forEach(function (k) { if (fm[k].used) chips.push(fm[k].chip); });
    Object.keys(opl).forEach(function (k) { if (opl[k].used) chips.push(opl[k].chip); });
    if (sn) chips.push('SN76489'); if (sn2) chips.push('SN76489 #2'); if (nes) chips.push('NES APU'); if (fds && col.list.some(function (tt) { return tt.chip === 'NES FDS'; })) chips.push('NES FDS'); if (gb) chips.push('Game Boy');
    if (huc) chips.push('HuC6280'); if (scc) chips.push(scc.plus ? 'K052539' : 'K051649'); if (vrc6) chips.push('VRC6'); if (n163) chips.push('N163'); if (sdsp) chips.push('S-DSP'); sids.forEach(function (x, q) { chips.push(q ? 'SID #' + (q + 1) : 'SID'); }); if (PSX1.ativo()) chips.push('SPU'); if (PSX2 && PSX2.ativo()) chips.push('SPU #2'); if (scsps) chips.push('SCSP'); if (aicas) chips.push('AICA'); if (ndss) chips.push('NDS'); if (gbas) chips.push('GBA'); if (paus) { if (chips.indexOf(paus.nome) < 0) chips.push(paus.nome); if (paus.nome === 'Paula' && paus.ch.length > 4) chips.push('Paula #2'); } if (vsu) chips.push('VSU'); if (ws) chips.push('WonderSwan'); if (mikey) chips.push('Mikey'); if (opx && Object.keys(opx.rec).length) chips.push('YMF271'); if (opx && Object.keys(opx.pcm).length) chips.push('YMF271'); if (saa) chips.push('SAA1099'); if (pokey) chips.push('Pokey'); rgcLista.forEach(function (o) { chips.push(o.d.nome); }); if (x1) chips.push('X1-010');
    [[oki, 'OKIM6295'], [oki58, 'OKIM6258'], [spcm, 'SegaPCM'], [k53, 'K053260'], [rf, 'RF5C68'], [rf2, 'RF5C164'], [c352, 'C352'], [qs, 'QSound'], [ymz, 'YMZ280B'], [opl4, 'YMF278B'], [ga20, 'GA20'], [x1, 'X1-010'], [c140, c140 && c140.type === 2 ? 'C219' : 'C140'], [k539, 'K054539'], [mpcm, 'MultiPCM'], [es6, 'ES5506'], [es5, 'ES5505'], [es3, 'ES5503'], [upd, 'uPD7759'], [scsp, 'SCSP']].forEach(function (x) {
      if (x[0] && x[0].ch.some(function (c) { return c.seen || c.nDrum || c.nTone; })) chips.push(x[1]);
    }); if (ay) chips.push(ayName); if (ay2) chips.push(ayName + ' #2');
    chips = chips.filter(function (x, i) { return chips.indexOf(x) === i; });
    // chips "raros" só entram se tocaram de fato (cabeçalhos antigos às vezes trazem lixo nesses campos)
    var RARE = ['WonderSwan', 'SAA1099', 'Pokey', 'Mikey', 'K051649', 'K052539', 'VSU', 'X1-010', 'VIC-20', 'TED', 'PET', 'PV-1000', 'DAVE', 'Supervision'];
    chips = chips.filter(function (x) { return RARE.indexOf(x) < 0 || col.list.some(function (tt) { return tt.chip === x; }); });
    var res = { info: info, chips: chips, unsupported: unsupported, timbres: list, seconds: t / 44100 };
    if (snesEcho) res.snesEcho = snesEcho;
    if (PSX1.rev()) res.psxReverb = PSX1.rev();
    // Saturn: programa do DSP (efeitos) do jogo, se algum slot manda som para ele
    if (scsps && scsps.dspUsed) { var dr = []; for (var di2 = 0x380; di2 < 0x600; di2++) dr.push(scsps.r[di2]); var nz = dr.some(function (x) { return x; }); if (nz) res.scspDsp = { regs: dr, rbl: (scsps.r[0x201] >> 7) & 3 }; }
    if (REC) {
      // só canais que tocaram alguma nota
      var used = {}; REC.forEach(function (e) { if (e.k === 'on' || e.k === 'hit') used[e.c] = (used[e.c] || 0) + 1; else if (e.k === 'volta' && !used[e.c]) used[e.c] = 1; });   // ('volta': FM 6 só com notas por baixo do DAC)
      res.midi = { events: REC, chans: mchans.filter(function (m) { return used[m.id]; }).map(function (m) { m.notes = used[m.id]; return m; }) };
    }
    if (PCM) {
      // junta os blocos em um banco só e resolve cada sample (início, tamanho, taxa)
      var bank = new Uint8Array(pcmLen), o = 0;
      PCM.bank.forEach(function (x) { bank.set(x, o); o += x.length; });
      var smp = {};
      Object.keys(PCM.ids).forEach(function (id) {
        var it = PCM.ids[id], st, ln;
        if (it.block != null) { var bl = PCM.blocks[it.block]; if (!bl) return; st = bl.start; ln = bl.len; }
        else { st = it.start; ln = it.len; }
        if (!ln || st >= bank.length) return;
        ln = Math.min(ln, bank.length - st);
        var r = it.rates.filter(function (x) { return x > 1000 && x < 60000; }).sort(function (a, b2) { return a - b2; });
        smp[id] = { data: bank.subarray(st, st + ln), rate: r.length ? Math.round(r[r.length >> 1]) : 8000, loop: !!dacLoopIds[id] };
      });
      res.pcm = smp;
      // drivers que tocam uma batida por seek/stream já dão os samples certos (Object.keys(smp));
      // os que escrevem direto no DAC ou mixam em pedaços curtos são recortados do fluxo
      if (DS && DS.n) {
        var cut = dacSegments(DS);
        res.dacCut = cut; // alternativa (o conversor escolhe a que der menos samples)
        // RG: Langrisser II: o jogo mistura duas vozes digitais por programa e cada pedaço sai diferente: mais de 600 samples,
        // e um módulo só aceita 255 (não abria). Com mais de 200, usa o outro recorte; se também não couber, o fluxo inteiro
        // vai em blocos seguidos, cada um começando num tique
        var idsH = {}, nIds = 0; if (REC) REC.forEach(function (e) { if (e.k === 'hit' && /YM2612/.test(e.c) && !idsH[e.id]) { idsH[e.id] = 1; nIds++; } });
        var porSeek = cut.bySeek && Object.keys(smp).length;
        // (o recorte guarda só os 100 mais usados e troca os outros pelo mais parecido: se passou disso, os blocos são fiéis)
        // sample comprido (a percussão da música inteira num disparo só; Super Monaco GP II) numa taxa que varia: na taxa média
        // ele escorregava mais de 25 ms em relação às notas
        var umSo = !porSeek && cut.list.length <= 2 && DS.n > 20000 && DS.t[DS.n - 1] - DS.t[0] > 44100 * 5;
        if (umSo || (porSeek && dacDesliza(DS))) { cut = dacBlocos(DS, FRAME, PH); res.dacCut = cut; }
        else if (porSeek ? nIds > 200 : cut.cheio) { if (porSeek && !cut.cheio) cut.bySeek = false; else { cut = dacBlocos(DS, FRAME, PH); res.dacCut = cut; } }
        if (!cut.bySeek || !Object.keys(smp).length) { res.dacHits = cut.hits; cut.list.forEach(function (x) { res.pcm[x.id] = x; }); }
      }
      dacTimbres(res);
      pwmTimbres(res);
      res.rateHz = ver >= 0x101 ? u32(b, 0x24) : 0;
      res.envHz = 44100 / FRAME;   // passos por segundo dos envelopes gravados (macros)
      res.hzCerto60 = h60; res.gridHz = GRID ? 44100 / GRID : 0; res.gridPh = GRIDO && GRIDO.ph != null ? (GRIDO.ph / GRID) % 1 : 0; if (GRIDO && GRIDO.corte != null) res.gridPh = GRIDO.corte + 0.5; if (res.gridPh > 0.5) res.gridPh -= 1;
      res.clocks = clk;
      // o sistema de canal 3 estendido do Furnace começa com o modo especial LIGADO: se a música começa no modo normal,
      // desliga no início (senão as primeiras notas do FM 3 tocavam só o operador 1: Comix Zone)
      if (REC) Object.keys(fm).forEach(function (k) {
        var ch3 = fm[k]; if (!ch3.ext3Used) return;
        var id3 = ch3.chip + ' · FM 3', first = null, normal = null;
        for (var ri = 0; ri < REC.length; ri++) {
          var r3 = REC[ri]; if (r3.c !== id3) continue;
          if (r3.k === 'fx' && r3.fx === 0x18) { if (!first) first = r3; }
          else if (r3.k === 'on' && r3.sub == null && !normal) normal = r3;
        }
        // (só se alguma nota do modo normal vem antes do modo especial ligar)
        if (normal && (!first || first.t > normal.t)) REC.unshift({ c: id3, t: 0, k: 'fx', fx: 0x18, v: 0, g: 1 });
      });
      res.ext3 = {};
      ['ym2203', 'ym2612', 'ym2608', 'ym2610'].forEach(function (k) { res.ext3[k] = !!((fm[k] && fm[k].ext3Used) || (fm[k + 'b'] && fm[k + 'b'].ext3Used)); });
      res.spcmClock = spcm ? spcm.clock : 0;
    }
    // samples do DAC do YM2612 (Mega Drive) viram timbres de sample, como os dos outros chips
    function dacTimbres(res) {
      var hits = res.dacHits && res.dacHits.length ? res.dacHits : (REC || []).filter(function (e) { return e.k === 'hit'; });
      segTimbres(res, hits, res.pcm, 'YM2612', 'DAC (samples)');
    }
    // pedaços recortados de um fluxo (DAC do YM2612, PWM do 32X) → timbres de sample
    function segTimbres(res, hits, map, chip, label) {
      var uses = {}; hits.forEach(function (h) { if (map[h.id]) uses[h.id] = (uses[h.id] || 0) + 1; });
      var ids = Object.keys(uses).sort(function (a, b2) { return uses[b2] - uses[a]; }).slice(0, 40);
      var n0 = res.timbres.filter(function (x) { return x.chip === chip; }).length, byId = {};
      ids.forEach(function (id) {
        var sp = map[id], u = sp.data, f = new Float32Array(u.length);
        for (var i = 0; i < u.length; i++) f[i] = (u[i] - 128) / 128;
        var s = storeSmp({ data: f, loop: -1 }, sp.rate || 8000); if (!s) return;
        var drum = s.base == null, ch = {}; ch[label] = uses[id];
        var tb = { type: 'pcm', pcmId: s.id, rate: s.rate, len: s.len, loop: s.loop, base: s.base, drum: s.drum, tune: 0,
          chip: chip, count: uses[id], chans: ch, chanList: [label], lo: drum ? 999 : s.base, hi: drum ? -999 : s.base, median: drum ? 60 : s.base, n: ++n0, dac: id };
        tb.role = drum ? 'Percussão' : roleOf(tb);
        res.timbres.push(tb); byId[id] = tb;
      });
      if (ids.length && res.chips.indexOf(chip) < 0) res.chips.push(chip);
      return byId;
    }
    function pwmTimbres(res) {
      if (!PW || !PW.n) return;
      var cut = dacSegments(PW), map = {};
      cut.list.forEach(function (x) { map[x.id] = x; });
      var byId = segTimbres(res, cut.hits, map, '32X PWM', 'PWM');
      // notas do PWM (para o MIDI e o Furnace): cada batida recortada vira uma nota do sample
      if (res.midi) {
        var id = '32X PWM · PWM', n = 0;
        cut.hits.forEach(function (h) {
          var tb = byId[h.id]; if (!tb) return; n++;
          var ev = { c: id, t: h.t, k: 'on', n: tb.base != null ? tb.base : tb.drum, v: 1, pan: 64, tb: tb };
          if (tb.base == null) ev.noise = { ck: 'drum', d: tb.drum };
          res.midi.events.push(ev);
        });
        if (n) { res.midi.events.sort(function (a, b2) { return a.t - b2.t; }); res.midi.chans.push({ id: id, chip: '32X PWM', label: 'PWM', kind: 'pcm', notes: n }); }
      }
    }
    // tamanho e ponto de volta (loop) da música: o piano roll e o conversor usam
    res.loopSamples = u32(b, 0x20); res.totalSamples = u32(b, 0x18);
    return res;
  }


  // ───────────── segunda cópia de um chip (placas com dois chips iguais) ─────────────
  // A 1ª leitura cuida do 1º chip (e dos pares que já têm suporte direto: YM2612, YM2151, YM2203, YM3812, SN76489, AY).
  // Para os outros, uma 2ª leitura usa uma cópia do VGM em que os comandos do 2º chip viram comandos "do 1º"
  // e os do 1º viram comandos vazios; os timbres e notas dela entram com " #2" no nome do chip.
  var DUAL2 = [ // [campo do clock no cabeçalho, chave, nomes dos chips nos timbres]
    [0x10, 'ym2413', ['YM2413']], [0x38, 'segapcm', ['SegaPCM']], [0x40, 'rf5c68', ['RF5C68']], [0x48, 'ym2608', ['YM2608', 'YM2608 SSG']],
    [0x4C, 'ym2610', ['YM2610', 'YM2610 SSG']], [0x54, 'ym3526', ['YM3526']], [0x58, 'y8950', ['Y8950']], [0x5C, 'ymf262', ['YMF262']],
    [0x60, 'ymf278b', ['YMF278B']], [0x64, 'ymf271', ['YMF271']], [0x68, 'ymz280b', ['YMZ280B']], [0x6C, 'rf5c164', ['RF5C164']], [0x70, 'pwm', ['32X PWM']],
    [0x80, 'gb', ['Game Boy']], [0x84, 'nes', ['NES APU', 'NES FDS']], [0x88, 'multipcm', ['MultiPCM']], [0x8C, 'upd7759', ['uPD7759']],
    [0x90, 'okim6258', ['OKIM6258']], [0x98, 'okim6295', ['OKIM6295']], [0x9C, 'k051649', ['K051649', 'K052539']], [0xA0, 'k054539', ['K054539']],
    [0xA4, 'huc6280', ['HuC6280']], [0xA8, 'c140', ['C140', 'C219']], [0xAC, 'k053260', ['K053260']], [0xB0, 'pokey', ['Pokey']], [0xB4, 'qsound', ['QSound']],
    [0xB8, 'scsp', ['SCSP']], [0xC0, 'ws', ['WonderSwan']], [0xC4, 'vsu', ['VSU']], [0xC8, 'saa', ['SAA1099']], [0xCC, 'es5503', ['ES5503']],
    [0xD0, 'es5506', ['ES5506', 'ES5505']], [0xD8, 'x1', ['X1-010']], [0xDC, 'c352', ['C352']], [0xE0, 'ga20', ['GA20']]];
  // comando → [chave do chip, posição do byte que leva o bit do 2º chip (0 = o próprio comando muda), novo comando]
  var CMD2 = {};
  [[0x51, 'ym2413'], [0x56, 'ym2608'], [0x57, 'ym2608'], [0x58, 'ym2610'], [0x59, 'ym2610'], [0x5B, 'ym3526'], [0x5C, 'y8950'], [0x5D, 'ymz280b'], [0x5E, 'ymf262'], [0x5F, 'ymf262']]
    .forEach(function (x) { CMD2[x[0]] = [x[1], -1]; CMD2[x[0] + 0x50] = [x[1], 0, x[0]]; });
  [[0xB0, 'rf5c68'], [0xB1, 'rf5c164'], [0xB2, 'pwm'], [0xB3, 'gb'], [0xB4, 'nes'], [0xB5, 'multipcm'], [0xB6, 'upd7759'], [0xB7, 'okim6258'], [0xB8, 'okim6295'],
   [0xB9, 'huc6280'], [0xBA, 'k053260'], [0xBB, 'pokey'], [0xBC, 'ws'], [0xBD, 'saa'], [0xBE, 'es5506'], [0xBF, 'ga20'],
   [0xC3, 'multipcm'], [0xC5, 'scsp'], [0xC6, 'ws'], [0xC7, 'vsu'], [0xC8, 'x1'],
   [0xD0, 'ymf278b'], [0xD1, 'ymf271'], [0xD2, 'k051649'], [0xD3, 'k054539'], [0xD4, 'c140'], [0xD5, 'es5503'], [0xD6, 'es5506'], [0xE1, 'c352']]
    .forEach(function (x) { CMD2[x[0]] = [x[1], 1]; });
  [[0xC0, 'segapcm'], [0xC1, 'rf5c68'], [0xC2, 'rf5c164']].forEach(function (x) { CMD2[x[0]] = [x[1], 2]; }); // endereço de 16 bits (byte de cima)
  var STREAM2 = { 0x00: 'sn', 0x02: 'ym2612', 0x05: 'rf5c68', 0x10: 'rf5c164', 0x14: 'nes', 0x17: 'okim6258', 0x18: 'okim6295', 0x21: 'ws' };
  function cmdLen(b, p) {
    var c = b[p];
    if (c === 0x67) return 7 + (u32(b, p + 3) & 0x7FFFFFFF);
    if (c === 0x68) return 12;
    if (c === 0x61) return 3; if (c === 0x62 || c === 0x63 || c === 0x66) return 1;
    if (c >= 0x70 && c <= 0x8F) return 1;
    if (c >= 0x90 && c <= 0x95) return [5, 5, 6, 11, 2, 5][c - 0x90];
    if (c >= 0x30 && c <= 0x3F) return 2; if (c === 0x4F || c === 0x50) return 2;
    if (c >= 0x40 && c <= 0x5F) return 3; if (c >= 0xA0 && c <= 0xBF) return 3;
    if (c >= 0xC0 && c <= 0xDF) return 4; if (c >= 0xE0) return 5;
    return 1;
  }
  function second(b, keys, start, end) {
    var o = new Uint8Array(b), p = start;
    var NOP = { 2: 0x31, 3: 0x41, 4: 0xC9, 5: 0xE2 };
    while (p < end) {
      var c = o[p], n = cmdLen(o, p);
      if (c === 0x66) break;
      if (c === 0x67) {
        var sz = u32(o, p + 3), bt = o[p + 2];
        if (bt >= 0x40) { if (sz & 0x80000000) o[p + 6] &= 0x7F; else o[p + 2] = 0x7F; } // só os dados do 2º chip
      } else if (c === 0x90) {
        var tt = o[p + 2]; if (keys[STREAM2[tt & 0x7F]]) o[p + 2] = (tt & 0x80) ? tt & 0x7F : 0x7F;
      } else if (CMD2[c] && keys[CMD2[c][0]]) {
        var m = CMD2[c];
        if (m[1] === -1) { o[p] = NOP[n]; o[p + 1] = 0; o[p + 2] = 0; }      // comando do 1º chip: vira vazio
        else if (m[1] === 0) o[p] = m[2];                                     // comando do 2º chip (0xA_): vira o do 1º
        else if (o[p + m[1]] & 0x80) o[p + m[1]] &= 0x7F;                      // bit 7 marca o 2º chip: tira o bit
        else { for (var k = 1; k < n; k++) o[p + k] = 0; o[p] = NOP[n]; }
      }
      p += n;
    }
    return o;
  }
  // outros formatos (MOD, S3M, XM, IT, MIDI, S98): fmt-import.js
  function storeExt(data, rate, loop) {
    var d = data, r = rate, lp = loop;
    if (r > 32000) { var f = Math.ceil(r / 32000), nd = new Float32Array(Math.floor(d.length / f)); for (var i = 0; i < nd.length; i++) nd[i] = d[i * f]; d = nd; r /= f; lp = lp >= 0 ? Math.floor(lp / f) : -1; }
    if (d.length > r * 180) d = d.subarray(0, Math.floor(r * 180));
    var id = 's' + (PCMSTORE.n++); PCMSTORE.map[id] = d;
    return { id: id, rate: r, len: d.length, loop: lp >= 0 && lp < d.length ? lp : -1 };
  }
  var FMT = typeof RGFMT_MAKE === 'function' ? RGFMT_MAKE({ Collector: Collector, roleOf: roleOf, store: storeExt }) : null;
  function parse(buf, opts) {
    var b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    if (FMT && String.fromCharCode(b[0], b[1], b[2], b[3]) !== 'Vgm ') {
      var rk = (opts && opts.rip && opts.rip.kind) || FMT.ripKind(b);   // rgx (AdLib, AY/YM, PMD): o tipo vem de quem extraiu
      if (rk) {
        // NSF/GBS/KSS/SAP/HES/AY/SPC: o registro das escritas (feito pelo rg-rip.wasm) vira VGM
        if (!opts || !opts.rip) throw new Error('rip');
        var cr = FMT.ripToVGM(rk, b, opts.rip), o2 = {}; for (var ok in opts) if (ok !== 'rip') o2[ok] = opts[ok];
        o2.spc = cr.spc || null; o2.psx = cr.psx || null; o2.scsp = cr.scsp || null; o2.aica = cr.aica || null; o2.nds = cr.nds || null; o2.gba = cr.gba || null; o2.paula = cr.paula || null; o2.rgrom = cr.rgrom || null; if (opts.rip.clock) o2.sidClock = opts.rip.clock;
        // (NSF: velocidade própria no cabeçalho, em microssegundos: 70, 224, 400 Hz...)
        if (rk === 'nsf' && b.length > 0x80) { var us = b[0x6E] | (b[0x6F] << 8); if (us > 1010 && Math.abs(1e6 / us - 60) > 2) o2.nesHz = 1e6 / us; }
        var rr = parse(cr.vgm, o2);
        rr.format = (opts.rip.formato || rk).toUpperCase();
        // SPC feito pelo exportador do Tracker (rótulo "Registro Gamer"): a velocidade do tique é a do timer do driver
        // (byte 4 do driver em $0204); exata mesmo a 500/1000 Hz, onde o encaixe pela grade de tempo já não separa
        if (rk === 'spc' && b.length > 0x10100) {
          var dmp = ''; for (var di = 0x6E; di < 0x7E && b[di]; di++) dmp += String.fromCharCode(b[di]);
          if (dmp === 'Registro Gamer' && b[0x100 + 0x204]) rr.spcOwnHz = 8000 / b[0x100 + 0x204];
          // timer do driver do jogo (o 1º ligado em $F1; T0/T1 = 8000/n, T2 = 64000/n): candidato a tique da importação
          var ctl = b[0x100 + 0xF1];
          if (ctl & 1) rr.spcTimerHz = 8000 / (b[0x100 + 0xFA] || 256); else if (ctl & 2) rr.spcTimerHz = 8000 / (b[0x100 + 0xFB] || 256); else if (ctl & 4) rr.spcTimerHz = 64000 / (b[0x100 + 0xFC] || 256);
        }
        // PSF feito pelo exportador do Tracker: a velocidade do tique vem na etiqueta rgtick (o [TAG] fica sem compressão no fim)
        if (rk === 'psf' || rk === 'ssf' || rk === 'dsf') {
          var tg = -1; for (var ti = b.length - 5; ti >= 16; ti--) if (b[ti] === 0x5B && b[ti + 1] === 0x54 && b[ti + 2] === 0x41 && b[ti + 3] === 0x47 && b[ti + 4] === 0x5D) { tg = ti; break; }
          if (tg >= 0) { var tx = ''; for (var tj = tg; tj < b.length && tj < tg + 4096; tj++) tx += String.fromCharCode(b[tj]); var mt = /\nrgtick=([0-9.]+)/.exec(tx); if (mt && +mt[1] > 0) rr.psfOwnHz = +mt[1]; }
        }
        ['title', 'game', 'author', 'system'].forEach(function (k) { if (cr.info[k]) rr.info[k] = cr.info[k]; });
        if (cr.rename) Object.keys(cr.rename).forEach(function (from) {
          var to = cr.rename[from], fix = function (x) { return typeof x === 'string' && x.indexOf(from) === 0 ? to + x.slice(from.length) : x; };
          rr.chips = rr.chips.map(fix); rr.timbres.forEach(function (tt) { tt.chip = fix(tt.chip); });
          if (rr.midi) { rr.midi.chans.forEach(function (m) { m.chip = fix(m.chip); m.id = fix(m.id); }); rr.midi.events.forEach(function (e) { e.c = fix(e.c); }); }
        });
        return rr;
      }
      if (opts && opts.rgx) { var rgr = FMT.fromRgx(opts.rgx, b, opts.name); if (rgr) return rgr; }   // MED/MTM/..., Organya, PxTone, HVL/AHX, klystrack
      var fk = FMT.detect(b, opts && opts.name);
      if (fk === 'gym' || fk === 'dro') {   // Mega Drive (Gens) e DOSBox (OPL): as escritas viram VGM
        var cg = fk === 'gym' ? FMT.gymToVGM(b) : FMT.droToVGM(b), rg = parse(cg.vgm, opts);
        rg.format = fk.toUpperCase();
        if (cg.info.title) rg.info.title = cg.info.title; if (cg.info.game) rg.info.game = cg.info.game; if (cg.info.system) rg.info.system = cg.info.system;
        if (fk === 'gym' && !rg.info.system) rg.info.system = 'Mega Drive';
        return rg;
      }
      if (fk === 'xgm') {   // SGDK (Mega Drive): o leitor refaz o driver e entrega um VGM
        var ox = { ext: String(opts && opts.name || '').replace(/^.*\./, ''), track: opts && opts.track || 0 }, x4 = null;
        // Tracker (pcm4): cada canal de PCM do driver na sua coluna, sem passar pela mistura
        if (opts && opts.pcm4) { x4 = RGXGM.pcm(b, ox); if (x4.toques.some(function (h) { return h.id; })) ox.semPcm = true; else x4 = null; }
        var rx = parse(RGXGM.toVgm(b, ox), opts);
        if (x4 && rx.midi) {
          rx.xgm4 = { v2: x4.v2 }; rx.pcm = {}; rx.dacCut = null;
          for (var xi in x4.amostras) rx.pcm['x' + xi] = { data: x4.amostras[xi], rate: x4.taxa, loop: false };
          var xc = {}, xe = x4.toques.map(function (h) {
            var id = 'YM2612 · PCM ' + (h.c + 1); if (!xc[id]) { xc[id] = 1; rx.midi.chans.push({ id: id, chip: 'YM2612', label: 'PCM ' + (h.c + 1), kind: 'pcm' }); }
            return h.id ? { c: id, t: h.t, k: 'hit', id: 'x' + h.id, rate: h.meia ? x4.taxa / 2 : x4.taxa } : { c: id, t: h.t, k: 'off' };
          });
          rx.midi.events = rx.midi.events.map(function (e, i) { return [e, i]; }).concat(xe.map(function (e, i) { return [e, 1e9 + i]; })).sort(function (p, q) { return p[0].t - q[0].t || p[1] - q[1]; }).map(function (p) { return p[0]; });
        }
        if (!rx.info.system) rx.info.system = 'Mega Drive'; return rx;
      }
      if (fk === 's98') {
        var cv = FMT.s98toVGM(b), rs = parse(cv.vgm, opts);
        rs.format = 'S98';
        if (cv.info.title) rs.info.title = cv.info.title; if (cv.info.artist) rs.info.author = cv.info.artist; if (cv.info.game) rs.info.game = cv.info.game; if (cv.info.system) rs.info.system = cv.info.system;
        return rs;
      }
      if (fk) { var rf = FMT.parse(b, opts); if (rf) return rf; }
    }
    var res = parse1(b, opts);
    var ver = u32(b, 8), hl = ver >= 0x150 ? 0x34 + u32(b, 0x34) : 0x40; if (ver >= 0x150 && !u32(b, 0x34)) hl = 0x40;
    // chips do cabeçalho (na ordem do formato) e ganho de volume do arquivo: o conversor do Furnace usa para acertar o volume como o libvgm
    var HOFF = [0x0C, 0x10, 0x2C, 0x30, 0x38, 0x40, 0x44, 0x48, 0x4C, 0x50, 0x54, 0x58, 0x5C, 0x60, 0x64, 0x68, 0x6C, 0x70, 0x74, 0x80, 0x84, 0x88, 0x8C, 0x90, 0x98, 0x9C, 0xA0, 0xA4, 0xA8, 0xAC, 0xB0, 0xB4, 0xB8, 0xC0, 0xC4, 0xC8, 0xCC, 0xD0, 0xD8, 0xDC, 0xE0, 0xE4];
    // (de 0xC0 em diante só no VGM 1.71+, e antes do cabeçalho extra: no 1.70 ali ficam os volumes do cabeçalho extra)
    var xhPos = ver >= 0x170 && hl > 0xC0 && u32(b, 0xBC) ? 0xBC + u32(b, 0xBC) : 0;
    var hch = []; HOFF.forEach(function (o, i) { if (o >= 0xC0 && (ver < 0x171 || (xhPos && o >= xhPos))) return; if (o + 4 <= hl && o + 4 <= b.length) { var v = u32(b, o); if (v & 0x3FFFFFFF) hch.push([i, (v & 0x40000000) ? 2 : 1]); } });
    var vg = hl > 0x7C && ver >= 0x160 ? b[0x7C] : 0; vg = vg <= 0xC0 ? vg : vg === 0xC1 ? -0x40 : vg - 0x100;
    // RG: volumes do cabeçalho extra (VGM 1.70+): o libvgm usa (ex.: Ys II do PC-88 baixa o FM para 0x60 e o SSG fica na frente)
    var xv = [];
    if (ver >= 0x170 && hl > 0xBC + 4 && u32(b, 0xBC)) {
      var xo = 0xBC + u32(b, 0xBC);
      if (xo + 12 <= b.length) {
        var vo = u32(b, xo) >= 0x0C && u32(b, xo + 8) ? xo + 8 + u32(b, xo + 8) : 0;
        if (vo && vo < b.length) { var nv = b[vo]; for (var q = 0; q < nv && vo + 1 + q * 4 + 4 <= b.length; q++) { var e0 = vo + 1 + q * 4; xv.push({ type: b[e0], flags: b[e0 + 1], data: b[e0 + 2] | (b[e0 + 3] << 8) }); } }
      }
    }
    res.hdr = { ch: hch, vg: vg, xv: xv };
    var keys = {}, names = {}, any = false;
    DUAL2.forEach(function (d) { if (d[0] + 4 <= hl && (u32(b, d[0]) & 0x40000000) && (u32(b, d[0]) & 0x3FFFFFFF)) { keys[d[1]] = true; d[2].forEach(function (nm) { names[nm] = true; }); any = true; } });
    if (!any) return res;
    var start = hl, end = b.length, eof = u32(b, 4) + 4; if (eof > 4 && eof < end) end = eof;
    var r2 = parse1(second(b, keys, start, end), { events: opts && opts.events });
    var ren = {};
    r2.timbres.forEach(function (tt) { if (names[tt.chip]) { tt.chip += ' #2'; res.timbres.push(tt); } });
    r2.chips.forEach(function (c) { if (names[c] && res.chips.indexOf(c + ' #2') < 0) res.chips.push(c + ' #2'); });
    if (res.midi && r2.midi) {
      r2.midi.chans.forEach(function (m) { if (!names[m.chip]) return; var nid = m.id.replace(m.chip, m.chip + ' #2'); ren[m.id] = nid; m.id = nid; m.chip += ' #2'; res.midi.chans.push(m); });
      r2.midi.events.forEach(function (e) { if (ren[e.c]) { e.c = ren[e.c]; res.midi.events.push(e); } });
      res.midi.events.sort(function (x, y) { return x.t - y.t; });
    }
    return res;
  }

  function roleOf(x) {
    if (x.type === 'psg' && x.wave === 'noise') return 'Percussão';
    var shortEnv = x.type === 'psg' && x.env.length < 8 && x.env[x.env.length - 1] <= 0.001;
    if (x.type === 'fm') {
      var car = CARRIERS[x.alg], fast = true;
      car.forEach(function (i) { var o = x.ops[i]; if (o.d1r < 12 && !(o.sl === 15 || o.rr >= 12)) fast = false; if (o.d2r < 8 && o.sl < 15) fast = false; });
      if (fast && x.count > 2 && x.hi - x.lo < 6) return 'Percussão';
    }
    if (shortEnv && x.hi - x.lo < 5) return 'Percussão';
    if (x.median < 48) return 'Baixo';
    if (x.median < 62) return 'Acompanhamento';
    return 'Melodia';
  }

  // recorta o fluxo do DAC em pedaços (um por batida); pedaços iguais viram o mesmo sample
  // fase das rajadas de escrita (amostras, <= 0): 0 se as escritas já começam na fronteira ou não se juntam
  function writeGrid(b, p) {
    var L = { 0x4F: 2, 0x50: 2, 0x61: 3, 0x62: 1, 0x63: 1, 0x68: 12, 0x90: 5, 0x91: 5, 0x92: 6, 0x93: 11, 0x94: 2, 0x95: 5 };
    var ts = [], bs = [], t = 0, lastT = -1e9, guard = 0, end = b.length;
    while (p < end && guard++ < 4000000) {
      var c = b[p];
      if (c === 0x66) break;
      if (c === 0x67) { p += 7 + ((b[p + 3] | (b[p + 4] << 8) | (b[p + 5] << 16) | (b[p + 6] << 24)) & 0x7fffffff); continue; }
      if (c === 0x61) { t += b[p + 1] | (b[p + 2] << 8); p += 3; continue; }
      if (c === 0x62) { t += 735; p++; continue; }
      if (c === 0x63) { t += 882; p++; continue; }
      if (c >= 0x70 && c <= 0x7F) { t += (c & 15) + 1; p++; continue; }
      if (c >= 0x80 && c <= 0x8F) return 0;   // DAC em fluxo: sem grade
      var len = L[c] || (c >= 0x30 && c <= 0x3F ? 2 : c >= 0x40 && c <= 0x5F ? 3 : c >= 0xA0 && c <= 0xBF ? 3 : c >= 0xC0 && c <= 0xDF ? 4 : c >= 0xE0 ? 5 : 1);
      if (((c >= 0x50 && c <= 0x5F) || (c >= 0xA0 && c <= 0xBF) || c === 0x4F) && t !== lastT) { if (t - lastT > 60) bs.push(t); ts.push(t); lastT = t; }
      p += len;
    }
    if (ts.length < 200) return null;
    function fits(G) { var k = 0; for (var i = 0; i < ts.length; i++) if (ts[i] % G === 0) k++; return k >= ts.length * 0.99; }
    if (fits(735) || fits(882)) return null;
    var HZ = [63, 70, 75, 84, 90, 98, 100, 105, 126, 140, 147, 150, 175, 180, 196, 210, 225, 245, 252, 294, 300];
    for (var i = 0; i < HZ.length; i++) if (fits(44100 / HZ[i])) return { F: 44100 / HZ[i], ph: null };
    // RG: tique do driver fora da grade (PC-88 com o Timer B a ~71,7/s): as rajadas de escrita caem a cada 1/h s.
    // Lido a 60/s, o SSG ia para a grade de 60 e o FM ficava na dele: nenhuma taxa encaixava (notas até 20 ms fora)
    if (bs.length < 100) return null;
    // (Game Boy fica de fora: o driver escreve a 2x o quadro e a 119,4/s soava um pouco pior no Professor Oak)
    if (b.length > 0x84 && u32(b, 8) >= 0x161 && u32(b, 0x80)) return null;
    function fit(arr, h) { var cs = 0, sn = 0; for (var k = 0; k < arr.length; k++) { var a = 2 * Math.PI * arr[k] / 44100 * h; cs += Math.cos(a); sn += Math.sin(a); } return { f: Math.sqrt(cs * cs + sn * sn) / arr.length, ph: ((Math.atan2(sn, cs) / (2 * Math.PI)) % 1 + 1) % 1 }; }
    var head = bs.slice(0, 600);
    if (fit(head, 60).f > 0.8 || fit(head, 50).f > 0.8) return null;
    var best = null;
    for (var h = 40; h <= 300; h += 0.05) { var r = fit(head, h).f; if (r > 0.9 && (!best || r > best.f + 0.02)) best = { h: h, f: r }; if (best && h > best.h * 1.6) break; }
    if (!best) return null;
    var top = null;
    for (h = best.h - 0.06; h <= best.h + 0.06; h += 0.0005) { var q = fit(bs, h); if (!top || q.f > top.f) top = { h: h, f: q.f, ph: q.ph }; }
    if (!top || top.f < 0.9) return null;
    var hh = Math.round(top.h * 1000) / 1000;
    return { F: 44100 / hh, ph: top.ph * 44100 / hh };
  }
  // RG: Mega Drive: a velocidade do driver pelas rajadas de escrita no FM e no PSG, sem as do DAC (que corre por conta
  // própria e escondia a grade). Muitos jogos não andam a 60: o tempo é o do temporizador do YM2612 (Thunder Force IV a 85,
  // 79 e 66 Hz, Lotus II a 50,3, Columns a 61,25); lidas a 60 (ou numa taxa errada) as notas saíam até 20 ms fora.
  // devolve { F, ph } ou, se for 60 mesmo, { h60: true }
  function descompacta(b, p, z) {
    var n = u32(b, p + 1), bits = b[p + 6], sh = b[p + 7] === 1 ? 8 - bits : 0, soma = b[p + 8] | (b[p + 9] << 8), o = new Uint8Array(Math.min(n, 0x1000000)), q = p + 10, fim = p + z, ac = 0, k = 0;
    for (var i = 0; i < o.length; i++) { while (k < bits) { ac = ((ac << 8) | (q < fim ? b[q] : 0)) & 0xFFFFFF; q++; k += 8; } k -= bits; o[i] = (((ac >> k) & ((1 << bits) - 1)) << sh) + soma; }
    return o;
  }
  function mdGrid(b, p, gapMin) {
    var p0 = p; gapMin = gapMin || 250;
    var L = { 0x4F: 2, 0x50: 2, 0x61: 3, 0x62: 1, 0x63: 1, 0x68: 12, 0x90: 5, 0x91: 5, 0x92: 6, 0x93: 11, 0x94: 2, 0x95: 5 };
    var ts = [], bs = [], t = 0, lastT = -1e9, guard = 0, end = b.length;
    while (p < end && guard++ < 6000000) {
      var c = b[p];
      if (c === 0x66) break;
      if (c === 0x67) { p += 7 + ((b[p + 3] | (b[p + 4] << 8) | (b[p + 5] << 16) | (b[p + 6] << 24)) & 0x7fffffff); continue; }
      if (c === 0x61) { t += b[p + 1] | (b[p + 2] << 8); p += 3; continue; }
      if (c === 0x62) { t += 735; p++; continue; }
      if (c === 0x63) { t += 882; p++; continue; }
      if (c >= 0x70 && c <= 0x7F) { t += (c & 15) + 1; p++; continue; }
      if (c >= 0x80 && c <= 0x8F) { t += c & 15; p++; continue; }
      if (c === 0x50 || c === 0x53 || (c === 0x52 && (b[p + 1] === 0x28 || b[p + 1] >= 0x30))) { if (t - lastT > gapMin) bs.push(t); if (t !== lastT) ts.push(t); lastT = t; }
      p += L[c] || (c >= 0x30 && c <= 0x3F ? 2 : c >= 0x40 && c <= 0x5F ? 3 : c >= 0xA0 && c <= 0xBF ? 3 : c >= 0xC0 && c <= 0xDF ? 4 : c >= 0xE0 ? 5 : 1);
    }
    // driver que escreve quase sem parar (Verytex: um passo a cada 3,6 ms): as pausas entre os passos são menores
    if (bs.length < 40) return gapMin > 100 && t > 220500 ? mdGrid(b, p0, 90) : null;
    function fit(n, h) { var cs = 0, sn = 0; for (var k = 0; k < n; k++) { var x = 2 * Math.PI * bs[k] / 44100 * h; cs += Math.cos(x); sn += Math.sin(x); } return Math.sqrt(cs * cs + sn * sn) / n; }
    var f60 = fit(bs.length, 60);
    if (f60 > 0.9) return { h60: true };
    var T = bs[bs.length - 1] / 44100, T1 = Math.min(T, 15), n1 = bs.length, best = { f: 0 }, top = { f: 0 }, h, q;
    while (n1 > 40 && bs[n1 - 1] / 44100 > T1) n1--;
    for (h = 45; h <= 300; h += 0.1 / T1) { q = fit(n1, h); if (q > best.f + 0.03) best = { h: h, f: q }; if (best.f > 0.9 && h > best.h * 1.6) break; }
    for (h = best.h - 0.15 / T1; h <= best.h + 0.15 / T1; h += 0.03 / T) { q = fit(bs.length, h); if (q > top.f) top = { h: h, f: q }; }
    // (0,88: rajadas compridas espalham o começo; Sunset Riders a 116 Hz dá 0,87. Longe de 60 e com muitas rajadas, 0,8 basta; abaixo disso o Thunder Force IV piorava)
    if (f60 > 0.6 && Math.abs(top.h - 60) < 0.5) return { h60: true };
    // pico isolado (sem encaixe em 1,5x nem em meia taxa): é a taxa do driver mesmo com muita rajada atrasada pelo DAC (Sunset
    // Riders: 116,1 Hz com 0,42 a 0,88; a 60 Hz os trêmulos de altura saíam pela média)
    var isol = top.f >= 0.4 && f60 < 0.1 && bs.length >= 300 && Math.max(fit(bs.length, top.h * 1.5), fit(bs.length, top.h / 2)) < top.f * 0.25;
    if (!isol && top.f < (f60 < 0.3 && bs.length >= 100 ? 0.8 : 0.88) || top.f < f60 + 0.15) return null;
    var F = 44100 / top.h, NB = 60, H = new Float64Array(NB), s0, i;
    for (i = 0; i < ts.length; i++) H[Math.floor((ts[i] % F) / F * NB) % NB]++;
    var lim = ts.length * 0.004, bk = 0, be = 0;
    for (s0 = 0; s0 < NB; s0++) { var k = 0; while (k < NB && H[(s0 + k) % NB] <= lim) k++; if (k > bk) { bk = k; be = (s0 + k) % NB; } }
    // a fronteira fica um pouco antes da rajada mais adiantada (num tique sem nota o driver chega antes às escritas); e o
    // conversor arredonda pela mesma fronteira (corte), não por meio tique depois dela
    var corte = (be - Math.min(3, bk / 3) + NB) % NB;
    return { F: F, ph: corte * F / NB, corte: corte / NB };
  }
  // RG: NES: o quadro do console é 60,0988 Hz (PAL 50,007), e muitos VGM guardam o tempo real das escritas: na grade de
  // 60,00 a fronteira vai atravessando a rajada do jogo e uma vez a cada 10 s um passo de volume some ou dobra. Acha a taxa
  // e a fase do próprio arquivo e põe a fronteira logo antes da rajada
  function nesGrid(b, p, dica) {
    var L = { 0x4F: 2, 0x50: 2, 0x61: 3, 0x62: 1, 0x63: 1, 0x68: 12, 0x90: 5, 0x91: 5, 0x92: 6, 0x93: 11, 0x94: 2, 0x95: 5 };
    var ts = [], bs = [], t = 0, lastT = -1e9, guard = 0, end = b.length;
    while (p < end && guard++ < 6000000) {
      var c = b[p];
      if (c === 0x66) break;
      if (c === 0x67) { p += 7 + ((b[p + 3] | (b[p + 4] << 8) | (b[p + 5] << 16) | (b[p + 6] << 24)) & 0x7fffffff); continue; }
      if (c === 0x61) { t += b[p + 1] | (b[p + 2] << 8); p += 3; continue; }
      if (c === 0x62) { t += 735; p++; continue; }
      if (c === 0x63) { t += 882; p++; continue; }
      if (c >= 0x70 && c <= 0x7F) { t += (c & 15) + 1; p++; continue; }
      if (c >= 0x80 && c <= 0x8F) { t += c & 15; p++; continue; }
      if (c === 0xB4 && t !== lastT && b[p + 1] !== 0x11) { if (t - lastT > (dica ? 44100 / dica * 0.3 : 150)) bs.push(t); ts.push(t); lastT = t; }
      p += L[c] || (c >= 0x30 && c <= 0x3F ? 2 : c >= 0x40 && c <= 0x5F ? 3 : c >= 0xA0 && c <= 0xBF ? 3 : c >= 0xC0 && c <= 0xDF ? 4 : c >= 0xE0 ? 5 : 1);
    }
    if (bs.length < 8) return dica ? { F: 44100 / dica, ph: 0 } : null;
    function fit(a, n, h) { var cs = 0, sn = 0; for (var k = 0; k < n; k++) { var x = 2 * Math.PI * a[k] / 44100 * h; cs += Math.cos(x); sn += Math.sin(x); } return Math.sqrt(cs * cs + sn * sn) / n; }
    var T = bs[bs.length - 1] / 44100, h, q, best = { f: 0 }, T1 = Math.min(T, 8), n1 = bs.length; while (n1 > 8 && bs[n1 - 1] / 44100 > T1) n1--;
    // (as taxas de verdade primeiro: 60, 60,0988 e PAL; outra só se encaixar bem melhor)
    [60, 60.0988, 50, 50.007].forEach(function (x) { q = fit(bs, bs.length, x); if (q > best.f + 0.01) best = { h: x, f: q }; });
    if (dica) { best = { f: 0 }; for (h = dica * 0.998; h <= dica * 1.002; h += 0.03 / T) { q = fit(bs, bs.length, h); if (q > best.f) best = { h: h, f: q }; } if (best.f < 0.5) best = { h: dica, f: 1 }; }
    else if (best.f < 0.97) {
      var b2 = { f: 0 };
      for (h = 48; h <= 62; h += 0.1 / T1) { q = fit(bs, n1, h); if (q > b2.f) b2 = { h: h, f: q }; }
      if (b2.h) { var b3 = { f: 0 }, d = 0.15 / T1; for (h = b2.h - d; h <= b2.h + d; h += 0.03 / T) { q = fit(bs, bs.length, h); if (q > b3.f) b3 = { h: h, f: q }; } if (b3.f > best.f + 0.03) best = b3; }
    }
    if (best.f < 0.75) return null;
    var F = 44100 / best.h, NB = 60, H = new Float64Array(NB), s0;
    for (var i = 0; i < ts.length; i++) H[Math.floor((ts[i] % F) / F * NB) % NB]++;
    var lim = ts.length * 0.004, bk = 0, be = -1;
    for (s0 = 0; s0 < NB; s0++) { var k = 0; while (k < NB && H[(s0 + k) % NB] <= lim) k++; if (k > bk) { bk = k; be = (s0 + k) % NB; } }
    if (be < 0 || bk < NB / 6) return best.h === 60 ? null : { F: F, ph: 0 };
    return { F: F, ph: be * F / NB };
  }
  function tickPhase(b, p, FR) {
    if (FR !== 735) return 0;   // só VGM comum de 60/s (o do Furnace já escreve na fronteira do tique)
    var NB = 49, h = new Float64Array(NB), t = 0, n = 0, L = { 0x4F: 2, 0x50: 2, 0x61: 3, 0x62: 1, 0x63: 1, 0x68: 12, 0x90: 5, 0x91: 5, 0x92: 6, 0x93: 11, 0x94: 2, 0x95: 5 };
    var end = b.length, guard = 0, lastT = -1;
    while (p < end && guard++ < 4000000) {
      var c = b[p];
      if (c === 0x66) break;
      if (c === 0x67) { p += 7 + ((b[p + 3] | (b[p + 4] << 8) | (b[p + 5] << 16) | (b[p + 6] << 24)) & 0x7fffffff); continue; }
      if (c === 0x61) { t += b[p + 1] | (b[p + 2] << 8); p += 3; continue; }
      if (c === 0x62) { t += 735; p++; continue; }
      if (c === 0x63) { t += 882; p++; continue; }
      if (c >= 0x70 && c <= 0x7F) { t += (c & 15) + 1; p++; continue; }
      if (c >= 0x80 && c <= 0x8F) { t += c & 15; p++; continue; }
      var len = L[c] || (c >= 0x30 && c <= 0x3F ? 2 : c >= 0x40 && c <= 0x5F ? 3 : c >= 0xA0 && c <= 0xBF ? 3 : c >= 0xC0 && c <= 0xDF ? 4 : c >= 0xE0 ? 5 : 1);
      // escrita de registrador (sem o DAC 2A): uma por instante (o que importa é onde a rajada está)
      if (((c >= 0x50 && c <= 0x5F) || (c >= 0xA0 && c <= 0xBF) || c === 0x4F) && !(c === 0x52 && b[p + 1] === 0x2A) && t !== lastT) {
        h[Math.floor((t % 735) / 15)]++; n++; lastT = t;
      }
      p += len;
    }
    if (n < 200) return 0;
    // a maior faixa vazia (< 0,5% das escritas) do círculo: a rajada começa logo depois dela
    var lim = n * 0.005, best = 0, bestEnd = -1;
    for (var s0 = 0; s0 < NB; s0++) {
      if (h[s0] > lim) continue;
      var k = 0; while (k < NB && h[(s0 + k) % NB] <= lim) k++;
      if (k > best) { best = k; bestEnd = (s0 + k) % NB; }
    }
    if (best < NB / 3 || bestEnd < 0) return 0;   // escritas espalhadas: sem fase
    var st = bestEnd * 15;   // início da rajada (dentro do quadro)
    if (st <= 735 / 2) return 0;   // começa na fronteira (ou depois dela): nada a mudar
    return st - 735 - 4;   // fronteira um pouco antes da rajada
  }

  function dacSegments(DS) {
    var n = DS.n, v = DS.v, tt = DS.t, k;
    var ord = false;
    for (k = 1; k < n; k++) if (tt[k] < tt[k - 1]) { ord = true; break; }
    if (ord) { // streams misturados com escrita direta: ordena por tempo
      var idx = []; for (k = 0; k < n; k++) idx.push(k);
      idx.sort(function (a, b) { return tt[a] - tt[b]; });
      var v2 = new Uint8Array(n), t2 = new Float64Array(n);
      idx.forEach(function (j, i) { v2[i] = v[j]; t2[i] = tt[j]; }); v = v2; tt = t2;
    }
    // corta nos "seeks" só quando o driver toca uma batida por seek (intervalos longos)
    var sk = DS.seeks, useSeek = false;
    if (sk.length > 2) {
      var gaps = []; for (k = 1; k < sk.length; k++) gaps.push(sk[k] - sk[k - 1]);
      gaps.sort(function (a, b) { return a - b; });
      useSeek = gaps[gaps.length >> 1] > 735 * 2.5;
    }
    var si = 0, segs = [], cur = null, quietFrom = -1;
    function close(e, byNext) { if (cur && e - cur.s >= 24) segs.push({ s: cur.s, e: e, next: !!byNext }); cur = null; }
    for (k = 0; k < n; k++) {
      var gap = k ? tt[k] - tt[k - 1] : 1e9, isSeek = false;
      if (useSeek) while (si < sk.length && sk[si] <= tt[k]) { isSeek = true; si++; }
      if (cur && (gap > 120 || isSeek)) { close(quietFrom >= 0 ? quietFrom : k, gap <= 120 && quietFrom < 0); quietFrom = -1; }
      var silent = Math.abs(v[k] - 128) <= 2;
      if (!cur) { if (silent && !isSeek) continue; cur = { s: k }; quietFrom = -1; }
      if (silent) { if (quietFrom < 0) quietFrom = k; else if (tt[k] - tt[quietFrom] > 441) { close(quietFrom); quietFrom = -1; } }
      else quietFrom = -1;
    }
    close(quietFrom >= 0 ? quietFrom : n);
    var byKey = {}, list = [], hits = [];
    // os pedaços cortados pela batida seguinte usam o sample inteiro (o Furnace corta igual, na nota seguinte)
    var full = segs.filter(function (g) { return !g.next; }).sort(function (a, b) { return (b.e - b.s) - (a.e - a.s); });
    function prefixOf(g) {
      var len = g.e - g.s;
      for (var q = 0; q < full.length; q++) {
        var f = full[q]; if (f.e - f.s <= len) break;
        var ok = true;
        for (var j = 0; j < len; j++) if (v[f.s + j] !== v[g.s + j]) { ok = false; break; }
        if (ok) return f;
      }
      return null;
    }
    segs.forEach(function (g) {
      if (g.next) { var f = prefixOf(g); if (f) { g.rs = g.s; g.re = g.e; g.s = f.s; g.e = f.e; } }
      var len = g.e - g.s, h = 2166136261;
      for (var j = g.s; j < g.e; j++) { h ^= v[j]; h = Math.imul(h, 16777619); }
      var key = len + ':' + (h >>> 0);
      var a0 = g.rs != null ? g.rs : g.s, a1 = g.re != null ? g.re : g.e;
      var dur = tt[a1 - 1] - tt[a0];
      var rate = dur > 0 ? (a1 - a0 - 1) * 44100 / dur : 8000;
      var it = byKey[key];
      if (!it) { it = byKey[key] = { id: 'd' + list.length, data: v.slice(g.s, g.e), rates: [] }; list.push(it); }
      it.rates.push(rate);
      hits.push({ t: tt[g.rs != null ? g.rs : g.s], id: it.id });
    });
    // junta pedaços quase iguais (mesma batida com 1-2 bytes de diferença por causa do tempo)
    function mad(x, y) {
      var m = Math.min(x.length, y.length), d = 0;
      for (var j = 0; j < m; j++) d += Math.abs(x[j] - y[j]);
      return d / (m || 1);
    }
    list.forEach(function (it) { it.uses = it.rates.length; });
    var order = list.slice().sort(function (a, b) { return b.uses - a.uses || b.data.length - a.data.length; });
    var reps = [], alias = {};
    order.forEach(function (it) {
      var hit = null;
      for (var q = 0; q < reps.length; q++) {
        var r = reps[q], la = it.data.length, lb = r.data.length;
        if (Math.abs(la - lb) > Math.max(8, 0.03 * Math.max(la, lb))) continue;
        if (mad(it.data, r.data) <= 2.5) { hit = r; break; }
      }
      if (hit) { alias[it.id] = hit; hit.rates = hit.rates.concat(it.rates); hit.uses += it.uses; if (it.data.length > hit.data.length) hit.data = it.data; }
      else { reps.push(it); alias[it.id] = it; }
    });
    // limite de samples: os raros vão para o mais parecido
    var MAXS = 100;
    reps.sort(function (a, b) { return b.uses - a.uses; });
    var keep = reps.slice(0, MAXS);
    reps.slice(MAXS).forEach(function (it) {
      var best = keep[0], bd = 1e9;
      keep.forEach(function (k) { var d = mad(it.data, k.data) + Math.abs(it.data.length - k.data.length) / 50; if (d < bd) { bd = d; best = k; } });
      Object.keys(alias).forEach(function (id) { if (alias[id] === it) alias[id] = best; });
    });
    hits.forEach(function (h) { h.id = alias[h.id].id; });
    keep.forEach(function (it) {
      var r = it.rates.sort(function (a, b) { return a - b; })[it.rates.length >> 1];
      it.rate = Math.max(1000, Math.min(60000, Math.round(r))); delete it.rates;
    });
    return { hits: hits, list: keep, bySeek: useSeek, cheio: reps.length > MAXS };
  }

  function inflate(u8) {
    // GYMX comprimido (zlib a partir do byte 428): abre e devolve o GYMX sem compressão
    if (u8.length > 428 && u8[0] === 0x47 && u8[1] === 0x59 && u8[2] === 0x4D && u8[3] === 0x58 && (u8[424] | u8[425] | u8[426] | u8[427])) {
      var gs = new Blob([u8.subarray(428)]).stream().pipeThrough(new DecompressionStream('deflate'));
      return new Response(gs).arrayBuffer().then(function (ab) { var o = new Uint8Array(428 + ab.byteLength); o.set(u8.subarray(0, 428)); o[424] = o[425] = o[426] = o[427] = 0; o.set(new Uint8Array(ab), 428); return o; });
    }
    if (u8[0] !== 0x1f || u8[1] !== 0x8b) return Promise.resolve(u8);
    var ds = new DecompressionStream('gzip');
    var stream = new Blob([u8]).stream().pipeThrough(ds);
    return new Response(stream).arrayBuffer().then(function (ab) { return new Uint8Array(ab); });
  }

  return { parse: parse, inflate: inflate, CARRIERS: CARRIERS, ripKind: function (b) { return FMT ? FMT.ripKind(b) : null; }, fmt: FMT, pcmData: function (id) { return PCMSTORE.map[id] || null; }, pcmBrr: function (id) { return PCMSTORE.brr[id] || null; }, pcmRaw: function (id) { return PCMSTORE.raw[id] || null; }, pcmMode: function (id) { return PCMSTORE.mode[id] || null; },
    detect: function (b, name) { b = b instanceof Uint8Array ? b : new Uint8Array(b); if (String.fromCharCode(b[0], b[1], b[2], b[3]) === 'Vgm ') return 'vgm'; return FMT ? FMT.detect(b, name) : null; } };
})();


/*
 * Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Licença GPL 3 com termos adicionais de crédito (seção 7): veja ADDITIONAL-TERMS.md no repositório.
 * GPL 3 license with additional attribution terms (section 7): see ADDITIONAL-TERMS.md in the repository.
 */
// ===== Conversor VGM → MIDI (Chiptune Studio · Registro Gamer) =====
// Usa as notas que o RGVGM registra (parse com { events: true }) e monta um .mid (formato 1).
var RGMIDI = (function () {
  'use strict';
  var PPQ = 480, SR = 44100;
  var DAC_NOTES = [36, 38, 42, 46, 49, 45, 48, 50, 39, 51, 41, 43, 47, 54, 56, 57];

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function vel(amp) { return clamp(Math.round(127 * Math.sqrt(Math.max(0, amp))), 1, 127); }

  // bateria (canal 10 do General MIDI)
  function noiseDrum(nz, dur) {
    if (nz.ck === 'drum') return nz.d; // bateria do modo ritmo do OPL/OPLL: a peça já vem certa
    var br; // brilho 0..1 (1 = chiado agudo)
    if (nz.ck === 'sn') {
      // ritmo do ruído: fixo (r 0-2) ou o do PSG 3 (r 3); quanto mais rápido, mais chiado
      var fz = (nz.r & 3) === 3 ? (nz.f || 1000) : 3579545 / (32 * (16 << (nz.r & 3)));
      br = Math.max(0, Math.min(1, Math.log(fz / 400) / Math.log(16)));
      if (nz.m === 'periodic') br *= 0.5; // ruído periódico soa mais "grave/zumbido"
    }
    else if (nz.ck === 'ay') br = 1 - (nz.r & 31) / 31;
    else br = 1 - (nz.r & 15) / 15;
    if (br > 0.65) return dur > 0.6 ? 49 : dur > 0.22 ? 46 : 42;
    if (br > 0.35) return dur > 0.7 ? 49 : 38;
    return 36;
  }

  // ── bateria do DAC: escuta cada sample e decide que peça ele é (bumbo, caixa, chimbal, tom…) ──
  function fft(re, im) {
    var n = re.length, i, j = 0, k, t;
    for (i = 1; i < n; i++) { var bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (var len = 2; len <= n; len <<= 1) {
      var ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang), h = len >> 1;
      for (i = 0; i < n; i += len) {
        var cr = 1, ci = 0;
        for (k = 0; k < h; k++) {
          var a = i + k, b = a + h, vr = re[b] * cr - im[b] * ci, vi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - vr; im[b] = im[a] - vi; re[a] += vr; im[a] += vi;
          var nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
        }
      }
    }
  }
  function drumFeats(data, rate) {
    var n = data.length, x = new Float64Array(n), k, j, mean = 0;
    for (k = 0; k < n; k++) mean += data[k]; mean /= n || 1;
    for (k = 0; k < n; k++) x[k] = (data[k] - mean) / 128;
    var w = Math.max(16, Math.round(rate * 0.005)), env = [], pk = 0;
    for (k = 0; k < n; k += w) { var s = 0, m = Math.min(n, k + w); for (j = k; j < m; j++) s += x[j] * x[j]; s = Math.sqrt(s / (m - k)); env.push(s); if (s > pk) pk = s; }
    var eff = 0;
    for (k = env.length - 1; k >= 0; k--) if (env[k] > pk * 0.12) { eff = (k + 1) * w / rate; break; }
    var bursts = 0, armed = true;
    for (k = 0; k < env.length; k++) { if (armed && env[k] > pk * 0.6) { bursts++; armed = false; } else if (env[k] < pk * 0.25) armed = true; }
    var N = 1024, lim = Math.min(n, Math.round(rate * 0.3)), spec = new Float64Array(N / 2);
    for (var st = 0; st < Math.max(lim, 1); st += N / 2) {
      var re = new Float64Array(N), im = new Float64Array(N);
      for (k = 0; k < N; k++) re[k] = (st + k < n ? x[st + k] : 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * k / (N - 1)));
      fft(re, im);
      for (k = 0; k < N / 2; k++) spec[k] += re[k] * re[k] + im[k] * im[k];
      if (st + N >= lim) break;
    }
    var tot = 0, cen = 0, high = 0, air = 0, pb = 1, hiCut = Math.min(5000, rate * 0.35);
    for (k = 1; k < N / 2; k++) {
      var f = k * rate / N, p = spec[k];
      tot += p; cen += f * p; if (f > hiCut) high += p; if (f > 1500) air += p; if (p > spec[pb]) pb = k;
    }
    // periodicidade: tom e tímpano têm altura definida; caixa e prato são ruído
    var a0 = Math.round(rate * 0.008), aw = Math.min(n - a0, Math.round(rate * 0.04)), per = 0;
    if (aw > 32) {
      var e0 = 0; for (k = 0; k < aw; k++) e0 += x[a0 + k] * x[a0 + k];
      for (var lag = Math.max(1, Math.round(rate / 1000)); lag <= Math.round(rate / 50) && a0 + lag + aw <= n; lag += 1) {
        var c = 0, e1 = 0; for (k = 0; k < aw; k++) { c += x[a0 + k] * x[a0 + k + lag]; e1 += x[a0 + k + lag] * x[a0 + k + lag]; }
        var r = c / Math.sqrt(e0 * e1 + 1e-12); if (r > per) per = r;
      }
    }
    tot = tot || 1;
    return { dur: n / rate, eff: eff, pk: pk, bursts: bursts, cen: cen / tot, high: high / tot, air: air / tot, per: per, peakHz: pb * rate / N };
  }
  // devolve {id: nota GM, ...} e a força relativa de cada sample (para a velocity)
  function classifyDrums(pcm, counts) {
    var S = [], out = {}, loud = {}, rest = [], maxPk = 0;
    Object.keys(counts).forEach(function (id) {
      var p = pcm && pcm[id]; if (!p || !p.data || p.data.length < 8) return;
      var f = drumFeats(p.data, p.rate || 8000); f.id = id; f.uses = counts[id]; S.push(f); if (f.pk > maxPk) maxPk = f.pk;
    });
    S.forEach(function (s) {
      loud[s.id] = maxPk ? Math.max(0.25, Math.sqrt(s.pk / maxPk)) : 1;
      if (maxPk && s.pk < maxPk * 0.08) out[s.id] = 0;                         // quase silêncio: não vira nota
      else if (s.dur < 0.03) out[s.id] = 37;                                            // estalo curtíssimo: aro
      else if (s.air > 0.45 || s.high > 0.3) out[s.id] = s.eff < 0.15 ? 42 : s.eff < 0.5 ? 46 : 49; // chimbal / prato
      else rest.push(s);
    });
    if (rest.length) {
      rest.sort(function (a, b) { return b.uses - a.uses; });
      // as duas peças mais tocadas: a mais grave é o bumbo, a outra a caixa
      var kick = rest[0], snare = null;
      if (rest[1]) { if (rest[1].cen < kick.cen) { snare = kick; kick = rest[1]; } else snare = rest[1]; if (snare.cen < kick.cen * 1.4) snare = null; }
      if (!snare && kick.cen > 500) { snare = kick; kick = null; }
      var sim = function (a, b) { return Math.abs(a.cen - b.cen) < 0.06 * Math.max(a.cen, b.cen) && Math.abs(a.dur - b.dur) < 0.12 * Math.max(a.dur, b.dur); };
      var toms = [];
      rest.forEach(function (s) {
        if (s === kick || (kick && sim(s, kick))) { out[s.id] = 36; return; }
        if (s === snare || (snare && sim(s, snare))) { out[s.id] = 38; return; }
        var twin = rest.some(function (o) { return o !== s && o !== kick && o !== snare && sim(o, s); }); // mesmo som em várias alturas
        if (kick && s.cen <= kick.cen * 1.3 && !twin) out[s.id] = 35;           // outro bumbo
        else if (twin || (s.per > 0.6 && s.air < 0.1 && (!kick || s.cen > kick.cen * 1.3))) toms.push(s);
        else if (s.bursts >= 3) out[s.id] = 39;                                  // palmas
        else if (s.eff > 0.9) out[s.id] = 49;                                    // prato / efeito longo
        else out[s.id] = 40;                                                     // outra caixa
      });
      var TOMS = [41, 43, 45, 47, 48, 50];
      toms.sort(function (a, b) { return a.peakHz - b.peakHz; });
      toms.forEach(function (s, i) { out[s.id] = TOMS[Math.min(5, Math.round(i * 5 / Math.max(1, toms.length - 1)))]; });
    }
    return { map: out, loud: loud };
  }
  function tonalDrum(n) { return n < 43 ? 36 : n < 55 ? 38 : n < 67 ? 47 : 42; }
  function program(tb) {
    if (!tb) return 80;
    if (tb.role === 'Baixo') return 38;              // Synth Bass 1
    if (tb.type === 'fm' || tb.type === 'opl' || tb.type === 'opx') return tb.role === 'Melodia' ? 81 : 62; // Lead 2 (saw) / Synth Brass 1
    return 80;                                        // Lead 1 (square)
  }

  // ── tempo: procura o BPM em que os ataques das notas caem na grade de semicolcheias ──
  function detectTempo(onsets) {
    if (onsets.length < 24) return null;
    onsets = onsets.slice(0, 4000);
    var best = 0, scores = [];
    for (var bpm = 70; bpm <= 180.001; bpm += 0.25) {
      var g = 60 / bpm / 4, re = 0, im = 0;
      for (var i = 0; i < onsets.length; i++) { var a = 2 * Math.PI * onsets[i] / g; re += Math.cos(a); im += Math.sin(a); }
      var s = Math.sqrt(re * re + im * im) / onsets.length;
      scores.push({ bpm: bpm, s: s, ph: Math.atan2(im, re) });
      if (s > best) best = s;
    }
    if (best < 0.55) return null;
    // entre os quase-empates, fica com o andamento mais lento (o dobro também "encaixa")
    for (var k = 0; k < scores.length; k++) if (scores[k].s >= best * 0.97) {
      var r = scores[k], g2 = 60 / r.bpm / 4, off = (r.ph / (2 * Math.PI)) * g2;
      return { bpm: Math.round(r.bpm * 100) / 100, score: best, grid: g2, offset: off };
    }
    return null;
  }

  // ── escrita do arquivo ──
  function vlq(n) { var b = [n & 127]; n >>= 7; while (n) { b.unshift((n & 127) | 128); n >>= 7; } return b; }
  function utf8(s) {
    var out = [];
    String(s || '').split('').forEach(function (ch) {
      var c = ch.charCodeAt(0);
      if (c < 256) out.push(c);
      else { var b = ch.normalize('NFD').charCodeAt(0); out.push(b < 128 ? b : 63); }
    });
    return out;
  }
  function track(evs) {
    evs.sort(function (a, b) { return a.tick - b.tick || a.ord - b.ord; });
    var out = [], last = 0;
    evs.forEach(function (e) { out.push.apply(out, vlq(Math.max(0, e.tick - last))); last = Math.max(last, e.tick); out.push.apply(out, e.data); });
    out.push(0, 0xFF, 0x2F, 0);
    var len = out.length;
    return [0x4D, 0x54, 0x72, 0x6B, (len >>> 24) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255].concat(out);
  }
  function meta(type, bytes) { return [0xFF, type].concat(vlq(bytes.length), bytes); }

  // res: resultado de RGVGM.parse(u8, { events: true })
  // opts: { chans: [ids] (padrão: todos), tempo: true/false }
  function build(res, opts) {
    opts = opts || {};
    var EN = opts.lang === 'en';
    var LW = { 'Pulso': 'Pulse', 'Triângulo': 'Triangle', 'Onda': 'Wave', 'Ruído': 'Noise' };
    var M = res.midi; if (!M) throw new Error('sem eventos');
    var want = {}; (opts.chans || M.chans.map(function (c) { return c.id; })).forEach(function (id) { want[id] = 1; });
    var chans = M.chans.filter(function (c) { return want[c.id]; });

    // 1) junta eventos em notas por canal
    var notes = {}; chans.forEach(function (c) { notes[c.id] = []; });
    var open = {}, dacCount = {};
    // batidas do DAC recortadas do fluxo (drivers que mixam em software), quando o leitor as tiver
    var EV = M.events;
    if (res.dacHits && res.dacHits.length) {
      var dacCh = null; M.events.some(function (e) { if (e.k === 'hit') { dacCh = e.c; return true; } return false; });
      if (dacCh) EV = M.events.filter(function (e) { return e.k !== 'hit'; })
        .concat(res.dacHits.map(function (h) { return { c: dacCh, t: h.t, k: 'hit', id: h.id }; }))
        .sort(function (a, b) { return a.t - b.t; });
    }
    EV.forEach(function (e) {
      if (!want[e.c]) return;
      var L = notes[e.c];
      if (e.k === 'hit') { L.push({ t: e.t, end: e.t + SR * 0.12, dac: e.id, v: 0.9, ev: [] }); dacCount[e.id] = (dacCount[e.id] || 0) + 1; return; }
      // canal 3 expandido do YM2612: cada operador (e.sub) é uma nota própria no mesmo canal
      var ok = e.sub != null ? e.c + '/' + e.sub : e.c;
      var o = open[ok];
      if (e.k === 'on') {
        if (o) { o.end = e.t; }
        if (e.mod) { open[ok] = null; return; }   // operador que só modula: não é nota
        var tune = e.tb && (e.tb.type === 'fm' || e.tb.type === 'opl' || e.tb.type === 'opx') ? -(e.tb.tune || 0) : 0; // altura real que o chip toca
        o = { t: e.t, end: null, n: e.n + tune, tune: tune, v: e.v, pan: e.pan, tb: e.tb, noise: e.noise, ev: [] };
        L.push(o); open[ok] = o;
      } else if (!o) return;
      else if (e.k === 'off') { o.end = e.t; open[ok] = null; }
      else if (e.k === 'pitch') o.ev.push({ t: e.t, n: e.n + o.tune });
      else o.ev.push(e);
    });
    var tEnd = res.seconds * SR;
    Object.keys(open).forEach(function (id) { if (open[id] && open[id].end == null) open[id].end = tEnd; });
    var dacRank = Object.keys(dacCount).sort(function (a, b) { return dacCount[b] - dacCount[a]; });
    // com os samples em mãos, cada um vira a peça que ele parece; sem eles, vai pela ordem de uso
    var drumCls = res.pcm ? classifyDrums(res.pcm, dacCount) : { map: {}, loud: {} };
    function dacNote(id) {
      var m = drumCls.map[id];
      return m != null ? m : DAC_NOTES[Math.min(DAC_NOTES.length - 1, dacRank.indexOf(id))];
    }

    // 2) tempo
    var onsets = [];
    chans.forEach(function (c) { notes[c.id].forEach(function (nt) { onsets.push(nt.t / SR); }); });
    onsets.sort(function (a, b) { return a - b; });
    var tp = opts.tempo === false ? null : detectTempo(onsets);
    var bpm = tp ? tp.bpm : 120, shift = 0;
    if (tp) {
      shift = ((-tp.offset % tp.grid) + tp.grid) % tp.grid;
      // começo do compasso: a posição (de 16) com mais ataques graves/bumbo
      var hist = new Array(16).fill(0);
      chans.forEach(function (c) { notes[c.id].forEach(function (nt) {
        var k = Math.round((nt.t / SR + shift) / tp.grid) % 16;
        var w = (nt.dac && dacNote(nt.dac) <= 36) || (nt.n && nt.n < 48 && !nt.noise) ? 2 : (nt.noise ? 0.5 : 1);
        hist[k] += w;
      }); });
      var kb = 0; for (var k = 1; k < 16; k += 1) if (hist[k] > hist[kb]) kb = k;
      kb = kb - (kb % 4); // alinha pelo tempo mais forte do grupo de 4
      shift += ((16 - kb) % 16) * tp.grid;
    }
    var spb = 60 / bpm; // segundos por semínima
    function tick(samples) { return Math.round((samples / SR + shift) / spb * PPQ); }

    // 3) canais MIDI: melodia em 1..16 (pula o 10); bateria no 10
    var midiCh = {}, nextCh = 0;
    chans.forEach(function (c) {
      if (c.kind === 'noise' || c.kind === 'dac') { midiCh[c.id] = 9; return; }
      if (nextCh === 9) nextCh++;
      midiCh[c.id] = nextCh % 16 === 9 ? 10 : nextCh % 16; nextCh++;
    });

    // 4) trilhas
    var title = (res.info && res.info.title) || 'Chiptune';
    var head = [
      { tick: 0, ord: 0, data: meta(0x03, utf8(title)) },
      { tick: 0, ord: 1, data: meta(0x01, utf8(EN ? 'Converted from VGM by Chiptune Studio - Registro Gamer' : 'Convertido de VGM pelo Chiptune Studio - Registro Gamer')) },
      { tick: 0, ord: 2, data: meta(0x51, [(Math.round(60e6 / bpm) >> 16) & 255, (Math.round(60e6 / bpm) >> 8) & 255, Math.round(60e6 / bpm) & 255]) },
      { tick: 0, ord: 3, data: meta(0x58, [4, 2, 24, 8]) }
    ];
    if (res.info && res.info.game) head.push({ tick: 0, ord: 4, data: meta(0x01, utf8(res.info.game + (res.info.author ? ' - ' + res.info.author : ''))) });
    var tracks = [track(head)], count = 0;

    chans.forEach(function (c) {
      var mc = midiCh[c.id], E = [], ord = 0;
      function add(tk, data) { E.push({ tick: tk, ord: ord++, data: data }); }
      add(0, meta(0x03, utf8(c.chip + ' ' + (EN ? String(c.label).replace(/Pulso|Triângulo|Onda|Ruído/g, function (w) { return LW[w]; }) : c.label))));
      if (mc !== 9) {
        // alcance do pitch bend = ±12 semitons
        add(0, [0xB0 | mc, 101, 0]); add(0, [0xB0 | mc, 100, 0]); add(0, [0xB0 | mc, 6, 12]); add(0, [0xB0 | mc, 38, 0]);
        add(0, [0xB0 | mc, 101, 127]); add(0, [0xB0 | mc, 100, 127]);
      }
      var prog = -1, bendNow = 8192, exprNow = 127, panNow = -1;
      var drumOff = {}; // bateria: fim de cada peça, para não sobrepor a mesma nota
      var LST = notes[c.id];
      LST.forEach(function (nt, i) {
        var t0 = tick(nt.t), t1 = Math.max(t0 + 1, tick(nt.end));
        var nx = LST[i + 1];
        if (nx && !nt.dac) { var tn = tick(nx.t); if (tn <= t0) return; if (t1 > tn) t1 = tn; }
        var dur = (nt.end - nt.t) / SR;
        var drum = mc === 9 || (nt.tb && nt.tb.role === 'Percussão');
        if (drum) {
          var dn = nt.dac ? dacNote(nt.dac) : nt.noise ? noiseDrum(nt.noise, dur) : tonalDrum(nt.n);
          if (!dn) return;
          var dt1 = t0 + Math.max(12, Math.min(t1 - t0, Math.round(0.25 / spb * PPQ)));
          var prev = drumOff[dn];
          if (prev) { if (prev.tick > t0) prev.tick = t0; if (prev.tick <= prev.on) { prev.tick = prev.on + 1; if (prev.tick > t0) return; } }
          add(t0, [0x99, dn, vel(nt.dac ? nt.v * (drumCls.loud[nt.dac] || 1) : nt.v)]); add(dt1, [0x89, dn, 0]); count++;
          drumOff[dn] = E[E.length - 1]; drumOff[dn].on = t0;
          return;
        }
        var pg = program(nt.tb);
        if (pg !== prog) { add(t0, [0xC0 | mc, pg]); prog = pg; }
        if (nt.pan !== undefined && nt.pan !== panNow) { add(t0, [0xB0 | mc, 10, nt.pan]); panNow = nt.pan; }
        if (exprNow !== 127) { add(t0, [0xB0 | mc, 11, 127]); exprNow = 127; }
        var key = clamp(Math.round(nt.n), 0, 127);
        function bendFor(n) { return clamp(Math.round(8192 + (n - key) / 12 * 8192), 0, 16383); }
        var bd = bendFor(nt.n);
        if (Math.abs(bd - bendNow) > 3) { add(t0, [0xE0 | mc, bd & 127, bd >> 7]); bendNow = bd; }
        add(t0, [0x90 | mc, key, vel(nt.v)]); count++;
        var curKey = key, vOn = nt.v;
        nt.ev.forEach(function (e) {
          var tk = Math.min(Math.max(t0, tick(e.t)), t1);
          if (e.n !== undefined) {
            if (Math.abs(e.n - curKey) > 11.5) { // passou do alcance do bend: começa outra nota
              add(tk, [0x80 | mc, curKey, 0]);
              curKey = key = clamp(Math.round(e.n), 0, 127);
              var b2 = bendFor(e.n); add(tk, [0xE0 | mc, b2 & 127, b2 >> 7]); bendNow = b2;
              add(tk, [0x90 | mc, curKey, vel(vOn)]); count++;
            } else {
              var b = bendFor(e.n);
              if (Math.abs(b - bendNow) > 3) { add(tk, [0xE0 | mc, b & 127, b >> 7]); bendNow = b; }
            }
          } else if (e.k === 'vol') {
            var x = clamp(Math.round(127 * Math.sqrt(e.v / Math.max(vOn, 1e-4))), 0, 127);
            if (Math.abs(x - exprNow) >= 2) { add(tk, [0xB0 | mc, 11, x]); exprNow = x; }
          } else if (e.k === 'pan') {
            if (e.pan !== panNow) { add(tk, [0xB0 | mc, 10, e.pan]); panNow = e.pan; }
          }
        });
        add(t1, [0x80 | mc, curKey, 0]);
      });
      // (os eventos já entram em ordem: o fim de uma nota vem antes do início da próxima no mesmo tick)
      tracks.push(track(E));
    });

    var hdr = [0x4D, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, (tracks.length >> 8) & 255, tracks.length & 255, (PPQ >> 8) & 255, PPQ & 255];
    var total = hdr.length; tracks.forEach(function (t) { total += t.length; });
    var out = new Uint8Array(total), pos = 0;
    out.set(hdr, pos); pos += hdr.length;
    tracks.forEach(function (t) { out.set(t, pos); pos += t.length; });
    return { bytes: out, bpm: bpm, tempoDetectado: !!tp, notas: count, trilhas: chans.length };
  }

  function fileName(res, fallback) {
    var n = (res.info && res.info.title) || fallback || 'musica';
    return n.replace(/\.(vgm|vgz)$/i, '').replace(/[\\\/:*?"<>|]+/g, '_').trim() + '.mid';
  }

  return { build: build, fileName: fileName };
})();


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
