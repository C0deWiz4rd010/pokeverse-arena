# E3 Dex Poker (`poker`): contract, revision 2
Checked on 2026-12-25 against the working tree (v3.7.5) and `public/data`. Numbers marked **(sim)** come from a plain Node prototype of exactly these rules with the real `traits.json`: `scratchpad/modes/e3r/lib.mjs` (rules, streams as in section 4), `run.mjs` (runs, players), `tune.mjs`, `a.mjs`, `charm2.mjs`, `boss.mjs`, `stats.mjs`, `stakes2.mjs`, `unlock3.mjs` (tables). Only the optimizer and the table "First 8 cards" come from the older `p-*.mjs`. Port it, do not copy it.
- **In one sentence:** every Pokémon is a card, shared colors, types, shapes and egg groups are the combos, and you build a deck over 15 rounds that beats ever higher targets.
- **The decision every 20 seconds:** *play this hand now, or pay a Mark to look for a better one?* It is not obvious: whoever never swaps wins 4 to 13 % of runs, whoever always swaps 27 to 40 %, whoever weighs it 45 to 56 % (sim). A swap costs a Mark for the shop, the swapped cards leave the pile, and **two** combos count, so the biggest group is often not the best hand. A child sees it as "four blue ones, do I dare to look for the fifth?".
- **The second decision, 14 times a run:** the shop. Seven Marks (a normal round) buy a charm *or* a card, an evolution and a release. Evolving gives chips but can break a combo (131 of 484 evolutions change the color).
- **Needed from E-0** (`safari-contract.md`, not designed here): `streamRng(seed, stream, round)` · `createRunCourse` with `free: true`, one slot and two-tab handling; a finished run is settled before anything replaces it in the slot, and `refresh()` keeps a finished run on screen when the stored one is missing or unreadable · `run()?.day` tells the page whether the open run is a daily one · one label per slug (`TRAIT_LABELS`), not only finished words per species · `englishName` · `<pv-payout-line>`. E3-1 to E3-2b need only `streamRng`.
- **Paths:** **G** = `src/app/game/modes/poker/`, **F** = `src/app/features/poker/`, **C** = `src/app/core/`.
## 1. What the code and the data say
| Finding | Where |
|---|---|
| `poker` is a mode id and a documented key. The store has the slots `run`, `meta`, `daily`; no key has a migration | `game/modes/mode-ids.ts`, `C/modes/modes.store.ts`, `docs/storage.md` |
| `Session.rng` is one shared state: one more swap would shift every later shop. So Poker uses derived streams and never reads it | `game/run/session.ts` |
| `Trait` has everything: 10 colors, 18 types (1 or 2 each), 14 shapes, 15 egg groups (1 or 2), `chain`, `evolvesFrom`, height (dm), weight (hg), `stats` | `C/api/trait-index.ts` |
| `traits.json` is precached. `species-names-de.json` is **not**: it is kept after the first use | `public/sw.js` `PRECACHE_DATA` |
| 151 species are in `no-eggs`, which never counts as a combo; Ditto is alone in its group. Sum of stats 175 to 720, median 450; 514 species have ≤ 450. 485 are below 1 m, 284 below 10 kg. 457 can evolve, 19 into several (Eevee into 8); 3 evolutions bring no chips | computed |
| `spriteUrl(id)` is the 96 px sprite; the worker keeps it. The artwork would be far too heavy for 60 cards a run | `C/utils/dex.ts` |
| `driveControls` moves the focus in one line only (down = right), so a 4 × 2 hand needs its own step | `features/rpg/ui/pad-navigation.ts` |
| `InputHub` leaves Enter and Space to a focused button; `PadState.held` has every button as a bit | `C/input/` |
| `ACTIVITIES` has no `poker`, and `journal.spec.ts` (line 184) uses `'poker'` as its example of an **unknown** activity: change that word to `'chess'` when adding it | `game/progress/events.ts` |
| Coins: Daybook 60 + Safari 70 + Poker 100 = 230, above the shared 150. The message is needed | `game/modes/rewards.ts` |

**Corrections to the plan**, all because of the simulation:
- Targets 900 … 7500 → 700 … 8700 (2.6): with the rules below the old ones give 73 to 95 % wins, and almost nobody loses between rounds 4 and 14.
- Unused **swaps** pay 1 Mark like unused hands: without that, always swapping was as good as thinking.
- "Only cards under 1 m" → tall cards give a quarter fewer chips. With 0 chips, the two bosses that cut chips ended about 90 % of all lost runs in the first version (266 of 290).
- "10,000 in one hand" → 5,000: the best hand in 2,400 simulated runs had 6,778 points; 5,000 happens in 4 to 5 % of runs.
- Charm percentages **add up** instead of multiplying: no runaway pairs, and one number to show.
- "Win with a pure type deck" stays, strictly (every card shares the type). It happens by itself in 1 % of wins: a real goal.
- Decks and charms open by **rounds won**, not by wins: a child who never wins (the child bot wins 0 %) still gets something new.
- Daily run "same deck and shop" → same deck, bosses, first shuffles and order of charms. Cards on offer follow your own deck, otherwise "fits your deck" would mean nothing.
- The sort buttons for color and type are gone: the group bar does their job with one press. Cards are 84 × 104 px at 375 px (plan: 80 × 110), because table, preview and buttons must fit without scrolling.
## 2. Rules
All values are integers, percentages too. `idiv` = `Math.floor(a / b)` for positive numbers. "Slot" = position of a card in the deck array, so two equal species stay two cards.
- **2.1 Card.** `chips = idiv(sum of stats, 10)`. Features: `color`, `type`, `shape`, `egg` in this order. A card with two types or egg groups belongs to both groups.
- **2.2 Round.** Shuffle the deck, draw 8. You have **4 hands** and **3 swaps**. *Play* 1 to 5 cards or *swap* 1 to 3 cards; the gaps are filled in place from the pile. If the pile is empty, all used cards (also those just played) are shuffled into a new one. The round is won at once when the points reach the target, and lost when no hand is left. Swaps alone never end a round.
### 2.3 Points of a hand
1. Per feature: the size `n` of its biggest group (tie: the word that comes first in `WORDS`, section 3). With Soothe Bell see 2.5. In **rounds 1 to 3 only color and type count**; from round 4 all four.
2. Bonus in percent for size 3 / 4 / 5 (below 3: 0; `n` is at most 5): **color 60 / 150 / 400 · type 50 / 150 / 350 · shape 40 / 120 / 300 · egg group 20 / 80 / 200**.
3. Charms change each bonus: `idiv(bonus × factor, 100)`. Then `combo` = the **two highest bonuses of different features**. Equal bonuses: order of the features.
4. `chips` = sum of the card chips after charms and boss rule. `luck` = sum of all charm percentages.
5. `points = idiv(chips × (100 + combo) × (100 + luck), 10000)`. The highest hand any five charms allow is below 15,300 points, the product below 2 × 10^8. Example (rounds 4+): five cards with 32 chips each, 4 blue, 3 Water: 160 × (100 + 150 + 50) × 100 / 10000 = **480**.
### 2.4 Marks and shop
Start with 4 Marks. A won round pays 3, +1 per unused hand, +1 per unused swap, +3 after a boss. Marks never become coins. After rounds 1 to 14 the shop opens, once per round:
| What | Price | Rule |
|---|---|---|
| 3 cards | ≤ 40 chips: 2 · ≤ 48: 3 · ≤ 55: 4 · more: 6 | joins the deck. Deck at most 40 cards |
| 2 charms | common 4, uncommon 6, rare 8 | at most 5. With 5, you choose one to replace |
| Evolve one card | 3 | once per shop; the player picks the branch; the chips and all groups are those of the new species |
| Release 2 cards | 2 (1 card costs the same) | once per shop; at least 20 cards must stay |
| New offers | 2, then 3, 4 … in this shop | new cards and charms; evolve and release stay used |
| Sell a charm | pays `idiv(price, 2)` | any time in the shop; also what a replaced charm pays |
- **Offers.** `focus` = the most frequent word per feature in the deck now (tie: order of `WORDS`). Pool for stage `s` = 0 to 4 of the round just won: sum of stats from `250 + 20 s` up to 450 / 480 / 520 / 560 / no limit; legendary and mythical only from `s = 3`. Card 1 matches at least **two** focus words, card 2 the focus color or type, card 3 is free. Remove species already offered before each pick; an empty list falls back to the whole pool. The page says it: "fits your deck", "fits a little", "surprise".
- Charms: `charmOrder` draws **all** open charms one after the other without putting back (list = the open charms in the order of 2.5; weight common 3, uncommon 2, rare 1; `x = int(1, sum)`, the first whose running sum is ≥ `x`). The shop offers the first two you do not own.

