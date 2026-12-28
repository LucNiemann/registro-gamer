# Tritone v2 player provenance

`tri_compiler.cpp` embeds the player assembled from `tritone.asm` in Shiru's
official Tritone archive:

- https://shiru.untergrund.net/files/zx/tritone.zip
- Author: Shiru, March 2011
- Upstream notice: “Feel free to do whatever you want with the code, it is PD”

The image was assembled with SjASMPlus at `$c000`. Its nine-byte wrapper loads
the generated song at `$c1c7`, calls the player, and restarts if it returns.
The song encoder follows the data format in the archive's `readme.txt` and
`xm2tritone_src/xm2tritone.cpp`.
