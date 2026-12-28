//
// Implements z80gen::detail::write_phaser1_song, the pattern/song
// data writer shared by p1d_compiler.cpp and p1s_compiler.cpp. Ported
// directly from TSpecEmu.LoadP1DSong, P1DAddPatternData, AddIdleTime
// in SpecEmu.pas, and TSTSong.GetHighestInstrument in STSong.pas
// (https://github.com/atsidaev/beepola).
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "phaser1_common.h"

#include <algorithm>

#include "memory_patch.h"

namespace z80gen {
namespace detail {

namespace {

constexpr uint32_t data_base = 0x8700;
constexpr uint32_t patch_musicdata_ptr = 0x8001; // 2 bytes, always data_base
constexpr uint32_t patch_nop_start = 0x801c;     // 8 bytes, zeroing PATTERN_PTR/NOTE_PTR init code

//
// Ports TSTSong.GetHighestInstrument: the highest instrument index
// any played pattern's channel 2 sustain column references (values
// below 255 only), clamped to 99, or -1 if no pattern ever sets a
// channel 2 sustain value at all.
//
int highest_instrument(const bbsong::song& song) {
    int result = -1;
    for (uint8_t step : song.layout()) {
        const bbsong::pattern& p = song[step];
        for (std::size_t row = 0; row < p.row_count(); ++row) {
            bbsong::sustain s2 = p.channel2_sustain(row);
            if (!s2.is_none() && static_cast<int>(s2.value()) > result) result = s2.value();
        }
    }
    return std::min(result, 99);
}

//
// Ports TSpecEmu.AddIdleTime: emits a run of "skip this many ticks"
// bytes, each in 0x01-0x75, splitting anything longer into multiple
// bytes since one byte can't represent more than 0x75 ticks.
//
void add_idle_time(std::vector<uint8_t>& mem, uint32_t& ptr, int idle_time) {
    while (idle_time > 0x75) {
        poke8(mem, ptr, 0x75);
        ++ptr;
        idle_time -= 0x75;
    }
    if (idle_time > 0) {
        poke8(mem, ptr, static_cast<uint8_t>(idle_time));
        ++ptr;
    }
}

//
// Ports the note transform inline in P1DAddPatternData: the file
// format's rest sentinel (0x82) becomes note index 60; values below
// 60 shift up by 6; values 101-106 (the sub-F#1 note range some
// engines use, per include/bbsong/cell.h) fold down to 0-5. The
// file format's "no note" sentinel (0xff) passes through unchanged.
//
uint8_t transform_note(uint8_t raw) {
    int note = raw == 0x82 ? 60 : raw;
    if (note < 60) note += 6;
    if (note > 100 && note < 107) note -= 101;
    return static_cast<uint8_t>(note);
}

//
// Ports P1DAddPatternData. force_row0_sustain2_zero replicates
// LoadP1DSong's fallback for a song with no instruments defined at
// all: Beepola forces the very first row of the very first played
// pattern to select instrument 0, so the (single, default) entry in
// the instrument table actually gets used; rather than mutate the
// input song the way the original does, this is applied only while
// compiling that one row.
//
void write_phaser1_pattern_data(std::vector<uint8_t>& mem, uint32_t& ptr, const bbsong::pattern& p, uint32_t tempo,
                                 bool force_row0_sustain2_zero) {
    int one_tick = 17 - static_cast<int>(tempo);
    if (one_tick < 1) one_tick = 1;

    int idle_time = 0;

    for (std::size_t row = 0; row < p.row_count(); ++row) {
        // Beepola's own source swaps these: the byte it derives from
        // channel 2 is treated as the "first" note slot, and channel
        // 1 the "second" - kept as-is for a faithful port.
        uint8_t raw_slot1 = p.channel2_note(row).value();
        uint8_t raw_slot2 = p.channel1_note(row).value();
        uint8_t note_slot1 = transform_note(raw_slot1);
        uint8_t note_slot2 = transform_note(raw_slot2);

        uint8_t drum_raw = p.percussion(row).value();
        uint8_t drum_index = static_cast<uint8_t>(drum_raw - 0x80);
        if (drum_index > 9) drum_index = 0;

        bbsong::sustain sustain1 = p.channel1_sustain(row);
        bbsong::sustain sustain2 = p.channel2_sustain(row);
        if (force_row0_sustain2_zero && row == 0) sustain2 = bbsong::sustain::raw(0);

        bool idle_row =
            note_slot1 == 255 && note_slot2 == 255 && sustain1.is_none() && sustain2.is_none() && drum_raw == 0;

        if (idle_row) {
            idle_time += one_tick;
            continue;
        }

        if (idle_time > 0) {
            add_idle_time(mem, ptr, idle_time);
            idle_time = 0;
        }

        if (note_slot1 == 255) note_slot1 = 62; // Phaser1's own "no action" note index
        if (note_slot2 == 255) note_slot2 = 62;

        if (!sustain2.is_none()) {
            poke8(mem, ptr, 0xbd);
            poke8(mem, ptr + 1, static_cast<uint8_t>((sustain2.value() % 100) * 2));
            ptr += 2;
        }

        note_slot1 = static_cast<uint8_t>(note_slot1 | (sustain1.is_none() ? 0x80 : 0xc0));
        note_slot2 = static_cast<uint8_t>(note_slot2 | 0x80);

        poke8(mem, ptr, note_slot1);
        ptr += 1;
        if (note_slot2 != 0xbe) {
            poke8(mem, ptr, note_slot2);
            ptr += 1;
        }

        if (drum_index > 0) {
            poke8(mem, ptr, static_cast<uint8_t>(drum_index + 0x75));
            ptr += 1;
            idle_time += one_tick - 1;
        } else {
            idle_time += one_tick;
        }
    }

    if (idle_time > 0) add_idle_time(mem, ptr, idle_time);

    poke8(mem, ptr, 0x00); // end of pattern
    ptr += 1;
}

} // namespace

uint32_t write_phaser1_song(std::vector<uint8_t>& mem, const bbsong::song& song,
                           uint32_t patch_pattern_ptr,
                           uint32_t patch_note_ptr,
                           std::vector<source_relocation>& relocations) {
    std::vector<bool> used = used_patterns(song);
    std::vector<uint16_t> patt_addr(song.pattern_count(), 0);

    poke16(mem, patch_musicdata_ptr, static_cast<uint16_t>(data_base));

    int max_inst = highest_instrument(song);
    bool force_default_instrument = max_inst < 0;
    if (force_default_instrument) max_inst = 0;

    uint32_t ptr = data_base;
    poke8(mem, ptr, static_cast<uint8_t>(song.loop_start() * 2));
    ptr += 1;
    poke8(mem, ptr, static_cast<uint8_t>(song.layout().size() * 2));
    ptr += 1;

    poke16(mem, ptr, static_cast<uint16_t>((max_inst + 1) * 4));
    ptr += 2;

    const auto& instruments = song.phaser1_instruments();
    for (int i = 0; i <= max_inst; ++i) {
        bbsong::phaser1_instrument instrument =
            static_cast<std::size_t>(i) < instruments.size() ? instruments[static_cast<std::size_t>(i)]
                                                               : bbsong::phaser1_instrument(0, 0, 0);
        poke8(mem, ptr, instrument.multiple());
        poke16(mem, ptr + 1, instrument.detune());
        poke8(mem, ptr + 3, instrument.phase());
        ptr += 4;
    }

    uint32_t layout_table_addr = ptr;
    ptr += static_cast<uint32_t>(song.layout().size()) * 2; // reserved, filled in below

    bool first_played_pattern = true;
    for (std::size_t pat = 0; pat < song.pattern_count(); ++pat) {
        if (!used[pat]) continue;

        patt_addr[pat] = static_cast<uint16_t>(ptr);
        bool force_here = force_default_instrument && first_played_pattern && pat == song.layout()[0];
        write_phaser1_pattern_data(mem, ptr, song[pat], song[pat].tempo(), force_here);
        first_played_pattern = false;
    }

    for (std::size_t i = 0; i < song.layout().size(); ++i) {
        poke_relocatable16(
            mem, relocations,
            layout_table_addr + static_cast<uint32_t>(i) * 2,
            patt_addr[song.layout()[i]]);
    }

    poke8(mem, patch_pattern_ptr, 0); // iStartPos * 2, iStartPos always 0 here
    poke8(mem, patch_note_ptr, 0);
    poke8(mem, patch_note_ptr + 1, 0);

    for (uint32_t addr = patch_nop_start; addr < patch_nop_start + 8; ++addr) poke8(mem, addr, 0x00);
    return ptr;
}

} // namespace detail
} // namespace z80gen
