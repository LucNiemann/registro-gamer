//
// z80gen::p1d_compiler compiles a bbsong::song written for the P1D
// (Phaser1, "Digital Drums") beeper engine into a ready-to-run Z80
// memory image.
//
// Unlike sfx/tmb/msd_compiler, Phaser1's compiled pattern data is a
// variable-length event stream (idle-time skips, note events, drum
// triggers, and instrument-select events derived from channel 2's
// sustain column) rather than a fixed shape per row — ported from
// TSpecEmu.LoadP1DSong / P1DAddPatternData in the original Delphi
// source (https://github.com/atsidaev/beepola). See
// lib/z80gen/p1d/VENDORED.md for the full data format and a note
// about a confusing channel-swap in Beepola's own source that this
// port preserves faithfully.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef Z80GEN_P1D_COMPILER_H
#define Z80GEN_P1D_COMPILER_H

#include "z80gen/compiler.h"

namespace z80gen {

class p1d_compiler : public compiler {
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
    //      not bbsong::engine::p1d. Throws std::runtime_error if the
    //      song has no patterns, an empty layout(), a layout step
    //      referencing a pattern index beyond pattern_count(), or is
    //      too large to fit in the remaining Z80 address space above
    //      the player routine.
    //
    compile_result compile(const bbsong::song& song, const compile_options& options) const override;
};

} // namespace z80gen

#endif // Z80GEN_P1D_COMPILER_H
