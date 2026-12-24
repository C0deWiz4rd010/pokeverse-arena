# Storage

Everything the app keeps lives in the browser of the player; there is no server. This page lists every key and store.

## Rules

- Progress and settings go through `SaveService` (Angular code) or `appStore` (pure `game/**` code), both the same
  `EnvelopeStore` ([envelope-store.ts](../src/app/core/storage/envelope-store.ts)). A value is stored as
  `{ "v": <version>, "data": … }` under `pv:<key>`.
- The current version of a key is `1 + number of migrations` in
  [migrations.ts](../src/app/core/storage/migrations.ts). **No key has a migration yet, so every envelope is `v: 1`.** To
  change a stored shape, append a migration; never edit or reorder existing ones. Keys such as `rpg:save:2` use the
  migrations of their base key.
- Reading is defensive. An unreadable value, or one that fails the caller's shape guard, is copied to
  `pv:<key>:corrupt`. A value written by a newer build is copied to `pv:<key>:future` and not overwritten during that
  session.
- Keys that older versions stored without the `pv:` prefix are imported once, then removed (`LEGACY_SOURCES`):
  `arena:badges`, `arena:champion`, `arena:coins`, `arena:stars`, `spire:meta`, `odyssey:meta`, `tournaments:history`,
  `tournaments:rival`.
- Plain preferences use [safe-storage.ts](../src/app/core/storage/safe-storage.ts) and are stored as bare strings.

## localStorage: envelopes (all under `pv:`)

Paths are relative to `src/app/`.

