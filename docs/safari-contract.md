# E-0 and E2 Safari Expedition (`safari`): contract, revision 2
Checked on 2026-12-25 against the working tree of `feature/d-5-boons` (v3.7.5) and the PokéAPI CSV files. Numbers marked **(sim)** come from 20,000 runs per strategy (new ones: 8,000) over all 8 regions, played on a prototype of the generated data with the rules below; an independent second simulation agrees (584 and 830 instead of 582 and 824). Rules and types stay; constants may move inside the bands of section 10.
`docs/storage.md` already lists the keys. Paths: **G** = `src/app/game/modes/safari/`, **F** = `src/app/features/safari/`, **C** = `src/app/core/`.

**The decision about every 20 seconds:** a Pokémon is in front of you. Throw a ball, spend a bait, leave it and walk on, or bring the backpack to camp? It is not obvious, because a ball is worth nearly the same everywhere (table 2.3: 25 to 37 points per ball), balls run out before steps do, a second one of a species is worth half, and every new species in the backpack raises the value of *everything* in it while the risk of losing it all grows by 2 points per meeting. Spare steps are not useless: they are what lets you leave a poor throw. A child sees one big number (the risk) and can play by feel (514 points on average, 1 star in 70 % of runs). A grown-up plans which place and way still hold new species (824 points) (sim). A run has about 13 to 16 meetings and 34 to 46 presses: **about 3 to 5 minutes**, not the 8 to 10 of the plan. No text promises a length.
## 1. What the code and the data say today
| Claim | Where |
|---|---|
| `Session<S>` holds `v, mode, seed, rng, day?, state`. `parseSession` refuses another `v`, and the store then keeps a `:corrupt` copy | `src/app/game/run/session.ts`, `C/modes/modes.store.ts` |
| One run slot per mode: `pv:modes:safari:run`. `safari` is already in `MODE_IDS`, `CatchSource` and `docs/storage.md`. No key has a migration | `game/modes/mode-ids.ts`, `C/collection/collection.service.ts` |
| The course of a run (book, adopt another tab, step, save, settle under a lock, notices) sits in `DaybookService`, mixed with Daybook rules. Its practice pages live in memory only; Safari needs free runs that are saved | `features/daybook/daybook.service.ts` |
| Coins: `ModesStore.award(mode, n)` returns what the cap of 150 left; `finishDaily` is true only once per attempt; `milestone()` has no caller | `C/modes/modes.store.ts`, `game/modes/rewards.ts` |
| Derived streams exist only as `puzzleSeed` (`seed:puzzle`) and `attemptSeed` (`salt:id#n`) | `game/modes/daybook/seed.ts`, `C/utils/rng.ts` |
| Trait words sit in the Daybook: `englishName`, `familyOf` in `daybook/names.ts`, colours, shapes and egg groups in `features/daybook/puzzles/bridge-features.ts`. German for all of them exists | same files, `C/i18n/de.*.ts` |
| `sw.js` keeps every same-origin file after its first use (`pv-static-v1`, 120 entries, old copy first, new one in the background). `traits.json` is precached | `public/sw.js` |
| `PadState` has no Y button; `held` bit 3 is Y, `run` is X | `C/input/gamepad.ts` |

**Encounter data** (`encounters.csv`, 117,585 rows):
| Region | Areas with ≥ 8 species | Places | Species | Areas with 2+ ways | kB on disk (gzip) |
|---|---|---|---|---|---|
| Kanto / Johto / Hoenn / Sinnoh | 68 / 41 / 18 / 65 | 52 / 23 / 14 / 41 | 134 / 112 / 85 / 134 | 45 / 33 / 16 / 51 | 20.5 (4.0) / 12.5 (2.8) / 5.3 (1.2) / 20.6 (3.9) |
| Unova / Kalos / Alola / Galar | 63 / 32 / 38 / 62 | 51 / 25 / 27 / 57 | 241 / 190 / 136 / 376 | 43 / 17 / 27 / 40 | 19.9 (4.4) / 9.3 (2.1) / 10.9 (2.5) / 23.5 (6.4) |

**Generation 9 has no encounter data at all:** Paldea has 84 locations, no location area and no encounter row (Hisui: 89 areas, no row). **Decision: Paldea is not shown**, not greyed out either; the World Explorer still has it. All together: 387 areas, 612 species, 122 kB, 27 kB gzip (the plan said 835 areas and 52 kB).
### Contradictions settled here
1. The plan's 694 points for "camp after 4" cannot be reached: with real places, one ball per throw and duplicates counted over the whole run it is 582 (sim). The stars move (2.7).
2. "Variety × up to 1.5" was open: per run it would nearly always be 1.5 and no decision. It counts **per backpack**, at the moment of camp. That makes going on tempting.
3. "Camp costs 2 steps" would punish stopping early. **Ending** with 2 or more steps left banks the backpack in full; only a backpack for which the steps no longer reach counts half.
4. Pal Park scores are not used (gap settled in the handoff).
5. **20 balls stay.** They run out while 8 or more steps are left in 83 % of child runs (sim). More balls would not help: leaving a poor throw is worth 34 points at best with 20 balls, 23 at 22 and 16 at 24, so the choice "throw or walk on" would fade. Instead the final stretch also starts at the last 4 balls (2.6): 93 % of child runs reach it instead of about 10 %.
## 2. Rules
All values are integers. Unrest is kept in **per mille** (20 = 2 %), because ranks 3 to 5 use 2.5 %.
**2.1 Start.** 30 steps, 20 balls (rank table 2.8), 4 baits, unrest 0. Region: chosen (free run) or `dailyRegion(day)` = `REGIONS[(floor(Date.parse(day)/86400000) * 3) % 8]`, in the order Kanto … Galar; every region comes once in 8 days. Three areas: `streamRng(seed,'areas',0).shuffle(areas)`, then take from the front, never two of the same `loc`. If none of the three has 2 ways, the third is replaced by the next one in the order that has 2 ways and a new `loc` (needed in 0 to 8 % of draws, Kalos most often). The first area and its first way with species (foot, rod, surf) are preselected.
### 2.2 One step (`walk`), refused at 0 steps or 0 balls, in this order
1. An open meeting is left. `walks + 1`, `steps − 1`, `n = walks`.
2. Scare: `streamRng(seed,'risk',n).int(1,1000) <= unrest` → backpack empty, `unrest = 0`, `steps = max(0, steps − 2)`, `scares + 1`, no meeting. The number shown on the button before the press **is** this chance ("7.5 %" with one decimal only where needed). The first step after a camp is safe.
3. Otherwise a meeting: `r = streamRng(seed,'meet',n)`; `x = r.int(1, sum of weights)`; first entry of the way's list whose running sum is ≥ x. Then `level = r.int(min, max)`.
4. `unrest += perMeeting` (20 or 25).
### 2.3 Chance and points (`c` = capture rate from `traits.json`)
- `chance = min(90, 25 + floor(c*65/255))`; with bait `min(90, chance + 15)`.
- `points = 30 + round((255-c)*70/255)`. Already caught in this run (backpack or camp): `ceil(points/2)`. What a scare took counts as not caught.

