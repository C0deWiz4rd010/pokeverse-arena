# E4 Hatchery (`hatchery`): contract, revision 2
Checked on 2026-12-25 against the working tree of `feature/d-5-boons` (v3.7.5) and the PokéAPI CSV files. Numbers marked **(sim)** come from a Node prototype of sections 2.1 to 2.13 with real data: `scratchpad/modes/e4r/` (`core` search, `genetics`, `check`, `plan`, `game`, `sim`). Port it, do not copy it: the scratchpad is temporary. Rules and types stay; constants may move inside the bands of section 10. Paths: **C** = `src/app/core/`, **G** = `src/app/game/modes/hatchery/`, **F** = `src/app/features/hatchery/`.

**In one sentence:** you run a Pokémon nursery for 12 weeks, one pair at a time, and breed what clients ask for.
**The decision every 20 seconds:** *which two animals get the only nest this week, and who holds the Everstone?* It is not obvious because (a) in about 60 % of all weeks the open orders want different pairs (sim: 7.0 of 12, daily 3.7 of 6), (b) an animal that sits in the nest cannot train, (c) a delivered child is gone and cannot be a parent any more, (d) an egg of the wrong sex asks: same pair again (then it is certain) or something else first? A child follows the tip; a grown-up beats it with luck, places and a better plan.

**Needed from E-0** (specified in `safari-contract.md`, not here): `streamRng(seed, stream, round)`, `RunCourse`, `traitWords` for egg groups, `<pv-payout-line>`. Hatchery gives `CourseRules`: `settleLock 'pv-hatchery-settle'`, `free: true`, `v: 1`, `ready` = both data files loaded, `isOver` = `phase === 'end'`, `settle` and `seal` as in 2.15, `moved` as in section 5, `reread` = read the meta again. It never reads `rng`. The course does not ask before a run is replaced; the page does.
## 1. What the code and the data say
| Finding | Where |
|---|---|
| `hatchery` is already a mode id, a catch source and a documented key. No key has a migration | `game/modes/mode-ids.ts`, `C/collection/collection.service.ts`, `docs/storage.md` |
| `Trait` has egg groups, `genderRate` (eighths female, -1 none), `hatch`, `chain`, `evolvesFrom`, flags. No new trait data is needed | `C/api/trait-index.ts`, `public/data/traits.json` |
| No file in `public/data/` holds egg moves or level-up moves. CSV: `pokemon_moves` (method 1 level-up, 2 egg; 665,811 rows, 11 MB), `pokemon_egg_groups`, `egg_groups`, `pokemon_species` (gender rate, hatch counter, `evolves_from_species_id`), `pokemon_evolution` (not needed), `natures`. All in `scratchpad/csv`. **Not there:** `characteristics` and `characteristic_text`; section 2.6 writes six own sentences, so nothing is downloaded | `scratchpad/csv` |
| The CSV files egg moves under the **baby** (Pichu), never under Pikachu. The generator joins them along the chain | `pokemon_moves.csv` |
| "First breedable stage" = lowest stage that is not in `no-eggs`: Pikachu, not Pichu; Hitmonlee, Hitmonchan and Hitmontop are three lines. Phione and Manaphy drop out (mythical). **418 lines** (plan: 400) | computed |
| Egg moves per line 8.56 (plan: 9), 26 lines have none; 442 different moves, all with a German name | computed, `species-names-de.json` |
| Of 3,576 pairs (line, egg move) 3,045 have a father that learns it by level, 219 need one line in between, 31 two or three, 281 can never be bred. The last are never ordered | computed |
| Weeks to hatch: 1 for 80 lines, 2 for 290, 3 for 47, 4 for one. 20 have no sex, 10 are male only, 13 female only, 49 are 1/8 female; 131 have two egg groups | computed |
| `NATURES` (25, German names exist): its order is the stored index. Portraits: `pv-face` takes a `TrainerLook` and does not pull in the Adventure. Names in `de.data.rpg.ts` must not be used here (`i18n:check`) | `C/utils/natures.ts`, `features/rpg/ui/face.ts` |
| `ACTIVITIES` is a closed list; `TASK_VIEWS` (week pass) and the diary labels are complete records over it | `game/progress/events.ts`, `features/play/week-pass.ts`, `features/diary/diary.ts` |
| Coins: Daybook 60, Safari 70, Poker 100 and Hatchery 80 exceed the shared cap of 150, so the message will often appear | `game/modes/rewards.ts`, sister contracts |

**Corrections to the plan:** money equals order points (one number to learn); the third place makes a second pair with the middle animal; the solver searches facts about the stable, not a graph of 15 egg groups (fast enough, and it knows who is really there); sexes alternate (2.3), otherwise nothing could be promised.
## 2. Rules
All numbers are integers. "Week" = the time until **End week**. `W` = 12 weeks (daily 6); week `W + 1` is the closing day.

**2.1 Line.** Every animal belongs to a line and is shown as its first breedable stage. It never evolves here. It has an id, sex `f`, `m` or `n`, a nature 0–24, six values ("Anlagen") 0–31 and up to 4 special moves. A special move is a move that some line has as an egg move; others are not shown.

**2.2 Who fits.** In this order; the first reason that applies is the sentence shown:
| Test | Result |
|---|---|
| the same animal twice, or a place is empty | no pair |
| both Ditto / exactly one Ditto | "Two Ditto never lay an egg." / fits |
| one has sex `n` | "{0} has no sex and only fits Ditto." |
| same sex | "Both are female." / "Both are male." |
| no common egg group | "They share no egg group: {0} / {1}." |
| otherwise | fits, common groups are named. Relatives may breed, as in the games |

**2.3 The child.** `mother` = the female; with Ditto the other animal. Line of the child = line of the mother. Everything is drawn when the egg is laid, from `streamRng(seed, 'egg', eggNo)`, always in this order, also when a value is not used:
1. Sex: `x = int(0, 7)`, `x < genderRate` → female. Rate 0 always male, 8 always female, -1 always `n`. **Siblings alternate:** if this pair (the same two ids) has laid before and the line has both sexes, the child has the opposite sex of the pair's last egg.
2. Nature `int(0, 24)`. If one parent holds the Everstone, the child has that parent's nature instead.
3. Values: six times `int(0, 31)`; then `order = shuffle([0..5])`; if a parent holds the Power Bracer for value `s`, `s` moves to the front; the first three values of `order` come from the parents: for each `int(0, 1)`, 0 = mother, 1 = other parent; for `s` always the holder.
4. Shiny: `int(1, 512) === 1`. Looks only.
5. Moves (no draw): union of both parents' moves (Ditto has none) ∩ egg moves of the child's line. More than 4: first moves wanted by an open order, then the mother's, then the other parent's, each in stored order. Two normal orders and the big one want at most 4 different moves, so a wanted move is never crowded out.
6. Weeks to hatch: `hatch ≤ 15 → 1`, `≤ 25 → 2`, `≤ 40 → 3`, else 4; with the incubator `max(1, n - 1)` for eggs laid from then on. The week in which it is laid counts. The egg shows line, sex and moves at once; nature (unless the Everstone made it) and values only after hatching. A child may breed from the week it hatches.
- **2.4 Places and items.** Two places, with the upgrade three. Pairs are places 1+2 and 2+3; both lay in the same week, 1+2 first. Items: one Everstone from the start; the Power Bracer after buying it, with a freely chosen value. One item per animal, both stay yours and may be moved every week. If the middle animal holds the Everstone, it works for both eggs. Animals and items stay in place until you change them.
- **2.5 Training.** One animal per week that is not in a place learns one special move of its level-up list. With 4 moves it forgets the first that no open order wants. "Forget a move" is free at any time and asks first when 2.13 says so.

