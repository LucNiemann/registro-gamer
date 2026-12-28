//
// Small helpers shared by every engine compiler for patching a
// bbsong::song's compiled data into a copy of that engine's player
// image: bounds-checked byte/word pokes, and figuring out which
// patterns a song's layout actually plays. Private to the z80gen
// library implementation; not installed as a public header.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef Z80GEN_MEMORY_PATCH_H
#define Z80GEN_MEMORY_PATCH_H

#include <cstdint>
#include <vector>

#include "bbsong/song.h"
#include "z80gen/compile_result.h"

namespace z80gen {
namespace detail {

//
// Throws std::runtime_error if writing bytes bytes starting at addr
// would run past the end of the 64K address space.
//
void check_addr(uint32_t addr, uint32_t bytes);

void poke8(std::vector<uint8_t>& mem, uint32_t addr, uint8_t value);

//
// Writes value as two bytes, low byte first (every engine ported so
// far stores 16-bit pointers this way).
//
void poke16(std::vector<uint8_t>& mem, uint32_t addr, uint16_t value);

// Writes an internal pointer and records enough information for assembly
// output to replace the resolved bytes with a linker relocation.
void poke_relocatable16(std::vector<uint8_t>& mem,
                        std::vector<source_relocation>& relocations,
                        uint32_t addr, uint16_t target);

// Records a pointer that is already present in a vendored player image.
// This is used for embedded dispatch/pattern tables that the song compiler
// does not patch but an assembly artifact must still relocate.
void record_relocatable16(const std::vector<uint8_t>& mem,
                          std::vector<source_relocation>& relocations,
                          uint32_t addr);

// Records one byte of a complete internal address already present in a
// vendored player image. These forms are for code that constructs an address
// one register byte at a time.
void record_relocatable8(const std::vector<uint8_t>& mem,
                         std::vector<source_relocation>& relocations,
                         uint32_t addr, uint16_t target,
                         source_relocation_kind kind);

//
// A pattern is only worth compiling if song.layout() actually plays
// it; the returned vector is indexed by pattern number.
//
// Notes:
//      Throws std::runtime_error if a layout step references a
//      pattern index beyond song.pattern_count().
//
std::vector<bool> used_patterns(const bbsong::song& song);

} // namespace detail
} // namespace z80gen

#endif // Z80GEN_MEMORY_PATCH_H
