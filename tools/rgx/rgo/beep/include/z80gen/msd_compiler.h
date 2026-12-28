//
// z80gen::msd_compiler compiles a bbsong::song written for the MSD
// ("The Music Studio") beeper engine into a ready-to-run Z80 memory
// image.
//
// Structurally close to tmb_compiler (fixed bytes per row from a
// lookup table, loop point patched into the player's own code), but
// with its own note range, terminator byte, and drum support —
// ported from TSpecEmu.LoadMSDSong in the original Delphi source
// (https://github.com/atsidaev/beepola).
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef Z80GEN_MSD_COMPILER_H
#define Z80GEN_MSD_COMPILER_H

#include "z80gen/compiler.h"

namespace z80gen {

class msd_compiler : public compiler {
public:
    bbsong::engine target_engine() const override;
    std::string display_name() const override;
    bool needs_interrupt_vector_table() const override;

    //
    // Notes:
    //      The player routine's load address, entry point ($8000),
    //      and stack pointer ($7ff0) are fixed by the embedded
    //      player image; compile_options::address is not honored.
    //      Sustain is not compiled - MSD has no sustain support in
    //      the version this was ported from.
    //
    //      Throws std::invalid_argument if song.song_engine() is
    //      not bbsong::engine::msd. Throws std::runtime_error if the
    //      song has no patterns, an empty layout(), a layout step
    //      referencing a pattern index beyond pattern_count(), or is
    //      too large to fit in the remaining Z80 address space above
    //      the player routine.
    //
    compile_result compile(const bbsong::song& song, const compile_options& options) const override;
};

} // namespace z80gen

#endif // Z80GEN_MSD_COMPILER_H