**2.6 Values.** Before the judge you see one sentence about the highest value (ties: the first in the order below). The judge (30) shows all six. A delivery is judged for free.
HP: Loves to eat → Liebt es zu essen · Attack: Proud of its power → Ist stolz auf seine Kraft · Defense: Sturdy body → Hat einen robusten Körper · Sp. Atk: Very curious → Ist sehr neugierig · Sp. Def: Strong will → Hat einen starken Willen · Speed: Loves to run → Liebt es zu rennen.

**2.7 Orders.** Only animals hatched in this run can be delivered. **Required:** line and all wanted moves; for the big order also the nature. **Wishes:** nature, one value.
- Points `= (100 + 50 × moves + 40 if the nature fits + min(55, 5 × max(0, value - 20))) × (2 for the big order)`. The same number is paid as Taler (run money).
- The animal leaves. The next order arrives at once, except on the closing day. At most 2 normal orders are open, plus the big one from the start to the closing day.
- An order may be delivered up to and including its week `due`. After that it disappears without a penalty.

| Kind | When (delivered + open normal orders + 1) | Asks for |
|---|---|---|
| 0 | 1–2 | a line |
| 1 | 3–4 | one move, provable with exactly one breeding |
| 2 | from 5 | one move, provable only over at least one line in between (≥ 2 breedings) |
| 3 | big order | two moves + nature, ≥ 3 breedings (daily ≥ 2) |

Counting **delivered** orders keeps the game easy for a child until it succeeds. If a kind has no provable candidate, the next easier one is tried; if none has, nobody comes: "No new client this week." This never happens in week 1 (2.10) and mostly in the last weeks, when nothing can hatch in time (sim, average: 0.9 of 12 weeks, 1.5 of 6 in the daily run).

**2.8 Provable orders.** Nothing is ordered that needs luck. The parts:
- **Search** (`solver.ts`). Facts `(line, sex, which wanted moves, has the wanted nature)` with the smallest number of weeks when nothing else is done. Start: every animal 0, every egg its remaining weeks (its nature counts only if certain). Training: `+1`. Breeding two facts that fit: `weeks(mother) + weeks(father) + hatch weeks`, `+1` if the line has both sexes and a certain sex is needed (the first egg may be the wrong one; if the pair has laid before, its next sex is known, so `+0` or `+1`). The ordered child itself may have any sex. Always settle the cheapest fact first (Dijkstra); stop above the limit: 8 weeks for a new order, `due - week` for an open one.
- **Timetable** (`timetable.ts`). Turns the plans of all open orders into rows `week → one pair, one trainee`: each free cell takes the first ready step in order of priority; all orders of priority are tried (at most 3! = 6). The same function adds a new plan to the free cells of the old note.
- **Checker** (`check()`). The only judge: a plan counts only if `check` accepts it. It **must not import `solver.ts` or `timetable.ts`**, only `compat`, `inherit` and `order`. It replays the rows week by week on small animals `{ dex, sex, moves, nature or unknown }`: finished children are delivered (`meets()`, week `≤ due`, the animal leaves) → the pair: both present, `fits()`, `motherOf()` is the named mother, her line is the named line, fewer than 20 animals and eggs; sex by rate, or the opposite of the pair's last egg, or for a first egg **the wrong one**; `childMoves()`; nature = the holder's if the step names one, else unknown → the trainee: present, not in the nest, move in its level list. Unknown natures and sexes never satisfy a test.
- **Note.** The last valid timetable, part of the save. `renew()`: keep the largest part of the old note that `check` still accepts; then search all orders again; the result replaces it only if it contains **every** order of the kept part and either more orders or a smaller sum of end weeks. So an order never becomes uncertain by itself. New orders are proven **together** with all orders on the note. An animal promised to an order is not used in new plans. Two open orders never ask for the same line. An order counts as ready the moment its animal is there: **deliver before End week**; the tip says so first.
- **Three states** of an open order, on its card: **certain** (on the note) · **luck** · **none**. For an order off the note one more search with `luck = true` decides: every sex and nature as wished, and `max(weeks(mother), weeks(father)) + hatch weeks` instead of the sum. That is a lower bound, so *none* is really impossible without a new animal (sim: of 8,390 such order weeks none was delivered later). A direct player sees *none* in 49 % of the uncertain order weeks (daily 41 %). A **normal** order in state *none* can be sent away; the next client comes at once.

**2.9 New order.** `r = streamRng(seed, 'order', no + '.' + kind)`. Candidates `(line, move)` within 8 weeks, without lines that an open order wants, sorted by move id, then line; `r.shuffle`; then stable: candidates that an animal or egg already fulfils go to the back, before them the lines of the last 3 orders. For the first 12: nature = `r.pick(stable).nature`, value = `r.int(0, 5)`. Prove it with `due = W + 1`, then set `due = min(W + 1, week + end + (kind 2 ? 2 : 1))` and prove it again. The first that passes both is the order.

**2.10 Start.** `r = streamRng(seed, 'offer', t)` for `t = 0, 1, …` until all of it works (sim: 3.3 tries on average, daily 3.9, at most 28; error above 200):
1. Bridge: `r.pick` of the lines with two egg groups, both sexes and an egg move. Pool = lines that share a group with it and have a sex.
2. Ten animals (daily 6): the first is the bridge, female; then male and female in turn. Each: line, nature, six values, one move of its level-up list.
3. Big order: all `(line, two moves)` whose moves are provable one by one, shuffled; for the first 25 a nature of an offered animal. Accept the first with the breedings of 2.7, at most 6 different start animals, alone done in 4 to 8 weeks (daily 3 to 5).
4. **Both first normal orders are proven** for the fixed six (free run: for the six of "Suggest"), else `t + 1`. So every daily run opens with two clients.
5. Free run: choose 6 of 10. "Suggest" picks the animals of the proof and fills up from the front. Two lines say live what this choice means: the state of the big order, and "Clients at the start: 2 of 2". **Start needs the full number and two clients** (sim: 84 % of random choices have them, only 16 % keep the big order certain; 0.1 ms per change, longest 9 ms). Daily run: the six are fixed.
6. Then 100 Taler, week 1, the two orders.

**2.11 Visitors and shop.** Each week two animals from `streamRng(seed, 'visitor', week)`, after the new orders. Unsold ones leave.
- **First visitor, with a purpose.** Up to 6 animals of the pool are drawn. If a client slot is empty: the first with which a client would come. Else: the first with a move that nobody in the stable has or can learn, and that a female there could pass on. If none fits, one more plain draw without a reason.
- **Second visitor:** from week 2 on, `int(1, 6) === 1` makes it a Ditto (never when you own one); else from the pool, or one without a sex if you own a Ditto.
- The card gives the reason only while it is true (`visitorReason`, worked out from the state, not saved): "With {0} a new client would come." or "Knows Wish. Pikachu could inherit it." After buying, empty client slots are tried again at once.
- **Prices** in Taler: visitor 80 · Ditto 150 · judge 30 · Power Bracer 120 · incubator 250 · third place 300. Selling an animal **pays** 30.

**2.12 End week**, in this order: pairs lay (1+2, then 2+3) → trainee learns → all eggs lose one week, those at 0 hatch in the order of their numbers and join the collection → orders with `due ≤ week` disappear → `week + 1` → note renewed while the natures of the newly hatched are still hidden → natures shown, note renewed again → new orders → new visitors. On the closing day only deliver, choose the heir and finish.

