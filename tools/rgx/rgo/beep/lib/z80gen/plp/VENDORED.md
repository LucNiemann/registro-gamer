# Plip Plop player

The fixed player embedded by `plp_compiler.cpp` was exported as an assembly
listing by the official Beepola 1.08.01 release and reproducibly assembled at
decimal address 40000 (`$9c40`). Song data starts at `$a02b`.
The complete exported listing is retained as `upstream/player.asm`.

- Official release: <https://freestuff.grok.co.uk/beepola/Beepola_v1.08.01.zip>
- Retrieved: 2026-08-11
- Release SHA-256:
  `38b8c1b57a0626a8a060159a15f03dbc6ed6b686c0551c4b00760d5c6923456e`
- Historical source mirror (older implementation):
  <https://github.com/atsidaev/beepola>
- Historical source commit: `4145966ce0e6d96eeed57b522882915fbad23244`

The listing credits Joffa Smith, Paulie Hughes, and Chris Cowley. Beepola's
official credits state that this engine is based on source Paulie Hughes
provided for inclusion in Beepola. Its Spectrum interrupt setup writes the IM2
vector area at `$fe00` and the trampoline at `$fff4`; those locations are
initialized by the player at runtime and are intentionally not TAP payloads.
