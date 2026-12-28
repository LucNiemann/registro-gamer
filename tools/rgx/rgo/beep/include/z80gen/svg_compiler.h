//
// z80gen::svg_compiler compiles a bbsong::song written for the SVG
// (Savage) beeper engine into a ready-to-run Z80 memory image.
//
// Savage is the most elaborate engine ported so far: each of the two
// base channels gets its own independent, run-length-encoded note
// stream (with a separate percussion stream alongside), notes carry
// glissando/skew/skew-XOR effects and can reference a shared table of
// ornaments (short pitch-offset arpeggios). Ported from
// TSpecEmu.LoadSVGSong / SvgAddPatternData / SvgAddNoteData /
// SVG_AddDrumPatternData in the original Delphi source
// (https://github.com/atsidaev/beepola). See
// lib/z80gen/svg/VENDORED.md for the full data format and a note
// about a genuine quirk in Beepola's own source (a note held across
// an effects-only row can silently creep upward in pitch) that this
// port preserves faithfully rather than fixing.
//
// IMPORTANT: compiled song/pattern data is hand-verified byte-exact
// against the original source, and single-pattern (self-looping)
// songs play back stably, but songs whose layout has more than one
// step have a reproducible, unresolved playback stability issue in
// real emulation (see lib/z80gen/svg/VENDORED.md for what was
// actually measured) - treat multi-pattern SVG songs as
// experimental. new_pattern_address also does not behave like every
// other engine's: it fires once at startup and never again, even for
// a stable, audibly-looping single-pattern song.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef Z80GEN_SVG_COMPILER_H
#define Z80GEN_SVG_COMPILER_H

#include "z80gen/compiler.h"

namespace z80gen {

class svg_compiler : public compiler {
public:
    bbsong::engine target_engine() const override;
    std::string display_name() const override;
    bool needs_interrupt_vector_table() const override;

    //
    // Notes:
    //      The player routine's load address, entry point ($8000),
    //      and stack pointer ($7ff0) are fixed by the embedded
    //      player image; compile_options::address is not honored.
    //      song.savage_ornaments() supplies the ornament table; each
    //      played pattern's savage_fx() (if attached; absent effect
    //      data is treated as all-empty) supplies the glissando,
    //      skew, skew-XOR, ornament reference, and FX-enable columns.
    //
    //      Throws std::invalid_argument if song.song_engine() is
    //      not bbsong::engine::svg. Throws std::runtime_error if the
    //      song has no patterns, an empty layout(), a layout step
    //      referencing a pattern index beyond pattern_count(), or is
    //      too large to fit in the remaining Z80 address space above
    //      the player routine.
    //
    compile_result compile(const bbsong::song& song, const compile_options& options) const override;
};

} // namespace z80gen

#endif // Z80GEN_SVG_COMPILER_H
