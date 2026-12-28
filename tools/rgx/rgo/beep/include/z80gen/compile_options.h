//
// Options passed to a z80gen::compiler when turning a bbsong::song
// into Z80 output for one specific tone generation engine. These
// mirror the parameters Beepola's own engine plugin interface
// passes to its GetAsm() entry point (see doc/EngineDLLSpec.txt in
// https://github.com/atsidaev/beepola), since that is the contract
// every engine-specific compiler ultimately has to satisfy.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef Z80GEN_COMPILE_OPTIONS_H
#define Z80GEN_COMPILE_OPTIONS_H

#include <cstdint>
#include <optional>
#include <vector>

namespace z80gen {

//
// How the compiled player should react to a keypress during
// playback, for engines that support the distinction.
//
enum class keypress_behavior {
    ignore,       // keep playing regardless of key state
    stop,         // stop playback on any keypress
    step          // play one row and return, advancing on each call
};

//
// Parameters controlling how a song is compiled for one engine. Not
// every compiler can honor every option: one built around a fixed,
// already-assembled player image (patching in only the song data)
// may not be able to relocate that player to an arbitrary address,
// for example. Each compiler documents which options it honors.
//
struct compile_options {
    //
    // Requested load/ORG address for the player routine. Beepola
    // accepts 32768-65535 for its own compiler; most engines are
    // only ever compiled into the upper part of a 48K/128K
    // Spectrum's memory map. A compiler built around a fixed,
    // pre-assembled player image may ignore this and always use
    // that image's own address.
    //
    uint16_t address = 32768;

    //
    // Border colour (0-7) the player routine sets while playing.
    //
    uint8_t border_color = 0;

    //
    // If true, playback loops back to the song's loop_start step at
    // the end of layout(); otherwise the player returns once.
    //
    bool loop = true;

    //
    // Keypress handling during playback, for engines that support it.
    //
    keypress_behavior on_keypress = keypress_behavior::ignore;

    //
    // Desired location of the IM2 interrupt vector table, e.g.
    // 0xfe00. Required when compiler::needs_interrupt_vector_table()
    // is true for the target engine, ignored otherwise.
    //
    std::optional<uint16_t> vector_table_address;

    // Song-wide target-voice volume levels, in physical engine-channel
    // order. An empty vector selects the engine defaults. Engines that
    // support this setting define their own range and required channel
    // count; QChan requires four tone values. AY accepts tone A/B/C followed
    // by percussion, also four values. Every level is in the range 1-15.
    std::vector<uint8_t> channel_volumes;
};

} // namespace z80gen

#endif // Z80GEN_COMPILE_OPTIONS_H