**2.13 What a press can break.**
- **`advance(state, sexes)`** does the first five parts of 2.12 plus the first renewal. End week runs this very function, so its forecast is exact. New eggs are **bound** to the note first: an egg of *any* pair fills an open step with the same two parents if line and sex fit and, where the step names a holder, the same one held the stone. All assignments are tried, also "none".
- **`forecast(state)`** = the orders still certain in **every** outcome: `advance` is run for each combination of the unknown first sexes (none, 2 or 4). Pairs with a known next sex have one outcome. (sim: 10,800 weeks of careless play, 0 promises broken.)
- **One rule for the question:** an action that takes effect at once (sell, deliver, forget, buy) is tried with `renew` on the state after it; everything else (places, items, training, second pair) is asked once at End week with `forecast`. If a certain order would drop out, other than the delivered one, the same confirmation names it.
- **Edge cases.** 20 animals and eggs: the pair lays nothing, sentence with the reason; buying is refused. Selling: not while in a place or training, never the last fitting pair. One child fits two orders: the player chooses, the preview shows both numbers. Nobody in the nest: "End week" asks once per run. Wrong sex, first egg: "The next egg of this pair will be female."
- **2.14 Tip.** Free, without a limit. The first that applies: deliver · this week's pair with its reason and the Everstone · training · nothing to do. A second press does it. `tips` only counts for "Perfect Handover". The reason to play without: more points (expert 73 % against 13 % third stars, sim).
- **2.15 Result.** Points = sum of the orders. Stars at **900 / 1400 / 2000**, daily **400 / 650 / 1000**. `finish` is allowed only on the closing day and sets `closed`. **Giving up** (`end`) and being replaced (`seal`) are the same: daily run: the points so far become the day's result, 0 coins, no diary; free run: nothing counts for reputation or best result. What hatched stays in the collection.
- **2.16 Reputation** = points of all finished runs, daily ones too; its gifts only in free runs: 1,500 → 11 animals on offer · 4,000 → 150 Taler at the start · 8,000 → choose 7 · 14,000 → 12 on offer · 22,000 → start with the Power Bracer. The big order is always built from the first ten.
- **Heir:** on the closing day one hatched animal still in the stable; `value = floor(value × 4 / 5)`, moves and nature stay. It joins the next free run as an additional animal, and stays the heir until another replaces it. Never in the daily run. Each heir enters the family tree (100, the oldest drops out).
- **Chain length** of a move: 1 for who learnt it or came with it. A child: the largest over the parents who know it of `number + (line differs ? 1 : 0)`. For an heir all numbers go back to 1: a chain belongs to one run.
## 3. Types, signatures, files
```ts
// G/types.ts
export type Sex = 'f'|'m'|'n'; export type Stat = 0|1|2|3|4|5; export type Six = readonly [number,number,number,number,number,number]; export interface Known { readonly id: number; readonly links: number }                  // PokéAPI move id, chain length
export interface Animal { readonly id: number; readonly dex: number; readonly sex: Sex; readonly nature: number; readonly ivs: Six; readonly moves: readonly Known[]; readonly gen: number;             // 0 = not hatched in this run
  readonly judged: boolean; readonly shiny: boolean; readonly from: readonly [mother: number, father: number] | null }  // dex numbers
export interface Egg extends Animal { readonly left: number; readonly sure: boolean }    // sure = nature by Everstone
export interface Order { readonly no: number; readonly kind: 0|1|2|3; readonly dex: number; readonly moves: readonly number[]; readonly nature: number; readonly stat: Stat; readonly from: number; readonly due: number; readonly client: number } export type Ref = { readonly own: number } | { readonly step: number };                  // animal or egg id | step of the same plan
export type Step = { readonly t: 'breed'; readonly mother: Ref; readonly father: Ref; readonly dex: number; readonly sex: 'f'|'m'|null; readonly holder: 0|1|2 }                                 // null = any; 1 mother, 2 father holds the Everstone
  | { readonly t: 'train'; readonly who: Ref; readonly move: number }; export interface Plan { readonly no: number; readonly claim: number | null; readonly steps: readonly Step[] } // last step = the ordered child
export type Cell = readonly [plan: number, step: number] | null; export interface Note { readonly plans: readonly Plan[]; readonly rows: readonly (readonly [nest: Cell, train: Cell])[] } // row 0 = this week
export type Item = 'everstone'|'bracer'; export interface HatcheryState { readonly gen: 1; readonly rev: number; readonly weeks: 12|6; readonly week: number; readonly phase: 'pick'|'week'|'closing'|'end'; readonly level: number; readonly bridge: number; readonly offer: readonly Animal[];
  readonly stable: readonly Animal[]; readonly eggs: readonly Egg[]; readonly places: readonly [number|null, number|null, number|null]; readonly items: Readonly<Record<Item, number | null>>; readonly bracerStat: Stat;      // item -> animal id
  readonly owned: { readonly third: boolean; readonly incubator: boolean; readonly bracer: boolean }; readonly train: readonly [animal: number, move: number] | null; readonly pairs: readonly (readonly [a: number, b: number, last: 'f'|'m'])[]; readonly orders: readonly Order[]; readonly orderNo: number; readonly recent: readonly number[]; readonly visitors: readonly (Animal|null)[];
  readonly note: Note | null; readonly nextId: number; readonly eggNo: number; readonly money: number; readonly points: number; readonly delivered: readonly { readonly order: Order; readonly animal: Animal; readonly points: number }[]; readonly missed: number; readonly tips: number; readonly closed: boolean; readonly born: Born; readonly heir: number | null; readonly last: WeekReport | null }
export interface Born { readonly chain: number; readonly dex: readonly number[]; readonly shiny: readonly number[] } // who hatched in this run, also those sold since
export interface WeekReport { readonly laid: readonly number[]; readonly hatched: readonly number[]; readonly learnt: readonly [number, number] | null; readonly gone: readonly number[]; readonly came: readonly number[]; readonly full: boolean } export type HatcheryAction = { readonly t: 'pick'; readonly ids: readonly number[] } | { readonly t: 'place'; readonly at: 0|1|2; readonly id: number | null }
  | { readonly t: 'hold'; readonly item: Item; readonly id: number | null; readonly stat?: Stat } | { readonly t: 'train'; readonly id: number | null; readonly move: number } | { readonly t: 'deliver'; readonly no: number; readonly id: number } | { readonly t: 'buy'; readonly i: 0|1 } | { readonly t: 'upgrade'; readonly what: 'third'|'incubator'|'bracer' } | { readonly t: 'judge'|'sell'|'heir'; readonly id: number }
  | { readonly t: 'forget'; readonly id: number; readonly move: number } | { readonly t: 'dismiss'; readonly no: number } | { readonly t: 'tip'|'endWeek'|'finish'|'end' }; export interface Line { readonly dex: number; readonly groups: readonly string[]; readonly mask: number; readonly rate: number; readonly hatch: 1|2|3|4; readonly egg: ReadonlySet<number>; readonly level: ReadonlySet<number> }
export interface EggContext { readonly seed: string; readonly eggNo: number; readonly id: number; readonly last: 'f'|'m'|null; readonly everstone: number|null; readonly bracer: readonly [id: number, stat: Stat]|null; readonly incubator: boolean; readonly wanted: ReadonlySet<number>; readonly data: Breeding }
export interface Fact { readonly id: number; readonly dex: number; readonly sex: Sex; readonly nature: number; readonly moves: readonly number[]; readonly hatched: boolean; readonly wait: number } // nature -1 = unknown
export interface Facts { readonly week: number; readonly animals: readonly Fact[]; readonly pairs: HatcheryState['pairs']; readonly orders: readonly Order[]; readonly incubator: boolean }      // all that search and checker may know
export type OrderState = 'certain'|'luck'|'none'; export interface Breeding { readonly lines: ReadonlyMap<number, Line>; readonly slug: ReadonlyMap<number, string> }  // without Ditto (dex 132)
export interface HatcheryMeta { readonly v: 1; readonly settled: string | null; readonly runs: number; readonly points: number; readonly best: number; readonly big: number; readonly bigClean: number; readonly chain: number; readonly heir: Animal | null; readonly lineage: readonly { readonly dex: number; readonly nature: number; readonly moves: readonly Known[]; readonly from: readonly [number, number] }[] }
```
| File | Exports |
|---|---|
| `C/api/breeding-data.ts` | `parseBreeding(raw, traits): Breeding`, `BREEDING_LOADER` (token), `BREEDING_PATH` |
| `G/compat.ts` | `fits(a, b, data): Fit` = `{ ok: true, groups }` or `{ ok: false, why }`; `motherOf(a, b)`, `DITTO` |
| `G/inherit.ts` | `layEgg(mother, other, ctx: EggContext): Egg`, `childMoves(mother, other, wanted, data)`, `learnMove(moves, move, wanted)`, `eggPreview(a, b, state, data)` (line, sex if certain, moves, nature if certain, weeks) |
| `G/values.ts`, `G/order.ts` | `hintOf(ivs)`, `VALUE_HINTS`; `meets(fact, order)`, `orderPoints(animal, order)` |
| `G/check.ts` | `check(note, facts, data): { ends: readonly number[] } or { why: string }` |
| `G/solver.ts`, `G/timetable.ts` | `cheapest(facts, want: { moves, nature: number or null }, limit, data, luck = false): ReadonlyMap<number, Plan>`, `work` (counter); `fill(plans, rows, facts, priority)` |
| `G/note.ts`, `G/week.ts` | `factsOf(state, hidden?)`, `renew(notes, facts, data)`, `bind(note, eggs, trained)`, `orderState(state, no, data)`; `advance(state, sexes, data)`, `forecast(state, data): ReadonlySet<number>`, `breaks(state, action, data): readonly number[]` |
| `G/draw.ts` | `nextOrder(state, data)`, `drawStart(seed, weeks, level, data)`, `drawVisitors(state, data)`, `visitorReason(state, i, data)` |
| `G/reduce.ts`, `G/state.ts`, `G/score.ts`, `G/meta.ts` | `startHatchery`, `reduce(state, action, seed, data)` (same object = refused); `parseHatcheryState`, `fitsData(state, data)`; `stars`, `dailyCoins`, `levelOf`; `asHatcheryMeta`, `applyRun`, `peekHatchery` |
| `F/hatchery.service.ts`, `hatchery.ts`, `start.ts`, `pick.ts`, `stable.ts`, `nest.ts`, `orders.ts`, `animal-sheet.ts`, `week-report.ts`, `result.ts`, `lineage.ts` | page, one component per part |
| `src/testing/hatchery-bot.ts`, `G/sim.spec.ts` | the bots of section 10 |
## 4. Random streams
| Stream | Round | Decides |
|---|---|---|
| `seed:offer` | try `t` | bridge, animals, big order |
| `seed:order` | `no.kind` | line, move, wishes, client (`int(0, 11)`, drawn last) |
| `seed:egg` | `eggNo` | everything in 2.3 |
| `seed:visitor` | week | two visitors: line, sex, nature, values, move |

