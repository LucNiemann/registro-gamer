// Registro Gamer — SunVox no player: a biblioteca do SunVox com as mesmas funções dos outros motores (rgx_*)
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
var RGSUNVOX = function (opts) {
  return SunVoxLib(opts || {}).then(function (S) {
    var taxa = 0, aberto = false, quadros = 0, linhas = 0, nome = '', erro = '', aux = 0, inf = 0;
    var enc = new TextEncoder();
    function texto(s) { var b = enc.encode(s); if (aux) S._free(aux); aux = S._malloc(b.length + 1); S.HEAPU8.set(b, aux); S.HEAPU8[aux + b.length] = 0; return aux; }
    var M = {
      _malloc: function (n) { return S._malloc(n); }, _free: function (p) { S._free(p); }, UTF8ToString: function (p) { return S.UTF8ToString(p); },
      lengthBytesUTF8: function (s) { return enc.encode(s).length; }, stringToUTF8: function (s, p, n) { var b = enc.encode(s).subarray(0, n - 1); S.HEAPU8.set(b, p); S.HEAPU8[p + b.length] = 0; },
      _rgx_clear_files: function () {}, _rgx_add_file: function () {}, _rgx_tracks: function () { return 1; }, _rgx_track: function () { return 0; }, _rgx_voices: function () { return 0; }, _rgx_voice_name: function () { return texto(''); },
      _rgx_mute: function () {}, _rgx_gain: function () {}, _rgx_ended: function () { return 0; },
      _rgx_open: function (nm, p, n, rate) {
        if (taxa !== rate) { if (taxa) { S._sv_close_slot(0); S._sv_deinit(); } taxa = 0; if (S._sv_init(0, rate, 2, 1 | 2 | 4 | 16) < 0) { erro = 'o SunVox não iniciou'; return -1; } taxa = rate; S._sv_open_slot(0); }
        S._sv_stop(0); aberto = false; if (S._sv_load_from_memory(0, p, n)) { erro = 'arquivo inválido'; return -1; }
        quadros = S._sv_get_song_length_frames(0) >>> 0; linhas = S._sv_get_song_length_lines(0) >>> 0; nome = S.UTF8ToString(S._sv_get_song_name(0)); S._sv_volume(0, 256); S._sv_set_autostop(0, 0); aberto = true; return M._rgx_set_track(0);
      },
      _rgx_close: function () { if (aberto) S._sv_stop(0); aberto = false; },
      _rgx_set_track: function () { S._sv_stop(0); S._sv_stop(0); S._sv_play_from_beginning(0); return 0; },
      _rgx_render: function (p, n) { S._sv_audio_callback(p, n, 0, S._sv_get_ticks()); },
      _rgx_info: function () { if (!inf) { inf = S._malloc(40); inf = (inf + 7) & ~7; } var d = quadros ? quadros * 1000 / taxa : -1; M.HEAPF64.set([d, 0, d, d > 0 ? 1 : 0], inf >> 3); return inf; },
      _rgx_str: function (k) { return texto(k === 0 ? nome : k === 2 ? 'SunVox' : k === 3 ? 'SunVox' : k === 4 ? erro : ''); },
      _rgx_seek: function (ms) {   // a linha que toca naquele instante
        var alvo = ms * taxa / 1000, p = S._malloc(linhas * 4 + 4), l = 0; S._sv_get_time_map(0, 0, linhas, p, 1);
        var t = new Uint32Array(S.HEAPU8.buffer, p, linhas); while (l + 1 < linhas && t[l + 1] <= alvo) l++; S._free(p);
        S._sv_stop(0); S._sv_stop(0); S._sv_rewind(0, l); S._sv_play(0);
      }
    };
    ['HEAPU8', 'HEAP16', 'HEAPF32'].forEach(function (h) { Object.defineProperty(M, h, { get: function () { return S[h]; } }); });
    Object.defineProperty(M, 'HEAPF64', { get: function () { return new Float64Array(S.HEAPU8.buffer); } });
    return M;
  });
};
if (typeof module === 'object' && module.exports) module.exports = RGSUNVOX;
