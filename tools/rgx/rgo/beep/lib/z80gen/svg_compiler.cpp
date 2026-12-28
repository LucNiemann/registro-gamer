//
// Implements z80gen::svg_compiler: patches a bbsong::song's compiled
// per-channel note streams, percussion stream, and ornament table
// into a copy of Beepola's own Savage player image. Ported from
// TSpecEmu.LoadSVGSong, SvgAddPatternData, SvgAddNoteData, and
// SVG_AddDrumPatternData in SpecEmu.pas, and TSTSong.GetHighestArpeggio
// in STSong.pas (https://github.com/atsidaev/beepola). See
// lib/z80gen/svg/VENDORED.md for the data format and a note about a
// genuine quirk in the original source this port preserves
// faithfully.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "z80gen/svg_compiler.h"

#include <algorithm>
#include <stdexcept>

#include "memory_patch.h"
#include "svg/player_image.h"

namespace z80gen {

namespace {

using detail::poke16;
using detail::poke8;
using detail::poke_relocatable16;
using detail::record_relocatable16;
using detail::used_patterns;

constexpr uint32_t song_addr = 0x88b8;              // 35000
constexpr uint32_t patt_addr_base = 0x8ca0;          // 36000
constexpr uint32_t patch_song_addr_ptr = 0x803b;     // 2 bytes
constexpr uint32_t patch_ornament_offset_ptr = 0x82a2; // 2 bytes
constexpr uint32_t patch_ornament_data_ptr = 0x82ef;   // 2 bytes

// From TSpecEmu.SetEngine's iPatternTickAddr[0] / iNewPatternAddr[0]
// for SVG - the only candidates Beepola itself defines for this
// engine (unlike p1d/p1s, there is no [1] to potentially be the
// "real" one). Confirmed by the same direct emulator-stepping
// measurement used for every other engine (not trusted just because
// Beepola only offers one candidate - see svg_compiler tests and
// lib/z80gen/svg/VENDORED.md for what was actually measured).
constexpr uint16_t row_tick_address = 0x8211;    // 33297
constexpr uint16_t new_pattern_address = 0x8128; // 33064

void record_pointer_table(std::vector<uint8_t>& memory,
                          std::vector<source_relocation>& relocations,
                          uint16_t address, std::size_t count) {
    for (std::size_t index = 0; index < count; ++index) {
        record_relocatable16(
            memory, relocations,
            address + static_cast<uint32_t>(index * 2));
    }
}

// Savage embeds mutable channel records and three tables of pointers into its
// built-in pattern/effect data. The initializer overwrites the channel
// records, but preserving their pointer nature keeps the complete generated
// module relocatable and documents the original image faithfully.
void record_player_relocations(
        std::vector<uint8_t>& memory,
        std::vector<source_relocation>& relocations) {
    for (uint16_t field :
         {uint16_t{0x8083}, uint16_t{0x8085}, uint16_t{0x8094},
          uint16_t{0x8096}, uint16_t{0x80a5}, uint16_t{0x80a7},
          uint16_t{0x83e0}, uint16_t{0x83e4}, uint16_t{0x83e8}}) {
        record_relocatable16(memory, relocations, field);
    }
    record_pointer_table(memory, relocations, 0x83ec, 20);
    record_pointer_table(memory, relocations, 0x852b, 20);
    record_pointer_table(memory, relocations, 0x865c, 19);
}

//
// Ports TSTSong.GetHighestArpeggio: the highest ornament index any
// played pattern's ornament column references (values below 32
// only), clamped to 31. Starts at 0, not -1 (Beepola's own source
// has a dead "if result < 0" fallback here that can never trigger,
// since the search never produces a negative result - not
// replicated, since it would never run).
//
int highest_arpeggio(const bbsong::song& song) {
    int result = 0;
    for (uint8_t step : song.layout()) {
        const bbsong::pattern& p = song[step];
        if (!p.has_savage_fx()) continue;
        const bbsong::savage_pattern_fx& fx = p.savage_fx();
        for (std::size_t row = 0; row < p.row_count(); ++row) {
            bbsong::fx_value a1 = fx.channel1_ornament(row);
            bbsong::fx_value a2 = fx.channel2_ornament(row);
            if (!a1.is_none() && a1.amount() < 32 && static_cast<int>(a1.amount()) > result) result = a1.amount();
            if (!a2.is_none() && a2.amount() < 32 && static_cast<int>(a2.amount()) > result) result = a2.amount();
        }
    }
    return std::min(result, 31);
}

//
// Ports TSpecEmu.SvgAddNoteData: emits a run of the given note held
// for note_len rows, splitting anything over 32 rows into chained
// 32-row blocks (0xff, note), and reusing the previous length's
// single-byte-note form when this run's length matches the last one
// written, to save a byte.
//
void add_note_data(std::vector<uint8_t>& mem, uint32_t& ptr, uint8_t note, int note_len, int& last_note_len) {
    while (note_len > 32) {
        poke8(mem, ptr, 0xff);
        poke8(mem, ptr + 1, note);
        ptr += 2;
        note_len -= 32;
    }
    if (note_len > 0) {
        if (note_len != last_note_len) {
            poke8(mem, ptr, static_cast<uint8_t>(0xdf + note_len));
            poke8(mem, ptr + 1, note);
            ptr += 2;
            last_note_len = note_len;
        } else {
            poke8(mem, ptr, note);
            ptr += 1;
        }
    }
}

//
// Ports SvgAddPatternData for one channel (1 or 2) of one pattern.
//
// Notes:
//      Preserves a genuine quirk in the original source: the note
//      transform (raise by 6 if below 60, fold 101-106 down to
//      0-5, remap the 0x82 rest sentinel to 0x80) is applied to the
//      *carried-over* note on every non-idle row, including rows
//      that only carry effects data and no fresh note of their own -
//      not just rows with a genuinely new note value. A note whose
//      transformed value happens to still land below 60 (i.e. one
//      built from a raw note value below 54) therefore creeps
//      upward by 6 again each time an effects-only row without a
//      fresh note follows it, until it reaches 60 and stabilizes.
//      This was verified by hand-tracing the Pascal source rather
//      than assumed, and is not "fixed" here since the goal is a
//      faithful port, not a corrected one.
//
uint32_t write_svg_pattern_channel(std::vector<uint8_t>& mem, uint32_t ptr, const bbsong::pattern& p, int channel) {
    uint8_t note = 0x80; // rest, Savage's initial/default note
    int note_len = 0;
    int last_note_len = 99999;

    static const bbsong::savage_pattern_fx empty_fx;
    const bool has_fx = p.has_savage_fx();
    const bbsong::savage_pattern_fx& fx = has_fx ? p.savage_fx() : empty_fx;

    for (std::size_t row = 0; row < p.row_count(); ++row) {
        uint8_t raw_note = channel == 1 ? p.channel1_note(row).value() : p.channel2_note(row).value();

        bbsong::fx_value glissando = bbsong::fx_value::none();
        bbsong::fx_value skew = bbsong::fx_value::none();
        bbsong::fx_value skew_xor = bbsong::fx_value::none();
        bbsong::fx_value ornament = bbsong::fx_value::none();
        bool warp = false;
        if (has_fx && row < fx.row_count()) {
            glissando = channel == 1 ? fx.channel1_glissando(row) : fx.channel2_glissando(row);
            skew = channel == 1 ? fx.channel1_skew(row) : fx.channel2_skew(row);
            skew_xor = channel == 1 ? fx.channel1_skew_xor(row) : fx.channel2_skew_xor(row);
            ornament = channel == 1 ? fx.channel1_ornament(row) : fx.channel2_ornament(row);
            warp = channel == 1 ? fx.channel1_fx_enabled(row) : fx.channel2_fx_enabled(row);
        }

        bool idle_row = raw_note == 0xff && glissando.is_none() && skew.is_none() && skew_xor.is_none() &&
                         ornament.is_none() && !warp;

        if (idle_row) {
            ++note_len;
            continue;
        }

        if (note_len > 0) {
            add_note_data(mem, ptr, note, note_len, last_note_len);
            note_len = 0;
        }

        if (warp) {
            poke8(mem, ptr, 0x86);
            ptr += 1;
        }
        if (!glissando.is_none()) {
            poke8(mem, ptr, 0x81);
            poke8(mem, ptr + 1, glissando.amount());
            ptr += 2;
        }
        if (!skew.is_none()) {
            poke8(mem, ptr, 0x85);
            poke8(mem, ptr + 1, skew.amount());
            ptr += 2;
        }
        if (!skew_xor.is_none()) {
            poke8(mem, ptr, 0x87);
            poke8(mem, ptr + 1, skew_xor.amount());
            ptr += 2;
        }
        if (!ornament.is_none() && ornament.amount() < 32) {
            poke8(mem, ptr, static_cast<uint8_t>(ornament.amount() + 0xc0));
            ptr += 1;
        }

        // See the function comment: this transform runs every
        // non-idle row regardless of whether raw_note carries a
        // fresh value, faithfully reproducing the original's pitch
        // creep quirk for held notes across effects-only rows.
        int transformed = raw_note != 0xff ? raw_note : note;
        if (transformed < 60) transformed += 6;
        if (transformed > 100 && transformed < 107) transformed -= 101;
        if (transformed == 0x82) transformed = 0x80;
        note = static_cast<uint8_t>(transformed);

        note_len = 1;
    }

    if (note_len > 0) add_note_data(mem, ptr, note, note_len, last_note_len);

    poke8(mem, ptr, 0x82); // end of pattern
    ptr += 1;
    return ptr;
}

//
// Ports SVG_AddDrumPatternData: a run-length-encoded percussion
// stream independent of the two note channels - a count byte
// followed (implicitly, by the next drum byte or end marker) by
// silence, or a drum trigger byte (raw code - 1) with no length
// prefix of its own.
//
void write_svg_drum_pattern(std::vector<uint8_t>& mem, uint32_t& ptr, const bbsong::pattern& p) {
    int idle_len = 0;
    for (std::size_t row = 0; row < p.row_count(); ++row) {
        uint8_t drum = p.percussion(row).value();
        if (drum >= 0x81 && drum <= 0x85) {
            if (idle_len > 0) {
                poke8(mem, ptr, static_cast<uint8_t>(idle_len));
                ptr += 1;
            }
            poke8(mem, ptr, static_cast<uint8_t>(drum - 1));
            ptr += 1;
            idle_len = 0;
        } else {
            ++idle_len;
        }
    }
    if (idle_len > 0) {
        poke8(mem, ptr, static_cast<uint8_t>(idle_len));
        ptr += 1;
    }
    poke8(mem, ptr, 0x00); // end of pattern
    ptr += 1;
}

uint32_t write_svg_song(std::vector<uint8_t>& mem, const bbsong::song& song,
                        std::vector<source_relocation>& relocations) {
    std::vector<bool> used = used_patterns(song);
    std::vector<uint16_t> patt_addr1(song.pattern_count(), 0);
    std::vector<uint16_t> patt_addr2(song.pattern_count(), 0);
    std::vector<uint16_t> perc_addr(song.pattern_count(), 0);

    uint32_t ptr = patt_addr_base;
    for (std::size_t pat = 0; pat < song.pattern_count(); ++pat) {
        if (!used[pat]) continue;

        int32_t raw_tempo = 21 - static_cast<int32_t>(song[pat].tempo());
        if (raw_tempo < 1) raw_tempo = 1;
        uint8_t tempo = static_cast<uint8_t>(raw_tempo);

        patt_addr1[pat] = static_cast<uint16_t>(ptr);
        poke8(mem, ptr, tempo);
        ptr += 1;
        ptr = write_svg_pattern_channel(mem, ptr, song[pat], 1);

        patt_addr2[pat] = static_cast<uint16_t>(ptr);
        poke8(mem, ptr, tempo);
        ptr += 1;
        ptr = write_svg_pattern_channel(mem, ptr, song[pat], 2);

        perc_addr[pat] = static_cast<uint16_t>(ptr);
        write_svg_drum_pattern(mem, ptr, song[pat]);
    }

    uint32_t pattern_end = ptr;
    ptr = song_addr;
    poke16(mem, patch_song_addr_ptr, static_cast<uint16_t>(song_addr));

    int max_arp = highest_arpeggio(song);
    const auto& ornaments = song.savage_ornaments();

    // Channel 1 header: song length, loop start, and 3 bytes
    // reserved for the (not yet known) CH1 pattern-list pointer.
    poke8(mem, ptr, static_cast<uint8_t>(song.layout().size() * 2));
    ptr += 1;
    poke8(mem, ptr, static_cast<uint8_t>(song.loop_start() * 2));
    ptr += 1;
    uint32_t ch1_list_ptr_at = ptr;
    ptr += 3;

    // Channel 2 header: same shape.
    poke8(mem, ptr, static_cast<uint8_t>(song.layout().size() * 2));
    ptr += 1;
    poke8(mem, ptr, static_cast<uint8_t>(song.loop_start() * 2));
    ptr += 1;
    uint32_t ch2_list_ptr_at = ptr;
    ptr += 3;

    // Percussion header: same shape again.
    poke8(mem, ptr, static_cast<uint8_t>(song.layout().size() * 2));
    ptr += 1;
    poke8(mem, ptr, static_cast<uint8_t>(song.loop_start() * 2));
    ptr += 1;
    uint32_t perc_list_ptr_at = ptr;
    ptr += 3;

    poke16(mem, patch_ornament_offset_ptr, static_cast<uint16_t>(ptr));

    int arp_offset = 0;
    for (int i = 0; i <= max_arp; ++i) {
        poke8(mem, ptr, static_cast<uint8_t>(arp_offset & 0xff));
        ptr += 1;
        std::size_t len = static_cast<std::size_t>(i) < ornaments.size() ? ornaments[static_cast<std::size_t>(i)].size() : 0;
        arp_offset += static_cast<int>(len) + 1;
    }

    poke16(mem, patch_ornament_data_ptr, static_cast<uint16_t>(ptr));
    poke8(mem, ptr, 0x80); // ornament 0's placeholder entry
    ptr += 1;
    for (int i = 1; i <= max_arp; ++i) {
        if (static_cast<std::size_t>(i) < ornaments.size()) {
            const bbsong::savage_ornament& orn = ornaments[static_cast<std::size_t>(i)];
            // bbsong::savage_ornament decodes the .bbsong file's own
            // packed byte (7-bit signed offset, loop flag in bit 7
            // of the *last* entry) into a clean int8_t + looped()
            // pair; Beepola's player expects that same packed byte
            // back in memory, so it has to be re-encoded here rather
            // than just writing the offset as-is.
            for (std::size_t j = 0; j < orn.size(); ++j) {
                uint8_t bits7 = static_cast<uint8_t>(orn[j]) & 0x7f;
                bool is_last = (j + 1 == orn.size());
                uint8_t encoded = (is_last && orn.looped()) ? static_cast<uint8_t>(bits7 | 0x80) : bits7;
                poke8(mem, ptr, encoded);
                ptr += 1;
            }
        }
        poke8(mem, ptr, 0xff); // ornament terminator
        ptr += 1;
    }

    poke_relocatable16(mem, relocations, ch1_list_ptr_at,
                       static_cast<uint16_t>(ptr));
    for (uint8_t step : song.layout()) {
        poke_relocatable16(mem, relocations, ptr, patt_addr1[step]);
        ptr += 2;
    }

    poke_relocatable16(mem, relocations, ch2_list_ptr_at,
                       static_cast<uint16_t>(ptr));
    for (uint8_t step : song.layout()) {
        poke_relocatable16(mem, relocations, ptr, patt_addr2[step]);
        ptr += 2;
    }

    poke_relocatable16(mem, relocations, perc_list_ptr_at,
                       static_cast<uint16_t>(ptr));
    for (uint8_t step : song.layout()) {
        poke_relocatable16(mem, relocations, ptr, perc_addr[step]);
        ptr += 2;
    }
    return std::max(ptr, pattern_end);
}

} // namespace

bbsong::engine svg_compiler::target_engine() const { return bbsong::engine::svg; }
std::string svg_compiler::display_name() const { return "Savage"; }
bool svg_compiler::needs_interrupt_vector_table() const { return false; }

compile_result svg_compiler::compile(const bbsong::song& song, const compile_options& options) const {
    (void)options; // player load address, entry point, and stack are fixed by the embedded image

    if (song.song_engine() != bbsong::engine::svg) {
        throw std::invalid_argument("svg_compiler can only compile songs with song_engine() == svg");
    }
    if (song.pattern_count() == 0) {
        throw std::runtime_error("cannot compile a song with no patterns");
    }
    if (song.layout().empty()) {
        throw std::runtime_error("cannot compile a song with an empty layout");
    }

    compile_result result;
    result.memory.assign(svg::player_image, svg::player_image + svg::player_image_size);
    result.entry_point = 0x8000;
    result.stack_pointer = 0x7ff0;
    result.row_tick_address = row_tick_address;
    result.new_pattern_address = new_pattern_address;

    record_player_relocations(result.memory, result.source_relocations);

    uint32_t end = write_svg_song(
        result.memory, song, result.source_relocations);
    std::sort(result.source_relocations.begin(),
              result.source_relocations.end(),
              [](const source_relocation& lhs,
                 const source_relocation& rhs) {
                  return lhs.address < rhs.address;
              });
    result.load_segments.push_back({0x8000,
        std::vector<uint8_t>(result.memory.begin() + 0x8000,
                             result.memory.begin() + end)});
    result.source_regions = {
        {0x8000, 0x0771, source_region_kind::engine_code, "savage_player"},
        {0x8771, song_addr - 0x8771, source_region_kind::engine_data,
         "reserved_player_space"},
        {static_cast<uint16_t>(song_addr), end - song_addr,
         source_region_kind::song_data, "music_and_pattern_data"}
    };

    return result;
}

} // namespace z80gen
