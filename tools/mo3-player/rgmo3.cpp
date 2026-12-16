// Registro Gamer — rg-mo3.js: abre MO3 (módulos com samples em MP3/OGG, de Ian Luck / un4seen) com o carregador do
// OpenMPT/libopenmpt (Olivier Lapicque, OpenMPT Devs; BSD) e devolve o mesmo módulo salvo como IT (o SaveIT do próprio
// OpenMPT, ligado neste build). O IT segue pelo leitor de IT do Tracker e do Chiptune Studio.
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "openmpt/all/BuildSettings.hpp"
#include "common/stdafx.h"
#include "soundlib/Sndfile.h"
#include "common/FileReader.h"
#include "mpt/io_read/filecursor_memory.hpp"
#include <emscripten.h>
#include <memory>
#include <sstream>
#include <string>

static std::string saida;

extern "C" {
// devolve o IT (ponteiro; o tamanho em mo3_tamanho) ou 0 se não abriu
EMSCRIPTEN_KEEPALIVE const uint8_t* mo3_para_it(const uint8_t* d, int n) {
  saida.clear();
  try {
    auto f = mpt::IO::make_FileCursor<OpenMPT::mpt::PathString>(mpt::as_span(reinterpret_cast<const std::byte*>(d), static_cast<std::size_t>(n)));
    auto sf = std::make_unique<OpenMPT::CSoundFile>();
    if (!sf->Create(f, OpenMPT::CSoundFile::loadCompleteModule)) return nullptr;
    std::ostringstream os(std::ios::binary);
    if (!sf->SaveIT(os, OpenMPT::mpt::PathString(), false)) return nullptr;
    saida = os.str();
  } catch (...) { return nullptr; }
  return reinterpret_cast<const uint8_t*>(saida.data());
}
EMSCRIPTEN_KEEPALIVE int mo3_tamanho() { return (int)saida.size(); }
}