| Key                                                                              | Content                                                                                                                                                                                                                | Owner                                                            |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `rpg:save`, `rpg:save:2`, `rpg:save:3`                                           | Adventure save slots 1–3 (the data has its own `v`, currently 4, checked by `sanitizeSave`; since v3.3.0 also the optional `camp`, `garden`, `outbreak`, `board`, `depths` and `starter`, and `happiness` per Pokémon) | `features/rpg/rpg.service.ts`, `game/rpg/save.ts`                |
| `rpg:save…:quarantine`                                                           | Copy of a slot that could not be sanitised                                                                                                                                                                             | `features/rpg/rpg.service.ts`                                    |
| `tutorial:battle`                                                                | Hints for the first Adventure battle: `wanted` (the next or running battle is explained) or `done`. Missing: decided when the next battle begins (from save slots and diary) or when a slot with battles is deleted    | `features/rpg/battle/battle-lesson.ts`, `game/rpg/tutorial.ts`   |
| `arena:badges`, `arena:champion`, `arena:coins`, `arena:stars`, `arena:gym-paid` | Gym progress, coins, paid rewards                                                                                                                                                                                      | `features/arena/arena-progress.store.ts`                         |
| `arena:gauntlet-run`                                                             | Gauntlet run that can be resumed                                                                                                                                                                                       | `features/arena/arena-gauntlet.service.ts`                       |
| `tournaments:run`                                                                | Tournament run that can be resumed                                                                                                                                                                                     | `features/tournaments/tournaments.service.ts`                    |
| `tournaments:history`, `tournaments:stats`                                       | History and lifetime statistics                                                                                                                                                                                        | `game/tournament/history.ts`                                     |
| `tournaments:rival`                                                              | Persistent rival (the data has `v: 1`)                                                                                                                                                                                 | `game/tournament/rival.ts`                                       |
| `spire:run`, `spire:daily`, `spire:meta`                                         | Run, daily record, meta progression                                                                                                                                                                                    | `features/spire/spire.service.ts`, `game/spire/meta.ts`          |
| `odyssey:run`, `odyssey:daily`, `odyssey:meta`                                   | Run, daily record, unlocked starters                                                                                                                                                                                   | `features/odyssey/odyssey.service.ts`, `game/odyssey/odyssey.ts` |
| `daily:record`, `daily:pending`                                                  | Daily Challenge record and the attempt in progress                                                                                                                                                                     | `features/battle/daily.service.ts`                               |
| `modes:<mode>:run`                                                               | Unfinished run of a mode with its random state (`daybook`, `safari`, `poker`, `hatchery`)                                                                                                                              | `core/modes/modes.store.ts`                                      |
| `modes:<mode>:meta`                                                              | What a mode keeps between runs                                                                                                                                                                                         | `core/modes/modes.store.ts`                                      |
| `modes:<mode>:daily`                                                             | Daily attempt, best result and streak                                                                                                                                                                                  | `core/modes/modes.store.ts`                                      |
| `pacts:earned`                                                                   | Seals earned under pacts, by mode, pact and milestone                                                                                                                                                                  | `game/run/pacts.ts`                                              |
| `modes:coins`                                                                    | Coins from the modes, today's share of the daily limit, milestones already paid                                                                                                                                        | `core/modes/modes.store.ts`                                      |
| `wallet:day`                                                                     | Best result paid today per game (`day`, `paid`), so that only the best climb, the best cup and one win per Gauntlet stage pay each day                                                                                 | `core/economy/day-pay.store.ts`, `game/economy/daily-best.ts`    |
| `shop:owned`                                                                     | Bought in the coin shop: item id → coins paid. The coins spent are the sum of it                                                                                                                                       | `core/shop/shop.store.ts`, `game/shop/owned.ts`                  |
| `progress:journal`                                                               | Battle diary: day counting began, battles and wins per mode and against each type, streak, last 30 battles, numbers of the last 35 days                                                                                | `core/progress/record.ts`, `game/progress/journal.ts`            |
| `progress:species`                                                               | Per species number `[flags, battles, wins]` (flag 1 = met), at most 1025 entries, counters up to 999                                                                                                                   | `core/progress/record.ts`, `game/progress/species.ts`            |
| `world:caught`, `world:shiny`                                                    | Species caught, in any mode                                                                                                                                                                                            | `core/collection/collection.service.ts`                          |
| `world:balls`                                                                    | World Explorer ball pouch                                                                                                                                                                                              | `features/world/world.service.ts`                                |
| `contest:pantry`, `contest:ranks`, `contest:ribbons`                             | Berries, ranks, ribbons (the old `contest:rank` is still read)                                                                                                                                                         | `features/contest/contest.service.ts`                            |
| `fusion:dex`                                                                     | Fusion Dex                                                                                                                                                                                                             | `features/fusion/fusion.service.ts`                              |
| `team-builder:roster`                                                            | Team Builder team                                                                                                                                                                                                      | `features/team-builder/roster-storage.ts`                        |
| `type-lab:mastery`                                                               | Type training: how well each matchup is known, rounds, best round                                                                                                                                                      | `features/type-lab/type-train.ts`, `game/learn/type-quiz.ts`     |
| `duel:match`                                                                     | Duel setup and series: names, team source, pasted team, who fights, rules, wins, who chooses first. A running fight is not saved                                                                                       | `features/duel/duel-save.ts`                                     |
| `showdown-best`, `whos-that:best`                                                | Best streaks                                                                                                                                                                                                           | `features/showdown`, `features/pokedex/whos-that.ts`             |
| `pokedex:favorites`, `pokedex:sort`, `pokedex:view`, `pokedex:shiny`             | Favourites and view settings                                                                                                                                                                                           | `features/pokedex/pokedex.service.ts`                            |
| `recent:pokemon`                                                                 | Recently viewed                                                                                                                                                                                                        | `core/recent/recent-pokemon.service.ts`                          |
| `profile:identity`, `achievements:seen`                                          | Trainer name and avatar, unlocked achievements                                                                                                                                                                         | `features/profile/profile.service.ts`                            |
| `theme:accent`                                                                   | Accent palette                                                                                                                                                                                                         | `core/theme/theme.service.ts`                                    |
| `haptics-enabled`                                                                | Vibration on or off                                                                                                                                                                                                    | `core/haptics/haptics.service.ts`                                |
| `install-dismissed`                                                              | Install hint closed                                                                                                                                                                                                    | `core/ui/install-prompt`                                         |
| `settings:single-key-shortcuts`                                                  | Single-key shortcuts on or off                                                                                                                                                                                         | `core/ui/keyboard.ts`                                            |