**2.5 The 24 charms.** Names are the official item names (PokéAPI CSV). *Gain* = change of the win rate in points when the run starts with this charm (E3-2b, 3,000 runs each, error ±1.0). For comparison: 4 / 6 / 8 extra Marks at the start bring +5.1 / +6.5 / +9.4. *Rule* = value for the test player (section 10).
| id | English → German | Kind | Effect | Gain | Rule |
|---|---|---|---|---|---|
| `float-stone` | Float Stone → Leichtstein | common | below 10 kg: +8 chips | +6.0 | c |
| `iron-ball` | Iron Ball → Eisenkugel | common | 100 kg or more: +15 chips | +1.9 | c |
| `eviolite` | Eviolite → Evolith | common | can still evolve: +6 chips | +6.4 | c |
| `muscle-band` | Muscle Band → Muskelband | common | every card +4 chips | +6.1 | c |
| `everstone` | Everstone → Ewigstein | common | species without family: +15 chips | +3.3 | c |
| `silk-scarf` | Silk Scarf → Seidenschal | common | only one type: +7 chips | +7.4 | c |
| `macho-brace` | Macho Brace → Machoschiene | common | evolved and fully grown: +10 chips | +3.0 | c |
| `prism-scale` | Prism Scale → Schönschuppe | uncommon | color bonus × 150 % | +11.6 | 20 / 8 |
| `expert-belt` | Expert Belt → Expertengurt | uncommon | type bonus × 150 % | +9.0 | 20 / 8 |
| `metal-powder` | Metal Powder → Metallstaub | uncommon | shape bonus × 175 % | +8.5 | 18 / 6 |
| `oval-stone` | Oval Stone → Ovaler Stein | uncommon | egg group bonus × 200 % | +9.9 | 16 / 6 |
| `scope-lens` | Scope Lens → Scope-Linse | uncommon | the third-best bonus counts too | +4.5 | 10 |
| `soothe-bell` | Soothe Bell → Sanftglocke | uncommon | two played cards of one family (`chain`; two equal species too): the biggest group of every feature counts +1 (from 2 cards, at most 5) | +4.4 | 10 |
| `binding-band` | Binding Band → Klammerband | uncommon | 5 cards, each in one of the counting groups: +15 % | +9.5 | 11 |
| `quick-claw` | Quick Claw → Flinkklaue | uncommon | first hand of a round +50 % | +12.6 | 15 |
| `focus-sash` | Focus Sash → Fokusgurt | uncommon | last hand of a round +80 % | +11.8 | 20 |
| `life-orb` | Life Orb → Leben-Orb | uncommon | +25 %, but one swap less | +10.6 | 11 |
| `metronome` | Metronome → Metronom | uncommon | same best feature as the hand before: +25 % per hand in a row, at most 75 | +9.2 | 11 |
| `kings-rock` | King's Rock → King-Stein | uncommon | a played card has 52 or more chips of its own: +30 % | +4.3 | 30 × min(1, such cards / 6) |
| `lucky-egg` | Lucky Egg → Glücks-Ei | rare | **+2 %** per round won with it | +9.9 | max(4, 1.5 × rounds left) |
| `amulet-coin` | Amulet Coin → Münzamulett | common | **+2 Marks** per won round | +11.4 | 12, from round 8: 2 |
| `leftovers` | Leftovers → Überreste | common | +2 swaps | +7.2 | 11 |
| `big-root` | Big Root → Großwurzel | common | a swap may change up to 5 cards | +6.7 | 7 |
| `exp-share` | Exp. Share → EP-Teiler | uncommon | evolving costs 1 Mark | +9.3 | 10, from round 8: 4 |
- `c` = 100 × share of matching cards × chips added / mean chips of the deck. "20 / 8" = the feature is / is not among the two most frequent focus features. No charm is above +13 and none is harmful. Lucky Egg and Amulet Coin were 3 % and 3 Marks: with the new targets that gave +17 and +15.
- Order: chips charms first, then the boss cut. Swaps: `max(0, 3 + charms)`, then the boss limit. `eggs` (rounds won while owning the Lucky Egg) is kept when it is sold. "The hand before" (Metronome, Echo) means the same round: `prev` and `streak` start empty in every round; after a hand `streak` = +1 with the same best feature, 1 with another one, and null / 0 without a combo. Metronome pays 25 × `streak` before the hand.
- **2.6 Targets** of rounds 1 to 15 (**bold** = boss): 700, 900, **1000**, 1700, 2200, **2900**, 4700, 6000, **6300**, 8000, 8000, **8000**, 8700, 8700, **8700**. The first five stay easy on purpose; from round 8 on every stage has a round that hurts.

**2.7 Bosses** (B). `streamRng(seed,'bosses',0)`: first `pick` of the last boss from the pool L **without the bosses barred for this deck** (`dusk`: no `fog`, `ember`: no `mirrors`; only as last boss), then of the first from E without it, then `shuffle` of the rest and the first three for rounds 6, 9, 12. **All five are shown from the start of the run**, so you can build against the last one. *Lost* = share of runs lost in round 15 with this boss (sim, 600 runs per deck).
| id | Name → German | Rule | Short text on the table | Pool | Lost |
|---|---|---|---|---|---|
| `fog` | Fog → Nebel | colors do not count | Colors don't count → Farben zählen nicht | L | 20 % |
| `jumble` | Mixed Types → Typen-Wirrwarr | types do not count | Types don't count → Typen zählen nicht | L | 16 % |
| `mirrors` | Hall of Mirrors → Spiegelkabinett | shape and egg group do not count | Only color and type count → Nur Farbe und Typ zählen | L | 21 % |
| `ceiling` | Low Ceiling → Niedrige Decke | 1 m or taller: `idiv(chips × 3, 4)` | 1 m and taller: −25 % chips → Ab 1 m Größe: −25 % Chips | E L | 8 % |
| `nest` | Back to the Nest → Zurück ins Nest | evolved Pokémon (`evolvesFrom` set): `idiv(chips × 3, 4)` | Evolved: −25 % chips → Entwickelte: −25 % Chips | L | 17 % |
| `short` | Short Day → Kurzer Tag | 3 hands instead of 4 | Only 3 hands → Nur 3 Hände | E L | 33 % |
| `echo` | Echo → Echo | same best feature as the hand before: `idiv(combo, 2)` | Last {0}: now half → Zuletzt {0}: jetzt halb | L | 25 % |
| `tunnel` | Tunnel Vision → Tunnelblick | the second and third bonus count half (`idiv`) | Best bonus full, others half → Bester Bonus ganz, Rest halb | L | 18 % |
| `sticky` | Sticky Fingers → Klebrige Finger | at most 1 swap | At most 1 swap → Höchstens 1 Tausch | E | – |
| `sleepy` | Sleepy Charm → Müder Glücksbringer | your oldest charm does nothing | Asleep: {0} → Eingeschlafen: {0} | – | – |
- Every allowed pair of deck and last boss is won in 37 to 64 % of runs (E3-2b): lowest Ember + Short Day and Sky + Echo, highest Grove + Mixed Types and Grove + Low Ceiling. The barred pairs would be 16 % (Dusk + Fog) and 24 % (Ember + Mirrors).

