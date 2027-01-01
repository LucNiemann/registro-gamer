/*
 * Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Licença GPL 3 com termos adicionais de crédito (seção 7): veja ADDITIONAL-TERMS.md no repositório.
 * GPL 3 license with additional attribution terms (section 7): see ADDITIONAL-TERMS.md in the repository.
 */
/* Chiptune Player — recursos extras, iguais no gadget do computador, no do celular e nos programas:
 *   atalhos de teclado e "pular para" (J) · continuar de onde parou · timer para desligar · favoritas e mais
 *   tocadas · ordenar e tirar duplicadas · barra com a forma de onda · velocidade e tom · MilkDrop (Butterchurn)
 *   · modo mini · menu MAIS.
 * Cada gadget cria um RGRecursos(host) e liga os botões; o host é a ponte para o player dele:
 *   t(pt,en) · estado() → {item, playing, paused, posMs, durMs, idx, count} · fila() → [item] · tocarFila(i)
 *   tocarLista(items, i) · alterna() · proxima() · anterior() · buscar(ms) · pausar() · volume() / setVolume(v)
 *   post(msg) (para o player) · jogo(item) · titulo(item) · podeGuardar(item) · ativo() (atalhos valem agora?)
 *   base (pasta do player) · programa / pc (booleanos) · mini(on) (programa de PC) · aviso(msg)
 *   saidas: {lista(), usa(id)} (escolher a saída de áudio; veja R.saida)
 * Os itens têm a cara {path, name, sub, label, durMs}. */