| c | 255 | 190 | 120 | 75 | 45 | 3 |
|---|---|---|---|---|---|---|
| chance % | 90 | 73 | 55 | 44 | 36 | 25 |
| points | 30 | 48 | 67 | 79 | 88 | 99 |
| points per ball | 27.0 | 35.0 | 36.9 | 34.8 | 31.7 | 24.8 |

- **2.4 Ball.** Needs a meeting and a ball. `balls − 1`, `t = meet.throws`; `streamRng(seed,'throw', n + '.' + t).int(1,100) <= chance` → into the backpack with its points, meeting over. A miss costs only the ball (`throws + 1`); on ranks 4 and 5 it may flee: `streamRng(seed,'flee', n + '.' + t).int(1,100) <= flee`. **With the last ball the meeting is over, hit or miss**, so an open meeting always has a ball.
- **Bait.** Once per meeting: `bait − 1`, `unrest + 20` (every rank), chance +15 for this meeting. Refused when the chance is already 90.
- **2.5 Camp.** Allowed when the backpack is not empty or unrest > 0, and `steps >= cost` (2; 1 for the first camp with the camp trick). A meeting is left. `steps − cost`, `banked += bagValue`, backpack empty, unrest 0. `bagValue = floor(sum of points * (10 + min(5, different species in the backpack)) / 10)`. **At camp** (backpack empty, unrest 0, no meeting) the player may switch between the 3 areas for free. The way (on foot, rod, surf) can be switched at any time for free and counts from the next step.
- **2.6 End.** The run ends by itself as soon as no steps are left and no meeting is open, else on `end`. `end` and a camp that uses the last steps bank in full. With fewer steps left than a camp costs, the backpack counts `floor(bagValue/2)`; its species still count as secured. **Without balls** `walk` is refused too (it could only lose the backpack); only `camp` and `end` are left. So 0 steps and 0 balls always end the run.
- **Final stretch:** from 5 steps **or** 4 balls on: a banner and a sentence, no rule change.

**2.7 Stars:** 400 / 650 / 850 points (planned: 500 / 800 / 1100).
| Strategy (sim, rank 1) | Mean | 1★ | 2★ | 3★ | ≥ 1000 | Runs without a scare |
|---|---|---|---|---|---|---|
| Never camp | 341 | 37 % | 15 % | 4 % | 1 % | 25 % |
| Throw at everything, camp by feel ("child", 8,000 runs) | 514 | 70 % | 28 % | 6 % | 1 % | 50 % |
| Throw at everything, camp after 1 / 2 / **4** / 6 / 8 meetings; the shares are for 4 | 438 / 545 / **582** / 560 / 505 | 89 % | 32 % | 5 % | 0 % | 70 % |
| Good: best place and way, skips poor throws, baits rare ones, camps when 16 points are at stake | 824 | 99 % | 84 % | 45 % | 16 % | 53 % |

**2.8 Ranks** (free runs; the daily run is always rank 1 without equipment). 2 stars on the highest open rank open the next one.
| Rank | Balls | Unrest per meeting | Flees after a miss | Good player: mean, 2★, 3★ (sim) |
|---|---|---|---|---|
| 1 | 20 | 2 % | – | 824, 84 %, 45 % |
| 2 | 18 | 2 % | – | 770, 76 %, 33 % |
| 3 | 18 | 2.5 % | – | 750, 73 %, 28 % |
| 4 | 16 | 2.5 % | 10 % | 675, 57 %, 14 % |
| 5 | 15 | 2.5 % | 20 % | 631, 46 %, 9 % |

**2.9 Equipment** by all stars ever earned: 3 → +1 ball · 8 → binoculars · 15 → +1 bait · 24 → the first camp costs 1 step · 35 → +1 ball · 50 → binoculars twice. The level is stored in the run at its start. Binoculars (`look`): show who waits on **every** way at the next step (the `meet` stream of `walks + 1`), but not whether a scare comes. All six are worth about +48 points, without binoculars and the camp trick (sim 872 against 824).
## 3. Types, signatures and files
```ts
// E-0: C/utils/rng.ts (added)
export const streamSeed = (seed: string, stream: string, round: number | string): string => `${seed}:${stream}:${round}`;
export const streamRng = (seed: string, stream: string, round: number | string): SeededRng => new SeededRng(streamSeed(seed, stream, round));

// C/modes/run-course.ts: no @Injectable; built with createRunCourse(rules) in an injection context
// StartResult, Payout and the notice type move here from daybook.service.ts, which re-exports them
export interface CourseRules<S extends { readonly rev: number }, A> {
  readonly mode: ModeId; readonly v: number; readonly settleLock: string;  // 'pv-daybook-settle' stays; Safari: 'pv-safari-settle'
  readonly free: boolean;                           // false (Daybook): a stored run without a day is ignored
  parse(raw: unknown): S | null;
  ready(): boolean;                                 // false = data missing: nothing is reduced or settled
  reduce(state: S, action: A, rng: SeededRng, seed: string): S;  // the same object = refused
  isOver(state: S): boolean;
  settle(run: Session<S>): Payout | null;           // under the lock; may run again at any time; null = nothing booked now
  seal(run: Session<S>): void;                      // records of a run that is replaced; may repeat, may get a settled run; never pays, never clears the slot
  moved?(before: S, after: Session<S>): void;       // once per accepted action of the stored run, after saving
  reread?(): void;                                  // read the meta again: in every refresh() and when dispatch() finds another tab ahead
}
export class RunCourse<S extends { readonly rev: number }, A> {
  readonly today: Signal<string>; readonly run: Signal<Session<S> | null>; readonly practice: Signal<Session<S> | null>;
  readonly state: Signal<S | null>; readonly payout: Signal<Payout | null>; readonly notice: Signal<CourseNotice | null>;
  startDaily(build: (today: string) => Promise<Session<S> | null>): Promise<StartResult>; // null = 'offline', nothing booked
  startFree(session: Session<S>): Promise<StartResult>; startPractice(session: Session<S>): void; leavePractice(): void;
  resume(): Promise<boolean>; dispatch(action: A): Promise<void>; settleStored(): Promise<void>; refresh(): void;
}
// game/modes/species.ts: englishName, familyOf (moved; daybook/names.ts re-exports both)
// game/modes/trait-words.ts: TRAIT_LABELS, traitWords(mon, feature); 'no-eggs' = 'Undiscovered'
//   ('Unbekannt'); bridge-features.ts keeps GOAL_FILTERS and its own 'Undiscovered (never counts)'
```

