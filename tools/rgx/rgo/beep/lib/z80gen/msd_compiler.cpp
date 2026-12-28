//
// Implements z80gen::msd_compiler: patches a bbsong::song's compiled
// pattern data into a copy of Beepola's own MSD player image. The
// data format and memory layout below are ported directly from
// TSpecEmu.LoadMSDSong, MSDAddNoteData, MSDAddDrumData, and
// GetMSDNoteFreq in SpecEmu.pas (https://github.com/atsidaev/beepola),
// not reverse-engineered or guessed at.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "z80gen/msd_compiler.h"

#include <array>
#include <stdexcept>
#include <vector>

#include "memory_patch.h"
#include "msd/player_image.h"

namespace z80gen {

namespace {

using detail::poke16;
using detail::poke8;
using detail::poke_relocatable16;
using detail::used_patterns;

constexpr uint32_t data_base = 0x80cb;
constexpr uint32_t patch_initial_tempo = 0x8009;
constexpr uint32_t patch_pattern_table_1 = 0x8033;
constexpr uint32_t patch_pattern_table_2 = 0x8046;
constexpr uint32_t patch_loop_start = 0x8023;
constexpr uint32_t patch_song_length = 0x802b;
constexpr uint32_t patch_pattern_ptr_lo = 0x8020;
constexpr uint32_t patch_pattern_ptr_hi = 0x8021;
constexpr uint32_t patch_nop_start = 0x8001; // 3 bytes
constexpr uint8_t pattern_terminator = 0xfe;

// From TSpecEmu.SetEngine's iPatternTickAddr[0] / iNewPatternAddr[0]
// for MSD, verified (the same way as tmb's) to actually fire once
// per row during ordinary continuous playback.
constexpr uint16_t row_tick_address = 0x80c8;    // 32968
constexpr uint16_t new_pattern_address = 0x8025; // 32805

// Ports GetMSDNoteFreq: index 0-36 is a playable note; anything else
// (including both the file format's 0xff and 0x82 sentinels) is
// silence. MSD has no sustain/continuation concept, same as tmb.
constexpr std::array<uint8_t, 37> note_freq_table = {
    0xff, 0xf0, 0xe3, 0xd7, 0xcb, 0xc0, 0xb4, 0xab, 0xa1, 0x97, 0x90, 0x88, 0x80, 0x79, 0x72, 0x6c, 0x66,
    0x60, 0x5b, 0x56, 0x51, 0x4c, 0x48, 0x44, 0x40, 0x3d, 0x39, 0x36, 0x33, 0x30, 0x2d, 0x2b, 0x28, 0x26,
    0x24, 0x22, 0x20};
constexpr uint8_t rest_freq = 0x01;

uint8_t note_freq(uint8_t raw_note) {
    return raw_note < note_freq_table.size() ? note_freq_table[raw_note] : rest_freq;
}

// Ports the case statement in MSDAddDrumData: drum codes 1-13
// (after subtracting the file format's 0x80 base) map to specific
// bytes; anything else is silence.
constexpr std::array<uint8_t, 14> drum_table = {rest_freq /* unused index 0 */,
                                                 0x1e,
                                                 0x1c,
                                                 0x1b,
                                                 0x19,
                                                 0x18,
                                                 0x17,
                                                 0x15,
                                                 0x14,
                                                 0x13,
                                                 0x12,
                                                 0x11,
                                                 0x10,
                                                 0x00};

uint8_t drum_byte(uint8_t raw_drum) {
    uint8_t idx = static_cast<uint8_t>(raw_drum - 0x80);
    return idx >= 1 && idx < drum_table.size() ? drum_table[idx] : rest_freq;
}

uint8_t msd_tempo_byte(uint32_t tempo) { return static_cast<uint8_t>(64 - static_cast<int>(tempo) * 3); }

uint32_t write_msd_song(std::vector<uint8_t>& mem, const bbsong::song& song,
                        std::vector<source_relocation>& relocations) {
    std::vector<bool> used = used_patterns(song);
    std::vector<uint16_t> patt_addr(song.pattern_count(), 0);

    poke8(mem, patch_initial_tempo, msd_tempo_byte(song[song.layout()[0]].tempo()));

    uint32_t ptr = data_base;
    for (std::size_t pat = 0; pat < song.pattern_count(); ++pat) {
        if (!used[pat]) continue;

        const bbsong::pattern& p = song[pat];
        patt_addr[pat] = static_cast<uint16_t>(ptr);

        poke8(mem, ptr, msd_tempo_byte(p.tempo()));
        ptr += 1;

        for (std::size_t row = 0; row < p.row_count(); ++row) {
            uint8_t drum_raw = p.percussion(row).value();
            if (drum_raw > 0x80 && drum_raw < 0x8e) {
                poke8(mem, ptr, note_freq(p.channel1_note(row).value()));
                poke8(mem, ptr + 1, drum_byte(drum_raw));
            } else {
                poke8(mem, ptr, note_freq(p.channel1_note(row).value()));
                poke8(mem, ptr + 1, note_freq(p.channel2_note(row).value()));
            }
            ptr += 2;
        }

        poke8(mem, ptr, pattern_terminator);
        ptr += 1;
    }

    poke16(mem, patch_pattern_table_1, static_cast<uint16_t>(ptr));
    poke16(mem, patch_pattern_table_2, static_cast<uint16_t>(ptr));

    for (std::size_t i = 0; i < song.layout().size(); ++i) {
        poke_relocatable16(mem, relocations, ptr,
                           patt_addr[song.layout()[i]]);
        ptr += 2;
    }

    poke8(mem, patch_loop_start, static_cast<uint8_t>(song.loop_start() * 2));
    poke8(mem, patch_song_length, static_cast<uint8_t>(song.layout().size() * 2));

    poke8(mem, patch_pattern_ptr_lo, 0); // iStartPos * 2, iStartPos always 0 here
    poke8(mem, patch_pattern_ptr_hi, 1);

    poke8(mem, patch_nop_start, 0x00);
    poke8(mem, patch_nop_start + 1, 0x00);
    poke8(mem, patch_nop_start + 2, 0x00);
    return ptr;
}

} // namespace

bbsong::engine msd_compiler::target_engine() const { return bbsong::engine::msd; }
std::string msd_compiler::display_name() const { return "The Music Studio"; }
bool msd_compiler::needs_interrupt_vector_table() const { return false; }

compile_result msd_compiler::compile(const bbsong::song& song, const compile_options& options) const {
    (void)options; // player load address, entry point, and stack are fixed by the embedded image

    if (song.song_engine() != bbsong::engine::msd) {
        throw std::invalid_argument("msd_compiler can only compile songs with song_engine() == msd");
    }
    if (song.pattern_count() == 0) {
        throw std::runtime_error("cannot compile a song with no patterns");
    }
    if (song.layout().empty()) {
        throw std::runtime_error("cannot compile a song with an empty layout");
    }

    compile_result result;
    result.memory.assign(msd::player_image, msd::player_image + msd::player_image_size);
    result.entry_point = 0x8000;
    result.stack_pointer = 0x7ff0;
    result.row_tick_address = row_tick_address;
    result.new_pattern_address = new_pattern_address;

    uint32_t end = write_msd_song(
        result.memory, song, result.source_relocations);
    result.load_segments.push_back({0x8000,
        std::vector<uint8_t>(result.memory.begin() + 0x8000,
                             result.memory.begin() + end)});
    result.source_regions = {
        {0x8000, data_base - 0x8000, source_region_kind::engine_code,
         "msd_player"},
        {static_cast<uint16_t>(data_base), end - data_base,
         source_region_kind::song_data, "music_data"}
    };

    return result;
}

} // namespace z80gen
