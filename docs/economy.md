# Coins and economy

Where coins come from, what takes them and which limits apply. "Coins" means the wallet coins shared by the
Arena, the Spire, the Cups and the activity modes. The Adventure has its own money (₽) and shards, and Rift Hunter has
its Rift shards; none of them ever reach the wallet.

## Rules

- Earned coins are never lowered. A new rule only changes future payouts. The wallet keeps `total` (ever earned) apart
  from `balance` (`total` minus what was spent in the coin shop).
- The coin shop sells only looks at fixed prices: no chance, no offers that end, no real money.
- **The best result of the day counts** (Spire, Cups, each Gauntlet stage). If the first climb of a day held 145 coins and the second holds
  300, the second pays the missing 155; a worse third climb pays nothing. No attempt is blocked, and losing or giving
  up still pays. The day on which a climb ends counts. The rule is `payBest()` in `game/economy/daily-best.ts`; the
  ledger is `pv:wallet:day` (`core/economy/day-pay.store.ts`), and it is written before the coins are paid, so a crash
  can lose one payout but never pay twice. The end screen says what was paid and why.
- Days are UTC days. A clock set back by up to 2 days still counts as the latest paid day
  (`isSameLedgerDay` in `game/modes/rewards.ts`). There is no server, so setting the clock forward opens a new
  day, and dates more than 2 days apart count as different days. Stopping that would lock out children whose
  device clock was once wrong.

## Sources

| Source                                                                                              | Code                                                                                                         | Pays                                                                                                                                             | Limit                                                 | Can it be farmed?                                                                                           |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Spire                                                                                               | `spire.service.ts` `bookRun()` → `DayPayStore.claim('spire', …)`, then `recordRun()` in `game/spire/meta.ts` | all coins held at the end, on win, loss or giving up                                                                                             | best climb of the day; free and daily climbs share it | No. Repeating the climb without a fight adds nothing beyond the best one (at most 342 coins in 3000 climbs) |
| Cups                                                                                                | `tournament-records.service.ts` `log()` → `DayPayStore.claim('cup', …)`, `prizeFor()`, `pickem.ts`           | 1st 200 + 10 × field, 2nd 100 + 4 × field, top half 40, else 15, plus crystal ball 20 × 2–25                                                     | best cup of the day; giving up pays nothing           | No. Losing on purpose adds nothing beyond the best cup of the day (one cup pays at most 360 + crystal ball) |
| Champion Gauntlet                                                                                   | `arena-gauntlet.service.ts` `settle()`                                                                       | 60 per stage, +300 for the title                                                                                                                 | each stage once a day, up to 600                      | No: a second clear on the same day pays 0                                                                   |
| Gyms                                                                                                | `arena.service.ts` `settle()`, `claimGymPayout()`                                                            | first win order × 10 + stars × 8 + 40 (+30 on a rematch); later half                                                                             | first win once, then once per gym and day             | No. The clock limit above applies                                                                           |
| Daybook                                                                                             | `modes/rewards.ts` `award()`                                                                                 | 40, or 60 with 3 stars                                                                                                                           | 150 per day over all activity modes                   | Little: only with dates more than 2 days apart                                                              |
| Safari Expedition                                                                                   | `safari.service.ts` `settle()` → `finishDaily()`, then `award()`; `dailyCoins()` in `modes/safari/score.ts`  | daily run only: 40 + 10 per star, 40 to 70; 0 with 0 points or when it is given up                                                               | the same 150 per day over all activity modes          | Little, as for the Daybook. Free expeditions pay nothing, on any rank                                       |
| Dex Poker                                                                                           | `poker.service.ts` `settle()` → `finishDaily()`, then `award()`; `dailyCoins()` in `modes/poker/meta.ts`     | daily run only: 30 from 5 rounds, 60 from 10, 100 for all 15; 0 below 5 rounds or when it is given up                                            | the same 150 per day over all activity modes          | Little, as for the Daybook. Free runs pay nothing                                                           |
| Hatchery                                                                                            | `hatchery.service.ts` `settle()` → `payDaily()`; `dailyCoins()` in `modes/hatchery/score.ts`                 | daily run only, closed with a delivery: 40 + 10 per star + 10 for the big order, 40 to 80; 0 without a delivery, when it is given up or replaced | the same 150 per day over all activity modes          | Little, as for the Daybook. Free runs pay nothing                                                           |
| Rift Hunter                                                                                         | `rift.service.ts` `settleDay()` → `payDaily()`; `dailyCoins()` in `game/rift/daily.ts`                       | daily run only: 20 per boss beaten, 80 for a win; 0 when it is given up or replaced                                                              | the same 150 per day over all activity modes          | Little, as for the Daybook. Free runs pay nothing                                                           |
| Rift Hunter, first win                                                                              | `rift.service.ts` → `ModesStore.payMilestone('rift:first-win')`                                              | first win of any run, free or daily: 100 once; what the limit cuts is paid on a later visit                                                      | the same 150 per day over all activity modes          | None after the first win                                                                                    |
| `milestone()`                                                                                       | `modes/rewards.ts`                                                                                           | once per id                                                                                                                                      | daily cap                                             | For one-time payments                                                                                       |
| Daily Challenge, Odyssey, World, Contest, Fusion, Showdown, Who's That?, Duel, Type Lab, pact seals | –                                                                                                            | no wallet coins                                                                                                                                  | –                                                     | –                                                                                                           |
| Adventure ₽ and shards                                                                              | `features/rpg`                                                                                               | own money                                                                                                                                        | –                                                     | Not part of the wallet                                                                                      |