**Tabs.** Only `RunCourse` subscribes to `ModesStore`, once, with the `DestroyRef`. Its constructor reads the stored run at once, as today. "Another tab is further" = other `day`, other `seed` **or** higher `rev`. `refresh()`: `today` → `reread()` → run → notice. `dispatch()` when another tab is further: run → `reread()` → notice, and the action is dropped. All of it is synchronous, so run and meta are new before the notice.
### Order of a start
One start at a time, a second call gives `'blocked'`. Both leave practice and set `today` first.
| # | `startDaily(build)` | `startFree(session)` |
|---|---|---|
| 1 | a stored run of today: adopt, settle, `'started'` | – |
| 2 | `build(today)`; null → `'offline'`, nothing touched | – |
| 3 | old run over → `settle(old)` (harmless, may repeat) | the same |
| 4 | old run open **with** a day → `seal(old)`, clear the slot. This must come before booking: `finishDaily` only takes the booked day | – |
| 5 | book, or rebuild a booked day without a run; then look again for a run of today → adopt | – |
| 6 | not booked, or `saveRun` false → `'blocked'` | `saveRun` false → `'blocked'` |
| 7 | old run open **without** a day → `seal(old)`; show the new run, `payout` null | old run open → `seal(old)`; the same |

So an open free run stays in the slot and on screen until the new run is saved over it, and the Daybook, which never has a stored run without a day, keeps today's order of `book()` byte for byte. If another tab has moved an open run without a day further than the one on screen, both starts `refresh()` and return `'blocked'`: the player was asked about an older state.

**Settled in E-0b:**
- **Guard for `settle` and `seal`:** first `meta.settled === seed`, then `finishDaily`, then the records together with `settled = seed`. `seal` can come twice and for a run that is already settled.
- **What "moved on" compares with** is the run on screen when the start began, not the one now: the storage event of the other tab arrives in between. It is checked before booking and again before saving; `startFree` checks dated runs too. A run that another tab finished but has not settled also gives `'blocked'`.
- **Midnight during a start:** if the booked day is not the day of the session, the start begins again for the new day.
- **A finished run stays on screen** when its slot is empty or unreadable, but only with `free: true`. The Daybook goes to null as before.
- **`stored()`** reads the slot afresh. `startFree` gives `'offline'` while `ready()` is false, because a finished run could not be settled first.
- **Pages:** an open "replace this run?" question closes or asks again on the notice `'synced'`.
- **Known and kept:** a tab that dies between saving the new run and sealing the old one loses the record of the old one, never coins twice.

```ts
// Safari: G/types.ts
export type RegionId = 'kanto'|'johto'|'hoenn'|'sinnoh'|'unova'|'kalos'|'alola'|'galar';
export type Way = 'foot'|'rod'|'surf'; export type Spot = readonly [id: number, weight: number, min: number, max: number];
export interface SafariArea { readonly id: number; readonly loc: number; readonly en: string; readonly de: string;
  readonly game: string; readonly place: 'field'|'cave'; readonly ways: Readonly<Record<Way, readonly Spot[]>> }
export interface SafariRegion { readonly id: RegionId; readonly areas: readonly SafariArea[];
  readonly games: Readonly<Record<string, readonly [en: string, de: string]>> }
export interface Catch { readonly id: number; readonly p: number; readonly a: number }          // species, points, area id
export interface Meeting { readonly id: number; readonly level: number; readonly throws: number; readonly baited: boolean }
export type Last = { readonly t: 'caught'|'missed'|'fled'|'scare'|'camp'; readonly id: number; readonly p: number } | null;
export interface SafariState { readonly gen: 1; readonly rev: number; readonly region: RegionId;
  readonly rank: 1|2|3|4|5; readonly kit: number; readonly phase: 'trail'|'meet'|'end';
  readonly areas: readonly [number, number, number]; readonly at: 0|1|2; readonly way: Way;
  readonly walks: number; readonly steps: number; readonly balls: number; readonly bait: number;
  readonly looks: number; readonly lookAt: number;           // binoculars left; the step they show (0 = none)
  readonly unrest: number; readonly scares: number; readonly camps: number; readonly banked: number;
  readonly bag: readonly Catch[]; readonly done: readonly Catch[]; readonly meet: Meeting | null; readonly last: Last }
export type SafariAction = { readonly t: 'walk'|'ball'|'bait'|'camp'|'look'|'end' }
  | { readonly t: 'area'; readonly i: 0|1|2 } | { readonly t: 'way'; readonly way: Way };
export interface SafariCtx { readonly region: SafariRegion | null; readonly traits: readonly Trait[] }
export interface SafariMeta { readonly v: 1; readonly settled: string | null; readonly runs: number; readonly stars: number;
  readonly best: number; readonly rank: 1|2|3|4|5; readonly calm: number;
  readonly book: Readonly<Record<string, readonly number[]>>; readonly complete: readonly number[] }
```

