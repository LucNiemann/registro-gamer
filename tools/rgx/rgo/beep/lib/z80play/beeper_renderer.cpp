//
// Implements z80play::beeper_renderer on top of the vendored z80cpu
// core (lib/z80cpu/z80.h). The vendored core is plain C99 with no
// C++ linkage guards of its own, so it is wrapped in extern "C"
// here rather than modifying the vendored header.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "z80play/beeper_renderer.h"

#include <functional>
#include <optional>
#include <stdexcept>
#include <vector>

extern "C" {
#include "z80.h"
}

namespace z80play {

namespace {

// A real 48K ZX Spectrum's CPU clock and frame-interrupt rate. The
// player routines this library runs were all written assuming
// exactly this timing.
constexpr double z80_clock_hz = 3500000.0;
constexpr unsigned long t_states_per_frame = 69888;

// Peak amplitude for the beeper's two output levels, comfortably
// below INT16_MAX to leave headroom and avoid clipping.
constexpr int16_t beeper_amplitude = 12000;

// The ZX Spectrum beeper is bit 4 of whatever is OUT'd to port 0xfe
// (conventionally; software always uses that exact port).
constexpr uint8_t beeper_port = 0xfe;
constexpr uint8_t beeper_bit = 0x10;

} // namespace

struct beeper_renderer::impl {
    std::vector<uint8_t> memory;
    ::z80 cpu{};
    uint32_t sample_rate = 44100;
    double t_state_budget = 0.0;
    unsigned long frame_cyc = 0;
    bool beeper_level = false;
    int16_t last = -beeper_amplitude;

    std::optional<uint16_t> row_tick_address;
    std::optional<uint16_t> new_pattern_address;
    std::function<void(position_event)> position_callback;

    static uint8_t read_byte(void* userdata, uint16_t addr) {
        return static_cast<impl*>(userdata)->memory[addr];
    }

    static void write_byte(void* userdata, uint16_t addr, uint8_t value) {
        static_cast<impl*>(userdata)->memory[addr] = value;
    }

    static uint8_t port_in(::z80*, uint8_t) {
        // No keyboard or other input hardware is emulated; a real
        // Spectrum's ULA returns 0xff on an idle bus for the bits
        // this affects.
        return 0xff;
    }

    static void port_out(::z80* cpu, uint8_t port, uint8_t value) {
        auto* self = static_cast<impl*>(cpu->userdata);
        if (port == beeper_port) self->beeper_level = (value & beeper_bit) != 0;
    }
};

beeper_renderer::beeper_renderer(const z80gen::compile_result& compiled, uint32_t sample_rate)
    : impl_(std::make_unique<impl>()) {
    if (compiled.memory.size() != z80gen::address_space_size) {
        throw std::invalid_argument("beeper_renderer requires a full 64K compiled memory image");
    }
    if (sample_rate == 0) {
        throw std::invalid_argument("beeper_renderer requires a non-zero sample rate");
    }

    impl_->memory = compiled.memory;
    impl_->sample_rate = sample_rate;
    impl_->row_tick_address = compiled.row_tick_address;
    impl_->new_pattern_address = compiled.new_pattern_address;

    z80_init(&impl_->cpu);
    impl_->cpu.read_byte = &impl::read_byte;
    impl_->cpu.write_byte = &impl::write_byte;
    impl_->cpu.port_in = &impl::port_in;
    impl_->cpu.port_out = &impl::port_out;
    impl_->cpu.userdata = impl_.get();
    impl_->cpu.pc = compiled.entry_point;
    impl_->cpu.sp = compiled.stack_pointer;
}

beeper_renderer::~beeper_renderer() = default;
beeper_renderer::beeper_renderer(beeper_renderer&&) noexcept = default;
beeper_renderer& beeper_renderer::operator=(beeper_renderer&&) noexcept = default;

void beeper_renderer::on_position_event(std::function<void(position_event)> callback) {
    impl_->position_callback = std::move(callback);
}

void beeper_renderer::render(int16_t* out, std::size_t count) {
    double t_states_per_sample = z80_clock_hz / static_cast<double>(impl_->sample_rate);

    // (Registro Gamer) the level is averaged over the T-states of each sample, so pulse-width engines keep their timbre
    for (std::size_t i = 0; i < count; ++i) {
        impl_->t_state_budget += t_states_per_sample;
        double high = 0, all = 0;

        while (impl_->t_state_budget > 0.0) {
            unsigned long before = impl_->cpu.cyc;
            bool level = impl_->beeper_level;
            z80_step(&impl_->cpu);
            unsigned long elapsed = impl_->cpu.cyc - before;
            impl_->t_state_budget -= static_cast<double>(elapsed);
            all += static_cast<double>(elapsed); if (level) high += static_cast<double>(elapsed);

            impl_->frame_cyc += elapsed;
            if (impl_->frame_cyc >= t_states_per_frame) {
                impl_->frame_cyc -= t_states_per_frame;
                z80_gen_int(&impl_->cpu, 0xff); // IM1 player: data byte is ignored
            }

            if (impl_->position_callback) {
                if (impl_->row_tick_address && impl_->cpu.pc == *impl_->row_tick_address) {
                    impl_->position_callback(position_event::tick);
                }
                if (impl_->new_pattern_address && impl_->cpu.pc == *impl_->new_pattern_address) {
                    impl_->position_callback(position_event::new_pattern);
                }
            }
        }

        if (all > 0) impl_->last = static_cast<int16_t>((high / all * 2 - 1) * beeper_amplitude);
        out[i] = impl_->last;
    }
}

} // namespace z80play
