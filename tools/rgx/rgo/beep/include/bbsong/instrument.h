//
// bbsong::phaser1_instrument represents one entry of a .bbsong
// file's :P1INSTR chunk: an instrument definition for the p1d and
// p1s (Phaser1) engines.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef BBSONG_INSTRUMENT_H
#define BBSONG_INSTRUMENT_H

#include <cstdint>

namespace bbsong {

class phaser1_instrument {
public:
    phaser1_instrument() = default;

    //
    // Parameters:
    //      multiple    - Frequency multiple, 0-16.
    //      detune      - Detune amount, 0-9999.
    //      phase       - Phase setting; every byte value is valid.
    //
    phaser1_instrument(uint8_t multiple, uint16_t detune, uint8_t phase);

    uint8_t multiple() const;
    void multiple(uint8_t m);

    uint16_t detune() const;
    void detune(uint16_t d);

    uint8_t phase() const;
    void phase(uint8_t p);

private:
    uint8_t multiple_ = 0;
    uint16_t detune_ = 0;
    uint8_t phase_ = 0;
};

} // namespace bbsong

#endif // BBSONG_INSTRUMENT_H
