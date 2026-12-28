//
// bbsong::savage_ornament represents one entry of a .bbsong file's
// :SVGORNAMENTS chunk: a Savage engine arpeggio, a short sequence
// of note offsets played in place of a single held note (e.g. the
// offsets 0, 4, 7 play a major chord arpeggio from the root note).
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef BBSONG_ORNAMENT_H
#define BBSONG_ORNAMENT_H

#include <cstddef>
#include <cstdint>
#include <vector>

namespace bbsong {

class savage_ornament {
public:
    using const_iterator = std::vector<int8_t>::const_iterator;

    savage_ornament() = default;

    //
    // Number of offsets in the ornament.
    //
    std::size_t size() const;
    bool empty() const;

    //
    // Append a note offset, in semitones from the root note.
    //
    // Notes:
    //      The file format stores offsets in a 7-bit field, so the
    //      valid range is -64 to 63.
    //
    void add(int8_t semitone_offset);

    void clear();

    int8_t operator[](std::size_t index) const;

    const_iterator begin() const;
    const_iterator end() const;

    //
    // True when playback should loop back to the start of the
    // ornament after its last offset, rather than stop.
    //
    bool looped() const;
    void looped(bool loop);

private:
    std::vector<int8_t> offsets_;
    bool looped_ = false;
};

} // namespace bbsong

#endif // BBSONG_ORNAMENT_H