**2.8 Starter decks** (32 species, each ≤ 450, at most 2 of a family, no legendaries). The ids are fixed in `decks.ts`. *Open* = rounds won in all runs together. *Win %* = sensible player with all 24 charms / with the charms that are open when the deck opens (E3-2b, n = 3,000, ±0.9).
| id | Name → German | Open | Theme | Win % | Species |
|---|---|---|---|---|---|
| `meadow` | Meadow → Wiese | 0 | brown, Normal, quadruped, Field | 53.0 / 50.1 | 12, 20, 64, 72, 105, 118, 133, 155, 161, 162, 209, 263, 287, 307, 311, 315, 355, 361, 399, 415, 506, 519, 599, 622, 661, 667, 679, 728, 734, 739, 854, 928 |
| `tide` | Tide → Flut | 0 | blue, Water, upright, Field | 47.6 / 53.5 | 4, 7, 8, 35, 43, 60, 61, 92, 102, 200, 287, 307, 331, 363, 364, 434, 524, 529, 535, 610, 613, 659, 667, 694, 728, 729, 731, 739, 742, 782, 835, 909 |
| `ember` | Ember → Glut | 10 | red, Fire, quadruped, Field | 50.5 / 52.4 | 21, 37, 51, 58, 77, 100, 109, 140, 163, 302, 304, 322, 325, 328, 339, 374, 387, 446, 479, 498, 511, 554, 627, 633, 653, 690, 725, 726, 850, 909, 926, 950 |
| `grove` | Grove → Hain | 25 | green, Grass, upright, Field | 56.5 / 57.6 | 1, 2, 50, 53, 77, 104, 113, 138, 175, 179, 188, 195, 200, 216, 255, 278, 304, 361, 425, 433, 495, 496, 509, 574, 653, 810, 811, 816, 856, 885, 907, 951 |
| `sky` | Sky → Himmel | 45 | brown, Normal, wings, Field | 45.6 / 46.5 | 16, 17, 21, 22, 35, 53, 66, 83, 95, 161, 163, 202, 302, 341, 349, 353, 363, 393, 396, 397, 412, 451, 570, 622, 650, 659, 702, 722, 813, 854, 926, 935 |
| `dusk` | Dusk → Abenddämmerung | 70 | purple, Poison, upright, Amorphous | 51.3 / 51.3 | 23, 24, 50, 64, 88, 92, 93, 105, 109, 118, 148, 158, 172, 202, 204, 231, 246, 265, 296, 312, 316, 331, 351, 355, 406, 422, 425, 434, 451, 572, 661, 714 |
- **Charms open** at the start: `float-stone, iron-ball, eviolite, muscle-band, everstone, silk-scarf, prism-scale, expert-belt, quick-claw, focus-sash, amulet-coin, leftovers, big-root, exp-share`. Then one each at 5 `metal-powder`, 15 `macho-brace`, 20 `kings-rock`, 30 `oval-stone`, 35 `life-orb`, 40 `soothe-bell`, 50 `metronome`, 55 `binding-band`, 60 `scope-lens`, 65 `lucky-egg` rounds won. Unlocks add variety, not power (table above); Life Orb comes later because its drawback needs explaining.
- **2.9 Stakes** 1 to 8 (free runs only). Each includes all lower ones; a win opens the next one for this deck. "+4 %" = `idiv(target × 104, 5000) × 50`, applied one after the other. In brackets: win rate of the sensible player / of an optimizer (sim). 1 none (52 / 81) · 2 start with 1 Mark instead of 4 (49 / 73) · 3 all targets +4 % (37 / 68) · 4 a boss pays 1 Mark instead of 3 (26 / 54) · 5 boss targets +4 % (20 / 50) · 6 uncommon and rare charms cost 1 more (13 / 40) · 7 targets from round 7 on +4 % (8 / 32) · 8 release costs 3 (3 / 14). Last targets at stake 7 and 8: 9,350, 9,350, 9,700.
- **2.10 Daily run.** Seed `poker:<day>`, stake 1, deck `DECK_IDS[floor(Date.parse(day) / 86400000) % 6]`, **all 24 charms**, whatever is unlocked. The same deck, bosses, first shuffle and **order of charms** for everybody; a charm you already own is skipped, so two players may see different ones. Card offers follow your own deck. No shared list of results, there is no server.
- **2.11 End.** Won round 15, a lost round, or *Give up* (asked first; counts as given up, pays nothing). Result = `cleared`, the rounds won (0 to 15). After the winning or the last hand of a round the hand is **not** filled up again.
**Settled in E3-1 and E3-2a1:**
- The column "Theme" now names the words that are really most frequent (`focusOf`). Do not use it for texts on the page.
- **A sleeping charm does nothing at all in that round:** no chips, no swaps, no Marks of the Amulet Coin, no round for the Lucky Egg. The prototype still paid those two, so E3-2b measures it again. A player without a charm needs a text of its own (E3-3a).
- **`used` is kept in ascending order of the slots.** Otherwise the order in which cards are tapped would change the next new pile.
- `refill` expects `GAP` (-1) at the places of the played cards; a saved state never holds a `GAP`.
- `size` counts the extra card of the Soothe Bell, also for the combo book.

