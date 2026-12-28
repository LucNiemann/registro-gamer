//
// Implements z80gen::registry: a lookup table of one compiler per
// bbsong tone generation engine.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "z80gen/registry.h"

#include <algorithm>
#include <stdexcept>
#include <utility>

#include "z80gen/sfx_compiler.h"
#include "z80gen/tmb_compiler.h"
#include "z80gen/msd_compiler.h"
#include "z80gen/p1d_compiler.h"
#include "z80gen/p1s_compiler.h"
#include "z80gen/svg_compiler.h"
#include "z80gen/rmb_compiler.h"
#include "z80gen/plp_compiler.h"
#include "z80gen/hby_compiler.h"
#include "z80gen/qcn_compiler.h"
#include "z80gen/tri_compiler.h"
#include "z80gen/tev_compiler.h"

namespace z80gen {

namespace {

std::string engine_label(bbsong::engine e) {
    try {
        return bbsong::to_string(e);
    } catch (const std::invalid_argument&) {
        return "<unknown engine>";
    }
}

} // namespace

void registry::add(std::unique_ptr<compiler> c) {
    if (has(c->target_engine())) {
        throw std::invalid_argument("a compiler for engine '" + engine_label(c->target_engine()) +
                                     "' is already registered");
    }
    compilers_.push_back(std::move(c));
}

bool registry::has(bbsong::engine engine) const {
    return std::any_of(compilers_.begin(), compilers_.end(),
                        [engine](const std::unique_ptr<compiler>& c) { return c->target_engine() == engine; });
}

const compiler& registry::get(bbsong::engine engine) const {
    auto it = std::find_if(compilers_.begin(), compilers_.end(),
                            [engine](const std::unique_ptr<compiler>& c) { return c->target_engine() == engine; });
    if (it == compilers_.end()) {
        throw std::out_of_range("no compiler registered for engine '" + engine_label(engine) + "'");
    }
    return **it;
}

std::vector<bbsong::engine> registry::available() const {
    std::vector<bbsong::engine> result;
    result.reserve(compilers_.size());
    for (const auto& c : compilers_) result.push_back(c->target_engine());
    return result;
}

registry make_standard_registry() {
    registry result;
    result.add(std::make_unique<sfx_compiler>());
    result.add(std::make_unique<tmb_compiler>());
    result.add(std::make_unique<msd_compiler>());
    result.add(std::make_unique<p1d_compiler>());
    result.add(std::make_unique<p1s_compiler>());
    result.add(std::make_unique<svg_compiler>());
    result.add(std::make_unique<rmb_compiler>());
    result.add(std::make_unique<plp_compiler>());
    result.add(std::make_unique<hby_compiler>());
    result.add(std::make_unique<qcn_compiler>());
    result.add(std::make_unique<tri_compiler>());
    result.add(std::make_unique<tev_compiler>());
    return result;
}

} // namespace z80gen