Seeds: `hatchery:2027-01-15` (daily), `hatchery:free:<base 36>`. **A reload repeats** everything up to the last press and never a roll: the egg is complete in the save when it is laid. Everyone has the same daily stable, big order and first two orders; later orders depend on the own stable, equal stables get equal orders.
## 5. Saving
| Key | Version | Written | Size |
|---|---|---|---|
| `modes:hatchery:run` | session `v: 1`, state `gen: 1` | after every accepted action | full state with 18 animals, 8 eggs, 3 plans: 7.7 kB; limit 12 kB (plan: 30) |
| `modes:hatchery:meta` | `v: 1` | at settle | ≤ 10 kB (100 ancestors) |
| `modes:hatchery:daily` | `DailyRunRecord` | booked, finished | < 0.2 kB |
- `parseHatcheryState` returns null (never half a run) unless: integers in range (`week ≤ weeks + 1`, values 0–31, nature 0–24, `left` 1–4, `money ≤ 20000`, `points ≤ 20000`), at most 20 animals and eggs, ids unique and below `nextId`, places, items and trainee point to animals in the stable, nobody twice, at most 4 moves, at most 3 orders with one of kind 3, at most 12 offers, 40 pairs, 40 deliveries.
- The **note is never trusted**: on loading, `check` replays it with the real animals (the genetics too); a damaged or unprovable one becomes null and is searched again. Pairs with ids that no longer exist are dropped.
- **`born`** says who hatched in the run and the longest chain, also of animals that were sold or forgot a move. Older or damaged saves get it from the animals still there or delivered; it never makes a save invalid.
- `fitsData`: a line or move that a newer file no longer has → only `end` is allowed, and the page says why.
- Settle once: `meta.settled === seed` → null. Then for a daily run `finishDaily` → `award` (only if `closed`), diary activity, meta. A crash in between never pays twice. `seal` checks and writes `settled` the same way, because it can come twice.
- `moved`: hatched animals go to `CollectionService.register(dex, { shiny, source: 'hatchery' })`. They are no catches: no diary report `catch`, and the week pass task "Catch {0} Pokémon" does not count them. It also writes the longest chain to the meta when an animal hatches.
- **From E2-4a of the Safari:** if the day record is lost or damaged while the run of that day is still in its slot, `ModesStore.rebookDaily(mode, day)` books it again before `finishDaily`; otherwise the run would never be paid.
## 6. Rewards
- Daily run only, and only when it was closed with `finish`: 0 without a delivery, else 40 + 10 per star + 10 for the big order, at most 80. Free runs pay nothing. No milestones.
- The shared `<pv-payout-line>` of E-0 says when the limit applies; no own sentence. Four modes can owe 310 coins, so the start page says before the run `Up to {0} coins today` (key of the Poker contract). Taler never become coins; the result page says so.
- Shop list: `Hatchery: 40 to 80 coins a day` → „Brutstätte: 40 bis 80 Münzen am Tag“, and a row in the sources table of `docs/economy.md`.
- `ACTIVITIES` gets `'hatchery'`, reported when a run with a delivery is closed. `TASK_VIEWS` and the diary need its label; the drawn week tasks (`OTHER_TASKS`) stay unchanged, or running weeks would change.
- Achievements (E4-4b): `hatchery-chain` "First Breeding Chain" / „Erste Zuchtkette“ (in one run, reach a chain of 3) · `hatchery-chain-4` "Long Breeding Chain" / „Lange Zuchtkette“ (a chain of 4) · `hatchery-big` "Perfect Handover" / „Perfekte Übergabe“ (big order with a value of 31, or delivered before any tip was used).
## 7. Page `/hatchery`
"Hatchery" → „Brutstätte“, icon `egg`, group `adventure`. One screen, three parts: **Stable**, **Nest**, **Orders**.

| Screen | 320 × 640, one column | Landscape (`short`) and from `md` |
|---|---|---|
| Start | daily card, `Resume`, new run with reputation and heir, family tree, rules in 4 pictures | two columns |
| Pick | big order on top, 10 animals as a list, sticky bar "4 of 6", state of the big order, clients, Suggest and Start | order left, list right |
| Week report | eggs, hatching, learnt, new client; one `pvModal`, one button | the same |
| Animal sheet | `pvModal`: sex, nature, sentence or values, moves with chain length, parents as a nested list, actions | the same |
| Closing, result, family tree | deliveries, heir as radio group, points, stars, coins; tree as a grid `minmax(88px, 1fr)` | two columns |

