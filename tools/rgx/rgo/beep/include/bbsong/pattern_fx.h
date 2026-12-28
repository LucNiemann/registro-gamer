//
// Engine-specific per-pattern effect data that some .bbsong engines
// attach alongside the base pattern channels: the Savage engine's
// glissando/skew/ornament/FX columns (the :SVGPATTERNDATA and
// :SVGWARPDATA chunks), and the multi-channel engines' extra
// channels, detune, and skew (the :EXTPATTERNDATA chunk). Both are
// stored as an optional part of the owning bbsong::pattern rather
// than as separate index-parallel containers, so a pattern's row
// count and its effect data can never fall out of sync.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef BBSONG_PATTERN_FX_H
#define BBSONG_PATTERN_FX_H

#include <cstddef>
#include <cstdint>
#include <vector>

#include "bbsong/cell.h"

namespace bbsong {

//
// One Savage engine glissando, skew, skew XOR, or ornament reference
// cell. The file format stores these as a 16-bit value: 0-255 is
// the amount (or, for an ornament reference, the ornament index,
// conventionally 0-31), and 256 means "no data" on this row.
//
class fx_value {
public:
    //
    // An empty cell: no effect data on this row.
    //
    static fx_value none();

    //
    // An effect cell holding an amount (or ornament index).
    //
    static fx_value at(uint8_t amount);

    bool is_none() const;

    //
    // The amount. Only meaningful when is_none() is false.
    //
    uint8_t amount() const;

private:
    explicit fx_value(uint16_t raw);

    uint16_t raw_;
};

//
// Per-row Savage engine effect columns for one pattern: glissando,
// skew, skew XOR, and ornament reference for each of the two base
// channels (the :SVGPATTERNDATA chunk), plus each channel's FX
// column on/off state (the :SVGWARPDATA chunk).
//
class savage_pattern_fx {
public:
    savage_pattern_fx() = default;

    //
    // Resize to hold row_count rows. New rows default to
    // fx_value::none() and fx enabled to false, matching an empty
    // effect column.
    //
    void resize(std::size_t row_count);

    std::size_t row_count() const;

    fx_value channel1_glissando(std::size_t row) const;
    void channel1_glissando(std::size_t row, fx_value v);
    fx_value channel2_glissando(std::size_t row) const;
    void channel2_glissando(std::size_t row, fx_value v);

    fx_value channel1_skew(std::size_t row) const;
    void channel1_skew(std::size_t row, fx_value v);
    fx_value channel2_skew(std::size_t row) const;
    void channel2_skew(std::size_t row, fx_value v);

    fx_value channel1_skew_xor(std::size_t row) const;
    void channel1_skew_xor(std::size_t row, fx_value v);
    fx_value channel2_skew_xor(std::size_t row) const;
    void channel2_skew_xor(std::size_t row, fx_value v);

    //
    // Ornament index played on this row (see bbsong::savage_ornament).
    //
    fx_value channel1_ornament(std::size_t row) const;
    void channel1_ornament(std::size_t row, fx_value v);
    fx_value channel2_ornament(std::size_t row) const;
    void channel2_ornament(std::size_t row, fx_value v);

    bool channel1_fx_enabled(std::size_t row) const;
    void channel1_fx_enabled(std::size_t row, bool on);
    bool channel2_fx_enabled(std::size_t row) const;
    void channel2_fx_enabled(std::size_t row, bool on);

private:
    std::vector<fx_value> channel1_glissando_;
    std::vector<fx_value> channel2_glissando_;
    std::vector<fx_value> channel1_skew_;
    std::vector<fx_value> channel2_skew_;
    std::vector<fx_value> channel1_skew_xor_;
    std::vector<fx_value> channel2_skew_xor_;
    std::vector<fx_value> channel1_ornament_;
    std::vector<fx_value> channel2_ornament_;
    std::vector<bool> channel1_fx_enabled_;
    std::vector<bool> channel2_fx_enabled_;
};

//
// Per-pattern extension data for the multi-channel engines (Huby, QChan,
// Tritone/TEV, and Beepolix AY): a decay/sustain setting and, per row, a detune
// and a skew value for every channel, plus note data for channels
// beyond the first two (which live in the owning pattern's
// channel1_note() / channel2_note()).
//
class extended_pattern_fx {
public:
    //
    // Build extension data for a song with channel_count channels
    // in total (2-8; the two base channels plus any extra ones).
    //
    explicit extended_pattern_fx(uint8_t channel_count = 2);

    uint8_t channel_count() const;

    //
    // Resize to hold row_count rows of per-channel detune, skew,
    // and (for channels beyond the first two) note data.
    //
    void resize(std::size_t row_count);

    std::size_t row_count() const;

    //
    // Decay/sustain setting for one channel, constant for the whole
    // pattern. For the qcn engine, valid values are 1-8 (8 =
    // longest); values outside that range are treated as 1.
    //
    // Parameters:
    //      channel     - Channel index, 0 to channel_count() - 1.
    //
    uint8_t sustain_decay(uint8_t channel) const;
    void sustain_decay(uint8_t channel, uint8_t value);

    //
    // Per-row detune for one channel. 0 means no detune.
    //
    int8_t detune(uint8_t channel, std::size_t row) const;
    void detune(uint8_t channel, std::size_t row, int8_t value);

    //
    // Per-row skew for one channel. 0 means no skew; for the tri
    // engine, 1-8 selects a duty cycle.
    //
    uint8_t skew(uint8_t channel, std::size_t row) const;
    void skew(uint8_t channel, std::size_t row, uint8_t value);

    //
    // Note played on one of the extra channels (channel index 2 up
    // to channel_count() - 1; channels 0 and 1 are the owning
    // pattern's own channel1_note() / channel2_note()).
    //
    note extra_note(uint8_t channel, std::size_t row) const;
    void extra_note(uint8_t channel, std::size_t row, note n);

private:
    uint8_t channel_count_;
    std::vector<uint8_t> sustain_decay_;
    std::vector<std::vector<int8_t>> detune_;
    std::vector<std::vector<uint8_t>> skew_;
    std::vector<std::vector<note>> extra_notes_;
};

} // namespace bbsong

#endif // BBSONG_PATTERN_FX_H
