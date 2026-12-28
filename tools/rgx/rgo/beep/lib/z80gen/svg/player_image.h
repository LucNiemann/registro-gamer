//
// Declares the embedded copy of Beepola's Savage player image.
// Private to the z80gen library implementation; not installed as a
// public header. See VENDORED.md in this directory.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef Z80GEN_SVG_PLAYER_IMAGE_H
#define Z80GEN_SVG_PLAYER_IMAGE_H

#include <cstddef>
#include <cstdint>

namespace z80gen {
namespace svg {

extern const uint8_t player_image[];
extern const std::size_t player_image_size;

} // namespace svg
} // namespace z80gen

#endif // Z80GEN_SVG_PLAYER_IMAGE_H