**Budget of the week at 320 × 640.** The room is 473 px (Safari contract, section 7). Fixed: values line 24 + tabs 44 + sticky bar (Tip, `End week`) 52 + gaps 24 = 144; **329 px** are left, and only this part scrolls.
| Nest tab, top to bottom | 2 places | 3 places |
|---|---|---|
| open orders, one line of 22 each: line, move, due week, sign of the state | 66 | 66 |
| places | cards 136 wide, 150 high | rows of 52: 156 |
| pair sentence (2.2) | 36 | with the preview in one line per pair: 72 |
| egg preview: "Pikachu · Wish · 1 week · female or male" | 36 | – |
| **sum with gaps of 24, visible without scrolling** | **312** | **318** |
- Below, by scrolling: training row 52, eggs with the weeks left 44 each. **Card, 150 high:** padding 16, sprite 48 with sex sign **and** word beside it, name on its own line 20, item button 44 over the full width, gaps 10. Row with three places: sprite 40, name and sex, item as an icon button 44 with a spoken name.
- **Tap on a place** opens the stable list as a `pvModal` sheet: first who fits the other place, wanted moves first; "Show all" also lists the rest with the reason why not; "Leave empty" on top. Choosing returns to the nest with the focus on the next empty place. So the decision never needs another tab.
- **Landscape 568 × 320:** 185 px: values line 24, left the places as rows (2 × 52) and the pair sentence, right the scrolling list above the bar with Tip and `End week` (44). Each side scrolls alone; the bar never does.
- **Stable tab:** rows of 64 px: sprite 48 px, name, sex, nature, moves: **one + "+3" below 360 px**, two from there on, wanted first. Filter chips "Fits place 1", "Fits place 2", "For {0}". Tap opens a small menu: Place 1, Place 2, Train, Details. No dragging anywhere.
- **Order card:** client (`pv-face`, 12 own looks without names), wanted line, moves, wishes, "until week 7", points, and the state with a check, a dice or a cross sign, never colour alone. If an animal fits: `Deliver · 190`. In state *none*: `Send away` (not for the big order).
- Moves that open orders want come first and carry a star and the word "wanted"; the rest of a training list is folded ("Show 9 more"). Longest list: 26.
- **Keyboard:** arrows and Enter as everywhere; `1` `2` `3` tab; `T` tip; `N` end week; Escape closes. Through `INPUT_HUB`, respecting the shortcut setting, no key repeat. **Gamepad:** D-pad and A, B back, LB/RB (`held` bits 4 and 5, on the edge) change the tab, X tip, Y details.
- **Focus:** after placing it goes to the next empty place, then to `End week`; after the report to the heading of the first changed part; after a delivery to the new order.
- **Reduced motion:** the egg does not wobble and nothing flies; 120 ms fade. Sounds: `select` placing, `item` egg, `catch` hatching, `levelup` delivery, `error` no fit. Cries on hatching follow `cry:muted`. All of it is also in the text.
- **Screen reader:** one polite live region, one full sentence per press; tabs with `role="tab"`; the pair sentence is linked with `aria-describedby`.
- **Texts:** `Nature`, `Moves`, `Female`, `Male`, `Genderless`, `Buy`, `Sell` already exist; new ones:

| Key | German |
|---|---|
| `Nest`, `Stable`, `Orders`, `Big order`, `End week`, `Tip`, `Send away`, `Leave empty` · `Week {0} of {1}`, `{0} Taler`, `Clients at the start: {0} of 2` | `Pension`, `Stall`, `Aufträge`, `Schlussauftrag`, `Woche beenden`, `Tipp`, `Wegschicken`, `Leer lassen` · `Woche {0} von {1}`, `{0} Taler`, `Kunden zum Start: {0} von 2` |
| `Certain, by week {0} at the latest` · `Only with luck or a clever plan` · `Not possible with this stable` | `Sicher zu schaffen, spätestens in Woche {0}` · `Nur mit Glück oder einem schlauen Plan` · `Mit diesem Stall nicht mehr zu schaffen` |
| `They fit: both are in the group {0}.` · `They share no egg group: {0} / {1}.` | `Passt: Beide gehören zur Eigruppe {0}.` · `Passt nicht: keine gemeinsame Eigruppe ({0} / {1}).` |
| `{0} has no sex and only fits Ditto.` / `Both are female.` / `Both are male.` | `{0} hat kein Geschlecht und passt nur zu Ditto.` / `Passt nicht: Beide sind weiblich.` / `Passt nicht: Beide sind männlich.` |
| `The next egg of this pair will be female.` / `… male.` · `If you do this, the order for {0} is no longer certain.` | `Das nächste Ei dieses Paares wird weiblich.` / `… männlich.` · `Dann ist der Auftrag „{0}“ nicht mehr sicher zu schaffen.` ({0} = wanted line) |
| `{0} can pass on {1} to the child.` · `The Everstone makes sure: the child will be {0}.` | `{0} kann {1} an das Kind weitergeben.` · `Mit dem Ewigstein sicher: Das Kind hat das Wesen {0}.` |
| `Tip: {0} is ready. Deliver it!` · `Tip: put {0} and {1} together. {2} will hatch, and that is ordered.` · `… Their child brings {2} into the family.` | `Tipp: {0} ist fertig. Liefere es ab!` · `Tipp: Setz {0} und {1} zusammen. Daraus schlüpft {2}, das ist bestellt.` · `… Ihr Kind bringt {2} in die Familie.` |
| `Tip: let {0} learn {1}.` · `Tip: give {0} the Everstone, so the child gets its nature.` · `You don't have to do anything this week. Try something out!` | `Tipp: Lass {0} die Attacke {1} lernen.` · `Tipp: Gib {0} den Ewigstein, damit das Kind sein Wesen bekommt.` · `Diese Woche musst du nichts tun. Probier etwas aus!` |
| `No order is certain right now. Try a pair you like!` · `With {0} a new client would come.` · `Knows {0}. {1} could inherit it.` | `Gerade ist kein Auftrag sicher. Probier ein Paar aus, das dir gefällt!` · `Mit {0} käme ein neuer Kunde.` · `Kennt {0}. {1} könnte die Attacke erben.` |
| `The stable is full. Sell or deliver a Pokémon first.` · `No new client this week.` · `Our rules are simpler than in the games.` | `Der Stall ist voll. Verkaufe erst ein Pokémon oder liefere eins ab.` · `Diese Woche kam niemand Neues.` · `Unsere Regeln sind einfacher als in den Spielen.` |
| `Give up the Daily Hatchery? Your points stay as its result, but you get no coins.` · `Give up this run? Its points won't count for your reputation.` · `Your open run in week {0} ends then.` | `Tages-Brutstätte aufgeben? Deine Punkte bleiben als Ergebnis stehen, aber du bekommst keine Münzen.` · `Diesen Lauf aufgeben? Seine Punkte zählen dann nicht für deinen Ruf.` · `Dein offener Lauf in Woche {0} endet dann.` |
| `Everstone`, `Power Bracer`, `Incubator`, `Third place`, `Judge`, `Heir`, `Family tree`, `Reputation` | `Ewigstein`, `Machtreif`, `Brutkasten`, `Dritter Platz`, `Richter`, `Erbe`, `Ahnentafel`, `Ruf` |
## 8. Data
`public/data/breeding.json`: `{ v: 1, moves: [[id, slug], …], ids: [dex, …], egg: [[index, …], …], level: [[index, …], …] }`. Prototype: **43.5 kB, 16.5 kB gzip** (plan: about 16), 442 moves, 418 lines, 3,576 egg and 5,096 level entries.
- **Generator** `tools/gen-breeding.mjs`, local paths optional in this order: `pokemon_moves`, `pokemon_move_methods`, `version_groups`, `moves` (.csv); it also reads `public/data/traits.json`. All four files lie in `scratchpad/csv`.
- **Games:** x-y, omega-ruby-alpha-sapphire, sun-moon, ultra-sun-ultra-moon, sword-shield with both add-ons, brilliant-diamond-shining-pearl, scarlet-violet with both add-ons; the union of all. These are the games of `gen-rift-data.mjs` plus the add-ons. Only the newest game would give 5.3 egg moves per line and 95 instead of 250 chains. Let's Go, Legends and Champions have other rules.
- `egg` = egg moves of the line **and its earlier stages**, without what the line learns by level. `level` = level-up moves of the line itself that are an egg move of any line. Ids stay stable in saves; positions in the file are never saved.
- **Loading:** only on this page, with `traits.json`; German names through `SpeciesNamesService`. Not in `PRECACHE_DATA`; the service worker keeps it after the first visit (`staleWhileRevalidate`). Then everything works offline except pictures and cries never seen; without a picture the name and a silhouette sign stay. Not loadable: state `offline`, no day is used up.
## 9. Steps
One commit each; the lead updates the table in `docs/handoff.md` (E4-2, E4-3 and E4-4 are now two steps each).
| Step | Files | Done when | Tests |
|---|---|---|---|
| **E4-1a** v3.10.0 | `tools/gen-breeding.mjs`, `public/data/breeding.json`, `C/api/breeding-data.ts`, `G/types.ts`, `G/values.ts` | two runs identical; ≤ 18 kB gzip; numbers of section 1 ± 3 %; start bundle unchanged | parser refuses 10 damaged files; every move has a German name; every line is in the traits, not in `no-eggs`; Pikachu has `wish`; six hints, ties |
| **E4-1b** | `G/compat.ts`, `G/inherit.ts` | tables green; same seed and egg number = same egg | the tables below; 100,000 eggs: female share per rate ± 0.5 points, each nature 4 ± 0.3 %, a value comes from the parents in 50 ± 1 %; siblings alternate over 50 eggs |
| **E4-2a** | `G/order, check, solver, timetable`; `check` is written **first** | `check` imports neither solver nor timetable; 200 start stables: every plan of the search is accepted, every damaged one refused | 17 kinds of wrong notes, each with its `why`: pair does not fit, mother and father swapped, wrong line, child without the wanted move, move not trainable, unknown move id, nature without the Everstone, last step missing, claimed animal does not meet the order / is gone, parent not born yet, luck needed for a sex, trainee in the nest, stable full, too late, order twice, unknown order; search against brute force on 50 stables with 4 animals |
| **E4-2b** | `G/note, week, draw, reduce, state, score, meta`, `src/testing/hatchery-bot.ts`, `G/sim.spec.ts` | **200 seeds free and 200 daily, normal and worst luck: every order of the note bot is delivered, 0 missed**; ≤ 20 s in CI; the work limits of section 10; saving and loading after every action changes nothing (200 seeds) | cases below; `forecast` keeps its word over 2,000 weeks of the direct and the random bot; expert with three places and `forecast`: 1,000 seeds, 0 missed (run by hand, 200 in CI); 15 damaged states and a damaged note; section 10 |
| **E4-3a** | `F/hatchery.service`, `hatchery`, `start`, `pick`, `nest`, `stable`, `orders`, `week-report`; route, **not linked** | a free run from week 1 to 12 with the tip; the budget of section 7 measured at 320 × 640 and 568 × 320; no horizontal scrolling | page spec: focus, sentences of 2.2, each of the five questions of 2.13, sheet of a place, second tab; screenshot at 320 px with „Fähigkeitstausch“, „Giftstachelregen“ and „Initiativetausch“ |
| **E4-3b** public | `F/animal-sheet`, `result`, closing day, keyboard, pad, all texts, `app-pages.ts`, `page-details.ts`, `mode-cards.ts`, `mode-status.ts` (`hatcheryResume`), lists in `ui-shots`, `e2e-axe`, `i18n-scan`, `e2e-flows`, `docs/features/hatchery.md`, `docs/storage.md` | `settle` writes points, runs, best, chain, `big` and `bigClean` **from here on**, so nothing earned is lost; the heir is not offered yet; the run in `e2e-flows`, also with keyboard only and with a pad mock; targets ≥ 44 px; axe without a finding in both languages; reload in the week report shows the same egg; offline after one visit; the length of 5 real runs is noted | settle once, given-up free run, collection |
| **E4-4a** | daily run, `events.ts`, `week-pass.ts`, `diary.ts`, `mode-status.ts` (`hatcheryDaily`), `shop.html`, `docs/economy.md` | 80 coins at 3 stars with the big order, once; 130 coins already paid → 20 and the line of E-0; old journals load | **daily given up in week 2 after one delivery pays 0**, the same for `seal`; midnight, crash between two writes |
| **E4-4b** release | reputation, heir, `F/lineage`, achievements, `profile.ts`, `profile.service.ts` | points earned since E4-3b open the gifts at once; no heir and no gift in the daily run; old profiles load | heir `floor(31 × 4 / 5) = 24`, its chain numbers are 1; meta guard |

Only the lead edits routes, page registry, dictionaries, `profile.ts`, changelog and version; builders hand over lists. **Table for `fits` and `childMoves`** (checked against the prototype data):
| Mother ♀ | Other | Result |
|---|---|---|
| Charmander | Dratini ♂ with Dragon Dance | Charmander with Dragon Dance |
| Pikachu | Togetic ♂ with Wish | Pikachu with Wish |
| Eevee | Togetic ♂ with Wish | no common group |
| Eevee | Pikachu ♂ with Wish (child of the Pikachu row) | Eevee with Wish, chain length 3 |
| Squirtle | Meowth ♂ with Fake Out | no common group; goes over Seel ♀ → Seel ♂ → Squirtle |
| Ditto · Ditto; Pikachu ♀; Porygon `n` | Pikachu ♂ with Wish · Ditto; Pikachu ♀; any but Ditto | Pikachu with Wish, both sexes possible · never |
| Nidoran♀ | Nidoran♂ | always Nidoran♀; Nidoran♂ only from Nidoran♂ × Ditto |
| both parents know the move: numbers 1 (own line) and 2 (other line) | | child has 3 |

