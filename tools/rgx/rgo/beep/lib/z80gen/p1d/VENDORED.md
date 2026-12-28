# Vendored: P1D (Phaser1, Digital Drums) player image

Same provenance and licensing as `lib/z80gen/sfx/VENDORED.md`. This
is `p1d.img` from the same upstream
([atsidaev/beepola](https://github.com/atsidaev/beepola)), Beepola's
pre-assembled player for the P1D (Phaser1, "Digital Drums" variant)
engine.

## What this actually is

- **Entry point**: `$8000`, **stack pointer**: `$7ff0`.
- **Compiled data always starts at a fixed `$8700`** (unlike sfx/tmb/
  msd, whose data areas start right after their own, more compact,
  player code) and is patched via a single `MUSICDATA` pointer at
  `$8001`/`$8002`.
- Layout: `[loop_start*2][song_length*2][instrument table size
  (LE16)][instrument table: 4 bytes each - multiple, detune (LE16),
  phase][layout table: 2-byte pattern pointers][pattern event
  streams]`.
- Pattern data is a genuinely different shape from every other
  engine ported so far: not fixed-size rows and not run-length
  encoded note+duration pairs, but a **variable-length event
  stream** with idle-time compression (a byte 0x01-0x75 means "skip
  this many ticks"), note bytes (bit 7 always set), and drum trigger
  bytes (`0x76`-`0x7e`). An instrument is selected via an explicit
  `0xbd` event ahead of the note it applies to, derived from that
  row's channel 2 sustain value.
- The Pascal source's own variable naming is actively confusing here
  (worth knowing before reading `p1d_compiler.cpp`): the byte it
  calls `cNote1` is built from bbsong's **channel 2** data, and
  `cNote2` from **channel 1** — the two are swapped relative to what
  their names suggest. `p1d_compiler.cpp` keeps that swap (to stay a
  faithful port) but names its own local variables to make it
  explicit rather than reusing the confusing Pascal names.
- Confirms something `include/bbsong/cell.h` had flagged as an open
  question: `note` values 101-106 (`0x65`-`0x6a`) really are treated
  as a special "notes below F#1" sub-range for this engine — Phaser1
  maps them to offsets 0-5 rather than absurdly high semitones.
- Ported from `TSpecEmu.LoadP1DSong` / `P1DAddPatternData` /
  `AddIdleTime` in `SpecEmu.pas`, and `TSTSong.GetHighestInstrument`
  in `STSong.pas` (which instrument table entries actually get
  written: the highest instrument index any played pattern's channel
  2 sustain column references, clamped to 99; if none do, a single
  default all-zero instrument is written instead, matching Beepola's
  own fallback for a song with no instruments defined at all).
