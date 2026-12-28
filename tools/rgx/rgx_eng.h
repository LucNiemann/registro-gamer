// Registro Gamer — o que os motores do rgx (rgx.cpp) e os dos formatos raros (rgy.cpp) têm em comum
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include <cctype>
#include <cstdint>
#include <cstring>
#include <map>
#include <memory>
#include <string>
#include <vector>
extern int RATE;
extern std::map<std::string, std::vector<uint8_t>> ARQ;   // arquivos de apoio (bancos, amostras), pelo nome em minúsculas
static std::string low(std::string s) { for (auto& c : s) c = (char)tolower((unsigned char)c); return s; }
static std::string base(const std::string& p) { size_t k = p.find_last_of("/\\"); return k == std::string::npos ? p : p.substr(k + 1); }

struct Info { double dur = -1, intro = 0, loop = 0; bool hasLoop = false; };

struct Eng {
  virtual ~Eng() {}
  virtual int tracks() { return 1; }
  virtual bool start(int track) = 0;
  virtual void render(int16_t* st, int n) = 0;   // n quadros estéreo
  virtual Info info(int) { return Info(); }
  virtual int voices() { return 0; }
  virtual std::string voiceName(int i) { return "Canal " + std::to_string(i + 1); }
  virtual std::string group() { return ""; }
  virtual void mute(uint32_t) {}
  virtual void ganho(int, float) {}   // volume da voz no player (1 = normal)
  virtual std::string title() { return ""; }
  virtual std::string author() { return ""; }
  virtual std::string system() { return ""; }
  virtual int chipClock() { return 0; }   // relógio do chip (importação)
  virtual int chipType() { return 0; }    // 1 = YM2149 (AY no caso contrário)
  virtual bool ended() { return false; }
};

// ── formatos raros (rgy.cpp: nuade e outros) ──
int rgy_tipo(const std::string& ext);                       // 0 = não é daqui
Eng* rgy_abrir(const std::string& nome, const std::string& ext, const uint8_t* d, int n, std::string& erro);   // nullptr = não abriu
bool rgy_pacote(const uint8_t*& d, int& n, bool& fim);      // "RGPK": a música e os arquivos que a acompanham, num bloco só
// importação: o que cada voz da Paula tocou. Registro: [t, 95..98, voz, valor]: 95 taxa (Hz x 256), 96 volume (0-65535),
// 97 nota nova com a amostra n, 98 cala. Amostras: 8 bits com sinal, uma atrás da outra em BLOCO; TAB: [início, tamanho, laço (-1: não tem), fim do laço]
struct PaulaRip {
  std::vector<double> log; std::vector<int8_t> bloco; std::vector<double> tab; double t = 0; bool ativo = false;
  void comeca(); void termina();
  void toca(int v, const int8_t* d, unsigned n, bool repete);       // nota nova; repete: em laço inteiro até a fila dizer outra coisa
  void fila(int v, const int8_t* d, unsigned n);                    // o que toca quando a amostra acabar (o laço)
  void troca(int v);                                                // chegou na fila
  void olha();                                                      // ondas que o tocador reescreve no lugar viram amostra nova
  void cala(int v); void taxa(int v, double hz); void volume(int v, double x);
  // os formatos com chip de som: [t, código, registrador, valor]: 109 relógio (chip, Hz), 110 YM2608, 111 YM2612, 112 SN76489
  // (1 = estéreo do Game Gear), 113 YM2413, 114 YM2149; e a posição (99: 0-127) das vozes de amostra
  int chipPcm = 0;   // onde vão as vozes de amostra: 0 Paula, 1 RF5C68, 2 C140
  void reg(int cod, int a, int d); void pan(int v, int p);
};
extern PaulaRip PR;
struct RipEng { virtual bool rip(int track, double seg) = 0; virtual ~RipEng() {} };   // motores que sabem anotar em PR
