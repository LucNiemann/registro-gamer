# Huby99 player

The 99-byte player embedded by `hby_compiler.cpp` is Shiru's public-domain
Huby99 engine, assembled at `$c009`. A nine-byte wrapper at `$c000` supplies
the data address (`$c06c`) and restarts playback at the end of the order list.

- Upstream archive: <https://shiru.untergrund.net/files/zx/huby.zip>
- Retrieved: 2026-08-11
- Archive SHA-256: `8ac26c9b4e0d015dbfef691d121a3e3043e435686fdfd4f1c7c06c6e1c2289b9`
- Upstream player SHA-256 (99 bytes at `$c009`):
  `afd4f3be4547858e9aa28a14338855272a385a1ab1c2508cf0c14e33896db220`

The archive contains `huby.asm` and the author's `xm2huby.cpp` converter. The
source explicitly dedicates the engine to the public domain.
