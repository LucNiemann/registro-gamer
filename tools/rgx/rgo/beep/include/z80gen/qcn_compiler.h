//
// Declares the compiler backend for Beepola QCN songs. It targets Shiru's
// public-domain QChan v2 player and its four-voice data format.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef Z80GEN_QCN_COMPILER_H
#define Z80GEN_QCN_COMPILER_H

#include "z80gen/compiler.h"

namespace z80gen {

class qcn_compiler final : public compiler {
public:
    // Return bbsong::engine::qcn.
    bbsong::engine target_engine() const override;

    // Return the human-readable engine name.
    std::string display_name() const override;

    // QChan does not require an interrupt vector table from the caller.
    bool needs_interrupt_vector_table() const override;

    // Compile a QCN song into the fixed $c000 player and explicit load segment.
    compile_result compile(const bbsong::song& song,
                           const compile_options& options) const override;
};

} // namespace z80gen

#endif // Z80GEN_QCN_COMPILER_H
