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
  var SIDPLAYER1 = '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';
  function musDetecta(b) {
    if (!b || b.length < 8) return -1;
    var v1 = 8 + (b[2] | (b[3] << 8)), v2 = v1 + (b[4] | (b[5] << 8)), v3 = v2 + (b[6] | (b[7] << 8));
    if (v3 > b.length) return -1;
    var hlt = function (o) { return o >= 2 && ((b[o - 2] << 8) | b[o - 1]) === 0x14F; };
    return hlt(v1) && hlt(v2) && hlt(v3) ? v3 : -1;
  }
  var SIDPLAYER2 = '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';   // o da 2ª parte (.str): toca no segundo SID, em $D500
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
