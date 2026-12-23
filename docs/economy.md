# Coins and economy

Where coins come from, what takes them and which limits apply. "Coins" means the wallet coins shared by the
Arena, the Spire, the Cups and the activity modes. The Adventure has its own money (₽) and shards, which never
reach the wallet.

## Rules

- Earned coins are never lowered. A new rule only changes future payouts.
- Days are UTC days. A clock set back by up to 2 days still counts as the latest paid day
  (`isSameLedgerDay` in `game/modes/rewards.ts`). There is no server, so setting the clock forward opens a new
  day, and dates more than 2 days apart count as different days. Stopping that would lock out children whose
  device clock was once wrong.

## Sources

| Source                                                                                              | Code                                                               | Pays                                                                                         | Limit                                     | Can it be farmed?                                                                                                          |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Spire                                                                                               | `spire.service.ts` → `recordRun()` in `game/spire/meta.ts`         | all coins held at the end, on win, loss or giving up                                         | none                                      | **Yes, the worst case.** Treasure and event nodes, then give up on floor 5: no fight, mean 167 coins, as often as you like |
| Cups                                                                                                | `tournament-records.service.ts` `log()`, `prizeFor()`, `pickem.ts` | 1st 200 + 10 × field, 2nd 100 + 4 × field, top half 40, else 15, plus crystal ball 20 × 2–25 | none                                      | **Yes.** Call the rival, start the match, leave: mean 62, up to 275 per cup                                                |
| Champion Gauntlet                                                                                   | `arena-gauntlet.service.ts` `settle()`                             | 60 per stage, +300 for the title                                                             | none                                      | **Yes,** but by winning: 600 per clear, and stage 1 alone pays 60 each time                                                |
| Gyms                                                                                                | `arena.service.ts` `settle()`, `claimGymPayout()`                  | first win order × 10 + stars × 8 + 40 (+30 on a rematch); later half                         | first win once, then once per gym and day | No. The clock limit above applies                                                                                          |
| Daybook                                                                                             | `modes/rewards.ts` `award()`                                       | 40, or 60 with 3 stars                                                                       | 150 per day over all activity modes       | Little: only with dates more than 2 days apart                                                                             |
| `milestone()`                                                                                       | `modes/rewards.ts`                                                 | once per id                                                                                  | daily cap                                 | No caller yet                                                                                                              |
| Daily Challenge, Odyssey, World, Contest, Fusion, Showdown, Who's That?, Duel, Type Lab, pact seals | –                                                                  | no wallet coins                                                                              | –                                         | –                                                                                                                          |
| Adventure ₽ and shards                                                                              | `features/rpg`                                                     | own money                                                                                    | –                                         | Not part of the wallet                                                                                                     |

## Sinks

| Sink                                                              | Takes from                                               |
| ----------------------------------------------------------------- | -------------------------------------------------------- |
| Spire shop (items 40 + 4 × floor, relics 80 + 6 × floor, heal 50) | coins of the current climb, before they are banked       |
| Odyssey trader                                                    | coins of the current march, which never reach the wallet |
| Wallet                                                            | nothing yet                                              |

## Measured income per Spire climb

| Play style                                 | Mean | Median | 90 % are below |
| ------------------------------------------ | ---- | ------ | -------------- |
| No fight, give up on floor 5 (3000 climbs) | 167  | 168    | 258            |
| Lost on floor 5                            | 145  | 138    | 236            |
| Lost on floor 10                           | 328  | 291    | 657            |
| Cleared, buys in shops                     | 1205 | 1175   | 1762           |
| Cleared, hoards every coin                 | 2982 | 3013   | 3362           |

Winning a cup outright pays 360 (single elimination or Swiss) or 280 (round robin). All 18 gyms pay 2862 once,
and 1071 per day for all rematches.
