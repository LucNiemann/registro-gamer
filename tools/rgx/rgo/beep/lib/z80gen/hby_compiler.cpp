//
// Compiles two-channel BBSong data to Shiru's Huby99 stream. Huby's player is
// only 99 bytes; a nine-byte wrapper supplies the data pointer and restarts
// the tune when the player returns at the end of its order list.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "z80gen/hby_compiler.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <stdexcept>
#include <string>
#include <vector>

#include "memory_patch.h"

namespace z80gen {
namespace {

constexpr uint16_t player_address = 0xc000;
constexpr uint16_t data_address = 0xc06c;
constexpr std::size_t rows_per_block = 8;
constexpr uint8_t drum_code = 0x2c;

constexpr const char* player_hex =
    "216cc0cd09c0c300c04e2346235e2356237e23b7c8e5d5c56e0602260029292919e56f10f6d9e1d106081a13d96757d97e23d96f5ffe2c2801af3246c0c1c5f3af1d20035d950015200254949fe610d3fedbfe2fe61f20050b78b120e3215827d9fb200210c4c1d1e128a5c9";

uint8_t hex_digit(char value) {
    if (value >= '0' && value <= '9') return static_cast<uint8_t>(value - '0');
    if (value >= 'a' && value <= 'f') return static_cast<uint8_t>(value - 'a' + 10);
    throw std::logic_error("invalid embedded Huby player image");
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

int midi_pitch(const bbsong::note& note) {
    uint8_t raw = note.value();
    if (raw >= 0x65 && raw <= 0x6a) return 24 + raw - 0x65;
    return 30 + raw;
}

uint8_t divider(const bbsong::note& note, int8_t detune) {
    if (!note.is_pitched()) return 0;
    // Huby's tracker octave labels are three octaves below concert MIDI
    // numbering. This matches xm2huby's first usable divider (C#1 in
    // Beepola, 277 Hz on the player), rather than silently muting its lower
    // documented notes because an 8-bit divider cannot hold them.
    double frequency = 440.0 *
        std::pow(2.0, (midi_pitch(note) + 36 - 69) / 12.0);
    long value = std::lround(3500000.0 / 59.0 / frequency) + detune;
    if (value < 1 || value > 255) return 0;
    if (value == drum_code) ++value;
    return static_cast<uint8_t>(value);
}

bbsong::note note_at(const bbsong::pattern& pattern, uint8_t channel,
                     std::size_t row) {
    return channel == 0 ? pattern.channel1_note(row) : pattern.channel2_note(row);
}

int8_t detune_at(const bbsong::pattern& pattern, uint8_t channel,
                 std::size_t row) {
    if (!pattern.has_extended_fx() ||
        channel >= pattern.extended_fx().channel_count()) return 0;
    return pattern.extended_fx().detune(channel, row);
}

struct order_pair {
    uint8_t first;
    uint8_t second;
};

using block = std::array<uint8_t, rows_per_block>;

uint8_t intern_block(std::vector<block>& blocks, const block& value) {
    auto match = std::find(blocks.begin(), blocks.end(), value);
    if (match != blocks.end()) {
        return static_cast<uint8_t>(std::distance(blocks.begin(), match) + 1);
    }
    if (blocks.size() >= 255) {
        throw std::runtime_error("Huby song needs more than 255 note blocks");
    }
    blocks.push_back(value);
    return static_cast<uint8_t>(blocks.size());
}

void validate_song(const bbsong::song& song) {
    if (song.song_engine() != bbsong::engine::hby) {
        throw std::invalid_argument("hby_compiler requires an HBY song");
    }
    if (song.pattern_count() == 0 || song.layout().empty()) {
        throw std::runtime_error("cannot compile an empty Huby song");
    }
    for (uint8_t pattern : song.layout()) {
        if (pattern >= song.pattern_count()) {
            throw std::runtime_error("Huby layout references a missing pattern");
        }
    }
}

} // namespace

bbsong::engine hby_compiler::target_engine() const { return bbsong::engine::hby; }
std::string hby_compiler::display_name() const { return "Huby"; }
bool hby_compiler::needs_interrupt_vector_table() const { return false; }

compile_result hby_compiler::compile(const bbsong::song& song,
                                     const compile_options& options) const {
    (void)options;
    validate_song(song);

    std::vector<block> blocks;
    std::vector<order_pair> order;
    bbsong::note active[2] = {bbsong::note::rest(), bbsong::note::rest()};
    double total_seconds = 0.0;
    std::size_t total_rows = 0;

    for (uint8_t pattern_index : song.layout()) {
        const bbsong::pattern& pattern = song[pattern_index];
        for (std::size_t start = 0; start < pattern.row_count();
             start += rows_per_block) {
            block channel_blocks[2] = {};
            for (std::size_t offset = 0; offset < rows_per_block; ++offset) {
                std::size_t row = start + offset;
                if (row >= pattern.row_count()) continue;
                for (uint8_t channel = 0; channel < 2; ++channel) {
                    bbsong::note note = note_at(pattern, channel, row);
                    if (!note.is_none()) active[channel] = note;
                    channel_blocks[channel][offset] =
                        divider(active[channel], detune_at(pattern, channel, row));
                }
                if (pattern.percussion(row).is_hit()) {
                    channel_blocks[0][offset] = drum_code;
                }
            }
            order.push_back({intern_block(blocks, channel_blocks[0]),
                             intern_block(blocks, channel_blocks[1])});
        }
        total_rows += pattern.row_count();
        // In the normalized BBSong model tempo 17 is a 0.12-second row.
        total_seconds += pattern.row_count() * pattern.tempo() * (0.12 / 17.0);
    }
    if (order.size() > 32767) {
        throw std::runtime_error("Huby order list exceeds its 16-bit address space");
    }

    double seconds_per_row = total_rows == 0 ? 0.12 :
        total_seconds / static_cast<double>(total_rows);
    uint32_t speed = static_cast<uint32_t>(std::lround(
        seconds_per_row * 3500000.0 / 118.0));
    speed = std::clamp<uint32_t>(speed, 1, 65535);

    compile_result result;
    result.memory.assign(address_space_size, 0);
    std::vector<uint8_t> player = decode_player();
    std::copy(player.begin(), player.end(), result.memory.begin() + player_address);

    uint32_t pointer = data_address;
    detail::poke16(result.memory, pointer, static_cast<uint16_t>(speed));
    pointer += 2;
    uint32_t block_address = pointer + order.size() * 2 + 1;
    detail::poke_relocatable16(
        result.memory, result.source_relocations, pointer,
        static_cast<uint16_t>(block_address - rows_per_block));
    pointer += 2;
    for (const order_pair& pair : order) {
        detail::poke8(result.memory, pointer++, pair.first);
        detail::poke8(result.memory, pointer++, pair.second);
    }
    detail::poke8(result.memory, pointer++, 0);
    for (const block& value : blocks) {
        for (uint8_t byte : value) detail::poke8(result.memory, pointer++, byte);
    }
    if (pointer > address_space_size) {
        throw std::runtime_error("compiled Huby song does not fit in 64K");
    }

    result.entry_point = player_address;
    result.stack_pointer = 0xbff0;
    result.row_tick_address = 0xc02a;
    result.new_pattern_address = 0xc010;
    result.load_segments.push_back({player_address,
        std::vector<uint8_t>(result.memory.begin() + player_address,
                             result.memory.begin() + pointer)});
    result.source_regions = {
        {player_address, data_address - player_address,
         source_region_kind::engine_code, "huby_player"},
        {data_address, pointer - data_address,
         source_region_kind::song_data, "music_data"}
    };
    return result;
}

} // namespace z80gen
