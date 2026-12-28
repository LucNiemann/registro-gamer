//
// Declares the embedded copy of Beepola's The Music Box player image.
// Private to the z80gen library implementation; not installed as a
// public header. See VENDORED.md in this directory.
//
// GPL 3.0 License (see: LICENSE)
// Copyright (C) 2026 tomaz stih
//

#ifndef Z80GEN_TMB_PLAYER_IMAGE_H
#define Z80GEN_TMB_PLAYER_IMAGE_H

#include <cstddef>
#include <cstdint>

namespace z80gen {
namespace tmb {

extern const uint8_t player_image[];
extern const std::size_t player_image_size;

} // namespace tmb
} // namespace z80gen

#endif // Z80GEN_TMB_PLAYER_IMAGE_H