## 3. Types, signatures, files
```ts
// G/types.ts
export const FEATURES = ['color', 'type', 'shape', 'egg'] as const; export type Feature = (typeof FEATURES)[number];
export const WORDS: Readonly<Record<Feature, readonly string[]>>;  // slugs, 10 + 18 + 14 + 13; see below
export type DeckId = 'meadow'|'tide'|'ember'|'grove'|'sky'|'dusk'; export type CharmId = keyof typeof CHARMS; export type BossId = keyof typeof BOSSES;   // from charms.ts, bosses.ts
export interface Group { readonly feature: Feature; readonly word: string; readonly at: readonly number[] }  // word = slug
export interface HandScore { readonly points: number; readonly chips: number; readonly combo: number; readonly luck: number;
  readonly counted: readonly { readonly feature: Feature; readonly word: string; readonly size: number; readonly bonus: number }[];
  readonly best: Feature | null; readonly luckBy: readonly { readonly charm: CharmId; readonly pct: number }[] }
export interface HandCtx { readonly round: number; readonly boss: BossId | null; readonly charms: readonly CharmId[];
  readonly eggs: number; readonly first: boolean; readonly last: boolean; readonly prev: Feature | null; readonly streak: number }
export interface Shop { readonly roll: number; readonly cards: readonly (number | null)[];   // null = bought
  readonly charms: readonly (CharmId | null)[]; readonly evolved: boolean; readonly released: boolean }
export interface PokerState { readonly gen: 1; readonly rev: number; readonly deckId: DeckId; readonly stake: number;
  readonly pool: number; // rounds won in all runs at the start: decides the open charms; daily 999,999
  readonly round: number; readonly cleared: number; readonly phase: 'play'|'shop'|'end'; readonly won: boolean; readonly quit: boolean; // cleared = rounds won in this run
  readonly deck: readonly number[];                      // species ids; draw, hand and used hold slots of it
  readonly draw: readonly number[]; readonly hand: readonly number[]; readonly used: readonly number[]; readonly again: number;
  readonly hands: number; readonly swaps: number; readonly score: number; readonly prev: Feature | null; readonly streak: number;
  readonly charms: readonly CharmId[]; readonly eggs: number; readonly money: number; readonly shop: Shop | null;
  readonly last: { readonly ids: readonly number[]; readonly points: number } | null;
  readonly bestHand: number; readonly book: string }     // 55 digits 0, 3, 4, 5: combos counted in this run
export type PokerAction = { readonly t: 'play'|'swap'; readonly at: readonly number[] }      // positions in the hand
  | { readonly t: 'card'; readonly i: number } | { readonly t: 'charm'; readonly i: number; readonly over: number | null }
  | { readonly t: 'sell'; readonly i: number } | { readonly t: 'evolve'; readonly slot: number; readonly to: number }
  | { readonly t: 'release'; readonly slots: readonly number[] } | { readonly t: 'reroll'|'next'|'quit' };
export interface PokerMeta { readonly v: 1; readonly settled: string | null; readonly runs: number; readonly wins: number;
  readonly rounds: number; readonly bestHand: number; readonly pure: number; readonly stake: Readonly<Record<DeckId, number>>;
  readonly book: string }
```
| File | Exports |
|---|---|
| `G/combo.ts` | `wordsOf(mon, feature)` (slugs, only those in `WORDS`), `groupsIn(mons, features)`, `countingFeatures(round, boss)`, `BONUS` |
| `G/score.ts` | `cardChips(mon, ctx, traits)`, `scoreHand(mons, ctx, traits): HandScore`, `bestHand(mons, ctx, traits): { at, score }` (all 1 to 5 cards of 8: 218 hands; tie: more cards, then the lower positions) |
| `G/deck.ts`, `G/decks.ts`, `G/targets.ts` | `dealRound(seed, state)`, `refill(seed, state)`, `focusOf(deck, traits)`; `DECKS`, `DECK_IDS`, `dailyDeck(day)`, `openDecks(rounds)`; `targetOf(round, stake)`, `STAKES` |
| `G/charms.ts`, `G/bosses.ts` | `CHARMS` (table 2.5), `openCharms(rounds)`; `BOSSES`, `NEVER_LAST`, `bossesFor(seed, deckId)`, `bossAt(seed, deckId, round)` |
| `G/shop.ts` | `offers(seed, state, roll, traits): Shop`, `charmOrder(seed, round, roll, open)`, `cardPrice(chips)`, `charmPrice(id, stake)`, `evolutionsOf(id, traits)`, `income(state, boss)` |
| `G/state.ts`, `G/reduce.ts` | `parsePokerState(raw): PokerState \| null`; `startPoker(seed, deckId, stake, pool)`, `reduce(state, action, seed, traits)`: **the same object = refused** |
| `G/meta.ts`, `G/share.ts` | `EMPTY_META`, `asPokerMeta`, `applyRun(meta, seed, state, traits)`, `peekPoker`, `dailyCoins(rounds, quit)`; `buildPokerShare` |
| `src/testing/poker-bot.ts`, `tools/poker-sim.mjs` | the players of section 10; bundled with esbuild and threads like `tools/rift-sim.mjs` |
| `F/poker.ts`, `poker.service.ts`, `poker-assets.ts`, `start.ts`, `table.ts`, `hand-card.ts`, `shop.ts`, `pick-cards.ts`, `book.ts`, `result.ts` | page, `createRunCourse` rules, data, one component per screen |
- **`WORDS`** is a fixed constant, *append only, never reorder*. All ties, the focus and the digits of the combo book use its order. color: green red blue white brown yellow purple pink gray black · type: order of `POKEMON_TYPES` · shape: quadruped upright armor squiggle bug-wings wings humanoid legs blob heads tentacles arms fish ball · egg: monster plant dragon water1 bug flying ground fairy humanshape water3 mineral indeterminate water2. `no-eggs` and `ditto` are missing on purpose. Reason: `parseTraits` drops the lists of the file and sorts types, so the file order is not there at run time. The label comes from E-0.
- `reduce` never throws: positions out of range, double positions, 0 or too many cards, too few Marks, a full deck, an evolution that does not belong to the card all return the state unchanged. `rev` grows by 1 per accepted action.
## 4. Random streams
- `seed:bosses:0` · `seed:deck:R` shuffle of round R (always from the deck in its order) · `seed:again:R.n` the n-th new pile of round R · `seed:shop:R.k` cards 1 to 3 after round R, k-th roll (from 0) · `seed:charms:R.k` the order of charms of the same roll.
- Seeds: `poker:2027-02-01` (daily), `poker:free:<base 36>` from `crypto`. `Session.rng` stays at its start value.
- **A reload repeats everything and rolls nothing new:** the new hand is part of the saved state before the points are counted up on screen. Leaving in the middle of a selection loses only the selection. How you play a round never changes the next shuffle or the order of the next charms.
## 5. Saving
| Key | Version | Written | Size |
|---|---|---|---|
| `modes:poker:run` | session `v: 1`, state `gen: 1` | after every accepted action, about 110 times a run | < 1.2 kB (measured 0.85 kB, full shop, 40 cards) |
| `modes:poker:meta` | `v: 1` | when a run ends or is replaced | < 0.4 kB |
| `modes:poker:daily` | `DailyRunRecord`, result = rounds won | when booked and when finished | < 0.2 kB |
- `parsePokerState` gives null (never half a run) unless all of this holds. Every phase: known deck; stake 1 to 8; `deck` 20 to 40 ids from 1 to 1025; charm ids known, different, ≤ 5; `eggs` 0 to `cleared`; `again` + `hands` + `swaps` ≤ 9; `rev` ≤ 99,999, capped by the rules; `money` ≤ 9,999 (21 seen); `pool` ≤ 999,999; `bestHand` ≤ 99,999; `book` 55 digits 0 3 4 5; `last` null or 1 to 5 ids from 1 to 1025 with points ≤ 99,999; all numbers integers ≥ 0. Per phase:

| Field | `play` | `shop` | `end` |
|---|---|---|---|
| `round` / `cleared` | 1–15 / round − 1 | 1–14 / round | won: 15 / 15 · lost, or given up in a round: round − 1 · given up in the shop: round (1–14) |
| `hand` | 8 slots | empty | lost or won 3–7 · given up in a round 8 · given up in the shop empty |
| `draw` + `hand` + `used` | every slot of the deck exactly once | all empty | as in `play`, or all empty after the shop |
| `hands`, `swaps`, `score` | 1–4, 0–5, 0–**99,999** | 0, 0, 0 | 0–4, 0–5, 0–**99,999** |
| `prev`, `streak` | null and 0, or a feature and 1–4 | null, 0 | as in `play` |
| `shop` | null | set: 3 cards, ≤ 2 charms, `roll` ≤ 60 | null |
| `won`, `quit` | false, false | false, false | at most one is true; `won` only with `cleared` 15 |
- The final score holds the whole winning hand: 41 % of won runs end above 9,999 (sim, highest 13,725). Above 25,000 is impossible (target ≤ 9,700 + hand < 15,300), so 99,999 is safe. `asPokerMeta` keeps the good fields; a deck's stake is 1 to 8; `rounds` ≤ 999,999.
- **Settle once:** `if (meta.settled === seed) return null`; then for a daily run `finishDaily` → `award`, then the diary, then meta with `settled = seed`. `seal` (a replaced run) adds rounds, book and best hand the same way, without coins and behind the same `settled` guard, because it can come twice; a sealed daily run gets its rounds as the result.
- A changed `decks.ts` or a new price table does not touch a running game: deck and offers are stored; targets and prices are read again. So a later balance change may move a target, never a card.
**Settled in E3-2a2:**
- Two more files: `G/trade.ts` (the actions of the shop) and `G/book.ts` (the digits of the combo book). The parser also refuses a shop that offers a charm twice or one that is owned.
- **`applyRun` serves settle and seal** and returns the same object when `settled === seed`. A replaced run adds rounds, book and best hand but does not count in `runs`; one given up does. A daily win opens stake 2 as well.
- **Replacing a charm:** the value of the old one counts towards the price; `over` is null while fewer than 5 charms are owned.
- **The price of evolving follows the charms owned at that moment** (prototype: fixed when the shop opened), so E3-2b may find other numbers for the Exp. Share. It works in the shop also after a round of the Sleepy Charm. Round 15 pays no Marks.
- After a reload in the shop the income of the last round is unknown: then `Round won! You get {0} Marks.` is left out.
- `peekPoker().round` is the next round while the shop is open.

