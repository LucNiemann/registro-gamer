# QChan v2 player provenance

`qcn_compiler.cpp` embeds the player assembled from `qchan.asm` in Shiru's
official QChan archive:

- https://shiru.untergrund.net/files/zx/qchan.zip
- Author: Shiru, March 2011
- Upstream notice: “Feel free to do whatever you want with the code, it is PD”

The image was assembled with SjASMPlus at `$c000`. Its nine-byte wrapper loads
the generated song at `$c27c`, calls the player, and restarts if it returns.
The song encoder follows the data format in the archive's `readme.txt` and
`xm2qchan_src/xm2qchan.cpp`.
