//
// Compiles Beepola HBY songs for Shiru's compact Huby99 player.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef Z80GEN_HBY_COMPILER_H
#define Z80GEN_HBY_COMPILER_H

#include "z80gen/compiler.h"

namespace z80gen {

class hby_compiler final : public compiler {
public:
    bbsong::engine target_engine() const override;
    std::string display_name() const override;
    bool needs_interrupt_vector_table() const override;
    compile_result compile(const bbsong::song& song,
                           const compile_options& options) const override;
};

} // namespace z80gen

#endif // Z80GEN_HBY_COMPILER_H
