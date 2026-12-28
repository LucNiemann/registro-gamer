# Vendored: z80cpu

A complete Z80 CPU emulator, vendored unmodified from upstream.

- **Upstream**: https://github.com/superzazu/z80
- **Author**: Nicolas Allemand
- **License**: MIT (see `LICENSE`)
- **Commit**: `d64fe10a2274e5e40019b1086bf7d8990cbc5f23` (2021-11-10)

## Why this one

Chosen over alternatives (`z80cpp`/jsanchezv, Fuse's generated core,
z80ex) for:

- A clear, unambiguous MIT license (several alternatives either had
  no explicit license file or a heavier one).
- Demonstrated correctness: it passes both the `zexdoc` and `zexall`
  Z80 instruction exercisers, the two test suites the Z80 emulation
  community treats as the bar for "this core is actually correct,"
  not just "runs a few demos." The original test ROMs are vendored
  in `roms/` and the test harness in `z80_tests.c` so we can rerun
  that verification ourselves.
- A minimal, callback-based C99 API (`read_byte`/`write_byte`/
  `port_in`/`port_out`/`userdata`, single-step `z80_step()`,
  `z80_gen_int()`/`z80_gen_nmi()`) that is a good fit for trapping
  I/O port writes to reconstruct beeper/AY audio, and for driving
  cycle-accurate playback of a compiled bbsong player routine.

## Files

- `z80.h`, `z80.c` - the emulator itself.
- `z80_tests.c`, `roms/` - upstream's own zexdoc/zexall/prelim test
  harness and test ROMs (not wired into this project's build yet).
- `UPSTREAM-README.md` - upstream's own README, kept for reference.
- `LICENSE` - upstream's MIT license text; required to be kept
  alongside the code it covers.

## Status

Not yet linked into any beepolix library or Makefile — vendored only.
