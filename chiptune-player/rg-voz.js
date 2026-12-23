// Copyright (C) 2026 Luc Niemann - https://github.com/LucNiemann/registro-gamer
// SPDX-License-Identifier: GPL-3.0-or-later
// Licenca GPL 3 com termos adicionais de credito (secao 7): veja ADDITIONAL-TERMS.md no repositorio.
//
// Voz gravada -> fala sintetizada nos chips FM da Yamaha com modo CSM (YM2612, YM2203, YM2608, YM2610 e YM2610B), como projeto do Furnace (.fur).
// O Timer A redispara os 4 operadores a cada periodo: ele faz a altura da voz; cada operador, uma senoide que decai, faz um formante.
// O decaimento (soltura do envelope) da a largura do formante. Consoantes de sopro (S, F, X, CH) saem do ruido do SN76489 (Mega Drive) ou do SSG (os outros).
// A escolha das 4 frequencias e niveis e por analise-pela-sintese: o espectro exato que o chip daria, comparado com o da gravacao.
// RGVOZ.analisa(Float32Array, taxa, opcoes) -> quadros      RGVOZ.previa(quadros, taxa) -> Float32Array      RGVOZ.fur(quadros, opcoes) -> bytes
(function (root) {
  'use strict';
  var SR = 16000, NTSC = 3579545, NOPS = 4, PI2 = Math.PI * 2, FMIN = 150, FMAX = 5600;

  // ---------- os chips ----------
  // fs: taxa de amostra do FM (o Timer A, o envelope e as frequencias saem dela); sys/flags: sistema no Furnace; op/csm/no: colunas
  // sn: ruido do SN76489 afinado pelo canal 3 (passo de 2 dB); ay: ruido do SSG, periodo 1 a 31 (passo de 2,87 dB)
  // rel: ruido no volume maximo em relacao a um operador no volume maximo (medido no Furnace)
  var SN = { sn: true, fn: function (n) { return NTSC / 32 / n; }, l: [5, 6, 8, 10, 13, 17, 22, 28, 36, 48], db: 2 };
  function AY(f, rel) { return { fn: function (n) { return f / n; }, l: [4, 5, 6, 8, 10, 13, 17, 22, 27, 31], db: 2.87, rel: rel }; }
  var FM6 = ['FM 1', 'FM 2', 'FM 3 OP1', 'FM 3 OP2', 'FM 3 OP3', 'FM 3 OP4', 'FM 4', 'FM 5', 'FM 6'], FC6 = ['F1', 'F2', 'O1', 'O2', 'O3', 'O4', 'F4', 'F5', 'F6'], PA = ['ADPCM-A 1', 'ADPCM-A 2', 'ADPCM-A 3', 'ADPCM-A 4', 'ADPCM-A 5', 'ADPCM-A 6', 'ADPCM-B'], PC = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'B'];
  var ALVOS = {
    md: { nome: 'YM2612 + SN76489', sis: 'Sega Genesis/Mega Drive', fs: 7670454 / 144, sys: [0xc1, 0x03], flags: 'chipType=1\nsharedExtBlock=false\n', op: 2, n: FM6, c: FC6, r: SN, rel: 0.27, pos: [], posc: [] },
    xgm: { nome: 'YM2612 (XGM) + SN76489', sis: 'Sega Genesis/Mega Drive', fs: 7670454 / 144, sys: [0xfb, 0x03], flags: 'chipType=1\nsharedExtBlock=false\n', op: 2, n: FM6.concat(['PCM 1', 'PCM 2', 'PCM 3', 'PCM 4']), c: FC6.concat(['P1', 'P2', 'P3', 'P4']), r: SN, rel: 0.27, pos: [], posc: [] },
    opn: { nome: 'YM2203 (OPN)', sis: 'NEC PC-8801', fs: 3993600 / 72, sys: [0xc3], flags: 'clockSel=4\n', op: 2, n: FM6.slice(0, 6), c: FC6.slice(0, 6), r: AY(124800, 0.51), vol: 2, pos: [], posc: [] },
    opna: { nome: 'YM2608 (OPNA)', sis: 'NEC PC-9801', fs: 7987200 / 144, sys: [0xc4], flags: 'clockSel=1\n', op: 2, n: FM6, c: FC6, r: AY(124800, 0.66), vol: 3, pos: ['Kick', 'Snare', 'Top', 'HiHat', 'Tom', 'Rim', 'ADPCM'], posc: ['BD', 'SD', 'TP', 'HH', 'TM', 'RM', 'P'] },
    opnb: { nome: 'YM2610 (OPNB)', sis: 'Neo Geo', fs: 8000000 / 144, sys: [0xc2], flags: '', op: 1, n: ['FM 1', 'FM 2 OP1', 'FM 2 OP2', 'FM 2 OP3', 'FM 2 OP4', 'FM 3', 'FM 4'], c: ['F1', 'O1', 'O2', 'O3', 'O4', 'F3', 'F4'], r: AY(125000, 0.66), vol: 3, pos: PA, posc: PC },
    opnb2: { nome: 'YM2610B (OPNB2)', sis: 'Taito Arcade', fs: 8000000 / 144, sys: [0xc5], flags: '', op: 2, n: FM6, c: FC6, r: AY(125000, 0.66), vol: 3, pos: PA, posc: PC }
  }, AL = ALVOS.md, REL = 0.27;
  function usa(id) { AL = ALVOS[id] || ALVOS.md; REL = AL.r.rel || AL.rel; return id; }

  // ---------- utilidades ----------
  function reamostra(x, de, para) {   // filtro sinc com janela
    if (Math.abs(de - para) < 1) return Float32Array.from(x);
    var r = para / de, n = Math.floor(x.length * r), y = new Float32Array(n), c = Math.min(1, r) * 0.95, W = Math.ceil(16 / c), i, k;
    for (i = 0; i < n; i++) {
      var p = i / r, a = Math.max(0, Math.ceil(p - W)), b = Math.min(x.length - 1, Math.floor(p + W)), s = 0;
      for (k = a; k <= b; k++) { var d = (k - p) * c, w = 0.5 + 0.5 * Math.cos(Math.PI * (k - p) / W); s += x[k] * (d === 0 ? 1 : Math.sin(Math.PI * d) / (Math.PI * d)) * w; }
      y[i] = s * c;
    }
    return y;
  }
  function fft(re, im) {
    var n = re.length, i, j = 0, k, m, t;
    for (i = 1; i < n; i++) { for (m = n >> 1; j & m; m >>= 1) j ^= m; j ^= m; if (i < j) { t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (m = 2; m <= n; m <<= 1) {
      var h = m >> 1, a = -PI2 / m, cr = Math.cos(a), ci = Math.sin(a);
      for (i = 0; i < n; i += m) { var wr = 1, wi = 0; for (k = i; k < i + h; k++) { var q = k + h, xr = re[q] * wr - im[q] * wi, xi = re[q] * wi + im[q] * wr; re[q] = re[k] - xr; im[q] = im[k] - xi; re[k] += xr; im[k] += xi; t = wr * cr - wi * ci; wi = wr * ci + wi * cr; wr = t; } }
    }
  }
  function dB(p) { return 10 * Math.log(p + 1e-14) / Math.LN10; }
  function midi(f) { return 69 + 12 * Math.log(f / 440) / Math.LN2; }

  // ---------- o operador no modo CSM ----------
  // decaimento (1/s) de um operador na frequencia f, com a soltura RR e KS 3 (o envelope anda mais rapido nas notas agudas)
  function decai(f, RR) {
    var g = AL.fs / 1048576, b = Math.max(1, Math.min(7, Math.floor(Math.log(f / 261.6256) / Math.LN2 + 4 + 1e-9))), fn;
    fn = f / (g * Math.pow(2, b - 1));
    var kc = b * 4 + (fn >= 1152 ? 3 : fn >= 1024 ? 2 : fn >= 896 ? 1 : 0), r = Math.min(63, 4 * RR + 2 + kc);
    var inc = r >= 60 ? 8 : (4 + (r & 3)) / 8 * Math.pow(2, (r >> 2) - 11);
    return AL.fs / 3 * inc * 0.09375 / 8.685889638;
  }
  // raias (harmonicos de f0) da soma dos operadores: potencia de cada uma
  function raias(F, A, f0, K, RR, out) {
    var T = 1 / f0, k, i, hr = new Float64Array(K + 1), hi = new Float64Array(K + 1);
    for (i = 0; i < NOPS; i++) {
      if (!(A[i] > 0)) continue;
      var w = PI2 * F[i], s = decai(F[i], RR), e = Math.exp(-s * T), c = Math.cos(w * T), sn = Math.sin(w * T), n0 = w - e * (w * c + s * sn), n1 = -e * sn, base = s * s + w * w;
      for (k = 1; k <= K; k++) {
        var o = PI2 * k * f0, nr = n0, ni = n1 * o, dr = base - o * o, di = 2 * s * o, q = A[i] / (dr * dr + di * di);
        hr[k] += (nr * dr + ni * di) * q; hi[k] += (ni * dr - nr * di) * q;
      }
    }
    var g = 2 * f0 * f0; for (k = 1; k <= K; k++) out[k] = g * (hr[k] * hr[k] + hi[k] * hi[k]);
    return out;
  }

  // ---------- altura da voz ----------
  function altura(x, sr, n, fps, fMin, fMax) {
    var y = reamostra(x, sr, 8000), L0 = Math.floor(8000 / fMax), L1 = Math.ceil(8000 / fMin), W = 280, i, L, k, cand = [], pot = [], mx = 0;
    // passa-baixas simples (a voz cheia fica abaixo de 1 kHz)
    for (var v = 0; v < 2; v++) { var z = 0; for (i = 0; i < y.length; i++) { z += 0.5 * (y[i] - z); y[i] = z; } }
    for (i = 0; i < n; i++) {
      var c = Math.round((i + 0.5) / fps * 8000), r = new Float32Array(L1 + 2), e0 = 0, st = c - ((W + (L0 + L1) / 2) >> 1);
      var at = function (q) { return q >= 0 && q < y.length ? y[q] : 0; };
      for (k = 0; k < W; k++) e0 += at(st + k) * at(st + k);
      pot.push(e0 / W); mx = Math.max(mx, e0 / W);
      for (L = L0 - 1; L <= L1 + 1; L++) { var s = 0, e1 = 0; for (k = 0; k < W; k++) { var b = at(st + k + L); s += at(st + k) * b; e1 += b * b; } r[L] = s / Math.sqrt(e0 * e1 + 1e-9); }
      var cs = [];
      for (L = L0; L <= L1; L++) if (r[L] > 0.3 && r[L] >= r[L - 1] && r[L] > r[L + 1]) { var d = r[L - 1] - 2 * r[L] + r[L + 1], fr = d ? 0.5 * (r[L - 1] - r[L + 1]) / d : 0; cs.push({ f: 8000 / (L + fr), r: r[L] - 0.0006 * L }); }
      cs.sort(function (a, b) { return b.r - a.r; }); cand.push(cs.slice(0, 5));
    }
    // melhor caminho: segue a altura sem pular de oitava; "sem voz" custa um valor fixo
    var ant = [{ f: 0, c: 0, p: null }];
    for (i = 0; i < n; i++) {
      var fraco = pot[i] < mx * 1e-4, op = [{ f: 0, u: fraco ? 0 : 0.5 }]; if (!fraco) cand[i].forEach(function (c) { op.push({ f: c.f, u: 1 - c.r }); });
      ant = op.map(function (o) {
        var m = 1e9, p = null; ant.forEach(function (a) { var t = o.f && a.f ? 0.9 * Math.abs(Math.log(o.f / a.f) / Math.LN2) * Math.min(3, fps / 30) : o.f || a.f ? 0.14 : 0; if (a.c + t < m) { m = a.c + t; p = a; } });
        return { f: o.f, c: m + o.u, p: p };
      });
    }
    var fim = ant.reduce(function (a, b) { return b.c < a.c ? b : a; }), f0 = []; for (i = n - 1; i >= 0; i--) { f0[i] = fim.f; fim = fim.p; }
    // trechos com voz de um quadro so sao engano
    for (i = 0; i < n; i++) if (f0[i] && !(f0[i - 1] > 0) && !(f0[i + 1] > 0)) f0[i] = 0;
    return f0;
  }

  // ---------- analise ----------
  function analisa(x, sr, o) {
    o = o || {}; var chip = o.xgm && !o.chip ? 'xgm' : o.chip || 'md'; usa(chip); var fps = o.fps || 60, RR = o.rr || 7, i, k;
    var y = reamostra(x, sr, SR), pico = 0, m = 0;
    for (i = 0; i < y.length; i++) { m += 0.02 * (y[i] - m); y[i] -= m; pico = Math.max(pico, Math.abs(y[i])); }   // (tira o ronco abaixo de 50 Hz)
    if (!(pico > 1e-4)) throw new Error('silencio'); for (i = 0; i < y.length; i++) y[i] /= pico;
    var n = Math.max(1, Math.floor(y.length / SR * fps)), f0 = altura(y, SR, n, fps, o.fMin || 65, o.fMax || 420), Q = [], N = 1024, W = 512, jan = new Float64Array(W), s2 = 0;
    for (i = 0; i < W; i++) { jan[i] = 0.5 - 0.5 * Math.cos(PI2 * (i + 0.5) / W); s2 += jan[i] * jan[i]; }
    var esp = [], pmx = 0, vz = f0.filter(Boolean).sort(function (a, b) { return a - b; }), med = vz.length ? vz[vz.length >> 1] : 120;
    for (i = 0; i < n; i++) {
      var c = Math.round((i + 0.5) / fps * SR) - (W >> 1), re = new Float64Array(N), im = new Float64Array(N), P = new Float64Array(N / 2 + 1), tot = 0;
      for (k = 0; k < W; k++) re[k] = (c + k >= 0 && c + k < y.length ? y[c + k] : 0) * jan[k];
      fft(re, im); for (k = 0; k <= N / 2; k++) { P[k] = 2 * (re[k] * re[k] + im[k] * im[k]) / (N * s2); tot += P[k]; }   // (soma = potencia do trecho)
      esp.push(P); P.tot = tot; pmx = Math.max(pmx, tot);
    }
    var ant = null, HZ = SR / N;
    var banda = function (P, a, b) { var s = 0; for (var q = Math.ceil(a / HZ); q < Math.min(P.length, b / HZ); q++) s += P[q]; return s; };
    // comeco e fim de vogal em que a altura escapou: se a energia esta nos graves, e voz, com a altura do vizinho mais perto (ate 100 ms)
    var viz = f0.slice(), lim = Math.round(fps * 0.1);
    for (i = 0; i < n; i++) if (!f0[i] && esp[i].tot > pmx * 1e-3 && banda(esp[i], 60, 1000) > esp[i].tot * 0.55) for (k = 1; k <= lim; k++) { var pv = f0[i - k] || f0[i + k]; if (pv) { viz[i] = pv; break; } }
    f0 = viz;
    for (i = 0; i < n; i++) {
      var q = { f0: 0, F: null, A: null, rn: 0, rp: 0 }, S = esp[i]; Q.push(q);
      if (S.tot < pmx * 3e-6) { ant = null; continue; }
      if (f0[i]) {
        // alvo: envoltoria do espectro pelos harmonicos da gravacao; a voz sintetizada pode ter outra altura
        var fr = f0[i], KR = Math.floor(7800 / fr), H = [0]; for (k = 1; k <= KR; k++) { var a = Math.max(1, Math.round((k - 0.45) * fr / HZ)), b = Math.min(N / 2, Math.round((k + 0.45) * fr / HZ)), s = 0; for (var j = a; j <= b; j++) s += S[j]; H.push(dB(s)); }
        H[0] = H[1];
        var fs = o.altura ? o.altura : fr; if (o.tom) fs *= Math.pow(2, o.tom / 12); if (o.robo) fs = o.robo; fs = Math.max(53, Math.min(800, fs));
        var K = Math.max(4, Math.floor(Math.min(FMAX, KR * fr) / fs)), alvo = new Float64Array(K + 1), mxA = -200;
        for (k = 1; k <= K; k++) { var u = Math.min(KR, k * fs / fr), u0 = Math.floor(u), u1 = Math.min(KR, u0 + 1); alvo[k] = H[u0] + (H[u1] - H[u0]) * (u - u0) + 10 * Math.log(fs / fr) / Math.LN10; mxA = Math.max(mxA, alvo[k]); }
        var sol = ajusta(alvo, mxA, K, fs, RR, ant); q.f0 = fs; q.F = sol.F; q.A = sol.A; q.err = sol.err; ant = sol;
      } else ant = null;
      // ruido: o sopro inteiro nos trechos sem voz; com voz (Z, V, J), so o que passa do alcance dos operadores
      if (o.ruido !== false) {
        var B = [[400, 900], [900, 1600], [1600, 2500], [2500, 3600], [3600, 5200], [5200, 7800]], E = B.map(function (b) { return banda(S, b[0], b[1]); });
        if (q.f0) { if (E[4] + E[5] < S.tot * 0.03) continue; E = [0, 0, 0, E[3] * 0.1, E[4] * 0.5, E[5] * 0.8]; }
        // nivel e cor do sopro: a menor diferenca em dB, com mais peso onde ha mais som
        var eM = Math.max.apply(null, E), P1 = E.map(function (e) { return Math.pow(e / eM, 0.35); }), sP = P1.reduce(function (a, b) { return a + b; }, 0), best = 1e9;
        AL.r.l.forEach(function (N1) {
          var fn = AL.r.fn(N1), D = B.map(function (b, j) { var s = 0; for (var f = b[0]; f < b[1]; f += 100) { var z = Math.PI * f / fn; s += Math.pow(Math.sin(z) / z, 2) * 100; } return dB(Math.max(E[j], eM * 1e-3)) - dB(2 * s / fn); }), md = 0, er = 0;
          D.forEach(function (d, j) { md += d * P1[j] / sP; }); D.forEach(function (d, j) { er += Math.pow(d - md, 2) * P1[j]; });
          if (er < best) { best = er; q.rp = N1; q.rn = 0.71 * Math.pow(10, md / 20); }   // (0,71: conferido pelo som, o sopro saia 3 dB alto)
        });
      }
    }
    niveis(Q, o); return { chip: chip, q: Q, fps: fps, rr: RR, seg: y.length / SR, vozMed: med };
  }
  // procura as 4 frequencias e amplitudes que dao o espectro mais parecido
  function ajusta(alvo, mxA, K, f0, RR, ant) {
    var pw = new Float64Array(K + 1), peso = new Float64Array(K + 1), k, sp = 0;
    for (k = 1; k <= K; k++) { var f = k * f0; peso[k] = f0 / (24.7 + 0.108 * f) * Math.pow(10, Math.max(-50, alvo[k] - mxA) * 0.022) * (f < 250 ? 0.6 : 1); sp += peso[k]; }
    function custo(F, A) {
      raias(F, A, f0, K, RR, pw); var e = 0;
      for (var k = 1; k <= K; k++) { var d = Math.max(mxA - 55, dB(pw[k])) - Math.max(mxA - 50, alvo[k]); if (d > 0) d *= 1.15; if (d < -30) d = -30; e += peso[k] * d * d; }
      e /= sp; if (ant) for (var i = 0; i < NOPS; i++) { var l = Math.log(F[i] / ant.F[i]) / Math.LN2; e += 3 * Math.min(0.5, l * l); }
      return e;
    }
    function nivel(F) {   // amplitude inicial: a raia perto de cada formante
      var A = []; for (var i = 0; i < NOPS; i++) { var u = Math.max(1, Math.min(K, F[i] / f0)), a = Math.floor(u), b = Math.min(K, a + 1), t = alvo[a] + (alvo[b] - alvo[a]) * (u - a), s = decai(F[i], RR); A.push(Math.sqrt(2 * Math.pow(10, t / 10)) * s / (1 - Math.exp(-s / f0)) / f0); }
      return A;
    }
    function desce(F, A) {
      var c = custo(F, A), passos = [[1.12, 1.6], [1.05, 1.25], [1.02, 1.1]];
      passos.forEach(function (p) {
        for (var v = 0, mud = true; mud && v < 8; v++) {
          mud = false;
          for (var i = 0; i < NOPS; i++) {
            [p[0], 1 / p[0]].forEach(function (m) { for (var z = 0; z < 4; z++) { var o = F[i], nf = o * m; if (nf < FMIN || nf > FMAX || (i && nf < F[i - 1] * 1.08) || (i < NOPS - 1 && nf > F[i + 1] / 1.08)) break; F[i] = nf; var c2 = custo(F, A); if (c2 < c - 1e-6) { c = c2; mud = true; } else { F[i] = o; break; } } });
            [p[1], 1 / p[1]].forEach(function (m) { for (var z = 0; z < 6; z++) { var o = A[i]; A[i] = o * m; var c2 = custo(F, A); if (c2 < c - 1e-6) { c = c2; mud = true; } else { A[i] = o; break; } } });
          }
        }
      });
      return { F: F, A: A, err: c };
    }
    // partidas: o quadro anterior e os picos da envoltoria
    var ps = [], sv = [], best = null;
    for (k = 1; k <= K; k++) { var s = 0, w = 0; for (var j = -2; j <= 2; j++) if (k + j >= 1 && k + j <= K) { var ww = Math.exp(-0.5 * Math.pow(j * f0 / 130, 2)); s += ww * alvo[k + j]; w += ww; } sv[k] = s / w + 4 * Math.log(k * f0 / 500) / Math.LN2 * 0.6; }
    for (k = 2; k < K; k++) if (sv[k] >= sv[k - 1] && sv[k] > sv[k + 1]) ps.push([k * f0, sv[k]]);
    ps.sort(function (a, b) { return b[1] - a[1]; }); var F1 = ps.slice(0, NOPS).map(function (p) { return p[0]; }), pad = [500, 1500, 2500, 3600];
    for (k = 0; F1.length < NOPS && k < 4; k++) if (F1.every(function (f) { return Math.abs(Math.log(f / pad[k])) > 0.25; })) F1.push(pad[k]);
    while (F1.length < NOPS) F1.push(4200 + 400 * F1.length);
    [F1, pad].concat(ant ? [ant.F] : []).forEach(function (F, n) {
      F = F.map(function (f) { return Math.max(FMIN, Math.min(FMAX, f)); }).sort(function (a, b) { return a - b; });
      for (var i = 1; i < NOPS; i++) if (F[i] < F[i - 1] * 1.09) F[i] = F[i - 1] * 1.09; if (F[NOPS - 1] > FMAX) return;
      var r = desce(F, n === 2 ? ant.A.slice() : nivel(F)); if (!best || r.err < best.err) best = r;
    });
    return best;
  }
  // amplitudes -> niveis do chip. O canal do YM2612 so aguenta a soma ate um operador no volume maximo
  function niveis(Q, o) {
    var pk = [];
    Q.forEach(function (q) { if (!q.f0) return; var T = 1 / q.f0, m = 0; for (var t = 0; t < T; t += 1 / 24000) { var s = 0; for (var i = 0; i < NOPS; i++) s += q.A[i] * Math.sin(PI2 * q.F[i] * t) * Math.exp(-decai(q.F[i], o.rr || 7) * t); m = Math.max(m, Math.abs(s)); } q.pk = m; pk.push(m); });
    var rn = Q.map(function (q) { return q.rn; }).sort(function (a, b) { return a - b; }); pk.sort(function (a, b) { return a - b; });
    var g = pk.length ? 0.98 / pk[Math.min(pk.length - 1, Math.floor(pk.length * 0.97))] : 1e9, rm = rn[Math.min(rn.length - 1, Math.floor(rn.length * 0.995))]; if (rm > 0) g = Math.min(g, 1.6 * REL / rm);
    Q.g = g;
    Q.forEach(function (q) {
      q.v = [0, 0, 0, 0]; if (q.f0) { var gg = Math.min(g, 0.98 / q.pk); q.v = q.A.map(function (a) { return Math.max(0, Math.min(127, 127 + Math.round(20 * Math.log(a * gg) / Math.LN10 / 0.75))); }); }
      q.nv = q.rn > 0 ? Math.max(0, Math.min(15, 15 + Math.round(20 * Math.log(q.rn * g / REL) / Math.LN10 / AL.r.db))) : 0;
    });
  }

  // ---------- previa (o mesmo modelo, em audio) ----------
  function previa(R, sr) {
    usa(R.chip); sr = sr || 32000; var Q = R.q, n = Math.floor(Q.length / R.fps * sr), y = new Float32Array(n), fase = 0, t = 0, reg = 0x8000, nf = 0, bit = 0, ph = [0, 0, 0, 0], T = 0, i;
    for (i = 0; i < n; i++) {
      var q = Q[Math.min(Q.length - 1, Math.floor(i / sr * R.fps))], s = 0;
      if (q.f0) {
        T = 1 / q.f0; t += 1 / sr; if (t >= T) { t -= T; ph = [0, 0, 0, 0]; }
        for (var k = 0; k < NOPS; k++) { ph[k] += q.F[k] / sr; if (q.v[k] > 0) s += Math.pow(10, (q.v[k] - 127) * 0.0375) * Math.sin(PI2 * ph[k]) * Math.exp(-decai(q.F[k], R.rr) * t); }
      }
      if (q.nv) { nf += AL.r.fn(q.rp) / sr; while (nf >= 1) { nf--; bit = reg & 1; reg = (reg >> 1) | (((reg ^ (reg >> 3)) & 1) << 15); } s += (bit ? 1 : -1) * REL * Math.pow(10, (q.nv - 15) * AL.r.db / 20); }
      y[i] = Math.max(-1, Math.min(1, s)) * 0.8;
    }
    return y;
  }

  // ---------- projeto do Furnace ----------
  function Wr() { this.a = []; }
  Wr.prototype = {
    c: function (v) { this.a.push(v & 255); }, s: function (v) { this.c(v); this.c(v >> 8); }, i: function (v) { this.s(v); this.s(v >> 16); },
    f: function (v) { var b = new Uint8Array(new Float32Array([v]).buffer); for (var k = 0; k < 4; k++) this.c(b[k]); },
    str: function (s) { var b = unescape(encodeURIComponent(s)); for (var k = 0; k < b.length; k++) this.c(b.charCodeAt(k)); this.c(0); },
    tag: function (s) { for (var k = 0; k < s.length; k++) this.c(s.charCodeAt(k)); },
    bloco: function (t) { this.tag(t); this.i(0); return this.a.length; }, fim: function (p) { this.poe(p - 4, this.a.length - p); },
    poe: function (p, v) { for (var k = 0; k < 4; k++) this.a[p + k] = v >> (8 * k) & 255; }
  };
  function fur(R, o) {
    o = o || {}; var Q = R.q, en = o.lang === 'en', tr = function (p, e) { return en ? e : p; }, PL = 128, id = usa(R.chip), sn = !!AL.r.sn;
    var op = AL.op, csm = AL.n.length, nFM = csm + 1, NO = sn ? nFM + 3 : nFM, CH = sn ? nFM + 4 : nFM + 3 + AL.pos.length, ext = Q.length + 1, nOrd = Math.ceil(ext / PL), vel = Math.max(1, Math.round(60 / R.fps));
    var sopro = tr('Sopro (ruido)', 'Breath (noise)'), nomes = AL.n.concat([tr('Altura (CSM)', 'Pitch (CSM)')], sn ? ['PSG 1', 'PSG 2', 'PSG 3', sopro] : [sopro, 'SSG 2', 'SSG 3'], AL.pos);
    var cur = AL.c.concat(['CSM', 'S1', 'S2', 'S3'], sn ? ['NO'] : [], AL.posc), G = [], c, i, r;
    for (c = 0; c < CH; c++) G.push([]);
    var pos = function (f) { var m = midi(f), b = Math.round(m), e = Math.round((m - b) * 128); if (e > 127) { b++; e -= 128; } return [b, e]; };
    // os operadores e o CSM ficam sempre ligados (o silencio e volume 0): so o primeiro ataque, depois legato (EAFF)
    var uF = [500, 1500, 2500, 3500], uP = R.vozMed || 120, est = {}, prim = Q.filter(function (q) { return q.f0; })[0]; if (prim) { uF = prim.F; uP = prim.f0; }
    function poe(ch, row, f, vol, ins) {
      var x = { fx: [] }, s = est[ch] || (est[ch] = {}), p = pos(f), k = p[0] + ':' + p[1];
      if (k !== s.k) { if (p[0] !== s.b || s.b == null) x.note = p[0] + 48; if (p[1] !== s.e) x.fx.push([0xE5, 128 + p[1]]); s.k = k; s.b = p[0]; s.e = p[1]; }
      if (row === 0) { x.ins = ins; }
      if (row === 1) x.fx.push([0xEA, 255]);
      if (vol != null && vol !== s.v) { x.vol = vol; s.v = vol; }
      if (x.note != null || x.ins != null || x.vol != null || x.fx.length) G[ch][row] = x;
    }
    for (r = 0; r <= Q.length; r++) {
      var q = Q[r] || { f0: 0, v: [0, 0, 0, 0], nv: 0 }; if (q.f0) { uF = q.F; uP = q.f0; }
      for (i = 0; i < 4; i++) poe(op + i, r, uF[i], q.v[i], 0);
      poe(csm, r, uP, null, 0);
      // ruido afinado pelo canal 3 do PSG (20 11)
      var z = est.no || (est.no = { v: -1 }), nx = { fx: [] }, usa1 = false;
      if (r === 0) { nx.fx.push([0x20, sn ? 0x11 : 0x01]); nx.ins = 1; if (!sn) nx.note = 108; }   // (SSG: so ruido, sem o tom)
      if ((q.nv && q.rp !== z.p) || r === 0) {
        z.p = q.rp || 8; if (!sn) { nx.fx.push([0x21, 31 - z.p]); usa1 = true; }
        else { var pn = pos(AL.r.fn(z.p)); nx.note = pn[0] + 24; if (pn[1] !== z.e) { nx.fx.push([0xE5, 128 + pn[1]]); z.e = pn[1]; } }
      }
      if (q.nv !== z.v) { nx.vol = q.nv; z.v = q.nv; } if (nx.note != null || nx.vol != null || usa1) G[NO][r] = nx;
    }
    if (o.fim !== false) { var u = G[0][Q.length] || (G[0][Q.length] = { fx: [] }); u.fx.push([0xFF, 0]); }
    // padroes
    var pats = [], ords = [], cols = [];
    for (c = 0; c < CH; c++) {
      var mx = 1, ja = {}, lst = []; G[c].forEach(function (x) { mx = Math.max(mx, x.fx.length); }); cols.push(mx); ords.push([]);
      for (i = 0; i < nOrd; i++) {
        var w = new Wr(), sk = 0;
        for (r = 0; r < PL; r++) {
          var x = G[c][i * PL + r]; if (!x) { sk++; continue; }
          while (sk > 0) { if (sk === 1) { w.c(0); sk = 0; } else { var kk = Math.min(sk, 128); w.c(128 | kk - 2); sk -= kk; } }
          var m = 0, em = 0; if (x.note != null) m |= 1; if (x.ins != null) m |= 2; if (x.vol != null) m |= 4; x.fx.forEach(function (e, k) { em |= 3 << k * 2; }); if (em) m |= 32;
          w.c(m); if (m & 32) w.c(em); if (m & 1) w.c(x.note); if (m & 2) w.c(x.ins); if (m & 4) w.c(x.vol); x.fx.forEach(function (e) { w.c(e[0]); w.c(e[1]); });
        }
        w.c(255); var key = w.a.join(); if (ja[key] == null) { ja[key] = lst.length; lst.push(w.a); pats.push({ ch: c, idx: ja[key], b: w.a }); } ords[c].push(ja[key]);
      }
    }
    if (nOrd > 256) throw new Error(tr('gravacao longa demais', 'recording too long'));
    var sys = AL.sys, w = new Wr(), k; w.tag('-Furnace module-'); w.s(228); w.s(0); w.i(32); w.i(0); w.i(0);
    var ib = w.bloco('INFO'); w.c(0); w.c(vel); w.c(vel); w.c(1); w.f(60); w.s(PL); w.s(nOrd); w.c(4); w.c(16); w.s(2); w.s(0); w.s(0); w.i(pats.length);
    for (k = 0; k < 32; k++) w.c(sys[k] || 0); for (k = 0; k < 32; k++) w.c(64); for (k = 0; k < 32; k++) w.c(0); var fp = w.a.length; for (k = 0; k < 32; k++) w.i(0);
    w.str(o.nome || tr('Voz CSM', 'CSM voice')); w.str(''); w.f(440); [0, 2, 2, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1].forEach(function (v) { w.c(v); });
    var ip = w.a.length; w.i(0); w.i(0); var pp = w.a.length; for (k = 0; k < pats.length; k++) w.i(0);
    for (c = 0; c < CH; c++) for (k = 0; k < nOrd; k++) w.c(ords[c][k]);
    for (c = 0; c < CH; c++) w.c(cols[c]);
    for (c = 0; c < CH; c++) w.c(3); for (c = 0; c < CH; c++) w.c(0); for (c = 0; c < CH; c++) w.str(nomes[c]); for (c = 0; c < CH; c++) w.str(cur[c]);
    w.str(tr('Voz gravada convertida para CSM (' + AL.nome + ') pelo Registro Gamer.\nO1 a O4: formantes (a boca). CSM: altura (a garganta). NO: sopro das consoantes.', 'Recorded voice converted to CSM (' + AL.nome + ') by Registro Gamer.\nO1 to O4: formants (mouth). CSM: pitch (throat). NO: consonant breath.'));
    w.f(1); [0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1, 4, 0, 0, 1, 1, 0, 0, 0, 0, 2, 0, 1, 0, 0, 0].forEach(function (v) { w.c(v); }); w.s(150); w.s(150);
    w.str(''); w.str(''); w.i(0); w.str(AL.sis); w.str(''); w.str(''); w.str(''); w.str(''); w.str('');
    (sn ? [1, 0.5] : [AL.vol]).forEach(function (v) { w.f(v); w.f(0); w.f(0); }); w.i(0); w.c(1); for (k = 0; k < 8; k++) w.c(0); w.c(1); for (k = 0; k < 16; k++) w.c(k ? 0 : vel); w.c(0); var ad = w.a.length; w.i(0); w.i(0); w.i(0); w.fim(ib);
    for (k = 0; k < 3; k++) { w.poe(ad + k * 4, w.a.length); var ab = w.bloco('ADIR'); w.i(0); w.fim(ab); }
    if (AL.flags) { w.poe(fp, w.a.length); var fb = w.bloco('FLAG'); w.str(AL.flags); w.fim(fb); }
    function ins(j, tipo, nome, fm) { w.poe(ip + j * 4, w.a.length); var b = w.bloco('INS2'), a, t = function (g, f) { w.tag(g); a = w.a.length; w.s(0); f(); var n = w.a.length - a - 2; w.a[a] = n & 255; w.a[a + 1] = n >> 8; }; w.s(228); w.s(tipo); t('NA', function () { w.str(nome); }); if (fm) t('FM', fm); w.tag('EN'); w.fim(b); }
    ins(0, 1, tr('Formante (CSM)', 'Formant (CSM)'), function () { w.c(0xF4); w.c(7 << 4); w.c(0); w.c(0x20); w.c(0); for (var j = 0; j < 4; j++) { w.c(3 << 4 | 1); w.c(0); w.c(3 << 6 | 31); w.c(0); w.c(2 << 5); w.c(R.rr); w.c(0); w.c(0); } });
    ins(1, sn ? 0 : 6, tr('Sopro', 'Breath'));
    pats.forEach(function (p, j) { w.poe(pp + j * 4, w.a.length); var b = w.bloco('PATN'); w.c(0); w.c(p.ch); w.s(p.idx); w.str(''); for (var z = 0; z < p.b.length; z++) w.a.push(p.b[z]); w.fim(b); });
    return Uint8Array.from(w.a);
  }
  root.RGVOZ = { alvos: ALVOS, analisa: analisa, previa: previa, fur: fur, reamostra: reamostra, decai: decai };
  // tira o silencio do comeco e do fim (deixa 60 ms)
  root.RGVOZ.apara = function (x, sr) {
    var W = Math.round(sr * 0.02), n = Math.floor(x.length / W), e = [], m = 0, i, k; for (i = 0; i < n; i++) { var s = 0; for (k = 0; k < W; k++) s += x[i * W + k] * x[i * W + k]; e.push(s); m = Math.max(m, s); }
    var a = 0, b = n - 1; while (a < b && e[a] < m * 3e-4) a++; while (b > a && e[b] < m * 3e-4) b--; return x.slice(Math.max(0, a - 3) * W, Math.min(x.length, (b + 4) * W));
  };
  // no Tracker roda separado da tela (Worker)
  if (typeof document === 'undefined' && typeof importScripts === 'function') root.onmessage = function (ev) {
    var d = ev.data; try {
      var R = analisa(root.RGVOZ.apara(d.x, d.sr), d.sr, d.o), v = previa(R, 32000), b = fur(R, d.o); root.postMessage({ id: d.id, previa: v, fur: b, seg: R.seg, linhas: R.q.length, voz: R.q.filter(function (q) { return q.f0; }).length }, [v.buffer, b.buffer]);
    } catch (e) { root.postMessage({ id: d.id, erro: String(e && e.message || e) }); }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.RGVOZ;
})(typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : this);
