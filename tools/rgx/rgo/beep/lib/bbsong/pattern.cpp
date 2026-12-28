//
// Implements bbsong::pattern: the base note/percussion/sustain
// channels shared by every engine, plus attachment of the optional
// Savage and extended engine effect data.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "bbsong/pattern.h"

#include <utility>

namespace bbsong {

pattern::pattern(std::string name, std::size_t row_count) : name_(std::move(name)) {
    resize(row_count);
}

std::string pattern::name() const { return name_; }
void pattern::name(std::string n) { name_ = std::move(n); }

uint32_t pattern::tempo() const { return tempo_; }
void pattern::tempo(uint32_t t) { tempo_ = t; }

std::size_t pattern::row_count() const { return channel1_.size(); }

void pattern::resize(std::size_t row_count) {
    channel1_.resize(row_count, note::none());
    channel2_.resize(row_count, note::none());
    percussion_.resize(row_count, percussion_hit::none());
    channel1_sustain_.resize(row_count, sustain::none());
    channel2_sustain_.resize(row_count, sustain::none());

    if (savage_fx_) savage_fx_->resize(row_count);
    if (extended_fx_) extended_fx_->resize(row_count);
}

note pattern::channel1_note(std::size_t row) const { return channel1_[row]; }
void pattern::channel1_note(std::size_t row, note n) { channel1_[row] = n; }
note pattern::channel2_note(std::size_t row) const { return channel2_[row]; }
void pattern::channel2_note(std::size_t row, note n) { channel2_[row] = n; }

percussion_hit pattern::percussion(std::size_t row) const { return percussion_[row]; }
void pattern::percussion(std::size_t row, percussion_hit p) { percussion_[row] = p; }

sustain pattern::channel1_sustain(std::size_t row) const { return channel1_sustain_[row]; }
void pattern::channel1_sustain(std::size_t row, sustain s) { channel1_sustain_[row] = s; }
sustain pattern::channel2_sustain(std::size_t row) const { return channel2_sustain_[row]; }
void pattern::channel2_sustain(std::size_t row, sustain s) { channel2_sustain_[row] = s; }

bool pattern::has_savage_fx() const { return savage_fx_.has_value(); }
savage_pattern_fx& pattern::savage_fx() { return *savage_fx_; }
const savage_pattern_fx& pattern::savage_fx() const { return *savage_fx_; }

void pattern::set_savage_fx(savage_pattern_fx fx) {
    fx.resize(row_count());
    savage_fx_ = std::move(fx);
}

void pattern::clear_savage_fx() { savage_fx_.reset(); }

bool pattern::has_extended_fx() const { return extended_fx_.has_value(); }
extended_pattern_fx& pattern::extended_fx() { return *extended_fx_; }
const extended_pattern_fx& pattern::extended_fx() const { return *extended_fx_; }

void pattern::set_extended_fx(extended_pattern_fx fx) {
    fx.resize(row_count());
    extended_fx_ = std::move(fx);
}

void pattern::clear_extended_fx() { extended_fx_.reset(); }

} // namespace bbsong
