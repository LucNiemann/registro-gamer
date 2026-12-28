//
// bbsong::sequence is the song's :LAYOUT chunk: the ordered list of
// pattern indices that make up the playback order of a song. It is
// a small, vector-like container of raw pattern indices, one byte
// each in the file.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef BBSONG_SEQUENCE_H
#define BBSONG_SEQUENCE_H

#include <cstddef>
#include <cstdint>
#include <vector>

namespace bbsong {

class sequence {
public:
    using iterator = std::vector<uint8_t>::iterator;
    using const_iterator = std::vector<uint8_t>::const_iterator;

    sequence() = default;

    //
    // Append a pattern index to the end of the sequence.
    //
    void add(uint8_t pattern_index);

    //
    // Insert a pattern index before the step currently at index.
    //
    void insert(std::size_t index, uint8_t pattern_index);

    //
    // Remove the step at index.
    //
    void remove(std::size_t index);

    //
    // Remove every step.
    //
    void clear();

    //
    // Number of steps in the sequence.
    //
    std::size_t size() const;

    bool empty() const;

    uint8_t& operator[](std::size_t index);
    const uint8_t& operator[](std::size_t index) const;

    iterator begin();
    iterator end();
    const_iterator begin() const;
    const_iterator end() const;

private:
    std::vector<uint8_t> steps_;
};

} // namespace bbsong

#endif // BBSONG_SEQUENCE_H
