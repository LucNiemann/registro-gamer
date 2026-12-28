//
// Umbrella header for the z80gen library: pulls in the compiler
// interface, its options/result types, and the registry, so callers
// can compile a bbsong::song to Z80 assembly with a single
// #include "z80gen/z80gen.h".
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef Z80GEN_Z80GEN_H
#define Z80GEN_Z80GEN_H

#include "z80gen/compile_options.h"
#include "z80gen/compile_result.h"
#include "z80gen/compiler.h"
#include "z80gen/registry.h"
#include "z80gen/sfx_compiler.h"
#include "z80gen/tmb_compiler.h"
#include "z80gen/msd_compiler.h"
#include "z80gen/p1d_compiler.h"
#include "z80gen/p1s_compiler.h"
#include "z80gen/svg_compiler.h"
#include "z80gen/rmb_compiler.h"
#include "z80gen/plp_compiler.h"
#include "z80gen/hby_compiler.h"
#include "z80gen/tri_compiler.h"
#include "z80gen/tev_compiler.h"
#include "z80gen/qcn_compiler.h"

#endif // Z80GEN_Z80GEN_H
