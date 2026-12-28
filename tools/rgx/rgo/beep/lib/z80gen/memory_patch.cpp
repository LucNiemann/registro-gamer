//
// Implements the shared engine-compiler memory-patch helpers.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#include "memory_patch.h"

#include <stdexcept>

namespace z80gen {
namespace detail {

void check_addr(uint32_t addr, uint32_t bytes) {
    if (addr + bytes > 0x10000) {
        throw std::runtime_error("song is too large to compile for this engine: "
                                  "compiled data overflows the Z80 address space");
    }
}

void poke8(std::vector<uint8_t>& mem, uint32_t addr, uint8_t value) {
    check_addr(addr, 1);
    mem[addr] = value;
}

void poke16(std::vector<uint8_t>& mem, uint32_t addr, uint16_t value) {
    check_addr(addr, 2);
    mem[addr] = static_cast<uint8_t>(value & 0xff);
    mem[addr + 1] = static_cast<uint8_t>(value >> 8);
}

void poke_relocatable16(std::vector<uint8_t>& mem,
                        std::vector<source_relocation>& relocations,
                        uint32_t addr, uint16_t target) {
    poke16(mem, addr, target);
    relocations.push_back({static_cast<uint16_t>(addr), target});
}

void record_relocatable16(const std::vector<uint8_t>& mem,
                          std::vector<source_relocation>& relocations,
                          uint32_t addr) {
    check_addr(addr, 2);
    const uint16_t target = static_cast<uint16_t>(
        mem[addr] | (static_cast<uint16_t>(mem[addr + 1]) << 8));
    relocations.push_back({static_cast<uint16_t>(addr), target});
}

void record_relocatable8(const std::vector<uint8_t>& mem,
                         std::vector<source_relocation>& relocations,
                         uint32_t addr, uint16_t target,
                         source_relocation_kind kind) {
    if (kind == source_relocation_kind::absolute16) {
        throw std::invalid_argument(
            "record_relocatable8 requires a byte relocation kind");
    }
    check_addr(addr, 1);
    const uint8_t expected = kind == source_relocation_kind::low_byte8 ?
        static_cast<uint8_t>(target & 0xff) :
        static_cast<uint8_t>(target >> 8);
    if (mem[addr] != expected) {
        throw std::logic_error(
            "embedded address byte disagrees with its relocation target");
    }
    relocations.push_back({static_cast<uint16_t>(addr), target, kind});
}

std::vector<bool> used_patterns(const bbsong::song& song) {
    std::vector<bool> used(song.pattern_count(), false);
    for (uint8_t step : song.layout()) {
        if (step >= song.pattern_count()) {
            throw std::runtime_error("song layout references a pattern index beyond pattern_count()");
        }
        used[step] = true;
    }
    return used;
}

} // namespace detail
} // namespace z80gen
