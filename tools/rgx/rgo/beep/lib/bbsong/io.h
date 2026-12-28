//
// Low-level primitives for the .bbsong file format: null-terminated
// strings, "key=value" properties, little-endian integers, and the
// ":END" chunk terminator every chunk shares. Private to the bbsong
// library implementation; not installed as a public header.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef BBSONG_DETAIL_IO_H
#define BBSONG_DETAIL_IO_H

#include <cstdint>
#include <istream>
#include <ostream>
#include <string>

namespace bbsong {
namespace detail {

//
// Read bytes up to and including the next 0x00, returning them
// without the terminating null.
//
// Notes:
//      Throws bbsong::io_error if the stream ends before a null
//      byte is found.
//
std::string read_cstring(std::istream& in);

//
// Write s followed by a single 0x00.
//
void write_cstring(std::ostream& out, const std::string& s);

//
// Read a null-terminated string and require it to equal expected
// exactly (used for chunk IDs and the ":END" terminator).
//
// Notes:
//      Throws bbsong::io_error on mismatch.
//
void expect_cstring(std::istream& in, const std::string& expected);

//
// One decoded "key=value" property line.
//
struct property {
    std::string key;
    std::string value;
};

//
// Read a null-terminated string and split it on its first '=' into
// a key and value.
//
// Notes:
//      Throws bbsong::io_error if the string has no '='.
//
property read_property(std::istream& in);

//
// Read a property and require its key to equal expected_key.
//
// Returns:
//      The property's value.
//
// Notes:
//      Throws bbsong::io_error if the key does not match.
//
std::string read_property(std::istream& in, const std::string& expected_key);

//
// Write "key=value" followed by a single 0x00.
//
void write_property(std::ostream& out, const std::string& key, const std::string& value);

//
// Write "key=value" followed by a single 0x00, formatting value as
// an ASCII decimal integer.
//
void write_property(std::ostream& out, const std::string& key, uint32_t value);

//
// Parse a property value as an ASCII decimal unsigned integer.
//
// Notes:
//      Throws bbsong::io_error if value is not a valid non-negative
//      integer.
//
uint32_t parse_uint(const std::string& value);

uint8_t read_u8(std::istream& in);
void write_u8(std::ostream& out, uint8_t value);

uint16_t read_u16le(std::istream& in);
void write_u16le(std::ostream& out, uint16_t value);

uint32_t read_u32le(std::istream& in);
void write_u32le(std::ostream& out, uint32_t value);

} // namespace detail
} // namespace bbsong

#endif // BBSONG_DETAIL_IO_H
