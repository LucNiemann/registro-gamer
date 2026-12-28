// Registro Gamer — o que o player, o Tracker e o Chiptune Studio têm em comum para os formatos do rg-uade, do rg-mais e do rg-at3:
// os arquivos que ficam ao lado da música, as rotinas buscadas na hora de tocar e a conversão para um formato conhecido
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
(function () {
  'use strict';
  var BASE = (document.currentScript && document.currentScript.src || '').replace(/[^\/]*$/, '');
  function txt(M, s) { var n = M.lengthBytesUTF8 ? M.lengthBytesUTF8(s) + 1 : s.length * 3 + 1, p = M._malloc(n); M.stringToUTF8(s, p, n); return p; }
  // busca de fora, uma vez por sessão (o que falhar pode ser pedido de novo)
  var DE_FORA = {};
  function deFora(url, faz) {
    return DE_FORA[url] || (DE_FORA[url] = fetch(url).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(function (b) { b = new Uint8Array(b); return faz ? faz(b) : b; })
      .catch(function (e) { delete DE_FORA[url]; console.warn(url + ': ' + (e && e.message || e)); return null; }));
  }
  // tocadores em código do Amiga: os autores não deixaram licença escrita, então não vão junto; vêm do projeto oficial do UADE na hora de tocar
  function tocadorAmiga(n) { return deFora('https://gitlab.com/api/v4/projects/uade-music-player%2Fuade/repository/files/' + encodeURIComponent('players/' + n) + '/raw?ref=8d77cd773e10d33de44f2b6c52201bb54732b701'); }
  // rotinas do MSX (MuSICA, MPK, OPLLDRV): idem, do projeto da libkss (são cabeçalhos de C com os bytes)
  function rotinaMsx(n) {
    return deFora('https://cdn.jsdelivr.net/gh/digital-sound-antiques/kss-drivers@e8032da38ea8439caca699954fce82b5050bf86f/' + n.replace(/\.bin$/, '.h'), function (b) {
      var t = new TextDecoder('latin1').decode(b).replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, ''); return Uint8Array.from((t.match(/0x[0-9a-f]{1,2}\b/gi) || []).map(Number));
    });
  }
  // o YM-2149 (YMST) pede a rotina da música pelo nome ("YM.Toki_replay"), que no Modland fica na pasta do autor
  var YMST = {}; '4-Mat/shadowdancer-replay.ymst|4-Mat/spacegun-replay.ymst|ACC/synthiv-replay.ymst|BlipBlop/blipblop-replay.ymst|Chris Huelsbeck/gemx-replay.ymst|Chris Huelsbeck/jimpower-replay.ymst|Crossley/huntforredoct-replay.ymst|Dalecki/rollingronny-replay.ymst|Dave Lowe/alteredbeast-replay.ymst|HotLine/nobuddiesland-replay.ymst|Jochen Hippel/ym.amberstar replay|Jochen Hippel/ym.big replay|Jochen Hippel/ym.coso mmme replay|Jochen Hippel/ym.coso tfmx old replay|Jochen Hippel/ym.coso tfmx replay|Jochen Hippel/ym.ghostbattle replay|Jochen Hippel/ym.lcd replay|Jochen Hippel/ym.mcoder replay|Jochen Hippel/ym.mmme sid replay|Jochen Hippel/ym.ninjaremix replay|Jochen Hippel/ym.tfmx replay|Jochen Hippel/ym.thalion replay|Jochen Hippel/ym.tsdpart1 replay|Jochen Hippel/ym.tsdpart2 replay|Jochen Hippel/ym.tsdpart4 replay|Jochen Hippel/ym.union cuddly replay|Jochen Hippel/ym.zout replay|Karsten Obarski/dyter07-replay.ymst|Leitch/harlequin-replay.ymst|Leitch/spacecrusade-replay.ymst|Leitch/utopia-replay.ymst|Leitch/vikingchild-replay.ymst|Leitch/zonewarrior-replay.ymst|Lotus/monster business replay.ymst|Lotus/no buddies land replay.ymst|MusicStudio/metrocross-replay.ymst|Page/fireice-replay.ymst|Page/page-replay.ymst|Page/realms-replay.ymst|Pierre-Eric Loriaux/cabal - replay.ymst|Pierre-Eric Loriaux/elf - replay.ymst|Pierre-Eric Loriaux/ivanhoe - replay.ymst|Pierre-Eric Loriaux/toki - replay.ymst|PShields/pshields-replay.ymst|Scavenger/chipmon2-replay.ymst|Scavenger/crapman1-replay.ymst|Scavenger/crapman2-replay.ymst|Scavenger/periodin3d-replay.ymst|Scavenger/sidsound-replay.ymst|Scharvona/armalyte-replay.ymst|Scharvona/lastninjaiii-replay.ymst|Stos/stos-replay.ymst|Tao/taodigi-replay.ymst|Tao/taohubbard-replay.ymst|Tao/taoms211-replay.ymst|The Mind/aenigmatica-replay.ymst|- unknown/xbiossound-replay.ymst'.split('|').forEach(function (p) { YMST[p.split('/').pop().replace(/^ym\.|\.ymst$/g, '').replace(/replay|[^a-z0-9]/g, '')] = p; });
  // arquivo ao lado da música que o motor pediu; no Amiga o nome pode estar ao contrário (smp.nome / nome.smp)
  function vizinhoAmiga(n, nome, viz) {
    var b = n.split('/').pop(), l = b.toLowerCase(), m = /^([^.]+)\.(.+)$/.exec(l), k = nome.replace(/\.[^.]*$/, ''), e = nome.slice(k.length + 1), c = [b];
    if (l.indexOf((e + '.' + k).toLowerCase() + '.') === 0) c.push(nome + l.slice(nome.length));
    if (m) { c.push(m[2] + '.' + m[1]); if (l.slice(-(e.length + 1)) === '.' + e.toLowerCase()) c.push(l.slice(0, -(e.length + 1)) + '.' + m[1]); }
    var y = /^ym/i.test(l) && /replay/.test(l) && YMST[l.replace(/^ym\./, '').replace(/replay|ymst|[^a-z0-9]/g, '')]; if (y) c.push(y.split('/').pop(), '../' + y);
    return (function prox() { var x = c.shift(); return !x ? Promise.resolve(null) : viz(x).then(function (a) { return a || prox(); }); })();
  }
  // rg-mais: arquivos de apoio que ficam ao lado da música (amostras, bancos), ou que o motor diz que faltam ("FALTA:nome")
  function apoioMais(ext, nome) {
    var k = nome.replace(/\.[^.]*$/, '');
    return ext === 'kdm' ? ['waves.kwv'] : ext === 'd01' ? [k + '.s01'] : /^sn2?$/.test(ext) ? ['sclub.bnk', 'scwaves.bin'] : ext === 'ixs' ? ['909oh.wav', '909sd.wav', 'crash.wav'] : ext === 'sho' ? ['default.shi'] : [];
  }
  function poeMais(M, nome, a) { var p = txt(M, nome), q = M._malloc(a.length || 1); M.HEAPU8.set(a, q); M._rgx_add_file(p, q, a.length); M._free(p); M._free(q); }
  // faz() \u2192 '' (deu certo), ou o recado do motor
  function comApoio(M, ext, nome, viz, faz) {
    var ja = {}, volta = 0; M._rgx_clear_files();
    function busca(l) {
      var veio = 0; l = l.filter(function (x) { return x && !ja[x]; });
      return Promise.all(l.map(function (x) { ja[x] = 1; return (/^(kinrou5|mpk10[36]|opx4kss)\.bin$/.test(x) ? rotinaMsx(x) : /^rg-ned/.test(x) ? deFora(BASE + x + '?v=1') : viz(x)).then(function (a) { if (a) { veio++; poeMais(M, x.replace(/^rg-ned/, 'nt2replay').replace(/^(909oh|909sd|crash)\.wav$/, '$1.bin'), a); } }); })).then(function () { return veio; });
    }
    return busca(ext === 'ned' ? ['rg-ned.bin', 'rg-ned.lbl'] : apoioMais(ext, nome)).then(function tenta() {
      var r = faz(), i = r.indexOf('FALTA:'); if (i < 0) { if (r) throw new Error(r); return; }
      return busca(r.slice(i + 6).split('\n')).then(function (n) { if (n && ++volta < 5) return tenta(); if (r.charAt(0) !== '+') throw new Error(/kinrou|mpk10|opx4/.test(r) ? 'Sem internet para buscar a rotina do MSX' : 'Falta o arquivo ' + r.slice(i + 6).split('\n')[0]); });
    });
  }
  // música que vira outro formato antes de tocar: {ext, n (faixas), faz(i)}
  function converte(M, q, ext, b, nome, viz) {
    return Promise.resolve().then(function () {
      var d = null;
      function copia() { var p = M._malloc(b.length || 1); M.HEAPU8.set(b, p); return p; }
      if (q === 'at3') {
        var vgm = function (i) { var p = copia(), e = M._malloc(16), n = 0; M.stringToUTF8(ext, e, 16); try { n = M._at3_vgm(p, b.length, e, i); } finally { M._free(p); M._free(e); } if (!n) throw new Error('Formato não suportado'); return M.HEAPU8.slice(M._at3_dados(), M._at3_dados() + n); };
        d = vgm(0); return { ext: 'vgm', n: M._at3_faixas(), faz: function (i) { return i ? vgm(i) : d; } };
      }
      var dado = function (i) { return M.UTF8ToString(M._rgm_conv_texto(i)); };
      var faz = function (i) { var p = copia(), e = txt(M, nome.slice(-200)), n = 0; try { n = M._rgm_conv(e, p, b.length, i); } finally { M._free(p); M._free(e); } return n ? M.HEAPU8.slice(M._rgm_conv_dados(), M._rgm_conv_dados() + n) : null; };
      return comApoio(M, ext, nome, viz, function () { d = faz(0); return d ? (/^FALTA:/.test(dado(3)) ? '+' + dado(3) : '') : dado(4) || 'Formato não suportado'; }).then(function () {
        return { ext: dado(0), n: M._rgm_conv_faixas(), faz: function (i) { return i ? faz(i) : d; } };
      });
    });
  }
  // UADE: abre() → Promise (rejeita se não abriu); o que o motor diz que falta é buscado e a música, aberta de novo
  function abreUade(M, nome, viz, abre) {
    var ja = {}, volta = 0; M._rgu_limpa();
    return (function tenta() {
      var erro = null, res;
      return Promise.resolve().then(abre).then(function (r) { res = r; }, function (x) { erro = x; }).then(function () {
        var l = M.UTF8ToString(M._rgu_faltas()).split('\n').filter(function (x) { return x && !ja[x] && !/^players\/ENV\//i.test(x); }), veio = 0;
        if (!l.length || ++volta > 8) { if (erro) throw erro; return res; }
        return Promise.all(l.slice(0, 40).map(function (x) {
          ja[x] = 1; return (/^players\//.test(x) ? tocadorAmiga(x.slice(8)) : vizinhoAmiga(x, nome, viz)).then(function (a) {
            if (!a) { if (/^players\//.test(x)) erro = new Error('Sem internet para buscar o tocador do Amiga'); return; } veio++; var p = txt(M, x), q = M._malloc(a.length); M.HEAPU8.set(a, q); M._rgu_poe(p, q, a.length); M._free(p); M._free(q);
          });
        })).then(function () { if (veio) return tenta(); if (erro) throw erro; return res; });
      });
    })();
  }
  // viz(nome) → Promise<Uint8Array | null>: um arquivo da mesma pasta da música
  window.RGCOMUM = { converte: converte, comApoio: comApoio, abreUade: abreUade };
})();
