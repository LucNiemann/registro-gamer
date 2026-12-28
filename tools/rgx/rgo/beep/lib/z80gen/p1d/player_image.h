//
// Declares the embedded copy of Beepola's Phaser1 (Digital Drums) player image.
// Private to the z80gen library implementation; not installed as a
// public header. See VENDORED.md in this directory.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef Z80GEN_P1D_PLAYER_IMAGE_H
#define Z80GEN_P1D_PLAYER_IMAGE_H

#include <cstddef>
#include <cstdint>

namespace z80gen {
namespace p1d {

extern const uint8_t player_image[];
extern const std::size_t player_image_size;

} // namespace p1d
} // namespace z80gen

#endif // Z80GEN_P1D_PLAYER_IMAGE_H