| File | Exports |
|---|---|
| `C/api/safari-data.ts` | `parseSafariRegion(raw, id)`, `SAFARI_LOADER` (token, `(id) => Promise<SafariRegion>`), `isKept(id)` (asks `caches.match`) |
| `G/areas.ts`, `G/encounter.ts`, `G/risk.ts` | `SAFARI_REGIONS`, `dailyRegion(day)`, `drawAreas(seed, region)`, `waysOf(area)`, `speciesOf(area)`, `meetAt(seed, n, spots)`, `catchChance(c, baited)`, `isCaught`, `isScared`, `flees`, `RANKS` |
| `G/score.ts` | `pointsFor(c)`, `bagValue(bag)`, `stars(points)`, `dailyCoins(points)`, `kitFor(stars)` |
| `G/reduce.ts`, `G/state.ts`, `G/meta.ts` | `startSafari`, `reduce(state, action, seed, ctx)`, `parseSafariState`, `asSafariMeta`, `applyRun`, `addToBook`, `peekSafari` |
| `F/safari.service.ts`, `F/safari.ts`, `F/start.ts`, `F/trail.ts`, `F/camp.ts`, `F/result.ts`, `F/book.ts`; `src/testing/safari-bot.ts`, `G/sim.spec.ts` | page, one component per screen; the strategies of table 2.7 |
### What the trace of E-0a showed about the real service (E-0b keeps all of it)
1. **Empty slot:** if the slot is empty but the tab has a run, `dispatch` and `refresh` set the run to null and give the notice; `dispatch` also drops the action.
2. **`today`:** `dispatch` does not move it when it adopts another tab's run; only `refresh` and `start` do.
3. **`ready()` false:** `dispatch` returns before it looks at the other tab. `start` still adopts a stored page of today and returns `'started'`.
4. **`settle` returning null** must not clear a payout that is already shown. After a crash between booking and meta it still writes `daily` and `meta`.
5. **`settleStored()`** settles the run in memory. Since E-0b it does nothing when the slot holds another run, because whoever took the slot has settled the old one.
6. **A start** settles an adopted page without waiting, so `'started'` can come before the settlement ends.
7. **Refused saves:** the action still counts in the tab, 'unsaved' is announced, and a filled page is settled and paid anyway; `moved` runs in that case too.
8. **Notices:** `refresh` gives none while a practice page is open or when the tab had no run before. **`resume()`** changes neither `today` nor meta and gives no notice.
9. **Stays as it is:** if a dated old page is open and booking fails, the old page is closed and its slot empty (`'blocked'`). A tab that dies between `finishDaily` and `award` never pays those coins, but never pays twice.

Record again only for an intended change; how, stands in the head of `daybook.trace.spec.ts`.
## 4. Random streams
- `seed:areas:0` → the three areas · `seed:risk:n` → scare · `seed:meet:n` → species, then level · `seed:throw:n.t` → catch · `seed:flee:n.t` → flight. `n` = number of the step (`walks`), `t` = throws already made in this meeting.
- Seeds: `safari:2027-01-15` (daily), `safari:free:<base 36>` from `crypto` (free). `Session.rng` stays at its start value; Safari never reads it. Measured over 4,000 seeds × 30 rounds: chi² (19 degrees) at most 41, correlation between neighbouring rounds 0.013 on average (0.013 expected by chance).
- **A reload repeats** everything up to the last press and never a roll: the result is saved before the ball wobbles. A choice does not shift later luck: whoever walks step 7 of the daily run meets the same roll, whatever happened before.
## 5. Saving
| Key | Version | Written | Size |
|---|---|---|---|
| `modes:safari:run` | session `v: 1`, state `gen: 1` | after every accepted action | < 2 kB |
| `modes:safari:meta` | `v: 1` | at every camp that brings something new, and at the end | ≤ 22 kB with the whole book full (4,573 pairs) |
| `modes:safari:daily` | `DailyRunRecord` | when booked and when finished | < 0.2 kB |

- One slot: starting another run while one is open asks first. A free run given up counts for nothing, but its secured catches stay. A daily run given up stays used; its secured points become today's result, without coins.
- `parseSafariState` returns null (never half a run) unless: known region, 3 different area ids, integers in range (`steps ≤ 30`, `balls ≤ 22`, `bait ≤ 5`, `walks ≤ 30`, `unrest ≤ 1000`, `banked ≤ 20000`), ids 1–1025, `bag + done ≤ 22` catches, `phase === 'meet'` exactly when `meet` is set, and then `balls ≥ 1`; `phase === 'end'` when `steps` is 0 and `meet` is null.
- `asSafariMeta` keeps the good fields: at most 600 areas, 60 ids each, known numbers only. An area that a newer data file no longer has: only `end` is allowed, it banks in full, and the page says why.
- **Settle, once:** `if (meta.settled === seed) return null`. Then for a daily run `finishDaily` → `award`, then diary activity, then meta with `settled = seed`. A crash between the steps never pays twice.
- **Camp and end** (`moved`): new entries of `done` go to `CollectionService.register(id, { source: 'safari' })` and the book, and one diary report `{ kind: 'catch', dex }` each. Collection and book are repeated at settle (they are sets), the diary report never is.
## 6. Rewards
- Daily run only: 40 coins + 10 per star, 0 with 0 points: at most 70. Free runs, ranks and equipment pay none. No milestones.
- Daybook (60) and Safari (70) together stay at 130. The cap of 150 can bite once Poker or Hatchery pay too, or when the clock was set back.
- **One sentence for the limit in all modes**, the Daybook's: `+{0} coins`, and when `granted < due` below it the existing key `Daily coin limit reached.` ("Tageslimit für Münzen erreicht."). At `granted = 0` only the sentence. New shared component `C/ui/payout-line/payout-line.ts`, input `payout`; the Daybook keeps its own markup.
- Shop page, list "How do I get coins?": `Safari Expedition: 40 to 70 coins a day` → `Safari-Expedition: 40 bis 70 Münzen am Tag`. A new row in the sources table of `docs/economy.md`.
- Diary: `ACTIVITIES` gets `'safari'`, reported when any run ends. The week pass gets **no** new task (it would change the running week); Safari catches count for the task "Catch {0} Pokémon".
- Achievements (E2-4b): `safari-1000` "Full Backpack" / "Voller Rucksack" (1000 points in one run) · `safari-area` "Every Last One" / "Alle gefunden" (one area complete) · `safari-calm` "Quiet Feet" / "Leise Sohlen" (10 runs with at least 1 star and no scare). `ProfileState` gets `safariBest`, `safariComplete`, `safariCalm`.
## 7. Page `/safari`
Title "Safari Expedition" → "Safari-Expedition". Navigation group `adventure`, after the Daybook. Link to World Explorer with one sentence on the difference: there every catch is safe, here you risk it.
| Screen | 320 × 640, one column | Landscape (`short`) |
|---|---|---|
| Start | daily card (region, stars, streak, countdown), `Resume` ("Fortsetzen", existing key) if a run is open, 8 regions as 2 × 4 tiles with book count and "Available offline", rank choice as `pv-radio-group`; which part comes when: section 9 | daily card left, regions right |
| Trail | see the height budget below; the page title is `sr-only` during a run | left 45 %: picture, values, ways; right: the buttons |
| Camp | "Safe at camp", 3 area cards, `Set off` ("Los geht's", back to the trail, no step), `End the expedition` (asked first) | 3 columns |
| Result; book | points, stars, best catch, variety, what was lost, coins, areas with new book entries. Book: region → areas → grid `minmax(72px, 1fr)` | two columns |

