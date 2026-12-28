//
// z80play::beeper_renderer runs a z80gen::compile_result (a
// compiled, ready-to-execute Z80 memory image) through an emulated
// Z80 CPU and renders the ZX Spectrum beeper's single-bit output
// (port 0xfe, bit 4) as mono 16-bit PCM samples. It hides the
// vendored lib/z80cpu core entirely: nothing outside this library
// needs to know beepolix uses an emulated Z80 to produce audio.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef Z80PLAY_BEEPER_RENDERER_H
#define Z80PLAY_BEEPER_RENDERER_H

#include <cstddef>
#include <cstdint>
#include <functional>
#include <memory>

#include "z80gen/compile_result.h"

namespace z80play {

//
// A position event fired while stepping the emulated CPU: the
// player reached its row_tick_address (fires once per interrupt
// frame, 50 times a second - not once per row, see
// z80gen::compile_result) or its new_pattern_address (playback
// moved to a new pattern).
//
enum class position_event { tick, new_pattern };

class beeper_renderer {
public:
    //
    // Parameters:
    //      compiled    - A compiled image, as produced by any
    //                    z80gen::compiler. compiled.memory must be
    //                    exactly z80gen::address_space_size bytes.
    //      sample_rate - Output sample rate in Hz.
    //
    explicit beeper_renderer(const z80gen::compile_result& compiled, uint32_t sample_rate = 44100);
    ~beeper_renderer();

    beeper_renderer(beeper_renderer&&) noexcept;
    beeper_renderer& operator=(beeper_renderer&&) noexcept;
    beeper_renderer(const beeper_renderer&) = delete;
    beeper_renderer& operator=(const beeper_renderer&) = delete;

    //
    // Register a callback invoked synchronously, from within
    // render(), each time the emulated CPU reaches
    // compiled.row_tick_address (position_event::tick) or
    // compiled.new_pattern_address (position_event::new_pattern).
    // Replaces any previously registered callback; pass an empty
    // std::function to stop reporting position. Does nothing useful
    // if the compiler that produced compiled did not set those
    // addresses - this is where a caller hooks in a tracker-style
    // "current pattern and row" display (see
    // z80gen::compile_result::row_tick_address for how to turn
    // tick events into an actual row number).
    //
    void on_position_event(std::function<void(position_event)> callback);

    //
    // Render count mono samples into out, stepping the emulated CPU
    // (and its periodic 50Hz interrupt, matching a real ZX
    // Spectrum's frame interrupt) as needed. A compiled song loops
    // forever once it reaches its loop point, so this never runs
    // out of audio to produce; the caller decides when to stop
    // calling it.
    //
    void render(int16_t* out, std::size_t count);

private:
    struct impl;
    std::unique_ptr<impl> impl_;
};

} // namespace z80play

#endif // Z80PLAY_BEEPER_RENDERER_H
