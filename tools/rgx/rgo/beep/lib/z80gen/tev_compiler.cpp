//
// Implements the equal-volume Tritone variant. Its song stream is identical
// to standard Tritone, so the established compiler performs the encoding and
// this class substitutes the player assembled with NO_VOLUME defined.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "z80gen/tev_compiler.h"

#include <algorithm>
#include <cstdint>
#include <stdexcept>
#include <string>
#include <vector>

#include "z80gen/tri_compiler.h"

namespace z80gen {
namespace {

constexpr uint16_t player_address = 0xc000;

// Shiru's public-domain tritone.asm, assembled at $c009 with NO_VOLUME
// defined. The nine-byte prefix starts the player with data at $c1c7 and
// restarts it after a return. See tev/VENDORED.md.
constexpr const char* player_hex =
    "21c7c1cd09c0c300c0f32223c10e10fde5d9e5ed738fc1af676c2249c12250c12253c13259c13264c1326cc132a8c0db1fe61f3e0020023eb13288c1c322c121"
    "00007e23fe023809fe80387efeffca22c11601ba2817b72004474f18095fe60f474e237be6f03259c1ed4349c17e23ba2817b72004474f18095fe60f474e237b"
    "e6f03264c1ed4350c17e23ba2817b72004474f18095fe60f474e237be6f0326cc1ed4353c12240c037d245c13e0032a8c02a46c1116aff19eb38031101017ab7"
    "2001147bb720011c187e2240c087dd6fdd26000193c1dd09fe1c3e3732a8c0302501020078110110dd6e00cb40280c1d20095d087ddd86016f08aad3fe10ec0d"
    "c2ebc0c33fc00600606c1101107ea2d3fedda6001dd3fe2004dd5e012310eec33fc02100005e2356237ab328122223c1eb4e2346232240c0ed4346c1c33fc05e"
    "2356eb18e0110000010000210000d9110000310000d9097cfe809fd9a1d3fedd19dd7cfe809fa1d3fe397cfe809fa1d91dd3fec256c115c256c1afd3fe224cc1"
    "db1fe61f4fdbfe2fb1e61fca3fc0310000e1d9fde1fbc90101010201040108012020044004400804800880108010022002400216011602160416081610000100"
    "02000400080010";

uint8_t hex_digit(char value) {
    if (value >= '0' && value <= '9') return static_cast<uint8_t>(value - '0');
    if (value >= 'a' && value <= 'f') return static_cast<uint8_t>(value - 'a' + 10);
    throw std::logic_error("invalid embedded equal-volume Tritone player");
}

std::vector<uint8_t> decode_player() {
    std::string hex(player_hex);
    std::vector<uint8_t> result;
    result.reserve(hex.size() / 2);
    for (std::size_t index = 0; index < hex.size(); index += 2) {
        result.push_back(static_cast<uint8_t>(
            (hex_digit(hex[index]) << 4) | hex_digit(hex[index + 1])));
    }
    return result;
}

} // namespace

bbsong::engine tev_compiler::target_engine() const { return bbsong::engine::tev; }
std::string tev_compiler::display_name() const { return "Tritone (equal volumes)"; }
bool tev_compiler::needs_interrupt_vector_table() const { return false; }

compile_result tev_compiler::compile(const bbsong::song& song,
                                     const compile_options& options) const {
    if (song.song_engine() != bbsong::engine::tev) {
        throw std::invalid_argument("tev_compiler requires a TEV song");
    }

    // TEV deliberately shares TRI's byte-for-byte song-data format.
    bbsong::song standard(song);
    standard.song_engine(bbsong::engine::tri);
    compile_result result = tri_compiler().compile(standard, options);
    std::vector<uint8_t> player = decode_player();
    if (result.load_segments.empty() ||
        result.load_segments.front().address != player_address ||
        result.load_segments.front().bytes.size() < player.size()) {
        throw std::logic_error("Tritone compiler returned an incompatible image");
    }
    std::copy(player.begin(), player.end(),
              result.memory.begin() + player_address);
    std::copy(player.begin(), player.end(),
              result.load_segments.front().bytes.begin());
    if (!result.source_regions.empty()) {
        result.source_regions.front().name = "tritone_equal_player";
    }
    return result;
}

} // namespace z80gen
