// Registro Gamer — rg-zx.wasm: Vortex Tracker II em texto (.vt2) → os módulos lidos pelo ZXTune
// Os .vt2 do Vortex Tracker 2.5 em diante têm coisas que o leitor do ZXTune recusa: o texto é reescrito do jeito antigo antes
// (como faz o bbmp, de Tobias Karlsson, GPL 3 ou posterior: csrc/ay/vt2/main.cpp).
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#define CreateFactory CreateFactoryVt2
#include "module/players/aym/protracker3.cpp"
#undef CreateFactory
#include "rgzx_vt2.h"
#include <cmath>
#include "binary/container_factories.h"
static std::string utf8(const std::string& s) {   // o que não é UTF-8 é lido como Windows-1251
  bool u = true; for (size_t i = 0; i < s.size() && u;) { unsigned char c = s[i]; int k = c < 0x80 ? 0 : (c >> 5) == 6 ? 1 : (c >> 4) == 14 ? 2 : (c >> 3) == 30 ? 3 : -1; if (k < 0 || i + (size_t)k >= s.size()) { u = false; break; } for (int j = 1; j <= k; j++) if (((unsigned char)s[i + (size_t)j] >> 6) != 2) u = false; i += (size_t)k + 1; }
  if (u) return s; std::string o; for (unsigned char c : s) { unsigned x = c < 0x80 ? c : c >= 0xC0 ? 0x410 + (c - 0xC0) : c == 0xA8 ? 0x401 : c == 0xB8 ? 0x451 : '?'; if (x < 0x80) o += (char)x; else { o += (char)(0xC0 | x >> 6); o += (char)(0x80 | (x & 63)); } } return o; }
static bool com(const std::string& s, const char* p) { return !s.compare(0, strlen(p), p); }
static const char* TABELA(const std::string& t) { return t[0] == 'S' ? "1" : t[0] == 'A' ? "2" : t[0] == 'R' ? "3" : "0"; }   // o nome no lugar do número
std::vector<Vt2> abreVt2(const uint8_t* d, size_t n) {
  std::vector<Vt2> r; std::vector<std::string> t; std::string sec; int tab = 0; bool vazia = false, dec = false; size_t i = 0;
  while (i < n) {
    std::string l; while (i < n && d[i] != '\r' && d[i] != '\n') l += (char)d[i++]; if (i < n) { if (d[i] == '\r' && i + 1 < n && d[i + 1] == '\n') i++; i++; } while (!l.empty() && (l.back() == ' ' || l.back() == '\t')) l.pop_back();
    if (l == "[Module]") { r.emplace_back(); t.emplace_back(); vazia = dec = false; } if (r.empty()) { if (l.empty()) continue; return {}; }
    auto& m = r.back(); if (!l.empty() && l[0] == '[') sec = l; if (l.empty()) { if (vazia) continue; vazia = true; } else vazia = false;
    if (sec == "[Module]") {
      if (com(l, "Title=")) m.titulo = utf8(l.substr(6)); else if (com(l, "Author=")) m.autor = utf8(l.substr(7));
      else if (com(l, "ChipFreq=")) { m.relogio = atof(l.c_str() + 9); continue; } else if (com(l, "IntFreq=")) { m.quadros = atof(l.c_str() + 8) / 1000; continue; } else if (com(l, "Noise=")) { dec = l.substr(6) == "DEC"; continue; } else if (com(l, "Colors=") || com(l, "ShowInfo=")) continue;
      else if (com(l, "NoteTable=") && l.size() > 10 && isalpha((unsigned char)l[10])) l = std::string("NoteTable=") + TABELA(l.substr(10)); if (com(l, "NoteTable=")) tab = atoi(l.c_str() + 10);
    } else if (com(sec, "[Sample") && l.size() > 3 && l[0] != '[') { for (int k = 0; k < 3; k++) if (l[(size_t)k] == '.') l[(size_t)k] = "tne"[k]; }
    if (com(sec, "[Pattern") && l.size() > 7 && l[0] == ' ' && l[4] == '|') {   // a envoltória escrita como nota
      int k = (int)std::string("C-C#D-D#E-F-F#G-G#A-A#B-").find(l.substr(1, 2)), o = l[3] - '1'; double b[] = { 3106, 3832, 3344, 3290 }; char x[8]; snprintf(x, sizeof x, "%04X", k < 0 || o < 0 || o > 8 ? 0 : (int)(b[tab & 3] / pow(2, o + k / 24.0) / 16 + .5)); l.replace(0, 4, x); }
    if (dec && com(sec, "[Pattern") && l.size() > 7 && l[0] != '[' && l[4] == '|' && l[7] == '|' && isdigit((unsigned char)l[5]) && isdigit((unsigned char)l[6])) { int v = (l[5] - '0') * 10 + l[6] - '0'; l[5] = "0123456789ABCDEF"[v >> 4 & 15]; l[6] = "0123456789ABCDEF"[v & 15]; }
    t.back() += l + "\n"; }
  if (r.size() > 2) return {};
  for (size_t k = 0; k < r.size(); k++) {
    auto p = Parameters::Container::Create(); Module::AYM::PropertiesHelper h(*p); Module::ProTracker3::DataBuilder b(h); auto raw = Binary::CreateContainer(Binary::View(t[k].data(), t[k].size()));
    if (!Formats::Chiptune::ProTracker3::VortexTracker2::Parse(*raw, b)) return {}; r[k].c = MakePtr<Module::ProTracker3::Chiptune>(b.CaptureResult()); r[k].p = p; if (r[k].quadros < 10 || r[k].quadros > 400) r[k].quadros = 50; if (r[k].relogio < 5e5 || r[k].relogio > 4e6) r[k].relogio = 1750000; }
  return r; }
