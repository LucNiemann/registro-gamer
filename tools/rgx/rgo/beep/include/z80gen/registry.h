//
// z80gen::registry is a small container of z80gen::compiler
// instances, one per bbsong tone generation engine, keyed by
// bbsong::engine. It is how new engines get added ("register a
// compiler for bbsong::engine::qcn") and how a caller selects the
// right one for a song ("get the compiler for song.song_engine()").
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef Z80GEN_REGISTRY_H
#define Z80GEN_REGISTRY_H

#include <memory>
#include <vector>

#include "bbsong/types.h"
#include "z80gen/compiler.h"

namespace z80gen {

class registry {
public:
    registry() = default;

    //
    // Register a compiler, taking ownership of it.
    //
    // Notes:
    //      Throws std::invalid_argument if a compiler for
    //      c->target_engine() is already registered.
    //
    void add(std::unique_ptr<compiler> c);

    //
    // True if a compiler for engine is registered.
    //
    bool has(bbsong::engine engine) const;

    //
    // Look up the compiler registered for engine.
    //
    // Notes:
    //      Throws std::out_of_range if no compiler is registered for
    //      engine; check has() first if that is expected.
    //
    const compiler& get(bbsong::engine engine) const;

    //
    // The engines with a registered compiler, in registration order.
    //
    std::vector<bbsong::engine> available() const;

private:
    std::vector<std::unique_ptr<compiler>> compilers_;
};

// Construct the production registry containing one compiler for every engine
// identifier supported by the BBSong format.
registry make_standard_registry();

} // namespace z80gen

#endif // Z80GEN_REGISTRY_H
