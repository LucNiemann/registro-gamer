//
// Shared song/pattern data writer for the two Phaser1 engines, P1D
// (Digital Drums) and P1S (Synthesized Drums). Beepola's own source
// bears this out directly: TSpecEmu.LoadP1SSong calls the very same
// P1DAddPatternData used by LoadP1DSong - the two engines' compiled
// pattern data is byte-for-byte identical, they only differ in a
// couple of patch addresses their (otherwise separate) player images
// place PATTERN_PTR/NOTE_PTR at. See lib/z80gen/p1d/VENDORED.md for
// the data format.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef Z80GEN_PHASER1_COMMON_H
#define Z80GEN_PHASER1_COMMON_H

#include <cstdint>
#include <vector>

#include "bbsong/bbsong.h"
#include "z80gen/compile_result.h"

namespace z80gen {
namespace detail {

//
// Writes a complete Phaser1 song (instrument table, layout table,
// and every used pattern's event stream) into mem at the fixed
// $8700 data base, and patches the MUSICDATA pointer at $8001/$8002,
// PATTERN_PTR at patch_pattern_ptr, and the 2-byte NOTE_PTR at
// patch_note_ptr - the only two addresses that actually differ
// between the P1D and P1S player images.
//
uint32_t write_phaser1_song(std::vector<uint8_t>& mem, const bbsong::song& song,
                           uint32_t patch_pattern_ptr,
                           uint32_t patch_note_ptr,
                           std::vector<source_relocation>& relocations);

} // namespace detail
} // namespace z80gen

#endif // Z80GEN_PHASER1_COMMON_H
