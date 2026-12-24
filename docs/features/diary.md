# Battle Diary

How many battles the player fought and won, at `#/diary`.

## What it does

- Shows since when it counts, the number of battles, wins and the win rate, and the wins of every mode played so far.
- Counts quick battles, the Daily Challenge, Arena, Champion Gauntlet, tournaments, Spire, Odyssey and the Adventure
  (Crystal Depths included). Duels (two people) are not counted; the page says so.
- Three cards above the lists: the best partner (most wins, at least 3), a type that is hard for the player (at least 5
  battles against it, fewer than half won and fewer than overall; with a link to the Type Lab's training) and the wins in a
  row, now and at best, without wild battles. A card without enough data says so. "No type is giving you trouble" appears only
  while no type with 5 battles is below half; who loses everywhere reads that no type stands out and gets the same link.
- Lists the last 30 battles, newest first: won or lost, mode, day, turns and the Pokémon of both sides. Wild battles in the
  Adventure count in the numbers only; a caught Pokémon is a won battle, running away is none.
- There is no backfill: battles from before v3.6.5 (Adventure: v3.6.7) were never stored. An empty diary says that it counts from now on.

The page is reached from the Profile group of the navigation, the Trainer Profile (below the records) and the command
palette.

## Files

| Path | Responsibility |
| ---- | -------------- |
| `src/app/features/diary/diary.ts`, `diary.html`, `diary.scss` | Page; `DIARY_MODES` holds the name and icon of each mode. |
| `src/app/game/progress/events.ts` | `BattleReport`, the list of modes, `battleReport()`; `seen` and `evolve` events, which touch the species log only. |
| `src/app/game/progress/journal.ts` | `Journal`, `addBattle()`, `totals()` and the shape guard. |
| `src/app/game/progress/species.ts` | Per species: met, evolved into, battles, wins. Shown as research stars on the [Pokémon page](pokemon-detail.md) and in the [Pokédex](pokedex.md). |
| `src/app/game/progress/insight.ts` | `bestPartner()`, `toughType()`, `typeOutlook()`: what the three cards say. |
| `src/app/game/progress/store.ts` | `applyProgress()`: read, change, write. |
| `src/app/core/progress/record.ts` | `recordProgress()`: the app's store and today's date (UTC). `isRecorded()`: was this mode counted on that day? |

## How it works

- `pv-tournament-match` reports in `settle()`, `pv-battle` right after the turn that decided the battle: once, before the
  last turn is animated. A battle that is left is not counted. The host names its mode with the `diaryMode` input.
- `pv-rpg-battle` reports in the same tick that books the party (`finalize()`, `finalizeCaught()`). That write also drops the
  checkpoint of the battle, so a battle resumed after a reload is counted once. The Pokémon are read from the battle, not
  from the party: a Nuzlocke has already buried the fainted. `BattleCheckpoint.foesOut` keeps which opponents were on
  the field, also the ones the trainer called back unhurt.
- The Daily Challenge replays the same luck, so only the first battle of a day that is fought to the end counts, on the day
  of its matchup. `isRecorded()` asks the diary itself: the daily record also books an attempt that was left. Every other
  rematch has a new seed and counts.
- Names for the pictures come from the Pokédex index and load only when there is a list. Only Pokémon that were on the field
  are listed. Forms and fusions have ids above 1025: their types count, they do not.
- Limits: 30 battles, 35 days, 30 species per day, 1025 species. Damaged fields are emptied one by one, the rest stays. Keys:
  [../storage.md](../storage.md).
- Import `core/progress/record.ts` from lazy pages only, so that the diary stays out of the start bundle.

## Tests

- `src/app/game/progress/journal.spec.ts`, `insight.spec.ts`, `species.spec.ts`, `store.spec.ts`: totals, limits, streak, damaged and newer data.
- `src/app/features/diary/diary.spec.ts`: empty and filled page, the three cards, last battles, wild battles, another tab.
- `tournament-match.spec.ts`, `battle.spec.ts`, `rpg-battle.spec.ts`: counted once, with the right mode and Pokémon.
- `arena.spec.ts`, `spire.spec.ts`, `odyssey.spec.ts`: the mode each host passes.
