// Registro Gamer — rg-mais.wasm: Atari Digi-Mix (.mix), pelo StSound de Arnaud Carré (MIT)
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "StSoundLibrary.h"
#include "rgm.h"
struct WYm : MEng { YMMUSIC* m = nullptr; ~WYm() { if (m) ymMusicDestroy(m); } bool open(const Bytes& d, const std::string&, int, int rate, MInfo& i, std::string& err) override { if (m) ymMusicDestroy(m); m = ymMusicCreateWithRate(rate); if (!ymMusicLoadMemory(m, (void*)d.data(), (ymu32)d.size())) { err = "não é YM/MIX"; return false; } ymMusicInfo_t x; ymMusicGetInfo(m, &x); i.title = x.pSongName ? x.pSongName : ""; i.author = x.pSongAuthor ? x.pSongAuthor : ""; i.type = "Atari Digi-Mix"; i.dur = x.musicTimeInMs / 1000.0; ymMusicSetLoopMode(m, YMFALSE); ymMusicPlay(m); return true; }
  size_t render(int16_t* o, size_t n) override { static ymsample b[4096]; size_t k = 0; while (k < n) { int q = (int)(n - k > 4096 ? 4096 : n - k); if (!ymMusicCompute(m, b, q) || ymMusicIsOver(m)) break; for (int i = 0; i < q; i++) o[2 * (k + i)] = o[2 * (k + i) + 1] = b[i]; k += (size_t)q; } return k; } };
MEng* rgm_ym() { return new WYm; }
