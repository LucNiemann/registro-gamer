//
// Implements the pattern row value types: note, percussion_hit, and
// sustain.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "bbsong/cell.h"

namespace bbsong {

note::note(uint8_t value) : value_(value) {}

note note::none() { return note(0xff); }
note note::rest() { return note(0x82); }
note note::at_semitone(uint8_t semitones_above_f_sharp_1) { return note(semitones_above_f_sharp_1); }
note note::raw(uint8_t value) { return note(value); }

uint8_t note::value() const { return value_; }
bool note::is_none() const { return value_ == 0xff; }
bool note::is_rest() const { return value_ == 0x82; }
bool note::is_pitched() const { return !is_none() && !is_rest(); }

percussion_hit::percussion_hit(uint8_t value) : value_(value) {}

percussion_hit percussion_hit::none() { return percussion_hit(0xff); }
percussion_hit percussion_hit::raw(uint8_t code) { return percussion_hit(code); }

uint8_t percussion_hit::value() const { return value_; }
bool percussion_hit::is_none() const { return value_ == 0xff; }
bool percussion_hit::is_hit() const { return value_ >= 0x81 && value_ != 0xff; }

sustain::sustain(uint8_t value) : value_(value) {}

sustain sustain::none() { return sustain(0xff); }
sustain sustain::raw(uint8_t value) { return sustain(value); }

uint8_t sustain::value() const { return value_; }
bool sustain::is_none() const { return value_ == 0xff; }

} // namespace bbsong
