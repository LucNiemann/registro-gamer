//
// The sound engine identifier stored in a .bbsong file's :INFO
// chunk, and the string conversions used to read and write it, as
// defined by the Beepola bbsong file format:
// https://freestuff.grok.co.uk/beepola/help/bbsong-fileformat.html
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef BBSONG_TYPES_H
#define BBSONG_TYPES_H

#include <string>

namespace bbsong {

//
// Tone generation engine a song targets. Some chunks in a .bbsong
// file are only present for specific engines: :P1INSTR for p1d/p1s,
// :SVGORNAMENTS / :SVGPATTERNDATA / :SVGWARPDATA for svg, and
// :EXTPATTERNDATA for the multi-channel engines hby, qcn, and tri. AY is
// Beepolix's AY and Covox values extend the original Beepola identifiers. AY
// uses the same three-channel extension data shape and Covox uses four.
//
enum class engine {
    sfx,
    tmb,
    msd,
    p1d,
    p1s,
    svg,
    rmb,
    plp,
    hby,
    qcn,
    tri,
    tev,
    ay,
    covox
};

//
// Convert an engine value to the exact string a .bbsong file's
// "Engine=" property expects, e.g. "SFX" or "P1D".
//
std::string to_string(engine e);

//
// Parse a .bbsong "Engine=" property value into an engine.
//
// Notes:
//      Throws std::invalid_argument if name is neither an original Beepola
//      engine identifier nor a Beepolix extension.
//
engine engine_from_string(const std::string& name);

} // namespace bbsong

#endif // BBSONG_TYPES_H
