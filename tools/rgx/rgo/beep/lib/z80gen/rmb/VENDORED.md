# ROMBeep player

The player bytes in `rmb_compiler.cpp` are the ROMBeep image distributed with
the Beepola source tree. The data writer is a direct C++ port of
`RMB_AddSongData` / `RMB_AddPatternData` from `RMB_Engine.pas`.

- Source mirror: <https://github.com/atsidaev/beepola>
- Source commit: `4145966ce0e6d96eeed57b522882915fbad23244`
- Official Beepola release used for cross-checking:
  <https://freestuff.grok.co.uk/beepola/Beepola_v1.08.01.zip>
- Official release SHA-256:
  `38b8c1b57a0626a8a060159a15f03dbc6ed6b686c0551c4b00760d5c6923456e`

ROMBeep calls the Spectrum ROM calculator, BEEP, and HALT paths at `$2d28`,
`$03f8`, and `RST $28`. Therefore its TAP is intended for a complete 48K/128K
Spectrum environment with a compatible ROM; a bare Z80 memory sandbox cannot
play it faithfully.
