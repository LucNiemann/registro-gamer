//
// Implements z80gen::p1s_compiler: patches a bbsong::song's compiled
// instrument table and pattern event streams into a copy of
// Beepola's own P1S player image, reusing p1d_compiler's song/pattern
// data writer (see phaser1_common.h) since Beepola's own
// TSpecEmu.LoadP1SSong calls the very same P1DAddPatternData that
// LoadP1DSong does. Only the player image and its PATTERN_PTR/
// NOTE_PTR patch addresses differ from p1d_compiler.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "z80gen/p1s_compiler.h"

#include <stdexcept>

#include "p1s/player_image.h"
#include "memory_patch.h"
#include "phaser1_common.h"

namespace z80gen {

namespace {

constexpr uint32_t patch_pattern_ptr = 0x8293;
constexpr uint32_t patch_note_ptr = 0x8294; // 2 bytes

// From TSpecEmu.SetEngine's iPatternTickAddr[0] / iNewPatternAddr[1]
// for P1S - identical addresses to P1D's, and confirmed by the same
// direct-stepping measurement to behave identically: iNewPatternAddr
// [0] (0x8044) only fires once at startup, [1] (0x8046) fires once
// per pattern change; iPatternTickAddr[0] (0x8156) fires several
// times per row (once per idle-time unit), not once per row. See
// p1d_compiler.cpp for the fuller explanation - it applies verbatim
// here since P1S's player image is structurally the same shell
// around a different drum-synthesis routine.
constexpr uint16_t row_tick_address = 0x8156;    // 33110
constexpr uint16_t new_pattern_address = 0x8046; // 32838

// The synthesized-drum selector at $8221 indexes this inline table of nine
// player routine addresses. They are data words, not instruction operands.
constexpr uint16_t drum_dispatch_table = 0x830e;
constexpr std::size_t drum_dispatch_count = 9;

} // namespace

bbsong::engine p1s_compiler::target_engine() const { return bbsong::engine::p1s; }
std::string p1s_compiler::display_name() const { return "Phaser1 (Synthesized Drums)"; }
bool p1s_compiler::needs_interrupt_vector_table() const { return false; }

compile_result p1s_compiler::compile(const bbsong::song& song, const compile_options& options) const {
    (void)options; // player load address, entry point, and stack are fixed by the embedded image

    if (song.song_engine() != bbsong::engine::p1s) {
        throw std::invalid_argument("p1s_compiler can only compile songs with song_engine() == p1s");
    }
    if (song.pattern_count() == 0) {
        throw std::runtime_error("cannot compile a song with no patterns");
    }
    if (song.layout().empty()) {
        throw std::runtime_error("cannot compile a song with an empty layout");
    }

    compile_result result;
    result.memory.assign(p1s::player_image, p1s::player_image + p1s::player_image_size);
    result.entry_point = 0x8000;
    result.stack_pointer = 0x7ff0;
    result.row_tick_address = row_tick_address;
    result.new_pattern_address = new_pattern_address;

    for (std::size_t index = 0; index < drum_dispatch_count; ++index) {
        detail::record_relocatable16(
            result.memory, result.source_relocations,
            drum_dispatch_table + static_cast<uint32_t>(index * 2));
    }

    uint32_t end = detail::write_phaser1_song(
        result.memory, song, patch_pattern_ptr, patch_note_ptr,
        result.source_relocations);
    result.load_segments.push_back({0x8000,
        std::vector<uint8_t>(result.memory.begin() + 0x8000,
                             result.memory.begin() + end)});
    result.source_regions = {
        {0x8000, 0x02a3, source_region_kind::engine_code,
         "phaser1_synth_player"},
        {0x82a3, 0x8700 - 0x82a3, source_region_kind::engine_data,
         "frequency_drum_table_and_padding"},
        {0x8700, end - 0x8700, source_region_kind::song_data, "music_data"}
    };

    return result;
}

} // namespace z80gen
