//
// Implements the engine <-> string conversions used by a .bbsong
// file's :INFO chunk "Engine=" property.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "bbsong/types.h"

#include <stdexcept>

namespace bbsong {

std::string to_string(engine e) {
    switch (e) {
        case engine::sfx: return "SFX";
        case engine::tmb: return "TMB";
        case engine::msd: return "MSD";
        case engine::p1d: return "P1D";
        case engine::p1s: return "P1S";
        case engine::svg: return "SVG";
        case engine::rmb: return "RMB";
        case engine::plp: return "PLP";
        case engine::hby: return "HBY";
        case engine::qcn: return "QCN";
        case engine::tri: return "TRI";
        case engine::tev: return "TEV";
        case engine::ay: return "AY";
        case engine::covox: return "COVOX";
    }
    throw std::invalid_argument("unknown bbsong::engine value");
}

engine engine_from_string(const std::string& name) {
    if (name == "SFX") return engine::sfx;
    if (name == "TMB") return engine::tmb;
    if (name == "MSD") return engine::msd;
    if (name == "P1D") return engine::p1d;
    if (name == "P1S") return engine::p1s;
    if (name == "SVG") return engine::svg;
    if (name == "RMB") return engine::rmb;
    if (name == "PLP") return engine::plp;
    if (name == "HBY") return engine::hby;
    if (name == "QCN") return engine::qcn;
    if (name == "TRI") return engine::tri;
    if (name == "TEV") return engine::tev;
    if (name == "AY") return engine::ay;
    if (name == "COVOX") return engine::covox;
    throw std::invalid_argument("unrecognized bbsong engine name: '" + name + "'");
}

} // namespace bbsong
