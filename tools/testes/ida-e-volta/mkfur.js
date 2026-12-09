// Gerador de módulos .fur de teste (Registro Gamer).
// Escreve um .fur (formato 228, o mesmo do conversor) a partir de uma especificação:
// { sysId, chans, names, shorts, hz, speed, patLen, flags, ins:[...], smp:[...], cells:[[ch,row,{note,ins,vol,fx}]], sections:[{name,row}] }
// nota: 0-179 (C-4 = 108), 180 = OFF, 181 = release (===), 182 = macro release
'use strict';
function Wr() { this.b = new Uint8Array(1 << 16); this.n = 0; }
Wr.prototype.need = function (k) { if (this.n + k <= this.b.length) return; var nb = new Uint8Array(Math.max(this.b.length * 2, this.n + k + 1024)); nb.set(this.b.subarray(0, this.n)); this.b = nb; };
Wr.prototype.c = function (v) { this.need(1); this.b[this.n++] = v & 255; };
Wr.prototype.s = function (v) { this.c(v); this.c(v >> 8); };
Wr.prototype.i = function (v) { this.c(v); this.c(v >> 8); this.c(v >> 16); this.c(v >>> 24); };
Wr.prototype.f = function (v) { var a = new DataView(new ArrayBuffer(4)); a.setFloat32(0, v, true); for (var k = 0; k < 4; k++) this.c(a.getUint8(k)); };
Wr.prototype.tag = function (t) { for (var k = 0; k < t.length; k++) this.c(t.charCodeAt(k)); };
Wr.prototype.str = function (t) { var u = unescape(encodeURIComponent(t || '')); for (var k = 0; k < u.length; k++) this.c(u.charCodeAt(k)); this.c(0); };
Wr.prototype.bytes = function (a) { this.need(a.length); this.b.set(a, this.n); this.n += a.length; };
Wr.prototype.patchI = function (at, v) { var s = this.n; this.n = at; this.i(v); this.n = s; };
Wr.prototype.out = function () { return this.b.slice(0, this.n); };
Wr.prototype.block = function (t) { this.tag(t); var at = this.n; this.i(0); return at; };
Wr.prototype.end = function (at) { this.patchI(at, this.n - at - 4); };
function patchS(w, a) { var s = w.n, len = s - a - 2; w.n = a; w.s(len); w.n = s; }

