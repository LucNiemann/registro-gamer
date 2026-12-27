// Registro Gamer — importação dos formatos raros no Tracker e no Chiptune Studio
// Cada formato vira algo que o leitor já conhece: os trackers do ZX Spectrum e do Sam Coupé, um VGM (rg-zx.wasm); os
// módulos que só o OpenMPT abre, um IT (rg-mo3.js); os formatos do Amiga, o registro do que a Paula tocou (rg-raros.wasm).
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
(function () {
  'use strict';
  var ZX = /\.(asc|as0|ayc|ftc|gtr|psc|pt1|pt2|sqt|stc|st1|st3|ts|tfc|tfd|tf0|cop)$/i, OMPT = /\.(667|dsym|fmt|gtk|gt2|symmod|fst|itp|pt36|sfx2|stk|oxm|mdz|mdr|s3z|xmz|itz|mptmz|uax|cba|etx|gmc|puma|tcb|unic|rtm)$/i, RAROS = /\.(mdat|tfx|tfmx|tfmxpro|tfhd|hip|hipc|hip7|s7g|sog|soc|mcmd|aam|adsc|amc|aon|aon4|aon8|aps|ash|ast|avp|bd|bds|bfc|bp|bp2|bp3|bsi|bss|bye|cin|core|dl|dl_deli|dln|dlm1|dlm2|dm|dm1|dm2|dmu|dmu2|dns|dp|dsc|dsr|dss|dum|dw|dwold|dz|dzp|ea|ems|emsv6|fc3|fc4|fred|fw|glue|gm|gray|hd|hot|is|is10|is20|jam|jb|jc|jcb|jcbo|jd|jmf|jo|jpn|jpnd|jt|kh|kim|lme|ma|max|mc|mco|mcr|mcmd_org|mg|mii|mk2|mkii|mkiio|ml|mm4|mm8|mmdc|mok|mon|mon_old|mso|mth|mug|mug2|mw|osp|pap|powt|psa|pt|pvp|qc|qpa|rh|rho|riff|rjp|rk|rkb|s-c|sa|sas|sb|scn|scr|scumm|sct|sd2|sdr|sg|sid1|sid2|sj|sjs|sm|sm1|sm2|sm3|smn|smpro|smus|snk|snx|sonic|spl|ss|st|sun|syn|synmod|thm|tiny|tme|tmk|tpu|trc|tro|tron|tronic|vss|wb|zm|sndmon)$/i, PRE = /^(mdat|tfx|tfmx|tfmxpro|tfhd|hip|hipc|hip7|s7g|sog|soc|mcmd|aam|adsc|amc|aon|aon4|aon8|aps|ash|ast|avp|bd|bds|bfc|bp|bp2|bp3|bsi|bss|bye|cin|core|dl|dl_deli|dln|dlm1|dlm2|dm|dm1|dm2|dmu|dmu2|dns|dp|dsc|dsr|dss|dum|dw|dwold|dz|dzp|ea|ems|emsv6|fc3|fc4|fred|fw|glue|gm|gray|hd|hot|is|is10|is20|jam|jb|jc|jcb|jcbo|jd|jmf|jo|jpn|jpnd|jt|kh|kim|lme|ma|max|mc|mco|mcr|mcmd_org|mg|mii|mk2|mkii|mkiio|ml|mm4|mm8|mmdc|mok|mon|mon_old|mso|mth|mug|mug2|mw|osp|pap|powt|psa|pt|pvp|qc|qpa|rh|rho|riff|rjp|rk|rkb|s-c|sa|sas|sb|scn|scr|scumm|sct|sd2|sdr|sg|sid1|sid2|sj|sjs|sm|sm1|sm2|sm3|smn|smpro|smus|snk|snx|sonic|spl|ss|st|sun|syn|synmod|thm|tiny|tme|tmk|tpu|trc|tro|tron|tronic|vss|wb|zm|sndmon|md|dat|ps|tf|tw|two|one|ex|sc)\./i;
  var CONHECIDOS = /\.(mod|s3m|xm|it|mptm|vgm|vgz|nsf|spc|sid|fur|dmf|med|okt|ahx|hvl)$/i, V = 1, prom = {};
  function base(n) { return String(n || '').split(/[\/\\]/).pop(); }
  function tipo(n) {
    n = base(n); if (ZX.test(n)) return 'zx'; if (OMPT.test(n)) return 'ompt'; if (RAROS.test(n)) return 'raros';
    return !CONHECIDOS.test(n) && PRE.test(n) ? 'raros' : null;
  }
  function carrega(arq, nome, v) {
    if (!prom[arq]) prom[arq] = new Promise(function (ok, no) {
      var sc = document.createElement('script'); sc.src = arq + '.js?v=' + v;
      sc.onload = function () { window[nome]({ print: function () {}, printErr: function () {}, locateFile: function (f) { return f + '?v=' + v; } }).then(ok, no); };
      sc.onerror = function () { prom[arq] = null; no(new Error('não consegui carregar o leitor')); };
      document.head.appendChild(sc);
    });
    return prom[arq];
  }
  function txt(M, s) { var n = M.lengthBytesUTF8(s) + 1, p = M._malloc(n); M.stringToUTF8(s, p, n); return p; }
  function zx(u8, ext) {
    return carrega('rg-zx', 'RGZX', 1).then(function (M) {
      var p = M._malloc(u8.length), e = txt(M, ext), n = 0; M.HEAPU8.set(u8, p);
      try { n = M._zx_vgm(p, u8.length, e); } catch (x) { prom['rg-zx'] = null; }
      M._free(p); M._free(e); return n ? M.HEAPU8.slice(M._zx_dados(), M._zx_dados() + n) : null;
    });
  }
  function ompt(u8) {
    return carrega('rg-mo3', 'RGMO3', 2).then(function (M) {
      var p = M._malloc(u8.length); M.HEAPU8.set(u8, p); var q = M._mo3_para_it(p, u8.length); M._free(p);
      return q ? M.HEAPU8.slice(q, q + M._mo3_tamanho()) : null;
    });
  }
  // música em vários arquivos: o motor responde "FALTA:nomes" e eles são pedidos a vizinho(nome) → Promise<Uint8Array>
  function raros(u8, nome, vizinho, trk) {
    return carrega('rg-raros', 'RGRAROS', 1).then(function (M) {
      var tem = [], ped = {}, volta = 0, enc = new TextEncoder();
      function bloco(fim) {
        var l = [[enc.encode(nome), u8]].concat(tem), n = 5; l.forEach(function (x) { n += 8 + x[0].length + x[1].length; });
        var o = new Uint8Array(n), dv = new DataView(o.buffer), p = 5; o.set([82, 71, 80, 75, fim ? 1 : 0]);
        l.forEach(function (x) { dv.setUint32(p, x[0].length, true); dv.setUint32(p + 4, x[1].length, true); o.set(x[0], p + 8); o.set(x[1], p + 8 + x[0].length); p += 8 + x[0].length + x[1].length; });
        return o;
      }
      function abre(b) {
        var nm = txt(M, nome), p = M._malloc(b.length); M.HEAPU8.set(b, p); M._rgx_clear_files(); var r = M._rgx_open(nm, p, b.length, 44100); M._free(nm); M._free(p);
        if (!r) return Promise.resolve(true);
        var e = M.UTF8ToString(M._rgx_str(4)); if (e.indexOf('FALTA:') !== 0) return Promise.resolve(false);
        var fila = e.slice(6).split('\n').filter(function (x) { return x && !ped[x.toLowerCase()]; }).slice(0, 60), antes = tem.length;
        return fila.reduce(function (pr, x) { ped[x.toLowerCase()] = 1; return pr.then(function () { return vizinho(x); }).then(function (a) { if (a) tem.push([enc.encode(base(x)), a]); }, function () {}); }, Promise.resolve())
          .then(function () { return abre(bloco(tem.length === antes || ++volta > 5)); });
      }
      return abre(u8).then(function (ok) {
        if (!ok) return null;
        trk = trk > 0 && trk < M._rgx_tracks() ? trk : 0;
        var ip = M._rgx_info(trk) >> 3, h = M.HEAPF64, d = h[ip + 3] > 0 ? h[ip + 1] + h[ip + 2] : h[ip], secs = Math.min(300, d > 0 ? d / 1000 : 180), k = M._rgx_rip(trk, secs);
        var na = k > 0 ? M._rgx_rip_tab_n() : 0, inf = { song: M.UTF8ToString(M._rgx_str(0)), author: M.UTF8ToString(M._rgx_str(1)), game: '', system: M.UTF8ToString(M._rgx_str(2)) };
        if (!na || na > 400) { M._rgx_close(); return { mistura: true, sis: inf.system }; }   // o tocador mistura as vozes por programa: não há notas para ler
        var r = { kind: 'paula', formato: inf.system.replace(/^Amiga \((.*)\)$/, '$1'), log: new Float64Array(M.HEAPF64.buffer, M._rgx_rip_log(), k * 4).slice(),
          blob: M.HEAPU8.slice(M._rgx_rip_bloco(), M._rgx_rip_bloco() + M._rgx_rip_bloco_n()), tab: Array.prototype.slice.call(new Float64Array(M.HEAPF64.buffer, M._rgx_rip_tab(), na * 4)), info: inf, seconds: secs, loopAt: h[ip + 3] > 0 && d <= 300000 ? h[ip + 1] / 1000 : -1 };
        M._rgx_close(); return r;
      });
    });
  }
  // → { u8, name, rip, formato } para o RGVGM.parse; null se não é daqui
  function le(u8, nome, vizinho, trk) {
    var n = base(nome), t = tipo(n), ext = (/\.([^.]+)$/.exec(n) || [])[1] || '';
    function erro(m) { throw new Error(m || 'formato não suportado'); }
    if (t === 'zx') return zx(u8, ext.toLowerCase()).then(function (v) { return v ? { u8: v, name: n + '.vgm', formato: ext.toUpperCase() } : /^ts$/i.test(ext) ? { como: n + '.pt3' } : erro(); });   // TurboSound com dois PT3: o leitor de PT3
    if (t === 'ompt') return ompt(u8).then(function (v) { return v ? { u8: v, name: n + '.it', formato: ext.toUpperCase() } : raros(u8, n, vizinho, trk).then(function (r) { return r && r.kind ? { u8: u8, name: n, rip: r, formato: r.formato } : erro(); }); });
    return raros(u8, n, vizinho, trk).then(function (r) {
      if (!r) erro(); if (r.mistura) erro('este formato (' + r.sis + ') mistura as vozes por programa: toca no player, mas ainda não dá para importar');
      return { u8: u8, name: n, rip: r, formato: r.formato };
    });
  }
  // GoatTracker (.sng): vira .sid (rg-goat.wasm)
  function goat(u8) {
    var q = carrega('rg-goat', 'RGGOAT', 1); prom['rg-goat'] = null;   // o conversor guarda estado: um novo a cada música
    return q.then(function (M) { M.FS.writeFile('/m.sng', u8); M._gt_sid(); return M.FS.readFile('/m.sid'); });
  }
  // extensões de mais de um dono: sng do GoatTracker, psm e stp do ZX Spectrum (as outras são módulos com samples)
  function psmZx(u8, nome) { var e = /\.(psm|stp|sng)$/i.exec(nome || ''); if (!e) return false; var m = String.fromCharCode(u8[0], u8[1], u8[2], u8[3]); if (/sng/i.test(e[1])) return m.slice(0, 3) === 'GTS'; return e[1].toLowerCase() === 'psm' ? m !== 'PSM ' && m !== 'PSM\xFE' : m !== 'STP3'; }
  window.RGRAROSIMP = { tipo: tipo, semTipo: function (n) { var m = PRE.exec(n); return m && !/\.[a-z0-9]{2,4}$/i.test(n.slice(m[0].length)) ? n.slice(m[0].length) : n.replace(/\.[^.]+$/, ''); }, le: le, psmZx: psmZx, zx: function (u8, nome) { if (/\.sng$/i.test(nome)) return goat(u8).then(function (s) { return { u8: s, como: base(nome) + '.sid' }; }); var e = /\.([^.]+)$/.exec(nome)[1].toLowerCase(); return zx(u8, e).then(function (v) { if (!v) throw new Error('formato não suportado'); return { u8: v, name: base(nome) + '.vgm', formato: e.toUpperCase() }; }); } };
})();
