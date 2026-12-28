/* Registro Gamer — Beepola (.bbsong): beepolix, de Tomaz Stih (GPL 3), com as funções que o rgo.cpp usa */
#pragma once
#include <cstdint>
#include <string>
#include <vector>
struct RgBeep;
struct RgBeepLinha { double t; int voz, nota, ins; };   // nota: MIDI; -1 = silêncio
RgBeep* rg_beep_abrir(const uint8_t* d, int n, int taxa, std::string& erro);   // nullptr = não abriu
void rg_beep_fechar(RgBeep*);
bool rg_beep_monta(RgBeep*, uint32_t mudo);   // recomeça a música, com as vozes marcadas caladas
void rg_beep_som(RgBeep*, int16_t* mono, int n);
int rg_beep_vozes(RgBeep*); std::string rg_beep_texto(RgBeep*, int k);   // 0 título, 1 autor, 2 motor
void rg_beep_tempo(RgBeep*, double& total, double& volta);
void rg_beep_notas(RgBeep*, std::vector<RgBeepLinha>&);
