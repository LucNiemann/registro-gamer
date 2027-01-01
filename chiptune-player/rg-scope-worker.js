/*
 * Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Licença GPL 3 com termos adicionais de crédito (seção 7): veja ADDITIONAL-TERMS.md no repositório.
 * GPL 3 license with additional attribution terms (section 7): see ADDITIONAL-TERMS.md in the repository.
 */
/* Registro Gamer — osciloscópio por canal (Worker)
 *
 * Roda separado do som principal, com o seu próprio motor (rg-motor.wasm). Abre a mesma música uma vez
 * para cada canal, com só aquele canal soando, e anda em passo com o player: para cada bloco que o player
 * renderiza (posição `at` em quadros desde o último ponto de partida `from`), aqui sai o mesmo bloco de
 * cada canal. Como os motores são determinísticos, o sinal de cada canal bate quadro a quadro com o som.
 *
 * Mensagens (player → worker):
 *   open  {id, cls, data, sub, sr}          abre a música (cls: vgm, gme, xmp, sid, fur)
 *   chunk {id, from, at, n, R}              renderiza n quadros a partir do quadro `at` contado de `from` (ms)
 *   close {}
 *   scan  {id, cls, data, sub, sr, ms}      outro Worker, só para descobrir quais canais tocam: renderiza a
 *                                           música até `ms` o mais rápido que der e avisa (vários avisos no caminho)
 * Respostas: opened {id, n} | chunk {id, R, n, dec, data: Float32Array(canais × n/dec)} | fail {id, msg}
 *            (chunk com pitch: true volta também pt: [nota, volume] de cada canal a cada 1024 quadros, ver alturas)
 *            scan {id, active: [bool por canal], ms (até onde já viu), done}
 */
'use strict';
var BASE = self.location.href.split('?')[0].replace(/[^\/]*$/, '');
var M = null, ready = null;
var cur = null;            // { id, cls, n, from, at, sub, data, sr }
var DEC = 2;               // o osciloscópio usa metade da taxa (22 kHz): sobra detalhe para a tela
var bufL = 0, bufR = 0, bufN = 0;

