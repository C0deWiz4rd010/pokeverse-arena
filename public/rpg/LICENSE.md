# RPG art — licensing

The pixel-art tilesets, animals and emotes used by the Adventure (RPG) mode
are from the **Ninja Adventure Asset Pack** by **pixel-boy & AAA**
(https://pixel-boy.itch.io/ninja-adventure-asset-pack), released under
**Creative Commons Zero (CC0 1.0)** — public domain, free for commercial use,
no attribution required. Credit is given here voluntarily with thanks; it is a
gorgeous pack.

- `sheets/*.png` — atlases and tilesets built from the full pack (downloaded from itch.io) by
  `tools/build-rpg-atlas.mjs`: animals, emotes, floors, nature, houses, water, relief, camp, world map, volcano, small animations, interior floors and walls, a bed, ground details, tall-grass beds,
  palms and recoloured roofs.
- `music/*.opus` except `title.opus` — loops from the pack's `Audio/Musics`, re-encoded and levelled by
  `tools/build-rpg-music.mjs` (the file ↔ track list is in that script).

**The title music** (`music/title.opus`, "The Keeper's Hearth") is not from the pack and not CC0: it was
generated with AI, by Google Gemini on 2026-12-25, for this project. It was turned into a loop (its ending
lies over its beginning) and re-encoded; Google marks such tracks with an inaudible watermark (SynthID).

**The people** (walking figures and portraits, the player included) are not from any pack: the
project draws them itself from layered parts in `src/app/game/rpg/trainer/`.

The battle backgrounds in `backdrops/` are **Various Backgrounds** by **Stealthix**
(https://stealthix.itch.io/various-backgrounds), also **CC0 1.0**.

Earlier versions used Kenney's CC0 "Tiny Town" / "Tiny Dungeon" sheets
(https://kenney.nl) — thanks to Kenney as well.

Water glints and a few small props (healing sign, item ball, flowers, torch, snow caps) are drawn
by the app itself on top of the tiles.
Pokémon battle sprites come from PokéAPI (fan/educational use), as elsewhere in
the app; Pokémon overworld sprites are intentionally **not** used.