## Sinks

| Sink                                                              | Takes from                                               |
| ----------------------------------------------------------------- | -------------------------------------------------------- |
| Spire shop (items 40 + 4 × floor, relics 80 + 6 × floor, heal 50) | coins of the current climb, before they are banked       |
| Odyssey trader                                                    | coins of the current march, which never reach the wallet |
| Coin shop (5 colours 2000, 5 frames 2000, 6 backgrounds 4250)     | the wallet, see [features/shop.md](features/shop.md)     |

## Rift shards

The own money of [Rift Hunter](features/rift.md), kept in `modes:rift:meta`. They are never exchanged for coins, in neither
direction, and nothing else in the app takes them.

- **Source:** rooms that were beaten (`game/rift/rewards.ts`): fight 2, elite 4, bosses 5, 15 and 25. They stay after a win, a
  defeat and giving up. No limit per day. The Daily Run gives them too.
- **Risk:** each level gives 10 % more on the shards after the first 15 of a run (`shardsOf()` in `game/rift/risk.ts`), rounded
  down. The first 15 stay without a bonus, as otherwise leaving after the first boss paid beginners best.
- **Sink:** the camp (`game/rift/camp.ts`): 12 Pokémon × 30, 2 item packs × 60, 3 comforts × (20 + 40 + 60) = 840. Finite;
  shards that are left over have no further use, and the page says so.
- **Measured** with the bots of `tools/rift-sim.mjs`: a won run brings 69 shards on average, a run of the simple bot 32 with an
  empty camp and 35 with a full one. All of the camp takes about 12 wins or 25 runs of a beginner.
- **A run to the end pays more per minute than leaving after a boss,** for every bot. With 10, 15 and 20 shards for the bosses
  it did not: leaving after room 5 paid best for a beginner, and with quick menus for everybody. Shards per minute, 504 runs
  each, empty camp, seeds other than those the numbers were chosen with:

| Bot    | Time between the fights | After room 5 | After room 10 | To the end | To the end with 10/15/20 (after room 5) |
| ------ | ----------------------- | ------------ | ------------- | ---------- | --------------------------------------- |
| simple | normal                  | 3.36         | 3.57          | 3.68       | 4.12 (4.56)                             |
| simple | quick                   | 4.39         | 4.43          | 4.50       | 5.03 (5.96)                             |
| walker | normal                  | 3.45         | 4.14          | 4.77       | 4.83 (4.78)                             |
| walker | quick                   | 4.51         | 5.12          | 5.73       | 5.80 (6.24)                             |
| good   | normal                  | 3.46         | 4.19          | 4.95       | 4.96 (4.79)                             |
| good   | quick                   | 4.52         | 5.18          | 5.95       | 5.95 (6.25)                             |

Only the fights are simulated. The rest is assumed and not measured: cards 8 s (quick 3), special rooms 20 s (6), doors 6 s (2),
2 s per room and 15 s (8) around a run. A beginner with quick menus gets hardly more at the end than after room 10: +0.08 ±0.04
with an empty camp, +0.01 ±0.04 with a full one. `rewards.spec.ts` keeps the rule.

## Measured income per Spire climb

Coins held at the end of a climb. Only the best climb of a day is paid out.

| Play style                                 | Mean | Median | 90 % are below |
| ------------------------------------------ | ---- | ------ | -------------- |
| No fight, give up on floor 5 (3000 climbs) | 167  | 168    | 258            |
| Lost on floor 5                            | 145  | 138    | 236            |
| Lost on floor 10                           | 328  | 291    | 657            |
| Cleared, buys in shops                     | 1205 | 1175   | 1762           |
| Cleared, hoards every coin                 | 2982 | 3013   | 3362           |

Winning a cup outright pays 360 (single elimination or Swiss) or 280 (round robin). All 18 gyms pay 2862 once,
and 1071 per day for all rematches.
