//
// Implements the low-level .bbsong primitives: null-terminated
// string and property I/O, and little-endian integer I/O.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "io.h"

#include <algorithm>
#include <cctype>

#include "bbsong/song.h" // for bbsong::io_error

namespace bbsong {
namespace detail {

std::string read_cstring(std::istream& in) {
    std::string s;
    for (;;) {
        int c = in.get();
        if (c == std::char_traits<char>::eof())
            throw io_error("unexpected end of stream while reading a string");
        if (c == 0) return s;
        s.push_back(static_cast<char>(c));
    }
}

void write_cstring(std::ostream& out, const std::string& s) {
    out.write(s.data(), static_cast<std::streamsize>(s.size()));
    out.put('\0');
}

void expect_cstring(std::istream& in, const std::string& expected) {
    std::string actual = read_cstring(in);
    if (actual != expected)
        throw io_error("expected '" + expected + "', found '" + actual + "'");
}

property read_property(std::istream& in) {
    std::string line = read_cstring(in);
    std::string::size_type eq = line.find('=');
    if (eq == std::string::npos)
        throw io_error("malformed property, missing '=': '" + line + "'");
    return property{line.substr(0, eq), line.substr(eq + 1)};
}

std::string read_property(std::istream& in, const std::string& expected_key) {
    property p = read_property(in);
    if (p.key != expected_key)
        throw io_error("expected property '" + expected_key + "', found '" + p.key + "'");
    return p.value;
}

void write_property(std::ostream& out, const std::string& key, const std::string& value) {
    write_cstring(out, key + "=" + value);
}

void write_property(std::ostream& out, const std::string& key, uint32_t value) {
    write_property(out, key, std::to_string(value));
}

uint32_t parse_uint(const std::string& value) {
    if (value.empty() || !std::all_of(value.begin(), value.end(),
                                       [](unsigned char c) { return std::isdigit(c) != 0; }))
        throw io_error("expected a non-negative integer, found '" + value + "'");
    try {
        return static_cast<uint32_t>(std::stoul(value));
    } catch (const std::exception&) {
        throw io_error("integer value out of range: '" + value + "'");
    }
}

uint8_t read_u8(std::istream& in) {
    int c = in.get();
    if (c == std::char_traits<char>::eof())
        throw io_error("unexpected end of stream while reading a byte");
    return static_cast<uint8_t>(c);
}

void write_u8(std::ostream& out, uint8_t value) {
    out.put(static_cast<char>(value));
}

uint16_t read_u16le(std::istream& in) {
    unsigned char b[2];
    in.read(reinterpret_cast<char*>(b), 2);
    if (!in) throw io_error("unexpected end of stream while reading a 16-bit value");
    return static_cast<uint16_t>(b[0] | (static_cast<uint16_t>(b[1]) << 8));
}

void write_u16le(std::ostream& out, uint16_t value) {
    out.put(static_cast<char>(value & 0xff));
    out.put(static_cast<char>((value >> 8) & 0xff));
}

uint32_t read_u32le(std::istream& in) {
    unsigned char b[4];
    in.read(reinterpret_cast<char*>(b), 4);
    if (!in) throw io_error("unexpected end of stream while reading a 32-bit value");
    return static_cast<uint32_t>(b[0]) | (static_cast<uint32_t>(b[1]) << 8) |
           (static_cast<uint32_t>(b[2]) << 16) | (static_cast<uint32_t>(b[3]) << 24);
}

void write_u32le(std::ostream& out, uint32_t value) {
    out.put(static_cast<char>(value & 0xff));
    out.put(static_cast<char>((value >> 8) & 0xff));
    out.put(static_cast<char>((value >> 16) & 0xff));
    out.put(static_cast<char>((value >> 24) & 0xff));
}

} // namespace detail
} // namespace bbsong
