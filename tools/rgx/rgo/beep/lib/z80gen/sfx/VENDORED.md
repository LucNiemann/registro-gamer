# Vendored: SFX player image

`player_image.cpp` is a compiled-in copy of `sfx.img`, the
pre-assembled Special FX (SFX) beeper engine player routine that
ships as a resource inside the Beepola Windows application.

- **Upstream**: https://github.com/atsidaev/beepola (`sfx.img`,
  repository root)
- **Author**: engine credited to the original beeper-engine authors
  per Beepola's own `credits.html`; Beepola integration by Chris
  Cowley / Grok Developments Ltd.
- **License**: per `atsidaev/beepola`'s `LICENSE.txt` — free to use
  provided the original authors are credited, this project's source
  stays published, and any derivative work is free of charge. See
  that file for the exact terms; beepolix satisfies all three by
  being GPL-3.0, crediting Beepola/the engine authors here, and
  publishing full source.
- **Commit**: `4145966` (the only commit in that mirror)
- **Format**: `xxd -i sfx.img`, output adapted into `player_image.cpp`
  (renamed identifiers, wrapped in `namespace z80gen::sfx`, added the
  project's file header) — the 65536 bytes of image data themselves
  are untouched.

## What this actually is

A full 64K Z80 address space snapshot: Beepola's own editor loads it
to preview notes and patterns as you type, via its own embedded Z80
emulator (`SpecEmu.pas`). Reverse-read from that Pascal source:

- **Entry point**: `$8000` (`SpecEmu.Register_PC := $8000`)
- **Stack pointer**: `$7ff0` (`SpecEmu.Register_SP := $7FF0`)
- **Compiled song data** goes at `$82c6` onward — see
  `sfx_compiler.cpp` in this directory, which is a line-for-line port
  of `TSpecEmu.LoadSFXSong` / `LoadSFXPattern` / `SFXAddNoteData`
  (`SpecEmu.pas`) from Pascal to C++: the same run-length-encoded
  note stream format, the same `$80`/`$81`/`$83`/`$85` sentinel
  bytes, the same two in-code pointer patches at `$8019`/`$801a`
  (song layout) and `$8020`/`$8021` (percussion layout).

Reusing this image sidesteps needing a Z80 assembler entirely (see
`docs/manuals` discussion history): `sfx_compiler` only ever *writes
data* into a copy of this image, never assembles new instructions.
The tradeoff is that the player's own load address ($8000) is fixed —
`compile_options::address` is not honored by `sfx_compiler`.