(function () {
  'use strict';
  if (window.RGRecursos) return;
  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function fmt(ms) { var s = Math.max(0, Math.floor((ms || 0) / 1000)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  function chave(it) { return it ? String(it.path || '') + (it.sub != null ? '#' + it.sub : '') : ''; }
  function magro(it) { var o = { path: it.path, name: it.name }; if (it.sub != null) o.sub = it.sub; if (it.label) o.label = it.label; if (it.durMs) o.durMs = it.durMs; return o; }
  function norm(t) { t = String(t || '').toLowerCase(); try { t = t.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) {} return t; }

  // ── estilo (uma vez por documento: a página e a janela flutuante do modo mini) ──
  var CSS = [
    '.rgr-pop{position:fixed;z-index:2147483100;background:#060d06;border:1px solid #1e4a1e;border-radius:6px;box-shadow:0 8px 30px rgba(0,0,0,.7);',
    'font:12px "Share Tech Mono",monospace;color:#9fe89f;min-width:220px;max-width:min(92vw,380px);padding:6px 0}',
    '.rgr-pop .rgr-it{display:flex;align-items:center;gap:8px;width:100%;text-align:left;background:none;border:0;color:#9fe89f;font:inherit;padding:7px 14px;cursor:pointer}',
    '.rgr-pop .rgr-it:hover,.rgr-pop .rgr-it.sel{background:#0f2a0f;color:#39ff14}',
    '.rgr-pop .rgr-it .rgr-ck{margin-left:auto;color:#39ff14}',
    '.rgr-pop .rgr-sep{height:1px;background:#153515;margin:5px 0}',
    '.rgr-pop .rgr-tit{padding:6px 14px 4px;font-size:10px;letter-spacing:2px;color:#3a8a3a;text-transform:uppercase}',
    '.rgr-pop .rgr-lin{display:flex;align-items:center;gap:8px;padding:6px 14px}',
    '.rgr-pop input[type=range]{flex:1;accent-color:#39ff14}',
    '.rgr-pop .rgr-val{min-width:52px;text-align:right;color:#39ff14}',
    '.rgr-pop .rgr-bts{display:flex;flex-wrap:wrap;gap:6px;padding:6px 14px}',
    '.rgr-pop .rgr-bt{background:transparent;border:1px solid #1e4a1e;border-radius:3px;color:#9fe89f;font:inherit;padding:4px 9px;cursor:pointer}',
    '.rgr-pop .rgr-bt:hover,.rgr-pop .rgr-bt.on{border-color:#39ff14;color:#39ff14}',
    '.rgr-pop .rgr-nota{padding:4px 14px 6px;font-size:10px;color:#3a7a3a;line-height:1.45}',
    '.rgr-ov{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.6);display:flex;align-items:flex-start;justify-content:center;padding-top:12vh}',
    '.rgr-pular{width:min(92vw,560px);background:#060d06;border:1px solid #1e4a1e;border-radius:6px;font:13px "Share Tech Mono",monospace;color:#9fe89f;box-shadow:0 10px 40px rgba(0,0,0,.8)}',
    '.rgr-pular input{width:100%;box-sizing:border-box;background:#0b160b;border:0;border-bottom:1px solid #1e4a1e;color:#39ff14;font:inherit;font-size:15px;padding:12px 14px;outline:none}',
    '.rgr-pular ul{list-style:none;margin:0;padding:4px 0;max-height:52vh;overflow:auto}',
    '.rgr-pular li{padding:6px 14px;cursor:pointer;display:flex;gap:10px}',
    '.rgr-pular li .n{color:#2a6a2a;min-width:34px;text-align:right}',
    '.rgr-pular li.sel,.rgr-pular li:hover{background:#0f2a0f;color:#39ff14}',
    '.rgr-pular .rgr-dica{padding:6px 14px;font-size:10px;color:#2a6a2a;border-top:1px solid #153515}',
    '.rgr-ajuda{width:min(92vw,520px);background:#060d06;border:1px solid #1e4a1e;border-radius:6px;font:12px "Share Tech Mono",monospace;color:#9fe89f;padding:14px 18px}',
    '.rgr-ajuda h3{margin:0 0 10px;font-size:11px;letter-spacing:2px;color:#39ff14}',
    '.rgr-ajuda table{border-collapse:collapse;width:100%}.rgr-ajuda td{padding:4px 6px;vertical-align:top}',
    '.rgr-ajuda kbd{display:inline-block;border:1px solid #2a5a2a;border-radius:3px;padding:0 5px;color:#39ff14;font:inherit;font-size:11px;margin:0 1px}',
    '.rgr-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483200;background:#081808;border:1px solid #39ff14;color:#39ff14;font:12px "Share Tech Mono",monospace;padding:8px 16px;border-radius:4px;pointer-events:none;transition:opacity .3s}',
    '.rgr-onda{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none}',
    '.rgr-com-onda{background:transparent!important}',
    '.rgr-com-onda>*:not(.rgr-onda):not([class*=thumb]){opacity:0}',
    '.rgr-retoma{display:flex;align-items:center;gap:8px;margin:6px auto;width:100%;max-width:560px;box-sizing:border-box;background:#071407;border:1px dashed #2a6a2a;border-radius:4px;padding:6px 10px;font:11px "Share Tech Mono",monospace;color:#7fd87f}',
    '.rgr-retoma b{color:#39ff14;font-weight:normal;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.rgr-retoma button{background:transparent;border:1px solid #2a6a2a;color:#9fe89f;font:inherit;border-radius:3px;padding:3px 8px;cursor:pointer}',
    '.rgr-retoma button:hover{border-color:#39ff14;color:#39ff14}',
    // celular em pé: o nome da música em cima (até 2 linhas) e os botões embaixo
    '@media (max-width:520px){.rgr-retoma{flex-wrap:wrap}.rgr-retoma b{flex:1 1 calc(100% - 40px);white-space:normal;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-height:1.35;text-align:left}.rgr-retoma button{padding:7px 10px}.rgr-retoma button[data-a=v]{flex:1}}',
    '.rgr-milk{position:fixed;inset:0;z-index:2147483050;background:#000}',
    '.rgr-milk canvas{width:100%;height:100%;display:block}',
    '.rgr-milk .rgr-mbar{position:absolute;left:0;right:0;bottom:0;display:flex;gap:8px;align-items:center;padding:10px 14px;background:linear-gradient(transparent,rgba(0,0,0,.75));opacity:0;transition:opacity .3s;font:12px "Share Tech Mono",monospace;color:#9fe89f}',
    '.rgr-milk:hover .rgr-mbar,.rgr-milk.mostra .rgr-mbar{opacity:1}',
    '.rgr-milk .rgr-mbar button{background:rgba(0,0,0,.5);border:1px solid #2a6a2a;color:#9fe89f;font:inherit;border-radius:3px;padding:4px 10px;cursor:pointer}',
    '.rgr-milk .rgr-mbar button.on{border-color:#39ff14;color:#39ff14}',
    '.rgr-milk .rgr-mnome{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#7fd87f}',
    '.rgr-milk .rgr-mtit{position:absolute;left:18px;top:14px;font:14px "Share Tech Mono",monospace;color:#fff;text-shadow:0 0 6px #000,0 0 2px #000;opacity:0;transition:opacity .6s}',
    '.rgr-mini{position:fixed;inset:0;z-index:2147483060;background:#040a04;display:flex;flex-direction:column;font:12px "Share Tech Mono",monospace;color:#9fe89f;user-select:none}',
    '.rgr-mini .m-top{display:flex;align-items:center;gap:8px;padding:6px 10px 2px}',
    '.rgr-mini .m-tx{flex:1;min-width:0}.rgr-mini .m-g{color:#39ff14;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.rgr-mini .m-t{color:#7fd87f;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.rgr-mini canvas{flex:1;min-height:24px;width:100%;display:block}',
    '.rgr-mini .m-bar{height:6px;margin:0 10px;background:#0c1e0c;border-radius:3px;cursor:pointer;position:relative}',
    '.rgr-mini .m-fill{position:absolute;left:0;top:0;bottom:0;background:#39ff14;border-radius:3px}',
    '.rgr-mini .m-ctl{display:flex;align-items:center;gap:6px;padding:6px 10px}',
    '.rgr-mini .m-ctl button{background:#0a180a;border:1px solid #1e4a1e;color:#9fe89f;font:inherit;border-radius:4px;padding:4px 9px;cursor:pointer}',
    '.rgr-mini .m-ctl button:hover{border-color:#39ff14;color:#39ff14}',
    '.rgr-mini .m-tm{margin-left:auto;color:#3a8a3a;font-size:11px}',
    '.rgr-estrela{background:none;border:0;cursor:pointer;color:#2a5a2a;font-size:16px;line-height:1;padding:0 4px;vertical-align:middle}',
    '.rgr-estrela.on{color:#ffd23a;text-shadow:0 0 6px rgba(255,210,58,.5)}'
  ].join('\n');
  function estilo(doc) {
    doc = doc || document;
    if (doc.getElementById('rgr-css')) return;
    var st = doc.createElement('style'); st.id = 'rgr-css'; st.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(st);
  }


  // ═════════════ skins (só as cores; botões, fontes e o jeito de cada tela continuam os do player) ═════════════
  // "Chiptune Player" é o original; "Chiptune Studio" usa a paleta do Chiptune Studio e
  // "Pistas" (rg-pistas.js) tem painéis claros sobre azul, com uma cor por canal. As cores do player estão
  // escritas direto no CSS, no HTML e nos desenhos: cada uma é trocada pela equivalente da paleta.
  var SKINS = { player: 'Chiptune Player', studio: 'Chiptune Studio', pistas: 'Voicebit' };
  var skinCor = 'studio';   // de qual skin são as cores que trocaCores põe
  var euSrc = document.currentScript && document.currentScript.src || '';
  function rgbHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0;
    if (mx !== mn) {
      var d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60;
    }
    return [h, s, l];
  }
  function hslRgb(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360;
    if (!s) { var v = Math.round(l * 255); return [v, v, v]; }
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    function f(t) { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }
    return [Math.round(f(h + 1 / 3) * 255), Math.round(f(h) * 255), Math.round(f(h - 1 / 3) * 255)];
  }
  // cores-âncora do Studio (as mais usadas no player caem exatamente nelas)
  var ANCORA_STUDIO = { '57,255,20': [168, 85, 247], '0,204,68': [192, 132, 252], '7,13,7': [12, 10, 20], '11,19,11': [19, 16, 31],
    '21,37,21': [44, 37, 71], '26,58,26': [44, 37, 71], '184,232,184': [233, 228, 255], '42,90,42': [111, 102, 153], '42,106,42': [111, 102, 153] };
  function corStudio(r, g, b) {
    var k = ANCORA_STUDIO[r + ',' + g + ',' + b]; if (k) return k;
    var h = rgbHsl(r, g, b), H = h[0], S = h[1], L = h[2];
    // só mexe no que é verde (o vermelho do medidor, o branco e o preto ficam)
    if (S < 0.08 || H < 60 || H > 190) return null;
    if (L < 0.16) return hslRgb(252, 0.33, Math.min(0.2, L * 1.1 + 0.01));               // fundos
    if (L > 0.7) return hslRgb(250, 0.9, Math.min(0.96, L + 0.04));                       // texto claro
    if (L < 0.45 && S < 0.6) return hslRgb(256, 0.32, Math.min(0.55, L * 1.15));          // linhas e texto apagado
    return hslRgb(271, Math.min(0.92, Math.max(0.55, S)), Math.min(0.82, L * 1.05 + 0.08)); // destaque
  }
  var COR_RE = /#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b|rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)/g;
  function trocaCores(txt, letra) {
    return String(txt).replace(COR_RE, function (m, hex, r, g, b, a) {
      var c;
      if (hex) { if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2]; c = [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)]; }
      else c = [+r, +g, +b];
      var n = skinCor === 'pistas' ? RGPistas.troca(c[0], c[1], c[2], letra, a != null ? +a : null) : corStudio(c[0], c[1], c[2]); if (!n) return m;
      if (hex) return '#' + n.map(function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
      return a != null ? 'rgba(' + n[0] + ',' + n[1] + ',' + n[2] + ',' + a + ')' : 'rgb(' + n[0] + ',' + n[1] + ',' + n[2] + ')';
    });
  }
  // :where() não pesa na especificidade: cada regra recolorida vale igual à original (e, vindo depois, ganha dela),
  // sem passar por cima das regras de estado do player (.on, :hover...)
  function prefixa(sel) {
    var qual = '[data-rgskin=' + skinCor + ']', SK = ':where(html' + qual + ')';
    return sel.split(',').map(function (x) { x = x.trim(); if (/^:root\b/.test(x)) return x.replace(/^:root/, ':root:where(' + qual + ')'); if (/^html\b/.test(x)) return x.replace(/^html/, 'html:where(' + qual + ')'); return SK + ' ' + x; }).join(',');
  }
  function regrasStudio(lista) {
    var out = [];
    for (var i = 0; i < lista.length; i++) {
      var r = lista[i];
      if (r.cssRules && r.media) { var dentro = regrasStudio(r.cssRules); if (dentro) out.push('@media ' + r.media.mediaText + '{' + dentro + '}'); continue; }
      if (!r.style || !r.selectorText) continue;
      var dec = [];
      for (var j = 0; j < r.style.length; j++) {
        var pn = r.style[j], v = r.style.getPropertyValue(pn), nv = trocaCores(v, /^(color|fill|stroke)$/.test(pn));
        if (nv !== v) dec.push(pn + ':' + nv + (r.style.getPropertyPriority(pn) ? '!important' : ''));
      }
      if (dec.length) out.push(prefixa(r.selectorText) + '{' + dec.join(';') + '}');
    }
    return out.join('\n');
  }
  window.RGRecursos = function (host) {
    var R = {}, t = function (pt, en) { return host.t ? host.t(pt, en) : pt; };
    estilo(document);
    R.chave = chave;

    function toast(msg, ms) {
      var d = document.createElement('div'); d.className = 'rgr-toast'; d.textContent = msg;
      document.body.appendChild(d);
      setTimeout(function () { d.style.opacity = '0'; setTimeout(function () { d.remove(); }, 400); }, ms || 1800);
    }
    R.toast = toast;

    // ── janelinha (popup) presa a um botão; fecha ao clicar fora ou Esc ──
    var popAberto = null;
    function fechaPop() { if (popAberto) { var p = popAberto; popAberto = null; p.remove(); if (p._fecha) p._fecha(); } }
    function pop(anc, monta) {
      fechaPop();
      var p = document.createElement('div'); p.className = 'rgr-pop';
      document.body.appendChild(p);
      monta(p);
      var r = anc && anc.getBoundingClientRect ? anc.getBoundingClientRect() : { left: innerWidth / 2 - 120, bottom: innerHeight / 3, top: innerHeight / 3 };
      var w = p.offsetWidth, h = p.offsetHeight;
      var x = Math.max(8, Math.min(innerWidth - w - 8, r.left));
      var y = r.bottom + 6; if (y + h > innerHeight - 8) y = Math.max(8, r.top - h - 6);
      p.style.left = x + 'px'; p.style.top = y + 'px';
      popAberto = p;
      setTimeout(function () {
        function fora(e) { if (!p.parentNode) { document.removeEventListener('mousedown', fora, true); return; } if (!p.contains(e.target) && e.target !== anc) { document.removeEventListener('mousedown', fora, true); fechaPop(); } }
        document.addEventListener('mousedown', fora, true);
      }, 0);
      return p;
    }
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && popAberto) { e.stopPropagation(); fechaPop(); } }, true);
    R.fechaPop = fechaPop;
    R.pop = pop;

    // ═════════════ favoritas e mais tocadas ═════════════
    // rgFavoritos1: { f: {chave: {it, t}}, c: {chave: {it, n, u}} } — fica neste aparelho (navegador ou programa)
    var FK = 'rgFavoritos1', fdb = LS.get(FK, null) || { f: {}, c: {} };
    function fsalva() { LS.set(FK, fdb); }
    var favOuvintes = [];
    R.fav = {
      e: function (it) { return !!(it && fdb.f[chave(it)]); },
      alterna: function (it) {
        if (!it || !host.podeGuardar(it)) { toast(t('Arquivos abertos do aparelho não entram nas favoritas', 'Files opened from the device can\'t be favorites')); return false; }
        var k = chave(it);
        if (fdb.f[k]) delete fdb.f[k]; else fdb.f[k] = { it: magro(it), t: Date.now() };
        fsalva(); favOuvintes.forEach(function (f) { try { f(); } catch (e) {} });
        toast(fdb.f[k] ? t('★ Nas favoritas', '★ Added to favorites') : t('Saiu das favoritas', 'Removed from favorites'));
        return !!fdb.f[k];
      },
      lista: function () { return Object.keys(fdb.f).map(function (k) { return fdb.f[k]; }).sort(function (a, b) { return b.t - a.t; }).map(function (x) { return x.it; }); },
      mais: function (n) { return Object.keys(fdb.c).map(function (k) { return fdb.c[k]; }).filter(function (x) { return x.n > 0; }).sort(function (a, b) { return b.n - a.n || b.u - a.u; }).slice(0, n || 100).map(function (x) { var o = magro(x.it); o._n = x.n; return o; }); },
      recentes: function (n) { return Object.keys(fdb.c).map(function (k) { return fdb.c[k]; }).sort(function (a, b) { return b.u - a.u; }).slice(0, n || 100).map(function (x) { return magro(x.it); }); },
      vezes: function (it) { var c = it && fdb.c[chave(it)]; return c ? c.n : 0; },
      ouvir: function (f) { favOuvintes.push(f); },
      // botão estrela: pinta sozinho conforme a faixa que está tocando
      botao: function (b) {
        b.classList.add('rgr-estrela'); b.type = 'button'; b.innerHTML = '★';
        function pinta() { var it = host.estado().item; b.classList.toggle('on', R.fav.e(it)); b.style.visibility = it ? '' : 'hidden';
          b.title = R.fav.e(it) ? t('Tirar das favoritas (F)', 'Remove from favorites (F)') : t('Favoritar esta música (F)', 'Add to favorites (F)'); }
        b.addEventListener('click', function (e) { e.stopPropagation(); R.fav.alterna(host.estado().item); });
        favOuvintes.push(pinta); faixaOuvintes.push(pinta); pinta();
        return b;
      }
    };
    // conta uma execução quando a faixa tocou 30 s (ou terminou antes disso)
    var contada = null, tocouMs = 0, ultPos = 0;
    function contaTick(st) {
      var it = st.item; if (!it || !st.playing || st.paused) return;
      var k = chave(it);
      if (contada === k) return;
      var d = Math.max(0, (st.posMs || 0) - ultPos); ultPos = st.posMs || 0;
      if (d > 0 && d < 3000) tocouMs += d;
      if (tocouMs >= 30000 || (st.durMs > 0 && st.durMs < 35000 && tocouMs >= st.durMs * 0.8)) {
        contada = k;
        if (!host.podeGuardar(it)) return;
        var c = fdb.c[k] || (fdb.c[k] = { it: magro(it), n: 0, u: 0 });
        c.it = magro(it); c.n++; c.u = Date.now();
        // limite: as 1500 mais tocadas/recentes
        var ks = Object.keys(fdb.c);
        if (ks.length > 1500) { ks.sort(function (a, b) { return (fdb.c[a].n * 1e13 + fdb.c[a].u) - (fdb.c[b].n * 1e13 + fdb.c[b].u); }); ks.slice(0, ks.length - 1500).forEach(function (x) { delete fdb.c[x]; }); }
        fsalva();
      }
    }

    // ═════════════ continuar de onde parou ═════════════
    var RK = 'rgRetomar1', rSalvoEm = 0;
    function retomaSalva(forca) {
      var st = host.estado(), fila = host.fila();
      if (!st.item || !fila.length) return;
      var now = Date.now(); if (!forca && now - rSalvoEm < 5000) return; rSalvoEm = now;
      var ok = [], idx = 0;
      fila.forEach(function (it, i) { if (host.podeGuardar(it)) { if (i === st.idx) idx = ok.length; ok.push(magro(it)); } });
      if (!ok.length || !host.podeGuardar(st.item)) return;
      LS.set(RK, { fila: ok.slice(0, 3000), idx: idx, posMs: Math.max(0, (st.posMs || 0) - 2000), t: now });
    }
    window.addEventListener('pagehide', function () { retomaSalva(true); });
    window.addEventListener('beforeunload', function () { retomaSalva(true); });
    R.retomar = {
      dados: function () { var d = LS.get(RK, null); return d && d.fila && d.fila.length ? d : null; },
      esquece: function () { try { localStorage.removeItem(RK); } catch (e) {} },
      // faixa do "continuar" + busca no ponto quando ela carregar
      vai: function (d) {
        d = d || R.retomar.dados(); if (!d) return;
        var alvo = Math.max(0, d.posMs | 0), k = chave(d.fila[d.idx]);
        pendente = alvo > 3000 ? { k: k, ms: alvo, ate: Date.now() + 20000 } : null;
        host.tocarLista(d.fila, Math.min(d.idx, d.fila.length - 1));
      },
      // cartão "Continuar de onde parou" (no lugar indicado); some quando algo começa a tocar
      cartao: function (onde) {
        var d = R.retomar.dados(); if (!d || !onde) return null;
        var it = d.fila[Math.min(d.idx, d.fila.length - 1)];
        var c = document.createElement('div'); c.className = 'rgr-retoma';
        c.innerHTML = '<span>⏯</span><b></b><button type="button" data-a="v"></button><button type="button" data-a="x">✕</button>';
        c.querySelector('b').textContent = t('Continuar: ', 'Resume: ') + (host.jogo(it) ? host.jogo(it) + ' — ' : '') + host.titulo(it) + ' (' + fmt(d.posMs) + ')';
        c.querySelector('[data-a=v]').textContent = t('▶ CONTINUAR', '▶ RESUME');
        c.querySelector('[data-a=x]').title = t('Esquecer', 'Dismiss');
        c.addEventListener('click', function (e) {
          var a = e.target.getAttribute && e.target.getAttribute('data-a'); if (!a) return;
          e.stopPropagation(); c.remove();
          if (a === 'v') R.retomar.vai(d); else R.retomar.esquece();
        });
        onde.appendChild(c);
        faixaOuvintes.push(function () { if (host.estado().playing && c.parentNode) c.remove(); });
        return c;
      }
    };
    var pendente = null;   // {k, ms}: busca quando a faixa do "continuar" começar

    // ═════════════ timer para desligar ═════════════
    var timer = { modo: 'off', fim: 0, id: null, volAntes: null };
    function timerPara(msg) {
      clearInterval(timer.id); timer.id = null;
      var v0 = host.volume(), passo = 0;
      // abaixa o volume em 8 s e pausa
      var id = setInterval(function () {
        passo++;
        host.setVolume(v0 * Math.max(0, 1 - passo / 40));
        if (passo >= 40) { clearInterval(id); host.pausar(); setTimeout(function () { host.setVolume(v0); }, 300); }
      }, 200);
      timer.modo = 'off'; timer.fim = 0; timerPinta();
      toast(msg || t('⏾ Timer: música pausada', '⏾ Sleep timer: paused'), 3000);
    }
    var timerBotoes = [];
    function timerTexto() {
      if (timer.modo === 'min') return fmt(timer.fim - Date.now());
      if (timer.modo === 'faixa') return t('fim da música', 'end of track');
      if (timer.modo === 'fila') return t('fim da fila', 'end of queue');
      return '';
    }
    function timerPinta() { timerBotoes.forEach(function (b) { b(timer.modo !== 'off', timerTexto()); }); }
    R.timer = {
      estado: function () { return { modo: timer.modo, texto: timerTexto() }; },
      ouvir: function (f) { timerBotoes.push(f); },
      liga: function (modo, min) {
        clearInterval(timer.id); timer.id = null;
        timer.modo = modo || 'off';
        if (modo === 'min') {
          timer.fim = Date.now() + min * 60000;
          timer.id = setInterval(function () { if (Date.now() >= timer.fim) timerPara(); else timerPinta(); }, 1000);
          toast(t('⏾ Desliga em ', '⏾ Sleep in ') + min + ' min');
        } else if (modo === 'faixa') toast(t('⏾ Desliga no fim desta música', '⏾ Sleep at the end of this track'));
        else if (modo === 'fila') toast(t('⏾ Desliga no fim da fila', '⏾ Sleep at the end of the queue'));
        else toast(t('Timer desligado', 'Sleep timer off'));
        timerPinta();
      },
      abre: function (anc) {
        pop(anc, function (p) {
          p.innerHTML = '<div class="rgr-tit">' + esc(t('Timer para desligar', 'Sleep timer')) + '</div><div class="rgr-bts"></div><div class="rgr-nota"></div>';
          var bx = p.querySelector('.rgr-bts');
          [[t('Desligado', 'Off'), 'off'], ['15 min', 'min', 15], ['30 min', 'min', 30], ['45 min', 'min', 45], ['60 min', 'min', 60], ['90 min', 'min', 90], ['2 h', 'min', 120],
           [t('Fim desta música', 'End of this track'), 'faixa'], [t('Fim da fila', 'End of queue'), 'fila']].forEach(function (o) {
            var b = document.createElement('button'); b.className = 'rgr-bt'; b.type = 'button'; b.textContent = o[0];
            if (timer.modo === o[1] && (o[1] !== 'min' || Math.abs((timer.fim - Date.now()) / 60000 - o[2]) < 1)) b.classList.add('on');
            b.addEventListener('click', function () { R.timer.liga(o[1], o[2]); fechaPop(); });
            bx.appendChild(b);
          });
          p.querySelector('.rgr-nota').textContent = timer.modo !== 'off' ? t('Ligado: ', 'On: ') + timerTexto() : t('A música abaixa devagar e pausa.', 'The music fades out and pauses.');
        });
      }
    };

    // ═════════════ ordenar e tirar duplicadas ═════════════
    R.ordenar = function (items, modo) {
      var a = items.slice();
      var nome = function (x) { return norm(host.titulo(x)); }, jogo = function (x) { return norm(host.jogo(x)); };
      if (modo === 'nome') a.sort(function (x, y) { return nome(x).localeCompare(nome(y)); });
      else if (modo === 'jogo') a.sort(function (x, y) { return jogo(x).localeCompare(jogo(y)) || String(x.path).localeCompare(String(y.path)) || (x.sub || 0) - (y.sub || 0); });
      else if (modo === 'dur') a.sort(function (x, y) { return (x.durMs || 9e9) - (y.durMs || 9e9); });
      else if (modo === 'inv') a.reverse();
      else if (modo === 'mist') { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var tt = a[i]; a[i] = a[j]; a[j] = tt; } }
      return a;
    };
    R.semDuplicadas = function (items) { var v = {}; return items.filter(function (x) { var k = chave(x); if (v[k]) return false; v[k] = 1; return true; }); };
    // menu "ordenar" de uma lista: aplicar(novaLista, texto)
    R.menuOrdenar = function (anc, items, aplicar) {
      pop(anc, function (p) {
        p.innerHTML = '<div class="rgr-tit">' + esc(t('Organizar a lista', 'Organize the list')) + '</div>';
        [['nome', t('Ordenar por nome', 'Sort by title')], ['jogo', t('Ordenar por jogo', 'Sort by game')], ['dur', t('Ordenar por duração', 'Sort by length')],
         ['inv', t('Inverter a ordem', 'Reverse order')], ['mist', t('Embaralhar', 'Shuffle')], ['-'], ['dup', t('Tirar duplicadas', 'Remove duplicates')]].forEach(function (o) {
          if (o[0] === '-') { var s = document.createElement('div'); s.className = 'rgr-sep'; p.appendChild(s); return; }
          var b = document.createElement('button'); b.type = 'button'; b.className = 'rgr-it'; b.textContent = o[1];
          b.addEventListener('click', function () {
            fechaPop();
            if (o[0] === 'dup') { var n = R.semDuplicadas(items); var tirou = items.length - n.length; if (!tirou) { toast(t('Nenhuma duplicada', 'No duplicates')); return; } aplicar(n); toast(tirou + t(' duplicada(s) removida(s)', ' duplicate(s) removed')); }
            else aplicar(R.ordenar(items, o[0]));
          });
          p.appendChild(b);
        });
      });
    };

    // ═════════════ barra com a forma de onda ═════════════
    // 240 colunas por faixa: o pico de cada trecho. Programa de PC: calculada inteira antes (motor nativo
    // num processo à parte); site e celular: desenhada enquanto toca e guardada para a próxima vez.
    var OK = 'rgOnda1', NB = 240, ondaDb = null;
    function odb() { if (!ondaDb) ondaDb = LS.get(OK, null) || { o: [], d: {} }; return ondaDb; }
    function ondaGuarda(k, pk) {
      var db = odb(), s = '';
      for (var i = 0; i < NB; i++) s += String.fromCharCode(48 + Math.max(0, Math.min(63, Math.round(pk[i] * 63))));
      if (!db.d[k]) db.o.push(k);
      db.d[k] = s;
      while (db.o.length > 400) delete db.d[db.o.shift()];
      LS.set(OK, db);
    }
    function ondaLe(k) { var s = odb().d[k]; if (!s) return null; var a = new Float32Array(NB); for (var i = 0; i < NB; i++) a[i] = (s.charCodeAt(i) - 48) / 63; return a; }
    var onda = { k: null, pk: new Float32Array(NB), tem: new Uint8Array(NB), cheia: false, barras: [], dur: 0, mudou: false };
    R.onda = {
      // põe o desenho dentro de uma barra de progresso (o preenchimento original fica invisível)
      anexar: function (bar, alt) {
        if (!bar || bar._rgOnda) return;
        var c = document.createElement('canvas'); c.className = 'rgr-onda';
        bar.insertBefore(c, bar.firstChild); bar._rgOnda = c;
        if (getComputedStyle(bar).position === 'static') bar.style.position = 'relative';
        if (alt) bar.style.height = alt + 'px';
        onda.barras.push({ bar: bar, cv: c });
      },
      // nova faixa: lê o que já foi guardado
      faixa: function (it, durMs) {
        var k = chave(it);
        if (k !== onda.k) {
          if (onda.k && onda.mudou) ondaGuarda(onda.k, onda.pk);
          onda.k = k; onda.mudou = false; onda.cheia = false;
          var g = ondaLe(k);
          onda.pk = g || new Float32Array(NB); onda.tem = new Uint8Array(NB); if (g) { onda.tem.fill(1); onda.cheia = true; }
          if (!g && host.ondaNativa && it) host.ondaNativa(it, function (pk) { if (onda.k !== k || !pk || !pk.length) return; for (var i = 0; i < NB; i++) { onda.pk[i] = pk[Math.floor(i * pk.length / NB)] || 0; onda.tem[i] = 1; } onda.cheia = true; onda.mudou = true; ondaGuarda(k, onda.pk); });
        }
        onda.dur = durMs || onda.dur;
      },
      // amostras que estão tocando agora (osciloscópio do player): preenche a coluna da posição atual
      vis: function (osc, posMs, durMs) {
        if (!onda.k || !(durMs > 0) || !osc) return;
        onda.dur = durMs;
        var i = Math.floor(posMs / durMs * NB); if (i < 0 || i >= NB) return;
        var m = 0; for (var j = 0; j < osc.length; j++) { var v = Math.abs(osc[j]); if (v > m) m = v; }
        m = Math.min(1, m * 1.15);
        if (!onda.tem[i] || (!onda.cheia && m > onda.pk[i])) { onda.pk[i] = onda.tem[i] ? Math.max(onda.pk[i], m) : m; onda.tem[i] = 1; onda.mudou = true; }
      },
      desenha: function (posMs, durMs) {
        var p = durMs > 0 ? Math.max(0, Math.min(1, posMs / durMs)) : 0;
        onda.barras.forEach(function (b) {
          var c = b.cv, w = c.clientWidth, h = c.clientHeight; if (!w || !h) return;
          var d = Math.min(2, window.devicePixelRatio || 1);
          if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
          b.bar.classList.add('rgr-com-onda');
          var x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h);
          var bw = w / NB, meio = h / 2, mx = 0;
          // normalizada pelo maior pico da faixa (músicas de volume baixo, como as do NES, também enchem a barra)
          for (var k = 0; k < NB; k++) if (onda.tem[k] && onda.pk[k] > mx) mx = onda.pk[k];
          var esc = mx > 0.02 ? 1 / mx : 1;
          for (var i = 0; i < NB; i++) {
            var tocado = (i + 0.5) / NB <= p;
            var a = onda.tem[i] ? Math.max(0.06, Math.min(1, onda.pk[i] * esc)) : 0.04;
            x.fillStyle = tocado ? (onda.tem[i] ? '#39ff14' : '#1f7a1f') : (onda.tem[i] ? '#1d4d1d' : '#112611');
            var hh = Math.max(1, a * (h - 2));
            x.fillRect(i * bw, meio - hh / 2, Math.max(1, bw - (bw > 2 ? 1 : 0)), hh);
          }
          x.fillStyle = '#b8ffb0'; x.fillRect(Math.round(p * w) - 1, 0, 2, h);
        });
      },
      guarda: function () { if (onda.k && onda.mudou) { ondaGuarda(onda.k, onda.pk); onda.mudou = false; } }
    };
    window.addEventListener('pagehide', function () { R.onda.guarda(); });

    // ═════════════ velocidade e tom ═════════════
    var tempo = { speed: 1, semis: 0 }, tempoOuvintes = [];
    function tempoManda() { host.post({ type: 'tempo', speed: tempo.speed, semis: tempo.semis }); tempoOuvintes.forEach(function (f) { try { f(tempo); } catch (e) {} }); }
    R.tempo = {
      atual: function () { return { speed: tempo.speed, semis: tempo.semis }; },
      ouvir: function (f) { tempoOuvintes.push(f); },
      set: function (s, p) { tempo.speed = Math.max(0.25, Math.min(4, s)); tempo.semis = Math.max(-12, Math.min(12, Math.round(p))); tempoManda(); },
      // depois que o player recarrega (nova página do player), manda de novo
      reenvia: function () { if (tempo.speed !== 1 || tempo.semis !== 0) tempoManda(); },
      abre: function (anc) {
        pop(anc, function (p) {
          p.innerHTML = '<div class="rgr-tit">' + esc(t('Velocidade e tom', 'Speed and pitch')) + '</div>' +
            '<div class="rgr-lin"><span>' + esc(t('Velocidade', 'Speed')) + '</span><input type="range" min="0.5" max="2" step="0.05" data-k="s"><span class="rgr-val" data-v="s"></span></div>' +
            '<div class="rgr-lin"><span>' + esc(t('Tom', 'Pitch')) + '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</span><input type="range" min="-12" max="12" step="1" data-k="p"><span class="rgr-val" data-v="p"></span></div>' +
            '<div class="rgr-bts"><button type="button" class="rgr-bt" data-a="0">' + esc(t('Normal', 'Reset')) + '</button><button type="button" class="rgr-bt" data-a="v">' + esc(t('Disco (vel. + tom juntos)', 'Vinyl (speed + pitch)')) + '</button></div>' +
            '<div class="rgr-nota">' + esc(t('A velocidade muda sem mudar o tom, e o tom muda sem mudar a velocidade. Bom para estudar a música e tirar no Tracker.', 'Speed changes without changing pitch, and pitch without changing speed. Handy for learning a song for the Tracker.')) + '</div>';
          var is = p.querySelector('[data-k=s]'), ip = p.querySelector('[data-k=p]'), vs = p.querySelector('[data-v=s]'), vp = p.querySelector('[data-v=p]');
          function pinta() { is.value = tempo.speed; ip.value = tempo.semis; vs.textContent = tempo.speed.toFixed(2) + '×'; vp.textContent = (tempo.semis > 0 ? '+' : '') + tempo.semis + ' st'; }
          var tm = null;
          function muda() { vs.textContent = (+is.value).toFixed(2) + '×'; vp.textContent = (+ip.value > 0 ? '+' : '') + ip.value + ' st'; clearTimeout(tm); tm = setTimeout(function () { R.tempo.set(+is.value, +ip.value); }, 120); }
          is.addEventListener('input', muda); ip.addEventListener('input', muda);
          p.querySelector('[data-a="0"]').addEventListener('click', function () { R.tempo.set(1, 0); pinta(); });
          // "disco": o tom acompanha a velocidade (como rotação de vinil)
          p.querySelector('[data-a=v]').addEventListener('click', function () { var st = Math.round(12 * Math.log(tempo.speed) / Math.LN2); R.tempo.set(tempo.speed, st); pinta(); });
          pinta();
        });
      }
    };

    // ═════════════ MilkDrop (Butterchurn, de Jordan Berg — MIT) ═════════════
    var milk = null, milkCarga = null, ultOsc = null;
    function carregaScript(src) {
      return new Promise(function (ok, erro) {
        var s = document.createElement('script'); s.src = src; s.async = true;
        // (alguma página com AMD/define faria o Butterchurn não criar a variável global)
        var def = window.define; try { window.define = undefined; } catch (e) {}
        s.onload = function () { try { window.define = def; } catch (e) {} ok(); };
        s.onerror = function () { try { window.define = def; } catch (e) {} erro(new Error(src)); };
        document.head.appendChild(s);
      });
    }
    function milkCarrega() {
      if (window.butterchurn && window.butterchurnPresets) return Promise.resolve();
      if (!milkCarga) milkCarga = carregaScript(host.base + 'milkdrop/butterchurn.min.js?v=1').then(function () { return carregaScript(host.base + 'milkdrop/butterchurnPresets.min.js?v=1'); });
      return milkCarga;
    }
    R.milk = {
      aberto: function () { return !!milk; },
      // as amostras chegam do player (o mesmo osciloscópio de cima): 256 valores de -1 a 1
      vis: function (osc) { ultOsc = osc; },
      abre: function () {
        if (milk) return;
        var cv0 = document.createElement('canvas');
        if (!cv0.getContext('webgl2')) { toast(t('Este aparelho não tem WebGL 2: o MilkDrop não roda aqui', 'This device has no WebGL 2: MilkDrop can\'t run here'), 3500); return; }
        var ov = document.createElement('div'); ov.className = 'rgr-milk mostra';
        ov.innerHTML = '<canvas></canvas><div class="rgr-mtit"></div><div class="rgr-mbar"><button type="button" data-a="ant">◀</button><button type="button" data-a="prox">▶</button><button type="button" data-a="alea">' + esc(t('ALEATÓRIO', 'RANDOM')) + '</button><button type="button" data-a="auto" class="on">AUTO</button><span class="rgr-mnome">' + esc(t('carregando o MilkDrop…', 'loading MilkDrop…')) + '</span><button type="button" data-a="cheia">⤢</button><button type="button" data-a="x">✕</button></div>';
        document.body.appendChild(ov);
        var cv = ov.querySelector('canvas'), nome = ov.querySelector('.rgr-mnome'), tit = ov.querySelector('.rgr-mtit');
        milk = { ov: ov, viz: null, raf: 0, nomes: [], i: 0, auto: true, troca: 0, hist: [] };
        var m = milk;
        setTimeout(function () { ov.classList.remove('mostra'); }, 2500);
        function fecha() {
          if (milk !== m) return;
          cancelAnimationFrame(m.raf); milk = null; ov.remove();
          document.removeEventListener('keydown', tecla, true);
          if (document.fullscreenElement === ov) try { document.exitFullscreen(); } catch (e) {}
        }
        function tecla(e) {
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fecha(); }
          else if (e.key === 'ArrowRight' || e.key === 'n') { e.preventDefault(); e.stopPropagation(); vai(1); }
          else if (e.key === 'ArrowLeft' || e.key === 'p') { e.preventDefault(); e.stopPropagation(); vai(-1); }
          else if (e.key === 'r') { e.stopPropagation(); vai(0); }
        }
        document.addEventListener('keydown', tecla, true);
        function usa(i, blend) {
          if (!m.viz || !m.nomes.length) return;
          m.i = (i + m.nomes.length) % m.nomes.length;
          var n = m.nomes[m.i];
          try { m.viz.loadPreset(m.lista[n], blend == null ? 2.7 : blend); } catch (e) {}
          nome.textContent = n;
          m.troca = performance.now();
        }
        function vai(d) { if (d === 0) { m.hist.push(m.i); usa(Math.floor(Math.random() * m.nomes.length)); } else if (d < 0 && m.hist.length) usa(m.hist.pop(), 1); else { m.hist.push(m.i); usa(m.i + d); } }
        ov.querySelector('.rgr-mbar').addEventListener('click', function (e) {
          var a = e.target.getAttribute('data-a'); if (!a) return;
          if (a === 'x') fecha(); else if (a === 'prox') vai(1); else if (a === 'ant') vai(-1); else if (a === 'alea') vai(0);
          else if (a === 'auto') { m.auto = !m.auto; e.target.classList.toggle('on', m.auto); }
          else if (a === 'cheia') { if (document.fullscreenElement) document.exitFullscreen(); else if (ov.requestFullscreen) ov.requestFullscreen().catch(function () {}); }
        });
        ov.addEventListener('dblclick', function (e) { if (e.target === cv) { if (document.fullscreenElement) document.exitFullscreen(); else if (ov.requestFullscreen) ov.requestFullscreen().catch(function () {}); } });
        ov.addEventListener('mousemove', function () { ov.classList.add('mostra'); clearTimeout(m.esc); m.esc = setTimeout(function () { ov.classList.remove('mostra'); }, 2200); });
        // título da música por alguns segundos quando a faixa troca
        m.titulo = function () { var st = host.estado(); if (!st.item) return; tit.textContent = (host.jogo(st.item) ? host.jogo(st.item) + ' — ' : '') + host.titulo(st.item); tit.style.opacity = '1'; clearTimeout(m.tt); m.tt = setTimeout(function () { tit.style.opacity = '0'; }, 5000); };
        milkCarrega().then(function () {
          if (milk !== m) return;
          var bc = window.butterchurn.default || window.butterchurn, bp = window.butterchurnPresets.default || window.butterchurnPresets;
          var ctx;
          try { ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, 44100, 44100); } catch (e) { ctx = null; }
          if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); ctx.suspend(); } catch (e) {} }
          var d = Math.min(2, window.devicePixelRatio || 1);
          function tam() { var w = ov.clientWidth, h = ov.clientHeight; cv.width = Math.round(w * d); cv.height = Math.round(h * d); if (m.viz) m.viz.setRendererSize(cv.width, cv.height); }
          tam(); window.addEventListener('resize', tam);
          m.viz = bc.createVisualizer(ctx, cv, { width: cv.width, height: cv.height, pixelRatio: 1, textureRatio: 1 });
          m.lista = bp.getPresets(); m.nomes = Object.keys(m.lista);
          usa(Math.floor(Math.random() * m.nomes.length), 0);
          m.titulo();
          var tb = new Uint8Array(1024), tl = new Uint8Array(1024), tr = new Uint8Array(1024);
          var t0 = performance.now();
          (function quadro(ts) {
            if (milk !== m) { window.removeEventListener('resize', tam); return; }
            m.raf = requestAnimationFrame(quadro);
            var o = ultOsc, st = host.estado();
            var vivo = o && st.playing && !st.paused;
            for (var i = 0; i < 1024; i++) {
              var v = vivo ? o[Math.floor(i * o.length / 1024)] || 0 : 0;
              var b = Math.max(0, Math.min(255, Math.round(128 + v * 127)));
              tb[i] = tl[i] = tr[i] = b;
            }
            try { m.viz.render({ audioLevels: { timeByteArray: tb, timeByteArrayL: tl, timeByteArrayR: tr }, elapsedTime: (ts - t0) / 1000 }); } catch (e) {}
            t0 = ts;
            if (m.auto && performance.now() - m.troca > 25000) vai(0);
          })(performance.now());
        }).catch(function () { nome.textContent = t('Não deu para carregar o MilkDrop', 'Could not load MilkDrop'); });
      }
    };

    // ═════════════ modo mini ═════════════
    // site (Chrome/Edge no computador): janela flutuante que fica por cima das outras (Document Picture-in-Picture)
    // programa de PC: a própria janela encolhe e fica por cima (host.mini)
    var mini = null;
    function miniMonta(doc, alvo, aoFechar) {
      estilo(doc);
      var el = doc.createElement('div'); el.className = 'rgr-mini';
      el.innerHTML = '<div class="m-top"><button type="button" class="rgr-estrela" data-a="fav">★</button><div class="m-tx"><div class="m-g"></div><div class="m-t"></div></div></div>' +
        '<canvas></canvas><div class="m-bar"><div class="m-fill"></div></div>' +
        '<div class="m-ctl"><button type="button" data-a="ant">⏮</button><button type="button" data-a="pp">⏯</button><button type="button" data-a="prox">⏭</button><span class="m-tm"></span><button type="button" data-a="volta" title="">⤢</button></div>';
      alvo.appendChild(el);
      el.querySelector('[data-a=volta]').title = t('Voltar ao player completo', 'Back to the full player');
      el.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-a]') : null; if (!b) return;
        var a = b.getAttribute('data-a');
        if (a === 'pp') host.alterna(); else if (a === 'prox') host.proxima(); else if (a === 'ant') host.anterior();
        else if (a === 'fav') R.fav.alterna(host.estado().item); else if (a === 'volta') aoFechar();
      });
      var bar = el.querySelector('.m-bar');
      bar.addEventListener('click', function (e) { var st = host.estado(); if (!(st.durMs > 0)) return; var r = bar.getBoundingClientRect(); host.buscar((e.clientX - r.left) / r.width * st.durMs); });
      doc.addEventListener('keydown', function (e) { if (e.key === ' ' && e.target === doc.body) { e.preventDefault(); host.alterna(); } });
      return {
        el: el,
        pinta: function () {
          var st = host.estado(), it = st.item;
          el.querySelector('.m-g').textContent = it ? (host.jogo(it) || 'Chiptune Player') : 'Chiptune Player';
          el.querySelector('.m-t').textContent = it ? host.titulo(it) : t('— selecione uma música —', '— pick a track —');
          el.querySelector('.m-fill').style.width = (st.durMs > 0 ? Math.min(100, st.posMs / st.durMs * 100) : 0) + '%';
          el.querySelector('.m-tm').textContent = fmt(st.posMs) + (st.durMs > 0 ? ' / ' + fmt(st.durMs) : '');
          var f = el.querySelector('[data-a=fav]'); f.classList.toggle('on', R.fav.e(it));
          el.querySelector('[data-a=pp]').textContent = st.playing && !st.paused ? '⏸' : '▶';
        },
        osc: function (o) {
          var c = el.querySelector('canvas'), w = c.clientWidth, h = c.clientHeight; if (!w || !h || !o) return;
          if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
          var x = c.getContext('2d'); x.clearRect(0, 0, w, h);
          x.strokeStyle = '#39ff14'; x.lineWidth = 1.5; x.shadowColor = '#39ff14'; x.shadowBlur = 4; x.beginPath();
          for (var i = 0; i < o.length; i++) { var px = i / (o.length - 1) * w, py = h / 2 - o[i] * h * 0.45; if (i) x.lineTo(px, py); else x.moveTo(px, py); }
          x.stroke();
        }
      };
    }
    R.mini = {
      pode: function () { return !!(host.mini || window.documentPictureInPicture); },
      aberto: function () { return !!mini; },
      abre: function () {
        if (mini) { R.mini.fecha(); return; }
        if (host.mini) {
          // programa de PC: a janela encolhe; o mini cobre o player
          var m = { tipo: 'prog' };
          m.ui = miniMonta(document, document.body, function () { R.mini.fecha(); });
          mini = m; host.mini(true); m.ui.pinta();
          return;
        }
        if (!window.documentPictureInPicture) { toast(t('Modo mini: use o Chrome ou o Edge no computador (ou o programa do Chiptune Player)', 'Mini mode: use Chrome or Edge on a computer (or the Chiptune Player program)'), 4000); return; }
        window.documentPictureInPicture.requestWindow({ width: 380, height: 160 }).then(function (w) {
          w.document.title = 'Chiptune Player';
          w.document.body.style.cssText = 'margin:0;background:#040a04';
          // a fonte do player (se a página tiver carregado)
          document.querySelectorAll('link[href*="fonts.googleapis"]').forEach(function (l) { w.document.head.appendChild(l.cloneNode(true)); });
          var m = { tipo: 'pip', w: w };
          m.ui = miniMonta(w.document, w.document.body, function () { w.close(); });
          m.ui.el.style.position = 'absolute';
          mini = m; m.ui.pinta();
          w.addEventListener('pagehide', function () { if (mini === m) mini = null; });
        }).catch(function () { toast(t('Não deu para abrir a janela flutuante', 'Could not open the floating window')); });
      },
      fecha: function () {
        var m = mini; if (!m) return; mini = null;
        if (m.tipo === 'pip') { try { m.w.close(); } catch (e) {} }
        else { m.ui.el.remove(); host.mini(false); }
      }
    };

    // ═════════════ atalhos de teclado e "pular para" (J) ═════════════
    function pular() {
      var fila = host.fila(); if (!fila.length) { toast(t('A fila está vazia', 'The queue is empty')); return; }
      var ov = document.createElement('div'); ov.className = 'rgr-ov';
      ov.innerHTML = '<div class="rgr-pular"><input type="text" autocomplete="off" spellcheck="false"><ul></ul><div class="rgr-dica"></div></div>';
      document.body.appendChild(ov);
      var inp = ov.querySelector('input'), ul = ov.querySelector('ul'), sel = 0, res = [];
      inp.placeholder = t('Pular para… (digite parte do nome ou do jogo)', 'Jump to… (type part of the title or game)');
      ov.querySelector('.rgr-dica').textContent = t('↑↓ escolher · Enter tocar · Esc fechar', '↑↓ choose · Enter play · Esc close');
      var tx = fila.map(function (it) { return norm(host.jogo(it) + ' ' + host.titulo(it) + ' ' + (it.name || '')); });
      function lista() {
        var q = norm(inp.value).split(/\s+/).filter(Boolean);
        res = []; for (var i = 0; i < fila.length && res.length < 200; i++) if (q.every(function (w) { return tx[i].indexOf(w) >= 0; })) res.push(i);
        sel = Math.min(sel, Math.max(0, res.length - 1));
        var cur = host.estado().idx;
        ul.innerHTML = res.map(function (i, k) { var it = fila[i]; return '<li data-k="' + k + '" class="' + (k === sel ? 'sel' : '') + '"><span class="n">' + (i + 1) + '</span><span>' + (i === cur ? '▶ ' : '') + esc((host.jogo(it) ? host.jogo(it) + ' — ' : '') + host.titulo(it)) + '</span></li>'; }).join('');
        var s = ul.querySelector('.sel'); if (s) s.scrollIntoView({ block: 'nearest' });
      }
      function fecha() { ov.remove(); }
      function vai(k) { if (res[k] == null) return; fecha(); host.tocarFila(res[k]); }
      inp.addEventListener('input', function () { sel = 0; lista(); });
      inp.addEventListener('keydown', function (e) {
        e.stopPropagation();
        if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(res.length - 1, sel + 1); lista(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); lista(); }
        else if (e.key === 'Enter') { e.preventDefault(); vai(sel); }
        else if (e.key === 'Escape') { e.preventDefault(); fecha(); }
      });
      ul.addEventListener('click', function (e) { var li = e.target.closest('li'); if (li) vai(+li.getAttribute('data-k')); });
      ov.addEventListener('mousedown', function (e) { if (e.target === ov) fecha(); });
      lista(); inp.focus();
    }
    R.pular = pular;
    var ATALHOS = [
      ['Espaço', 'Space', t('tocar / pausar', 'play / pause')],
      ['← →', '← →', t('voltar / avançar 5 s (com Shift: 30 s)', 'back / forward 5 s (with Shift: 30 s)')],
      ['Ctrl+← Ctrl+→', 'Ctrl+← Ctrl+→', t('música anterior / próxima', 'previous / next track')],
      ['↑ ↓', '↑ ↓', t('volume', 'volume')],
      ['J', 'J', t('pular para uma música da fila', 'jump to a track in the queue')],
      ['F', 'F', t('favoritar a música', 'favorite the track')],
      ['M', 'M', t('MilkDrop', 'MilkDrop')],
      ['T', 'T', t('timer para desligar', 'sleep timer')],
      ['V', 'V', t('velocidade e tom', 'speed and pitch')],
      ['?', '?', t('esta ajuda', 'this help')]
    ];
    R.ajuda = function () {
      var ov = document.createElement('div'); ov.className = 'rgr-ov';
      ov.innerHTML = '<div class="rgr-ajuda"><h3>' + esc(t('ATALHOS DE TECLADO', 'KEYBOARD SHORTCUTS')) + '</h3><table>' + ATALHOS.map(function (a) {
        return '<tr><td>' + (t(a[0], a[1])).split(' ').map(function (k) { return '<kbd>' + esc(k) + '</kbd>'; }).join(' ') + '</td><td>' + esc(a[2]) + '</td></tr>';
      }).join('') + '</table></div>';
      document.body.appendChild(ov);
      function fecha() { ov.remove(); document.removeEventListener('keydown', k, true); }
      function k(e) { e.stopPropagation(); e.preventDefault(); fecha(); }
      ov.addEventListener('mousedown', fecha);
      setTimeout(function () { document.addEventListener('keydown', k, true); }, 0);
    };
    document.addEventListener('keydown', function (e) {
      if (e.defaultPrevented || e.altKey || e.metaKey) return;
      var tg = e.target, tag = tg && tg.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (tg && tg.isContentEditable)) return;
      if (!host.ativo()) return;
      if (milk && /^(Arrow|Escape|n|p|r)/.test(e.key)) return;   // o MilkDrop usa as setas
      var st = host.estado(), k = e.key, ctrl = e.ctrlKey;
      var fez = true;
      if (k === ' ' || k === 'Spacebar') { if (tag === 'BUTTON') return; host.alterna(); }
      else if (ctrl && k === 'ArrowRight') host.proxima();
      else if (ctrl && k === 'ArrowLeft') host.anterior();
      else if (!ctrl && (k === 'ArrowRight' || k === 'ArrowLeft')) { if (!(st.durMs > 0) || !st.item) return; var d = (e.shiftKey ? 30000 : 5000) * (k === 'ArrowRight' ? 1 : -1); host.buscar(Math.max(0, Math.min(st.durMs - 500, (st.posMs || 0) + d))); }
      else if (!ctrl && (k === 'ArrowUp' || k === 'ArrowDown')) { var v = host.volume(); v = Math.max(0, Math.min(2, Math.round((v + (k === 'ArrowUp' ? 0.1 : -0.1)) * 10) / 10)); host.setVolume(v); toast(t('Volume ', 'Volume ') + Math.round(v * 100) + '%', 900); }
      else if (ctrl) return;
      else if (k === 'j' || k === 'J') pular();
      else if (k === 'f' || k === 'F') { if (st.item) R.fav.alterna(st.item); }
      else if (k === 'm' || k === 'M') R.milk.abre();
      else if (k === 't' || k === 'T') R.timer.abre(null);
      else if (k === 'v' || k === 'V') R.tempo.abre(null);
      else if (k === '?') R.ajuda();
      else fez = false;
      if (fez) { e.preventDefault(); e.stopPropagation(); }
    });


    // ═════════════ skins ═════════════
    var skinAtual = 'player', skinObs = null, skinFolha = null;
    function raizes() { return host.raizes ? host.raizes() : []; }
    function dentro(el) { var rs = raizes(); for (var i = 0; i < rs.length; i++) if (rs[i] && rs[i].contains(el)) return true; return !!(el && el.closest && el.closest('.rgr-pop,.rgr-mini,.rgr-ov,.rgr-retoma,.rgr-toast')); }
    // estilos escritos no HTML (style="..." e fill/stroke dos SVG): a cor original fica guardada para voltar
    function mapeiaEl(el) {
      if (!el || el.nodeType !== 1) return;
      var st = el.getAttribute('style');
      if (st && (st.indexOf('#') >= 0 || st.indexOf('rgb') >= 0)) {
        // data-rgsk0 = estilo original (do player); data-rgsk1 = o que a skin pôs (se o player mudar o estilo, vale o novo)
        if (st !== el.getAttribute('data-rgsk1')) {
          var nv = skinCor === 'pistas' ? st.replace(/([a-z-]+)(\s*:\s*)([^;]+)/gi, function (m, p, d, v) { return p + d + trocaCores(v, /^(color|fill|stroke)$/i.test(p)); }) : trocaCores(st);
          if (nv !== st) { el.setAttribute('data-rgsk0', st); el.setAttribute('data-rgsk1', nv); el.setAttribute('style', nv); }
          else { el.removeAttribute('data-rgsk0'); el.removeAttribute('data-rgsk1'); }
        }
      }
      ['fill', 'stroke'].forEach(function (a) { var v = el.getAttribute(a); if (v && !el.hasAttribute('data-rgsk-' + a)) { var n = trocaCores(v, true); if (n !== v) { el.setAttribute('data-rgsk-' + a, v); el.setAttribute(a, n); } } });
    }
    function mapeiaTudo(r) { mapeiaEl(r); var a = r.querySelectorAll('[style],[fill],[stroke]'); for (var i = 0; i < a.length; i++) mapeiaEl(a[i]); }
    function desfazTudo() {
      document.querySelectorAll('[data-rgsk0]').forEach(function (el) { el.setAttribute('style', el.getAttribute('data-rgsk0')); el.removeAttribute('data-rgsk0'); el.removeAttribute('data-rgsk1'); });
      ['fill', 'stroke'].forEach(function (a) { document.querySelectorAll('[data-rgsk-' + a + ']').forEach(function (el) { el.setAttribute(a, el.getAttribute('data-rgsk-' + a)); el.removeAttribute('data-rgsk-' + a); }); });
    }
    // desenhos (canvas 2D) dentro do player: a cor passa pela paleta na hora de desenhar
    var CP = window.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype;
    if (CP && !CP._rgSkin) {
      CP._rgSkin = true;
      ['fillStyle', 'strokeStyle', 'shadowColor'].forEach(function (pr) {
        var d = Object.getOwnPropertyDescriptor(CP, pr); if (!d || !d.set) return;
        Object.defineProperty(CP, pr, { configurable: true, enumerable: d.enumerable, get: d.get,
          set: function (v) { if (window.__rgSkinMap && !window.__rgSkinMap.cru && typeof v === 'string' && this.canvas && window.__rgSkinMap.dentro(this.canvas)) v = window.__rgSkinMap.troca(v); d.set.call(this, v); } });
      });
      var GP = window.CanvasGradient && CanvasGradient.prototype;
      if (GP) { var ac = GP.addColorStop; GP.addColorStop = function (o, c) { if (window.__rgSkinMap && !window.__rgSkinMap.cru && typeof c === 'string') c = window.__rgSkinMap.troca(c); return ac.call(this, o, c); }; }
    }
    R.skin = {
      lista: function () { return SKINS; },
      atual: function () { return skinAtual; },
      usa: function (nome, quieto) {
        nome = SKINS[nome] ? nome : 'player';
        skinAtual = nome; LS.set('rgSkin1', nome);
        if (nome === 'pistas' && !window.RGPistas) {   // só quem escolhe esta skin baixa o desenho dela
          var sp = document.createElement('script'); sp.src = (host.base || euSrc.replace(/[^\/]*$/, '')) + 'rg-pistas.js?v=1';
          sp.onload = function () { if (skinAtual === 'pistas') R.skin.usa('pistas', quieto); };
          sp.onerror = function () { if (skinAtual === 'pistas') { skinAtual = 'player'; toast(t('Não deu para baixar a skin', 'Could not download the skin')); } };
          document.head.appendChild(sp); return;
        }
        if (nome !== 'player') skinCor = nome;
        if (nome === 'pistas') RGPistas.letras();
        if (skinObs) { skinObs.disconnect(); skinObs = null; }
        if (skinFolha) { skinFolha.remove(); skinFolha = null; }
        desfazTudo();
        if (nome === 'player') { document.documentElement.removeAttribute('data-rgskin'); window.__rgSkinMap = null; if (host.skinMudou) host.skinMudou(nome, quieto); return; }
        // folha com as regras do player trocadas (as próprias folhas do gadget e a do rg-recursos)
        var txt = [], fs = host.estilos ? host.estilos() : [];
        fs = fs.concat([document.getElementById('rgr-css')]).filter(Boolean);
        fs.forEach(function (st) { try { if (st.sheet) txt.push(regrasStudio(st.sheet.cssRules)); } catch (e) {} });
        skinFolha = document.createElement('style'); skinFolha.id = 'rgr-skin'; skinFolha.textContent = txt.join('\n') + (nome === 'pistas' ? '\n' + RGPistas.css : '');
        // no fim da página: depois dos estilos do gadget (que ficam no corpo, no Blogger), para ganhar deles
        document.body.appendChild(skinFolha);
        document.documentElement.setAttribute('data-rgskin', nome);
        window.__rgSkinMap = { troca: trocaCores, dentro: dentro };
        raizes().forEach(function (r) { if (r) mapeiaTudo(r); });
        // o que o player cria ou recolore depois (listas, barras, botões)
        skinObs = new MutationObserver(function (ms) {
          for (var i = 0; i < ms.length; i++) {
            var m = ms[i];
            if (m.type === 'attributes') { if (m.attributeName === 'style') mapeiaEl(m.target); }
            else for (var j = 0; j < m.addedNodes.length; j++) { var n = m.addedNodes[j]; if (n.nodeType === 1) mapeiaTudo(n); }
          }
        });
        raizes().forEach(function (r) { if (r) skinObs.observe(r, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'] }); });
        skinObs.observe(document.body, { childList: true });
        if (host.skinMudou) host.skinMudou(nome, quieto);
        if (!quieto) toast('Skin: ' + SKINS[nome]);
      },
      abre: function (anc) {
        pop(anc, function (p) {
          p.innerHTML = '<div class="rgr-tit">Skin</div>';
          Object.keys(SKINS).forEach(function (k) {
            var b = document.createElement('button'); b.type = 'button'; b.className = 'rgr-it';
            b.innerHTML = '<span></span><span class="rgr-ck">' + (k === skinAtual ? '✓' : '') + '</span>'; b.firstChild.textContent = SKINS[k];
            b.addEventListener('click', function () { fechaPop(); R.skin.usa(k); });
            p.appendChild(b);
          });
          var nt = document.createElement('div'); nt.className = 'rgr-nota';
          nt.textContent = t('Só o visual muda; as funções continuam as mesmas. Fica guardada neste aparelho.', 'Only the look changes; everything else stays the same. Saved on this device.');
          p.appendChild(nt);
        });
      }
    };
    // ═════════════ saída de áudio ═════════════
    // host.saidas: { lista() → Promise<{lista: [{id, nome}], atual: id ou null (= a padrão), nota, revela()}>, usa(id) }
    // (programa: as placas de som do sistema, pelo motor nativo; navegador: setSinkId no player, onde houver)
    // a escolha fica guardada neste aparelho (rgSaida1) e volta ao abrir
    R.saida = {
      abre: function (anc) {
        if (!host.saidas) return;
        pop(anc, function (p) {
          p.innerHTML = '<div class="rgr-tit"></div><div class="rgr-nota"></div>';
          p.firstChild.textContent = t('Saída de áudio', 'Audio output');
          p.lastChild.textContent = t('Procurando…', 'Looking…');
          host.saidas.lista().then(function (r) {
            if (!p.parentNode) return;
            p.innerHTML = '<div class="rgr-tit"></div>'; p.firstChild.textContent = t('Saída de áudio', 'Audio output');
            var opcoes = [{ id: null, nome: t('Padrão do sistema', 'System default') }].concat(r.lista || []);
            opcoes.forEach(function (o) {
              var b = document.createElement('button'); b.type = 'button'; b.className = 'rgr-it';
              var marcado = (o.id || null) === (r.atual || null);
              b.innerHTML = '<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></span><span class="rgr-ck">' + (marcado ? '✓' : '') + '</span>';
              b.firstChild.textContent = o.nome; b.title = o.nome;
              b.addEventListener('click', function () {
                fechaPop(); LS.set('rgSaida1', o.id || null);
                Promise.resolve(host.saidas.usa(o.id || null)).then(function () { toast(t('Saída: ', 'Output: ') + o.nome); }, function (e) { toast(t('Não deu para trocar a saída', 'Could not change the output') + (e && e.message ? ' (' + e.message + ')' : '')); });
              });
              p.appendChild(b);
            });
            if (r.revela) {
              var bs = document.createElement('div'); bs.className = 'rgr-bts';
              var rb = document.createElement('button'); rb.type = 'button'; rb.className = 'rgr-bt'; rb.textContent = t('Mostrar as outras saídas', 'Show the other outputs');
              rb.addEventListener('click', function () { Promise.resolve(r.revela()).then(function () { R.saida.abre(anc); }, function () { R.saida.abre(anc); }); });
              bs.appendChild(rb); p.appendChild(bs);
            }
            if (r.nota) { var nt = document.createElement('div'); nt.className = 'rgr-nota'; nt.textContent = r.nota; p.appendChild(nt); }
          }, function () {
            if (!p.parentNode) return;
            p.lastChild.textContent = t('Não deu para ler as saídas de áudio.', 'Could not read the audio outputs.');
          });
        });
      }
    };
    if (host.saidas) { var sd0 = LS.get('rgSaida1', null); if (sd0) setTimeout(function () { Promise.resolve(host.saidas.usa(sd0)).catch(function () {}); }, 0); }

    // ═════════════ menu MAIS ═════════════
    // extras: [{t, f, on (booleano ou função), sep}] que só o host conhece (programa de PC: bandeja, Discord…)
    R.menu = function (anc, extras) {
      pop(anc, function (p) {
        function item(txt, f, on) {
          var b = document.createElement('button'); b.type = 'button'; b.className = 'rgr-it';
          b.innerHTML = '<span></span>' + (on != null ? '<span class="rgr-ck">' + (on ? '✓' : '') + '</span>' : '');
          b.firstChild.textContent = txt;
          b.addEventListener('click', function (e) { e.stopPropagation(); fechaPop(); f(b); });
          p.appendChild(b);
        }
        function sep() { var s = document.createElement('div'); s.className = 'rgr-sep'; p.appendChild(s); }
        var tp = tempo.speed !== 1 || tempo.semis !== 0 ? ' (' + tempo.speed.toFixed(2) + '×' + (tempo.semis ? ', ' + (tempo.semis > 0 ? '+' : '') + tempo.semis + ' st' : '') + ')' : '';
        item(t('⏱ Velocidade e tom', '⏱ Speed and pitch') + tp, function () { R.tempo.abre(anc); });
        item(t('⏾ Timer para desligar', '⏾ Sleep timer') + (timer.modo !== 'off' ? ' (' + timerTexto() + ')' : ''), function () { R.timer.abre(anc); });
        item(t('✦ Visualização MilkDrop', '✦ MilkDrop visualization'), function () { R.milk.abre(); });
        if (R.mini.pode()) item(t('▣ Modo mini', '▣ Mini mode'), function () { R.mini.abre(); });
        var it = host.estado().item;
        if (it) item(R.fav.e(it) ? t('★ Tirar das favoritas', '★ Remove from favorites') : t('☆ Favoritar esta música', '☆ Favorite this track'), function () { R.fav.alterna(it); });
        if (host.fila().length > 1) item(t('⌕ Pular para… (J)', '⌕ Jump to… (J)'), function () { pular(); });
        if (host.saidas) item(t('\ud83d\udd0a Saída de áudio…', '\ud83d\udd0a Audio output…'), function () { R.saida.abre(anc); });
        if (extras && extras.length) { sep(); extras.forEach(function (x) { if (x.sep) sep(); else item(x.t, x.f, typeof x.on === 'function' ? x.on() : x.on); }); }
        if (host.skins) { sep(); item('\ud83c\udfa8 Skin: ' + SKINS[skinAtual], function () { R.skin.abre(anc); }); }
        if (host.teclado) { sep(); item(t('⌨ Atalhos de teclado (?)', '⌨ Keyboard shortcuts (?)'), function () { R.ajuda(); }); }
      });
    };

    // ═════════════ o host avisa: faixa nova, posição, amostras ═════════════
    var faixaOuvintes = [], ultKey = null;
    R.faixaMudou = function () {
      var st = host.estado(), k = chave(st.item);
      if (k !== ultKey) {
        // timer "fim desta música": a faixa trocou
        if (timer.modo === 'faixa' && ultKey && st.item) { timerPara(); }
        // timer "fim da fila": voltou ao começo (repetir ligado) ou a fila acabou
        else if (timer.modo === 'fila' && ultKey && st.idx === 0 && st.count > 1) timerPara();
        ultKey = k; contada = null; tocouMs = 0; ultPos = 0;
        R.onda.faixa(st.item, st.durMs);
        retomaSalva(true);
        if (milk && milk.titulo) milk.titulo();
      }
      faixaOuvintes.forEach(function (f) { try { f(); } catch (e) {} });
      if (mini) mini.ui.pinta();
    };
    R.posicao = function () {
      var st = host.estado();
      contaTick(st);
      retomaSalva(false);
      // "continuar de onde parou": quando a faixa certa começa, vai para o ponto guardado
      if (pendente && st.item && st.playing && chave(st.item) === pendente.k && st.durMs > 0 && (st.posMs || 0) < pendente.ms) { var ms = Math.min(pendente.ms, st.durMs - 1000); pendente = null; host.buscar(ms); }
      else if (pendente && Date.now() > pendente.ate) pendente = null;
      R.onda.faixa(st.item, st.durMs);
      R.onda.desenha(st.posMs || 0, st.durMs || 0);
      if (mini) mini.ui.pinta();
    };
    // fila acabou (sem repetir): o timer "fim da fila" já cumpriu
    R.filaAcabou = function () { if (timer.modo === 'fila') { timer.modo = 'off'; timerPinta(); } };
    // o player manda o osciloscópio em bytes (0 a 255, meio em 128): aqui vira -1 a 1
    var oscF = new Float32Array(256);
    R.vis = function (osc0) {
      if (!osc0 || !osc0.length) return;
      var osc = osc0;
      if (osc0 instanceof Uint8Array || osc0 instanceof Uint8ClampedArray) {
        if (oscF.length !== osc0.length) oscF = new Float32Array(osc0.length);
        for (var i = 0; i < osc0.length; i++) oscF[i] = (osc0[i] - 128) / 128;
        osc = oscF;
      }
      var st = host.estado();
      R.onda.vis(osc, st.posMs || 0, st.durMs || 0);
      R.milk.vis(osc);
      if (mini) mini.ui.osc(osc);
    };
    // desenho da barra também entre as mensagens de posição (fica liso)
    (function anima() { requestAnimationFrame(anima); var st = host.estado(); if (st.item && st.playing && !st.paused && onda.barras.length) { if (!anima.t || performance.now() - anima.t > 120) { anima.t = performance.now(); R.onda.desenha(st.posMs || 0, st.durMs || 0); } } })();
    if (host.skins) { var sk0 = LS.get('rgSkin1', 'player'); if (sk0 !== 'player') setTimeout(function () { R.skin.usa(sk0, true); }, 0); }
    // busca por voz: o microfone ao lado da busca (rg-busca-voz.js)
    if ((window.SpeechRecognition || window.webkitSpeechRecognition || window.RgVozAndroid || window.RgVozPC) && !(host.programa && !window.RgVozAndroid && !window.RgVozPC)) {
      var sv = document.createElement('script'); sv.src = (host.base || euSrc.replace(/[^\/]*$/, '')) + 'rg-busca-voz.js?v=1';
      sv.onload = function () { try { RGVoz.liga({ t: t, toast: toast, base: host.base, programa: host.programa, estado: host.estado, alterna: host.alterna, acervo: host.acervo }); } catch (e) {} };
      document.head.appendChild(sv);
    }
    return R;
  };
})();