**Cases for `forecast` and `breaks`** (hand-made stable: Pikachu ♀ 1, Togetic ♂ 2 with Wish, Eevee ♀ 3; *a* and *b* computed with the prototype): *(a)* week 5, the last egg of 1 + 2 was female, order "Eevee with Wish" due week 9: 1 + 2 in the nest → certain; empty nest → question; due week 10 and empty nest → certain. *(b)* week 6, Pikachu ♂ 10 with Wish has hatched, orders "Eevee with Wish" due 9 and "Pikachu": giving 10 to the second order, or making it forget Wish → question for Eevee; selling Togetic → none; due 11 → neither asks. *(c)* a second pair that lays a promised sibling: its egg fills the step of the note, no question (by the rule of binding; not computed).
**Settled in E4-1a and E4-1b:**
- `fits` returns a code (`incomplete`, `dittos`, `sexless`, `females`, `males`, `groups`); `MISFITS` in `compat.ts` holds the sentences, because the page fills in names and groups. Groups are slugs, `TRAIT_LABELS.egg` has their words. **With a Ditto `groups` is empty:** the page (E4-3a) needs its own sentence for that pair.
- `Egg.from` holds dex numbers, so `bind` (E4-2b) must remember which two **animals** laid an egg, or two pairs of the same lines are mixed up.
- `childMoves` and `learnMove` take plain move ids (search, checker) and moves with a chain length (game). Training a known move changes nothing; the prototype moved it to the end of the list.
- **Paying (E4-4a):** use `ModesStore.payDaily` and `sealDaily`, not `finishDaily` and `award`, and do not record a run whose payout is `unsaved`; see "Settled in E3-4a" in `poker-contract.md`.
- `BREEDING_LOADER` takes the traits as its argument. If `breeding.json` and `traits.json` do not belong together, the data is refused: state `offline`.
- Compared with the prototype and with a second set of rules written from this contract: no difference in 1,000,000 random pairs and 360,000 eggs.
**Settled in E4-2a and E4-2b:**
- **Signatures:** `nextOrder`, `drawVisitors`, `visitorReason` and `advance` take the seed, because the state has none. `cheapest` returns `{ weeks, steps }`; `fill` takes `data`. `draw` is split into `draw`, `visitors` and `start`; `prices`, `stable`, `now` and `tip` are extra files. `check` has one more reason, `broken`, for a malformed note.
- **Loading (E4-3a):** after `parseHatcheryState`, and only if `fitsData`, call `restored(state, data)` once. It also searches again when a note is true but has lost plans. A sound save comes back as the same object. `reduce` itself only calls `proven`.
- **Children in the replay of `check` have negative numbers.** With the next free number, an unborn child could stand in for a parent that was just sold.
- **"None" always counts on the incubator**, also without the money for it, because a delivery or a sale can still bring it. So it stays "none" until an animal is bought. "Luck" can therefore mean: buy the incubator first.
- **Equal stables get equal orders** whoever was bought first: the wished nature is picked from the stable sorted by number.
- **`welcome` searches again after a new client came**, because handing over an animal can make room in a full stable. Empty client slots are tried again after a delivery, a purchase, the incubator and a dismissal.
- **Heir:** `startHatchery` leaves out an heir whose line the data no longer have, and drops a lost move. The meta keeps it. Not possible in the daily run; pressing the same one again takes it back.
- **Saves:** generations, chains and pairs are only accepted if they stay in range until the last week. Order numbers and missed orders stop at 999.
- **Nest and items:** one item per animal, a second one puts the first away. Placing an animal that already sits elsewhere swaps the seats and ends its training. An animal in the nest cannot be trained.
- **Ditto owned:** half of the second visitors have no sex, so that Ditto has partners.
- **Tips** have two kinds the page needs words for: `clear` (empty these places, or a promise breaks) and `ready` (end the week). They count only while the big order is open.
- **End:** a run that is given up counts for nothing except its longest chain. Orders still open at `finish` count as missed.
- **Tests:** `sim.spec.ts` holds the promises, `worth.spec.ts` the bands of section 10 and the promises to the expert; both run in `test:sim`. The expert plays 500 seeds in 12 weeks, because 200 have an error of 3 points and the share (76.9 %) is close to the end of its band. `node tools/hatchery-sim.mjs --runs 2000` measures everything and takes about 3 minutes.
- **Where a run is dull:** in the daily run the first delivery mostly comes in week 4, and in half of the runs the last week has nothing left but End week. No rule was changed for it.
- **Time limit:** 20 s in CI hold for `sim.spec.ts`; `worth.spec.ts` may take 40 s, because fewer runs would make the bands guesswork.
- **For E4-3a:** since the first delivery comes late in the daily run, the page must make the way there visible (what hatches next week, what an order still needs).
**Settled in E4-3a:**
- **Route `#/hatchery` is unlisted.** Finished free runs are already recorded once, because `seal` needs that before a new run may start; a run that was given up does not count its points. The result screen stays minimal until E4-3b.
- **2.13 has one more question:** finishing on the closing day while an order is ready to be delivered. Answers in the first 300 ms of a question are not taken, so a double tap cannot answer it.
- **Locks:** 300 ms after a press or a new dialog (`PAUSE_MS`), 700 ms after a new screen. Taps 300 to 500 ms apart count as two. If that is too quick for children, raise `PAUSE_MS`.
- **Week report:** names every lost order, a forgotten move and the reason why no egg came. Its text describes the button, so it is read out.
- **End of the run:** eggs that hatch too late are marked, and the needs of an order count only children that hatch in time.
- **Needs list:** a male or sexless animal counts as the mother only with Ditto, and only if it knows all wanted moves.
- **Landscape:** the bar stands beside the nest; with three places the pair sentences scroll inside the nest. At 568 × 320 only 2 px are left, so nothing more fits there.
- **Text at 200 %:** the page wraps and stacks, but the header of the app is wider than a phone (all pages, open).
- **Tools:** `tools/hatchery-states.mjs` (walk through a whole run) and `tools/hatchery-fit.mjs` (heights, widths, 200 % text). E4-3b adds both to the acceptance suite and the walk to `tools/e2e-axe.mjs`.
- **Not seen yet:** the six-week daily run on the page (no way in before E4-4a), offline, two tabs and refused saving in a real browser (specs only).

**Settled in E4-3b** (public since v3.10.0):
- **The result** is `F/end.ts` (`pv-hatchery-end`). It names the points of all runs "reputation" and promises nothing about gifts, heir, coins or the daily run.
- **Menu and sheet are two dialogs.** Everstone, Power Bracer, judge, forgetting a move and selling are in the sheet.
- **Gamepad:** Start ends the week; LB and RB go round in a circle; Y without an animal says why nothing happens. **Keys:** `T` and `N` also work while choosing the six. Hints show from 768 px, not with text at 200 %.
- **Closing day:** ready orders come first. After a delivery the focus goes to the next ready order, else to "Finish the run". On low screens the bar stands beside the list.
- **A followed training tip turns to the nest tab.** A focus target that is not on screen is dropped once the screen is drawn.
- **Collection and chain** are written again whenever a run is loaded, so a tab that died loses nobody.
- **If something could not be saved,** the result says so and tries again when the player comes back to the tab.
- **The week report does not come back after a reload;** the new week does, with the same eggs.
- **Length, five real runs with the tip:** 85 to 89 presses. An estimate, not measured with people: 4 to 6 minutes with the tip, 8 to 14 when playing yourself.
- **Tools:** `hatchery-states` (pointer), `-keys`, `-pad` and `-fit`; the walks run in `e2e-flows`. They shorten the two rests of the page to a tenth.
- **Not seen yet:** a real child, phone, gamepad or screen reader.

**Settled in E4-4a:**
- **One name everywhere:** `Daily Hatchery` → `Tages-Brutstätte`. Six weeks, six fixed Pokémon, no choosing, no heir.
- **Paying:** `payDaily` closes the day first and then writes the coins. A tab that dies exactly between the two writes loses the coins; it never pays twice.
- **Giving up and being replaced are the same:** the points stay as the result of the day, with 0 coins, no reputation and no diary entry.
- **A day is closed before its run is replaced** (`ModesStore.closeDaily`, rule `result` of the shared course, also in Dex Poker and the Safari). Before, a tab that died between the two writes left the day open for a second try. If the browser refuses the new run, the old one and its day come back.
- **Accepted:** a tab that dies after the day is closed and before the new run is saved keeps the old run in the slot. It can be played on without coins, which can raise the result of the day.
- **An older run promises coins only when they can come:** not when today's limit is reached (also in Dex Poker and the Safari), and not on a closing day on which nothing was or can be delivered.
- **The empty first weeks are explained:** in weeks 1 to 3 the page says that the first order often takes until week 4, but only while an egg is under way. Otherwise it says what to do now. An empty client place says why nobody comes. No rule was changed.
- **Diary:** a free run with a delivery counts too, as in Dex Poker. The week tasks stay the same.
- **Seen in the browser:** whole daily runs by pointer, keyboard and simulated gamepad at four sizes in both languages, two tabs, midnight during a run, refused saving, a start without internet.
- **Not seen yet:** a real child, phone, gamepad or screen reader.

