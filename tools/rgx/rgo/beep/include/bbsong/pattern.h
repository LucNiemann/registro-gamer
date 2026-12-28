//
// bbsong::pattern represents one entry of a .bbsong file's
// :PATTERNDATA chunk: a named, fixed-length block of rows holding
// two note channels, a percussion channel, and each note channel's
// sustain data, plus a playback tempo. A pattern optionally carries
// engine-specific extension data (see bbsong/pattern_fx.h), kept as
// part of the pattern itself so it can never disagree with the
// pattern's own row count.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef BBSONG_PATTERN_H
#define BBSONG_PATTERN_H

#include <cstddef>
#include <cstdint>
#include <optional>
#include <string>
#include <vector>

#include "bbsong/cell.h"
#include "bbsong/pattern_fx.h"

namespace bbsong {

class pattern {
public:
    pattern() = default;

    //
    // Build a named pattern with row_count rows, all cells empty.
    //
    explicit pattern(std::string name, std::size_t row_count = 0);

    std::string name() const;
    void name(std::string n);

    //
    // Pattern tempo, in the song engine's own tempo units.
    //
    uint32_t tempo() const;
    void tempo(uint32_t t);

    //
    // Number of rows in the pattern.
    //
    std::size_t row_count() const;

    //
    // Resize to row_count rows. New rows default to empty cells
    // (note::none(), percussion_hit::none(), sustain::none()). If
    // Savage or extended effect data is attached (see
    // has_savage_fx() / has_extended_fx()), it is resized to match.
    //
    void resize(std::size_t row_count);

    note channel1_note(std::size_t row) const;
    void channel1_note(std::size_t row, note n);
    note channel2_note(std::size_t row) const;
    void channel2_note(std::size_t row, note n);

    percussion_hit percussion(std::size_t row) const;
    void percussion(std::size_t row, percussion_hit p);

    //
    // "Additional data" sustain setting, ignored by the tmb engine.
    //
    sustain channel1_sustain(std::size_t row) const;
    void channel1_sustain(std::size_t row, sustain s);
    sustain channel2_sustain(std::size_t row) const;
    void channel2_sustain(std::size_t row, sustain s);

    //
    // Savage engine glissando/skew/ornament/FX effect data (the
    // :SVGPATTERNDATA and :SVGWARPDATA chunks).
    //
    bool has_savage_fx() const;

    //
    // Access the pattern's Savage effect data.
    //
    // Notes:
    //      Undefined unless has_savage_fx() is true.
    //
    savage_pattern_fx& savage_fx();
    const savage_pattern_fx& savage_fx() const;

    //
    // Attach Savage effect data to this pattern, resized to match
    // row_count(). Replaces any effect data already present.
    //
    void set_savage_fx(savage_pattern_fx fx);

    //
    // Remove any Savage effect data from this pattern.
    //
    void clear_savage_fx();

    //
    // Multi-channel engine extension data: extra channels, detune,
    // and skew (the :EXTPATTERNDATA chunk).
    //
    bool has_extended_fx() const;

    //
    // Access the pattern's extended channel data.
    //
    // Notes:
    //      Undefined unless has_extended_fx() is true.
    //
    extended_pattern_fx& extended_fx();
    const extended_pattern_fx& extended_fx() const;

    //
    // Attach extended channel data to this pattern, resized to
    // match row_count(). Replaces any extended data already present.
    //
    void set_extended_fx(extended_pattern_fx fx);

    //
    // Remove any extended channel data from this pattern.
    //
    void clear_extended_fx();

private:
    std::string name_;
    uint32_t tempo_ = 0;

    std::vector<note> channel1_;
    std::vector<note> channel2_;
    std::vector<percussion_hit> percussion_;
    std::vector<sustain> channel1_sustain_;
    std::vector<sustain> channel2_sustain_;

    std::optional<savage_pattern_fx> savage_fx_;
    std::optional<extended_pattern_fx> extended_fx_;
};

} // namespace bbsong

#endif // BBSONG_PATTERN_H
