// Registro Gamer — rg-at3.wasm: Starkos, Arkos Tracker 1, 2 e 3, SoundTrakker 128, ChipNSFX e WYZTracker → VGM (AY-3-8910)
// Quem lê e toca as músicas é o próprio Arkos Tracker 3 (Julien Névo, licença MIT), com a parte do JUCE de que ele precisa.
// O VGM toca com os canais separados e o Tracker/Studio importa pelo caminho que já existe.
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "import/loader/SongLoader.h"
#include "import/SongImporter.h"
#include "import/at1/At1SongImporter.h"
#include "import/at2/At2SongImporter.h"
#include "import/at3/At3SongImporter.h"
#include "import/chp/ChpSongImporter.h"
#include "import/starkos/StarkosImporter.h"
#include "import/wyz/WyzSongImporter.h"
#include "import/soundtrakker/Stk128Importer.h"
#include "export/vgm/VgmExporter.h"
#include "song/Song.h"
#include "utils/FileUtil.h"
#include <emscripten.h>
using namespace arkostracker;
static std::vector<uint8_t> S; static int NT = 0; static std::string TIPO;
template <class T> static std::shared_ptr<Song> le(juce::MemoryInputStream& i, const juce::String& e, const char* t) { T x; i.setPosition(0); if (!x.doesFormatMatch(i, e)) return nullptr; i.setPosition(0); auto r = x.loadSong(i, ImportConfiguration()); if (!r || !r->song || (r->errorReport && r->errorReport->getErrorCount() > 0)) return nullptr; TIPO = t; return std::shared_ptr<Song>(std::move(r->song)); }
extern "C" {
EMSCRIPTEN_KEEPALIVE int at3_vgm(const uint8_t* d, int n, const char* ext, int sub) {
  S.clear(); NT = 0; std::string e = ext; juce::MemoryBlock b;
  if (n > 4 && d[0] == 'P' && d[1] == 'K') { juce::MemoryInputStream z(d, (size_t)n, false); juce::ZipFile f(z); if (f.getNumEntries() < 1) return 0; std::unique_ptr<juce::InputStream> s(f.createStreamForEntry(0)); if (!s) return 0; s->readIntoMemoryBlock(b); } else if (n > 18 && d[0] == 0x1F && d[1] == 0x8B) { juce::MemoryInputStream z(d, (size_t)n, false); juce::GZIPDecompressorInputStream g(&z, false, juce::GZIPDecompressorInputStream::gzipFormat); g.readIntoMemoryBlock(b); } else b.append(d, (size_t)n);
  juce::MemoryInputStream i(b, false); std::shared_ptr<Song> s;
  if (!s) s = le<At3SongImporter>(i, e, "Arkos Tracker 3"); if (!s) s = le<At2SongImporter>(i, e, "Arkos Tracker 2"); if (!s) s = le<StarkosImporter>(i, e, "Starkos"); if (!s) s = le<At1SongImporter>(i, e, "Arkos Tracker 1"); if (!s) s = le<ChpSongImporter>(i, e, "ChipNSFX"); if (!s) s = le<WyzSongImporter>(i, e, "WYZTracker"); if (!s) s = le<Stk128Importer>(i, e, "SoundTrakker 128");
  if (!s) return 0; NT = s->getSubsongCount(); auto id = s->getSubsongId(sub); if (id.isAbsent()) return 0;
  VgmExporter x(s, id.getValue(), false); auto r = x.performTask(); if (!r.first || !r.second) return 0; S.assign((const uint8_t*)r.second->getData(), (const uint8_t*)r.second->getData() + r.second->getDataSize()); if (S.size() > 0x28) S[0x24] = (uint8_t)(s->getReplayFrequencyHz(id.getValue()) + 0.5f);   // a velocidade do tracker, para o importador
  return (int)S.size(); }
EMSCRIPTEN_KEEPALIVE const uint8_t* at3_dados() { return S.data(); } EMSCRIPTEN_KEEPALIVE int at3_faixas() { return NT; } EMSCRIPTEN_KEEPALIVE const char* at3_tipo() { return TIPO.c_str(); }
}
#include <juce_events/juce_events.h>
namespace juce { bool MessageManager::postMessageToSystemQueue(MessageManager::MessageBase* m) { m->incReferenceCount(); m->decReferenceCount(); return false; } }   // não há fila de mensagens aqui
