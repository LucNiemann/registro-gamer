//
// Implements bbsong::song: :INFO/:LAYOUT-level accessors and
// pattern/instrument/ornament container management, plus the
// load()/save() entry points that hand off to the .bbsong chunk
// reader and writer.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "bbsong/song.h"

#include <sstream>
#include <utility>

#include "bbsong_reader.h"

namespace bbsong {

io_error::io_error(const std::string& what) : std::runtime_error(what) {}

song song::load(const std::string& path) {
    std::istringstream in(path, std::ios::binary);   // (Registro Gamer) the contents, not a file name
    return detail::read_bbsong(in);
}

std::string song::title() const { return title_; }
void song::title(std::string t) { title_ = std::move(t); }

std::string song::author() const { return author_; }
void song::author(std::string a) { author_ = std::move(a); }

engine song::song_engine() const { return engine_; }
void song::song_engine(engine e) { engine_ = e; }

uint32_t song::loop_start() const { return loop_start_; }
void song::loop_start(uint32_t step) { loop_start_ = step; }

sequence& song::layout() { return layout_; }
const sequence& song::layout() const { return layout_; }

pattern& song::add_pattern(pattern p) {
    patterns_.push_back(std::move(p));
    return patterns_.back();
}

std::size_t song::pattern_count() const { return patterns_.size(); }

pattern& song::operator[](std::size_t index) { return patterns_[index]; }
const pattern& song::operator[](std::size_t index) const { return patterns_[index]; }

song::iterator song::begin() { return patterns_.begin(); }
song::iterator song::end() { return patterns_.end(); }
song::const_iterator song::begin() const { return patterns_.begin(); }
song::const_iterator song::end() const { return patterns_.end(); }

std::vector<phaser1_instrument>& song::phaser1_instruments() { return phaser1_instruments_; }
const std::vector<phaser1_instrument>& song::phaser1_instruments() const { return phaser1_instruments_; }

std::vector<savage_ornament>& song::savage_ornaments() { return savage_ornaments_; }
const std::vector<savage_ornament>& song::savage_ornaments() const { return savage_ornaments_; }

} // namespace bbsong
