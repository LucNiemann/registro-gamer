//
// Implements z80gen::sfx_compiler: patches a bbsong::song's compiled
// pattern and percussion data into a copy of Beepola's own SFX
// player image. The data format and memory layout below are ported
// directly from TSpecEmu.LoadSFXSong, SFXAddNoteData, and the
// SONGSTART/PERCSTART patch addresses in SpecEmu.pas
// (https://github.com/atsidaev/beepola), not reverse-engineered or
// guessed at.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "z80gen/sfx_compiler.h"

#include <stdexcept>
#include <vector>

#include "memory_patch.h"
#include "sfx/player_image.h"

namespace z80gen {

namespace {

using detail::poke16;
using detail::poke8;
using detail::poke_relocatable16;
using detail::record_relocatable16;
using detail::used_patterns;

// Where the player expects compiled song data to begin, and the two
// addresses inside the player's own code where the song's and
// percussion's layout table pointers get patched in.
constexpr uint32_t data_base = 0x82c6;
constexpr uint32_t patch_song_start = 0x8019;
constexpr uint32_t patch_perc_start = 0x8020;

// Addresses the player's PC reaches once per row and once per new
// pattern - from TSpecEmu.SetEngine's iPatternTickAddr[0] and
// iNewPatternAddr[0] for the SFX engine (SpecEmu.pas). Beepola's own
// editor uses these exact addresses as emulator breakpoints to keep
// its pattern/row cursor in sync with playback.
constexpr uint16_t row_tick_address = 0x825a;   // 33370
constexpr uint16_t new_pattern_address = 0x8170; // 33136

// Three inline dispatch tables follow calls to the routine at $81e6. That
// routine pops the return address, indexes the table, and jumps indirectly,
// so these words have no identifying CALL/JP opcode for the source writer.
constexpr uint16_t dispatch_pointer_fields[] = {
    0x81b4, 0x81b6, 0x81b8, 0x81ba,
    0x81c3, 0x81c5, 0x81c7, 0x81c9,
    0x81da, 0x81dc, 0x81de, 0x81e0, 0x81e2, 0x81e4
};

// Ports TSpecEmu.SFXAddNoteData: append one run-length-encoded
// (note, length) pair, splitting any run longer than 255 ticks into
// multiple pairs since length is a single byte.
void add_note_data(std::vector<uint8_t>& mem, uint32_t& ptr, uint8_t note, int note_len) {
    while (note_len > 255) {
        poke8(mem, ptr, note);
        poke8(mem, ptr + 1, 0xff);
        ptr += 2;
        note_len -= 255;
    }
    if (note_len > 0) {
        poke8(mem, ptr, note);
        poke8(mem, ptr + 1, static_cast<uint8_t>(note_len));
        ptr += 2;
    }
}

// Writes one melody channel's run-length note stream for one
// pattern, terminated by 0x80. A sustain value present on a row is
// written inline as a (0x81, value) pair at that row's position in
// the stream, interleaved with (but not part of) the note runs -
// this matches LoadSFXSong exactly, including writing sustain data
// even mid-run.
void write_melody_channel(std::vector<uint8_t>& mem, uint32_t& ptr, const bbsong::pattern& p, int channel,
                           int one_note) {
    uint8_t note = 0x83; // rest placeholder for any silence before the first real note
    int note_len = 0;

    for (std::size_t row = 0; row < p.row_count(); ++row) {
        bbsong::note cell = channel == 1 ? p.channel1_note(row) : p.channel2_note(row);
        if (cell.value() == 0xff) {
            note_len += one_note;
        } else {
            if (note_len > 0) add_note_data(mem, ptr, note, note_len);
            note = cell.value();
            note_len = one_note;
        }

        bbsong::sustain sus = channel == 1 ? p.channel1_sustain(row) : p.channel2_sustain(row);
        if (!sus.is_none()) {
            poke8(mem, ptr, 0x81);
            poke8(mem, ptr + 1, sus.value());
            ptr += 2;
        }
    }
    if (note_len > 0) add_note_data(mem, ptr, note, note_len);

    poke8(mem, ptr, 0x80);
    ptr += 1;
}

// Writes the percussion channel's run-length stream for one pattern,
// terminated by 0x80. Only raw byte values 0x80-0x85 are real
// percussion events; anything else (including the file format's
// 0xff "no hit" sentinel) extends the current run, exactly as
// LoadSFXSong's Drum[i] < $80 or > $85 check does.
void write_percussion_channel(std::vector<uint8_t>& mem, uint32_t& ptr, const bbsong::pattern& p, int one_note) {
    uint8_t note = 0x85; // rest placeholder
    int note_len = 0;

    for (std::size_t row = 0; row < p.row_count(); ++row) {
        uint8_t drum = p.percussion(row).value();
        if (drum < 0x80 || drum > 0x85) {
            note_len += one_note;
        } else {
            if (note_len > 0) add_note_data(mem, ptr, note, note_len);
            note = drum;
            note_len = one_note;
        }
    }
    if (note_len > 0) add_note_data(mem, ptr, note, note_len);

    poke8(mem, ptr, 0x80);
    ptr += 1;
}

// Writes the [pattern-index -> layout table address] pointer list
// for song.layout(), terminated by 0x0000, followed by the address
// to loop back to (0 if loop_start is out of range, matching
// Beepola's own behaviour). Returns the table's own start address.
uint32_t write_layout_table(std::vector<uint8_t>& mem, uint32_t& ptr, const bbsong::song& song,
                             const std::vector<uint16_t>& patt_addr,
                             std::vector<source_relocation>& relocations) {
    uint32_t table_start = ptr;
    uint16_t loop_addr = 0;

    for (std::size_t i = 0; i < song.layout().size(); ++i) {
        if (i == song.loop_start()) loop_addr = static_cast<uint16_t>(ptr);
        poke_relocatable16(mem, relocations, ptr,
                           patt_addr[song.layout()[i]]);
        ptr += 2;
    }
    poke16(mem, ptr, 0x0000);
    ptr += 2;
    if (loop_addr == 0) {
        poke16(mem, ptr, loop_addr);
    } else {
        poke_relocatable16(mem, relocations, ptr, loop_addr);
    }
    ptr += 2;

    return table_start;
}

uint32_t write_sfx_song(std::vector<uint8_t>& mem, const bbsong::song& song,
                        std::vector<source_relocation>& relocations) {
    std::vector<bool> used = used_patterns(song);
    std::vector<uint16_t> patt_addr(song.pattern_count(), 0);

    uint32_t ptr = data_base;

    // Channel (melody) data for every used pattern.
    for (std::size_t pat = 0; pat < song.pattern_count(); ++pat) {
        if (!used[pat]) continue;

        const bbsong::pattern& p = song[pat];
        patt_addr[pat] = static_cast<uint16_t>(ptr);
        uint32_t channel2_ptr_slot = ptr;
        ptr += 2; // reserved: filled in below once channel 2's address is known

        int one_note = 21 - static_cast<int>(p.tempo());

        write_melody_channel(mem, ptr, p, 1, one_note);

        poke_relocatable16(mem, relocations, channel2_ptr_slot,
                           static_cast<uint16_t>(ptr));
        write_melody_channel(mem, ptr, p, 2, one_note);
    }

    poke16(mem, patch_song_start, static_cast<uint16_t>(
        write_layout_table(mem, ptr, song, patt_addr, relocations)));

    // Percussion data for every used pattern, reusing patt_addr[].
    for (std::size_t pat = 0; pat < song.pattern_count(); ++pat) {
        if (!used[pat]) {
            patt_addr[pat] = 0;
            continue;
        }

        const bbsong::pattern& p = song[pat];
        patt_addr[pat] = static_cast<uint16_t>(ptr);
        int one_note = 21 - static_cast<int>(p.tempo());

        write_percussion_channel(mem, ptr, p, one_note);
    }

    poke16(mem, patch_perc_start, static_cast<uint16_t>(
        write_layout_table(mem, ptr, song, patt_addr, relocations)));
    return ptr;
}

} // namespace

bbsong::engine sfx_compiler::target_engine() const { return bbsong::engine::sfx; }
std::string sfx_compiler::display_name() const { return "Special FX"; }
bool sfx_compiler::needs_interrupt_vector_table() const { return false; }

compile_result sfx_compiler::compile(const bbsong::song& song, const compile_options& options) const {
    (void)options; // player load address, entry point, and stack are fixed by the embedded image

    if (song.song_engine() != bbsong::engine::sfx) {
        throw std::invalid_argument("sfx_compiler can only compile songs with song_engine() == sfx");
    }
    if (song.pattern_count() == 0) {
        throw std::runtime_error("cannot compile a song with no patterns");
    }
    if (song.layout().empty()) {
        throw std::runtime_error("cannot compile a song with an empty layout");
    }

    compile_result result;
    result.memory.assign(sfx::player_image, sfx::player_image + sfx::player_image_size);
    result.entry_point = 0x8000;
    result.stack_pointer = 0x7ff0;
    result.row_tick_address = row_tick_address;
    result.new_pattern_address = new_pattern_address;

    for (uint16_t field : dispatch_pointer_fields) {
        record_relocatable16(
            result.memory, result.source_relocations, field);
    }

    uint32_t end = write_sfx_song(
        result.memory, song, result.source_relocations);
    result.load_segments.push_back({0x8000,
        std::vector<uint8_t>(result.memory.begin() + 0x8000,
                             result.memory.begin() + end)});
    result.source_regions = {
        {0x8000, 0x0290, source_region_kind::engine_code, "sfx_player"},
        {0x8290, data_base - 0x8290, source_region_kind::engine_data,
         "sfx_frequency_table"},
        {static_cast<uint16_t>(data_base), end - data_base,
         source_region_kind::song_data, "music_data"}
    };

    return result;
}

} // namespace z80gen
