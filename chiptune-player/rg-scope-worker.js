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
 *   open  {id, cls, data, sub, sr}          abre a música (cls: vgm, gme, xmp, sid)
 *   chunk {id, from, at, n, R}              renderiza n quadros a partir do quadro `at` contado de `from` (ms)
 *   close {}
 *   scan  {id, cls, data, sub, sr, ms}      outro Worker, só para descobrir quais canais tocam: renderiza a
 *                                           música até `ms` o mais rápido que der e avisa (vários avisos no caminho)
 * Respostas: opened {id, n} | chunk {id, R, n, dec, data: Float32Array(canais × n/dec)} | fail {id, msg}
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
  importScripts(BASE + 'rg-motor.js?v=2');
  ready = self.RGMotor({ locateFile: function (f) { return BASE + f + '?v=2'; }, print: function () {}, printErr: function () {} })
    .then(function (m) { M = m; return m; });
  return ready;
}
function mem(u8) { var p = M._malloc(u8.length || 1); M.HEAPU8.set(u8, p); return p; }
function fechar() {
  if (!cur || !M) return;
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
  var c = { id: m.id, cls: m.cls, sub: m.sub || 0, data: m.data, sr: m.sr || 44100, from: 0, at: 0, n: 0 };
  var p = mem(c.data), n = 0;
  try {
    if (c.cls === 'vgm') {
      // a lista de canais vem do player normal deste motor (mesmos chips e mesma ordem do player principal)
      if (M._rgm_vgm_open(p, c.data.length, c.sr)) throw new Error('VGM não abriu');
      n = M._rgm_vgm_scope_open(p, c.data.length, c.sr);   // o player normal fica aberto: as cópias usam a lista de canais dele
      M._free(p); p = 0;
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
  return n;
}
// leva as cópias até o ponto `from` (ms) e depois `at` quadros adiante
function irPara(from, at) {
  var c = cur;
  if (c.from !== from || at < c.at) {
    if (c.cls === 'vgm') M._rgm_vgm_scope_seek_ms(from);
    else if (c.cls === 'gme') M._rgm_gme_scope_seek_ms(Math.round(from));
    else if (c.cls === 'xmp') M._rgm_xmp_scope_seek_ms(Math.round(from));
    else if (c.cls === 'sid') {
      if (from > 0) M._rgm_sid_scope_skip(Math.round(from / 1000 * c.sr));
    }
    c.from = from; c.at = 0;
  }
  // quadros que o player já tocou sem a gente (osciloscópio ligado no meio da música): renderiza e descarta
  while (c.at < at) { var k = Math.min(8192, at - c.at); render(k); c.at += k; }
}
function render(n) {
  if (cur.cls === 'vgm') M._rgm_vgm_scope_render(n);
  else if (cur.cls === 'gme') M._rgm_gme_scope_render(n);
  else if (cur.cls === 'xmp') M._rgm_xmp_scope_render(n);
  else if (cur.cls === 'sid') M._rgm_sid_scope_render(n);
}
function saida() {
  if (cur.cls === 'vgm') return M._rgm_vgm_scope_out();
  if (cur.cls === 'gme') return M._rgm_gme_scope_out();
  if (cur.cls === 'xmp') return M._rgm_xmp_scope_out();
  return M._rgm_sid_scope_out();
}
// ganho de cada formato (o mesmo do player principal: MOTOR_GANHO)
var GANHO = { vgm: 1, gme: 0.5, xmp: 0.5, sid: 1 };

self.onmessage = function (e) {
  var m = e.data;
  if (m.t === 'open') {
    motor().then(function () {
      var n = abrir(m);
      self.postMessage({ t: 'opened', id: m.id, n: n });
    }).catch(function (err) { cur = null; self.postMessage({ t: 'fail', id: m.id, msg: String(err && err.message || err) }); });
    return;
  }
  if (m.t === 'close') { fechar(); return; }
  if (m.t === 'warm') { motor(); return; }   // só carrega o motor (o próximo 'open' sai na hora)
  if (m.t === 'scan') {
    motor().then(function () {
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
            var src = new Float32Array(M.HEAPF32.buffer, saida(), n * CH);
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
      var src = new Float32Array(M.HEAPF32.buffer, saida(), cur.n * m.n);
      var dn = Math.floor(m.n / DEC), out = new Float32Array(cur.n * dn), g = GANHO[cur.cls] || 1;
      for (var c = 0; c < cur.n; c++) {
        var o = c * dn, s = c * m.n;
        for (var i = 0; i < dn; i++) out[o + i] = (src[s + i * DEC] + src[s + i * DEC + 1]) * 0.5 * g;
      }
      self.postMessage({ t: 'chunk', id: m.id, R: m.R, gen: m.gen, n: dn, data: out }, [out.buffer]);
    } catch (err) { self.postMessage({ t: 'fail', id: m.id, msg: String(err && err.message || err) }); fechar(); }
  }
};
