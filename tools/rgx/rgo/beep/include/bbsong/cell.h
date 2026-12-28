//
// The three small value types stored in one row of a .bbsong
// pattern's base channel data: a pitched note, a percussion hit,
// and a sustain/decay setting. Each wraps the single raw byte the
// file format stores for it and gives the handful of documented
// sentinel values a name, instead of callers comparing against
// magic numbers like 0xff or 0x82.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef BBSONG_CELL_H
#define BBSONG_CELL_H

#include <cstdint>

namespace bbsong {

//
// One channel 1 / channel 2 note cell. The bbsong format encodes a
// note as a single byte: 0x00 is F#1, and each increment raises the
// pitch by one semitone. Two byte values are reserved: 0xff means
// "no note" (the cell is empty) and 0x82 means "rest" (silence /
// note cut).
//
// A handful of engines that support notes below F#1 additionally
// repurpose the range 0x65-0x6a (which value() would otherwise read
// as an implausibly high 101-106 semitones above F#1) to mean the
// sub-base notes C-1 through F-1. That reinterpretation is engine
// specific and is not resolved by this type; callers working with
// such an engine should treat values in that range specially.
//
class note {
public:
    //
    // An empty cell: no note is present.
    //
    static note none();

    //
    // A rest: silence, or a cut of the currently sounding note.
    //
    static note rest();

    //
    // A pitched note, semitones above F#1 (0 = F#1, 1 = G1, ...).
    //
    // Notes:
    //      Values 0x82 (rest) and 0xff (none) are reserved by the
    //      format and cannot be produced by this factory; pass a
    //      value outside those to raw() instead if you specifically
    //      need one of them as a "semitone count".
    //
    static note at_semitone(uint8_t semitones_above_f_sharp_1);

    //
    // A note cell built directly from a raw file-format byte,
    // for values this type has no dedicated factory for.
    //
    static note raw(uint8_t value);

    //
    // The raw file-format byte.
    //
    uint8_t value() const;

    bool is_none() const;
    bool is_rest() const;

    //
    // True when the cell holds a playable pitch, i.e. neither
    // is_none() nor is_rest().
    //
    bool is_pitched() const;

private:
    explicit note(uint8_t value);

    uint8_t value_;
};

//
// One percussion channel cell. 0xff means "no percussion hit" on
// this row; any value from 0x81 upward selects a drum/percussion
// sound. The format does not document how raw values above 0x81
// map to specific sounds, so this type exposes the raw code rather
// than inventing a numbering scheme.
//
class percussion_hit {
public:
    //
    // An empty cell: no percussion hit on this row.
    //
    static percussion_hit none();

    //
    // A percussion hit identified by its raw file-format code.
    //
    // Parameters:
    //      code        - Percussion code, conventionally 0x81 or
    //                    higher.
    //
    static percussion_hit raw(uint8_t code);

    //
    // The raw file-format byte.
    //
    uint8_t value() const;

    bool is_none() const;

    //
    // True when value() is 0x81 or higher, the range the format
    // reserves for an actual percussion sound.
    //
    bool is_hit() const;

private:
    explicit percussion_hit(uint8_t value);

    uint8_t value_;
};

//
// One channel 1 / channel 2 "additional data" cell, holding a
// sustain setting. Ignored by the TMB engine. 0xff means "no
// data"; any other byte is an engine-defined sustain value.
//
class sustain {
public:
    //
    // An empty cell: no sustain data on this row.
    //
    static sustain none();

    //
    // A sustain cell holding a raw file-format value.
    //
    // Parameters:
    //      value       - Sustain value, 0x00-0xfe.
    //
    static sustain raw(uint8_t value);

    //
    // The raw file-format byte.
    //
    uint8_t value() const;

    bool is_none() const;

private:
    explicit sustain(uint8_t value);

    uint8_t value_;
};

} // namespace bbsong

#endif // BBSONG_CELL_H