function macros(w, mac) {
  if (!mac || !mac.length) return;
  w.tag('MA'); var a = w.n; w.s(0); w.s(8);
  mac.forEach(function (m) {
    // [código, valores, loop, release, tamanho (0 = 8 bits, 1 = 8 com sinal, 2 = 16 com sinal, 3 = 32)]
    var ws = m[4] || 0;
    w.c(m[0]); w.c(m[1].length); w.c(m[2] == null ? 255 : m[2]); w.c(m[3] == null ? 255 : m[3]); w.c(0); w.c(ws << 6); w.c(0); w.c(1);
    m[1].forEach(function (v) { if (ws === 3) w.i(v); else if (ws === 2) w.s(v); else w.c(v); });
  });
  w.c(255); patchS(w, a);
}
function insBlock(w, I) {
  var at = w.block('INS2'); w.s(228);
  var a;
  w.s(I.it); w.tag('NA'); a = w.n; w.s(0); w.str(I.name); patchS(w, a);
  if (I.smp != null) { w.tag('SM'); a = w.n; w.s(0); w.s(I.smp); w.c(2); w.c(0); patchS(w, a); }
  if (I.fm) {
    // FM (OPN/OPM): ordem dos operadores do Furnace (registradores +0, +8, +4, +12 aparecem como 1, 2, 3, 4)
    var F = I.fm, en = 0; F.ops.forEach(function (o, k) { if (!o.off) en |= 16 << k; });
    w.tag('FM'); a = w.n; w.s(0);
    // (OPL/OPLL: F.opCount 2 ou 4, F.b3 = byte 3 (32 = 4 operadores, bits 0-4 = instrumento de fábrica do OPLL);
    // operador com ksr, sus, vib, ksl, egt, ws e ssg (no OPLL o bit 3 do ssg é o EGT))
    var oc = F.opCount || 4;
    w.c(en | oc); w.c(((F.alg & 7) << 4) | (F.fb & 7)); w.c(((F.ams & 3) << 3) | (F.fms & 7)); w.c(F.b3 != null ? F.b3 : 0x20); w.c(0);
    F.ops.slice(0, oc).forEach(function (o) {
      w.c((o.ksr ? 128 : 0) | (((o.dt || 0) & 7) << 4) | (o.mult & 15)); w.c((o.sus ? 128 : 0) | (o.tl & 127)); w.c((((o.rs || 0) & 3) << 6) | (o.vib ? 32 : 0) | (o.ar & 31));
      w.c((o.am ? 128 : 0) | (((o.ksl || 0) & 3) << 5) | (o.dr & 31)); w.c((o.egt ? 128 : 0) | ((o.kvs != null ? o.kvs : 2) << 5) | ((o.d2r || 0) & 31)); w.c(((o.sl & 15) << 4) | (o.rr & 15));
      w.c((o.ssg || 0) & 15); w.c((((o.dt2 || 0) & 3) << 3) | ((o.ws || 0) & 7));   // DT2 (YM2151) nos bits 3-4 do último byte; forma de onda do OPL nos bits 0-2
    });
    patchS(w, a);
  }
  if (I.sn) {
    var n = I.sn;
    w.tag('SN'); a = w.n; w.s(0);
    w.c((n.d << 4) | n.a); w.c((n.s << 5) | n.r); w.c((n.useEnv ? 16 : 0) | (n.sus ? 8 : 0) | n.gm); w.c(n.gain); w.c(n.d2 || 0);
    patchS(w, a);
  }
  macros(w, I.mac);
  w.tag('EN');
  w.end(at);
}
function sampleBlock(w, s) {
  var at = w.block('SMP2');
  w.str(s.name);
  var n = s.data.length;
  w.i(n); w.i(s.rate); w.i(s.c4 || s.rate);
  w.c(s.depth || 16); w.c(s.mode || 0); w.c(0); w.c(0);
  if (s.loop != null && s.loop >= 0) { w.i(s.loop); w.i(s.loopEnd || n); } else { w.i(-1); w.i(-1); }
  for (var k = 0; k < 4; k++) w.i(-1);
  if (s.depth === 8) { for (var j = 0; j < n; j++) w.c(s.data[j]); } else { for (var j = 0; j < n; j++) w.s(s.data[j]); }
  w.end(at);
}

