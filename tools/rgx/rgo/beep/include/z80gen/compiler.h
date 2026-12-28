//
// z80gen::compiler is the interface every engine-specific Z80 code
// generator implements: one class per bbsong tone generation engine
// (SFX, TMB, QChan, ...), each knowing how to turn a bbsong::song
// into that engine's own Z80 player routine and compiled data
// layout. A z80gen::registry (see registry.h) holds a set of
// compilers and lets a caller select the right one for a song by
// its bbsong::engine, so adding support for a new engine never
// requires touching code that already works.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef Z80GEN_COMPILER_H
#define Z80GEN_COMPILER_H

#include <string>

#include "bbsong/song.h"
#include "z80gen/compile_options.h"
#include "z80gen/compile_result.h"

namespace z80gen {

class compiler {
public:
    virtual ~compiler() = default;

    //
    // The bbsong tone generation engine this compiler targets, e.g.
    // bbsong::engine::sfx. A registry uses this to route a song to
    // the right compiler.
    //
    virtual bbsong::engine target_engine() const = 0;

    //
    // Human-readable engine name, e.g. "Special FX", suitable for
    // display in a UI engine list.
    //
    virtual std::string display_name() const = 0;

    //
    // True if this engine's player runs in interrupt mode 2 and
    // therefore needs compile_options::vector_table_address to be
    // set when compiling.
    //
    virtual bool needs_interrupt_vector_table() const = 0;

    //
    // Compile song into a ready-to-run Z80 memory image for this
    // engine.
    //
    // Notes:
    //      Implementations should throw std::invalid_argument if
    //      song.song_engine() is not target_engine(), or if options
    //      omits a required vector_table_address, and
    //      std::runtime_error if the song cannot otherwise be
    //      represented in this engine's data format (e.g. too many
    //      patterns, a pattern too long, or attached effect data
    //      this engine does not support).
    //
    virtual compile_result compile(const bbsong::song& song, const compile_options& options) const = 0;
};

} // namespace z80gen

#endif // Z80GEN_COMPILER_H