**Area card:** name, the ways as segments, and for the chosen way its **three most common species, always with picture, name and points** (`caught already: half` when in the backpack or at camp). Below: `More: {0} · new to you: {1}`. *New to you* = not in the Safari book of this area; only the count, no "?" pictures. A good player who knows only these three per way still reaches 819 of 829 points, and a child who follows them 675 instead of 513 (sim).
### Height budget of the trail at 320 × 640
Header 64 + its margins 19 + page padding 10 + tab bar 74 leave **473 px**; the parts need 442, top to bottom: picture 128 · values 34 · backpack value × variety 24 · way segments with the binoculars as an icon button 44 · `Ball` 52 · `Bait` and `Go on` 56 (each 146 px wide, always two lines) · `To camp` 48 · gaps 40 + 16. At 568 × 320 (header 48, bar 58) 185 px are left and the button column needs 168.
- **Picture:** `rpg/backdrops` (`cave` in caves, `beach` for rod and surf, else `mountains`), sprite 96 px. Name, level, points, "caught already", the result sentence and the final stretch lie in it. **Without a meeting** it shows the three most common species of the chosen way.

**Buttons**, always in the same places. All four are visible without scrolling (text at 100 %):
| Place | Button | Key | Pad |
|---|---|---|---|
| full width | `Ball` "Ball · 54 %" | 1 | A (has the focus) |
| half | `Bait` "Köder" / "+15 %" | 2 | X |
| half | `Go on` "Weitergehen" / "Risiko 7,5 %" | 3 | B (`data-pad-back`) |
| own row, left, 16 px away | `To camp` "Ins Lager · 2 Schritte · sichert 210" | L | Y (`held` bit 3) |
| above | way segments; binoculars | 4 = next way, F | D-pad and A |

- With 0 balls the camp button becomes the main one: `To camp and finish`, or with too few steps `Finish · backpack counts half`; it then does `end` without asking. With balls but too few steps for camp it reads `Finish · backpack counts half` and asks first. On the trail there is no other way to end.
- **Focus.** After the start, `Set off` and a resume without a meeting it is on `Go on`. When a step brings a meeting, it moves to `Ball` and **stays there** after a miss, a catch, a flight and the last ball. Without a meeting `Ball` is `aria-disabled` (not `disabled`, so it keeps the focus) and only says "Nobody here. Go on!". So pressing A, Enter or Space again and again takes at most that first step and never walks away from a catch; walking takes B, key 3 or a move to `Go on`. A used `Bait` hands the focus to `Ball`. After a scare or a camp the focus goes to the heading of the camp screen.
- For 300 ms after a step and during the wobble (600 ms) all buttons ignore presses (`aria-disabled`, focus kept). Keys go through `INPUT_HUB`, the pad through `GamepadPoller` and `driveControls` (stays in `features/rpg/ui`, the Daybook imports it too), and respect the shortcut setting; key repeat is ignored.
- **Values** on one line: steps, balls, bait, unrest. Unrest is a number, below it a bar with 5 notches and the word calm / alert / wild (from 0 / 8 / 16 %) → ruhig / wachsam / wild. Never colour alone.
- **Reduced motion:** no wobble and no slide; the result fades in within 120 ms. Sound: `sfx` `encounter`, `whoosh`, `catch`, `error`, `heal` (camp), `down` (scare); music `route`, in caves `cave`. All of it is also in the text.
- **Screen reader:** one `aria-live="polite"` region, one full sentence per press; texts in the table.

