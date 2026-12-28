//
// Implements z80gen::p1d_compiler: patches a bbsong::song's compiled
// instrument table and pattern event streams into a copy of
// Beepola's own P1D player image. The song/pattern data writer is
// shared with p1s_compiler (see phaser1_common.h) since Beepola's own
// TSpecEmu.LoadP1SSong calls the very same P1DAddPatternData that
// LoadP1DSong does - the two engines only differ in a couple of
// player-image patch addresses. See lib/z80gen/p1d/VENDORED.md for
// the data format and a note about the Pascal source's own confusing
// channel-swap.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "z80gen/p1d_compiler.h"

#include <stdexcept>

#include "p1d/player_image.h"
#include "phaser1_common.h"

namespace z80gen {

namespace {

constexpr uint32_t patch_pattern_ptr = 0x8251;
constexpr uint32_t patch_note_ptr = 0x8252; // 2 bytes

// From TSpecEmu.SetEngine's iPatternTickAddr[0] / iNewPatternAddr[1]
// for P1D. Measured the same way as tmb/msd (stepping the emulator
// directly and watching each candidate address over tens of seconds
// of continuous playback), and P1D turns out to disagree with both:
//   - iNewPatternAddr[0] (0x8044) only ever fires once, right at
//     startup - it is not a per-pattern trigger here. [1] (0x8046)
//     is the one that fires every time playback advances to a new
//     pattern in the layout, so that is the address used below.
//   - iPatternTickAddr[0] (0x8156) does not fire once per row the
//     way it does for tmb/msd. It fires once per idle-time unit the
//     player's own countdown loop consumes (P1DAddPatternData's
//     "one_tick" = 17 - tempo), which is several times per row: e.g.
//     at tempo 6 (one_tick = 11), measured rates were ~11.3-11.7
//     fires per row across 4-row and 8-row test patterns, not 1.
//     iPatternTickAddr[1] (0x8221) never fired at all in testing.
//     It is still exposed as row_tick_address since it is a real,
//     tempo-proportional playback clock - just a finer-grained one
//     than "once per row" - but callers wanting exact row boundaries
//     should rely on new_pattern_address instead.
constexpr uint16_t row_tick_address = 0x8156;    // 33110
constexpr uint16_t new_pattern_address = 0x8046; // 32838

} // namespace

bbsong::engine p1d_compiler::target_engine() const { return bbsong::engine::p1d; }
std::string p1d_compiler::display_name() const { return "Phaser1 (Digital Drums)"; }
bool p1d_compiler::needs_interrupt_vector_table() const { return false; }

compile_result p1d_compiler::compile(const bbsong::song& song, const compile_options& options) const {
    (void)options; // player load address, entry point, and stack are fixed by the embedded image

    if (song.song_engine() != bbsong::engine::p1d) {
        throw std::invalid_argument("p1d_compiler can only compile songs with song_engine() == p1d");
    }
    if (song.pattern_count() == 0) {
        throw std::runtime_error("cannot compile a song with no patterns");
    }
    if (song.layout().empty()) {
        throw std::runtime_error("cannot compile a song with an empty layout");
    }

    compile_result result;
    result.memory.assign(p1d::player_image, p1d::player_image + p1d::player_image_size);
    result.entry_point = 0x8000;
    result.stack_pointer = 0x7ff0;
    result.row_tick_address = row_tick_address;
    result.new_pattern_address = new_pattern_address;

    uint32_t end = detail::write_phaser1_song(
        result.memory, song, patch_pattern_ptr, patch_note_ptr,
        result.source_relocations);
    result.load_segments.push_back({0x8000,
        std::vector<uint8_t>(result.memory.begin() + 0x8000,
                             result.memory.begin() + end)});
    result.source_regions = {
        {0x8000, 0x0256, source_region_kind::engine_code,
         "phaser1_digital_player"},
        {0x8256, 0x8700 - 0x8256, source_region_kind::engine_data,
         "frequency_and_drum_samples"},
        {0x8700, end - 0x8700, source_region_kind::song_data, "music_data"}
    };

    return result;
}

} // namespace z80gen