- **From E2-4a of the Safari:** if the day record is lost or damaged while the run of that day is still in its slot, `ModesStore.rebookDaily(mode, day)` books it again before `finishDaily`; otherwise the run would never be paid.
## 6. Rewards
- Daily run only: 30 coins from 5 rounds, 60 from 10, **100** for all 15; *Give up* pays 0 (`dailyCoins(rounds, quit)`). Free runs, stakes and unlocks pay nothing; no milestones.
- Paid with `ModesStore.award('poker', due)`. The cap is shared: after Daybook (60) and Safari (70) only 20 are left. `<pv-payout-line>` then shows `+20 coins` and the existing sentence `Daily coin limit reached.` ("Tageslimit für Münzen erreicht."). The start page says before the run: `Up to {0} coins today` / `Heute noch bis zu {0} Münzen` = min(100, 150 − already paid).
- Shop page and `docs/economy.md`: `Dex Poker: 30 to 100 coins a day` → `Dex-Poker: 30 bis 100 Münzen am Tag`. Diary: `ACTIVITIES` + `'poker'`, reported when a run ends without *Give up*. No new week task.
- Achievements: `poker-five` "Five of a Color" / "Fünf in einer Farbe" (a hand with 5 of one color) · `poker-pure` "One True Type" / "Alles ein Typ" (win; all cards of the deck share a type) · `poker-5000` "Jackpot Hand" / "Volltreffer-Hand" (5,000 points in one hand). `ProfileState` + `pokerFive`, `pokerPure`, `pokerBestHand`.
- **Combo book:** 55 words (10 colors, 18 types, 14 shapes, 13 egg groups without `no-eggs` and Ditto) with the best size counted so far. Only a collection, no reward; `poker-five` is read from it. **Share text:** title and date, `Round 12 of 15`, 15 squares (won, lost, not reached), streak from 2 days on; no card names.
## 7. Page `/poker`
Title "Dex Poker" → "Dex-Poker". Group `adventure`, after Safari. Card on "Play" with today's status, resume line `Round {0} of 15`. No real money, no casino look: chips are the Pokémon's strength, there is no betting.
| Screen | 320 × 640, one column | Landscape (`short`) |
|---|---|---|
| Start | daily card, `Resume` (main button while a run is open), 6 decks as 2 × 3 tiles (locked ones say how many rounds are missing), stake choice as `pv-radio-group`, combo book, short rules with one example hand | daily left, decks right |
| Table | height budget below; the page title is `sr-only` during a run | hand 4 × 2 left (298 px), the rest right (240 px) |
| Shop | sentence with the income, Marks, 3 cards (the first with a frame and `Fits your deck`), 2 charms, `Evolve`, `Release`, `New offers`, next boss and last boss, `Next round` stays at the bottom | two columns |
| Choose cards (evolve, release, deck view) | `pvModal`; grid `repeat(auto-fill, minmax(72px, 1fr))`, sorted by color, type or chips; focus words marked | more columns |
| Result; book | rounds, best hand, lost to which boss, unlocks, coins, share; book in 4 sections | two columns |
- **Height budget of the table.** All pixel sums are added up from `theme.scss` and the Safari contract, not measured.
- **320 × 640** (473 px free): info row 44 · group bar 2 × 2 buttons 92 · hand 4 × 2, each card 70 × 104, 214 · preview, two lines, 36 · buttons 52 · 5 gaps of 6 = **468**. At 375 px the cards are 84 wide.
- **568 × 320** (185 px free, 548 wide): left the hand, cards 70 × 84, 298 × 174. Right a column of 240: info row 44 (text 188 wide and `i`) · the two best groups and the star in one row 44 · short preview, two lines, 36 · buttons 44 · 3 gaps of 5 = **183**. Text at 200 % may scroll down, never sideways.
- **Info row:** two lines of text beside the 44 px buttons star (`Best hand`) and `i`; in landscape the star moves to the groups. Line 1: `Round 12 · 3,400 / 7,800`, with a 3 px progress line below it. Line 2 (12 px, at most 30 characters): in a boss round its short text from 2.7, else with Metronome `Last: Color`, else in rounds 1 and 2 `Only color and type count`, else `Next boss: {0}`. The details behind `i` show the full rule, all charms with their sentence, all five bosses and the last hand.
- **Card:** sprite 48 px, chips, name (one line with an ellipsis; the full name is in the label and the details), border in the color of the species, and the **letters of its groups**.
- **Group bar:** the four best groups of the hand from 2 cards on (sorted by size, then by bonus), each with a letter: `A Blue 4`, `B Water 3`. The same letters A to D stand on the cards. That makes combos visible without relying on color and without reading 8 cards. A press selects the group (at most 5, highest chips first). **Features that do not count now** (rounds 1 to 3, Fog, Mixed Types, Mirrors) appear neither here nor as letters.
- **Preview**, two lines, live while selecting. Line 1: `212 chips × 3.0 combo × 1.5 luck = 954`, in landscape `954 points`. Line 2: `That wins the round!` if so, else the counted groups and every charm that pays in this hand (`Blue 4 · Water 3 · Quick Claw +50 %`, cut with an ellipsis), in landscape `×3.0 combo · ×1.5 luck`. The full sentence is in the live region and behind `i`. Empty selection: what is still missing.
- **`Best hand`** (star button) selects `bestHand(...)`. It is free and always allowed: finding five cards among 218 choices is not the game, *play or swap* and the shop are. It never says whether to swap.
- `Play` and `Swap`, each with `{0} left` as a second line; `Swap` with 1 to 3 cards selected (5 with Big Root). Not possible = `aria-disabled` with the reason. After a hand the selection is empty, so a second quick press does nothing.
- **Keyboard:** 1 to 8 select · `P`, or Enter without a focused button, plays · `T` swaps · `B` best hand · `I` details · Escape clears · arrows move in the 4 × 2 grid (left/right ±1, up/down ±4). **Touch:** tap selects; no dragging, no long press; details = info button, then a card.
- **Gamepad:** D-pad moves in the grid, A selects, X swaps, Y details, B clears, LB best hand, Start plays (bits 2, 3, 1, 4, 9 of `held`; the page tracks the edges). Shop and dialogs: `driveControls`. Keys go through `INPUT_HUB` (level `menu`) and respect the shortcut setting; key repeat is ignored. Focus: after a play or swap on the first new card; new round on the heading; a dialog gives it back to its button.
- **Screen reader:** card = toggle button with `aria-pressed`: "Karpador, 20 Chips, rot, Wasser, Fisch, Wasser 2 und Drache". One `aria-live="polite"` region, one sentence per action, the preview is announced 400 ms after the last change.
- **Motion:** cards slide 160 ms, points count up in at most 700 ms and can be skipped by any press. Reduced motion: both off, the numbers just appear. Sound: `select`, `whoosh` (swap), `hit`, `crit` from 5 of a kind, `super` when the target is reached, `faint` when lost, `levelup` for the win, `item` in the shop, `error` never for a refused press that only explains itself.
- **First run:** three short hints, one at a time, each only until it was done once: 1. the star, 2. swap, 3. buy the card that fits. The star comes first because it decides whether a child gets past round 5 (section 10). Whoever loses before round 5 without having used the star reads hint 1 again on the result page. Rounds 1 to 3 with only color and type are the rest of the tutorial.

