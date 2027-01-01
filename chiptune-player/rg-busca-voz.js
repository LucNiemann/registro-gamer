/*
 * Copyright (C) 2027 Luc Niemann — https://github.com/LucNiemann/registro-gamer
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Licença GPL 3 com termos adicionais de crédito (seção 7): veja ADDITIONAL-TERMS.md no repositório.
 * GPL 3 license with additional attribution terms (section 7): see ADDITIONAL-TERMS.md in the repository.
 */
/* Busca por voz do Chiptune Player: o microfone ao lado da busca avançada.
 * Quem ouve é o reconhecimento do navegador ou do Android. Ele não conhece nomes de jogos, e por isso erra: daqui para
 * baixo fica o corretor, que compara o que foi ouvido com os nomes do acervo PELO SOM (leitura inglesa e brasileira).
 * O rg-recursos.js carrega este arquivo e chama RGVoz.liga({t, toast, base, estado, alterna, acervo}). */
(function () {
  'use strict';
  if (typeof window !== 'undefined' && window.RGVoz) return;
  // compara nomes pelo som, e não pelas letras: o que foi ouvido pode vir escrito "à inglesa" ou "à brasileira"
  var NUM = { zero:0, one:1, um:1, two:2, too:2, dois:2, duas:2, three:3, tres:3, four:4, quatro:4, five:5, cinco:5, six:6, seis:6, seven:7, sete:7, eight:8, oito:8, nine:9, nove:9, ten:10, dez:10, ii:2, iii:3, iv:4, v:5, vi:6, vii:7, viii:8, ix:9, x:10, xi:11, xii:12, xiii:13, eleven:11, onze:11, twelve:12, doze:12, thirteen:13, treze:13 };
  function limpa(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’`´]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function palavras(t, romanos) { var p = limpa(t).split(' ').filter(Boolean); return p.map(function (w, i) { if (w in NUM && (i > 0) && (w.length > 1 || romanos)) return String(NUM[w]); return w; }); }
  // leitura inglesa -> sons
  function ing(w) {
    if (/^\d+$/.test(w)) return '#' + w + ';';
    if (w === 'the') return 'de'; if (w === 'of') return 'ov'; if (w === 'and' || w === 'n') return 'en'; if (w === 'one') return 'uan';
    var s = w;
    s = s.replace(/^kn/, 'n').replace(/^wr/, 'r').replace(/^gh/, 'g').replace(/^ps/, 's').replace(/^x/, 'z').replace(/tch/g, 'C').replace(/sch/g, 'sk').replace(/ch/g, 'C').replace(/sh/g, 'X').replace(/ph/g, 'f').replace(/[ts]ion/g, 'Xan').replace(/ture$/, 'Cer').replace(/igh/g, 'ai').replace(/(au|ou)gh/g, 'o').replace(/gh/g, '').replace(/th/g, 'T').replace(/ck/g, 'k').replace(/dge?/g, function (m) { return m.length > 1 && m !== 'dg' ? 'J' : 'dg'; }).replace(/wh/g, 'w').replace(/qu/g, 'ku').replace(/mb$/, 'm').replace(/x/g, 'ks');
    s = s.replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/g(?=e$|es$|e[a-z]|y)/g, 'J').replace(/j/g, 'J');
    s = s.replace(/([aeiou])([bdfgklmnprstvzTJXC])es?$/, function (m, v, c) { return ({ a: 'ei', e: 'i', i: 'ai', o: 'ou', u: 'u' })[v] + c + (/s$/.test(m) ? 's' : ''); });
    s = s.replace(/ee|ea|ie(?=[a-z])/g, 'i').replace(/oo/g, 'u').replace(/ai|ay|ey/g, 'ei').replace(/ow|ou/g, 'au').replace(/oa/g, 'ou').replace(/ew|ue$/g, 'u').replace(/aw|au(?=[lgn])/g, 'o').replace(/y$/, 'i').replace(/^y/, 'i').replace(/y/g, 'i').replace(/w/g, 'u').replace(/(er|or|ar|re)$/, 'er').replace(/le$/, 'ol').replace(/([^aeiou])e$/, '$1');
    return s.replace(/T/g, 't').replace(/(.)\1+/g, '$1');
  }
  // leitura brasileira -> sons
  function bra(w) {
    if (/^\d+$/.test(w)) return '#' + w + ';';
    var s = w.replace(/tch/g, 'C').replace(/ch|sh|x/g, 'X').replace(/lh/g, 'li').replace(/nh/g, 'ni').replace(/ph/g, 'f').replace(/rr/g, 'h').replace(/^r/, 'h').replace(/ss/g, 's').replace(/qu(?=[ei])/g, 'k').replace(/gu(?=[ei])/g, 'g').replace(/c(?=[eiy])/g, 's').replace(/c|q/g, 'k').replace(/g(?=[ei])/g, 'J').replace(/j/g, 'J').replace(/dJ/g, 'J').replace(/y/g, 'i').replace(/w/g, 'u').replace(/l$/, 'u').replace(/l(?=[^aeiou])/g, 'u').replace(/m$/, 'n').replace(/th/g, 't').replace(/^(h)(?=[aeiou])/, 'h').replace(/^is(?=[tpkm])/, 's').replace(/ti$/, 't').replace(/([pbkgdfv])i$/, '$1');
    return s.replace(/(.)\1+/g, '$1');
  }
  var CL = {}; 'a:0 e:0 i:0 o:0 u:0 p:1 b:1 f:2 v:2 t:3 d:3 k:4 g:4 s:5 z:5 X:6 C:6 J:6 m:7 n:7 r:8 l:9 h:10'.split(' ').forEach(function (x) { CL[x[0]] = +x.slice(2); });
  var PAR = { 'ae':.25, 'ai':.4, 'ei':.25, 'ou':.25, 'ao':.35, 'au':.4, 'eo':.45, 'iu':.5, 'eu':.45, 'io':.5, 'rh':.3, 'lr':.5, 'lu':.35, 'lo':.45, 'hg':.6, 'Ct':.35, 'Jd':.35, 'Xs':.35, 'Cs':.5, 'Jz':.4, 'td':.3, 'pb':.3, 'kg':.3, 'fv':.25, 'sz':.1, 'mn':.25, 'XC':.2, 'XJ':.35, 'CJ':.3, 'tf':.5, 'ts':.55, 'vb':.4, 'pf':.55, 'dn':.6, 'bm':.6 };
  function troca(a, b) { if (a === b) return 0; var v = PAR[a + b]; if (v == null) v = PAR[b + a]; if (v != null) return v; if (a === '#' || b === '#' || a === ';' || b === ';' || (a >= '0' && a <= '9') || (b >= '0' && b <= '9')) return 1.3; var x = CL[a], y = CL[b]; if (x === 0 && y === 0) return .4; if (x === 0 || y === 0) return 1.05; return x === y ? .35 : .9; }
  function some(a) { return a === '#' || a === ';' ? .3 : a >= '0' && a <= '9' ? 1 : CL[a] === 0 ? .42 : a === 'h' ? .35 : a === 'r' || a === 'l' || a === 'n' || a === 's' ? .6 : .8; }
  // tabela pronta das trocas: cada som vira um número de 1 a 63
  var ABC = 'aeioupbfvtdkgszXCJmnrlh#;0123456789', COD = {}, TR = new Float32Array(4096), SM = new Float32Array(64);
  ABC.split('').forEach(function (c, i) { COD[c] = i + 1; }); ABC.split('').forEach(function (a) { SM[COD[a]] = some(a); ABC.split('').forEach(function (b) { TR[COD[a] * 64 + COD[b]] = troca(a, b); }); });
  function cod(s) { var u = []; for (var i = 0; i < s.length; i++) if (COD[s[i]]) u.push(COD[s[i]]); return Uint8Array.from(u); }
  var LP = new Float32Array(256), LQ = new Float32Array(256);
  function dist(a, b, lim) {
    var n = a.length, m = Math.min(b.length, 250), p = LP, q = LQ, i, j, t; p[0] = 0;
    for (j = 1; j <= m; j++) p[j] = p[j - 1] + SM[b[j - 1]];
    for (i = 1; i <= n; i++) { var x = a[i - 1] * 64, sa = SM[a[i - 1]], mn = q[0] = p[0] + sa; for (j = 1; j <= m; j++) { var c = b[j - 1], v = p[j - 1] + TR[x + c], w = p[j] + sa, z = q[j - 1] + SM[c]; if (w < v) v = w; if (z < v) v = z; q[j] = v; if (v < mn) mn = v; } if (mn > lim) return 99; t = p; p = q; q = t; }
    return p[m];
  }
  // esqueleto: só as consoantes, por família. os pares delas dizem depressa quais nomes valem a conta inteira
  var FAM = {}; 'pb0 fv1 td2 kg3 szXCJ4 mn5 r6 l7 h8'.split(' ').forEach(function (x) { for (var i = 0; i < x.length - 1; i++) FAM[x[i]] = +x.slice(-1); });
  function esq(s) {
    var k = [9], r = [], w = [], i, c, a; for (i = 0; i < s.length; i++) { c = s[i]; a = c >= '0' && c <= '9' ? 10 + +c : FAM[c]; if (a != null && a !== k[k.length - 1]) k.push(a); } k.push(9);
    function p(c, v) { var z = r.indexOf(c); if (z < 0) { r.push(c); w.push(v); } }
    for (i = 1; i < k.length; i++) { p(k[i - 1] * 32 + k[i], 1); if (i < k.length - 1) p(2000 + k[i], .5); if (i > 1) p(1000 + k[i - 2] * 32 + k[i], .5); }
    for (i = 0, a = 0; i < w.length; i++) a += w[i]; return { c: r, w: w, t: a };
  }
  function peso(s) { var t = 0; for (var i = 0; i < s.length; i++) t += CL[s[i]] === 0 ? .55 : 1; return t; }
  // um nome vira as suas leituras; "tal: subtítulo" também vale só com a primeira parte, e as primeiras palavras sozinhas
  var MEMO = new Map(); function leitura(w) { var x = MEMO.get(w); if (!x) MEMO.set(w, x = [ing(w), bra(w)]); return x; }
  function cola(ps, z) { return ps.map(function (w) { return leitura(w)[z]; }).join('').replace(/([a-zA-Z])\1+/g, '$1'); }
  function prepara(nome, bonus, faixa) {
    var base = palavras(nome, true); if (!base.length) return null;
    var o = { nome: nome, bonus: bonus || 0, p: base, v: [] }, vistos = {};
    function poe(a, b, pena) { var ps = base.slice(a, b), k = a + ',' + b; if (!ps.length || vistos[k]) return; vistos[k] = 1; var e = cola(ps, 0), r = cola(ps, 1); o.v.push({ o: o, a: a, b: b, e: cod(e), r: r === e ? null : cod(r), w: peso(e), pena: pena, ps: ps, k: esq(e), k2: r === e ? null : esq(r) }); }
    poe(0, base.length, 0);
    var corte = nome.search(/\s[-:~]\s|:\s/); if (corte > 0) { var k = palavras(nome.slice(0, corte), true).length; poe(0, k, .015); poe(k, base.length, .05); }
    if (faixa) return o;   // música: o nome inteiro ou uma das partes
    for (var n = base.length - 1; n >= 1 && n >= base.length - 4; n--) poe(0, n, .03 + .02 * (base.length - n));
    if (base[0] === 'the' || base[0] === 'super') poe(1, base.length, .03);
    // jogo do nosso acervo: também pelo fim do nome ("moonwalker", "new challengers")
    if (bonus >= .05) for (n = 1; n <= 2 && n < base.length; n++) if (base.slice(-n).join('').length >= 7) poe(base.length - n, base.length, .09);
    return o;
  }
  // índice: de cada par de consoantes para as leituras que o têm
  function indice() { return { V: [], I: {}, ac: null }; }
  function junta(ix, nomes) { var V = ix.V, I = ix.I; nomes.forEach(function (o) { o.v.forEach(function (v) { [v.k, v.k2].forEach(function (k, z) { if (!k) return; var id = V.length; V.push({ v: v, t: k.t }); k.c.forEach(function (c) { (I[c] || (I[c] = [])).push(id); }); }); }); }); }
  function pontua(H, ix, piso, quantos) {
    var V = ix.V, ac = ix.ac && ix.ac.length === V.length ? ix.ac : (ix.ac = new Float32Array(V.length)), R = new Map();
    H.forEach(function (x) {
      ac.fill(0); x.k.c.forEach(function (c, z) { var l = ix.I[c], p = x.k.w[z]; if (l) for (var i = 0; i < l.length; i++) ac[l[i]] += p; });
      var bons = []; for (var i = 0; i < ac.length; i++) if (ac[i] > 0) { var n = 2 * ac[i] / (x.k.t + V[i].t) + V[i].v.o.bonus; if (n > .2) bons.push([n, i]); }
      bons.sort(function (a, b) { return b[0] - a[0]; });
      bons.slice(0, quantos || 700).forEach(function (b) { var v = V[b[1]].v, o = v.o, w = Math.max(x.w, v.w, 2.5), teto = (1 - piso) * w, d = dist(x.s, v.e, teto); if (v.r) d = Math.min(d, dist(x.s, v.r, teto) + .15); if (d >= 99) return;
        var nota = 1 - d / w - v.pena - x.pena + o.bonus, r = R.get(o); if (nota > piso && (!r || nota > r.n)) R.set(o, { o: o, nome: o.nome, n: nota, q: v }); });
    });
    return Array.from(R.values()).sort(function (a, b) { return b.n - a.n; });
  }
  function hipoteses(txts) { var H = [], vi = {}; txts.forEach(function (t, k) { var p = palavras(t, false); if (!p.length) return; [ing, bra].forEach(function (f, z) { var s = p.map(f).join('').replace(/([a-zA-Z])\1+/g, '$1'); if (s && !vi[s]) { vi[s] = 1; H.push({ s: cod(s), k: esq(s), w: peso(s), pena: Math.min(.06, k * .012) + z * .01 }); } }); }); return H; }

  // ── do que foi ouvido para a busca ──
  // palavras de pedido não fazem parte do nome: "tocar sonic", "play the music from contra"
  function semPedido(t) { return String(t || '').replace(/^\s*(?:(?:por favor|please|ok|hey)[\s,]+)?(?:(?:eu\s+)?quero\s+(?:ouvir|escutar)|toca(?:r)?|toque|procura(?:r)?(?:\s+por)?|busca(?:r)?(?:\s+por)?|pesquisa(?:r)?(?:\s+por)?|play|search(?:\s+for)?|find|look\s+for)\s+/i, '').replace(/^\s*(?:(?:as?|the)\s+)?(?:m[uú]sicas?|trilha(?:\s+sonora)?|songs?|music|soundtrack)\s+(?:d[oae]s?|from|of)\s+(?:(?:the\s+)?(?:jogo|game)\s+)?/i, '') || String(t || ''); }
  // o pedaço do nome que bateu, do jeito que está escrito no acervo
  function trecho(nome, a, b) { var re = /[A-Za-z0-9\u00c0-\u024f'’`´]+|&/g, m, p = []; while ((m = re.exec(nome))) if (m[0] === '&' || limpa(m[0])) p.push([m.index, re.lastIndex]); return p[b - 1] ? nome.slice(p[a][0], p[b - 1][1]) : nome; }
  function semMarca(n) { return String(n).replace(/\s*[\[(][^\])]*[\])]/g, '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/^\d{1,3}\s*[-.]?\s+(?=\S)/, '').trim(); }
  // acervo: a árvore de pastas e músicas; fora: títulos de jogos que não temos (servem para os acervos online)
  function monta(raizes, fora, pausa) {
    var M = new Map(), caminhos = [];
    function poe(n, b) { var k = limpa(n); if (k.length < 2) return; var x = M.get(k); if (!x || x[1] < b) M.set(k, [n, b]); }
    fora.forEach(function (n) { poe(n, 0); });
    (function anda(l, nivel, cam, pai) { (l || []).forEach(function (x) { if (!x || x.onl) return; var n = x.name || ''; if (x.type === 'dir' || x.children) { var s = semMarca(n); if (nivel > 0) poe(s, .05); anda(x.children, nivel + 1, cam + ' ' + normal(n), s); } else { n = semMarca(n); if (pai && limpa(n).indexOf(limpa(pai) + ' ') === 0) n = n.slice(pai.length).replace(/^[\s\-:]+(?:\d{1,3}\s*[-.]?\s+)?/, ''); poe(n, .02); caminhos.push(cam + ' ' + normal(x.name)); } }); })(raizes, 0, '', '');
    var base = { ix: indice(), cam: caminhos }, L = Array.from(M.values()).sort(function (a, b) { return b[1] - a[1]; }), i = 0;
    function parte(n) { junta(base.ix, L.slice(i, i += n).map(function (x) { return prepara(x[0], x[1], x[1] === .02); }).filter(Boolean)); }
    if (!pausa) { parte(L.length); return base; }
    return new Promise(function (ok) { (function vai() { parte(400); if (i < L.length) setTimeout(vai, 0); else ok(base); })(); });
  }
  // a mesma comparação da busca avançada: todas as palavras, em qualquer ordem
  function normal(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[_\-.()\[\]]+/g, ' '); }
  function quantasTem(base, t) { var p = normal(t).split(/\s+/).filter(Boolean); return p.length ? base.cam.filter(function (c) { return p.every(function (w) { return c.indexOf(w) >= 0; }); }).length : 0; }
  function temNoAcervo(base, t) { return quantasTem(base, t) > 0; }
  // devolve {busca, ouvi, outras}
  function entende(base, txts) {
    var H = []; txts.map(semPedido).forEach(function (t) { t = t.replace(/[.!?,;]+$/, '').trim(); if (t && H.indexOf(t) < 0) H.push(t); });
    if (!H.length) return null;
    var r = pontua(hipoteses(H), base.ix, .5, 700), melhor = r[0] ? r[0].n : 0, busca = H[0], nota = melhor;
    if (melhor >= .64) {
      busca = trecho(r[0].nome, r[0].q.a, r[0].q.b);
      // quase empatados ("OutRun" e "Out Run"): vale a grafia que acha mais músicas no acervo
      var mais = quantasTem(base, busca); r.slice(1, 8).forEach(function (x) { if (x.n < melhor - (mais ? .012 : .06)) return; var z = trecho(x.nome, x.q.a, x.q.b), n = quantasTem(base, z); if (n > mais) { mais = n; busca = z; } });
    }
    // "jogo + música" numa frase só ("mega man 2 wily stage"): cada pedaço procura o seu nome
    if (melhor < .9) H.slice(0, 3).forEach(function (t, k) {
      var p = t.split(/\s+/); if (p.length < 3 || p.length > 9) return;
      for (var i = 1; i < p.length; i++) { var a = pontua(hipoteses([p.slice(0, i).join(' ')]), base.ix, .72, 200)[0], b = a && pontua(hipoteses([p.slice(i).join(' ')]), base.ix, .72, 200)[0]; if (!a || !b) continue;
        var junto = trecho(a.nome, a.q.a, a.q.b) + ' ' + trecho(b.nome, b.q.a, b.q.b), n = (a.n + b.n) / 2 - .05 - k * .012; if (n > nota + .03 && temNoAcervo(base, junto)) { nota = n; busca = junto; } }
    });
    // o que foi ouvido já acha música do jeito que veio, e o corretor não tem certeza: fica como veio
    if (nota < .9 && limpa(H[0]).length > 3 && temNoAcervo(base, H[0])) busca = H[0];
    var outras = [], vi = {}; vi[limpa(busca)] = 1; [H[0]].concat(r.slice(0, 14).filter(function (x) { return x.n > Math.max(.58, melhor - .22); }).map(function (x) { return x.nome; })).forEach(function (t) { var k = limpa(t); if (k && !vi[k] && outras.length < 5) { vi[k] = 1; outras.push(t); } });
    return { busca: busca, ouvi: H[0], outras: outras, nota: nota };
  }

  // ── a parte da tela ──
  var CSS = '.rgvz{flex:none;width:26px;height:24px;padding:0;border:0;background:none;color:inherit;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;border-radius:12px;color:#39ff14;opacity:.85}.rgvz:hover{opacity:1}.rgvz svg{width:16px;height:16px;fill:currentColor;display:block;pointer-events:none}' +
    '.rgvz.on{background:#c8321c;color:#fff;opacity:1;animation:rgvzp 1.1s infinite}@keyframes rgvzp{0%{box-shadow:0 0 0 0 rgba(200,50,28,.6)}100%{box-shadow:0 0 0 9px rgba(200,50,28,0)}}@media(prefers-reduced-motion:reduce){.rgvz.on{animation:none}}' +
    '.rgvz-pe{display:flex;flex-wrap:wrap;gap:5px;align-items:center;padding:4px 12px 6px;font:11px "Share Tech Mono",monospace;color:#8fbf8f}.rgvz-pe button{background:transparent;border:1px solid #1e4a1e;border-radius:99px;color:#9fe89f;font:inherit;padding:3px 9px;cursor:pointer;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rgvz-pe button:hover,.rgvz-pe button.on{border-color:#39ff14;color:#39ff14}.rgvz-pe .x{border:0;margin-left:auto;padding:3px 6px}' +
    '@media(pointer:coarse){.rgvz{width:36px;height:34px;border-radius:17px}.rgvz svg{width:20px;height:20px}.rgvz-pe button{padding:7px 12px}}' +
    'html[data-rgskin=studio] .rgvz:not(.on){color:#c084fc}html[data-rgskin=studio] .rgvz-pe{color:#a99fd0}html[data-rgskin=studio] .rgvz-pe button{border-color:#3d3363;color:#d8ccff}html[data-rgskin=studio] .rgvz-pe button.on{background:#a855f7;border-color:#a855f7;color:#fff}html[data-rgskin=pistas] .rgvz:not(.on){color:#1250dc}html[data-rgskin=pistas] .rgvz-pe{color:#4e5876;font-family:Archivo,sans-serif}html[data-rgskin=pistas] .rgvz-pe button{background:#eef0f6;border-color:#fff;color:#1a2138}html[data-rgskin=pistas] .rgvz-pe button.on{background:#1f6bf0;color:#fff}';
  var MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-6a3.5 3.5 0 0 0-7 0v6A3.5 3.5 0 0 0 12 15zm6.5-3.5a1 1 0 0 0-2 0 4.5 4.5 0 0 1-9 0 1 1 0 0 0-2 0 6.500 6.500 0 0 0 5.500 6.420V21a1 1 0 0 0 2 0v-3.080a6.500 6.500 0 0 0 5.500-6.420z"/></svg>';

  function liga(h) {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition, PC = window.RgVozPC || null, PONTE = window.RgVozAndroid || PC, t = h.t;
    // no programa de PC e no Android a janela tem o nome da função mas não o serviço: sem ponte própria, não há botão
    if (!PONTE && (!SR || h.programa)) return false;
    var campos = [].slice.call(document.querySelectorAll('.rsearch,.rexp-ctl-search')).filter(function (c) { return c.querySelector('.rsearch-inp'); }); if (!campos.length) return false;
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    var lingua = 'en-US'; try { lingua = localStorage.getItem('rgVozLingua') || lingua; } catch (e) {}
    var DICAS = [], chave = '', pedindo = null, vivo = null, parou = false, bts = [];

    function nomes() {
      var ac = (h.acervo && h.acervo()) || [], k = ac.map(function (x) { return x.name + ':' + (x.children || []).length; }).join('|');
      if (pedindo && k === chave) return pedindo; chave = k;   // abriu outra pasta no aparelho: refaz a lista
      var ler = function (u, j) { return fetch(h.base + u).then(function (r) { if (!r.ok) throw 0; return j ? r.json() : r.text(); }); };
      var fora = ler('rg-nomes.txt').then(function (x) { DICAS = []; return x.split('\n').map(function (l) { if (l.indexOf('#> ') === 0) { l = l.slice(3); DICAS.push(l); } return l; }).filter(function (l) { return l && l[0] !== '#'; }); }, function () { return []; });
      pedindo = Promise.all([ac.length ? ac : ler('chiptunes-index.json', true).catch(function () { return []; }), fora]).then(function (x) { return monta(x[0], x[1], true); });
      pedindo.catch(function () { pedindo = null; }); return pedindo;
    }
    function entradas() { return campos.map(function (c) { return c.querySelector('.rsearch-inp'); }); }
    function dicaCampo(x) { entradas().forEach(function (i) { if (i._ph == null) i._ph = i.placeholder; i.placeholder = x == null ? i._ph : x; if (x == null) i._ph = null; }); }
    function poe(q) { var i = entradas()[0]; i.value = q; i.dispatchEvent(new Event('input', { bubbles: true })); }
    function pes(f) { campos.forEach(function (c) { var p = c._pe; if (!f) { if (p) { p.remove(); c._pe = null; } return; } if (!p) { p = c._pe = document.createElement('div'); p.className = 'rgvz-pe'; c.parentNode.insertBefore(p, c.nextSibling); var e = getComputedStyle(c); p.style.order = e.order; if (c.classList.contains('rsearch')) p.style.background = e.background; }   // mesmo lugar e mesmo fundo do campo de busca
      p.textContent = ''; f(p); }); }
    function bt(p, txt, f, cl) { var b = document.createElement('button'); b.type = 'button'; b.textContent = txt; if (cl) b.className = cl; b.addEventListener('click', function (e) { e.stopPropagation(); f(); }); p.appendChild(b); return b; }
    function escolhas(p) {
      ['en-US', 'pt-BR'].forEach(function (l) { bt(p, l === 'en-US' ? t('falar em inglês', 'speak English') : t('falar em português', 'speak Portuguese'), function () { if (l === lingua && vivo) return; lingua = l; try { localStorage.setItem('rgVozLingua', l); } catch (e) {} para(true); ouvir(); }, l === lingua ? 'on' : ''); });
    }
    function mostra(r) { pes(function (p) { var s = document.createElement('span'); s.textContent = t('Ouvi: ', 'Heard: ') + '\u201c' + r.ouvi + '\u201d'; p.appendChild(s); r.outras.forEach(function (o) { bt(p, o, function () { poe(o); }); }); bt(p, '\u00d7', function () { pes(null); }, 'x').setAttribute('aria-label', t('Fechar', 'Close')); }); }

    // a música para enquanto a pessoa fala (senão o microfone ouve ela) e volta depois
    function cala() { var s = h.estado(); parou = !!(s.playing && !s.paused); if (parou) h.alterna(); }
    function volta() { if (!parou) return; parou = false; var s = h.estado(); if (s.item && (s.paused || !s.playing)) h.alterna(); }
    function estado(on) { bts.forEach(function (b) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); dicaCampo(on ? t('Fale o nome do jogo ou da música…', 'Say the game or song name…') : null); }
    function fim() { if (!vivo) return; vivo = null; estado(false); volta(); }
    function para(calado) { var v = vivo; if (!v) return; v.solto = calado; fim(); try { v.corta(); } catch (e) {} if (!calado) pes(null); }
    function recebe(txts) {
      txts = (txts || []).filter(Boolean); if (!txts.length) { pes(null); h.toast(t('Não ouvi nada. Toque no microfone e fale de novo.', 'I heard nothing. Tap the microphone and try again.'), 3500); return; }
      var foi = false, sem = setTimeout(function () { if (!foi) { foi = true; poe(txts[0]); pes(null); } }, 6000);   // lista de nomes demorou: busca o que foi ouvido
      nomes().then(function (b) { if (foi) return; foi = true; clearTimeout(sem); var r = entende(b, txts); if (!r) return; poe(r.busca); mostra(r); }, function () { if (!foi) { foi = true; clearTimeout(sem); poe(txts[0]); pes(null); } });
    }
    function erro(c) {
      pes(null);
      var m = { 'not-allowed': t('O microfone está bloqueado. Libere o microfone para este site no cadeado ao lado do endereço.', 'The microphone is blocked. Allow it for this site in the padlock next to the address.'), 'service-not-allowed': t('Este navegador não deixa usar o reconhecimento de voz. No Chrome, no Edge e no Safari funciona.', 'This browser does not allow speech recognition. It works in Chrome, Edge and Safari.'), 'audio-capture': t('Nenhum microfone encontrado.', 'No microphone found.'), network: t('O reconhecimento de voz precisa de internet, e não respondeu. Alguns navegadores, como o Brave, desligam esse serviço.', 'Speech recognition needs the internet and did not answer. Some browsers, such as Brave, turn this service off.'), 'language-not-supported': t('Este idioma não está disponível no reconhecimento de voz daqui.', 'This language is not available in speech recognition here.'), sem: t('Este aparelho não tem reconhecimento de voz instalado (ele vem no app Google).', 'This device has no speech recognition installed (it comes with the Google app).'), semnav: t('Não achei um navegador com reconhecimento de voz. Instale o Chrome ou o Edge.', 'No browser with speech recognition found. Install Chrome or Edge.') }[c];
      h.toast(m || t('Não deu para ouvir. Tente de novo.', 'Could not listen. Try again.'), 5000);
    }
    function ouvir() {
      if (vivo) { para(); return; }
      nomes().catch(function () {});
      cala();
      // PC: uma janelinha do Chrome ou do Edge (voz.html), que devolve o texto. Android: a janela de voz do sistema (sem permissão de microfone para o programa). As dicas são só os jogos do nosso
      // acervo público (linhas #> do rg-nomes.txt): nome de pasta ou arquivo da pessoa não sai do aparelho.
      if (PONTE) {
        var eu = vivo = { corta: function () { if (PC) PC.parar(); } }, d = window; try { if (window.top.document) d = window.top; } catch (e) {}
        d.rgVozResultado = function (r, l) { if (vivo !== eu) return; fim(); if (l && l !== lingua) { lingua = l; try { localStorage.setItem('rgVozLingua', l); } catch (e) {} } if (r === 'sem') erro(PC ? 'semnav' : 'sem'); else if (r) recebe(r); else pes(null); };
        estado(true); if (PC) dicaCampo(t('Fale na janelinha que abriu…', 'Speak in the window that opened…')); try { PONTE.ouvir(lingua, JSON.stringify(DICAS)); } catch (e) { fim(); erro('sem'); } return;
      }
      var R = new SR(), txts = [], deu = null, v = vivo = { corta: function () { R.abort(); } };
      R.lang = lingua; R.interimResults = true; R.maxAlternatives = 6; R.continuous = false;
      R.onresult = function (e) {
        if (vivo !== v) return;
        var x = e.results[e.results.length - 1], frase = ''; for (var i = 0; i < e.results.length; i++) frase += e.results[i][0].transcript;
        dicaCampo('\u201c' + frase.trim() + '\u201d'); txts = [frase.trim()];
        if (x.isFinal) { if (e.results.length === 1) for (i = 1; i < x.length; i++) txts.push(x[i].transcript.trim()); }
      };
      R.onerror = function (e) { deu = e.error; };
      R.onend = function () { if (vivo !== v) return; fim(); if (txts.length) recebe(txts); else if (deu && deu !== 'no-speech' && deu !== 'aborted') erro(deu); else recebe([]); };
      estado(true); pes(escolhas);
      try { R.start(); } catch (e) { fim(); erro(''); }
    }
    campos.forEach(function (c) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'rgvz'; b.innerHTML = MIC; b.setAttribute('aria-pressed', 'false');
      b.title = t('Buscar por voz', 'Search by voice'); b.setAttribute('aria-label', b.title); b.addEventListener('click', function (e) { e.preventDefault(); ouvir(); });
      c.insertBefore(b, c.querySelector('.rsearch-clr')); bts.push(b);
      // quem digita ou limpa o campo não precisa mais das sugestões da fala
      c.querySelector('.rsearch-inp').addEventListener('input', function (e) { if (e.isTrusted) pes(null); }); var x = c.querySelector('.rsearch-clr'); if (x) x.addEventListener('click', function () { pes(null); });
    });
    return true;
  }
  var API = { liga: liga, monta: monta, entende: entende };
  if (typeof window !== 'undefined') window.RGVoz = API; if (typeof module !== 'undefined') module.exports = API;
})();
