// Registro Gamer — importação dos formatos raros no Tracker e no Chiptune Studio
// Cada formato vira algo que o leitor já conhece: os trackers do ZX Spectrum e do Sam Coupé, um VGM (rg-zx.wasm); os
// módulos que só o OpenMPT abre, um IT (rg-mo3.js); os formatos do Amiga, o registro do que a Paula tocou (rg-raros.wasm).
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
(function () {
  'use strict';
  var ZX = /\.(asc|as0|ayc|ftc|gtr|psc|pt1|pt2|sqt|stc|st1|st3|ts|tfc|tfd|tf0|cop|vt2|stp2|st11|st13|zxs)$/i, OMPT = /\.(667|dsym|fmt|gtk|gt2|symmod|fst|itp|pt36|sfx2|stk|oxm|mdz|mdr|s3z|xmz|itz|mptmz|uax|cba|etx|gmc|puma|tcb|unic|rtm|as3m)$/i, RAROS = /\.(mdat|tfx|tfmx|tfmxpro|tfhd|hip|hipc|hip7|s7g|sog|soc|mcmd|aam|adsc|amc|aon|aon4|aon8|aps|ash|ast|avp|bd|bds|bfc|bp|bp2|bp3|bsi|bss|bye|cin|core|dl|dl_deli|dln|dlm1|dlm2|dm|dm1|dm2|dmu|dmu2|dns|dp|dsc|dsr|dss|dum|dw|dwold|dz|dzp|ea|ems|emsv6|fc3|fc4|fred|fw|glue|gm|gray|hd|hot|is|is10|is20|jam|jb|jc|jcb|jcbo|jd|jmf|jo|jpn|jpnd|jt|kh|kim|lme|ma|max|mc|mco|mcr|mcmd_org|mg|mii|mk2|mkii|mkiio|ml|mm4|mm8|mmdc|mok|mon|mon_old|mso|mth|mug|mug2|mw|osp|pap|powt|psa|pt|pvp|qc|qpa|rh|rho|riff|rjp|rk|rkb|s-c|sa|sas|sb|scn|scr|scumm|sct|sd2|sdr|sg|sid1|sid2|sj|sjs|sm|sm1|sm2|sm3|smn|smpro|smus|snk|snx|sonic|spl|ss|st|sun|syn|synmod|thm|tiny|tme|tmk|tpu|trc|tro|tron|tronic|vss|wb|zm|sndmon|opi|ovi|ozi|eup|sgc|prt|sc68|hst|4v|4q|mfp|pac|ssmith|mtp|ntg|amad|fxm|skm|madk|uni|mad)$/i, PRE = /^(mdat|tfx|tfmx|tfmxpro|tfhd|hip|hipc|hip7|s7g|sog|soc|mcmd|aam|adsc|amc|aon|aon4|aon8|aps|ash|ast|avp|bd|bds|bfc|bp|bp2|bp3|bsi|bss|bye|cin|core|dl|dl_deli|dln|dlm1|dlm2|dm|dm1|dm2|dmu|dmu2|dns|dp|dsc|dsr|dss|dum|dw|dwold|dz|dzp|ea|ems|emsv6|fc3|fc4|fred|fw|glue|gm|gray|hd|hot|is|is10|is20|jam|jb|jc|jcb|jcbo|jd|jmf|jo|jpn|jpnd|jt|kh|kim|lme|ma|max|mc|mco|mcr|mcmd_org|mg|mii|mk2|mkii|mkiio|ml|mm4|mm8|mmdc|mok|mon|mon_old|mso|mth|mug|mug2|mw|osp|pap|powt|psa|pt|pvp|qc|qpa|rh|rho|riff|rjp|rk|rkb|s-c|sa|sas|sb|scn|scr|scumm|sct|sd2|sdr|sg|sid1|sid2|sj|sjs|sm|sm1|sm2|sm3|smn|smpro|smus|snk|snx|sonic|spl|ss|st|sun|syn|synmod|thm|tiny|tme|tmk|tpu|trc|tro|tron|tronic|vss|wb|zm|sndmon|opi|ovi|ozi|eup|sgc|prt|sc68|hst|4v|4q|mfp|md|dat|ps|tf|tw|two|one|ex|sc)\./i;
  // tocados pelo UADE com o tocador de cada formato; convertidos pelo Arkos Tracker 3; e pelo rg-mais (rg-comum.js)
  var UADE = /\.(ymst|uds|lion|arp|jpo|jpold|fp|dh|pn|doda|cm|qts|hn|mtp2|dmu3)$/i, PREU = /^(ymst|uds|lion|arp|jpo|jpold|fp|dh|pn|doda|cm|qts|mtp2|dmu3)\./i, AT3 = /\.(sks|128|chp|wyz)$/i, CONV = /\.(ned|mgb|omf|mxm|cym|strc|fls|fmf|ftf|d01|sig|lem|cal|vib|edl|mgs|mbm|mpk|opx)$/i, APELIDO = { psid: 'sid', rsid: 'sid', emul: 'ay', as3m: 's3m' };
  var CONHECIDOS = /\.(mod|s3m|xm|it|mptm|vgm|vgz|nsf|spc|sid|fur|dmf|med|okt|ahx|hvl)$/i, V = 1, prom = {};
  function base(n) { return String(n || '').split(/[\/\\]/).pop(); }
  function tipo(n) {
    n = base(n); if (/\.(ptk|ntk)$/i.test(n)) return 'ptk'; if (/\.(xrns|bbsong)$/i.test(n)) return 'solo'; if (/\.psy$/i.test(n)) return 'psy'; if (/\.aks$/i.test(n)) return 'aks'; if (/\.(cus|cust)$|^(cus|cust)\./i.test(n)) return 'uade'; if (/\.gbr$/i.test(n)) return 'gbr'; if (/\.(psid|rsid|emul|as3m)$/i.test(n)) return 'apelido'; if (AT3.test(n)) return 'at3'; if (CONV.test(n)) return 'conv'; if (UADE.test(n) || !CONHECIDOS.test(n) && PREU.test(n)) return 'uade'; if (ZX.test(n)) return 'zx'; if (OMPT.test(n)) return 'ompt'; if (RAROS.test(n)) return 'raros';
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
  function comum() {
    if (window.RGCOMUM) return Promise.resolve(window.RGCOMUM);
    return prom.comum || (prom.comum = new Promise(function (ok, no) { var sc = document.createElement('script'); sc.src = 'rg-comum.js?v=1'; sc.onload = function () { ok(window.RGCOMUM); }; sc.onerror = function () { prom.comum = null; no(new Error('não consegui carregar o leitor')); }; document.head.appendChild(sc); }));
  }
  // o formato vira outro que o leitor já conhece: VGM, NSF, GBS, D00, MOD, XM ou DSM (este, pelo OpenMPT)
  function conv(q, u8, n, ext, vizinho, trk) {
    return Promise.all([comum(), q === 'at3' ? carrega('rg-at3', 'RGAT3', 1) : carrega('rg-mais', 'RGMAIS', 1)]).then(function (a) {
      return a[0].converte(a[1], q, ext, u8, n, function (x) { return Promise.resolve().then(function () { return vizinho(x); }).catch(function () { return null; }); });
    }).then(function (c) {
      var d = c.ext === 'vgm' && trk > 0 && trk < c.n ? c.faz(trk) : c.faz(0);
      return c.ext === 'dsm' ? ompt(d).then(function (v) { if (!v) throw new Error('formato não suportado'); return { u8: v, name: n + '.it', formato: ext.toUpperCase() }; }) : /^(nsf|gbs|d00)$/.test(c.ext) ? { u8: d, como: n + '.' + c.ext } : { u8: d, name: n + '.' + c.ext, formato: ext.toUpperCase() };
    });
  }
  function txt(M, s) { var n = M.lengthBytesUTF8(s) + 1, p = M._malloc(n); M.stringToUTF8(s, p, n); return p; }
  function zx(u8, ext) {
    return carrega('rg-zx', 'RGZX', 2).then(function (M) {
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
  function raros(u8, nome, vizinho, trk, qual) {
    return (qual ? carrega('rg-uade', 'RGUADE', 2) : carrega('rg-raros', 'RGRAROS', 3)).then(function (M) {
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
      // no UADE o tocador de cada formato (e o arquivo que falta) é buscado e a música, aberta de novo
      return (qual ? comum().then(function (C) { return C.abreUade(M, nome, function (x) { return Promise.resolve(vizinho(x)).catch(function () { return null; }); }, function () { return abre(u8).then(function (ok) { if (!ok) throw new Error('formato não suportado'); return ok; }); }); }) : abre(u8)).then(function (ok) {
        if (!ok) return null;
        if (M._rgx_mod_n()) { var md = M.HEAPU8.slice(M._rgx_mod(), M._rgx_mod() + M._rgx_mod_n()), sm = M.UTF8ToString(M._rgx_str(2)); M._rgx_close(); return { mod: md, formato: sm.replace(/^.*\((.*)\)$/, '$1') }; }
        trk = trk > 0 && trk < M._rgx_tracks() ? trk : 0;
        var ip = M._rgx_info(trk) >> 3, h = M.HEAPF64, d = h[ip + 3] > 0 ? h[ip + 1] + h[ip + 2] : h[ip], secs = Math.min(300, d > 0 ? d / 1000 : 180), k = M._rgx_rip(trk, secs);
        var na = k > 0 ? M._rgx_rip_tab_n() : 0, inf = { song: M.UTF8ToString(M._rgx_str(0)), author: M.UTF8ToString(M._rgx_str(1)), game: '', system: M.UTF8ToString(M._rgx_str(2)) };
        if (!(k > 0) || na > 400 || !na && !M._rgx_rip_chips()) { M._rgx_close(); return { mistura: true, sis: inf.system }; }   // o tocador mistura as vozes por programa: não há notas para ler
        var r = { kind: 'paula', chipPcm: M._rgx_rip_chip(), formato: inf.system.replace(/^.*\((.*)\)$/, '$1'), log: new Float64Array(M.HEAPF64.buffer, M._rgx_rip_log(), k * 4).slice(),
          blob: M.HEAPU8.slice(M._rgx_rip_bloco(), M._rgx_rip_bloco() + M._rgx_rip_bloco_n()), tab: Array.prototype.slice.call(new Float64Array(M.HEAPF64.buffer, M._rgx_rip_tab(), na * 4)), info: inf, seconds: secs, loopAt: h[ip + 3] > 0 && d <= 300000 ? h[ip + 1] / 1000 : -1 };
        M._rgx_close(); return r;
      });
    });
  }
  // → { u8, name, rip, formato } para o RGVGM.parse; null se não é daqui
  function le(u8, nome, vizinho, trk) {
    var n = base(nome), t = tipo(n), ext = (/\.([^.]+)$/.exec(n) || [])[1] || '';
    function erro(m) { throw new Error(m || 'formato não suportado'); }
    if (t === 'ptk') {   // ProTrekkr/NoiseTrekker: as notas, e cada instrumento gravado tocando sozinho; o .ptk que é MOD segue como MOD
      var m7 = String.fromCharCode.apply(null, u8.subarray(0, 7)); if (m7 !== 'PROTREK' && m7 !== 'TWNNSNG') return Promise.resolve({ como: n + '.mod' });
      return carrega('rg-ptk', 'RGPTK', 2).then(function (M) { return { u8: u8, name: n, rgx: M, formato: 'PTK' }; });
    }
    if (t === 'solo' || t === 'psy') return (t === 'psy' ? carrega('rg-psycle', 'RGPSYCLE', 1) : carrega('rg-raros', 'RGRAROS', 3)).then(function (M) { return { u8: u8, name: n, rgx: M, formato: ext.toUpperCase() }; });   // Renoise, Beepola e Psycle: também pelas notas
    if (t === 'aks') return carrega('rg-arkos', 'RGARKOS', 1).then(function (M) {   // Arkos Tracker: os registradores de cada PSG viram um VGM
      var nm = txt(M, n), p = M._malloc(u8.length); M.HEAPU8.set(u8, p); var r = M._rgx_open(nm, p, u8.length, 44100); M._free(nm); M._free(p); if (r) return conv('at3', u8, n, 'aks', vizinho, trk);
      var f = trk > 0 && trk < M._rgx_tracks() ? trk : 0; if (f) M._rgx_set_track(f); var d = M.HEAPF64[M._rgx_info(f) >> 3], ti = M.UTF8ToString(M._rgx_str(0));
      return M.vgm(f, Math.min(300, d > 0 ? d / 1000 : 180)).then(function (v) { M._rgx_close(); return { u8: v, name: (ti && !/^new song$/i.test(ti) ? ti : n.replace(/\.aks$/i, '')) + '.vgm', formato: 'AKS' }; });
    });
    if (t === 'uade') return raros(u8, n, vizinho, trk, true).then(function (r) { return r && r.kind ? { u8: u8, name: n, rip: r, formato: /^cust?$/i.test(ext) ? 'CUS' : ext.length < 6 ? ext.toUpperCase() : 'AMIGA' } : erro(); });
    if (t === 'apelido') return Promise.resolve({ como: n + '.' + APELIDO[ext.toLowerCase()] });
    if (t === 'at3' || t === 'conv') return conv(t, u8, n, ext.toLowerCase(), vizinho, trk);
    if (t === 'gbr') { var g = gbr(u8); return g ? Promise.resolve({ u8: g, como: n + '.gbs' }) : Promise.reject(new Error('formato não suportado')); }
    if (t === 'zx') return zx(u8, ext.toLowerCase()).then(function (v) { return v ? { u8: v, name: n + '.vgm', formato: ext.toUpperCase() } : /^ts$/i.test(ext) ? { como: n + '.pt3' } : erro(); });   // TurboSound com dois PT3: o leitor de PT3
    if (t === 'ompt') return ompt(u8).then(function (v) { return v ? { u8: v, name: n + '.it', formato: ext.toUpperCase() } : raros(u8, n, vizinho, trk).then(function (r) { return r && r.kind ? { u8: u8, name: n, rip: r, formato: r.formato } : erro(); }); });
    return raros(u8, n, vizinho, trk).then(function (r) { return r || raros(u8, n, vizinho, trk, true); }).then(function (r) {   // o que o motor de costume não abre: o tocador original, pelo UADE
      if (!r) erro(); if (r.mod) return { u8: r.mod, name: n + (String.fromCharCode.apply(null, r.mod.subarray(0, 15)) === 'Extended Module' ? '.xm' : '.mod'), formato: r.formato }; if (r.mistura) erro('este formato (' + r.sis + ') mistura as vozes por programa: toca no player, mas ainda não dá para importar');
      return { u8: u8, name: n, rip: r, formato: r.formato };
    });
  }
  // GBR (Game Boy): os bancos do cartucho, com os endereços da música → GBS
  function gbr(b) {
    if (b.length < 0x4020 || b[0] !== 71 || b[1] !== 66 || b[2] !== 82 || b[3] !== 70) return null;
    var rom = b.slice(0x20), n = Math.ceil(rom.length / 0x4000), vs = b[7] & 1, tm = b[7] & 2, tr = function (a, z) { if (a === z || a >= n || z >= n) return; var x = rom.slice(a * 0x4000, a * 0x4000 + 0x4000), y = rom.slice(z * 0x4000, z * 0x4000 + 0x4000); rom.set(x.subarray(0, Math.min(x.length, rom.length - z * 0x4000)), z * 0x4000); rom.set(y, a * 0x4000); };
    if (n === 2 && b[5] === 1 && b[6] === 0) tr(0, 1);
    var o = new Uint8Array(0x70 + rom.length - 0x400), p = vs || !tm ? 10 : 12; o.set([71, 66, 83, 1, 255, 1, 0, 4, b[8], b[9], b[p], b[p + 1], 0xFE, 0xFF, p === 12 ? b[14] : 0, p === 12 ? b[15] | 4 : 0]); o.set(rom.subarray(0x400), 0x70); return o;
  }
  // MUS do Sidplayer com a segunda parte (.str, estéreo): as duas juntas, como o libsidplayfp lê
  function str(u8, nome, vizinho) {
    var v = base(nome).replace(/\.mus$/i, '');
    return Promise.resolve().then(function () { return vizinho(v + '.str'); }).catch(function () { return null; }).then(function (s) { return s || Promise.resolve().then(function () { return vizinho(v + '.STR'); }).catch(function () { return null; }); }).then(function (s) { if (!s || s.length < 8) return u8; var o = new Uint8Array(u8.length + s.length); o.set(u8); o.set(s, u8.length); return o; });
  }
  // GoatTracker (.sng): vira .sid (rg-goat.wasm)
  function goat(u8) {
    var q = carrega('rg-goat', 'RGGOAT', 1); prom['rg-goat'] = null;   // o conversor guarda estado: um novo a cada música
    return q.then(function (M) { M.FS.writeFile('/m.sng', u8); M._gt_sid(); return M.FS.readFile('/m.sid'); });
  }
  // extensões de mais de um dono: sng do GoatTracker, psm e stp do ZX Spectrum (as outras são módulos com samples)
  function psmZx(u8, nome) { var e = /\.(psm|stp|sng)$/i.exec(nome || ''); if (!e) return false; var m = String.fromCharCode(u8[0], u8[1], u8[2], u8[3]); if (/sng/i.test(e[1])) return m.slice(0, 3) === 'GTS'; return e[1].toLowerCase() === 'psm' ? m !== 'PSM ' && m !== 'PSM\xFE' : m !== 'STP3'; }
  window.RGRAROSIMP = { tipo: tipo, gbr: gbr, str: str, semTipo: function (n) { var m = PRE.exec(n); return m && !/\.[a-z0-9]{2,4}$/i.test(n.slice(m[0].length)) ? n.slice(m[0].length) : n.replace(/\.[^.]+$/, ''); }, le: le, psmZx: psmZx, zx: function (u8, nome) { if (/\.sng$/i.test(nome)) return goat(u8).then(function (s) { return { u8: s, como: base(nome) + '.sid' }; }); var e = /\.([^.]+)$/.exec(nome)[1].toLowerCase(); return zx(u8, e).then(function (v) { if (!v) throw new Error('formato não suportado'); return { u8: v, name: base(nome) + '.vgm', formato: e.toUpperCase() }; }); } };
})();
