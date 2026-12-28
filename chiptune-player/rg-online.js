/* Chiptune Player — Online Archive: os acervos públicos de chiptune da internet dentro do player
   Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/chiptune-player
   SPDX-License-Identifier: GPL-3.0-or-later
   Licença GPL 3 com termos adicionais de crédito (seção 7): veja ADDITIONAL-TERMS.md no repositório.

   Cada acervo é lido direto do site original, uma pasta por vez, quando a pessoa abre (ou quando ela busca). As músicas ficam
   nos sites deles; o programa guarda no aparelho o que já tocou para não baixar de novo. Quem baixa e abre os pacotes é o
   programa (online.rs). No site, o navegador não deixa ler outros sites: tudo passa pela ponte do Cloudflare (Worker rg-stats,
   rota /on) e os pacotes são abertos aqui mesmo (rg-pacote.wasm).
   A ideia de reunir estes acervos e os endereços das listas de cada um vêm do ZXTune, de Vitamin/CAIG (zxtune.bitbucket.io). */
(function () {
  'use strict';
  if (window.RGOnline) return;
  var T = null;
  // vale a da janela de fora: no Android o iframe do player também tem uma, mas a resposta do programa só chega na principal
  try { for (var w = window; ; w = w.parent) { if (w.__TAURI__ && w.__TAURI__.core) T = w.__TAURI__; if (w === w.parent) break; } } catch (e) {}
  var O = window.RGOnline = { nativo: !!T, nome: 'Online Archive' }, BASE = 'https://online.rg/';
  function pt() { try { return !(window.rgI18n && window.rgI18n.lang && window.rgI18n.lang() === 'en'); } catch (e) { return true; } }
  function tr(a, b) { return typeof window.rgT === 'function' ? window.rgT(a, b) : pt() ? a : b; }
  function inv(c, a) { return T ? T.core.invoke(c, a || {}) : W[c](a || {}); }
  var E = encodeURIComponent;

  // ── no site: a ponte do Cloudflare no lugar do online.rs do programa ──
  var PONTE = 'https://rg-stats.luciano-333-games.workers.dev/on?u=', AQUI = (document.currentScript && document.currentScript.src || '').replace(/[^/]*$/, ''), WEB_MAX = 150 * 1048576;
  var of = window.fetch, listas = {}, pacs = [], motor = null;
  function pega(url, faixa) {
    return of.call(window, PONTE + E(url) + (faixa ? '&r=' + faixa : '')).catch(function () { throw new Error(tr('A ponte do Cloudflare (Worker rg-stats) não respondeu, ou ainda está na versão antiga.', 'The Cloudflare bridge (Worker rg-stats) did not answer, or is still the old version.')); }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { throw new Error(t.slice(0, 200) || 'HTTP ' + r.status); });
      return r;
    });
  }
  function bytes(url) { return pega(url).then(function (r) { return r.arrayBuffer(); }).then(function (b) { return new Uint8Array(b); }); }
  function desfaz(b, tipo) { return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream(tipo))).arrayBuffer().then(function (a) { return new Uint8Array(a); }); }
  function texto8(b) { try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { return new TextDecoder('windows-1252').decode(b); } }
  function limpo(n) { return n.replace(/\\/g, '/').split('/').filter(function (x) { return x && x !== '.' && x !== '..'; }).join('/'); }
  // zip: lê o índice do fim e abre cada arquivo; [[nome, bytes]]
  function abreZip(b) {
    var v = new DataView(b.buffer, b.byteOffset, b.byteLength), i = b.length - 22, o = [];
    while (i >= 0 && v.getUint32(i, true) !== 0x06054b50) i--;
    if (i < 0) return Promise.reject(new Error('zip'));
    var n = v.getUint16(i + 10, true), p = v.getUint32(i + 16, true), fila = Promise.resolve();
    for (var k = 0; k < n && p + 46 <= b.length && v.getUint32(p, true) === 0x02014b50; k++) (function () {
      var met = v.getUint16(p + 10, true), c = v.getUint32(p + 20, true), nn = v.getUint16(p + 28, true), nome = texto8(b.subarray(p + 46, p + 46 + nn)), l = v.getUint32(p + 42, true);
      p += 46 + nn + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
      if (/\/$/.test(nome) || (met !== 0 && met !== 8)) return;
      var d = l + 30 + v.getUint16(l + 26, true) + v.getUint16(l + 28, true), q = b.subarray(d, d + c);
      fila = fila.then(function () { return met ? desfaz(q, 'deflate-raw') : q; }).then(function (x) { o.push([limpo(nome), x]); });
    })();
    return fila.then(function () { return o; });
  }
  // 7z e lha: rg-pacote.wasm
  function novoMotor() {
    if (!motor) motor = new Promise(function (ok, ruim) {
      var s = document.createElement('script'); s.src = AQUI + 'rg-pacote.js?v=2'; s.onerror = function () { motor = null; ruim(new Error('rg-pacote.js')); };
      s.onload = function () { ok(window.RGPacote); }; document.head.appendChild(s);
    });
    return motor.then(function (f) { return f({ locateFile: function (f) { return AQUI + f + '?v=2'; } }); });
  }
  function abre7z(b) {
    return novoMotor().then(function (M) {
      var p = M._malloc(b.length); if (!p) throw new Error(tr('pacote grande demais', 'archive too large')); M.HEAPU8.set(b, p);
      var n = M._pac_abre(p, b.length), o = [], soma = 0; if (n < 0) throw new Error(tr('não consegui abrir o pacote', 'could not open the archive'));
      try {
        for (var i = 0; i < n; i++) {
          if (M._pac_pasta(i)) continue;
          var t = M._pac_tam(i), nm = limpo(M.UTF8ToString(M._pac_nome(i))); soma += t; if (soma > 3 * WEB_MAX) break;
          var q = t ? M._pac_le(i) : 1; if (!q) throw new Error(tr('pacote com defeito', 'damaged archive')); o.push([nm, t ? M.HEAPU8.slice(q, q + t) : new Uint8Array(0)]);
        }
      } finally { M._pac_fecha(); }
      return o;
    });
  }
  function inteiro(b) { return (b[0] === 0x50 && b[1] === 0x4B ? abreZip(b) : abre7z(b)).then(function (o) { return { l: o.map(function (x) { return [x[0], x[1].length]; }), le: function (i) { return Promise.resolve(o[i][1]); } }; }); }
  function grande() { return new Error(tr('grande demais para o site; no programa abre', 'too large for the website; the computer program opens it')); }

  // ── só o pedaço do pacote que interessa: a lista (fica no fim do arquivo) e a música que vai tocar ──
  // Depende do site do acervo aceitar pedidos por faixa; se não aceitar, vem o pacote inteiro.
  function Faixas(url) { this.url = url; this.tem = []; this.total = 0; this.baixou = 0; }
  Faixas.prototype.pede = function (a, z) {   // z não entra. Resolve com os bytes; se o site mandou tudo, this.tudo
    var f = this, i, t;
    for (i = 0; i < f.tem.length; i++) { t = f.tem[i]; if (a >= t[0] && z <= t[0] + t[1].length) return Promise.resolve(t[1].subarray(a - t[0], z - t[0])); }
    return pega(f.url, a + '-' + (z - 1)).then(function (r) {
      var n = +r.headers.get('X-RG-Faixa') || 0;
      return r.arrayBuffer().then(function (b) { b = new Uint8Array(b); f.baixou += b.length; if (n) { f.total = n; if (b.length < Math.min(z, n) - a) throw new Error(tr('o download veio pela metade', 'the download was cut short')); } else f.tudo = b; return b; });
    });
  };
  Faixas.prototype.guarda = function (a, z) { var f = this; return f.pede(a, z).then(function (b) { f.tem.push([a, b]); return b; }); };
  // faixa grande, em pedaços de 8 MB
  Faixas.prototype.longa = function (a, z) {
    var f = this, o = new Uint8Array(z - a), p = a;
    return (function mais() { if (p >= z) return Promise.resolve(o); var q = Math.min(z, p + 8388608); return f.pede(p, q).then(function (b) { o.set(b, p - a); p = q; return mais(); }); })();
  };
  function umPorVez(f) { var fila = Promise.resolve(); return function (i) { var r = fila.then(function () { return f(i); }); fila = r.catch(function () {}); return r; }; }
  function zipLonge(f) {
    var de = Math.max(0, f.total - 131072);
    return f.guarda(de, f.total).then(function (b) {
      var v = new DataView(b.buffer, b.byteOffset, b.byteLength), i = b.length - 22; while (i >= 0 && v.getUint32(i, true) !== 0x06054b50) i--;
      if (i < 0) return null; var n = v.getUint16(i + 10, true), t = v.getUint32(i + 12, true), p = v.getUint32(i + 16, true); if (n === 0xffff || p === 0xffffffff || p + t > f.total) return null;
      return f.guarda(p, p + t).then(function (c) {
        var v = new DataView(c.buffer, c.byteOffset, c.byteLength), l = [], q = 0;
        for (var k = 0; k < n && q + 46 <= c.length && v.getUint32(q, true) === 0x02014b50; k++) {
          var met = v.getUint16(q + 10, true), nn = v.getUint16(q + 28, true), ne = v.getUint16(q + 30, true), nome = texto8(c.subarray(q + 46, q + 46 + nn));
          if (!/\/$/.test(nome) && (met === 0 || met === 8)) l.push([limpo(nome), v.getUint32(q + 24, true), met, v.getUint32(q + 20, true), v.getUint32(q + 42, true), nn + ne]);
          q += 46 + nn + ne + v.getUint16(q + 32, true);
        }
        return { l: l, le: umPorVez(function (i) {
          var x = l[i]; if (x[3] > WEB_MAX) throw grande();
          return f.longa(x[4], Math.min(f.total, x[4] + 30 + x[5] + 512 + x[3])).then(function (b) {
            var v = new DataView(b.buffer, b.byteOffset, b.byteLength), d = 30 + v.getUint16(26, true) + v.getUint16(28, true); if (v.getUint32(0, true) !== 0x04034b50) throw new Error('zip');
            return (d + x[3] <= b.length ? Promise.resolve(b.subarray(d, d + x[3])) : f.longa(x[4] + d, x[4] + d + x[3])).then(function (q) { return x[2] ? desfaz(q, 'deflate-raw') : q; });
          });
        }) };
      });
    });
  }
  function seteLonge(f, ini) {
    return novoMotor().then(function (M) {
      function bota(b) { var p = M._malloc(b.length); if (!p) throw grande(); M.HEAPU8.set(b, p); return p; }
      function trecho(a, z) { return f.longa(a, z).then(function (b) { M._pac_trecho(a, bota(b), b.length); }); }
      var v = new DataView(ini.buffer, ini.byteOffset, ini.byteLength), inteiros = {}, cab = 32 + v.getUint32(12, true) + v.getUint32(16, true) * 4294967296, vezes = 0;
      M._pac_remoto(f.total); M._pac_trecho(0, bota(ini), ini.length);
      // o índice fica no fim; quando ele é comprimido, está logo antes
      return trecho(Math.max(0, Math.min(cab, f.total) - 131072), f.total).then(function lista() {
        var n = M._pac_lista(); if (n >= 0) return n; if (n !== -2 || ++vezes > 40) throw new Error(tr('não consegui abrir o pacote', 'could not open the archive'));
        var a = M._pac_falta_o(); return trecho(a, Math.min(f.total, a + Math.max(262144, M._pac_falta_n()))).then(lista);
      }).then(function (n) {
        var l = [];
        for (var i = 0; i < n; i++) if (!M._pac_pasta(i)) l.push([limpo(M.UTF8ToString(M._pac_nome(i))), M._pac_tam(i), i]);
        return { l: l, le: umPorVez(function (j) {
          var i = l[j][2], t = l[j][1], k = M._pac_prepara(i), o = M._pac_bloco_o(), n = M._pac_bloco_n(), passo = 262144, ruim = new Error(tr('pacote com defeito', 'damaged archive'));
          if (k === 2 || !t) return new Uint8Array(0); if (k < 0) throw ruim; if (t > WEB_MAX) throw grande();
          function sai(q) { if (!q) throw ruim; return M.HEAPU8.slice(q, q + t); }
          if (k === 0) { if (n > WEB_MAX) throw grande(); return (inteiros[o] ? Promise.resolve() : trecho(o, o + n)).then(function () { inteiros[o] = 1; return sai(M._pac_le(i)); }); }   // filtro que não dá para abrir aos poucos
          return (function mais() {
            var p = M._pac_pede(); if (p < 0) return Promise.resolve(sai(M._pac_saiu(i))); if (p >= n) throw ruim; if (p > 2 * WEB_MAX) throw grande();
            var a = M._pac_andou(), falta = a > 0.02 ? p * (1 - a) / a * 1.1 + 32768 : 1e12;
            return f.pede(o + p, o + p + Math.ceil(Math.min(passo, falta, n - p))).then(function (b) {
              var q = bota(b), r = M._pac_alimenta(q, b.length); M._free(q); if (r === -2) throw grande(); if (r || M._pac_pede() === p) throw ruim; passo = Math.min(passo * 2, 4194304); return mais();
            });
          })();
        }) };
      });
    });
  }
  function abreLonge(url) {
    var f = new Faixas(url), P0 = 524288;
    return f.guarda(0, P0).then(function (b) {
      if (f.tudo) return inteiro(f.tudo);
      var zip = b[0] === 0x50 && b[1] === 0x4B, sete = b[0] === 0x37 && b[1] === 0x7A && b[2] === 0xBC;
      function todo() { if (f.total > WEB_MAX) throw grande(); return f.longa(0, f.total).then(inteiro); }
      if (f.total <= P0) return inteiro(b);
      if (f.total <= 3145728 || !(zip || sete)) return todo();   // pequeno: de uma vez sai mais rápido
      return (zip ? zipLonge(f) : seteLonge(f, b)).then(function (x) { return x || todo(); });
    }).then(function (x) { x.f = f; return x; });
  }
  // os últimos pacotes abertos ficam na memória da página: { l: [[nome, tamanho]], le(i) }
  function abrePac(url) {
    for (var i = 0; i < pacs.length; i++) if (pacs[i].url === url) return pacs[i].p;
    var x = { url: url, p: abreLonge(url) };
    x.p.catch(function () { pacs = pacs.filter(function (y) { return y !== x; }); });
    pacs.unshift(x); pacs.length = Math.min(pacs.length, 3); return x.p;
  }
  // listas completas: Modland (allmods.zip) e HVSC (Songlengths.md5) → [[caminho, bytes, ms, caminho para a busca]]
  function lista(id) {
    if (!listas[id]) {
      listas[id] = (id === 'modland' ? bytes('https://modland.com/allmods.zip').then(abreZip).then(function (z) {
        return texto8(z[0][1]).split('\n').map(function (l) { var m = /^(\d+)[\t ]+(.*?)\r?$/.exec(l); return m && m[2] ? [m[2], +m[1], 0] : null; }).filter(Boolean);
      }) : bytes('https://hvsc.brona.dk/HVSC/C64Music/DOCUMENTS/Songlengths.md5').then(function (b) {
        var c = '', o = []; texto8(b).split(/\r?\n/).forEach(function (l) {
          if (l.indexOf('; /') === 0) { c = l.slice(3).trim(); return; } var i = l.indexOf('='); if (!c || i < 0) return;
          var d = l.slice(i + 1).trim().split(/\s+/); o.push([c, 0, d.length === 1 ? Math.round(d[0].split('(')[0].split(':').reduce(function (a, x) { return a * 60 + (+x || 0); }, 0) * 1000) : 0]); c = '';
        }); return o;
      })).then(function (o) { if (!o.length) throw new Error(tr('a lista veio vazia', 'empty list')); return o; });
      listas[id].catch(function () { delete listas[id]; });
    }
    return listas[id];
  }
  function semAcento(t) { t = String(t).toLowerCase(); return /[^\x00-\x7f]/.test(t) ? t.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : t; }
  function linkDeSom(pag, h) {
    var o = [], re = /href="([^"]+)"/g, m; while ((m = re.exec(h))) { var l = m[1].replace(/&amp;/g, '&'); if (/\.(mp3|flac|m4a|ogg|opus|wav)$/i.test(l.split(/[?#]/)[0]) && l.indexOf('/game-soundtracks/album/') < 0) o.push(new URL(l, pag).href); }
    function p(l) { return (/\.mp3/i.test(l) ? 0 : 2) + (/ocrmirror\.org/.test(l) ? 0 : 1); }
    return o.sort(function (a, b) { return p(a) - p(b); })[0];
  }
  var W = {
    online_texto: function (a) { return bytes(a.url).then(texto8); },
    online_pacote: function (a) { return abrePac(a.url).then(function (p) { return p.l.map(function (x) { return [x[0], x[1]]; }); }); },
    online_lista: function (a) { return lista(a.acervo).then(function (l) {
      var pre = a.pasta ? a.pasta.replace(/^\/|\/$/g, '') + '/' : '', d = {}, f = [];
      l.forEach(function (x) { if (x[0].indexOf(pre) !== 0) return; var r = x[0].slice(pre.length), i = r.indexOf('/'); if (i < 0) { f.push([r, x[1], x[2]]); return; } var k = '/' + r.slice(0, i), e = d[k] || (d[k] = [r.slice(0, i), 0, 0]); e[1]++; e[2] += x[1]; });
      return { d: Object.keys(d).sort().map(function (k) { return d[k]; }), f: f };
    }); },
    online_buscar: function (a) { return lista(a.acervo).then(function (l) {
      var ps = semAcento(a.q).split(/\s+/).filter(Boolean), o = [];
      if (ps.length) l.forEach(function (x) { var c = x[3] || (x[3] = semAcento(x[0])); if (!ps.every(function (p) { return c.indexOf(p) >= 0; })) return; var n = c.slice(c.lastIndexOf('/') + 1); o.push([ps.filter(function (p) { return n.indexOf(p) < 0; }).length, o.length, x]); });
      var t = o.length; o.sort(function (x, y) { return x[0] - y[0] || x[1] - y[1]; }); return { n: t, r: o.slice(0, a.max).map(function (x) { return x[2].slice(0, 3); }) };
    }); },
    online_guardado: function () { return Promise.resolve(0); },
    online_ler: function (a) {
      var p = a.u.slice(BASE.length).split(/[?#]/)[0].split('/'), u = dec(p[1] || ''), r = p.slice(2).map(dec).join('/');
      if (p[0] === 'u') return bytes(u).then(buf);
      if (p[0] === 'g') return bytes(u).then(function (b) { return b[0] === 0x1f && b[1] === 0x8b ? desfaz(b, 'gzip') : b; }).then(buf);
      if (p[0] === 'p') return bytes(u).then(function (b) { var l = linkDeSom(u, texto8(b)); if (!l) throw new Error(tr('a página não tem o arquivo de som', 'the page has no sound file')); return bytes(l); }).then(buf);
      if (p[0] === 'a') return abrePac(u).then(function (p) {
        var l = p.l, q = limpo(r).toLowerCase(), s = q.split('/').pop();
        var x = l.filter(function (x) { return x[0].toLowerCase() === q; })[0] || l.filter(function (x) { return x[0].toLowerCase().split('/').pop() === s; })[0]; if (!x) throw new Error('HTTP 404'); return p.le(l.indexOf(x)).then(buf);
      });
      return Promise.reject(new Error('online'));
    }
  };
  function buf(b) { return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }
  /** os bytes de uma música do acervo (https://online.rg/...) */
  O.ler = function (u) { return inv('online_ler', { u: u }).catch(function (e) { throw new Error(String(e && e.message || e)); }); };
  // qualquer fetch desta janela a um endereço do acervo
  if (of) window.fetch = function (i, o) {
    var u = typeof i === 'string' ? i : i && i.url || '';
    return u.indexOf(BASE) === 0 ? O.ler(u).then(function (b) { return new Response(b); }) : of.call(this, i, o);
  };

  // ── ferramentas ──
  function texto(url, dias) { return inv('online_texto', { url: url, dias: dias || 1 }).catch(function (e) { throw new Error(String(e && e.message || e)); }); }
  function pagina(url, dias, xml) { return texto(url, dias).then(function (t) { return new DOMParser().parseFromString(t, xml ? 'text/xml' : 'text/html'); }); }
  function dir(nome, abre, extra) { var d = { type: 'dir', name: String(nome), path: 'on:' + nome, onl: true, on: abre, children: null }; for (var k in extra || {}) d[k] = extra[k]; return d; }
  function arq(nome, url, ms, extra) { var f = { type: 'file', name: String(nome), path: url, onl: true }; if (ms > 0) { f.sub = null; f.durMs = ms; } for (var k in extra || {}) f[k] = extra[k]; return f; }
  function solto(url, nome, gz) { return BASE + (gz ? 'g/' : 'u/') + E(url) + '/' + E(nome); }
  function dec(s) { try { return decodeURIComponent(s); } catch (e) { return s; } }
  function txt(e) { return e ? String(e.textContent || '').replace(/\s+/g, ' ').trim() : ''; }
  function tam(n) { return n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : n >= 1048576 ? Math.round(n / 1048576) + ' MB' : n > 0 ? Math.max(1, Math.round(n / 1024)) + ' KB' : ''; }
  function ordem(a, b) { return a.name.localeCompare(b.name, 'pt-BR', { numeric: true, sensitivity: 'base' }); }
  function qs(url, k) { var m = new RegExp('[?&;]' + k + '=([^&#]*)').exec(url || ''); return m ? dec(m[1]) : null; }
  function todos(d, s) { return Array.prototype.slice.call(d.querySelectorAll(s)); }
  // pasta enorme (o Modland tem milhares de autores): vira pastas por letra
  function porLetra(l) {
    var ds = l.filter(function (x) { return x.type === 'dir'; }), fs = l.filter(function (x) { return x.type !== 'dir'; });
    function corta(v) {
      if (v.length <= 600) return v;
      var g = {}; v.forEach(function (x) { var c = x.name.charAt(0).toUpperCase(); try { c = c.normalize('NFD').charAt(0); } catch (e) {} if (!/[A-Z]/.test(c)) c = '0-9 #'; (g[c] = g[c] || []).push(x); });
      return Object.keys(g).sort().map(function (c) { return dir(c + '  (' + g[c].length + ')', null, { children: g[c].sort(ordem) }); });
    }
    return corta(ds).concat(corta(fs));
  }
  // endereços guardados em pacote (zip, 7z, lha): a pasta mostra o que tem dentro
  var PACOTE = /\.(zip|7z|lha|lzh)$/i;
  function pacote(nome, url, extra) {
    return dir(nome.replace(PACOTE, ''), function () {
      return inv('online_pacote', { url: url }).then(function (l) {
        return l.map(function (x) { return arq(x[0].replace(/\//g, ' - '), BASE + 'a/' + E(url) + '/' + x[0].split('/').map(E).join('/'), 0); }).sort(ordem);
      });
    }, Object.assign({ pac: true }, extra || {}));
  }
  // pasta de um servidor comum de arquivos (Apache, nginx): os links da página que estão um nível abaixo
  function pastaHttp(base, dias) {
    return pagina(base, dias || 3).then(function (d) {
      var o = [], ja = {}; if (base.charAt(base.length - 1) !== '/') base += '/';
      todos(d, 'a[href]').forEach(function (a) {
        var h = a.getAttribute('href') || ''; if (/^[?#]|^(mailto|javascript):/i.test(h)) return;
        var u; try { u = new URL(h, base).href.split('#')[0]; } catch (e) { return; }
        if (u.indexOf(base) !== 0 || u.indexOf('?') >= 0) return;
        var r = u.slice(base.length), pasta = /\/$/.test(r), n = dec(r.replace(/\/$/, '')); if (!n || /\//.test(r.replace(/\/$/, '')) || ja[n]) return; ja[n] = 1;
        // o tamanho vem no texto depois do link (<pre>) ou na linha da tabela
        var l = a.closest('tr'), t = l ? txt(l).replace(txt(a), ' ') : String(a.nextSibling && a.nextSibling.nodeValue || ''), m = /(?:^|\s)(\d+(?:\.\d+)?)\s*([KMGT])(?:i?B)?(?=\s|$)/i.exec(t);
        var s = m ? m[1] + ' ' + m[2].toUpperCase() + 'B' : '';
        if (pasta) o.push(dir(n, function () { return pastaHttp(u, dias); }));
        else if (PACOTE.test(n)) o.push(pacote(n, u, { tam: s }));
        else o.push(arq(n, solto(u, n)));
      });
      return porLetra(o);
    });
  }
  // pastas e busca de um acervo que publica a lista completa (o programa guarda e procura nela)
  function deLista(id, raiz) {
    function caminho(p) { return raiz + p.split('/').map(E).join('/'); }
    function nome(p) { return p.split('/').pop(); }
    // Apple IIgs: as músicas não têm extensão; quem diz o formato é a pasta do acervo
    function som(p) {
      var n = nome(p), m = /^(sound ?smith)|^(noise ?tracker ?gs)|^(mega ?tracker)/i.exec(p); if (!m || /\.(w|d|doc|data|dat|txt|mod|ssmith|ntg|mtp)$/i.test(n)) return n;
      return n + (m[1] ? '.ssmith' : m[2] ? '.ntg' : '.mtp');
    }
    function abre(p) {
      return inv('online_lista', { acervo: id, pasta: p }).then(function (r) {
        return porLetra(r.d.map(function (x) { return dir(x[0], function () { return abre((p ? p + '/' : '') + x[0]); }, { info: x[1] + ' ' + tr('músicas', 'tunes') + (x[2] ? ' · ' + tam(x[2]) : '') }); })
          .concat(r.f.map(function (x) { var c = (p ? p + '/' : '') + x[0]; return arq(x[0], solto(caminho(c), som(c)), x[2]); })));
      });
    }
    return { abre: function () { return abre(''); }, busca: function (q) {
      return inv('online_buscar', { acervo: id, q: q, max: 100 }).then(function (r) {
        return { total: r.n, itens: r.r.map(function (x) { return arq(nome(x[0]), solto(caminho(x[0]), som(x[0])), x[2], { onde: x[0].split('/').slice(0, -1).join(' / ') }); }) };
      });
    } };
  }
  function paginas(n, atual, abre) { return dir(tr('Mais \u2192 página ', 'More \u2192 page ') + n, function () { return abre(atual); }, { mais: true }); }

  // ── acervos ──
  var A = O.acervos = [];
  function acervo(id, nome, desc, o) { o.id = id; o.nome = nome; o.desc = desc; A.push(o); }

  acervo('vgmrips', 'VGMRips', ['VGM de consoles, computadores e arcades', 'VGM from consoles, computers and arcades'], (function () {
    var R = 'https://vgmrips.net';
    function faixas(url) {
      return pagina(url, 30).then(function (d) {
        return todos(d, '[data-vgmurl]').map(function (x) {
          var u = new URL(x.getAttribute('data-vgmurl'), R).href.replace(/^http:/, 'https:'), n = dec(u.split('/').pop());
          return arq(n, solto(u, n), 0);
        });
      });
    }
    function pacotes(url, p) {
      return pagina(url + (url.indexOf('?') >= 0 ? '&' : '?') + 'p=' + p, 2).then(function (d) {
        var o = [], ja = {};
        todos(d, 'div.result').forEach(function (r) {
          var a = r.querySelector('a[href*="/packs/pack/"]'), im = r.querySelector('div.image img'); if (!a) return;
          var u = new URL(a.getAttribute('href'), R).href.replace(/^http:/, 'https:').split('#')[0]; if (ja[u]) return; ja[u] = 1;
          var n = im && im.getAttribute('alt') || txt(r.querySelector('h2, .title') || a) || dec(u.split('/').pop()), b = r.querySelector('a.download');
          o.push(dir(n, function () { return faixas(u); }, { info: b ? txt(b).replace(/^download\s*/i, '') : '' }));
        });
        var m = /Packs\s+\d+\s+to\s+(\d+)\s+of\s+(\d+)/i.exec(txt(d.body));
        if (o.length && m && +m[1] < +m[2]) o.push(paginas(p + 2, p + 1, function (q) { return pacotes(url, q); }));
        return o;
      });
    }
    function grupo(pag, tipo, fim) {
      return function () { return pagina(R + '/packs/' + pag + '/', 15).then(function (d) {
        var ja = {}, o = [];
        todos(d, 'a[href*="/packs/' + tipo + '/"]').forEach(function (a) {
          var u = new URL(a.getAttribute('href'), R), id = u.pathname.split('/packs/' + tipo + '/')[1]; if (!id) return; id = id.split('/')[0];
          var c = a.cloneNode(true); todos(c, '.badge, img').forEach(function (x) { x.remove(); });
          var n = txt(c) || a.getAttribute('title') || ''; if (!n || /^\d+$/.test(n) || ja[id]) return; ja[id] = 1;
          o.push(dir(n, function () { return pacotes(R + '/packs/' + tipo + '/' + id + (fim || ''), 0); }));
        });
        return porLetra(o.sort(ordem));
      }); };
    }
    return {
      abre: function () { return Promise.resolve([dir(tr('Mais novos', 'Latest'), function () { return pacotes(R + '/packs/latest', 0); }), dir(tr('Por console ou placa', 'By system'), grupo('systems', 'system')), dir(tr('Por chip', 'By chip'), grupo('chips', 'chip')),
        dir(tr('Por compositor', 'By composer'), grupo('composers', 'composer')), dir(tr('Por empresa', 'By company'), grupo('companies', 'company', '/developed'))]); },
      busca: function (q) { return pacotes(R + '/packs/search?q=' + E(q), 0).then(function (l) { return { itens: l }; }); }
    };
  })());

  acervo('modland', 'Modland', ['Módulos e chiptune de todo tipo, por formato e autor', 'Modules and chiptunes of every kind, by format and author'], deLista('modland', 'https://modland.com/pub/modules/'));
  acervo('hvsc', 'HVSC (Commodore 64)', ['High Voltage SID Collection', 'High Voltage SID Collection'], deLista('hvsc', 'https://hvsc.brona.dk/HVSC/C64Music/'));

  acervo('joshw', 'JoshW', ['Trilhas tiradas dos jogos, por console', 'Soundtracks ripped from games, by console'], (function () {
    // chiptune = tocado pelo chip ou motor do jogo; som = quase tudo gravado (formatos de áudio dos próprios jogos)
    var S = [['nsf', 'NES'], ['spc', 'Super Nintendo'], ['gbs', 'Game Boy'], ['gsf', 'Game Boy Advance'], ['usf', 'Nintendo 64'], ['2sf', 'Nintendo DS'], ['smd', 'Mega Drive'], ['kss', 'Master System, Game Gear, MSX'], ['ssf', 'Sega Saturn'],
      ['dsf', 'Dreamcast'], ['psf', 'PlayStation'], ['psf2', 'PlayStation 2'], ['hes', 'PC Engine'], ['ncd', 'Neo Geo CD'], ['s98', 'PC-88, PC-98 (S98)'], ['fmtowns', 'FM Towns'], ['3sf', 'Nintendo 3DS (3SF)'],
      ['3do', '3DO'], ['gcn', 'GameCube'], ['wii', 'Wii'], ['wiiu', 'Wii U'], ['switch', 'Switch'], ['psp', 'PSP'], ['vita', 'PS Vita'], ['psf3', 'PlayStation 3'], ['psf4', 'PlayStation 4'], ['psf5', 'PlayStation 5'], ['xbox', 'Xbox'], ['x360', 'Xbox 360'], ['pc', 'PC'], ['mobile', tr('Celular', 'Mobile')]];
    if (window.RG_LOJA) S = S.filter(function (s) { return s[0] !== 'psf2'; });   // a versão da Play Store não toca PlayStation 2 (BIOS)
    function base(s) { return 'https://' + s + '.joshw.info/'; }
    return {
      abre: function () { return Promise.resolve(S.map(function (s) { return dir(s[1], function () { return pastaHttp(base(s[0]), 7); }); })); },
      // o site é dividido por letra: olha a letra da primeira palavra nos consoles de chiptune (e em todos, se ela disser "tudo")
      busca: function (q, anda) {
        var ps = norm(q).split(/\s+/).filter(function (x) { return x && x !== 'the'; }); if (!ps.length || ps[0].length < 2) return Promise.resolve({ itens: [] });
        var l = /[a-z]/.test(ps[0].charAt(0)) ? ps[0].charAt(0) : '0-9', fila = S.slice(0, 16), o = [];
        function um() {
          var s = fila.shift(); if (!s || (anda && anda())) return Promise.resolve();
          return pastaHttp(base(s[0]) + l + '/', 7).then(function (v) {
            (function ve(v) { v.forEach(function (x) { if (x.children) return ve(x.children); var n = norm(x.name); if (ps.every(function (p) { return n.indexOf(p) >= 0; })) { x.onde = s[1]; o.push(x); } }); })(v);
          }).catch(function () {}).then(um);
        }
        return Promise.all([um(), um(), um()]).then(function () { return { itens: o }; });
      }
    };
  })());

  acervo('asma', 'ASMA (Atari 8 bits)', ['Atari SAP Music Archive', 'Atari SAP Music Archive'], { abre: function () { return pastaHttp('https://asma.atari.org/asma/', 15); } });

  acervo('amp', 'Amiga Music Preservation', ['Módulos de Amiga, por autor', 'Amiga modules, by author'], (function () {
    var R = 'https://amp.dascene.net/';
    // nome no costume do Amiga (mod.nome): o tipo vai para o fim
    function nome(n) { n = n.replace(/\.gz$/i, ''); var m = /^([a-z0-9]{1,5})\.(.+)$/i.exec(n); return m && !/\.(mod|xm|it|s3m|ahx|hvl|med|okt|mptm|fc|dbm|digi|mtm)$/i.test(n) ? m[2] + '.' + m[1].toLowerCase() : n; }
    function mods(d) {
      return todos(d, 'a[href*="downmod.php"]').map(function (a) { var id = qs(a.getAttribute('href'), 'index'), n = nome(txt(a)), l = a.closest('tr'), au = l && l.querySelector('a[href*="view="]'); return id && n ? arq(n, solto(R + 'downmod.php?index=' + id, n, true), 0, { onde: au ? txt(au) : '' }) : null; }).filter(Boolean);
    }
    function autores(l, pos) {
      return pagina(R + 'newresult.php?request=list&search=' + E(l) + '&position=' + pos, 15).then(function (d) {
        var ja = {}, o = [], prox = null;
        todos(d, 'a[href^="detail.php"]').forEach(function (a) { var id = qs(a.getAttribute('href'), 'view'), n = txt(a); if (!id || !n || ja[id]) return; ja[id] = 1; o.push(dir(n, function () { return pagina(R + 'detail.php?detail=modules&view=' + id, 15).then(mods); })); });
        todos(d, 'a[href*="request="][href*="position="]').forEach(function (a) { var p = +qs(a.getAttribute('href'), 'position'), im = a.querySelector('img'); if (im && /right\.gif$/.test(im.getAttribute('src') || '') && p > pos) prox = p; });
        if (prox) o.push(paginas(Math.floor(prox / 50) + 1, prox, function (p) { return autores(l, p); }));
        return o;
      });
    }
    return {
      abre: function () { return Promise.resolve(['0-9'].concat('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')).map(function (l) { return dir(l, function () { return autores(l.toLowerCase(), 0); }); })); },
      busca: function (q) { return pagina(R + 'newresult.php?request=module&search=' + E(q) + '&position=0', 2).then(function (d) { return { itens: mods(d) }; }); }
    };
  })());

  acervo('modarchive', 'The Mod Archive', ['Módulos de tracker (MOD, XM, S3M, IT)', 'Tracker modules (MOD, XM, S3M, IT)'], (function () {
    var R = 'https://modarchive.org/index.php?request=';
    function lista(q, p) {
      return pagina(R + q + '&page=' + p, 2).then(function (d) {
        var ja = {}, o = [];
        todos(d, 'a[href*="moduleid="]').forEach(function (a) { var h = a.getAttribute('href'), id = qs(h, 'moduleid'), n = dec((h.split('#')[1] || '')); if (!id || !/\.[a-z0-9]{1,5}$/i.test(n) || ja[id]) return; ja[id] = 1; o.push(arq(n, solto('https://api.modarchive.org/downloads.php?moduleid=' + id, n), 0)); });
        if (todos(d, 'a[href*="page=' + (p + 1) + '"]').length) o.push(paginas(p + 1, p + 1, function (x) { return lista(q, x); }));
        return o;
      });
    }
    return {
      abre: function () { return Promise.resolve([dir(tr('Mais baixados', 'Most downloaded'), function () { return lista('view_chart&query=tophits', 1); }), dir(tr('Favoritos dos membros', 'Member favourites'), function () { return lista('view_chart&query=topfavourites', 1); }), dir(tr('Mais bem avaliados', 'Top rated'), function () { return lista('view_chart&query=topscore', 1); })]
        .concat('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(function (l) { return dir(l, function () { return lista('view_by_list&query=' + l, 1); }); }))); },
      busca: function (q) { return lista('search&query=' + E(q) + '&submit=Find&search_type=filename_or_songtitle', 1).then(function (l) { return { itens: l }; }); }
    };
  })());

  acervo('zxart', 'ZX Art (ZX Spectrum)', ['Músicas de ZX Spectrum, com festas e autores', 'ZX Spectrum music, with parties and authors'], (function () {
    var R = 'https://zxart.ee/zxtune/language:eng/';
    function campo(e, n) { for (var c = e.firstElementChild; c; c = c.nextElementSibling) if (c.nodeName === n) return txt(c); return ''; }
    function musicas(q, dias) {
      return pagina(R + q, dias || 5, true).then(function (d) {
        return todos(d, 'tune').map(function (t) {
          var id = campo(t, 'id'), n = campo(t, 'originalFileName') || campo(t, 'title'), ti = campo(t, 'title') || campo(t, 'internalTitle'), x = (/\.[a-z0-9]{1,5}$/i.exec(n) || [''])[0], m = /^(\d+):(\d+)/.exec(campo(t, 'time'));
          if (!id || !x) return null; var nm = (ti || n.slice(0, -x.length)) + x; return arq(nm, solto('https://zxart.ee/file/id:' + id, nm), m ? (+m[1] * 60 + +m[2]) * 1000 : 0, { onde: campo(t, 'internalAuthor') });
        }).filter(Boolean);
      });
    }
    function lista(q, tag, campoQ) { return function () { return pagina(R + 'action:' + q, 15, true).then(function (d) {
      return porLetra(todos(d, tag).map(function (a) { var id = campo(a, 'id'), n = campo(a, 'title'), y = campo(a, 'year'); return id && n ? dir(n + (y ? ' (' + y + ')' : ''), function () { return musicas('action:tunes/' + campoQ + ':' + id); }) : null; }).filter(Boolean).sort(ordem));
    }); }; }
    return {
      abre: function () { return Promise.resolve([dir(tr('As mais votadas', 'Top rated'), function () { return musicas('action:topTunes/limit:300'); }), dir(tr('Autores', 'Authors'), lista('authors', 'author', 'authorId')), dir(tr('Festas', 'Parties'), lista('parties', 'party', 'partyId'))]); },
      busca: function (q) { return musicas('action:search/query:' + E(q), 1).then(function (l) { return { itens: l }; }); }
    };
  })());

  acervo('zxtunes', 'ZXTunes', ['AY e YM do ZX Spectrum, por autor', 'ZX Spectrum AY and YM music, by author'], { abre: function () {
    function c(e, n) { var x = e.getElementsByTagName(n)[0]; return txt(x) || e.getAttribute(n) || ''; }
    return pagina('https://zxtunes.com/xml.php?scope=authors&fields=nickname,name,tracks,photo', 15, true).then(function (d) {
      return porLetra(todos(d, 'author').map(function (a) { var id = c(a, 'id'), n = c(a, 'nickname'); return id && n && c(a, 'tracks') !== '0' ? dir(n, function () {
        return pagina('https://zxtunes.com/xml.php?scope=tracks&fields=filename,title,duration,date&author_id=' + id, 15, true).then(function (d) {
          return todos(d, 'track').map(function (t) { var i = c(t, 'id'), f = c(t, 'filename'), x = (/\.[a-z0-9]{1,5}$/i.exec(f) || [''])[0]; return i && x ? arq((c(t, 'title') || f.slice(0, -x.length)) + x, solto('https://zxtunes.com/downloads.php?id=' + i, f), 0) : null; }).filter(Boolean);
        }); }) : null; }).filter(Boolean).sort(ordem));
    });
  } });

  acervo('aygor', 'Aygor (AY)', ['Conversões e músicas de AY e YM', 'AY and YM conversions and music'], { abre: function () { return pastaHttp('http://abrimaal.pro-e.pl/ayon/', 15); } });

  acervo('aminet', 'Aminet (Amiga)', ['Módulos do Amiga, por grupo e autor', 'Amiga modules, by group and author'], (function () {
    var R = 'https://aminet.net/';
    function lista(q, p) {
      return pagina(R + 'search?' + q + (p ? '&page=' + p : ''), 5).then(function (d) {
        var ja = {}, o = [];
        todos(d, 'tr.lightrow a[href*="mods/"], tr.darkrow a[href*="mods/"]').forEach(function (a) {
          var h = new URL(a.getAttribute('href'), R).pathname; if (!PACOTE.test(h) || ja[h]) return; ja[h] = 1;
          var l = a.closest('tr'), t = l ? todos(l, 'td') : []; o.push(pacote(dec(h.split('/').pop()), R + h.slice(1), { info: txt(t[t.length - 1]), onde: dec(h.split('/').slice(1, -1).join(' / ')) }));
        });
        if (o.length >= 40) o.push(paginas(p + 2, p + 1, function (x) { return lista(q, x); }));
        return o;
      });
    }
    return {
      abre: function () { return pagina(R + 'tree?path=mods', 15).then(function (d) {
        return todos(d, 'li').map(function (l) { var m = /^mods\/(\S+)\s+-\s+(.*)$/.exec(txt(l)); return m && !l.querySelector('li') ? dir(m[1], function () { return lista('path=' + E('mods/' + m[1]), 0); }, { info: m[2] }) : null; }).filter(Boolean);
      }); },
      busca: function (q) { return lista('name=' + E(q) + '&q_desc=OR&desc=' + E(q) + '&' + E('path[]') + '=mods', 0).then(function (l) { return { itens: l }; }); }
    };
  })());

  acervo('scene', 'scene.org', ['Música da demoscene: festas, grupos e discos', 'Demoscene music: parties, groups and disks'], { abre: function () { return pastaHttp('https://archive.scene.org/pub/music/', 10); } });

  acervo('khinsider', 'KHInsider', ['Trilhas em áudio gravado (MP3)', 'Soundtracks as recorded audio (MP3)'], (function () {
    var R = 'https://downloads.khinsider.com/';
    function faixas(id) {
      return pagina(R + 'game-soundtracks/album/' + id, 15).then(function (d) {
        var o = [], ja = {};
        todos(d, 'table#songlist tr').forEach(function (l) {
          var as = todos(l, 'td a[href*="/game-soundtracks/album/"]'); if (!as.length) return;
          var u = new URL(as[0].getAttribute('href'), R).href; if (ja[u]) return; ja[u] = 1;
          var tx = as.map(txt);
          o.push(arq((o.length < 9 ? '0' : '') + (o.length + 1) + ' ' + (tx[0] || dec(dec(u.split('/').pop())).replace(/\.\w+$/, '')) + '.mp3', BASE + 'p/' + E(u) + '/' + E((tx[0] || 'som') + '.mp3'), 0));
        });
        return o;
      });
    }
    function albuns(q, p) {
      return pagina(R + q + (q.indexOf('?') >= 0 ? '&' : '?') + 'page=' + p, 2).then(function (d) {
        var o = [], ja = {}, ult = 0;
        todos(d, 'table tr').forEach(function (l) {
          var a = todos(l, 'td a[href*="/game-soundtracks/album/"]').filter(function (x) { return txt(x); })[0]; if (!a) return;
          var id = a.getAttribute('href').split('/game-soundtracks/album/')[1].split(/[/?#]/)[0]; if (!id || ja[id]) return; ja[id] = 1;
          o.push(dir(txt(a), function () { return faixas(id); }, { info: todos(l, 'td').slice(-3).map(txt).filter(Boolean).join(' · ') }));
        });
        todos(d, 'a[href*="page="]').forEach(function (a) { ult = Math.max(ult, +qs(a.getAttribute('href'), 'page') || 0); });
        if (o.length && p < ult) o.push(paginas(p + 1, p + 1, function (x) { return albuns(q, x); }));
        return o;
      });
    }
    function grupo(q, sel) { return function () { return pagina(R + q, 15).then(function (d) {
      var ja = {}; return porLetra(todos(d, sel).map(function (a) { var h = (a.getAttribute('href') || '').replace(/^https?:\/\/[^/]+/, '').replace(/^\//, ''), n = txt(a); if (!h || !n || ja[h]) return null; ja[h] = 1; return dir(n, function () { return albuns(h, 1); }); }).filter(Boolean));
    }); }; }
    return {
      audio: true,
      abre: function () { return Promise.resolve([dir(tr('Por plataforma', 'By platform'), grupo('console-list', '#pageContent a[href*="game-soundtracks/"]')), dir(tr('Por ano', 'By year'), grupo('album-years', '#pageContent a[href*="game-soundtracks/"]')), dir(tr('Séries famosas', 'Popular series'), grupo('', '#homepagePopularSeries a'))]
        .concat('#ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(function (l) { return dir(l, function () { return albuns('game-soundtracks/browse/' + E(l), 1); }); }))); },
      busca: function (q) { return albuns('search?search=' + E(q), 1).then(function (l) { return { itens: l }; }); }
    };
  })());

  acervo('ocremix', 'OverClocked ReMix', ['Remixes de música de jogo, em MP3', 'Video game music remixes, in MP3'], (function () {
    var R = 'https://ocremix.org/';
    function remixes(q, of) {
      return pagina(R + q + (q.indexOf('?') >= 0 ? '&' : '?') + 'offset=' + of, 3).then(function (d) {
        var o = [], ja = {}, jogo = '';
        todos(d, 'a[href*="/game/"], a[href*="/remix/OCR"]').forEach(function (a) {
          var h = a.getAttribute('href'), n = txt(a).replace(/^["\u201c]|["\u201d]$/g, ''); if (!n) return;
          if (/\/game\//.test(h)) { jogo = n; return; }
          var id = (/\/remix\/(OCR\d+)/.exec(h) || [])[1]; if (!id || ja[id]) return; ja[id] = 1;
          var nm = (jogo && n.indexOf(jogo) < 0 ? jogo + ' - ' : '') + n + '.mp3'; o.push(arq(nm, BASE + 'p/' + E(R + 'remix/' + id) + '/' + E(nm), 0));
        });
        var t = /\bof\s+([\d,]+)/i.exec(txt(d.querySelector('ul.pagination'))), n = o.length;
        if (n && t && of + n < +t[1].replace(/,/g, '')) o.push(paginas(Math.round((of + n) / Math.max(n, 1)) + 1, of + n, function (x) { return remixes(q, x); }));
        return o;
      });
    }
    return {
      audio: true,
      abre: function () { return Promise.resolve([dir(tr('Mais novos', 'Latest'), function () { return remixes('remixes/', 0); }), dir(tr('Por plataforma', 'By system'), function () { return pagina(R + 'systems', 15).then(function (d) {
        var ja = {}; return todos(d, 'a[href^="/system/"]').map(function (a) { var h = a.getAttribute('href').replace(/^\//, ''), n = txt(a); if (!n || ja[h]) return null; ja[h] = 1; return dir(n, function () { return remixes(h + '/remixes', 0); }); }).filter(Boolean).sort(ordem);
      }); })]); },
      busca: function (q) { return remixes('quicksearch/remix/?qs_query=' + E(q) + '&qs_order=relevance', 0).then(function (l) { return { itens: l }; }); }
    };
  })());

  // ── para a interface ──
  function norm(t) { t = String(t || '').toLowerCase(); try { t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {} return t.replace(/[_\-.()\[\]]+/g, ' '); }
  /** as pastas dos acervos (cada uma só é lida quando abre) */
  O.pastas = function () { return A.map(function (a) { return dir(a.nome, a.abre, { onDesc: tr(a.desc[0], a.desc[1]) }); }); };
  /** abre uma pasta: preenche node.children */
  O.abre = function (node) {
    if (node.children) return Promise.resolve(node.children);
    if (node._onp) return node._onp;
    return node._onp = Promise.resolve().then(node.on).then(function (l) { node.children = l; node._onp = null; return l; }, function (e) { node._onp = null; throw e; });
  };
  /** procura em todos os acervos ao mesmo tempo; achou(nome, itens, total) a cada um que responde, fim() no último.
      Devolve a função que cancela (a pessoa mudou o que estava escrevendo). */
  O.busca = function (q, achou, fim) {
    var parou = false, falta = 0;
    var ruins = [];
    A.forEach(function (a) {
      if (!a.busca) return; falta++;
      Promise.resolve().then(function () { return a.busca(q, function () { return parou; }); }).then(function (r) { if (!parou && r && r.itens.length) achou(a.nome, r.itens, r.total || r.itens.length); }, function () { ruins.push(a.nome); })
        .then(function () { if (!--falta && !parou && fim) fim(ruins); });
    });
    return function () { parou = true; };
  };
  /** nome do jogo ou do álbum de uma música do acervo (para a tela) */
  O.album = function (u) {
    var p = String(u).slice(BASE.length).split('#')[0].split('/'), e = dec(p[1] || ''), s = e.split(/[?#]/)[0].split('/').filter(Boolean);
    if (p[0] === 'a') return dec(s[s.length - 1] || '').replace(PACOTE, '').replace(/\s*\((\d{4}|-).*$/, '').trim();
    if (p[0] === 'p') { if (/ocremix/.test(e)) return 'OverClocked ReMix'; var m = /\/album\/([^/]+)/.exec(e); return m ? dec(m[1]).replace(/-/g, ' ') : 'KHInsider'; }
    for (var i = 0; i < A.length; i++) if (/downmod|downloads\.php|\/file\/id:/.test(e) && e.indexOf(A[i].id === 'amp' ? 'amp.dascene' : A[i].id === 'modarchive' ? 'modarchive.org' : A[i].id === 'zxart' ? 'zxart.ee' : A[i].id === 'zxtunes' ? 'zxtunes.com' : '\u0000') >= 0) return A[i].nome;
    return dec(s[s.length - 2] || 'Online Archive').replace(/_/g, ' ');
  };
  O.eh = function (u) { return String(u || '').indexOf(BASE) === 0; };
  O.guardado = function (apagar) { return inv('online_guardado', { apagar: !!apagar }); };
  if (T && T.event && T.event.listen) T.event.listen('rg-online', function (e) { if (O.andamento) O.andamento(e.payload || {}); });
})();