| Key | German |
|---|---|
| `Round {0} of 15` · `Target {0}` · `Still {0} points` | `Runde {0} von 15` · `Ziel {0}` · `Noch {0} Punkte` |
| `Play` · `Swap` · `{0} left` · `Best hand` · `Next boss: {0}` · `Final boss: {0}` | `Spielen` · `Tauschen` · `noch {0}` · `Beste Hand` · `Nächster Boss: {0}` · `Letzter Boss: {0}` |
| `{0} chips × {1} combo × {2} luck = {3}` · `That wins the round!` · `{0} points. Still {1} to go, {2} hands left.` (own key for 1) | `{0} Chips × {1} Kombo × {2} Glück = {3}` · `Damit schaffst du die Runde!` · `{0} Punkte. Noch {1} bis zum Ziel, {2} Hände übrig.` (`1 Hand übrig`) |
| `Round won! You get {0} Marks.` · after a loss with 0 / 1 / n rounds: `So close! Just try again.` / `Round lost. You made it through {0} round.` / `… {0} rounds.` | `Runde geschafft! Du bekommst {0} Marken.` · `Knapp daneben! Versuch es gleich noch mal.` / `Runde verloren. Du hast {0} Runde geschafft.` / `… {0} Runden geschafft.` |
| `Unused hands and swaps bring 1 Mark each.` · `Shape and egg group count from round 4.` · 1 / n `Win {0} more round to open this.` / `Win {0} more rounds to open this.` | `Jede übrige Hand und jeder übrige Tausch bringt 1 Marke.` · `Form und Eigruppe zählen ab Runde 4.` · `Noch {0} Runde gewinnen, dann öffnet es sich.` / `Noch {0} Runden gewinnen, dann öffnet es sich.` |
| `Fits your deck` · `Fits a little` · `Surprise` · `Evolve a card` · `Release cards` · `New offers` · `Next round` · `Charms` · `Marks` · `Starter deck` · `Stake {0}` · `Combo book` | `Passt zu deinem Deck` · `Passt ein bisschen` · `Überraschung` · `Karte entwickeln` · `Karten freilassen` · `Neues Angebot` · `Nächste Runde` · `Glücksbringer` · `Marken` · `Startdeck` · `Einsatz {0}` · `Kombo-Buch` |
| `Give up this run? A daily run given up earns no coins.` · open run without a day: `Start a new run? The open one ends here. Rounds won still count.` · **open run with a day**, also yesterday's: `Start a new run? Your daily run ends here and earns no coins.` In both dialogs `Resume` is the main button | `Lauf aufgeben? Ein aufgegebener Tageslauf bringt keine Münzen.` · `Neuen Lauf starten? Der offene endet hier. Gewonnene Runden zählen trotzdem.` · `Neuen Lauf starten? Dein Tageslauf endet hier und bringt keine Münzen.` |
| `Tap the star: it finds your best hand.` · `Not good enough? Swap up to 3 cards.` · `Buy the card that says "Fits your deck".` | `Tipp auf den Stern: Er sucht dir die beste Hand.` · `Noch nicht gut genug? Tausch bis zu 3 Karten.` · `Kauf die Karte, auf der „Passt zu deinem Deck“ steht.` |
| `Only color and type count` · `Last: {0}` · `Same feature again: half` (Echo before the first hand); the rest: 2.7 | `Nur Farbe und Typ zählen` · `Zuletzt: {0}` · `Gleiches Merkmal: halb` |
- The effects of the charms and bosses are the sentences of 2.5 and 2.7, for example `Cards below 10 kg get 8 more chips.` → `Karten unter 10 kg bekommen 8 Chips mehr.` Existing keys stay as they are (`Swap`, `Resume`, `Give up`, `Fog`, `Meadow`, `Ember`, `Dusk`, `Quick Claw`, …).
**Settled in E3-3a** (this wins over the lines above):
- **Preview, line 2:** `5× Water · 5× Egg group Water 1`. The count comes first and egg groups carry their kind, because "Water 1 5" can be read two ways. A winning hand still names its groups after `That wins the round!`.
- **Round 4** says `New: shape and egg group count` in the info row, in the shop before it and in the details.
- **A card cut by a boss** carries a crown, and its label says why ("evolved", "1 m or taller").
- **Landscape:** cards are 82 px high (the free height is about 176, not 185), only the letters A and B stand on cards, because only their two tiles are there, and the tiles leave out the kind.
- **What a swap costs** stands in the rules, in the details and in the message after it, not in round 15, which pays no Marks.
- **Every answer to a press scrolls into sight** above the bar; `walkPoker` fails if one is covered.
- **Presses are ignored** for 300 ms after an action, 600 ms after selling a charm, so a slow double tap does not sell two. Selling asks no question.
- **`seal` may return false** (shared `run-course.ts`): if the browser refuses to save the meta, the old run goes back into its slot and the start is blocked, so no won round is lost. Safari and Hatchery should use it too. `close()` of an older daily run respects it since E3-4a.
- Already built here, finished in E3-3b: evolve, release, deck view, details, replacing a charm.

**Settled in E3-3b:**
- **A new screen waits 700 ms** (shop, result): presses inside the page do nothing until then, because its main button stands where `Play` was.
- **Hint 1** comes back per run: `PokerMeta.hints` keeps the seed of the last run in which the star was used. Old metas load with no hint done; hints done on the page are kept even if the browser refuses to save.
- **Hint 2 (swap)** shows only while nothing is chosen, the star was used before, a swap is left and the best hand would not win the round. **Hint 3 (buy)** only while that card can be paid.
- **Gamepad:** up and down in shop and dialogs go by place inside a section and from section to section in reading order; left, right, A and B are `driveControls`. Y opens the details in the shop, Start does nothing there. The table names the pad buttons while a pad is in use.
- **The ring after a dialog:** `OverlayService.byPad` makes `ModalDirective` focus with `focusVisible`, because Chrome draws none for a player who clicked before.
- **Sounds never clash:** `super` comes at least 200 ms after the hit. No music in this mode so far.
- **The number of a big hand** grows with its share of the target and stays inside the width of the cards.
- Tools: `poker-pad.mjs` plays by a simulated pad. It, `walkPoker` and `checkPokerFit` are part of the acceptance suite since E3-4a.

