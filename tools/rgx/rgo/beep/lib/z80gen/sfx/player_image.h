//
// Declares the embedded copy of Beepola's SFX engine player image.
// Private to the z80gen library implementation; not installed as a
// public header. See VENDORED.md in this directory.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef Z80GEN_SFX_PLAYER_IMAGE_H
#define Z80GEN_SFX_PLAYER_IMAGE_H

#include <cstddef>
#include <cstdint>

namespace z80gen {
namespace sfx {

//
// Full 64K Z80 address space snapshot containing Beepola's SFX
// player routine, entry point $8000, stack pointer $7ff0, exactly as
// shipped upstream. player_image_size is always 65536.
//
extern const uint8_t player_image[];
extern const std::size_t player_image_size;

} // namespace sfx
} // namespace z80gen

#endif // Z80GEN_SFX_PLAYER_IMAGE_H
