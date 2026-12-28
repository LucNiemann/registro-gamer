//
// The result of compiling a bbsong::song with a z80gen::compiler:
// a ready-to-run Z80 memory image. Each compiler produces this directly
// (typically by patching a known player routine's own memory image with
// freshly generated song data), so the result can be handed straight to a
// Z80 emulator. Semantic source regions retain enough structure for a
// separate artifact writer to produce readable, byte-exact assembly too.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef Z80GEN_COMPILE_RESULT_H
#define Z80GEN_COMPILE_RESULT_H

#include <cstddef>
#include <cstdint>
#include <optional>
#include <string>
#include <vector>

namespace z80gen {

//
// Number of bytes in a Z80's address space, and the required size
// of compile_result::memory.
//
constexpr std::size_t address_space_size = 65536;

// One contiguous range that must be loaded into target memory. Keeping these
// ranges explicit avoids treating untouched bytes in the 64K emulator image as
// part of a distributable binary or tape file.
struct load_segment {
    uint16_t address = 0;
    std::vector<uint8_t> bytes;

    // Minimum address alignment required when this segment is linked from
    // generated assembly. Most players have no restriction. A few compact
    // engines synthesize an address from a table-page byte and therefore
    // require page alignment.
    std::size_t alignment = 1;
};

// Semantic ranges inside the load segments. Code-oriented artifact writers
// use these boundaries to render the player as instructions without ever
// decoding generated music or engine lookup/sample data as Z80 opcodes.
enum class source_region_kind {
    engine_code,
    engine_data,
    song_data
};

struct source_region {
    uint16_t address = 0;
    std::size_t size = 0;
    source_region_kind kind = source_region_kind::song_data;
    std::string name;
};

// How an address-bearing source field is encoded. Most fields are ordinary
// little-endian words. The byte forms cover compact player code that builds an
// address one register byte at a time.
enum class source_relocation_kind {
    absolute16,
    low_byte8,
    high_byte8
};

// One address-bearing field in a load segment. Machine-code and TAP writers
// retain the already-resolved bytes in memory; source writers use this map to
// emit a linker expression instead, making generated assembly relocatable.
// target is the complete address at the compiler's native load address;
// kind says which byte(s) are stored at address.
struct source_relocation {
    uint16_t address = 0;
    uint16_t target = 0;
    source_relocation_kind kind = source_relocation_kind::absolute16;
};

//
// Output of compiling a song for one engine: the complete contents
// of the target Z80's 64K address space after loading the player
// routine and the song's compiled data, plus the CPU state needed
// to start playback.
//
struct compile_result {
    //
    // Full contents of the Z80 address space, always exactly
    // address_space_size (65536) bytes: memory[address] is the byte
    // an emulator should see at that address before execution
    // begins.
    //
    std::vector<uint8_t> memory;

    // Ordered, non-overlapping ranges that make up the loadable program.
    // Output writers must reject an empty list rather than guess a range from
    // the full memory snapshot. Every production Beepola compiler supplies
    // one explicit segment.
    std::vector<load_segment> load_segments;

    // Ordered, non-overlapping semantic ranges covering the bytes in
    // load_segments. Production engine compilers describe their player code,
    // immutable tables/samples, and generated song data separately.
    std::vector<source_region> source_regions;

    // Ordered, non-overlapping address fields embedded in engine or generated
    // data. Full instruction operands are discovered structurally by the
    // source writer; this list covers pointer words that have no opcode and
    // split-byte instruction operands that cannot be inferred safely.
    std::vector<source_relocation> source_relocations;

    //
    // Program counter to start execution at.
    //
    uint16_t entry_point = 0;

    //
    // Stack pointer to initialize before execution.
    //
    uint16_t stack_pointer = 0;

    // Address the player's program counter reaches once per row
    // tick and once per new pattern, if this engine exposes them.
    // Beepola's own editor uses the same two addresses (as
    // breakpoints in its embedded emulator) to keep its pattern/row
    // cursor in sync with playback.
    //
    // What "once per row tick" actually means is engine-specific and
    // was determined per engine by measurement (stepping the
    // emulator and recording which addresses PC actually visits),
    // not assumed from Beepola's own naming for the field
    // ("PatternTick" in SpecEmu.pas) - every engine ported so far
    // behaves differently: for sfx it fires at a fixed 50Hz
    // regardless of tempo (once per interrupt frame, not once per
    // row - deriving a row means dividing ticks-since-new-pattern by
    // the pattern's frames-per-row); for tmb and msd it fires almost
    // exactly once per row directly, no division needed; for p1d it
    // fires several times per row (once per idle-time unit the
    // player's internal countdown consumes, proportional to tempo -
    // not row-accurate on its own); for svg new_pattern_address
    // breaks the pattern outright - it fires once at startup and
    // never again, even for a stable, audibly-looping song, unlike
    // every other engine's. Also don't assume
    // Beepola's own iPatternTickAddr[0]/iNewPatternAddr[0] are always
    // the right index to use - p1d's real new-pattern trigger is
    // iNewPatternAddr[1], not [0] (which only fires once, at
    // startup). Check the relevant `<engine>_compiler.cpp` for which
    // behavior and which index a given engine actually uses before
    // assuming any of this.
    //
    // Not every compiler sets these - a fully custom or
    // from-scratch engine implementation may not have an equivalent
    // fixed address.
    //
    std::optional<uint16_t> row_tick_address;
    std::optional<uint16_t> new_pattern_address;
};

} // namespace z80gen

#endif // Z80GEN_COMPILE_RESULT_H
