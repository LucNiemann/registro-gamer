//
// Parses the .bbsong binary/text hybrid format into a bbsong::song
// object. Private to the bbsong library implementation; not
// installed as a public header.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef BBSONG_DETAIL_READER_H
#define BBSONG_DETAIL_READER_H

#include <istream>

#include "bbsong/song.h"

namespace bbsong {
namespace detail {

//
// Read a complete .bbsong file from a binary input stream.
//
// Returns:
//      The parsed song.
//
// Notes:
//      Throws bbsong::io_error on any malformed header, chunk, or
//      property, or on an unrecognized chunk id.
//
song read_bbsong(std::istream& in);

} // namespace detail
} // namespace bbsong

#endif // BBSONG_DETAIL_READER_H
