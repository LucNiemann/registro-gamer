//
// z80gen::p1s_compiler compiles a bbsong::song written for the P1S
// (Phaser1, "Synthesized Drums") beeper engine into a ready-to-run
// Z80 memory image.
//
// P1S's compiled song/pattern data is byte-for-byte identical to
// p1d_compiler's - Beepola's own TSpecEmu.LoadP1SSong calls the same
// P1DAddPatternData that LoadP1DSong does. The two engines only
// differ in their player images: P1S's synthesizes its drum sounds
// in code rather than looking them up in a sample table, and places
// its PATTERN_PTR/NOTE_PTR patch points at different addresses. See
// lib/z80gen/p1d/VENDORED.md for the shared data format and
// lib/z80gen/p1s/VENDORED.md for what differs.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef Z80GEN_P1S_COMPILER_H
#define Z80GEN_P1S_COMPILER_H

#include "z80gen/compiler.h"

namespace z80gen {

class p1s_compiler : public compiler {
public:
    bbsong::engine target_engine() const override;
    std::string display_name() const override;
    bool needs_interrupt_vector_table() const override;

    //
    // Notes:
    //      The player routine's load address, entry point ($8000),
    //      and stack pointer ($7ff0) are fixed by the embedded
    //      player image; compile_options::address is not honored.
    //      song.phaser1_instruments() supplies the instrument
    //      table; only entries up to the highest one any played
    //      pattern's channel 2 sustain column references are
    //      written (matching Beepola's own space-saving behaviour).
    //
    //      Throws std::invalid_argument if song.song_engine() is
    //      not bbsong::engine::p1s. Throws std::runtime_error if the
    //      song has no patterns, an empty layout(), a layout step
    //      referencing a pattern index beyond pattern_count(), or is
    //      too large to fit in the remaining Z80 address space above
    //      the player routine.
    //
    compile_result compile(const bbsong::song& song, const compile_options& options) const override;
};

} // namespace z80gen

#endif // Z80GEN_P1S_COMPILER_H
