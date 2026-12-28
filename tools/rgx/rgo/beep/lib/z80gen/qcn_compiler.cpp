//
// Compiles Beepola QCN songs for Shiru's public-domain QChan v2 player. The
// upstream player is embedded as reproducibly assembled bytes and each song
// is encoded in its documented four-channel row format.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "z80gen/qcn_compiler.h"

#include <algorithm>
#include <cstdint>
#include <stdexcept>
#include <string>
#include <vector>

#include "memory_patch.h"

namespace z80gen {
namespace {

constexpr uint16_t player_address = 0xc000;
constexpr uint16_t data_address = 0xc27c;
constexpr const char* player_hex =
    "217cc2cd09c0c300c0f37e2332a3c07e2332b8c07e2332cfc07e2332e6c02261c02100002216c122b5c022cbc022e2c07d3222c13227c1322fc13237c13255c1"
    "ed73a0c1db1fe61f3e0020023eb13297c1d9e5fde518091100001afe80c294c02100005e2356237ab3281f2261c01a328dc1131a3258c1131a3264c1131a3270"
    "c1131a327cc113c35ac05e2356ed5361c0c360c026c213b7280d6f4e2c46ed4316c13e103222c11a13b728106f4e2c46ed43b5c03100003e103227c11a13b728"
    "126f4e2c46ed43cbc0d9110000d93e10322fc11a13b728126f4e2c46ed43e2c0d9010000d93e103237c1ed5358c01afe81382113ed5358c0068090874f5f6f67"
    "0d20054be610d3fe7dc60bac6f7cc60cad6710ecaf110000082100000e40dd199fe60047399fe600b047d9fd199fe600d9b047d9099fe600d9b02809473e10d3"
    "fe7810fe2fc61147afd3fe10fe0dc21ec1221ac13e004fe60020072122c1b628013579e60020072127c1b628013579e6002007212fc1b628013579e600200721"
    "37c1b62801352155c134083cfe14da18c1db1f4fdbfe2fb1e61f2003c357c0310000fde1e1d9fbc9000000000000000000000000000000000000000000000000"
    "00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000"
    "0000f70006011501260137014a015d0172018801a001b801d301ee010c022b024c026f029402bb02e502110340037103a603dd03180456049804de0428057705"
    "ca0522068006e3064c07bb073008ad083109bd09510aee0a950b450c000dc60d980e760f61105a1163127b13a314dd152a178b18001a8c1b301d0000";

uint8_t hex_digit(char value) {
    if (value >= '0' && value <= '9') return static_cast<uint8_t>(value - '0');
    if (value >= 'a' && value <= 'f') return static_cast<uint8_t>(value - 'a' + 10);
    throw std::logic_error("invalid embedded QChan player image");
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

uint8_t qchan_note(const bbsong::note& note) {
    if (note.is_none()) return 0;
    if (note.is_rest()) return 122;
    uint8_t raw = note.value();
    int midi = raw >= 0x65 && raw <= 0x6a ? 24 + raw - 0x65 : 30 + raw;
    midi = std::clamp(midi, 24, 83);
    return static_cast<uint8_t>((midi - 24) * 2 + 2);
}

uint8_t decay(const bbsong::pattern& pattern, uint8_t channel) {
    static constexpr uint8_t values[8] = {1, 3, 7, 15, 31, 63, 127, 255};
    if (!pattern.has_extended_fx() ||
        channel >= pattern.extended_fx().channel_count()) return 1;
    uint8_t value = pattern.extended_fx().sustain_decay(channel);
    return values[value >= 1 && value <= 8 ? value - 1 : 0];
}

void validate_song(const bbsong::song& song) {
    if (song.song_engine() != bbsong::engine::qcn) {
        throw std::invalid_argument("qcn_compiler requires a QCN song");
    }
    if (song.pattern_count() == 0 || song.layout().empty()) {
        throw std::runtime_error("cannot compile an empty QChan song");
    }
    if (song.loop_start() >= song.layout().size()) {
        throw std::runtime_error("QChan loop_start is outside the layout");
    }
    for (uint8_t pattern : song.layout()) {
        if (pattern >= song.pattern_count()) {
            throw std::runtime_error("QChan layout references a missing pattern");
        }
    }
}

} // namespace

bbsong::engine qcn_compiler::target_engine() const { return bbsong::engine::qcn; }
std::string qcn_compiler::display_name() const { return "QChan"; }
bool qcn_compiler::needs_interrupt_vector_table() const { return false; }

compile_result qcn_compiler::compile(const bbsong::song& song,
                                     const compile_options& options) const {
    validate_song(song);

    std::vector<uint8_t> volumes(4, 15);
    if (!options.channel_volumes.empty()) {
        if (options.channel_volumes.size() != volumes.size()) {
            throw std::invalid_argument(
                "QChan requires exactly four channel volumes");
        }
        if (std::any_of(options.channel_volumes.begin(),
                        options.channel_volumes.end(),
                        [](uint8_t value) {
                            return value < 1 || value > 15;
                        })) {
            throw std::invalid_argument(
                "QChan channel volumes must be between 1 and 15");
        }
        volumes = options.channel_volumes;
    }

    compile_result result;
    result.memory.assign(address_space_size, 0);
    std::vector<uint8_t> player = decode_player();
    std::copy(player.begin(), player.end(), result.memory.begin() + player_address);
    // QChan loads the C2xx frequency-table page with `ld h,$c2` and takes
    // the low byte from a note value. Preserve that compact instruction while
    // allowing an assembly linker to relocate its high byte.
    detail::record_relocatable8(
        result.memory, result.source_relocations, 0xc095, 0xc200,
        source_relocation_kind::high_byte8);

    uint32_t pointer = data_address;
    for (uint8_t volume : volumes) {
        detail::poke8(result.memory, pointer++, volume);
    }
    uint32_t order_address = pointer;
    pointer += static_cast<uint32_t>(song.layout().size() * 2 + 4);
    std::vector<uint16_t> patterns(song.pattern_count());

    for (std::size_t index = 0; index < song.pattern_count(); ++index) {
        const bbsong::pattern& pattern = song[index];
        patterns[index] = static_cast<uint16_t>(pointer);
        detail::poke8(result.memory, pointer++, static_cast<uint8_t>(
            std::clamp<uint32_t>(pattern.tempo(), 1, 255)));
        for (uint8_t channel = 0; channel < 4; ++channel) {
            detail::poke8(result.memory, pointer++, decay(pattern, channel));
        }
        for (std::size_t row = 0; row < pattern.row_count(); ++row) {
            for (uint8_t channel = 0; channel < 4; ++channel) {
                detail::poke8(result.memory, pointer++,
                              qchan_note(note_at(pattern, channel, row)));
            }
            if (pattern.percussion(row).is_hit()) {
                detail::poke8(result.memory, pointer++, static_cast<uint8_t>(
                    0x81 + (pattern.percussion(row).value() - 0x81) % 12));
            }
        }
        detail::poke8(result.memory, pointer++, 0x80);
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
        throw std::runtime_error("compiled QChan song does not fit in 64K");
    }
    result.entry_point = player_address;
    result.stack_pointer = 0xbff0;
    result.row_tick_address = 0xc057;
    result.new_pattern_address = 0xc060;
    result.load_segments.push_back({player_address,
        std::vector<uint8_t>(result.memory.begin() + player_address,
                             result.memory.begin() + pointer), 0x100});
    result.source_regions = {
        {player_address, data_address - player_address,
         source_region_kind::engine_code, "qchan_player"},
        {data_address, pointer - data_address,
         source_region_kind::song_data, "music_data"}
    };
    return result;
}

} // namespace z80gen