**Settled in E3-4a:**
- **A day is given up completely or not at all** (`ModesStore.sealDaily`): if the rounds or the finished day cannot be saved, both stay as they were and the old run can still be finished and paid. `close()` of the shared course respects that, also for a run of an earlier day.
- **Refused coins are paid later** (`ModesStore.payDaily`, `Payout.unsaved`), in all modes: the day is reopened, the run stays unrecorded, page and live region say so. The Hatchery must use both calls instead of `finishDaily` and `award`.
- **Accepted:** a crash exactly between the two writes of `replace()` loses the rounds of an open free run. The other order would lose rounds on every refused save, which is far more common. Since E4-4a the day of a scored run is closed before both writes, so such a crash costs it only its record in the progress, never leaves a second try.
- One name everywhere: `Daily Dex Poker` → `Tages-Poker`, also in the shop list and in the question before a run is lost; a run of an earlier day has a sentence of its own.
- `Again with …` is missing after a daily run whose deck the player has not opened. The start page ignores presses for a second after it has come.
- The start page says why there are fewer coins when other modes were paid today.
- Browser checks play one hand of the daily run and write the rounds up to the eleventh into the save. All fit checks use one fixed font.

**Settled in E3-4b:**
- **The stake is asked in a dialog, only for decks that were won once.** A beginner's tap still starts at once. The dialog says that a higher stake brings no coins and shows how good you are. A win opens the next stake, names it under the headline and marks it in the dialog, but does not choose it.
- **New field `pick`** (last chosen stake per deck) in `modes:poker:meta`; the version stays 1, old saves read as stake 1. The choice made in the open dialog wins over a save that is read again.
- **The sentences of the stakes say "by up to 4%"**, because targets are rounded down to 50 points and some do not rise.
- A win at stake 8 is praised on the result, but not kept on the deck tile; that would need a field per deck.
- **Combo book:** `/poker?book=all`, linked after the first run or combo; the open run counts at once.
- **Share text:** giving up shows no lost square; the streak only for the run of today.
- **Achievements** are read from the save, so earlier runs count at once.
- German texts put U+00A0 before a percent sign, as the character itself: `tools/i18n-dict.mjs` does not read escapes.

## 8. Data
- **No generator, no new file, nothing to download.** Everything comes from `public/data/traits.json` (77 kB, precached). Charm names are written by hand from the checked table in 2.5.
- German names from `species-names-de.json` (64 kB, kept after the first use). If they are missing offline, the page plays on with English names instead of refusing. Only missing traits give the state `offline`.
- Sprites are requests to `raw.githubusercontent.com`, about 60 per run. The sprites of the deck are fetched when a run starts, those of the offers when the shop opens. Without a picture the card shows the placeholder; name, chips and letters are enough to play. Expected size: rules about 10 kB, page about 25 kB gzip, all lazy; start bundle at most +0.5 kB (it stands near 426 of 430).
## 9. Steps
One commit each. Only the lead edits `app.routes.ts`, `app-pages.ts`, `page-details.ts`, `mode-cards.ts`, `mode-status.ts`, `de.*.ts`, `profile.ts`, `events.ts`, changelog and version; builders hand over texts and achievements as a list.
| Step | Files | Done when | Tests |
|---|---|---|---|
| **E3-1** v3.9.0 | `G/types, combo, score, deck, decks, targets`, stub tables of charms and bosses | the example in 2.3 gives 480; all 6 decks: 32 ids, ≤ 450, ≤ 2 per family; `bestHand` < 2 ms on this PC | table specs: every size × feature, two types, equal bonuses, ties, rounds 1 to 3, 1 to 5 cards; every word of `traits.json` except `no-eggs` and `ditto` is in `WORDS` exactly once; new pile when empty: each slot exactly once after 200 random plays |
| **E3-2a1** | `G/charms, bosses`, their effect in `score` | every charm and every boss has a hand that shows its effect | table per charm and boss; order chips → boss cut; Echo and Metronome in the first hand; 2,000 seeds: Dusk never ends with Fog, Ember never with Mirrors |
| **E3-2a2** | `G/shop, state, reduce, meta` | 2,000 random actions on 50 seeds: never an exception; save + load after each action = the same run | parser: 25 damaged states → null, one valid state per column of the phase table; refused actions return the same object; offers: 500 seeds, no doubles, card 1 matches 2 focus words; two ways to play a day: same bosses, first shuffle and `charmOrder`; equal owned charms = equal charm offers, else only owned ones are skipped |
| **E3-2b** | `src/testing/poker-bot.ts`, `G/sim.spec.ts`, `tools/poker-sim.mjs` | the tool shows every band of section 10 green and prints the tables of 2.5, 2.7, 2.8, 2.9 | `sim.spec.ts` (6 decks × 150 fixed seeds, under 10 s): only the wide bands of section 10. **Parser under real play:** the sensible bot plays 200 runs per deck at stake 1 and 50 at stake 8; every state, also the last one of a won run, passes `parsePokerState` unchanged |
| **E3-3a** | `F/poker.ts, poker.service.ts, poker-assets.ts, start.ts, table.ts, hand-card.ts, result.ts`, `shop.ts` and `pick-cards.ts` as plain lists; route **not linked** | a whole free run by touch and by keyboard only; 8 cards, groups, preview and buttons without scrolling at 320 × 640 and 568 × 320; no sideways scrolling at 320, 375, 768, 1280 in both languages; reload in the middle of a round, of a shop and on the result page | component specs: selection, reasons, focus after play and swap, line 2 of the info row per boss; both dialogs for a new run; two tabs; offline without names |
| **E3-3b** | finished shop, evolve, release, deck view, details, gamepad, sound, motion, hints | a whole run by simulated pad only; reduced motion shows no movement; targets ≥ 44 px; axe without findings in both languages | specs: pad edges, grid steps, replacing a charm with 5, hint 1 again after an early loss |
| **E3-4a** | daily run, unlocks, coins, diary, page entries, `journal.spec.ts` word | **from here public.** Daily run booked once, coins once, cap message at 130 already paid; *Give up* pays 0 | service spec: midnight, settle twice, other tab, sealed run; `mode-status` spec |
| **E3-4b** | `F/book.ts`, stakes, achievements, `G/share.ts`; then release to `main` | stake opens per deck; book survives a damaged save | meta spec, share snapshot in both languages |
## 10. What the simulation must show
- **Test player "sensible"** (the measure for all bands; needs no search). *Table:* it always plays the best hand of the 56 five-card hands. It swaps if a swap is left, the hand does not win the round, and one of these holds: biggest counting group < 4 · hand < missing points / hands left and `p` > 0.75 × combo · swaps ≥ hands and `p` > 0.9 × combo. `p` = best expected bonus after a swap: `e = min(5, n + min(3, 8 − n) × share of the group in the pile)`, bonus table read linearly with 0 at 2 cards. It keeps that group (tie: feature order, then `WORDS`) and gives away the cards outside it with the lowest `chips / 10 + 3 per other group of 3 or more`.
- *Shop, in this order, then once more after one reroll if 8 Marks are left:* charms by *Rule* (from 7; with 5 charms replace the lowest if 5 better) → release the two worst if both match at most 1 focus word → buy cards with 2 or more focus words → evolve the card with the best `chips gained + 15 × focus words gained + 2 × focus words`, if above 5.
- **"child":** plays the biggest counting group (tie: more chips) and fills up with the strongest other cards. If that group has fewer than 3 cards, or 3 in half of the cases, it swaps the 2 cards the sensible player would give away first. Shops at random: buys each affordable card and charm with 60 %, never rerolls, evolves or releases. **"button":** always `Best hand`, swaps like the sensible player, shops like the child.

