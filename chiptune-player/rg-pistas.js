/*
 * Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Licença GPL 3 com termos adicionais de crédito (seção 7): veja ADDITIONAL-TERMS.md no repositório.
 * GPL 3 license with additional attribution terms (section 7): see ADDITIONAL-TERMS.md in the repository.
 */
/* Skin "Pistas": fundo azul, painéis claros e uma cor por canal. Usada pelo Chiptune Player (rg-recursos.js a
   carrega quando a skin é escolhida) e pelo Chiptune Studio.
   O desenho principal (tela) recebe as pistas prontas: quem chama diz as notas de cada canal. */
(function () {
  if (window.RGPistas) return;
  var eu = document.currentScript && document.currentScript.src || '', BASE = eu.replace(/[^\/]*$/, '');
  var CORES = ['#f08c1e', '#ec4899', '#1f83ee', '#14967c', '#7f58d2', '#e8502e', '#0aa2c0', '#c79a00', '#5b6ef0', '#3f9c35', '#b5459b', '#8a6a4a', '#d6336c', '#2c7a9c'];
  var TINTA = '#1a2138', TINTA2 = '#56607d', PAINEL = '#d6dae8', PAINEL2 = '#c4cade', CARTAO = '#e8eaf1', PISTA = '#c3c9df';
  var FT = 'Archivo,"Segoe UI",Roboto,system-ui,sans-serif';
  var NOTAS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  function nome(n) { return NOTAS[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1); }
  function cor(i, a) {
    var h = CORES[((i % CORES.length) + CORES.length) % CORES.length]; if (a == null || a >= 1) return h;
    return 'rgba(' + parseInt(h.slice(1, 3), 16) + ',' + parseInt(h.slice(3, 5), 16) + ',' + parseInt(h.slice(5, 7), 16) + ',' + a.toFixed(3) + ')';
  }
  function rr(c, x, y, w, h, r) { r = Math.max(0, Math.min(r, w / 2, h / 2)); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function corta(c, t, w) { if (c.measureText(t).width <= w) return t; while (t.length > 1 && c.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…'; }

  // ── desenho de cada tipo de canal (o que ele é, pelo nome do canal e do chip) ──
  function tipo(nm, chip) {
    var s = nm || '', t = s + ' ' + (chip || '');
    if (/noise|ru[ií]do/i.test(s)) return 'ruido';
    if (/\b(BD|SD|HH|TOM|CYM|TOP|RIM)\b|drum|bateria|rhythm|ritmo/i.test(s)) return 'bateria';
    if (/dac|pcm|sample|amostra/i.test(s)) return 'amostra';
    if (/tri[aâ]?n/i.test(s)) return 'tri';
    if (/saw|serra/i.test(s)) return 'serra';
    if (/square|pulse|pulso|quadrada|psg|tom\b|tone/i.test(s)) return 'quadrada';
    if (/fm|\bop/i.test(s)) return 'teclas';
    if (/sn76489|ay-?3|ym2149|psg/i.test(t)) return 'quadrada';
    return 'onda';
  }
  function icone(c, tp, x, y, t, q) {
    c.fillStyle = q; rr(c, x, y, t, t, t * 0.24); c.fill();
    var m = t * 0.22, a = x + m, b = x + t - m, w = b - a, cy = y + t / 2, i;
    c.strokeStyle = c.fillStyle = '#fff'; c.lineWidth = Math.max(1, t * 0.065); c.lineJoin = c.lineCap = 'round'; c.beginPath();
    if (tp === 'teclas') {
      var th = t * 0.42, ty = cy - th / 2, kw = w / 5; rr(c, a, ty, w, th, t * 0.05); c.fill(); c.fillStyle = q;
      for (i = 1; i < 5; i++) c.fillRect(a + i * kw - t * 0.012, ty, t * 0.024, th);
      for (i = 1; i < 5; i++) if (i !== 3) c.fillRect(a + i * kw - kw * 0.28, ty, kw * 0.56, th * 0.58);
      return;
    }
    if (tp === 'bateria') { var bw = w * 0.86, bh = t * 0.3, bx = x + (t - bw) / 2, by = cy - t * 0.02; c.ellipse(x + t / 2, by, bw / 2, t * 0.09, 0, 0, 7); c.moveTo(bx, by); c.lineTo(bx, by + bh - t * 0.06); c.quadraticCurveTo(x + t / 2, by + bh + t * 0.1, bx + bw, by + bh - t * 0.06); c.lineTo(bx + bw, by); c.moveTo(a, y + m * 0.7); c.lineTo(x + t * 0.46, by - t * 0.02); c.moveTo(b, y + m * 0.7); c.lineTo(x + t * 0.54, by - t * 0.02); c.stroke(); return; }
    if (tp === 'amostra') { var al = [0.2, 0.55, 1, 0.65, 0.85, 0.4, 0.2]; for (i = 0; i < 7; i++) { var hx = a + w * i / 6, hh = al[i] * t * 0.24; c.moveTo(hx, cy - hh); c.lineTo(hx, cy + hh); } c.stroke(); return; }
    if (tp === 'ruido') { for (i = 0; i < 14; i++) { var rx = a + w * (i * 37 % 14) / 13, ry = cy + t * 0.24 * (((i * 61) % 17) / 8 - 1); c.moveTo(rx + t * 0.04, ry); c.arc(rx, ry, t * 0.035, 0, 7); } c.fill(); return; }
    var A = t * 0.17, p;
    if (tp === 'quadrada') { c.moveTo(a, cy + A); c.lineTo(a, cy - A); c.lineTo(a + w / 3, cy - A); c.lineTo(a + w / 3, cy + A); c.lineTo(a + w * 2 / 3, cy + A); c.lineTo(a + w * 2 / 3, cy - A); c.lineTo(b, cy - A); c.lineTo(b, cy + A); }
    else if (tp === 'tri') { c.moveTo(a, cy + A); c.lineTo(a + w / 4, cy - A); c.lineTo(a + w / 2, cy + A); c.lineTo(a + w * 3 / 4, cy - A); c.lineTo(b, cy + A); }
    else if (tp === 'serra') { c.moveTo(a, cy + A); c.lineTo(a + w / 2, cy - A); c.lineTo(a + w / 2, cy + A); c.lineTo(b, cy - A); c.lineTo(b, cy + A); }
    else for (i = 0; i <= 24; i++) { p = cy - Math.sin(i / 24 * 6.283) * A; if (i) c.lineTo(a + w * i / 24, p); else c.moveTo(a, p); }
    c.stroke();
  }

  function painel(c, x, y, w, h, k) {
    var g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, PAINEL); g.addColorStop(1, PAINEL2);
    rr(c, x, y, w, h, 16 * k); c.fillStyle = g; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1.5 * k; c.stroke();
  }
  function fundo(c, w, h) { var g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0d36dc'); g.addColorStop(1, '#0a27b0'); c.fillStyle = g; c.fillRect(0, 0, w, h); }

  /* tela(c, w, h, k, o): k = pixels por ponto.
     o.pistas: [{nome, sub, cor (número), notas: [{a, b, n, v, alt: [[t, altura]...], hit}], calada, niveis: [0 a 1, do mais novo ao mais velho]}]
     (tempos em segundos, 0 = agora); o.antes / o.depois: quanto aparece de cada lado; o.pos: 0 a 1 da música; o.topo: espaço dos botões */
  var faixa = {};   // altura mais grave e mais aguda de cada pista (só alarga)
  function tela(c, w, h, k, o) {
    var P = o.pistas, n = P.length, m = 10 * k, y = (o.topo || 0) + m, W = w - 2 * m, i;
    c.save(); if (o.semFundo) c.clearRect(0, 0, w, h); else fundo(c, w, h); c.textBaseline = 'middle'; c.textAlign = 'left';
    if (o.chave !== faixa.k) faixa = { k: o.chave, p: {} };
    if (!n) { c.restore(); return; }
    var livre = h - y - m, estreito = W < 400 * k;
    // cartões com a nota de agora: só quando sobra altura para as pistas
    var cols = n <= 4 ? Math.min(n, estreito ? 2 : 4) : Math.min(estreito ? 3 : Math.max(3, Math.floor(W / (150 * k))), Math.ceil(n / 2)), lin = Math.ceil(n / cols), ch = 50 * k, hc = lin * ch + (lin - 1) * 7 * k + 30 * k;
    if (livre - hc - m > Math.max(200 * k, n * 30 * k)) {
      painel(c, m, y, W, hc, k);
      var cw = (W - 16 * k - (cols - 1) * 7 * k) / cols;
      for (i = 0; i < n; i++) {
        var p = P[i], cx = m + 8 * k + (i % cols) * (cw + 7 * k), cy = y + 8 * k + Math.floor(i / cols) * (ch + 7 * k), at = agora(p);
        c.globalAlpha = p.calada ? 0.45 : 1; rr(c, cx, cy, cw, ch, 9 * k); c.fillStyle = CARTAO; c.fill();
        c.fillStyle = cor(p.cor); c.beginPath(); c.arc(cx + 11 * k, cy + 12 * k, 3.4 * k, 0, 7); c.fill();
        c.fillStyle = TINTA2; c.font = '500 ' + 9 * k + 'px ' + FT; var sw = 0; if (p.sub && cw > 120 * k) { var sb = corta(c, p.sub, cw * 0.45); sw = c.measureText(sb).width + 8 * k; c.fillText(sb, cx + cw - sw, cy + 12.5 * k); }
        c.fillStyle = TINTA; c.font = '700 ' + 10.5 * k + 'px ' + FT; c.fillText(corta(c, p.nome, cw - 26 * k - sw), cx + 19 * k, cy + 12.5 * k);
        if (at) { c.font = '900 ' + 21 * k + 'px ' + FT; c.textAlign = 'center'; c.fillText(at.hit ? 'HIT' : (o.nome || nome)(at.n), cx + cw / 2, cy + 33.5 * k); c.textAlign = 'left'; }
      }
      c.globalAlpha = 1;
      // por onde a música está: um pedaço de cada cor
      var sgW = (W - 24 * k) / n, sy = y + hc - 12 * k;
      for (i = 0; i < n; i++) {
        var sx = m + 12 * k + i * sgW, sl = sgW - 4 * k, f = Math.max(0, Math.min(1, (o.pos || 0) * n - i));
        c.fillStyle = 'rgba(60,72,110,.22)'; rr(c, sx, sy, sl, 4 * k, 2 * k); c.fill(); if (f > 0) { c.fillStyle = cor(P[i].cor); rr(c, sx, sy, sl * f, 4 * k, 2 * k); c.fill(); }
      }
      y += hc + m; livre -= hc + m;
    }
    // barras de volume embaixo, só com bastante altura
    var hb = livre > Math.max(330 * k, n * 42 * k + 90 * k) && P[0].niveis ? 84 * k : 0, hp = livre - (hb ? hb + m : 0);
    painel(c, m, y, W, hp, k);
    var pad = 8 * k, gap = Math.max(2 * k, Math.min(7 * k, hp / n * 0.1)), rh = (hp - 2 * pad - (n - 1) * gap) / n, it = Math.min(rh * 0.78, 38 * k), rot = estreito || rh < 16 * k ? 92 * k : 142 * k;
    if (it < 15 * k) it = 0;
    var x0 = m + pad + rot, x1 = m + W - pad, px = o.pps ? o.pps * k : (x1 - x0) / (o.antes + o.depois), ag = o.pps ? x0 + (x1 - x0) * o.onde : x0 + o.antes * px;
    for (i = 0; i < n; i++) {
      var q = P[i], ry = y + pad + i * (rh + gap), tx = m + pad + (it ? it + 8 * k : 2 * k), cabe2 = rh > 30 * k && q.sub;
      c.globalAlpha = q.calada ? 0.4 : 1;
      if (it) icone(c, tipo(q.nome, q.sub), m + pad, ry + (rh - it) / 2, it, cor(q.cor));
      var ft = Math.min(12.5 * k, Math.max(8 * k, rh * 0.5)); c.font = '700 ' + ft + 'px ' + FT; c.fillStyle = it ? TINTA : cor(q.cor); c.fillText(corta(c, q.nome, x0 - tx - 6 * k), tx, ry + rh / 2 - (cabe2 ? 6 * k : 0));
      if (cabe2) { c.font = '500 ' + 9.5 * k + 'px ' + FT; if (c.measureText(q.sub).width > x0 - tx - 6 * k) c.font = '500 ' + 7.5 * k + 'px ' + FT; c.fillStyle = TINTA2; c.fillText(corta(c, q.sub, x0 - tx - 3 * k), tx, ry + rh / 2 + 8 * k); }
      rr(c, x0, ry, x1 - x0, rh, Math.min(11 * k, rh * 0.3)); c.fillStyle = PISTA; c.fill();
      c.save(); c.clip();
      var F = faixa.p[i], N = q.notas, j, t; if (!F) F = faixa.p[i] = { a: 999, b: -1, va: 0, vb: 0 };
      for (j = 0; j < N.length; j++) if (!N[j].hit) { if (N[j].n < F.a) F.a = N[j].n; if (N[j].n > F.b) F.b = N[j].n; }
      var lo = F.a, hi = F.b; if (hi < lo) { lo = 54; hi = 66; } if (hi - lo < 10) { t = (10 - hi + lo) / 2; lo -= t; hi += t; }
      if (!F.vb) { F.va = lo; F.vb = hi; } F.va += (lo - F.va) * 0.15; F.vb += (hi - F.vb) * 0.15;
      var ph = Math.max(3 * k, Math.min(10 * k, rh * 0.22)), yy = ph / 2 + Math.min(5 * k, rh * 0.1);
      var Y = function (v) { return ry + rh - yy - (v - F.va) / (F.vb - F.va) * (rh - 2 * yy); };
      for (j = 0; j < N.length; j++) {
        var z = N[j], xa = ag + z.a * px, xb = ag + z.b * px; if (xb < x0 || xa > x1) continue;
        if (o.caixas) o.caixas.push({ x: Math.max(x0, xa), y: z.hit ? ry : Math.max(ry, Y(z.n) - 7 * k), w: Math.max(6 * k, Math.min(xb, x1) - Math.max(x0, xa)), h: z.hit ? rh : 14 * k, z: z });
        var vivo = z.a <= 0 && z.b > 0, al = z.b <= 0 ? 0.36 : 1;
        if (z.hit) { var R = Math.min(8 * k, rh * 0.3) * (0.7 + 0.3 * (z.v == null ? 1 : z.v)), hx = xa + R; if (vivo && z.a > -0.12) { c.fillStyle = cor(q.cor, 0.28); c.beginPath(); c.arc(hx, ry + rh / 2, R * 1.6, 0, 7); c.fill(); } c.strokeStyle = cor(q.cor, al); c.lineWidth = R * 0.62; c.beginPath(); c.arc(hx, ry + rh / 2, R * 0.66, 0, 7); c.stroke(); continue; }
        var cheio = function (esp, q2) {
          if (z.alt && z.alt.length > 1) {   // slide, vibrato, bend: a faixa segue a altura de verdade
            c.strokeStyle = q2; c.lineWidth = esp; c.lineCap = c.lineJoin = 'round'; c.beginPath();
            for (var u = 0; u < z.alt.length; u++) { var ux = ag + z.alt[u][0] * px, uy = Y(z.alt[u][1]); if (u) c.lineTo(ux, uy); else c.moveTo(ux + ph / 2, uy); }
            c.stroke();
          } else { var lg = Math.max(ph * 0.8, xb - xa - 2 * k); rr(c, xa - (esp - ph) / 2, Y(z.n) - esp / 2, lg + esp - ph, esp, esp / 2); c.fillStyle = q2; c.fill(); }
        };
        if (vivo) cheio(ph + 7 * k, cor(q.cor, 0.26)); cheio(ph, cor(q.cor, al * (q.fraco ? 0.5 : 1)));
      }
      c.restore();
    }
    c.globalAlpha = 1;
    c.fillStyle = TINTA; c.fillRect(ag - 1 * k, y + 4 * k, 2 * k, hp - 8 * k); [y + 5 * k, y + hp - 5 * k].forEach(function (v) { c.beginPath(); c.arc(ag, v, 5 * k, 0, 7); c.fill(); });
    if (hb) {
      y += hp + m; painel(c, m, y, W, hb, k);
      var tot = Math.floor((W - 24 * k) / (11 * k)), cd = Math.max(1, Math.floor(tot / n)), lb = (W - 24 * k) / (cd * n);
      var mxn = 0.25; for (i = 0; i < n; i++) for (j = 0; j < cd; j++) mxn = Math.max(mxn, P[i].niveis[j * 2] || 0);
      for (i = 0; i < n; i++) for (j = 0; j < cd; j++) { var nv = (P[i].calada ? 0 : P[i].niveis[j * 2] || 0), bh = Math.max(5 * k, nv / mxn * (hb - 20 * k)), bx = m + 12 * k + (i * cd + j) * lb + lb * 0.2; rr(c, bx, y + (hb - bh) / 2, lb * 0.6, bh, lb); c.fillStyle = cor(P[i].cor); c.fill(); }
    }
    c.restore();
  }
  function agora(p) { for (var i = p.notas.length - 1; i >= 0; i--) { var z = p.notas[i]; if (z.a <= 0 && z.b > 0) return z; } return null; }

  // ── Chiptune Player: junta as notas que o player manda (notedata) e guarda as que já passaram ──
  var BATERIA = /noise|ru[ií]do|dpcm|dac|drum|bateria|rhythm|ritmo|\b(BD|SD|HH|TOM|CYM|TOP|RIM)\b/i, CAP = 512, G = null;
  function guarda(nd, info) {
    if (!G || G.info !== info || G.n !== nd.n || nd.h0 < G.h0 - 8) { G = { info: info, n: nd.n, h0: nd.h0, id: new Int32Array(CAP).fill(-1), nt: [], pf: [], ns: [], lv: [], viu: [], k: {} }; for (var c = 0; c < nd.n; c++) { G.nt.push(new Int16Array(CAP)); G.pf.push(new Int16Array(CAP)); G.ns.push(new Uint8Array(CAP)); G.lv.push(new Uint8Array(CAP)); G.viu.push(false); } }
    if (G.nd === nd) return; G.nd = nd; G.h0 = nd.h0;
    for (var j = 0; j < nd.k; j++) {
      var h = nd.h0 + j, q = h % CAP; G.id[q] = h;
      for (var i = 0; i < nd.n; i++) { var o = i * nd.k + j, v = nd.nt[o]; G.nt[i][q] = v; G.pf[i][q] = nd.pf ? nd.pf[o] : v * 32; G.ns[i][q] = nd.ns ? nd.ns[o] : 0; G.lv[i][q] = nd.lv[o]; if (v >= 0) G.viu[i] = true; }
    }
  }
  function notas(V, c, w, h, k, o) {
    o = o || {}; var ag = performance.now(), nd = V.nd, info = V.info || { n: 0 };
    return cru(function () {
      if (!(nd && info.n > 0 && nd.n === info.n && ag - V.ndT < 1500)) { semCanais(V, c, w, h, k, o); return; }
      guarda(nd, info);
      var hop = (nd.hopMs || 23.2) / 1000, now = nd.now + Math.min(4, (ag - V.ndT) / 1000 / hop), antes = 1.35, depois = 1.15, h0 = Math.floor(now - antes / hop) - 1, h1 = Math.ceil(now + depois / hop) + 1, P = [];
      var so = V.solo, ns = so ? (so.size != null ? so.size : Object.keys(so).length) : 0, ordem = info.order && info.order.length === info.n ? info.order : null;
      for (var oi = 0; oi < info.n; oi++) {
        var ch = ordem ? ordem[oi] : oi; if (!G.viu[ch]) continue;
        var nm = (info.names && info.names[ch]) || ('Ch ' + (ch + 1)), bat = BATERIA.test(nm), L = [], z = null, nt = G.nt[ch], pf = G.pf[ch], nv = [];
        for (var x = h0; x <= h1; x++) {
          var q = ((x % CAP) + CAP) % CAP, tem = x >= 0 && G.id[q] === x && nt[q] >= 0;
          if (!tem) { z = null; continue; }
          if (!z || z.n !== nt[q] || G.ns[ch][q]) { z = { a: (x - now) * hop, b: 0, n: nt[q], v: G.lv[ch][q] / 255, hit: bat, alt: [], dv: 0 }; L.push(z); }
          z.b = (x + 1 - now) * hop; var f = pf[q] / 32; z.alt.push([(x + 0.5 - now) * hop, f]); z.dv = Math.max(z.dv, Math.abs(f - z.n));
        }
        L.forEach(function (e) { if (e.dv < 0.3) e.alt = null; });
        for (x = 0; x < 60; x++) { var qn = Math.floor(now) - x; nv.push(qn >= 0 && G.id[qn % CAP] === qn ? G.lv[ch][qn % CAP] / 255 : 0); }
        var calada = ns ? !(so.has ? so.has(ch) : so[ch]) : !!(V.mask && V.mask.length > ch && V.mask[ch] === false);
        var cp = (info.chips && info.chips[ch]) || ''; if (/^\d+$/.test(nm) && cp) nm = cp.split(' ').pop() + ' ' + nm;   // canal que só tem número: "PSG 1"
        P.push({ nome: nm, sub: cp, cor: oi, notas: L, calada: calada, niveis: nv });
      }
      tela(c, w, h, k, { pistas: P, antes: antes, depois: depois, pos: o.pos, topo: o.topo, chave: G.k });
    });
  }
  // formato que não separa os canais: as teclas do som misturado, em barras
  function semCanais(V, c, w, h, k, o) {
    fundo(c, w, h); var m = 10 * k, y = (o.topo || 0) + m, H = h - y - m, W = w - 2 * m, kh = V.kh, e = kh && kh.length ? kh[kh.length - 1].k : null; painel(c, m, y, W, H, k);
    if (e) { var mx = -60, j, lb = (W - 24 * k) / 44, hu = H - 50 * k; for (j = 0; j < 88; j++) if (e[j] > mx) mx = e[j]; for (j = 0; j < 44; j++) { var d = Math.max(e[2 * j], e[2 * j + 1]), b = Math.max(4 * k, Math.max(0, Math.min(1, (d - mx + 36) / 36)) * hu); rr(c, m + 12 * k + j * lb + lb * 0.18, y + 10 * k + (hu - b) / 2, lb * 0.64, b, lb); c.fillStyle = cor(Math.floor(j / 44 * 6)); c.fill(); } }
    if (o.msg) { c.font = '500 ' + 10 * k + 'px ' + FT; c.fillStyle = TINTA2; c.textBaseline = 'middle'; c.textAlign = 'center'; c.fillText(corta(c, o.msg, W - 20 * k), w / 2, y + H - 16 * k); c.textAlign = 'left'; }
  }
  // espectro: barras de pontas redondas, um grupo de cada cor
  function barras(c, d, w, h, k) {
    cru(function () {
      var g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, PAINEL); g.addColorStop(1, PAINEL2); c.fillStyle = g; c.fillRect(0, 0, w, h); if (!d || !d.length) return;
      var n = Math.max(12, Math.min(72, Math.floor(w / (9 * k)))), lb = (w - 16 * k) / n, B = Math.min(d.length, 128);
      for (var i = 0; i < n; i++) { var a = Math.floor(i * B / n), b = Math.max(a + 1, Math.floor((i + 1) * B / n)), v = -140; for (; a < b; a++) if (d[a] > v) v = d[a]; var al = Math.max(0, Math.min(1, (v + 120) / 105)), bh = Math.max(4 * k, al * (h - 10 * k)); rr(c, 8 * k + i * lb + lb * 0.18, (h - bh) / 2, lb * 0.64, bh, lb); c.fillStyle = cor(Math.floor(i / n * 6)); c.fill(); }
    });
  }
  function osc(c, d, w, h, k) {
    cru(function () {
      var g = c.createLinearGradient(0, 0, 0, h), i; g.addColorStop(0, PAINEL); g.addColorStop(1, PAINEL2); c.fillStyle = g; c.fillRect(0, 0, w, h); if (!d || !d.length) return;
      g = c.createLinearGradient(0, 0, w, 0); for (i = 0; i < 6; i++) g.addColorStop(i / 5, CORES[i]); c.beginPath(); for (i = 0; i < d.length; i++) { var y = (d[i] / 128 - 1) * h * 0.45 + h / 2; if (i) c.lineTo(i * w / (d.length - 1), y); else c.moveTo(0, y); } c.strokeStyle = g; c.lineWidth = 2.2 * k; c.lineJoin = 'round'; c.stroke();
    });
  }
  // desenha com as cores daqui, sem a troca de cores da skin por cima
  function cru(f) { var M = window.__rgSkinMap, a = M && M.cru; if (M) M.cru = true; try { return f(); } finally { if (M) M.cru = a; } }

  // ── cores do player (verde sobre preto) trocadas pelas da skin. txt: a cor é de letra ou de traço de desenho ──
  function troca(r, g, b, txt, a) {
    if (MINHAS[r + ',' + g + ',' + b]) return null;                           // já é cor de canal
    var mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255, l = (mx + mn) / 2, s = mx === mn ? 0 : l > 0.5 ? (mx - mn) / (2 - mx - mn) : (mx - mn) / (mx + mn), h = 0, R = r / 255, V = g / 255, A = b / 255, d = mx - mn;
    if (d) h = 60 * (mx === R ? (V - A) / d + (V < A ? 6 : 0) : mx === V ? (A - R) / d + 2 : (R - V) / d + 4);
    var neutro = s < 0.1, verde = h >= 60 && h <= 200;
    if (!neutro && !verde) return null;                                       // vermelho, amarelo: ficam
    if (txt) { if (l < 0.07) return [255, 255, 255]; if (l > 0.68) return [26, 33, 56]; if (!neutro && s > 0.55 && l > 0.28) return [18, 80, 220]; return [78, 88, 118]; }
    if (neutro) { if (l < 0.25) return a != null && a < 0.95 ? [40, 52, 100] : [206, 211, 227]; return l > 0.9 && a != null && a < 0.3 ? [60, 72, 110] : null; }
    if (s > 0.55 && l > 0.28) return [31, 107, 240];
    if (l < 0.035) return [200, 206, 224]; if (l < 0.062) return [214, 218, 232]; if (l < 0.13) return [232, 234, 241];
    return l < 0.5 ? [172, 181, 207] : [26, 33, 56];
  }
  var MINHAS = {}; CORES.forEach(function (h) { MINHAS[parseInt(h.slice(1, 3), 16) + ',' + parseInt(h.slice(3, 5), 16) + ',' + parseInt(h.slice(5, 7), 16)] = 1; });
  var S = 'html[data-rgskin=pistas] ', PN = 'background:linear-gradient(#d9ddea,#c6cce0);border:2px solid #fff;border-radius:20px;box-shadow:0 3px 14px rgba(4,14,80,.35)';
  var CSS = [
    '#rgcp *,#rexp *,.rgr-pop,.rgr-pop *,.rgr-ov *,.rgr-toast,.rgr-retoma,.rgr-retoma *,.rgr-mini *{font-family:' + FT + '!important;text-shadow:none!important}',
    '#rgcp{background:#0d34d4;border-radius:18px;padding:10px;box-sizing:border-box}',
    '#rexp{background:linear-gradient(#0d36dc,#0a27b0)}', '.rexp-panel{background:linear-gradient(#0d36dc,#0a27b0);border:0;box-shadow:none}',
    '.rexp-head,.rh{background:transparent;border:0}', '.rexp-ht-t,.rht-t{color:#fff!important;letter-spacing:.5px;font-size:16px;font-weight:900}', '.rexp-ht-s,.rht-s{color:#c9d6ff!important}',
    '.rexp-evu span:nth-child(7n+1),.rvu span:nth-child(7n+1){background:#f08c1e}', '.rexp-evu span:nth-child(7n+2),.rvu span:nth-child(7n+2){background:#ec4899}', '.rexp-evu span:nth-child(7n+3),.rvu span:nth-child(7n+3){background:#55a8ff}', '.rexp-evu span:nth-child(7n+4),.rvu span:nth-child(7n+4){background:#2cc4a4}', '.rexp-evu span:nth-child(7n+5),.rvu span:nth-child(7n+5){background:#a98af0}', '.rexp-evu span:nth-child(7n+6){background:#ff7350}', '.rexp-evu span:nth-child(7n+7){background:#ffc93c}',
    '.rexp-close{background:#e8eaf1;color:#1a2138;border-color:#fff;border-radius:10px}',
    // tela larga: três painéis claros sobre o azul
    '#rexp.wide .rexp-cols{gap:5px;padding:0 12px 12px}', '#rexp.wide .rexp-left{' + PN + ';overflow:hidden}', '#rexp.wide .rexp-mid{' + PN + '}', '#rexp.wide .rexp-sc{' + PN + ';overflow:hidden}',
    '#rexp .rexp-stage,#rexp .rexp-ctl,#rexp .rexp-ch,#rexp .rexp-crumb,#rexp .rexp-vis,#rexp .rsc-head{border-color:rgba(70,84,130,.18)}',
    // coluna única: cada parte vira um painel
    '#rexp:not(.wide) .rexp-panel>.rexp-stage{' + PN + ';margin:0 10px 8px;padding:12px 16px}', '#rexp:not(.wide) .rexp-panel>.rexp-vis{border:2px solid #fff;border-radius:20px;margin:0 10px 8px;overflow:hidden;flex-shrink:0}', '#rexp:not(.wide):not(.visfull) .rexp-vis-fft{height:300px}', '.rexp-vis-osc{height:52px}', '.rvis-osc{height:44px}', '#rexp.visfull:not(.wide) .rexp-panel>.rexp-vis{border:0;border-radius:0;margin:0}',
    '#rexp:not(.wide) .rexp-panel>.rexp-seek{background:#d9ddea;border:2px solid #fff;border-bottom:0;border-radius:20px 20px 0 0;margin:0 10px;width:auto;padding:12px 18px 8px}', '#rexp:not(.wide) .rexp-panel>.rexp-loops{background:#d3d8e7;border:2px solid #fff;border-width:0 2px;margin:0 10px;padding:0 18px 8px}',
    '#rexp:not(.wide) .rexp-panel>.rexp-ctl{background:#cbd1e3;border:2px solid #fff;border-top:0;border-radius:0 0 20px 20px;margin:0 10px 8px}', '#rexp:not(.wide) .rexp-panel>.rexp-ch.on{' + PN + ';margin:0 10px 8px;padding:0 16px 8px}',
    '#rexp:not(.wide) .rexp-panel>.rexp-lw{' + PN + ';margin:0 10px 10px}', '#rexp:not(.wide) .rexp-panel>.rexp-crumb{color:#fff;border:0;padding:4px 20px}', '#rexp:not(.wide) .rexp-panel>.rexp-crumb span{color:#dbe4ff!important}',
    '.rexp-game,.rnow-game{color:#1a2138!important;font-weight:900!important}', '.rexp-track,.rnow-track{color:#1a2138!important;font-weight:500}', '.rexp-plat,.rnow-plat{color:#56607d!important;letter-spacing:.3px}', '.rexp-nl,.rnow-l,.rch-title,.rch-vtog,.rsc-t{letter-spacing:1px!important}',
    // botões
    '.rexp-pp,.rpp{background:#1f6bf0;border-color:#fff;color:#fff;border-radius:14px}', '.rexp-pp:hover,.rpp:hover{background:#3a80ff}', '.rexp-nav,.rexp-mb,.rlb,.rnav,.rmb{background:#eef0f6;border-color:#fff;color:#1a2138;border-radius:10px}', '.rexp-mb.on,.rmb.on{background:#1f6bf0;color:#fff}', '.rexp-nav:hover,.rexp-mb:hover,.rlb:hover{background:#fff;color:#1250dc}',
    '.req-btn{background:#eef0f6;border-color:#fff;color:#3a4566}', '.req-btn:hover{color:#1250dc}', '.req-btn.on{background:#1f6bf0;color:#fff;border-color:#fff}',
    '.rvis-modos button,.rvis-tam,.rsc-modes button,.rsc-min,.rsc-full{background:#eef0f6;border-color:#fff;color:#3a4566;border-radius:99px;font-weight:700;letter-spacing:.3px}', '.rvis-modos button.on,.rsc-modes button.on{background:#1f6bf0;border-color:#fff;color:#fff}', '.rvis-modos button:hover,.rvis-tam:hover{color:#1250dc}', '.rvis-modos button.on:hover{color:#fff}',
    '.rexp-bar,.rbar{background:rgba(60,72,110,.22)}', '.rexp-fill,.rfill{background:linear-gradient(90deg,#f08c1e,#ec4899 25%,#1f83ee 50%,#14967c 75%,#7f58d2)}', '.rexp-thumb,.rthumb{background:#1a2138;box-shadow:0 0 0 2px #fff}',
    '.rvol-seg{background:#b4bcd4}', '.rvol-seg.on{background:#1f83ee}', '.rvol-seg.boost-zone{background:#e8b4a8}', '.rvol-seg.boost-zone.boost-on{background:#e8502e}',
    // listas: uma cor por linha
    '#rexp-list li,#rlist li{color:#2a3352;border-radius:10px;margin:2px 8px;border-left:0;font-weight:500}', '#rexp-list li.bk,#rlist li.bk{background:#d9ddea;border-bottom:0}', '#rexp-list li:hover,#rlist li:hover{background:#eef0f6;color:#1a2138}', '#rexp-list li.on,#rlist li.on{background:#1f6bf0;color:#fff}', '#rexp-list li.on *,#rlist li.on *{color:#fff!important}', '#rexp-list li.on button{background:rgba(255,255,255,.2)}',
    '#rgcp .rnow{border-radius:14px 14px 0 0;border-top:0}', '#rgcp .rlw{border-radius:0 0 12px 12px}', '.rexpbtn{border-radius:0 0 12px 12px}', '.rscan{display:none}', '.rtabs{background:transparent;border:0;gap:6px;padding:4px 10px}', '.rtabs button{background:#dfe3ee;border:2px solid #fff;border-radius:99px;color:#3a4566;font-weight:700;letter-spacing:.3px;padding:6px 0}', '.rtabs button:hover{color:#1250dc}', '.rtabs button.on{background:#1f6bf0;color:#fff;border-color:#fff}',
    '.rsearch-inp,.rexp-ctl-search{background:#eef0f6;border-color:#fff;color:#1a2138;border-radius:10px}', '.rch-btn{background:#eef0f6;border-color:#fff;color:#1a2138;border-radius:8px}', '.rch-btn.muted{background:#f6d6d0;border-color:#e8502e;color:#b43216}', '.rg-cvol{background:#eef0f6;border-color:#aab4cf}', '.rg-cvol i,.rg-cvol.mexido i{background:#8db9f7}', '.rg-cvol b{color:#1a2138}', '.rch-bsolo{background:#dfe3ee;border-color:#b4bcd4;color:#56607d}', '.rch-bsolo.active{background:#f08c1e;border-color:#fff;color:#fff;box-shadow:none}',
    '.rfs-ctl{background:linear-gradient(rgba(214,218,232,0),rgba(214,218,232,.95) 38%,#d6dae8)}', '.rgr-pop,.rgr-ajuda{' + PN + '}', '.rgr-estrela{color:#9aa5c4}', '.rgr-estrela.on{color:#f08c1e;text-shadow:none}'
  ].map(function (x) { var i = x.indexOf('{'); return x.slice(0, i).split(',').map(function (s) { return S + s; }).join(',') + x.slice(i); }).join('\n');
  function letras() {
    if (document.getElementById('rg-pistas-letras')) return; var st = document.createElement('style'); st.id = 'rg-pistas-letras';
    st.textContent = [500, 700, 900].map(function (p) { return "@font-face{font-family:Archivo;font-weight:" + p + ";font-display:swap;src:url('" + BASE + "letras/archivo-latin-" + p + "-normal.woff2') format('woff2')}"; }).join('');
    document.head.appendChild(st); try { [500, 700, 900].forEach(function (p) { document.fonts.load(p + ' 12px Archivo'); }); } catch (e) {}
  }
  window.RGPistas = { cores: CORES, cor: cor, tela: tela, notas: notas, barras: barras, osc: osc, cru: cru, troca: troca, css: CSS, letras: letras, tipo: tipo, nome: nome };
})();