function motor() {
  if (ready) return ready;
  importScripts(BASE + 'rg-motor.js?v=5');
  ready = self.RGMotor({ locateFile: function (f) { return BASE + f + '?v=5'; }, print: function () {}, printErr: function () {} })
    .then(function (m) { M = m; return m; });
  return ready;
}
// projetos de tracker (.fur, .dmf, .ftm...): o motor do Furnace, que já entrega a onda de todos os canais numa passada só
var MF = null, prontoF = null;
function motorFur(v) {
  if (prontoF) return prontoF;
  importScripts(BASE + 'rg-furnace.js?v=' + v);
  prontoF = self.RGFUR({ print: function () {}, printErr: function () {}, locateFile: function (f) { return BASE + (f === 'furnace.wasm' ? 'rg-furnace.wasm' : f) + '?v=' + v; } })
    .then(function (m) { MF = m; return m; });
  return prontoF;
}
function motorDe(m) { if (m.msdk && !self.RGMSDK) importScripts(BASE + 'rg-msdk.js?v=' + m.msdkV); return m.cls === 'fur' ? motorFur(m.v) : motor(); }
function mem(u8) { var p = M._malloc(u8.length || 1); M.HEAPU8.set(u8, p); return p; }
function fechar() {
  if (!cur) return;
  if (cur.cls === 'fur') { cur = null; return; }
  if (!M) return;
  try {
    if (cur.cls === 'vgm') { M._rgm_vgm_scope_close(); M._rgm_vgm_close(); }
    else if (cur.cls === 'gme') M._rgm_gme_scope_close();
    else if (cur.cls === 'xmp') M._rgm_xmp_scope_close();
    else if (cur.cls === 'sid') { M._rgm_sid_scope_close(); M._rgm_sid_close(); }
  } catch (e) {}
  if (cur.mem) { try { M._free(cur.mem); } catch (e) {} }
  cur = null;
}
function abrir(m) {
  fechar();
  var c = { id: m.id, cls: m.cls, sub: m.sub || 0, data: m.data, sr: m.sr || 44100, from: 0, at: 0, n: 0, msdk: m.msdk || null };
  if (c.cls === 'fur') {
    if (!MF._rgf_init(c.sr)) throw new Error('Furnace não iniciou');
    var pf = MF._malloc(c.data.length), nf = MF._malloc(256);
    MF.HEAPU8.set(c.data, pf); MF.stringToUTF8(String(m.nome || 'x.fur').slice(-200), nf, 256);
    var ok = MF._rgf_load(pf, c.data.length, nf); MF._free(pf); MF._free(nf);
    if (!ok) throw new Error('projeto não abriu');
    if (c.sub > 0) MF._rgf_subsong(c.sub);
    c.n = MF._rgf_channels(); if (!c.n) throw new Error('sem canais');
    cur = c; pHist = []; return c.n;
  }
  var p = mem(c.data), n = 0;
  try {
    if (c.cls === 'vgm') {
      // a lista de canais vem do player normal deste motor (mesmos chips e mesma ordem do player principal)
      if (M._rgm_vgm_open(p, c.data.length, c.sr)) throw new Error('VGM não abriu');
      n = M._rgm_vgm_scope_open(p, c.data.length, c.sr);   // o player normal fica aberto: as cópias usam a lista de canais dele
      M._free(p); p = 0;
      if (c.msdk) { n -= RGMSDK.SOBRAM; c.nV = n; c.pcm = new RGMSDK.Pcm(RGMSDK.abrir(c.msdk), c.sr); n += c.pcm.vozes; }   // .msdk: mais os canais de PCM
    } else if (c.cls === 'gme') {
      n = M._rgm_gme_scope_open(p, c.data.length, c.sr, c.sub);
      M._free(p); p = 0;
    } else if (c.cls === 'xmp') {
      n = M._rgm_xmp_scope_open(p, c.data.length, c.sr, m.loops || 1);
      M._free(p); p = 0;
    } else if (c.cls === 'sid') {
      if (M._rgm_sid_open(p, c.data.length, c.sr, c.sub + 1)) throw new Error('SID não abriu');
      n = M._rgm_sid_scope_open(p, c.data.length, c.sr, c.sub + 1);
      M._rgm_sid_close();
      M._free(p); p = 0;
    }
  } catch (e) { if (p) M._free(p); throw e; }
  if (!n) throw new Error('sem canais');
  c.n = n;
  cur = c;
  pHist = [];
  return n;
}
// leva as cópias até o ponto `from` (ms) e depois `at` quadros adiante
function irPara(from, at) {
  var c = cur;
  if (c.from !== from || at < c.at) {
    if (c.cls === 'fur') MF._rgf_seek(Math.max(0, from));   // (o mesmo salto do player: cai no mesmo ponto)
    else if (c.cls === 'vgm') { M._rgm_vgm_scope_seek_ms(from); if (c.pcm) c.pcm.seek(from); }
    else if (c.cls === 'gme') M._rgm_gme_scope_seek_ms(Math.round(from));
    else if (c.cls === 'xmp') M._rgm_xmp_scope_seek_ms(Math.round(from));
    else if (c.cls === 'sid') {
      if (from > 0) M._rgm_sid_scope_skip(Math.round(from / 1000 * c.sr));
    }
    c.from = from; c.at = 0;
    alturasZera();
  }
  // quadros que o player já tocou sem a gente (osciloscópio ligado no meio da música): renderiza e descarta
  if (c.at < at) alturasZera();
  while (c.at < at) { var k = Math.min(8192, at - c.at); render(k); c.at += k; }
}
function render(n) {
  if (cur.cls === 'fur') MF._rgf_scope_render(n);
  else if (cur.cls === 'vgm') { M._rgm_vgm_scope_render(n); if (cur.pcm) juntaPcm(n); }
  else if (cur.cls === 'gme') M._rgm_gme_scope_render(n);
  else if (cur.cls === 'xmp') M._rgm_xmp_scope_render(n);
  else if (cur.cls === 'sid') M._rgm_sid_scope_render(n);
}
// .msdk: os canais do VGM e, depois deles, os de PCM, num bloco só
var jun = 0, junN = 0, junV = [];
function juntaPcm(n) {
  var t = cur.n * n; if (junN < t) { if (jun) M._free(jun); jun = M._malloc(t * 4); junN = t; }
  var o = M._rgm_vgm_scope_out() >> 2, d = new Float32Array(M.HEAPF32.buffer, jun, t); d.set(M.HEAPF32.subarray(o, o + cur.nV * n));
  var i, nz = cur.pcm.vozes; if (junV.length !== nz || junV[0].length < n) { junV = []; for (i = 0; i < nz; i++) junV.push(new Float32Array(n)); }
  cur.pcm.render(null, null, n, junV); for (i = 0; i < nz; i++) d.set(junV[i].subarray(0, n), (cur.nV + i) * n);
}
function heap() { return (cur.cls === 'fur' ? MF : M).HEAPF32.buffer; }
function saida() {
  if (cur.cls === 'fur') return MF._rgf_scope_out();
  if (cur.cls === 'vgm') return cur.pcm ? jun : M._rgm_vgm_scope_out();
  if (cur.cls === 'gme') return M._rgm_gme_scope_out();
  if (cur.cls === 'xmp') return M._rgm_xmp_scope_out();
  return M._rgm_sid_scope_out();
}
// ── alturas (notas) de cada canal, para o piano em pé ──
// Cada canal é uma voz só (um canal de FM, de PSG, de sample...), então dá para achar a nota com a
// autocorrelação normalizada (NSDF, o método de McLeod), calculada com FFT. O sinal desce para metade da taxa
// (~22 kHz: as notas agudas do NES e do PSG ainda ficam limpas), e a cada 1024 quadros (~23 ms) olha a janela
// dos últimos ~46 ms. A nota vale para o meio da janela, que cai no começo do último bloco (ph0 = 0).
var PD = 2, PW = 1024, PHOP = 512;              // redução da taxa, janela e passo (na taxa reduzida)
// medidor de altura para janelas de W amostras (FFT de 2W pontos)
function medidor(W) {
  var F = 2 * W, re = new Float64Array(F), im = new Float64Array(F), ns = new Float64Array(W), rev = new Uint32Array(F);
  var cs = new Float64Array(F / 2), sn = new Float64Array(F / 2), bits = Math.round(Math.log(F) / Math.LN2), i, k;
  for (i = 0; i < F; i++) { var r = 0; for (var b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  for (k = 0; k < F / 2; k++) { cs[k] = Math.cos(2 * Math.PI * k / F); sn[k] = -Math.sin(2 * Math.PI * k / F); }
  function fft() {
    var i, j, t;
    for (i = 0; i < F; i++) { j = rev[i]; if (j > i) { t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (var size = 2; size <= F; size <<= 1) {
      var half = size >> 1, step = F / size;
      for (i = 0; i < F; i += size) for (j = 0; j < half; j++) {
        var a = i + j, b = a + half, wr = cs[j * step], wi = sn[j * step];
        var xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
      }
    }
  }
  // nota MIDI (com fração) de x[ini .. ini+W) na taxa sr, entre fMin e fMax Hz; -1 se não tem nota clara
  // (ruído, bateria, silêncio). out[o+1] recebe o volume (RMS).
  return function (x, ini, sr, out, o, fMin, fMax, passo) {
    var i, m = 0, e = 0;
    passo = passo || 1;
    for (i = 0; i < W; i++) m += x[ini + i * passo];
    m /= W;
    for (i = 0; i < W; i++) { var v = x[ini + i * passo] - m; re[i] = v; im[i] = 0; e += v * v; }
    var rms = Math.sqrt(e / W);
    out[o + 1] = rms;
    if (rms < 0.002) { out[o] = -1; return; }
    for (i = W; i < F; i++) { re[i] = 0; im[i] = 0; }
    fft();
    for (i = 0; i < F; i++) { re[i] = re[i] * re[i] + im[i] * im[i]; im[i] = 0; }
    fft();                                 // autocorrelação vezes F (a normalização abaixo cancela o F)
    // NSDF: 2 r(t) / m(t), com m(t) = soma dos quadrados das duas partes que se sobrepõem
    var mt = 2 * e * F, a, b2;
    ns[0] = 1;
    for (i = 1; i < W; i++) {
      a = x[ini + (i - 1) * passo] - m; b2 = x[ini + (W - i) * passo] - m;
      mt -= (a * a + b2 * b2) * F;
      ns[i] = mt > 1e-12 ? 2 * re[i] / mt : 0;
    }
    var maxLag = Math.min(W - 2, Math.floor(sr / fMin)), minLag = Math.max(2, Math.floor(sr / fMax));
    // o pico mais alto de cada trecho positivo, depois do primeiro cruzamento para baixo
    var picos = [], melhor = 0, pk, pv;
    i = 1; while (i < maxLag && ns[i] > 0) i++;
    while (i < maxLag) {
      while (i < maxLag && ns[i] <= 0) i++;
      pk = -1; pv = 0;
      while (i < maxLag && ns[i] > 0) { if (ns[i] > pv) { pv = ns[i]; pk = i; } i++; }
      if (pk > 0) { picos.push(pk); if (pv > melhor) melhor = pv; }
    }
    if (!picos.length || melhor < 0.6) { out[o] = -1; return; }
    var lag = -1;
    for (var q = 0; q < picos.length; q++) if (ns[picos[q]] >= melhor * 0.9) { lag = picos[q]; break; }
    if (lag < minLag) { out[o] = -1; return; }
    var y0 = ns[lag - 1], y1 = ns[lag], y2 = ns[lag + 1], d = y0 - 2 * y1 + y2, f = lag;
    if (d < 0) f = lag + 0.5 * (y0 - y2) / d;
    out[o] = 69 + 12 * Math.log(sr / f / 440) / Math.LN2;
  };
}
var pMed = null, pAgudo = null, pHist = [], pTmp = null, pAux = new Float32Array(2);
// janela longa na taxa reduzida acerta do grave ao médio; nota acima de ~600 Hz é conferida na taxa cheia
// com uma janela curta (os agudos de onda quadrada se confundem com a oitava de baixo na taxa reduzida)
function altura(x, ini, sr4, out, o, full, fIni, sr) {
  pMed(x, ini, sr4, out, o, 30, 4500);
  if (full && (out[o] < 0 || out[o] > 74)) {
    pAgudo(full, fIni, sr, pAux, 0, 500, 9000);
    if (pAux[0] > 76 && (out[o] < 0 ? pAux[1] > 0.002 : true)) out[o] = pAux[0];
  }
}
function fftPrep() { if (!pMed) { pMed = medidor(PW); pAgudo = medidor(512); } }
function alturasDoBloco(src, nCh, n, g) {   // src: n quadros de cada canal, na taxa cheia
  fftPrep();
  var nd = Math.floor(n / PD), k = Math.floor(nd / PHOP), sr4 = cur.sr / PD, out = new Float32Array(nCh * k * 2);
  if (!pTmp || pTmp.length < PW + nd) pTmp = new Float32Array(PW + nd);
  for (var c = 0; c < nCh; c++) {
    var h = pHist[c]; if (!h) h = pHist[c] = new Float32Array(PW);
    pTmp.set(h, 0);
    var s = c * n;
    for (var i = 0; i < nd; i++) { var j = s + i * 2; pTmp[PW + i] = (src[j] + src[j + 1]) * 0.5 * g; }
    for (var hp = 0; hp < k; hp++) altura(pTmp, (hp + 1) * PHOP + (nd - k * PHOP), sr4, out, (c * k + hp) * 2, src, s + (hp + 1) * PHOP * PD - 512, cur.sr);
    h.set(pTmp.subarray(nd, nd + PW));
  }
  return { pt: out, k: k };
}
function alturasZera() { pHist.forEach(function (h) { h.fill(0); }); }

// ganho de cada formato (o mesmo do player principal: MOTOR_GANHO)
var GANHO = { vgm: 1, gme: 0.5, xmp: 0.5, sid: 1 };

self.onmessage = function (e) {
  var m = e.data;
  if (m.t === 'open') {
    motorDe(m).then(function () {
      var n = abrir(m);
      self.postMessage({ t: 'opened', id: m.id, n: n });
    }).catch(function (err) { cur = null; self.postMessage({ t: 'fail', id: m.id, msg: String(err && err.message || err) }); });
    return;
  }
  if (m.t === 'close') { fechar(); return; }
  if (m.t === 'warm') { motor(); return; }   // só carrega o motor (o próximo 'open' sai na hora)
  if (m.t === 'scan') {
    motorDe(m).then(function () {
      var n = abrir(m), id = m.id, alvo = Math.max(1, m.ms || 180000) / 1000 * cur.sr, feito = 0, CH = 8192;
      var ativo = [], g = GANHO[cur.cls] || 1;
      for (var c = 0; c < n; c++) ativo.push(false);
      // em fatias de ~60 ms, para um 'close' (troca de música) poder chegar no meio
      (function fatia() {
        if (!cur || cur.id !== id) return;
        var t0 = Date.now();
        try {
          while (feito < alvo && Date.now() - t0 < 60) {
            render(CH); feito += CH;
            var src = new Float32Array(heap(), saida(), n * CH);
            for (var c = 0; c < n; c++) {
              if (ativo[c]) continue;
              for (var i = c * CH, e = i + CH; i < e; i += 3) { var v = src[i] * g; if (v > 0.002 || v < -0.002) { ativo[c] = true; break; } }
            }
          }
        } catch (err) { self.postMessage({ t: 'scan', id: id, active: ativo, ms: feito / cur.sr * 1000, done: true, erro: true }); fechar(); return; }
        var fim = feito >= alvo || ativo.every(Boolean);
        self.postMessage({ t: 'scan', id: id, active: ativo.slice(), ms: feito / cur.sr * 1000, done: fim });
        if (fim) fechar(); else setTimeout(fatia, 0);
      })();
    }).catch(function (err) { self.postMessage({ t: 'scan', id: m.id, active: null, done: true, erro: true }); });
    return;
  }
  if (m.t === 'chunk') {
    if (!cur || cur.id !== m.id) return;
    try {
      irPara(m.from, m.at);
      render(m.n); cur.at += m.n;
      var src = new Float32Array(heap(), saida(), cur.n * m.n);
      var dn = Math.floor(m.n / DEC), out = new Float32Array(cur.n * dn), g = GANHO[cur.cls] || 1;
      for (var c = 0; c < cur.n; c++) {
        var o = c * dn, s = c * m.n;
        for (var i = 0; i < dn; i++) out[o + i] = (src[s + i * DEC] + src[s + i * DEC + 1]) * 0.5 * g;
      }
      var resp = { t: 'chunk', id: m.id, R: m.R, gen: m.gen, n: dn, data: out }, tr = [out.buffer];
      if (m.pitch) { var al = alturasDoBloco(src, cur.n, m.n, g); resp.pt = al.pt; resp.pk = al.k; resp.ph0 = 0; tr.push(al.pt.buffer); }
      self.postMessage(resp, tr);
    } catch (err) { self.postMessage({ t: 'fail', id: m.id, msg: String(err && err.message || err) }); fechar(); }
  }
};
