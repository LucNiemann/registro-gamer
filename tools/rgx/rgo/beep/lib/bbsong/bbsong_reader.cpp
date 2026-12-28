//
// Implements the .bbsong file parser: the file header, the mandatory
// :INFO, :LAYOUT, and :PATTERNDATA chunks, and the optional
// engine-specific extension chunks :P1INSTR, :SVGORNAMENTS,
// :SVGPATTERNDATA, :SVGWARPDATA, and :EXTPATTERNDATA.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "bbsong_reader.h"

#include <stdexcept>
#include <utility>

#include "io.h"

namespace bbsong {
namespace detail {

namespace {

fx_value read_fx_value(std::istream& in) {
    uint16_t raw = read_u16le(in);
    return raw >= 256 ? fx_value::none() : fx_value::at(static_cast<uint8_t>(raw));
}

void read_info_chunk(std::istream& in, song& s) {
    for (;;) {
        std::string token = read_cstring(in);
        if (token == ":END") return;

        std::string::size_type eq = token.find('=');
        if (eq == std::string::npos) continue; // unrecognized token: ignore

        std::string key = token.substr(0, eq);
        std::string value = token.substr(eq + 1);

        if (key == "Title") {
            s.title(value);
        } else if (key == "Author") {
            s.author(value);
        } else if (key == "Engine") {
            try {
                s.song_engine(engine_from_string(value));
            } catch (const std::invalid_argument& e) {
                throw io_error(e.what());
            }
        }
        // Any other property is ignored, per the format specification.
    }
}

void read_layout_chunk(std::istream& in, song& s) {
    s.loop_start(parse_uint(read_property(in, "LoopStart")));
    uint32_t length = parse_uint(read_property(in, "Length"));

    for (uint32_t i = 0; i < length; ++i) s.layout().add(read_u8(in));

    expect_cstring(in, ":END");
}

void read_pattern_data_chunk(std::istream& in, song& s) {
    uint32_t pattern_count = parse_uint(read_property(in, "PatternCount"));

    for (uint32_t i = 0; i < pattern_count; ++i) {
        std::string name = read_property(in, "PatternName");
        uint32_t length = read_u32le(in);
        uint32_t tempo = read_u32le(in);

        pattern p(name, length);
        p.tempo(tempo);

        for (uint32_t row = 0; row < length; ++row) p.channel1_note(row, note::raw(read_u8(in)));
        for (uint32_t row = 0; row < length; ++row) p.channel2_note(row, note::raw(read_u8(in)));
        for (uint32_t row = 0; row < length; ++row) p.percussion(row, percussion_hit::raw(read_u8(in)));
        for (uint32_t row = 0; row < length; ++row) p.channel1_sustain(row, sustain::raw(read_u8(in)));
        for (uint32_t row = 0; row < length; ++row) p.channel2_sustain(row, sustain::raw(read_u8(in)));

        s.add_pattern(std::move(p));
    }

    expect_cstring(in, ":END");
}

void read_p1instr_chunk(std::istream& in, song& s) {
    uint32_t count = parse_uint(read_property(in, "Length"));

    for (uint32_t i = 0; i < count; ++i) {
        uint8_t multiple = read_u8(in);
        uint16_t instrument_detune = read_u16le(in);
        uint8_t phase = read_u8(in);
        s.phaser1_instruments().push_back(phaser1_instrument(multiple, instrument_detune, phase));
    }

    expect_cstring(in, ":END");
}

void read_svg_ornaments_chunk(std::istream& in, song& s) {
    uint32_t count = parse_uint(read_property(in, "OrnamentCount"));

    for (uint32_t i = 0; i < count; ++i) {
        uint32_t length = read_u32le(in);
        savage_ornament orn;

        for (uint32_t j = 0; j < length; ++j) {
            uint8_t raw = read_u8(in);
            bool loop_bit = (raw & 0x80) != 0;
            uint8_t bits7 = raw & 0x7f;
            int8_t offset = (bits7 & 0x40) ? static_cast<int8_t>(bits7 | 0x80) : static_cast<int8_t>(bits7);
            orn.add(offset);
            if (j + 1 == length && loop_bit) orn.looped(true);
        }

        s.savage_ornaments().push_back(std::move(orn));
    }

    expect_cstring(in, ":END");
}

void require_matching_pattern(const song& s, uint32_t index, uint32_t length, const char* chunk_id) {
    if (index >= s.pattern_count()) {
        throw io_error(std::string(chunk_id) + " references pattern " + std::to_string(index) +
                        ", but :PATTERNDATA only defines " + std::to_string(s.pattern_count()) +
                        " pattern(s)");
    }
    if (length != s[index].row_count()) {
        throw io_error(std::string(chunk_id) + " pattern " + std::to_string(index) +
                        " has a different row count than :PATTERNDATA");
    }
}

void read_svg_pattern_data_chunk(std::istream& in, song& s) {
    uint32_t count = parse_uint(read_property(in, "PatternCount"));

    for (uint32_t i = 0; i < count; ++i) {
        uint32_t length = read_u32le(in);
        require_matching_pattern(s, i, length, ":SVGPATTERNDATA");

        savage_pattern_fx fx = s[i].has_savage_fx() ? s[i].savage_fx() : savage_pattern_fx();
        fx.resize(length);

        for (uint32_t row = 0; row < length; ++row) fx.channel1_glissando(row, read_fx_value(in));
        for (uint32_t row = 0; row < length; ++row) fx.channel2_glissando(row, read_fx_value(in));
        for (uint32_t row = 0; row < length; ++row) fx.channel1_skew(row, read_fx_value(in));
        for (uint32_t row = 0; row < length; ++row) fx.channel2_skew(row, read_fx_value(in));
        for (uint32_t row = 0; row < length; ++row) fx.channel1_skew_xor(row, read_fx_value(in));
        for (uint32_t row = 0; row < length; ++row) fx.channel2_skew_xor(row, read_fx_value(in));
        for (uint32_t row = 0; row < length; ++row) fx.channel1_ornament(row, read_fx_value(in));
        for (uint32_t row = 0; row < length; ++row) fx.channel2_ornament(row, read_fx_value(in));

        s[i].set_savage_fx(std::move(fx));
    }

    expect_cstring(in, ":END");
}

void read_svg_warp_data_chunk(std::istream& in, song& s) {
    uint32_t count = parse_uint(read_property(in, "PatternCount"));

    for (uint32_t i = 0; i < count; ++i) {
        uint32_t length = read_u32le(in);
        require_matching_pattern(s, i, length, ":SVGWARPDATA");

        savage_pattern_fx fx = s[i].has_savage_fx() ? s[i].savage_fx() : savage_pattern_fx();
        fx.resize(length);

        for (uint32_t row = 0; row < length; ++row) fx.channel1_fx_enabled(row, read_u8(in) != 0);
        for (uint32_t row = 0; row < length; ++row) fx.channel2_fx_enabled(row, read_u8(in) != 0);

        s[i].set_savage_fx(std::move(fx));
    }

    expect_cstring(in, ":END");
}

void read_ext_pattern_data_chunk(std::istream& in, song& s) {
    uint32_t channel_count = parse_uint(read_property(in, "ChannelCount"));
    uint32_t count = parse_uint(read_property(in, "PatternCount"));

    for (uint32_t i = 0; i < count; ++i) {
        uint32_t length = read_u32le(in);
        require_matching_pattern(s, i, length, ":EXTPATTERNDATA");

        extended_pattern_fx fx(static_cast<uint8_t>(channel_count));
        fx.resize(length);

        for (uint32_t ch = 0; ch < channel_count; ++ch)
            fx.sustain_decay(static_cast<uint8_t>(ch), read_u8(in));

        for (uint32_t ch = 0; ch < channel_count; ++ch)
            for (uint32_t row = 0; row < length; ++row)
                fx.detune(static_cast<uint8_t>(ch), row, static_cast<int8_t>(read_u8(in)));

        for (uint32_t ch = 0; ch < channel_count; ++ch)
            for (uint32_t row = 0; row < length; ++row)
                fx.skew(static_cast<uint8_t>(ch), row, read_u8(in));

        for (uint32_t ch = 2; ch < channel_count; ++ch)
            for (uint32_t row = 0; row < length; ++row)
                fx.extra_note(static_cast<uint8_t>(ch), row, note::raw(read_u8(in)));

        s[i].set_extended_fx(std::move(fx));
    }

    expect_cstring(in, ":END");
}

} // namespace

song read_bbsong(std::istream& in) {
    expect_cstring(in, "BBSONG");
    expect_cstring(in, "0001");

    song s;

    expect_cstring(in, ":INFO");
    read_info_chunk(in, s);

    expect_cstring(in, ":LAYOUT");
    read_layout_chunk(in, s);

    expect_cstring(in, ":PATTERNDATA");
    read_pattern_data_chunk(in, s);

    while (in.peek() != std::char_traits<char>::eof()) {
        std::string chunk_id = read_cstring(in);

        if (chunk_id == ":P1INSTR") {
            read_p1instr_chunk(in, s);
        } else if (chunk_id == ":SVGORNAMENTS") {
            read_svg_ornaments_chunk(in, s);
        } else if (chunk_id == ":SVGPATTERNDATA") {
            read_svg_pattern_data_chunk(in, s);
        } else if (chunk_id == ":SVGWARPDATA") {
            read_svg_warp_data_chunk(in, s);
        } else if (chunk_id == ":EXTPATTERNDATA") {
            read_ext_pattern_data_chunk(in, s);
        } else {
            throw io_error("unrecognized chunk '" + chunk_id + "'");
        }
    }

    return s;
}

} // namespace detail
} // namespace bbsong
