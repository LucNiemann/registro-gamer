// Registro Gamer — importação: o que cada voz da Paula tocou (usado por rgy.cpp e uade/rgu.cpp)
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
PaulaRip PR;
namespace { struct Voz { int ev = -1; const int8_t* d = nullptr; std::vector<int8_t> am; int laco = -1, fim = 0; bool resolvida = false, liga = false; std::vector<int8_t> fl; const int8_t* fd = nullptr; const int8_t* dl = nullptr; double hz = 0, vol = -1; }; Voz VZ[32]; std::map<std::string, int> JA; std::vector<std::pair<std::vector<int8_t>, std::pair<int, int>>> TD; }
void PaulaRip::comeca() { log.clear(); bloco.clear(); tab.clear(); JA.clear(); TD.clear(); for (auto& v : VZ) v = Voz(); t = 0; ativo = true; chipPcm = 0; }
static void fecha(Voz& v) {   // a amostra da nota só se conhece quando a fila diz onde é o laço
  if (v.ev < 0) return; std::string k((const char*)v.am.data(), v.am.size()); k += "|" + std::to_string(v.laco) + "|" + std::to_string(v.fim);
  auto it = JA.find(k); int id;
  if (it != JA.end()) id = it->second;
  else if (TD.size() >= 250) {   // o Tracker guarda até 256 amostras: passou disso, vale a mais parecida das que já existem
    double melhor = 1e30; id = 0; size_t n = v.am.size();
    for (size_t i = 0; i < TD.size(); i++) { auto& q = TD[i]; double e = 0; size_t m = std::min(n, q.first.size()); if (!m) continue; for (size_t j = 0; j < m; j++) { int x = v.am[j] - q.first[j]; e += x * x; }
      e = e / m + 4000.0 * std::fabs(std::log((double)n / q.first.size())) + ((v.laco < 0) != (q.second.first < 0) ? 1e5 : 0); if (e < melhor) { melhor = e; id = (int)i; } }
    JA[k] = id;
  }
  else { id = (int)TD.size(); JA[k] = id; TD.push_back({ v.am, { v.laco, v.fim } }); PR.tab.insert(PR.tab.end(), { (double)PR.bloco.size(), (double)v.am.size(), (double)v.laco, (double)v.fim }); PR.bloco.insert(PR.bloco.end(), v.am.begin(), v.am.end()); }
  PR.log[v.ev * 4 + 3] = id; v.ev = -1;
}
void PaulaRip::termina() { for (auto& v : VZ) fecha(v); ativo = false; }
static void grava(int c, int v, double x) { PR.log.insert(PR.log.end(), { PR.t, (double)c, (double)v, x }); }
void PaulaRip::reg(int cod, int a, int d) { if (log.size() < 24000000) log.insert(log.end(), { t, (double)cod, (double)a, (double)d }); }
void PaulaRip::pan(int v, int p) { grava(99, v, p); }
static bool mudo(const int8_t* d, unsigned n) { for (unsigned i = 0; i < n; i++) if (d[i]) return false; return true; }
void PaulaRip::toca(int v, const int8_t* d, unsigned n, bool repete) {
  if (v < 0 || v > 31 || !d || !n) return; Voz& z = VZ[v]; fecha(z); if (log.size() > 8000000) return;
  z.ev = (int)(log.size() / 4); grava(97, v, 0); z.d = d; z.am.assign(d, d + n); z.laco = repete ? 0 : -1; z.fim = repete ? (int)n : 0; z.resolvida = false; z.liga = true; z.fl.clear(); z.fd = nullptr; z.dl = repete ? d : nullptr;
}
void PaulaRip::fila(int v, const int8_t* d, unsigned n) {
  if (v < 0 || v > 31 || !d || !n) return; Voz& z = VZ[v]; if (!z.liga) { toca(v, d, n, true); return; }
  if (z.ev >= 0 && !z.resolvida) {
    int64_t o = (int64_t)(intptr_t)d - (int64_t)(intptr_t)z.d;   // (no Windows long tem 32 bits)
    if (n <= 4 || mudo(d, n)) { z.laco = -1; z.fim = 0; z.resolvida = true; z.fl.clear(); z.fd = d; return; }     // laço vazio: a nota acaba sozinha
    if (o >= 0 && o < (int64_t)z.am.size() + 2) {
      size_t f = (size_t)o + n; if (f > z.am.size()) { size_t a = z.am.size(); z.am.resize(f); memcpy(z.am.data() + a, z.d + a, f - a); }
      z.laco = (int)o; z.fim = (int)f; z.am.resize(f); z.resolvida = true; z.fl.clear(); z.fd = d; z.dl = d; return;
    }
    z.resolvida = true;
  }
  if (d == z.fd && n == z.fl.size() && !memcmp(d, z.fl.data(), n)) return;
  if (d == z.fd && z.fl.empty()) return;
  z.fl.assign(d, d + n); z.fd = d;
}
void PaulaRip::troca(int v) {
  if (v < 0 || v > 31) return; Voz& z = VZ[v]; if (z.fl.empty()) return;
  if (z.fl.size() <= 4 || mudo(z.fl.data(), z.fl.size())) { if (z.ev >= 0 && z.laco == 0 && z.fim == (int)z.am.size()) { z.laco = -1; z.fim = 0; } z.fl.clear(); return; }
  if (z.am == z.fl && z.laco == 0) { z.fl.clear(); return; }
  // o laço que só anda um pouco dentro da mesma amostra grande (varreduras do TFMX) não é nota nova
  { int64_t a = (int64_t)(intptr_t)z.fd - (int64_t)(intptr_t)z.dl, n = (int64_t)z.fl.size(); if (z.dl && n > 512 && (a < 0 ? -a : a) * 2 < n) { z.fl.clear(); return; } }
  if (JA.size() > 240 && z.fl.size() <= 512) { z.fl.clear(); return; }   // o Tracker guarda até 256 amostras
  if (z.ev >= 0 && z.laco == 0 && z.fim == (int)z.am.size()) { z.laco = -1; z.fim = 0; }   // a anterior tocou uma vez só
  std::vector<int8_t> x = z.fl; const int8_t* fd = z.fd; toca(v, x.data(), (unsigned)x.size(), true); z.resolvida = true; z.d = fd; z.fd = fd; z.dl = fd; z.fl.clear();
}
void PaulaRip::olha() {
  for (int v = 0; v < 32; v++) {
    Voz& z = VZ[v]; int n = z.fim - z.laco; if (!z.liga || !z.dl || z.laco < 0 || n < 4 || n > 512 || !z.fl.empty()) continue;
    if (!memcmp(z.am.data() + z.laco, z.dl, (size_t)n) || JA.size() > 240 || mudo(z.dl, (unsigned)n)) continue;
    const int8_t* d = z.dl; toca(v, d, (unsigned)n, true); z.resolvida = true; z.fd = d; z.dl = d;
  }
}
void PaulaRip::cala(int v) { if (v < 0 || v > 31 || !VZ[v].liga) return; grava(98, v, 0); VZ[v].liga = false; }
void PaulaRip::taxa(int v, double hz) { if (v < 0 || v > 31 || hz <= 0 || fabs(hz - VZ[v].hz) < hz * 1e-5) return; VZ[v].hz = hz; grava(95, v, floor(hz * 256 + .5)); }
void PaulaRip::volume(int v, double x) { if (v < 0 || v > 31) return; x = x < 0 ? 0 : x > 1 ? 1 : x; if (x == VZ[v].vol) return; VZ[v].vol = x; grava(96, v, floor(x * 65535 + .5)); }