## localStorage: plain strings

| Key                                                                    | Owner                             |
| ---------------------------------------------------------------------- | --------------------------------- |
| `pv:locale`                                                            | `core/i18n/i18n.service.ts`       |
| `pv:battle:coach`                                                      | `core/battle/coach-preference.ts` |
| `pv:battle:speed`                                                      | `core/battle/battle-speed.ts`     |
| `pv:whats-new:seen`                                                    | `features/whats-new/seen.ts`      |
| `sfx:muted`, `sfx:volume`                                              | `core/audio/sfx.service.ts`       |
| `cry:muted`                                                            | `core/audio/cry.service.ts`       |
| `music:enabled` (absent = on, unless Data Saver or 2G), `music:volume` | `core/audio/music.service.ts`     |

## Other browser storage

| Store                                                                                                                                                          | Content                                                                                                 | Owner                                                         |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| IndexedDB `pokeverse-arena` (version 1), store `api-cache`                                                                                                     | PokéAPI responses, fresh for 7 days, kept as offline fallback, trimmed to 3000 entries / 150 MB         | `core/cache/cache.service.ts`                                 |
| IndexedDB `pokeverse-arena`, store `savegame`                                                                                                                  | Only read to move a pre-3.1 team roster into `pv:team-builder:roster`, then deleted                     | `features/team-builder/roster-storage.ts`                     |
| IndexedDB `pokeverse-capsules` (version 1), stores `meta` (`id`, `name`, `kind`, `reason`, `createdAt`, `size`) and `data` (`id`, `file` in the export format) | Save capsules: at most 5 kept by the player and 3 automatic safety copies. A reset does not delete them | `features/settings/capsule.store.ts`, `game/save/capsules.ts` |
| sessionStorage `pv:save-replaced`                                                                                                                              | What replaced the save (bring back, import, reset), for the message after the reload, then removed      | `features/settings/after-reload.ts`                           |
| sessionStorage `pv:chunk-reload`                                                                                                                               | Time of the last automatic reload after a failed chunk load                                             | `core/update/chunk-error.ts`                                  |
| Web Lock `pv-daily-attempt`                                                                                                                                    | Stops a second tab from touching a running daily battle                                                 | `features/battle/daily.service.ts`                            |
| Cache Storage `pv-shell-<build>`, `pv-assets-<build>`, `pv-static-v1`, `pv-data-v2`, `pv-music-<tracks>` (music, filled on first use, at most 16 entries)      | Service worker caches (see [pwa.md](pwa.md))                                                            | `public/sw.js`                                                |

## Backup, restore, reset

[backup.ts](../src/app/core/storage/backup.ts) exports every owned `localStorage` key (prefixes `pv:`, `arena:`,
`cry:`, `odyssey:`, `sfx:`, `spire:`, `tournaments:`) as one JSON file (format 2; format 1 still imports). A value whose
last write failed because the storage is full goes into the file from memory (`EnvelopeStore.unwritten`). `:corrupt`
and `:future` copies, the IndexedDB cache and the chunk-reload marker are left out. A restore replaces progress and
keeps preferences that the file lacks; "Reset all progress" keeps preferences.

Bringing back a save capsule checks the copy like an imported file, stores a safety copy of the current save first
(without one nothing changes) and keeps today's settings. An import and a reset store such a copy too, and ask before
going on without one. A save with nothing but settings and start values (`hasProgress` in `game/save/capsules.ts`) is not
copied. A capsule saved as a file is a normal export file. Before an import, a reset or a
capsule the other open tabs write their last state and stop writing; afterwards they reload, or go on if nothing was
replaced. They are told by the `storage` events of the short-lived key `pokeverse:save-replaced`.

The origin is shared with other GitHub Pages projects, so only the keys above are ever touched.