**Settled in E4-4b:**
- **The chain number counts changes of line, not different species:** it also grows on the way back into a line it has left. So the second achievement is called "Long Breeding Chain" and not "Four Families", and both texts speak of a chain of 3 or 4.
- **"Perfect Handover"** wants 31 in the one value the client wishes for, or no tip at all. A tip on the closing day counts too while the big order is open.
- **A lesson that is over leaves the note** (`withoutKnown`), also in older saves. Before, the tip could ask for a lesson the rules refuse and lose a certain big order; it happened in one of many thousand simulated runs.
- **Heir:** chosen only on the closing day of a free run, and only from what hatched in it. Delivering it takes the choice back and says so; giving up or replacing the run loses the choice, the old heir stays, and the question before says so. It stays the heir until another one is chosen, also when it is sold in a later run.
- **With a gamepad the D-pad only looks at the heirs, A chooses** (`data-pad-looks` in the shared `poker/pad.ts`), because the choice is lasting.
- **Points, heir, family tree and the mark of the run are one write.**
- **Family tree** at `/hatchery?tree=all`, tiles of at least 8.25 rem, because long names of moves do not fit into 88 px. Escape closes it.
- **No sharing** of a result, because the Safari has none either.
- **Gifts and heir hardly change the stars** (2,000 runs each, expert: third star 74 % without, 75 % with all gifts and an heir). They are for the fun of it.
- **Not seen yet:** a real child, phone, gamepad or screen reader.

## 10. What the simulation must show
Bots: **note** follows the note, delivers when nothing on the note is lost, uses a free nest only if `forecast` agrees. **Expert** also buys incubator, third place and Power Bracer. **Direct** sees only one step (a child without the tip); **direct+** also sends impossible clients away. **Random** places any fitting pair and picks 6 at random. Worst luck = the first egg of a pair always has the wrong sex. If a band breaks: first the stars, then the prices, then the length of `due`. Never the rules of 2.2, 2.3 and 2.8.

| Check (12 weeks / daily 6 weeks) | Now (sim) | Band |
|---|---|---|
| note bot, 2,000 seeds each: orders asked (with the big one) / missed | 18,317 / **0** · 8,598 / **0** | missed = 0 |
| worst luck, 1,000 seeds each · expert, 1,000 seeds each | 9,017 and 3,821 / **0** · 11,895 and 4,791 / **0** | missed = 0. An expert that ignores `forecast` misses 2 · 0 |
| big order: note, expert / direct / random | 100 % / 4 % (daily 6 %) / 0 % | 100 / 2–20 / < 2 % |
| points, median: note, expert, direct, direct+, random | 1730, 2215, 1245, 1380, 300 · 965, 1065, 535, 570, 225 | order must hold, expert ≥ note + 7 % |
| stars 1 / 2 / 3 in %: note; expert; direct | 100/96/13 · 100/100/42; 100/100/73 · 100/100/64; 78/30/1 · 76/23/2 | 3rd star note 10–45, expert 55–80; 1st star direct 65–90 |
| normal orders per run (kinds 0 / 1 / 2), note | 3.6 / 4.1 / 0.5 · 2.6 / 0.7 / 0 | at least 7 · 3 |
| **visitors**, mean points: none → bought for the stated reason → bought blindly | note 1748 → 1758 → 1752 · 951 → 989 → 991; expert (after its upgrades) 2238 → 2254 · 1054 → 1048 | none lowers the mean by more than 2 % |
| **work per week change**, counted: searches, median / 99 % / most; settled facts in one search | 11 / 407 / 1,098; with visitors 11 / 1,596 / 2,033; at most 83 facts | ≤ 2,100 searches, ≤ 128 facts |
| empty client slot in week 1 · most animals and eggs at once | 0 % in both runs · note 15, expert 17, with visitors 20 | **0 %** · ≤ 20 |

**Work limit.** `nextOrder` and `drawVisitors` stop before the next move once `MAX_SEARCHES = 2000` are used in this week change: then no new client comes, or the visitor has no reason. The old note stays as it is; `renew` has no limit because it needs at most 24 searches. With the limit at 100 the note bot still misses nothing (300 seeds, sim), only fewer clients come. Tests count work; milliseconds are only reported (Node: median 0.5, 99 % 8, with visitors 24; longest 50 to 400 while other programs ran).
## 11. Open risks
1. **Fun and length are not tested with people.** The target is 60 to 75 seconds per week, 12 to 15 minutes per run; that is an estimate. Five runs in E4-3b took 85 to 89 presses, so somebody who follows the tip is probably done in about 5 minutes. The heights are checked by `tools/hatchery-fit.mjs`.
2. **Two stars are easy with the tip** (96 %); that is meant for children. **Orders of kind 2 are rare** (0.5 per run) and pay the same as kind 1 for twice the work; the formula is the plan's. In the daily run a client slot stays empty in 27 to 38 % of weeks 4 and 5.
3. **Taler pile up:** about 1,800 are left at the end for the note bot, 1,600 for the expert. Judge, selling, reputation, heir and Power Bracer are only roughly simulated or not at all.
4. **Slow phones:** run the search after the report is painted. If visitors take too long, lower the 6 draws or `MAX_SEARCHES`, never the note.
5. The search is not complete: "Only with luck or a clever plan" may hide an order that a better plan would make certain. That is why the text says so.
6. Real breeding differs by game (sex ratio, value inheritance, fathers only). Ours is simpler, and the page says so. The alternating siblings are our own invention. The union over seven games means that a child may not find a move in the newest game.
## 12. Problems of the review and what was decided
| # | Problem | Decision |
|---|---|---|
| 1 | checker proves only the timetable | accepted: `check` replays the genetics and judges every plan; 0 of 200 real plans refused, 17 kinds of damage refused |
| 2 | start with fewer than two clients | accepted: part of the start (2.10); in a free run Start waits for a choice with two clients. Owned animals go to the back, not out |
| 3, 8 | price of the tip · steps too big | both accepted: tips are free · E4-2a/b, 3a/b, 4a/b |
| 4 | "only with luck" for the impossible | accepted: three states, sending away. The review's search added the weeks of both parents and so called some possible orders impossible; the bound uses the larger one (49 %, not 53 %) |
| 5 | third place breaks the promise | accepted, stricter: every outcome instead of "worst luck", the same function as End week; binding the egg removes the traced cause |
| 6, 7 | giving up pays coins · own sentence for the limit | both accepted: 0 coins, a free run counts for nothing · shared line; shop and economy rows added |
| 9 | no height budget, three tabs for one decision | accepted: budget, orders above the places, sheet per place |
| 10 | visitors make it worse | accepted: first visitor with a purpose. Price 80 and the weekly rhythm stay: buying no longer lowers the mean, not even blindly |
| 11, 14 | other actions break a proof too · wall-clock limit in a test | both accepted: one rule in 2.13 · work is counted |
| 12, 13 | chain length unclear · German sentences, missing tips | both accepted: larger number, the heir starts again at 1 · "luck" reworded, see risk 5 |
| 15, 16 | wrong demands on E-0 · two move names too wide | both accepted: values of `CourseRules` in the head · one name below 360 px |
| – | own finding: stars were set for a weaker bot | delivering at once and binding eggs give more points, so the stars moved from 600 / 1200 / 1800 to 900 / 1400 / 2000 (daily 400 / 650 / 1000) |
