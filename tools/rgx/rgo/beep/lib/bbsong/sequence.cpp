//
// Implements bbsong::sequence: an ordered container of pattern
// indices.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "bbsong/sequence.h"

namespace bbsong {

void sequence::add(uint8_t pattern_index) { steps_.push_back(pattern_index); }

void sequence::insert(std::size_t index, uint8_t pattern_index) {
    steps_.insert(steps_.begin() + static_cast<std::ptrdiff_t>(index), pattern_index);
}

void sequence::remove(std::size_t index) {
    steps_.erase(steps_.begin() + static_cast<std::ptrdiff_t>(index));
}

void sequence::clear() { steps_.clear(); }

std::size_t sequence::size() const { return steps_.size(); }
bool sequence::empty() const { return steps_.empty(); }

uint8_t& sequence::operator[](std::size_t index) { return steps_[index]; }
const uint8_t& sequence::operator[](std::size_t index) const { return steps_[index]; }

sequence::iterator sequence::begin() { return steps_.begin(); }
sequence::iterator sequence::end() { return steps_.end(); }
sequence::const_iterator sequence::begin() const { return steps_.begin(); }
sequence::const_iterator sequence::end() const { return steps_.end(); }

} // namespace bbsong