| Key (`Rank {0}` "Stufe {0}", `Camp` "Lager", `Backpack` "Rucksack", `Ball`, `Resume` already exist). **1 / n** = own keys for one and many, chosen by `i18n.plural` or `tn` | German |
|---|---|
| `Wild {0}, level {1}. Catch chance {2} percent, {3} points. Risk of the next step {4} percent. Backpack {5} points.` | `Wildes {0}, Level {1}. Fangchance {2} Prozent, {3} Punkte. Risiko beim nächsten Schritt {4} Prozent. Rucksack {5} Punkte.` |
| `Something big crashes through the bushes! You run to camp and lose your backpack ({0} points).` | `Etwas Großes bricht durchs Gebüsch! Du rennst ins Lager und verlierst deinen Rucksack ({0} Punkte).` |
| 1 `Safe at camp: {0} points, {1} species. The risk is back to 0.` / n `Safe at camp: {0} points, {1} different species. …` | `Sicher im Lager: {0} Punkte, {1} Art. Das Risiko ist wieder bei 0.` / `… {1} Arten. …` |
| `You caught {0}! {1} points.` · `{0} got away.` · `Nobody here. Go on!` | `Du hast {0} gefangen! {1} Punkte.` · `{0} ist dir entwischt.` · `Hier ist niemand. Geh weiter!` |
| 1 `{0} broke free. {1} ball left.` / n `{0} broke free. {1} balls left.` / 0 `{0} broke free. That was your last ball.` | `{0} hat sich befreit. Noch {1} Ball.` / `… Noch {1} Bälle.` / `… Das war dein letzter Ball.` |
| `Caught already: half the points` · `More: {0} · new to you: {1}` | `Schon gefangen: halbe Punkte` · `Weitere: {0} · neu für dich: {1}` |
| 1/n `Final stretch: {0} step(s) left.` · 1/n `Final stretch: {0} ball(s) left.` (steps win when both apply) | `Endspurt: noch {0} Schritt.` / `… Schritte.` · `Endspurt: noch {0} Ball.` / `… Bälle.` |
| added while something is in the backpack: steps > cost, 1/n `Keep {0} step(s) for the way to camp.` · steps = cost `Go to camp now, or your backpack counts half!` · steps < cost `Not enough steps for camp: your backpack counts half.` | `Heb dir {0} Schritt / Schritte für den Weg ins Lager auf.` · `Geh jetzt ins Lager, sonst zählt dein Rucksack halb!` · `Für den Weg ins Lager reichen die Schritte nicht: Dein Rucksack zählt halb.` |
| `End the expedition? You still have steps and balls.` · `Give up today's run? It earns no coins and you can't start it again.` · `Start a new expedition? The open one ends without points. What is at camp stays yours.` · `This area no longer exists. End the expedition: your points stay.` | `Expedition beenden? Du hast noch Schritte und Bälle.` · `Tageslauf aufgeben? Du bekommst keine Münzen und kannst ihn heute nicht noch mal starten.` · `Neue Expedition starten? Die offene endet ohne Punkte. Was im Lager ist, behältst du.` · `Dieses Gebiet gibt es nicht mehr. Beende die Expedition: Deine Punkte bleiben.` |
| `Unrest`, `Go on`, `Risk {0} %`, `To camp`, `To camp and finish`, `Finish · backpack counts half`, `Set off`, `End the expedition`, `Bait`, `On foot`, `Rod`, `Surf`, `Binoculars`, `Safari book` | `Unruhe`, `Weitergehen`, `Risiko {0} %`, `Ins Lager`, `Ins Lager und fertig`, `Beenden · Rucksack zählt halb`, `Los geht's`, `Expedition beenden`, `Köder`, `Zu Fuß`, `Angel`, `Surfen`, `Fernglas`, `Fangbuch` |
| Equipment (2.9): `Extra ball`, `Binoculars`, `Extra bait`, `Shortcut to camp`, `Second extra ball`, `Second look` | `Zusatzball`, `Fernglas`, `Zusatzköder`, `Abkürzung ins Lager`, `Zweiter Zusatzball`, `Zweiter Blick` |
**Settled in E2-3:**
- **A run starts at camp,** not on the trail, because the choice of the area is worth 125 to 150 points. `Set off` leads to `Go on`; before the first step `To camp` leads back for free. Picking a way on an area card also picks that area.
- **Without a meeting `Go on` is the main button,** in the same place. A refused press shows its reason in the picture. The three species are labelled `Common here` → `Hier oft zu sehen`.
- At 568 × 320 the picture is 78 px high, and names or advice give way to the result sentence. `tools/safari-fit.mjs` measures eight states at all sizes; `e2e-flows` runs it.
- **Pad at camp:** Y sets off, B does nothing, so nobody skips the message of a scare.
- **A start is `'blocked'`** while a finished run is not recorded yet (meta or living dex refused by the browser), or when the open run moved on in another tab while the region was loading. `CollectionService.isSaved()` says whether a catch is really stored.
- A run that ended before a reload shows as "Your last expedition" on the start screen. "New" marks are lost after a reload, they are not in the save.
- The scare sentence stays short; the camp screen and "How it works" name the 2 lost steps and what bait costs.

**Settled in E2-4a:**
- **Order of paying:** guard, `finishDaily`, `award`, diary, then the mark `settled`. If the browser refuses to save the finished day, the run stays unrecorded and is paid later; if only the living dex is refused, the coins are paid and the mark waits. **From E3-4a on** (`ModesStore.payDaily`): refused coins reopen the day and leave the run unrecorded too, so it is paid later; a day is given up completely or not at all (`sealDaily`).
- **A run whose day record is lost or damaged books its day again** (`ModesStore.rebookDaily`), so it is paid and gives no second try. It never touches the same day or a later one. Poker and the Hatchery need the same call.
- **A recorded run is over,** also when its slot still shows it from before the end.
- A daily run given up keeps its safe points as the result of the day, without coins and without a diary entry. One left open over midnight can be finished and is paid until the next daily run starts.
- 0 points say `No points, no coins this time.` → `Ohne Punkte gibt es diesmal keine Münzen.`
- **Week pass:** its tasks come from `WEEK_ACTIVITIES` now, not from all activities, so new modes do not change the tasks of a week.

**Settled in E2-4b:**
- **What is new comes when it is earned:** the book and the way to the next piece of equipment after the first expedition, the rank choice with rank 2, each piece with its stars. The binoculars button exists only in runs that have binoculars.
- **`modes:safari:meta` has two more fields:** `pick` (chosen rank, never above the open one) and `looked` (binoculars used once). Version stays 1; old saves read them as 1 and false.
- **Binoculars also work during a meeting:** the button changes between the Pokémon and the view. In landscape the banner of the final stretch gives way to it.
- **The book has an address** (`?book=all`, `?book=kanto`, `?book=kanto&area=285`) and lies over an open run without touching it. Each link into it notes in its history entry which page lies before, so the back button never adds to the history.
- **`atlas.ts` is a table by hand** (areas and species per region) for the start page; its spec compares it with the shipped files.
- **`facts.ts`** reads the three facts for the achievements with the same guards as the page and keeps the Safari out of the start bundle.
- **One name for the daily run:** `Daily Safari` → `Tagessafari`. The diary keeps "Safari-Expedition", because it counts free runs too.
- **`seal` returns false** if the browser refuses to record a run that is given up: the run stays, the new one is blocked (as in Poker).

