//
// Implements bbsong::savage_ornament.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "bbsong/ornament.h"

namespace bbsong {

std::size_t savage_ornament::size() const { return offsets_.size(); }
bool savage_ornament::empty() const { return offsets_.empty(); }

void savage_ornament::add(int8_t semitone_offset) { offsets_.push_back(semitone_offset); }
void savage_ornament::clear() { offsets_.clear(); }

int8_t savage_ornament::operator[](std::size_t index) const { return offsets_[index]; }

savage_ornament::const_iterator savage_ornament::begin() const { return offsets_.begin(); }
savage_ornament::const_iterator savage_ornament::end() const { return offsets_.end(); }

bool savage_ornament::looped() const { return looped_; }
void savage_ornament::looped(bool loop) { looped_ = loop; }

} // namespace bbsong
