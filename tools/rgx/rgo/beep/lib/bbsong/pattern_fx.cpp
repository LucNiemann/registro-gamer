//
// Implements the Savage and extended-channel per-pattern effect
// types: fx_value, savage_pattern_fx, and extended_pattern_fx.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "bbsong/pattern_fx.h"

namespace bbsong {

fx_value::fx_value(uint16_t raw) : raw_(raw) {}

fx_value fx_value::none() { return fx_value(256); }
fx_value fx_value::at(uint8_t amount) { return fx_value(amount); }

bool fx_value::is_none() const { return raw_ == 256; }
uint8_t fx_value::amount() const { return static_cast<uint8_t>(raw_); }

void savage_pattern_fx::resize(std::size_t row_count) {
    channel1_glissando_.resize(row_count, fx_value::none());
    channel2_glissando_.resize(row_count, fx_value::none());
    channel1_skew_.resize(row_count, fx_value::none());
    channel2_skew_.resize(row_count, fx_value::none());
    channel1_skew_xor_.resize(row_count, fx_value::none());
    channel2_skew_xor_.resize(row_count, fx_value::none());
    channel1_ornament_.resize(row_count, fx_value::none());
    channel2_ornament_.resize(row_count, fx_value::none());
    channel1_fx_enabled_.resize(row_count, false);
    channel2_fx_enabled_.resize(row_count, false);
}

std::size_t savage_pattern_fx::row_count() const { return channel1_glissando_.size(); }

fx_value savage_pattern_fx::channel1_glissando(std::size_t row) const { return channel1_glissando_[row]; }
void savage_pattern_fx::channel1_glissando(std::size_t row, fx_value v) { channel1_glissando_[row] = v; }
fx_value savage_pattern_fx::channel2_glissando(std::size_t row) const { return channel2_glissando_[row]; }
void savage_pattern_fx::channel2_glissando(std::size_t row, fx_value v) { channel2_glissando_[row] = v; }

fx_value savage_pattern_fx::channel1_skew(std::size_t row) const { return channel1_skew_[row]; }
void savage_pattern_fx::channel1_skew(std::size_t row, fx_value v) { channel1_skew_[row] = v; }
fx_value savage_pattern_fx::channel2_skew(std::size_t row) const { return channel2_skew_[row]; }
void savage_pattern_fx::channel2_skew(std::size_t row, fx_value v) { channel2_skew_[row] = v; }

fx_value savage_pattern_fx::channel1_skew_xor(std::size_t row) const { return channel1_skew_xor_[row]; }
void savage_pattern_fx::channel1_skew_xor(std::size_t row, fx_value v) { channel1_skew_xor_[row] = v; }
fx_value savage_pattern_fx::channel2_skew_xor(std::size_t row) const { return channel2_skew_xor_[row]; }
void savage_pattern_fx::channel2_skew_xor(std::size_t row, fx_value v) { channel2_skew_xor_[row] = v; }

fx_value savage_pattern_fx::channel1_ornament(std::size_t row) const { return channel1_ornament_[row]; }
void savage_pattern_fx::channel1_ornament(std::size_t row, fx_value v) { channel1_ornament_[row] = v; }
fx_value savage_pattern_fx::channel2_ornament(std::size_t row) const { return channel2_ornament_[row]; }
void savage_pattern_fx::channel2_ornament(std::size_t row, fx_value v) { channel2_ornament_[row] = v; }

bool savage_pattern_fx::channel1_fx_enabled(std::size_t row) const { return channel1_fx_enabled_[row]; }
void savage_pattern_fx::channel1_fx_enabled(std::size_t row, bool on) { channel1_fx_enabled_[row] = on; }
bool savage_pattern_fx::channel2_fx_enabled(std::size_t row) const { return channel2_fx_enabled_[row]; }
void savage_pattern_fx::channel2_fx_enabled(std::size_t row, bool on) { channel2_fx_enabled_[row] = on; }

extended_pattern_fx::extended_pattern_fx(uint8_t channel_count)
    : channel_count_(channel_count),
      sustain_decay_(channel_count, 0),
      detune_(channel_count),
      skew_(channel_count),
      extra_notes_(channel_count > 2 ? static_cast<std::size_t>(channel_count - 2) : 0) {}

uint8_t extended_pattern_fx::channel_count() const { return channel_count_; }

void extended_pattern_fx::resize(std::size_t row_count) {
    for (auto& channel : detune_) channel.resize(row_count, 0);
    for (auto& channel : skew_) channel.resize(row_count, 0);
    for (auto& channel : extra_notes_) channel.resize(row_count, note::none());
}

std::size_t extended_pattern_fx::row_count() const {
    return detune_.empty() ? 0 : detune_.front().size();
}

uint8_t extended_pattern_fx::sustain_decay(uint8_t channel) const { return sustain_decay_[channel]; }
void extended_pattern_fx::sustain_decay(uint8_t channel, uint8_t value) { sustain_decay_[channel] = value; }

int8_t extended_pattern_fx::detune(uint8_t channel, std::size_t row) const { return detune_[channel][row]; }
void extended_pattern_fx::detune(uint8_t channel, std::size_t row, int8_t value) { detune_[channel][row] = value; }

uint8_t extended_pattern_fx::skew(uint8_t channel, std::size_t row) const { return skew_[channel][row]; }
void extended_pattern_fx::skew(uint8_t channel, std::size_t row, uint8_t value) { skew_[channel][row] = value; }

note extended_pattern_fx::extra_note(uint8_t channel, std::size_t row) const {
    return extra_notes_[channel - 2][row];
}

void extended_pattern_fx::extra_note(uint8_t channel, std::size_t row, note n) {
    extra_notes_[channel - 2][row] = n;
}

} // namespace bbsong
