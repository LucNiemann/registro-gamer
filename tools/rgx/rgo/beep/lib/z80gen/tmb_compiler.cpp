//
// Implements z80gen::tmb_compiler: patches a bbsong::song's compiled
// pattern data into a copy of Beepola's own TMB player image. The
// data format and memory layout below are ported directly from
// TSpecEmu.LoadTMBSong, TMBAddNoteData, and GetTMBNoteFreq in
// SpecEmu.pas (https://github.com/atsidaev/beepola), not
// reverse-engineered or guessed at.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "z80gen/tmb_compiler.h"

#include <array>
#include <stdexcept>
#include <vector>

#include "memory_patch.h"
#include "tmb/player_image.h"

namespace z80gen {

namespace {

using detail::poke16;
using detail::poke8;
using detail::poke_relocatable16;
using detail::used_patterns;

// Where the player expects compiled song data to begin, and the
// addresses inside the player's own code TMBSong patches: two
// copies of the pattern table's start address, the loop point and
// song length (TMB has no in-data terminator/loop marker - the
// player reads these two code-patched values instead), the initial
// pattern-pointer value, and three bytes NOP'd out so the player's
// own startup code doesn't overwrite that pointer.
constexpr uint32_t data_base = 0x80cf;
constexpr uint32_t patch_initial_tempo = 0x8009;
constexpr uint32_t patch_pattern_table_1 = 0x802e;
constexpr uint32_t patch_pattern_table_2 = 0x8041;
constexpr uint32_t patch_loop_start = 0x801e;
constexpr uint32_t patch_song_length = 0x8026;
constexpr uint32_t patch_pattern_ptr_lo = 0x801b;
constexpr uint32_t patch_pattern_ptr_hi = 0x801c;
constexpr uint32_t patch_nop_start = 0x8001; // 3 bytes

// From TSpecEmu.SetEngine's iPatternTickAddr[1] / iNewPatternAddr[0]
// for TMB. TMB exposes up to three tick addresses and two
// new-pattern addresses (SpecEmu.pas doesn't say why more than one
// of each); measurement (stepping the emulator and counting which
// addresses PC actually visits during ordinary continuous playback)
// showed iPatternTickAddr[0] is never reached at all, while
// iPatternTickAddr[1] fires almost exactly once per row - for an
// 8-row pattern, ticks-per-new-pattern-event measured at ~8.2 over
// several loops. That's a real difference from the sfx engine, whose
// row_tick_address fires at a fixed 50Hz regardless of row content -
// for tmb, a caller can treat one tick as one row directly, with no
// frames-per-row division needed.
constexpr uint16_t row_tick_address = 0x80ae;    // 32942, iPatternTickAddr[1]
constexpr uint16_t new_pattern_address = 0x8020; // 32800, iNewPatternAddr[0]

// Ports GetTMBNoteFreq: index 0-52 is a playable note (0 = F#1,
// increasing index = higher pitch = smaller period byte); anything
// else, including the file format's 0xff "no note" and 0x82 "rest"
// sentinels, is silence. TMB has no sustain/continuation concept, so
// unlike SFX, "no note" and "rest" are not distinguished - both are
// silence for that row.
constexpr std::array<uint8_t, 53> note_freq_table = {
    0xff, 0xf0, 0xe3, 0xd7, 0xcb, 0xc0, 0xb4, 0xab, 0xa1, 0x97, 0x90, 0x88, 0x80, 0x79, 0x72, 0x6c,
    0x66, 0x60, 0x5b, 0x56, 0x51, 0x4c, 0x48, 0x44, 0x40, 0x3d, 0x39, 0x36, 0x33, 0x30, 0x2d, 0x2b,
    0x28, 0x26, 0x24, 0x22, 0x20, 0x1e, 0x1c, 0x1b, 0x19, 0x18, 0x17, 0x15, 0x14, 0x13, 0x12, 0x11,
    0x10, 0x0f, 0x0e, 0x0d, 0x0c};
constexpr uint8_t rest_freq = 0x01;

uint8_t note_freq(uint8_t raw_note) {
    return raw_note < note_freq_table.size() ? note_freq_table[raw_note] : rest_freq;
}

uint8_t tmb_tempo_byte(uint32_t tempo) { return static_cast<uint8_t>(tempo * 2 + 210); }

uint32_t write_tmb_song(std::vector<uint8_t>& mem, const bbsong::song& song,
                        std::vector<source_relocation>& relocations) {
    std::vector<bool> used = used_patterns(song);
    std::vector<uint16_t> patt_addr(song.pattern_count(), 0);

    poke8(mem, patch_initial_tempo, tmb_tempo_byte(song[song.layout()[0]].tempo()));

    uint32_t ptr = data_base;
    for (std::size_t pat = 0; pat < song.pattern_count(); ++pat) {
        if (!used[pat]) continue;

        const bbsong::pattern& p = song[pat];
        patt_addr[pat] = static_cast<uint16_t>(ptr);

        poke8(mem, ptr, tmb_tempo_byte(p.tempo()));
        ptr += 1;

        for (std::size_t row = 0; row < p.row_count(); ++row) {
            poke8(mem, ptr, note_freq(p.channel1_note(row).value()));
            poke8(mem, ptr + 1, note_freq(p.channel2_note(row).value()));
            ptr += 2;
        }

        poke8(mem, ptr, 0x00); // pattern terminator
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

    // NOPs out the player's own "reset pattern pointer" instruction,
    // which would otherwise stomp the manual patch just above.
    poke8(mem, patch_nop_start, 0x00);
    poke8(mem, patch_nop_start + 1, 0x00);
    poke8(mem, patch_nop_start + 2, 0x00);
    return ptr;
}

} // namespace

bbsong::engine tmb_compiler::target_engine() const { return bbsong::engine::tmb; }
std::string tmb_compiler::display_name() const { return "The Music Box"; }
bool tmb_compiler::needs_interrupt_vector_table() const { return false; }

compile_result tmb_compiler::compile(const bbsong::song& song, const compile_options& options) const {
    (void)options; // player load address, entry point, and stack are fixed by the embedded image

    if (song.song_engine() != bbsong::engine::tmb) {
        throw std::invalid_argument("tmb_compiler can only compile songs with song_engine() == tmb");
    }
    if (song.pattern_count() == 0) {
        throw std::runtime_error("cannot compile a song with no patterns");
    }
    if (song.layout().empty()) {
        throw std::runtime_error("cannot compile a song with an empty layout");
    }

    compile_result result;
    result.memory.assign(tmb::player_image, tmb::player_image + tmb::player_image_size);
    result.entry_point = 0x8000;
    result.stack_pointer = 0x7ff0;
    result.row_tick_address = row_tick_address;
    result.new_pattern_address = new_pattern_address;

    uint32_t end = write_tmb_song(
        result.memory, song, result.source_relocations);
    result.load_segments.push_back({0x8000,
        std::vector<uint8_t>(result.memory.begin() + 0x8000,
                             result.memory.begin() + end)});
    result.source_regions = {
        {0x8000, data_base - 0x8000, source_region_kind::engine_code,
         "tmb_player"},
        {static_cast<uint16_t>(data_base), end - data_base,
         source_region_kind::song_data, "music_data"}
    };

    return result;
}

} // namespace z80gen
