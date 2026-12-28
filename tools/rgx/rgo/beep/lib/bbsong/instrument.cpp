//
// Implements bbsong::phaser1_instrument.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "bbsong/instrument.h"

namespace bbsong {

phaser1_instrument::phaser1_instrument(uint8_t multiple, uint16_t detune, uint8_t phase)
    : multiple_(multiple), detune_(detune), phase_(phase) {}

uint8_t phaser1_instrument::multiple() const { return multiple_; }
void phaser1_instrument::multiple(uint8_t m) { multiple_ = m; }

uint16_t phaser1_instrument::detune() const { return detune_; }
void phaser1_instrument::detune(uint16_t d) { detune_ = d; }

uint8_t phaser1_instrument::phase() const { return phase_; }
void phaser1_instrument::phase(uint8_t p) { phase_ = p; }

} // namespace bbsong