function build(S) {
  var patLen = S.patLen || 64, chans = S.chans;
  var lastRow = 0; S.cells.forEach(function (c) { lastRow = Math.max(lastRow, c[1]); });
  var nOrd = Math.floor(lastRow / patLen) + 1;
  var grid = []; for (var c = 0; c < chans; c++) grid.push(new Map());
  S.cells.forEach(function (x) { var m = grid[x[0]], o = m.get(x[1]) || { fx: [] }; var v = x[2]; if (v.note != null) o.note = v.note; if (v.ins != null) o.ins = v.ins; if (v.vol != null) o.vol = v.vol; if (v.fx) o.fx = o.fx.concat(v.fx); m.set(x[1], o); });
  // fim: FF00 na última linha
  var fin = grid[0].get(lastRow) || { fx: [] }; fin.fx = fin.fx.concat([[0xFF, 0]]); grid[0].set(lastRow, fin);
  var fxCols = []; for (c = 0; c < chans; c++) { var mx = 1; grid[c].forEach(function (x) { mx = Math.max(mx, x.fx.length); }); if (mx > 8) throw new Error('mais de 8 efeitos na linha (canal ' + c + ')'); fxCols.push(mx); }
  var pats = [], orders = [];
  for (c = 0; c < chans; c++) {
    orders.push([]);
    for (var o = 0; o < nOrd; o++) {
      var pw = new Wr(), skip = 0;
      var flush = function () { while (skip > 0) { if (skip === 1) { pw.c(0); skip = 0; } else { var k = Math.min(skip, 128); pw.c(0x80 | (k - 2)); skip -= k; } } };
      for (var r = 0; r < patLen; r++) {
        var x = grid[c].get(o * patLen + r);
        if (!x || (x.note == null && x.ins == null && x.vol == null && !x.fx.length)) { skip++; continue; }
        flush();
        var mask = 0, em = 0;
        if (x.note != null) mask |= 1; if (x.ins != null) mask |= 2; if (x.vol != null) mask |= 4;
        x.fx.forEach(function (_, k) { em |= 3 << (k * 2); });
        if (em & 0xFF) mask |= 32; if (em & 0xFF00) mask |= 64;
        pw.c(mask); if (mask & 32) pw.c(em & 0xFF); if (mask & 64) pw.c(em >> 8);
        if (mask & 1) pw.c(x.note); if (mask & 2) pw.c(x.ins); if (mask & 4) pw.c(x.vol);
        x.fx.forEach(function (f) { pw.c(f[0]); pw.c(f[1]); });
      }
      pw.c(0xFF);
      pats.push({ ch: c, idx: o, body: pw.out() }); orders[c].push(o);
    }
  }
  var w = new Wr();
  w.tag('-Furnace module-'); w.s(228); w.s(0); var infoPtrAt = w.n; w.i(0); w.i(0); w.i(0);
  w.patchI(infoPtrAt, w.n);
  var ib = w.block('INFO');
  w.c(0); w.c(S.speed); w.c(S.speed); w.c(1);
  w.f(S.hz);
  w.s(patLen); w.s(nOrd);
  w.c(4); w.c(16);
  w.s(S.ins.length); w.s(0); w.s(S.smp.length);
  w.i(pats.length);
  var k;
  var SY = S.systems || [{ id: S.sysId, flags: S.flags }];
  for (k = 0; k < 32; k++) w.c(k < SY.length ? SY[k].id : 0);
  for (k = 0; k < 32; k++) w.c(64);
  for (k = 0; k < 32; k++) w.c(0);
  var flagPtr = w.n; for (k = 0; k < 32; k++) w.i(0);
  w.str(S.title || 'Teste'); w.str('Registro Gamer');
  w.f(440);
  [0, 2, 2, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1].forEach(function (v) { w.c(v); });
  var insPtr = w.n; for (k = 0; k < S.ins.length; k++) w.i(0);
  var smpPtr = w.n; for (k = 0; k < S.smp.length; k++) w.i(0);
  var patPtr = w.n; for (k = 0; k < pats.length; k++) w.i(0);
  for (c = 0; c < chans; c++) for (o = 0; o < nOrd; o++) w.c(orders[c][o]);
  for (c = 0; c < chans; c++) w.c(fxCols[c]);
  for (c = 0; c < chans; c++) w.c(3);
  for (c = 0; c < chans; c++) w.c(0);
  for (c = 0; c < chans; c++) w.str(S.names[c]);
  for (c = 0; c < chans; c++) w.str(S.shorts[c]);
  w.str((S.sections || []).map(function (s) { return s.row + ': ' + s.name; }).join('\n'));
  w.f(1);
  [0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1, 4, 0, 0, 1, 1, 0, 0, 0, 0, 2, 0, 1, 0, 0, 0].forEach(function (v) { w.c(v); });
  w.s(150); w.s(150);
  w.str(''); w.str(''); w.c(0); w.c(0); w.c(0); w.c(0);
  w.str(S.system || ''); w.str(''); w.str(''); w.str(''); w.str(''); w.str('');
  SY.forEach(function () { w.f(1); w.f(0); w.f(1); });
  w.i(0); w.c(1);
  for (k = 0; k < 8; k++) w.c(0);
  w.c(1); for (k = 0; k < 16; k++) w.c(k === 0 ? S.speed : 0);
  w.c(0);
  var adirPtr = w.n; w.i(0); w.i(0); w.i(0);
  w.end(ib);
  for (k = 0; k < 3; k++) { w.patchI(adirPtr + k * 4, w.n); var ab = w.block('ADIR'); w.i(0); w.end(ab); }
  SY.forEach(function (y, j) { if (y.flags) { w.patchI(flagPtr + j * 4, w.n); var fbk = w.block('FLAG'); w.str(y.flags + '\n'); w.end(fbk); } });
  S.ins.forEach(function (I, j) { w.patchI(insPtr + j * 4, w.n); insBlock(w, I); });
  S.smp.forEach(function (s, j) { w.patchI(smpPtr + j * 4, w.n); sampleBlock(w, s); });
  pats.forEach(function (p, j) { w.patchI(patPtr + j * 4, w.n); var pb = w.block('PATN'); w.c(0); w.c(p.ch); w.s(p.idx); w.str(''); w.bytes(p.body); w.end(pb); });
  return w.out();
}
module.exports = { build: build };
