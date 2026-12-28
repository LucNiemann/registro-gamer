# Vendored: P1S (Phaser1, Synthesized Drums) player image

Same provenance and licensing as `lib/z80gen/sfx/VENDORED.md`. This
is `p1s.img` from the same upstream
([atsidaev/beepola](https://github.com/atsidaev/beepola)), Beepola's
pre-assembled player for the P1S (Phaser1, "Synthesized Drums"
variant) engine.

## What this actually is

- **Entry point**: `$8000`, **stack pointer**: `$7ff0`.
- Song/pattern data format, layout, and compiled bytes are **byte-
  for-byte identical to P1D's** - Beepola's own
  `TSpecEmu.LoadP1SSong` calls the very same `P1DAddPatternData` that
  `LoadP1DSong` does. See `lib/z80gen/p1d/VENDORED.md` for the full
  data format; `p1s_compiler.cpp` reuses P1D's writer via
  `lib/z80gen/phaser1_common.h`.
- The only things that actually differ from P1D are the player
  image itself (P1S synthesizes its drum sounds in code rather than
  looking them up in a sample table baked into the image) and two
  patch addresses: `PATTERN_PTR` is at `$8293` (P1D: `$8251`) and the
  2-byte `NOTE_PTR` at `$8294` (P1D: `$8252`).
- `row_tick_address`/`new_pattern_address` are the same numeric
  values Beepola's `SetEngine` assigns P1D
  (`iPatternTickAddr[0]`/`iNewPatternAddr[1]` = `$8156`/`$8046`), and
  were re-confirmed by the same direct emulator-stepping measurement
  used for P1D (not assumed identical just because the source
  numbers matched) - see `p1s_compiler.cpp` for what they mean.
