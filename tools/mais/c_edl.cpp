// Registro Gamer — rg-mais.wasm: música do EdLib (.edl) → D00, que o AdPlug toca
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "edl_conv.inc"
}
}
#include "rgm.h"
bool conv_edl(const std::string& path, std::string& err) {
  using namespace misc; Bytes f; if (FILE* h = fopen(path.c_str(), "rb")) { uint8_t b[4096]; size_t n; while ((n = fread(b, 1, sizeof b, h)) > 0) f.insert(f.end(), b, b + n); fclose(h); } Bytes s; err = unpack(f, s); if (!err.empty()) return false;
  Converter c(s); const Area& i = c.block3(); if (memcmp(i.m.data(), kId, 6) || i.byte(6) || i.byte(0x0A)) { err = "não é uma música do EdLib para AdLib"; return false; } try { CONV.d = c.run(); } catch (const Damaged&) { err = "arquivo danificado"; return false; } CONV.ext = "d00"; return true; }
