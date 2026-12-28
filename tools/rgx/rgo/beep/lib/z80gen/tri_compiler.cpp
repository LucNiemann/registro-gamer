//
// Compiles Beepola TRI songs for Shiru's public-domain Tritone v2 player.
// The upstream player is embedded as reproducibly assembled bytes and each
// song is encoded in the player's documented three-channel stream format.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "z80gen/tri_compiler.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <stdexcept>
#include <string>
#include <vector>

#include "memory_patch.h"

namespace z80gen {
namespace {

constexpr uint16_t player_address = 0xc000;
constexpr uint16_t data_address = 0xc1c7;

// Assembled from Shiru's original tritone.asm at ORG $c000. The nine-byte
// prefix loads HL with data_address, calls tritone.play, and restarts after a
// return. See tri/VENDORED.md.
constexpr const char* player_hex =
    "21c7c1cd09c0c300c0f32223c10e10fde5d9e5ed738fc1af676c2249c12250c12253c1325ac13264c1326cc132a8c0db1fe61f3e0020023eb13288c1c322c121"
    "00007e23fe023809fe80387efeffca22c11601ba2817b72004474f18095fe60f474e237be6f0325ac1ed4349c17e23ba2817b72004474f18095fe60f474e237b"
    "e6f03264c1ed4350c17e23ba2817b72004474f18095fe60f474e237be6f0326cc1ed4353c12240c037d245c13e0032a8c02a46c1116aff19eb38031101017ab7"
    "2001147bb720011c187e2240c087dd6fdd26000193c1dd09fe1c3e3732a8c0302501020078110110dd6e00cb40280c1d20095d087ddd86016f08aad3fe10ec0d"
    "c2ebc0c33fc00600606c1101107ea2d3fedda6001dd3fe2004dd5e012310eec33fc02100005e2356237ab328122223c1eb4e2346232240c0ed4346c1c33fc05e"
    "2356eb18e0110000010000210000d9110000310000d9097cd9fe809fa1dd19d3fedd7cfe809fa1d3fe397cfe809fa1d91dd3fec256c115c256c1afd3fe224cc1"
    "db1fe61f4fdbfe2fb1e61fca3fc0310000e1d9fde1fbc90101010201040108012020044004400804800880108010022002400216011602160416081610000100"
    "02000400080010";

uint8_t hex_digit(char value) {
    if (value >= '0' && value <= '9') return static_cast<uint8_t>(value - '0');
    if (value >= 'a' && value <= 'f') return static_cast<uint8_t>(value - 'a' + 10);
    throw std::logic_error("invalid embedded Tritone player image");
}

std::vector<uint8_t> decode_player() {
    std::string hex(player_hex);
    std::vector<uint8_t> bytes;
    bytes.reserve(hex.size() / 2);
    for (std::size_t i = 0; i < hex.size(); i += 2) {
        bytes.push_back(static_cast<uint8_t>((hex_digit(hex[i]) << 4) |
                                             hex_digit(hex[i + 1])));
    }
    return bytes;
}

int midi_pitch(const bbsong::note& note) {
    uint8_t raw = note.value();
    if (raw >= 0x65 && raw <= 0x6a) return 24 + raw - 0x65;
    return 30 + raw;
}

uint16_t tritone_counter(const bbsong::note& note, int8_t detune) {
    // One phase increment is applied during every 153-T-state sound loop.
    // BBSong carries an absolute MIDI pitch, so calculate its accumulator
    // step directly. Shiru's XM converter uses a pre-scaled tracker table;
    // retaining its additional /8 here made imported MIDI four times too
    // low (two octaves).
    double frequency = 440.0 * std::pow(
        2.0, (midi_pitch(note) - 69) / 12.0);
    long counter = std::lround(
        frequency * 65536.0 * 153.0 / 3500000.0);
    counter += detune;
    return static_cast<uint16_t>(std::clamp<long>(counter, 1, 4095));
}

const bbsong::note note_at(const bbsong::pattern& pattern, uint8_t channel,
                           std::size_t row) {
    if (channel == 0) return pattern.channel1_note(row);
    if (channel == 1) return pattern.channel2_note(row);
    if (pattern.has_extended_fx() &&
        channel < pattern.extended_fx().channel_count()) {
        return pattern.extended_fx().extra_note(channel, row);
    }
    return bbsong::note::none();
}

uint8_t drum_code(const bbsong::percussion_hit& hit) {
    if (!hit.is_hit()) return 0;
    return static_cast<uint8_t>(2 + (hit.value() - 0x81) % 24);
}

void validate_song(const bbsong::song& song) {
    if (song.song_engine() != bbsong::engine::tri) {
        throw std::invalid_argument("tri_compiler requires a TRI song");
    }
    if (song.pattern_count() == 0 || song.layout().empty()) {
        throw std::runtime_error("cannot compile an empty Tritone song");
    }
    if (song.loop_start() >= song.layout().size()) {
        throw std::runtime_error("Tritone loop_start is outside the layout");
    }
    for (uint8_t pattern : song.layout()) {
        if (pattern >= song.pattern_count()) {
            throw std::runtime_error("Tritone layout references a missing pattern");
        }
    }
}

} // namespace

bbsong::engine tri_compiler::target_engine() const { return bbsong::engine::tri; }
std::string tri_compiler::display_name() const { return "Tritone"; }
bool tri_compiler::needs_interrupt_vector_table() const { return false; }

compile_result tri_compiler::compile(const bbsong::song& song,
                                     const compile_options& options) const {
    (void)options;
    validate_song(song);

    compile_result result;
    result.memory.assign(address_space_size, 0);
    std::vector<uint8_t> player = decode_player();
    std::copy(player.begin(), player.end(), result.memory.begin() + player_address);

    uint32_t pointer = data_address;
    uint32_t order_address = pointer;
    pointer += static_cast<uint32_t>(song.layout().size() * 2 + 4);
    std::vector<uint16_t> patterns(song.pattern_count());

    for (std::size_t index = 0; index < song.pattern_count(); ++index) {
        const bbsong::pattern& pattern = song[index];
        patterns[index] = static_cast<uint16_t>(pointer);
        uint32_t speed = std::min<uint32_t>(65535, 256 + pattern.tempo() * 160);
        detail::poke16(result.memory, pointer, static_cast<uint16_t>(speed));
        pointer += 2;

        uint8_t duties[3] = {1, 1, 1};
        for (std::size_t row = 0; row < pattern.row_count(); ++row) {
            uint8_t drum = drum_code(pattern.percussion(row));
            if (drum != 0) detail::poke8(result.memory, pointer++, drum);

            for (uint8_t channel = 0; channel < 3; ++channel) {
                bbsong::note note = note_at(pattern, channel, row);
                int8_t detune = 0;
                if (pattern.has_extended_fx() &&
                    channel < pattern.extended_fx().channel_count()) {
                    uint8_t skew = pattern.extended_fx().skew(channel, row);
                    if (skew >= 1 && skew <= 8) duties[channel] = skew;
                    detune = pattern.extended_fx().detune(channel, row);
                }
                if (note.is_none()) {
                    detail::poke8(result.memory, pointer++, 1);
                } else if (note.is_rest()) {
                    detail::poke8(result.memory, pointer++, 0);
                } else {
                    uint16_t counter = tritone_counter(note, detune);
                    uint8_t high = static_cast<uint8_t>(
                        0x80 | ((duties[channel] - 1) << 4) | (counter >> 8));
                    detail::poke8(result.memory, pointer++, high);
                    detail::poke8(result.memory, pointer++, static_cast<uint8_t>(counter));
                }
            }
        }
        detail::poke8(result.memory, pointer++, 0xff);
    }

    for (std::size_t index = 0; index < song.layout().size(); ++index) {
        detail::poke_relocatable16(
            result.memory, result.source_relocations,
            order_address + index * 2, patterns[song.layout()[index]]);
    }
    uint32_t trailer = order_address + song.layout().size() * 2;
    detail::poke16(result.memory, trailer, 0);
    detail::poke_relocatable16(
        result.memory, result.source_relocations, trailer + 2,
        static_cast<uint16_t>(order_address + song.loop_start() * 2));

    if (pointer > address_space_size) {
        throw std::runtime_error("compiled Tritone song does not fit in 64K");
    }
    result.entry_point = player_address;
    result.stack_pointer = 0xbff0;
    result.row_tick_address = 0xc03f;
    result.new_pattern_address = 0xc122;
    result.load_segments.push_back({player_address,
        std::vector<uint8_t>(result.memory.begin() + player_address,
                             result.memory.begin() + pointer)});
    result.source_regions = {
        {player_address, data_address - player_address,
         source_region_kind::engine_code, "tritone_player"},
        {data_address, pointer - data_address,
         source_region_kind::song_data, "music_data"}
    };
    return result;
}

} // namespace z80gen
