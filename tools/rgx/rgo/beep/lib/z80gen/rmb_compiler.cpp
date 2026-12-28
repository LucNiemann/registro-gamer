//
// Compiles two-channel BBSong data to Chris Cowley's ROMBeep format. The
// compact player intentionally calls routines in the 48K Spectrum ROM, so
// this backend targets real machines and full Spectrum emulators rather than
// a bare Z80 address space.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "z80gen/rmb_compiler.h"

#include <algorithm>
#include <cstdint>
#include <stdexcept>
#include <string>
#include <vector>

#include "memory_patch.h"
#include "sfx/player_image.h"

namespace z80gen {
namespace {

constexpr uint16_t player_address = 0x8000;
constexpr uint16_t data_address = 0x80ad;

// Beepola's ROMBeep playback image at $8000, ending with the TEMPO variable
// at $80ac. MUSICDATA begins at $80ad and is generated below.
constexpr const char* player_hex =
    "21ad807e323880237e32348023223d802250803efe322c80cd2e80ed56fbcd4f80afdbfee61ffe1f28f4fbc900053a2c803c3cfe1220023e00322c8021af805f1600195e23561a32ac803e01322d8021af803a2c805f1600195e23563a2d806f260019567aa728c6235e3a2d803c3c322d803aac8047c5d57acd8780d1d57bcd8780d1c110f0c93d281af5ef34eb23d70a3d38f13ccd282d3e3ccd282def0338cdf803c9767606ff0a10fdc905";

uint8_t hex_digit(char value) {
    if (value >= '0' && value <= '9') return static_cast<uint8_t>(value - '0');
    if (value >= 'a' && value <= 'f') return static_cast<uint8_t>(value - 'a' + 10);
    throw std::logic_error("invalid embedded ROMBeep player image");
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

uint8_t rom_note(const bbsong::note& note) {
    if (!note.is_pitched()) return 1;
    uint8_t raw = note.value();
    if (raw >= 0x65 && raw <= 0x6a) return static_cast<uint8_t>(raw - 0x65 + 60);
    if (raw < 60) return static_cast<uint8_t>(raw + 66);
    return 1;
}

void validate_song(const bbsong::song& song) {
    if (song.song_engine() != bbsong::engine::rmb) {
        throw std::invalid_argument("rmb_compiler requires an RMB song");
    }
    if (song.pattern_count() == 0 || song.layout().empty()) {
        throw std::runtime_error("cannot compile an empty ROMBeep song");
    }
    if (song.layout().size() > 127 || song.loop_start() >= song.layout().size()) {
        throw std::runtime_error("ROMBeep layout or loop point is out of range");
    }
    for (uint8_t pattern : song.layout()) {
        if (pattern >= song.pattern_count()) {
            throw std::runtime_error("ROMBeep layout references a missing pattern");
        }
    }
}

} // namespace

bbsong::engine rmb_compiler::target_engine() const { return bbsong::engine::rmb; }
std::string rmb_compiler::display_name() const { return "ROMBeep"; }
bool rmb_compiler::needs_interrupt_vector_table() const { return false; }

compile_result rmb_compiler::compile(const bbsong::song& song,
                                     const compile_options& options) const {
    (void)options;
    validate_song(song);

    compile_result result;
    // The load segment remains ROM-free, but the full memory snapshot used by
    // beplay includes the same 48K ROM image as Beepola's emulator snapshot.
    result.memory.assign(sfx::player_image,
                         sfx::player_image + sfx::player_image_size);
    std::vector<uint8_t> player = decode_player();
    std::copy(player.begin(), player.end(), result.memory.begin() + player_address);

    uint32_t pointer = data_address;
    detail::poke8(result.memory, pointer++,
                  static_cast<uint8_t>(song.loop_start() * 2));
    detail::poke8(result.memory, pointer++,
                  static_cast<uint8_t>(song.layout().size() * 2));
    uint32_t order_address = pointer;
    pointer += static_cast<uint32_t>(song.layout().size() * 2);
    std::vector<uint16_t> patterns(song.pattern_count(), 0);

    for (uint8_t pattern_index : song.layout()) {
        if (patterns[pattern_index] != 0) continue;
        const bbsong::pattern& pattern = song[pattern_index];
        patterns[pattern_index] = static_cast<uint16_t>(pointer);
        uint32_t tempo = pattern.tempo() >= 17 ? 1 : 17 - pattern.tempo();
        detail::poke8(result.memory, pointer++, static_cast<uint8_t>(tempo));
        for (std::size_t row = 0; row < pattern.row_count(); ++row) {
            detail::poke8(result.memory, pointer++, rom_note(pattern.channel1_note(row)));
            detail::poke8(result.memory, pointer++, rom_note(pattern.channel2_note(row)));
        }
        detail::poke8(result.memory, pointer++, 0);
    }
    for (std::size_t step = 0; step < song.layout().size(); ++step) {
        detail::poke_relocatable16(
            result.memory, result.source_relocations,
            order_address + step * 2, patterns[song.layout()[step]]);
    }
    if (pointer > address_space_size) {
        throw std::runtime_error("compiled ROMBeep song does not fit in 64K");
    }

    result.entry_point = player_address;
    result.stack_pointer = 0x7ff0;
    result.row_tick_address = 0x804f;
    result.new_pattern_address = 0x802e;
    result.load_segments.push_back({player_address,
        std::vector<uint8_t>(result.memory.begin() + player_address,
                             result.memory.begin() + pointer)});
    result.source_regions = {
        {player_address, data_address - player_address,
         source_region_kind::engine_code, "rombeep_player"},
        {data_address, pointer - data_address,
         source_region_kind::song_data, "music_data"}
    };
    return result;
}

} // namespace z80gen
