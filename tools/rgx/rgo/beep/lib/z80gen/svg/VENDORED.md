# Vendored: SVG (Savage) player image

Same provenance and licensing as `lib/z80gen/sfx/VENDORED.md`. This
is `svg.img` from the same upstream
([atsidaev/beepola](https://github.com/atsidaev/beepola)), Beepola's
pre-assembled player for the Savage engine.

## What this actually is

- **Entry point**: `$8000`, **stack pointer**: `$7ff0`, same as every
  other engine.
- The most elaborate data format ported so far: three *independent*
  run-length-encoded streams per song (channel 1 notes, channel 2
  notes, and percussion), plus a shared table of ornaments (short
  pitch-offset arpeggios, referenced by index from either channel).
  Song data lives at a fixed `$88b8` (35000), pattern data at a
  fixed `$8ca0` (36000). Three patch addresses (`$803b`, `$82a2`,
  `$82ef`) point the player at the song header, the ornament offset
  table, and the ornament data respectively.
- Each note channel's stream is note-length run-length-encoded
  (`0xe0`-`0xff` = "hold for 1-32 rows, note byte follows"; a bare
  note byte reuses the *previous* run's length), interleaved with
  effect-prefix bytes for glissando (`0x81`), skew (`0x85`), skew-XOR
  (`0x87`), an FX-enable marker (`0x86`), and an ornament-select byte
  (`0xc0`-`0xdf`, ornament index 0-31). `0x80` is rest, `0x82` ends
  the pattern.
- **A genuine quirk preserved from the original source**: the note
  transform (raise by 6 if below 60, fold 101-106 down to 0-5, remap
  the 0x82 rest sentinel to 0x80) is applied to the *carried-over*
  note on every non-idle row, not just rows with a fresh note value.
  A note built from a raw value below 54 lands below 60 after one
  transform and will silently creep upward by 6 semitones again each
  time an effects-only row (no fresh note, but some other column set)
  follows it, until it reaches 60 and stabilizes. Confirmed by hand-
  tracing `SvgAddPatternData` in `SpecEmu.pas`, not guessed at -
  ported faithfully rather than fixed, per this project's approach to
  every other engine's own quirks (see e.g. p1d's channel swap).
- Ornament data has its own subtlety: `bbsong::savage_ornament`
  decodes the .bbsong *file's* packed byte (a 7-bit signed offset
  with a loop flag in bit 7 of the last entry) into a clean `int8_t`
  + `looped()` pair, but Beepola's player expects that same packed
  byte back in memory - `svg_compiler.cpp` re-encodes it rather than
  writing the offset as-is.
- `GetHighestArpeggio`'s Pascal starts its search at 0, not -1, so
  its "no arpeggios anywhere" fallback (forcing an ornament reference
  onto the first row) is dead code that never actually runs; not
  replicated here since it can't run in the original either.

## Playback stability: a real, unresolved limitation

Unlike every other engine ported so far, **multi-pattern SVG songs
are not confirmed stable for continuous play**, and this is
documented honestly rather than glossed over:

- The *compiled song/pattern/ornament data* is confirmed byte-exact
  against a hand-traced example (see `test_svg_compiler` in
  `tests/test_z80gen.cpp`) - this was hand-verified line-by-line
  against `SpecEmu.pas`, the same way as every other engine.
- A **single-pattern, self-looping** song plays back correctly and
  stably for 60+ seconds of continuous real emulation (audio toggles
  normally, `row_tick_address` fires steadily throughout).
- A song whose **layout has more than one step** - even two entries
  pointing at the *same* pattern - reliably derails after a fixed
  number of frames of continuous play (observed consistently at
  frame 2100, i.e. 42 real seconds at 50Hz, regardless of whether the
  layout has 2 or 3 steps or whether they reference the same or
  different patterns): the emulated CPU eventually executes a `RET`
  that pops a garbage address from the stack and jumps into low
  memory, which this project's toolchain never loads any ROM into.
- This was narrowed down, not just observed: the *unpatched* `svg.img`
  runs its own default state stably for 60+ seconds on its own
  (ruling out an emulator fidelity bug or a fundamentally broken
  image), the stack pointer convention (`$7ff0`) matches what
  Beepola's own UI code uses unconditionally for every engine
  (ruling out a stack/data collision from an engine-specific SP
  requirement), and the compiled bytes for the layout header/pointers
  match the hand-traced expected values exactly. What's left
  unexplained is why exercising the layout-advance code path at all
  (i.e. `layout().size() > 1`) leads to a stack imbalance after a
  fixed amount of run time - which points at a latent issue in
  Beepola's own pre-built `svg.img` binary reached only by this less
  common configuration, rather than at the compiled data, but this
  was not confirmed by disassembling the player routine itself.
- Practical effect: treat SVG support as **experimental for
  multi-pattern songs**. Single-pattern (or otherwise very short)
  songs are solid.

## Position tracking

`iPatternTickAddr[0]` (`$8211`) and `iNewPatternAddr[0]` (`$8128`)
are the only candidates Beepola's own `SetEngine` offers for this
engine - unlike p1d/p1s, there is no `[1]` to fall back to. Measured
against a *stable, single-pattern* song:

- `row_tick_address` (`$8211`) fires steadily and roughly
  proportionally to elapsed playback time.
- `new_pattern_address` (`$8128`) fires **once**, at startup, and
  never again - even across 60 seconds of a working, audibly-looping
  single-pattern song. Unlike every other engine ported so far, it
  cannot be relied on as a per-loop or per-pattern-change signal here.
  Callers wanting to know when a Savage song's audible loop restarts
  cannot currently rely on either exposed address for that; only
  `row_tick_address`'s steady ticking is meaningful.
