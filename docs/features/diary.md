# Battle Diary

How many battles the player fought and won, at `#/diary`.

## What it does

- Shows since when it counts, the number of battles, wins and the win rate, and the wins of every mode played so far.
- Counts quick battles, the Daily Challenge, Arena, Champion Gauntlet, tournaments, Spire and Odyssey. Duels (two people)
  and battles in the Adventure are not counted; the page says so.
- There is no backfill: battles from before v3.6.5 were never stored. An empty diary says that it counts from now on.

The page is reached from the Profile group of the navigation, the Trainer Profile (below the records) and the command
palette.

## Files

| Path | Responsibility |
| ---- | -------------- |
| `src/app/features/diary/diary.ts`, `diary.html`, `diary.scss` | Page; `DIARY_MODES` holds the name and icon of each mode. |
| `src/app/game/progress/events.ts` | `BattleReport`, the list of modes, `battleReport()`. |
| `src/app/game/progress/journal.ts` | `Journal`, `addBattle()`, `totals()` and the shape guard. |
| `src/app/game/progress/species.ts` | Per species: met, battles, wins. Recorded for the research stars, not shown yet. |
| `src/app/game/progress/store.ts` | `applyProgress()`: read, change, write. |
| `src/app/core/progress/record.ts` | `recordProgress()`: the app's store and today's date (UTC). `isRecorded()`: was this mode counted on that day? |

## How it works

- `pv-tournament-match` reports in `settle()`, `pv-battle` right after the turn that decided the battle: once, before the
  last turn is animated. A battle that is left is not counted. The host names its mode with the `diaryMode` input.
- The Daily Challenge replays the same luck, so only the first battle of a day that is fought to the end counts, on the day
  of its matchup. `isRecorded()` asks the diary itself: the daily record also books an attempt that was left. Every other
  rematch has a new seed and counts.
- Only Pokémon that were on the field are listed. Forms and fusions have ids above 1025: their types count, they do not.
- Limits: 30 battles, 35 days, 30 species per day, 1025 species. Damaged fields are emptied one by one, the rest stays. Keys:
  [../storage.md](../storage.md).
- Import `core/progress/record.ts` from lazy pages only, so that the diary stays out of the start bundle.

## Tests

- `src/app/game/progress/journal.spec.ts`, `species.spec.ts`, `store.spec.ts`: totals, limits, streak, damaged and newer data.
- `src/app/features/diary/diary.spec.ts`: empty and filled page, another tab.
- `tournament-match.spec.ts`, `battle.spec.ts`: counted once, with the right mode and Pokémon.
- `arena.spec.ts`, `spire.spec.ts`, `odyssey.spec.ts`: the mode each host passes.
