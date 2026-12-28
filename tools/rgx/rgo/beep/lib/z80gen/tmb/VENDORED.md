# Vendored: TMB (The Music Box) player image

Same provenance and licensing as `lib/z80gen/sfx/VENDORED.md` — see
that file for the full explanation. This is `tmb.img` from the same
upstream ([atsidaev/beepola](https://github.com/atsidaev/beepola)),
Beepola's pre-assembled player for the TMB ("The Music Box") engine.

## What this actually is

- **Entry point**: `$8000`, **stack pointer**: `$7ff0` — same as SFX;
  Beepola's live-preview convention for every self-contained engine.
- **Compiled song data** goes at `$80cf` onward. Unlike SFX, TMB has
  no run-length encoding: every row is a fixed 2 bytes (a frequency
  byte per channel, from a 53-entry note-to-frequency table — see
  `tmb_compiler.cpp`), and there is no sustain concept at all. The
  loop point and song length are patched directly into the player's
  own code (`$801e`, `$8026`) rather than embedded in the data
  stream with a terminator, which is why `tmb_compiler.cpp` also
  NOPs out three bytes at `$8001` (an instruction that would
  otherwise stomp the manually-patched start position).
- Ported from `TSpecEmu.LoadTMBSong` / `TMBAddNoteData` /
  `GetTMBNoteFreq` in `SpecEmu.pas`.
