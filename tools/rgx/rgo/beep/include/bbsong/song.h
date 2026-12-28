//
// bbsong::song represents a complete .bbsong file: the song's title,
// author, and target sound engine (the :INFO chunk), its playback
// order and loop point (the :LAYOUT chunk), and its patterns (the
// :PATTERNDATA chunk, plus each pattern's own optional engine
// extension data). Engine-wide instrument and ornament tables that
// are not tied to a single pattern (:P1INSTR, :SVGORNAMENTS) live
// directly on the song.
//
// bbsong::song::load() parses a .bbsong file from disk and save()
// writes one back out, mirroring the midi library's file API.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//
// Format reference:
// https://freestuff.grok.co.uk/beepola/help/bbsong-fileformat.html
//
// Notes on the reference above:
//      This library only reads and writes the chunks the format
//      documents: :INFO, :LAYOUT, :PATTERNDATA, :P1INSTR,
//      :SVGORNAMENTS, :SVGPATTERNDATA, :SVGWARPDATA, and
//      :EXTPATTERNDATA. It does not attempt to preserve unknown
//      chunks found in a file, since the format gives no general
//      way to skip a chunk of unknown internal structure.
//
//      The reference page's own :P1INSTR and :SVGORNAMENTS sections
//      each show the other section's chunk ID string, an apparent
//      copy-paste error, since it is the only place in the whole
//      specification where a chunk's ID does not match its section
//      heading. This library writes and expects each chunk's ID to
//      match its section heading (":P1INSTR" for the Phaser1
//      instrument chunk, ":SVGORNAMENTS" for the Savage ornament
//      chunk), consistent with every other chunk in the format.
//

#ifndef BBSONG_SONG_H
#define BBSONG_SONG_H

#include <cstddef>
#include <cstdint>
#include <stdexcept>
#include <string>
#include <vector>

#include "bbsong/instrument.h"
#include "bbsong/ornament.h"
#include "bbsong/pattern.h"
#include "bbsong/sequence.h"
#include "bbsong/types.h"

namespace bbsong {

//
// Thrown by bbsong::song::load() and bbsong::song::save() when a
// file cannot be read, is not a valid .bbsong file, or cannot be
// written.
//
class io_error : public std::runtime_error {
public:
    explicit io_error(const std::string& what);
};

class song {
public:
    using iterator = std::vector<pattern>::iterator;
    using const_iterator = std::vector<pattern>::const_iterator;

    song() = default;

    //
    // Load a .bbsong file from disk.
    //
    // Returns:
    //      The parsed song.
    //
    // Notes:
    //      Throws bbsong::io_error if the file cannot be opened or
    //      is not a valid .bbsong file.
    //
    static song load(const std::string& path);

    //
    // Write this song to disk as a .bbsong file.
    //
    // Notes:
    //      Throws bbsong::io_error if the file cannot be written, or
    //      if a pattern's attached Savage or extended effect data
    //      does not have the same row count as the pattern itself.
    //
    void save(const std::string& path) const;

    std::string title() const;
    void title(std::string t);

    std::string author() const;
    void author(std::string a);

    //
    // Target sound engine. Determines which optional chunks
    // save() writes: phaser1_instruments() for p1d/p1s,
    // savage_ornaments() and each pattern's Savage effect data for
    // svg, and each pattern's extended effect data for hby/qcn/tri/ay.
    //
    engine song_engine() const;
    void song_engine(engine e);

    //
    // Sequence step the song loops back to after reaching the end
    // of layout().
    //
    uint32_t loop_start() const;
    void loop_start(uint32_t step);

    //
    // The song's playback order: an ordered list of pattern
    // indices into patterns().
    //
    sequence& layout();
    const sequence& layout() const;

    //
    // Append a new pattern and return a reference to it.
    //
    pattern& add_pattern(pattern p = pattern());

    std::size_t pattern_count() const;

    pattern& operator[](std::size_t index);
    const pattern& operator[](std::size_t index) const;

    iterator begin();
    iterator end();
    const_iterator begin() const;
    const_iterator end() const;

    //
    // Phaser1 instrument table (p1d/p1s engines). Empty for songs
    // that do not use an instrument table.
    //
    std::vector<phaser1_instrument>& phaser1_instruments();
    const std::vector<phaser1_instrument>& phaser1_instruments() const;

    //
    // Savage engine ornament table. Empty for songs that do not use
    // ornaments. By convention, ornament index 0 means "no
    // ornament" and should be left empty.
    //
    std::vector<savage_ornament>& savage_ornaments();
    const std::vector<savage_ornament>& savage_ornaments() const;

private:
    std::string title_;
    std::string author_;
    engine engine_ = engine::sfx;
    uint32_t loop_start_ = 0;
    sequence layout_;
    std::vector<pattern> patterns_;
    std::vector<phaser1_instrument> phaser1_instruments_;
    std::vector<savage_ornament> savage_ornaments_;
};

} // namespace bbsong

#endif // BBSONG_SONG_H
