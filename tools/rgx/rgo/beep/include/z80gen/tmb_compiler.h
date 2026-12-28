//
// z80gen::tmb_compiler compiles a bbsong::song written for the TMB
// ("The Music Box") beeper engine into a ready-to-run Z80 memory
// image.
//
// Like sfx_compiler, it starts from Beepola's own pre-assembled TMB
// player (embedded in this library, see
// lib/z80gen/tmb/VENDORED.md) and patches in the song's compiled
// data — ported from TSpecEmu.LoadTMBSong in the original Delphi
// source (https://github.com/atsidaev/beepola). TMB's own data
// format is quite different from SFX's: fixed 2 bytes per row (no
// run-length encoding), no sustain, and the loop point is patched
// directly into the player's code rather than embedded in the data.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef Z80GEN_TMB_COMPILER_H
#define Z80GEN_TMB_COMPILER_H

#include "z80gen/compiler.h"

namespace z80gen {

class tmb_compiler : public compiler {
public:
    bbsong::engine target_engine() const override;
    std::string display_name() const override;
    bool needs_interrupt_vector_table() const override;

    //
    // Notes:
    //      The player routine's load address, entry point ($8000),
    //      and stack pointer ($7ff0) are fixed by the embedded
    //      player image; compile_options::address is not honored.
    //      Only channel 1/2 notes are compiled - TMB has no
    //      percussion or sustain support in the version this was
    //      ported from.
    //
    //      Throws std::invalid_argument if song.song_engine() is
    //      not bbsong::engine::tmb. Throws std::runtime_error if the
    //      song has no patterns, an empty layout(), a layout step
    //      referencing a pattern index beyond pattern_count(), or is
    //      too large to fit in the remaining Z80 address space above
    //      the player routine.
    //
    compile_result compile(const bbsong::song& song, const compile_options& options) const override;
};

} // namespace z80gen

#endif // Z80GEN_TMB_COMPILER_H
