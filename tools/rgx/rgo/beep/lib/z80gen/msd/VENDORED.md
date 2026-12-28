# Vendored: MSD (The Music Studio) player image

Same provenance and licensing as `lib/z80gen/sfx/VENDORED.md`. This
is `msd.img` from the same upstream
([atsidaev/beepola](https://github.com/atsidaev/beepola)), Beepola's
pre-assembled player for the MSD ("The Music Studio") engine.

## What this actually is

- **Entry point**: `$8000`, **stack pointer**: `$7ff0`.
- **Compiled song data** goes at `$80cb` onward. Structurally close
  to TMB (fixed bytes per row from a lookup table, loop point patched
  into the player's own code, the same three-byte NOP trick at
  `$8001`), but with a 0xFE row terminator (not TMB's 0x00), a
  narrower note range (0-36, versus TMB's 0-52), and drums: a row
  with a drum hit (`Drum[i]` in 0x81-0x8D) writes the channel 1
  frequency plus a drum-specific byte in place of channel 2's
  frequency, so channel 2 and a drum can't sound on the same row.
- Ported from `TSpecEmu.LoadMSDSong` / `MSDAddNoteData` /
  `MSDAddDrumData` / `GetMSDNoteFreq` in `SpecEmu.pas`.
