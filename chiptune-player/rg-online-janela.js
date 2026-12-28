/* Registro Gamer — a janela do Online Archive no Tracker e no Chiptune Studio: navega e busca nos acervos da internet
   (rg-online.js, o mesmo do Chiptune Player) e entrega a música escolhida para a importação.
   Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer
   SPDX-License-Identifier: GPL-3.0-or-later
   Licença GPL 3 com termos adicionais de crédito (seção 7): veja ADDITIONAL-TERMS.md no repositório. */
(function () {
  'use strict';
  var AQUI = (document.currentScript && document.currentScript.src || '').replace(/[^/]*$/, ''), pronto = null, caixa = null, op = null, pilha = [], cancela = null, espera = 0, vez = 0;
  function T(a, b) { return typeof window.rgT === 'function' ? window.rgT(a, b) : a; }
  function carrega() {
    if (window.RGOnline) return Promise.resolve(window.RGOnline);
    if (!pronto) pronto = new Promise(function (ok, ruim) {
      var s = document.createElement('script'); s.src = AQUI + 'rg-online.js?v=7';
      s.onload = function () { window.RGOnline ? ok(window.RGOnline) : ruim(new Error('rg-online.js')); };
      s.onerror = function () { pronto = null; ruim(new Error('rg-online.js')); }; document.head.appendChild(s);
    });
    return pronto;
  }
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  // acervos só de gravação (MP3, OGG): não há nota nem chip para importar
  var SO_AUDIO = /khinsider|overclocked|ocremix/i;
  function serve(x) { return x.type === 'dir' || op.aceita(x.name); }

  function monta() {
    if (caixa) return;
    var st = el('style'); st.textContent =
      '.rgoj{position:fixed;inset:0;z-index:60;display:none;place-items:center;background:#000a;padding:16px}.rgoj.show{display:grid}' +
      '.rgoj-b{display:flex;flex-direction:column;width:100%;max-width:620px;height:min(640px,calc(100vh - 32px));background:var(--bg2,#0b1d0b);color:var(--tx,#e6ffe6);border:1px solid var(--line2,#2a5a2a);border-radius:12px;padding:14px 16px;box-shadow:0 10px 40px #000c}' +
      '.rgoj-t{display:flex;align-items:center;gap:10px;margin-bottom:10px}.rgoj-t b{flex:1;font-size:17px;color:var(--ac2,#7f7)}' +
      '.rgoj button{font:inherit;color:inherit;background:none;border:0;cursor:pointer}.rgoj button:focus-visible{outline:2px solid var(--ac,#3f3)}' +
      '.rgoj-x{width:36px;height:36px;font-size:16px}.rgoj input{width:100%;box-sizing:border-box;font:inherit;font-size:14px;padding:9px 11px;border:1px solid var(--line2,#2a5a2a);border-radius:8px;background:var(--bg,#050c05);color:inherit}' +
      '.rgoj-c{display:flex;flex-wrap:wrap;gap:2px 6px;margin:10px 0 6px;font-size:12.5px}.rgoj-c button{color:var(--ac2,#7f7);text-decoration:underline;padding:4px 0}.rgoj-c span{padding:4px 0}' +
      '.rgoj-l{flex:1;overflow:auto;min-height:0}.rgoj-i{display:flex;gap:10px;align-items:center;width:100%;text-align:left!important;padding:9px 8px!important;border-radius:8px!important;font-size:13.5px!important}.rgoj-i:hover{background:var(--bg3,#143014)!important}' +
      '.rgoj-i i{font-style:normal;width:18px;text-align:center;flex:none}.rgoj-i span{flex:1;min-width:0;overflow-wrap:anywhere}.rgoj-i small{display:block;opacity:.7;font-size:11.5px}' +
      '.rgoj-g{font-size:12px;font-weight:700;margin:10px 8px 2px;color:var(--ac2,#7f7)}.rgoj-m{padding:14px 8px;font-size:13.5px;opacity:.85}.rgoj-e{min-height:18px;font-size:12.5px;margin-top:8px}';
    document.head.appendChild(st);
    caixa = el('div', 'rgoj'); caixa.innerHTML = '<div class="rgoj-b" role="dialog" aria-modal="true"><div class="rgoj-t"><b></b><button type="button" class="rgoj-x">✕</button></div><input type="search" autocomplete="off"><div class="rgoj-c"></div><div class="rgoj-l"></div><div class="rgoj-e" role="status"></div></div>';
    document.body.appendChild(caixa);
    caixa.addEventListener('click', function (e) { if (e.target === caixa) fecha(); });
    q('.rgoj-x').onclick = fecha;
    // o Tracker escuta o teclado e o mouse da janela toda: aqui dentro, não
    ['keydown', 'keyup', 'keypress', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'wheel', 'touchstart', 'touchmove', 'touchend', 'paste'].forEach(function (n) { caixa.addEventListener(n, function (e) { e.stopPropagation(); if (n === 'keydown' && e.key === 'Escape') fecha(); }); });
    q('input').oninput = function () { clearTimeout(espera); var t = this.value.trim(); espera = setTimeout(function () { t.length < 3 ? mostra() : busca(t); }, t.length < 3 ? 0 : 700); };
  }
  function q(s) { return caixa.querySelector(s); }
  function estado(t) { q('.rgoj-e').textContent = t || ''; }
  function fecha() { vez++; if (cancela) cancela(); cancela = null; clearTimeout(espera); caixa.classList.remove('show'); estado(''); if (op && op.fechou) op.fechou(); }
  function msg(t) { var L = q('.rgoj-l'); L.textContent = ''; L.appendChild(el('div', 'rgoj-m', t)); }
  function item(x, onde) {
    var b = el('button', 'rgoj-i'); b.type = 'button'; b.appendChild(el('i', '', x.type === 'dir' ? '📁' : '♪'));
    var s = el('span', '', x.name), sub = [x.onDesc, onde && x.onde, x.tam || x.info].filter(Boolean).join(' · '); if (sub) s.appendChild(el('small', '', sub)); b.appendChild(s);
    b.onclick = function () { x.type === 'dir' ? entra(x) : pega(x); };
    return b;
  }
  function lista(l, onde, L) {
    var n = 0; (function mais() {   // aos poucos: há pastas com milhares de itens
      var f = document.createDocumentFragment(), z = Math.min(l.length, n + 300); for (; n < z; n++) f.appendChild(item(l[n], onde)); L.appendChild(f);
      if (n < l.length) { var b = el('button', 'rgoj-i', T('Mostrar mais ', 'Show ') + (l.length - n) + T('', ' more')); b.type = 'button'; b.onclick = function () { b.remove(); mais(); }; L.appendChild(b); }
    })();
  }
  function mostra() {
    if (cancela) cancela(); cancela = null; vez++; estado('');
    var C = q('.rgoj-c'), L = q('.rgoj-l'), no = pilha[pilha.length - 1]; C.textContent = '';
    pilha.forEach(function (x, i) { if (i === pilha.length - 1) { C.appendChild(el('span', '', x.name)); return; } var b = el('button', '', x.name); b.type = 'button'; b.onclick = function () { q('input').value = ''; pilha.length = i + 1; mostra(); }; C.appendChild(b); C.appendChild(el('span', '', '›')); });
    var l = (no && no.children || []).filter(serve); L.textContent = ''; L.scrollTop = 0;
    if (!l.length) msg(no && no.children && no.children.length ? T('Nada aqui que dê para importar.', 'Nothing here can be imported.') : T('Pasta vazia.', 'Empty folder.')); else lista(l, false, L);
  }
  function entra(x) {
    var v = ++vez; if (cancela) cancela(); cancela = null; estado(T('Abrindo ', 'Opening ') + x.name + '…');
    carrega().then(function (o) { return o.abre(x); }).then(function () { if (v !== vez) return; if (q('input').value) { q('input').value = ''; pilha.length = 1; } pilha.push(x); mostra(); }, function (e) { if (v === vez) estado(T('Não consegui abrir: ', 'Could not open: ') + (e && e.message || e)); });
  }
  function pega(x) {
    var v = ++vez; estado(T('Baixando ', 'Downloading ') + x.name + '…');
    carrega().then(function (o) { return o.ler(x.path); }).then(function (b) { if (v !== vez) return; var u8 = b instanceof Uint8Array ? b.slice() : new Uint8Array(b), o = op; fecha(); o.escolhe({ nome: x.name.split(' - ').length > 1 && /\/a\//.test(x.path) ? decodeURIComponent(x.path.split('/').pop()) : x.name, url: x.path, u8: u8 }); },
      function (e) { if (v === vez) estado(T('Não consegui baixar: ', 'Could not download: ') + (e && e.message || e)); });
  }
  function busca(t) {
    if (cancela) cancela(); var v = ++vez, achou = 0, L = q('.rgoj-l'); q('.rgoj-c').textContent = ''; L.textContent = ''; L.scrollTop = 0; estado(T('Procurando nos acervos…', 'Searching the archives…'));
    carrega().then(function (o) {
      if (v !== vez) return;
      cancela = o.busca(t, function (nome, itens, total) {
        if (v !== vez || SO_AUDIO.test(nome)) return; var l = itens.filter(serve); if (!l.length) return; achou += l.length;
        L.appendChild(el('div', 'rgoj-g', nome + ' (' + (total > l.length ? l.length + T(' de ', ' of ') + total : l.length) + ')')); var d = el('div'); L.appendChild(d); lista(l, true, d);
      }, function (ruins) { if (v !== vez) return; estado(ruins && ruins.length ? T('Não responderam agora: ', 'Not answering now: ') + ruins.join(', ') : ''); if (!achou) msg(T('Nada encontrado para “', 'Nothing found for “') + t + '”.'); });
    }, function (e) { if (v === vez) estado(String(e && e.message || e)); });
  }
  // o: { aceita(nome) → dá para importar, escolhe({nome, url, u8}), fechou() }
  function abre(o) {
    op = o; monta(); caixa.classList.add('show'); q('b').textContent = '🌐 Online Archive'; q('.rgoj-x').title = T('Fechar', 'Close'); q('input').placeholder = T('Buscar em todos os acervos…', 'Search every archive…');
    if (matchMedia('(hover:hover)').matches) q('input').focus();
    if (pilha.length) return mostra();
    msg(T('Carregando…', 'Loading…'));
    carrega().then(function (x) { pilha = [{ type: 'dir', name: 'Online Archive', children: x.pastas().filter(function (d) { return !SO_AUDIO.test(d.name); }) }]; mostra(); }, function (e) { msg(String(e && e.message || e)); });
  }
  // arquivo ao lado de uma música do acervo (as _lib do PSF, o PDX do MDX, as amostras do Amiga)
  function vizinho(url, nome) {
    var enc = nome.split('/').map(encodeURIComponent).join('/'), m = /^(.*\/)([ug])\/([^/]+)\/[^/]*$/.exec(url), u;
    try {
      if (m) { var de = decodeURIComponent(m[3]); if (/[?#]/.test(de)) return Promise.reject(new Error('HTTP 404')); u = m[1] + 'u/' + encodeURIComponent(new URL(enc, de).href) + '/' + enc.split('/').pop(); }
      else u = new URL(enc, url).href;
    } catch (e) { return Promise.reject(e); }
    return carrega().then(function (o) { return o.ler(u); }).then(function (b) { return new Uint8Array(b instanceof Uint8Array ? b.slice() : b); });
  }
  window.RGOnlineJanela = { abre: abre, vizinho: vizinho };
})();
