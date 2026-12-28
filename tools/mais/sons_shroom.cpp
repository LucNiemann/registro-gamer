// Registro Gamer — rg-mais.wasm: os 15 instrumentos do editor de música do Mario Paint, feitos por síntese aqui (nada é tirado do
// jogo). São parecidos no papel de cada um (sino, bumbo, latido, metais, guitarra, baixo...), não iguais. Saem no formato que o
// tocador do bbmp lê (shroom-notes.bin): uma gravação por instrumento e nota, a 32000 Hz.
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include <cmath>
#include <cstdint>
#include <cstring>
#include <functional>
#include <vector>
static const double R = 32000, P2 = 6.283185307179586;
static double serra(double f, double t, int n, std::function<double(int)> a) { double s = 0; for (int k = 1; k <= n && f * k < 14000; k++) s += a(k) * sin(P2 * f * k * t); return s; }
std::vector<uint8_t> sons_shroom() {
  static const int SEMI[13] = { -1, 0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19 };   // si, dó, ré... sol
  std::vector<int16_t> pcm; std::vector<uint32_t> tab; uint32_t sem = 1; double rb = 0;
  auto ruido = [&] { sem = sem * 1103515245u + 12345u; return ((sem >> 16) & 0x7FFF) / 16384.0 - 1; };
  for (int i = 0; i < 15; i++) for (int p = 0; p < 13; p++) {
    double f = 261.6256 * pow(2, SEMI[p] / 12.0), x = pow(2, SEMI[p] / 12.0), dur = 0.9, g = 0.5, fase = 0, lp = 0, lp2 = 0;
    static const double DUR[15] = { .7, .3, .28, 1.6, .9, .6, .22, .55, .35, .7, .7, 1.1, .12, .8, 1.3 }; dur = DUR[i]; int n = (int)(dur * R); tab.push_back((uint32_t)pcm.size()); tab.push_back((uint32_t)n);
    for (int k = 0; k < n; k++) {
      double t = k / R, s = 0, e = 1; auto env = [&](double a, double q) { return std::min(1.0, t / a) * exp(-t * q); }; auto anda = [&](double hz) { fase += hz / R; fase -= floor(fase); return fase; };
      switch (i) {
        case 0: e = env(.002, 6); s = sin(P2 * f * t) + .45 * sin(P2 * f * 4 * t) * exp(-t * 18) + .2 * sin(P2 * f * 9.2 * t) * exp(-t * 40); break;                                    // Mario: marimba
        case 1: e = env(.001, 14); s = 1.6 * sin(P2 * anda(55 * x + 130 * x * exp(-t * 38))) + .3 * ruido() * exp(-t * 160); break;                                                       // cogumelo: bumbo
        case 2: e = env(.004, 7); { double q = anda(f * 1.5 * (1 + 1.1 * std::min(1.0, t / .13))); s = 1.1 * sin(P2 * q) + .5 * sin(P2 * 2 * q) + .25 * sin(P2 * 3 * q); } break;          // Yoshi: subida
        case 3: e = env(.002, 2.6); s = .8 * sin(P2 * f * 2 * t) + .5 * sin(P2 * f * 5.52 * t) * exp(-t * 5) + .25 * sin(P2 * f * 8.93 * t) * exp(-t * 12); break;                        // estrela: sininho
        case 4: e = env(.03, 1.6); s = .75 * serra(f * (1 + .004 * sin(P2 * 5.5 * t)), t, 14, [&](int h) { return 1.0 / h * std::min(1.0, exp(-(h - 1) * .25 / std::min(1.0, .2 + t * 14))); }); break;   // flor: metais
        case 5: e = env(.001, 3); s = .7 * serra(f, t, 40, [](int h) { return sin(h * 3.14159265 * .25) / h * 1.3; }); break;                                                             // Game Boy: onda de pulso
        case 6: e = env(.004, 15); { double q = anda(330 * x * (1 + .5 * sin(3.1416 * std::min(1.0, t / .12)))); s = 1.2 * tanh(2.4 * sin(P2 * q + 1.6 * sin(P2 * q * 2))) + .3 * ruido(); } break;   // cachorro
        case 7: { double u = t / dur; e = sin(3.1416 * std::min(1.0, u)) * .9; double q = anda(f * 1.6 * (1 + .35 * sin(3.1416 * u))); double w = .3 + 1.6 * sin(3.1416 * u); s = sin(P2 * q + w * sin(P2 * 2 * q)) + .3 * sin(P2 * 3 * q); } break;   // gato
        case 8: { double u = t / dur; e = sin(3.1416 * std::min(1.0, u)); double q = anda(150 * x * (1 + .25 * sin(6.283 * u))); s = 1.1 * (q * 2 - 1) * (.6 + .4 * sin(P2 * 38 * t)) + .25 * ruido(); lp += .22 * (s - lp); s = 1.5 * lp; } break;   // porco
        case 9: e = env(.002, 5); s = .4 * (serra(f / 2, t, 16, [](int h) { return 1.0 / h; }) + serra(f * 1.003, t, 12, [](int h) { return 1.0 / h; }) + serra(f * 1.996, t, 8, [](int h) { return .8 / h; })) + .5 * ruido() * exp(-t * 45); break;   // cisne: orquestra
        case 10: e = std::min(1.0, t / .05) * std::min(1.0, (dur - t) / .25); s = .9 * serra(f, t, 16, [&](int h) { double z = f * h; return (exp(-pow((z - 800) / 260, 2)) + .6 * exp(-pow((z - 1200) / 300, 2)) + .25 * exp(-pow((z - 2700) / 500, 2)) + .25 / h); }); break;   // rosto: "aah"
        case 11: e = env(.002, 1.7); s = .75 * tanh(3 * serra(f / 2, t, 10, [&](int h) { return exp(-t * h * .7) / h; })); lp += .55 * (s - lp); s = lp; break;                             // avião: guitarra com distorção
        case 12: e = env(.0005, 45); { double r = ruido(); s = 1.1 * (r - rb); rb = r; } break;                                                                                              // barco: chimbau
        case 13: e = env(.003, 3.2); s = 1.1 * serra(f / 4, t, 18, [&](int h) { return exp(-t * h * 1.1) * sin(h * .9) / h * 1.4; }); break;                                              // carro: baixo
        case 14: e = env(.004, 2.4); s = .8 * serra(f, t, 10, [&](int h) { return exp(-t * h * 1.6) / (h * h) * 1.2; }) + .2 * sin(P2 * f * 2.003 * t) * exp(-t * 4); break;                    // coração: harpa
      }
      lp2 = s * e * g * std::min(1.0, (dur - t) / .012); int v = (int)(lp2 * 20000); pcm.push_back((int16_t)std::max(-32000, std::min(32000, v))); } }
  std::vector<uint8_t> o; auto w = [&](uint32_t v) { for (int b = 0; b < 4; b++) o.push_back((uint8_t)(v >> (8 * b))); }; for (char c : { 'S', 'H', 'R', 'O', 'N', 'O', 'T', 'E' }) o.push_back((uint8_t)c); w(1); w(32000); w(15 * 13); for (uint32_t v : tab) w(v);
  size_t a = o.size(); o.resize(a + pcm.size() * 2); memcpy(&o[a], pcm.data(), pcm.size() * 2); return o; }
