//
// Compiles one-channel BBSong data to Beepola's Plip Plop scripting format.
// The embedded player was exported by official Beepola 1.08.01 and assembled
// at its fixed address; the generated stream uses its documented pattern
// subroutine, drum-pattern, and loop commands.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "z80gen/plp_compiler.h"

#include <algorithm>
#include <cstdint>
#include <optional>
#include <stdexcept>
#include <string>
#include <vector>

#include "memory_patch.h"
#include "sfx/player_image.h"

namespace z80gen {
namespace {

constexpr uint16_t player_address = 0x9c40;
constexpr uint16_t data_address = 0xa02b;
constexpr uint8_t command_jsr = 49;
constexpr uint8_t command_jmp = 51;
constexpr uint8_t command_set_drum = 59;
constexpr uint8_t command_return = 255;
constexpr uint8_t drum_end = 133;

constexpr const char* player_hex =
    "f3d9e5cd609ced5e3efeed47212ba0ed735a9ccd769df3ed56310000e1d9fbc92100fe1101fe01000136ffedb021ffff361821f4ff36c3c90000b4037e034c031e03f002c6029e027902550234021402f601da01bf01a6018f01780163014f013c012b011a010a01fb00ed00e000d300c700bc00b200a800"
    "9e0095008d0085007e00760070006a0064005e00590054004f004b00460043003f00539f5f9f659f769f9e9fb59fc99f24a0029f0a9f109f1e9f419f4d9faa9ed79ec09eec9e169d369d469d669d169d369d469d669d00000000000000000000000000000000000000000000000000000000000000000000"
    "000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000007e32eb9d32329e23f3e5212d9e22f5ff21069d11fe9c010800edb0e1af320e9d32bd9d3c320f9d7e23feffc8fe31d921789c"
    "380fc63116005f197e23666fcd9b9e18e4b7281ec6008721789c16005f194e2346ed43129dd97e23d93d6ffbcdf39d231805d97e23d96fcde69df3d918b7fbafdbfe2f00e61f28f6c3569cfbaf0850591bed430c9eed53209ecb3acb1b0b78b1c2199e01000008c610f600d3fe08c3199e1b7ab3c2059e11"
    "000008c610f600d3fe08c3059ef5afdbfe2f00e61fc2569c3a0e9db728133a0f9d3d320f9d200af1dd21599edde5fbed4d2d2001f1f1fbed4df5c5d52d20012ce5219c9e22f5fffb2a109d7e23b7f27b9ee67febc672cd8e9e18f04fe61f3d320f9d79070707e6038722109dc67e21789cd55f1600197e23"
    "666fd1e9212d9e22f5ffdde1e1d1c1c3519e0e004110fe3e10f600d3fe0c0c4110fe3e00d3fe18ec0e3f4110fe3e10f600d3fe790f4f4710fe3e00d3fe18eb21180f4610fe3e10d3fe234610fe3e00d3fe2318ee0e004110fe3e10d3fe79c6044f4710fe3e00d3fe18eceb5e235623eb182aeb7e23666fc9"
    "1a132a049d772c22049d6b6218162a049d2b35200922049dd5cd419fe1c9ebcd419f5d54e52a029d732c722c22029de1c92a029d2d562d5e22029debc9af320e9debc9d97e23e5666fcd9d9de123c9d97e23666fc9d97e23feffc85f5623e5ebcd9d9de118f0d97e23d92a009d772c22009dd95d54e52afe"
    "9c732c722c22fe9ce1c92afe9c2d562d5e22fe9cebc92a009d2d352808d9cd929f5d5418d822009dcd929fd9c9d97e23320f9d5e235623ed53109d3eff320e9dc9d97e234e234623c5d9c1875f160021789c195e2356ed53149dc52a129d79b7f217a0856f7c3fde0067af32fd9f4d442a149ded423f3804"
    "ed4b149ded43129d2e01cdf39d3e00d3fef3c110cdd9c9856f7cce00673e3f32fd9f18d2d97e2332bd9dc9";

uint8_t hex_digit(char value) {
    if (value >= '0' && value <= '9') return static_cast<uint8_t>(value - '0');
    if (value >= 'a' && value <= 'f') return static_cast<uint8_t>(value - 'a' + 10);
    throw std::logic_error("invalid embedded Plip Plop player image");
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

uint8_t plip_note(const bbsong::note& note) {
    if (!note.is_pitched()) return 0;
    uint8_t raw = note.value();
    if (raw >= 0x68 && raw <= 0x6a) return static_cast<uint8_t>(raw - 0x67);
    if (raw <= 44) return static_cast<uint8_t>(raw + 4);
    return 0;
}

uint8_t row_duration(const bbsong::pattern& pattern) {
    return static_cast<uint8_t>(std::clamp<int>(
        22 - static_cast<int>(pattern.tempo()), 1, 31));
}

uint8_t drum_byte(const bbsong::percussion_hit& hit, uint8_t duration) {
    if (!hit.is_hit()) return duration;
    uint8_t drum = static_cast<uint8_t>((hit.value() - 0x80) % 4);
    return static_cast<uint8_t>(drum * 32 + duration);
}

void validate_song(const bbsong::song& song) {
    if (song.song_engine() != bbsong::engine::plp) {
        throw std::invalid_argument("plp_compiler requires a PLP song");
    }
    if (song.pattern_count() == 0 || song.layout().empty()) {
        throw std::runtime_error("cannot compile an empty Plip Plop song");
    }
    if (song.pattern_count() > 127 || song.loop_start() >= song.layout().size()) {
        throw std::runtime_error("Plip Plop pattern count or loop point is out of range");
    }
    for (uint8_t pattern : song.layout()) {
        if (pattern >= song.pattern_count()) {
            throw std::runtime_error("Plip Plop layout references a missing pattern");
        }
        if (song[pattern].row_count() > 126) {
            throw std::runtime_error("Plip Plop patterns may contain at most 126 rows");
        }
    }
}

struct drum_patch {
    uint32_t pointer_slot;
    uint8_t pattern;
    std::size_t first_row;
};

} // namespace

bbsong::engine plp_compiler::target_engine() const { return bbsong::engine::plp; }
std::string plp_compiler::display_name() const { return "Plip Plop"; }
bool plp_compiler::needs_interrupt_vector_table() const { return false; }

compile_result plp_compiler::compile(const bbsong::song& song,
                                     const compile_options& options) const {
    (void)options;
    validate_song(song);

    compile_result result;
    // Plip Plop's snare routine reads the Spectrum ROM. Preserve a complete
    // emulator snapshot while keeping the downloadable segment ROM-free.
    result.memory.assign(sfx::player_image,
                         sfx::player_image + sfx::player_image_size);
    std::vector<uint8_t> player = decode_player();
    if (player.size() != data_address - player_address) {
        throw std::logic_error("embedded Plip Plop player has the wrong size");
    }
    std::copy(player.begin(), player.end(), result.memory.begin() + player_address);

    // DATATABLE contains function dispatch tables and saved variable bases.
    // They have no opcodes, so record their pointer slots explicitly.
    auto record_player_words = [&](uint16_t first, std::size_t count) {
        for (std::size_t index = 0; index < count; ++index) {
            const uint16_t slot = static_cast<uint16_t>(first + index * 2);
            const uint16_t target = static_cast<uint16_t>(
                result.memory[slot] | (result.memory[slot + 1] << 8));
            detail::poke_relocatable16(
                result.memory, result.source_relocations, slot, target);
        }
    };
    record_player_words(0x9cda, 8); // music command dispatch
    record_player_words(0x9cea, 6); // drum command dispatch
    record_player_words(0x9cf6, 4); // drum renderers
    record_player_words(0x9cfe, 8); // interpreter stack/loop variables

    uint32_t pointer = data_address;
    detail::poke8(result.memory, pointer++, 0x00); // check keyboard and exit
    uint32_t order_address = pointer;
    pointer += static_cast<uint32_t>(song.layout().size() * 3 + 3);
    std::vector<uint16_t> patterns(song.pattern_count(), 0);
    std::vector<drum_patch> drums;

    for (uint8_t pattern_index : song.layout()) {
        if (patterns[pattern_index] != 0) continue;
        const bbsong::pattern& pattern = song[pattern_index];
        patterns[pattern_index] = static_cast<uint16_t>(pointer);
        uint8_t duration = row_duration(pattern);

        std::optional<std::size_t> first_drum;
        for (std::size_t row = 0; row < pattern.row_count(); ++row) {
            if (pattern.percussion(row).is_hit()) {
                first_drum = row;
                break;
            }
        }
        if (first_drum) {
            uint32_t delay = static_cast<uint32_t>(*first_drum) * duration + 1;
            if (delay > 255) {
                throw std::runtime_error(
                    "Plip Plop percussion starts more than 255 frames into a pattern");
            }
            detail::poke8(result.memory, pointer++, command_set_drum);
            detail::poke8(result.memory, pointer++, static_cast<uint8_t>(delay));
            uint32_t slot = pointer;
            pointer += 2;
            drums.push_back({slot, pattern_index, *first_drum});
        }
        for (std::size_t row = 0; row < pattern.row_count(); ++row) {
            detail::poke8(result.memory, pointer++,
                          plip_note(pattern.channel1_note(row)));
            detail::poke8(result.memory, pointer++, duration);
        }
        detail::poke8(result.memory, pointer++, command_return);
    }

    for (const drum_patch& patch : drums) {
        const bbsong::pattern& pattern = song[patch.pattern];
        detail::poke_relocatable16(
            result.memory, result.source_relocations, patch.pointer_slot,
            static_cast<uint16_t>(pointer));
        uint8_t duration = row_duration(pattern);
        for (std::size_t row = patch.first_row;
             row < pattern.row_count(); ++row) {
            detail::poke8(result.memory, pointer++,
                          drum_byte(pattern.percussion(row), duration));
        }
        detail::poke8(result.memory, pointer++, drum_end);
    }

    uint32_t order_pointer = order_address;
    for (uint8_t pattern : song.layout()) {
        detail::poke8(result.memory, order_pointer++, command_jsr);
        detail::poke_relocatable16(
            result.memory, result.source_relocations, order_pointer,
            patterns[pattern]);
        order_pointer += 2;
    }
    detail::poke8(result.memory, order_pointer++, command_jmp);
    detail::poke_relocatable16(
        result.memory, result.source_relocations, order_pointer,
        static_cast<uint16_t>(order_address + song.loop_start() * 3));
    if (pointer > address_space_size) {
        throw std::runtime_error("compiled Plip Plop song does not fit in 64K");
    }

    result.entry_point = player_address;
    result.stack_pointer = 0x9c30;
    result.load_segments.push_back({player_address,
        std::vector<uint8_t>(result.memory.begin() + player_address,
                             result.memory.begin() + pointer)});
    result.source_regions = {
        {player_address, data_address - player_address,
         source_region_kind::engine_code, "plip_plop_player"},
        {data_address, pointer - data_address,
         source_region_kind::song_data, "music_data"}
    };
    return result;
}

} // namespace z80gen