| Check (tool, 3,000 runs per deck; child and button 1,000) | Band | Prototype |
|---|---|---|
| Win rate per deck, sensible player | 40 to 60 %, all decks within 14 points | 45.1 to 56.3, mean 51.1 (error ±0.9) |
| Loss per round, of the runs that reach it | none above 25 %; rounds 1 to 5 at most 1 % | 0 0 0.3 0 0 · 0.6 0.8 2.5 9.9 5.6 · 1.4 17.6 1.6 0.8 20.9 % |
| Never swap / always swap / buying only charms / only cards | at most 25 / 45 / 5 / 5 % wins on average | 8 / 34 / 0 / 0, against 51 |
| Child reaches round 5 | mean ≥ 25 %, every deck ≥ 15 % | 42, 33, 39, 31, 33, 21; mean 33. With the shopping of the sensible player 81 to 93 |
| Button reaches round 5 | mean ≥ 85 %, every deck ≥ 70 % | 96, 94, 95, 91, 93, 78; mean 91; wins 0 % |
| Each charm from the start | −2 to +14 points | +2.0 to +11.9 |
| Each allowed pair of deck and last boss (600 runs) | 20 to 75 % wins | 35 to 67 % |
| **Never buying a card** (`--table cards`), all and opening charms | at most 5 points better than the sensible player, every deck | −1.6 (Sky) to −50.9 (Tide) after the new Ember list |
| A feature is one of the two that count (from round 4) | none above 75 %, none below 20 % of hands | color 61, type 58, shape 31, egg group 47 |
| Hands + swaps per run | 45 to 70 | 39 + 15, plus about 50 presses in 14 shops: estimated 20 to 25 minutes |
- **`sim.spec.ts`** checks only what 150 seeds can carry: mean of all decks 42 to 58 %, each deck 33 to 67 %, button mean ≥ 80 %. Resampled from 3,000 runs per deck, a sound balance fails this in 0.5 % of cases; the tight bands would fail in 70 %.
- **First 8 cards**, 4,000 deals each: chance in % that a group has at least 3 / 4 / 5 cards, for color · type · shape · egg group; median points; share without any combo in rounds 1 to 3. 32 random species ≤ 450: 45/8/1 · 44/8/1 · 49/12/2 · 65/24/7; median 327. **Meadow** 76/43/16 · 78/42/16 · 61/22/4 · 79/43/15; 457; 12 %. **Tide** 69/33/10 · 50/14/2 · 63/20/5 · 83/42/12; 385; 26 %. **Ember** 56/15/2 · 71/33/10 · 71/33/10 · 87/59/27; 445; 19 %. **Grove** 55/19/5 · 50/14/2 · 85/39/10 · 94/64/30; 480; 41 %. **Sky** 70/34/11 · 67/29/8 · 58/15/3 · 84/38/10; 367; 22 %. **Dusk** 67/25/7 · 57/20/4 · 28/2/0 · 66/21/4; 350; 23 %.
- **Hands really played**, sensible player, stages 1 to 5: median 575 / 1,116 / 1,757 / 2,244 / 2,479 points; five of a kind in 29 / 69 / 94 / 99 / 100 %; charm percentage 4 / 14 / 23 / 30 / 34. Winning decks have 25 cards (median).
- **Tuning.** Allowed: targets (steps of 50 or 100), prices by 1, charm numbers by a third, deck lists. Not allowed without the user: hands, swaps, bonus table, coins. Tune with one seed prefix and report another; after a change print all tables again.
**Settled in E3-2b** (fresh seeds, rules as built; the column "Prototype" above stays for comparison):
- Mean 50.8 %, decks 10.9 points apart. Loss per round in %: 0 0 0.2 0 0 · 0.8 1.0 2.9 10.7 6.1 · 1.7 16.9 1.5 0.9 20.3. Never swap 7, always swap 34, only charms, only cards or no release 0. Child reaches round 5 in 35 %, button in 93 %. Features color 62, type 56, shape 32, egg group 47 %.
- **Stakes 1 to 8:** sensible 51 / 46 / 35 / 26 / 19 / 12 / 7 / 2, optimizer (120 runs, ±4) 73 / 65 / 49 / 48 / 42 / 25 / 18 / 8. They replace the numbers in 2.9.
- **Highest values seen:** 7,838 points in one hand (8,152 with the old Ember list), final score 15,382; 42 % of wins end above 9,999.
- **First 8 cards, Ember:** 71/27/6 · 64/25/7 · 68/33/10 · 80/49/20; median 456; 15 % without a combo.
- `tools/poker-sim.mjs --table win|players|cards|charms|bosses|decks|stakes|saves` prints every band with its error. `--table saves` is the full check of the parser (198,000 states, none refused).
- `sim.spec.ts` plays 100 seeds per deck, not 150, and takes about 13 s; it runs in `test:cost`.

## 11. Open risks
- **Late hands look alike.** From round 7 on 94 % of played hands are five of a kind; what is left is the second combo, the chips and the swap. First lever if players find it flat: the `echo` rule with a quarter less for all rounds from 10. Not simulated.
- **Shopping matters more than playing:** an optimizer wins about 80 %, a random shopper 0 %. "Fits your deck" and `Best hand` help, but whether a 9-year-old gets past round 6 can only be seen by watching one play.
- **Rounds 12 and 15 decide most runs** (18 and 21 % of those who get there), rounds 13 and 14 almost nothing. Rounds 6 and 7 are still easy; raising them costs the child bots nothing, but wins of Tide and Sky.
- **Never buying cards** was the best simple rule for Ember (65 to 77 % against 53 to 57 %). Nine of its species were changed in E3-2b: now 40 against 51 to 53 %. In Sky buying cards is worth only about its price.
- **Whoever shops well but never releases cards wins 0 %.** So the shop page shows the deck size next to `Release` and the hint `A smaller deck finds its combos more often.` → `Ein kleineres Deck findet seine Kombos öfter.` The optimizer numbers come from 120 runs per stake (±4). Dusk has almost no shape combo at first and hangs on its filler cards. No change of a deck list, a charm or an unlock order without a new simulation: with 14 other first charms Meadow fell to 32 %.
- Pikachu and Snorlax count as evolved (their babies came later): the card says "evolved", or `nest` surprises. Names over 10 letters end in an ellipsis at 320 px. Never tested: real phones, real gamepads, real screen readers.
## 12. Problems of the review and what was decided
| # | Problem | Decision |
|---|---|---|
| 1 | parser refuses won runs | **accepted**: confirmed (59 % of won runs before, 41 % now). Limit 99,999 instead of 999,999: above 25,000 is impossible (computed) |
| 2 | flat curve, then two cliffs | **accepted, other numbers**: the proposed ones still left rounds 6 to 8 under 1 % and round 12 at 22 %; ours spread it further. Band of 25 % added, all tables new. Lucky Egg and Amulet Coin had to shrink |
| 3 | sample too small for the bands | accepted; spread 14 instead of 12, because the true spread is 11 |
| 4 | beginner undefined | accepted: `child`, `button`, star as first hint. The bands are lower than proposed (Dusk 21 and 78 %). No preselected card in the shop, only the mark: a purchase must be the child's own press |
| 5, 6 | boss rule not on the table; landscape does not fit | accepted: short text per boss. Landscape with another cure: narrower cards (70) and the star in the group row, or the text would not fit beside two buttons |
| 7 | order of words | accepted: `WORDS`; types in `POKEMON_TYPES` order |
| 8 | dialog hides the loss of coins | accepted; one text for today's and yesterday's daily run |
| 9 | two steps too big | accepted; `G/share.ts` in E3-4b |
| 10 | charm offers not the same for all | accepted: own stream and `charmOrder` (82 % different offers confirmed) |
| 11 | last boss can decide the day | accepted: two barred pairs |
| 12 | parser rules contradict | accepted: phase table, new field `cleared` |
| 13, 14 | silent changes to the plan; singular and 0 | accepted: three points in section 1, own texts |