## 8. Data: `tools/gen-safari.mjs`
- **Sources**, in this order as optional local paths (like `gen-trait-index.mjs`): `encounters`, `encounter_slots`, `encounter_methods`, `encounter_conditions`, `encounter_condition_values`, `encounter_condition_value_map`, `location_areas`, `location_area_prose`, `locations`, `location_names`, `regions`, `versions`, `version_groups`, `version_names`, `pokemon` (.csv). All 15 already lie in the scratchpad folder `csv`; **nothing further has to be downloaded.**
- `writeData('safari/kanto.json', …)`: today `tools/lib/data.mjs` only creates `public/data/`; now it creates the folder of the target file. The other generators keep their output byte for byte.
- **Rows kept:** condition values with `is_default = 1`; `time` counts 1/3 and `season` 1/4 per value, so night species exist but are rarer. Every other non-default value and all of `friend-safari-slot` drop out. Japanese versions (`*-japan`) drop out. Forms count as their species.
- **Ways and weight of the methods:** foot: `walk`, `dark-grass`, the three `*-flowers`, `rough-terrain`, `overworld` (4 each), `grass-spots`, `cave-spots`, `bridge-spots`, `horde`, `wanderer`, `overworld-flying`, `overworld-dirt`, `overworld-special` (1 each) · rod: `old-rod`, `good-rod`, `super-rod`, `super-rod-spots`, `bubbling-spots` (1 each) · surf: `surf`, `overworld-water` (4 each), `surf-spots`, `wanderer-water` (1 each). All other methods drop out (gifts, trades, raids, headbutt, rock smash, honey trees …).
- Each method is scaled to 100 % first (562 sums per area, version and method are not 100 in the source), then mixed by weight; stored as per mille, at least 1, sorted by weight, then id. A way needs 2 species, an area 8. One version per area: the most species, on a tie the older one.
- **Names:** area name, else place name, both languages always present. English "Road 12" becomes "Route 12" anywhere in the name. "Unknown area" is replaced by the place name; equal names in one region get "(1)", "(2)". Version names in `games` come from `version_names.csv`. Fixed corrections by area id: 595 "Drachenstiege (außen)", 264 "Silberberg (EG, oben)", 345 "Safari-Zone (Mitte)", 119 "Iron Island" / "Eiseninsel".
- **`place`**, first match wins; words are whole parts of the slug between `-`. (1) area slug has a cave word → `cave`. (2) area slug is `top` or has `outside`, `exterior` or `forest`, or id 57 → `field`. (3) location slug has a cave word, contains `victory-road` or is in the list → `cave`. (4) else `field`. Cave words: cave, caves, cavern, tunnel, mine, chasm, room, passage, grotto. List: seafoam-islands, whirl-islands, mt-mortar, mt-silver, mt-coronet, ravaged-path, stark-mountain, twist-mountain, reversal-mountain, oreburgh-gate, underground-ruins, tanoby-ruins. Result: **90 of 387 areas**.
- **Checks that stop the tool:** 8 regions, at least 15 areas each, 380 ≤ areas ≤ 400, every id 1–1025, both names filled, no German name with the word outside, inside, entrance, exterior, floor, top, room, main, area or `1F` / `B1F`, weights of a way 990–1010, `paldea` and `hisui` without rows (if that changes, a human decides).
- **File:** `{"v":1,"games":{"crystal":["Crystal","Kristall"]},"areas":[{"id","loc","en","de","game","place","foot":[[id,weight,min,max]…],"rod":[…],"surf":[…]}]}`, areas by id. Sizes: section 1, plus about 0.3 kB per file for `games`.
- **Offline:** a region works after its first visit, without a change to `sw.js`. `isKept` marks it on the start page. A missing file says "This region needs the internet once." ("Für diese Region brauchst du einmal Internet.") and books nothing, so the daily attempt is not used up. Sprites come from the CDN cache; without one the usual placeholder shows, and the name is always there as text.
**Settled in E2-1:** "The most species" counts only ways with at least 2 species, so two Kanto areas use another game than in the prototype and Kanto has 135 species. Run section 10 against the shipped files. German area names for Galar do not exist in the source; the descriptions in brackets are our own. The parser refuses files with fewer than 3 places and species above 1025. The sentence "This region needs the internet once." belongs to the page (E2-3).

**Settled in E2-2:**
- `dailyCoins(points)`: 0 points pay nothing, and 0 stars could not tell that apart. `Date.parse(day)` is the only use of `Date`.
- **`parseSafariState` also refuses what could become unreadable later:** `max(walks, scares, camps) + steps ≤ 30`, `balls + bag + done + throws ≤ 22`, unrest that could pass 1000, `banked + (balls + bag) × 150 ≤ 20,000`; `rev` ≤ 99,999, where the rules stop counting. More steps or balls in `risk.ts` need new limits in `state.ts`.
- An area missing in newer data: only `end` works and counts in full. Region file not loaded: only `end`, at the normal price.
- `last` stays `caught`, `missed`, `fled` or `scare` when a run ends by itself; the page has to say that the backpack counted half. `isFinalStretch` is also true at 0 balls, where the page shows no banner.
- One look through the binoculars at camp shows all three areas of that step. A daily run with 2 stars opens rank 2 too.
- `course.spec.ts` runs the rules in the real `RunCourse`: pattern for `safari.service.ts`. `sim.spec.ts` runs in `test:cost`.

## 9. Steps
One commit each. The lead updates the table in `docs/handoff.md` (E-0 and E2-4 are now two steps each). Only the lead edits `app.routes.ts`, `app-pages.ts`, `de.*.ts`, `profile.ts`, the changelog and the version. A builder hands over texts and achievements as a list.
| Step | Files | Done when | Tests |
|---|---|---|---|
| **E-0a** | only `features/daybook/daybook.trace.spec.ts`, `daybook.trace.json`, `daybook.run-v375.json` | written by the **unchanged** service: every `pv:modes:*` and `pv:progress:journal` value after each action of 3 scripted days (a full page, one over midnight, one closed unfinished), and one saved v3.7.5 run | the trace spec itself, green twice in a row |
| **E-0b** v3.8.0 | `C/utils/rng.ts`, `C/modes/run-course.ts`, `game/modes/species.ts`, `game/modes/trait-words.ts`, `C/ui/payout-line/`, `features/daybook/daybook.service.ts`, `puzzles/bridge-features.ts`, `daybook/names.ts` | **the three files of E-0a are not in the diff** and the spec is green; all existing Daybook specs are green without an edit; `daybook.service.ts` keeps no booking, saving or lock code; start bundle ±0.5 kB. Later the trace changes only on purpose, with the reason in the commit, like the other golden files | `run-course.spec.ts` with a tiny counter mode: book, rebuild, two tabs (meta and run new before the notice), midnight, settle once, locks refused, free run replaces a free run; **daily start refused or not saved, free start not saved: the open free run is still in the slot and on screen**; stream test: 1,000 seeds, 20 classes, chi² < 60 |
| **E2-1** | `tools/gen-safari.mjs`, `tools/lib/data.mjs`, `public/data/safari/*.json`, `C/api/safari-data.ts`, `docs/architecture.md` | two runs give identical files; table of section 1 ± 5 %; the old generators' files are unchanged | parser refuses 10 damaged files; every shipped file parses; every id is in `traits.json`; `isKept` with and without a cache |
| **E2-2** | all of G except the UI, `src/testing/safari-bot.ts` | same seed + same actions = same state; for 200 seeds, saving and loading after **every** action changes nothing; section 10 holds; G has no Angular, `Date` or `Math.random` | tables for 2.3 and 2.5; edge cases: last step with a meeting, last ball missed with 0, 1 and 5 steps, `walk` at 0 balls, 1 step left with and without the camp trick, scare at 1 step, camp with unrest and an empty backpack, bait at 90 %; 12 damaged states → null; `sim.spec.ts` with 2,000 runs per strategy (under 10 s) |
| **E2-3** public | F without `book.ts`, `app.routes.ts`, `C/pages/app-pages.ts`, `C/pages/page-details.ts`, `mode-cards.ts`, `mode-status.ts` (`safariResume`), lists in `ui-shots`, `e2e-axe`, `i18n-scan`, `e2e-flows`, German texts, `docs/features/safari.md`, `docs/storage.md`. **Start page shows:** `Resume`, region tiles with offline mark, stars and best result | a free run on rank 1 with kit 0. `settle`, meta (stars, best, open rank, calm, book) and the collection are saved **from here on**, so nothing earned is lost later. No horizontal scrolling at 320 × 640, 568 × 320 and 844 × 390, and there all four buttons visible without scrolling; keyboard only, and a pad mock; targets ≥ 44 px; axe without a finding in both languages; reload during the wobble shows the same result; offline after one visit. The length of 5 real runs is noted | page spec: five quick presses on `Ball` with a catch on the second never raise `walks`, focus after each action, disabled buttons, live sentences with 0, 1 and 2 balls, second tab; page lists in `app.routes.spec.ts` and `app-pages.spec.ts`; `e2e-flows`: 5 steps, a camp, a reload, the end |
| **E2-4a** | daily run, `payout-line`, `events.ts`, `diary.ts`, `mode-status.ts` (`safariDaily`), `shop.html`, `docs/economy.md`. **Start page adds:** daily card | the daily run pays once (70 at 3 stars), and the limit text shows with 130 coins already paid; rank 1 and no equipment; old journals load | service spec: coins, cap, midnight, given-up daily run, settle after a crash between two writes; `play.spec.ts` |
| **E2-4b** release | ranks, equipment, binoculars, `F/book.ts`, `profile.ts`, `profile.service.ts`. **Start page adds:** rank choice, equipment, book count and link | stars earned since E2-3 open ranks and equipment at once; old profiles load; the daily run stays without them | meta guard, `kitFor`, binoculars show what then comes, achievements |
## 10. What the simulation must show
The spec replays the strategies of 2.7 with the shipped data. Every bot throws until the catch, stops at 0 balls and camps when 3 or fewer steps are left. **Child:** before a step it also camps with the chance `unrest in % / 60`. **Good:** picks the area (at camp) and way with the best mean of `max(0, points*chance/100 − 22)`; leaves a Pokémon when `points*chance/100 < 22` and `balls < 2.7 * 0.75 * steps`; baits when chance ≤ 44 and points ≥ 40; camps when `unrest*bagValue/1000 > 16`. Bands, not exact numbers. If one breaks: first the stars, then the ball count of the rank, then unrest. Never the point formula.
| Check | Now (sim) | Band |
|---|---|---|
| Best fixed camp rhythm | after 4 (3 and 5 within 6 points) | 3, 4 or 5 |
| "after 4" against "never" / "after 1"; good player against "after 4" | 582 : 341 / 438; 824 : 582 | at least × 1.4 / × 1.15; × 1.25 to × 1.6 |
| Worth of each decision for a good player who throws at everything: without choosing way / place | 800 → 650 / 676 | at least 80 points each |
| Worth of bait / of leaving poor throws | 48 / 24 points (34 with the best threshold, 1.2 instead of 2.7) | at least 15 each |
| Good player who sees only the three species of the cards | 819 of 829 | at least 95 % |
| Runs that reach the final stretch: child / good | 93 % / 97 % | at least 85 % |
| Good player, 3 stars at rank 1 / rank 5 | 45 % / 9 % | 35–55 % / 5–15 % |
| "Child", 1 star | 70 % | 60–80 % |
| Region means of the good player | 749 (Hoenn) to 884 (Kalos) | none below 85 % of the overall mean |
## 11. Open risks
1. **Fun and length are not tested with people.** The presses are counted, the seconds are a guess (4 to 6 per press); E2-3 measures them.
2. **Balls, not steps, end most runs.** This is on purpose (section 1, point 5). If players still feel stuck, 22 balls on rank 1 are the next try (child 552, "after 4" 630, good 874; the stars and the limits `balls ≤ 24`, `bag + done ≤ 24` then move too).
3. **Leaving a poor throw is worth only 24 to 34 points.** Way and place matter much more (about 125 to 150). Leaving *every* second one of a species even costs points (487 instead of 513), so no text may advise it.
4. The height budget is added up from the stylesheets, not measured. If it does not fit, the picture shrinks first (down to 96 px), never a button.
5. Seeds are public: whoever reads the save can work out the daily run, or try it in a second browser. The same holds for the Daybook, and there is no ranking.
6. Galar's Isle of Armor and Crown Tundra count as Galar. PokéAPI may add Paldea later: the generator then stops, and Paldea needs an own decision.
## 12. Problems of the review and what was decided
| # | Problem | Decision |
|---|---|---|
| 1 | a start can delete an open free run | **accepted, other order** (section 3). Booking before *every* seal is rejected: `finishDaily` only takes the booked day, so an expired daily run would lose its result and, if full, its coins |
| 2 | no hook to read the meta again | accepted: `reread` |
| 3 | trail too tall at 320 × 640 | accepted; the room is 473 px, not 490 to 502 (the header has margins); budget 442 |
| 4 | "?" hides the best decision | accepted; three species **per way**, checked by simulation |
| 5 | repeated A walks on | accepted, other cure: the focus stays on `Ball`, no 500 ms timer that slow presses would outlast |
| 6 | 20 balls against 30 steps | accepted, option A (final stretch at 4 balls). 24 balls rejected: they halve the worth of walking on |
| 7 | E2-3 and E2-4 cut unclear | accepted: E2-3, E2-4a, E2-4b; progress is saved from E2-3 |
| 8 | wrong button at the end | accepted; simpler rule: the last ball ends the meeting, no steps without balls |
| 9 | "Go on" has two meanings | accepted: `Resume` on the start page |
| 10 | no singular, wrong sentence, missing texts | accepted |
| 11 | `place` and German names | accepted; `entrance`, `garden` and `lake` are not needed as outside words, and `entrance` would turn Dark Cave into a field |
| 12 | second sentence for the limit, shop page | accepted: one existing sentence; shop and economy in E2-4a |
| 13 | proof and move in one commit | accepted: E-0a, E-0b |
| 14 | length of a run | accepted: 3 to 5 minutes |
