# Rissjäger (`rift`): D-0 contract, revision 2

Checked against `origin/develop` 4ce55e2 (v3.6.25). **Nothing has been simulated yet.** D-3b to D-6b may retune constants inside the bands in section 13. Types, formulas and rules stay.

Approved by the user on 2026-12-24. The step status is in [handoff.md](handoff.md).

Paths: **G** = `src/app/game/rift/`, **F** = `src/app/features/rift/`.

## 1. What the code says

- No data file holds move power, accuracy or ailments, so D-3a needs a generator.
- `InputHub.onKeyUp` loses releases of J/K/L/I and 1–4. `PadState` is digital, without Y, RB or Start.
- `InputHub` ignores Space while a button has focus, so the run layer takes focus back after every tap or dialog.
- An open overlay blocks `INPUT_HUB`. The run is not a `pvModal`; pause and choices are.
- `ModesStore` has one run slot per mode, and `MODE_IDS` has no `rift`.
- Coverage in `angular.json` includes F. Plain Node cannot load G, because game code imports without file extensions.
- There is no top-down Pokémon art. Rift uses the remote front sprites.

## 2. Clock and numbers

- **60 ticks/s, fixed.** Rendering interpolates `px,py → x,y`. A frame runs at most 4 ticks and drops the rest. Tempo scales only the accumulator.
- **State is integers only.** 1 tile = 1024 u, 1 art pixel = 64 u. Rooms are 15–21 tiles per side, so squared distances fit int32.
- 256 angles, 0 = right, clockwise. Committed tables: quarter sine (65 entries, ×16384) and arctangent (65).
- Banned in G by a source-scan spec: `Math.sin/cos/tan/atan/atan2/pow/hypot/sqrt/exp/log/random`, `**`, `Date`, `performance`. `computeDamage` and `SeededRng` are allowed.

```ts
// G/fixed.ts
export const TICK_RATE = 60, TILE = 1024, ART_PX = 64, TURN = 256;
export function sin256(a: number): number;               // ×16384
export function cos256(a: number): number;
export function headingOf(dx: number, dy: number): number;
export function along(speed: number, trig: number): number; // trunc(speed*trig/16384)
export function idiv(a: number, b: number): number;      // Math.trunc(a / b)
export function isqrt(n: number): number;                // integer Newton
```

## 3. Types and world

`G/types.ts` is type-only and complete in D-1. Later steps add logic, not types.

```ts
// G/types.ts (PokemonType and StatKey come from core/utils)
export type AilmentId = 'burn'|'poison'|'toxic'|'paralysis'|'freeze'|'sleep'|'confusion';
export type ArchetypeId = 'swarmer'|'runner'|'shooter'|'thrower'|'guard'|'caller';
export type BossId = 'snorlax'|'steelix'|'giratina';
export type FamilyId = 'fire'|'electric'|'ice'|'water'|'grass'|'rock';
export type BoonId = `${FamilyId}-${'first'|'others'|'dodge'|'passive'}`;
export type ItemId = 'life-orb'|'leftovers'|'scope-lens'|'focus-sash'|'quick-claw'|'wide-lens'|'shell-bell'|'metronome';
export type MoveShape = 'shot'|'fan'|'cone'|'lane'|'blast'|'ring'|'dash'|'patch';
export type RoomKind = 'fight'|'elite'|'boss'|'shop'|'rest'|'riddle';
export type RiskLevel = 0|1|2|3|4|5;
export type Outcome = 'running'|'cleared'|'down';
export type Offer = { readonly t: 'boon'; readonly id: BoonId; readonly rank: 1|2 }
  | { readonly t: 'item'; readonly id: ItemId } | { readonly t: 'heal'; readonly pct: number };
export interface RawMove { readonly slug: string; readonly type: PokemonType; readonly special: boolean;
  readonly power: number; readonly accuracy: number; readonly priority: number;
  readonly hits100: number;                                 // mean hits × 100
  readonly drain: number;                                   // percent; negative = recoil
  readonly ailment?: AilmentId; readonly chance: number }
export interface RiftMove { readonly slug: string; readonly type: PokemonType; readonly special: boolean;
  readonly power: number; readonly shape: MoveShape; readonly cooldown: number; readonly windup: number;
  readonly homing: boolean; readonly ailment?: { readonly id: AilmentId; readonly chance: number };
  readonly drain: number; readonly recoil: number }
export interface Kit { readonly species: number; readonly types: readonly PokemonType[];
  readonly stats: Readonly<Record<StatKey, number>>; readonly moves: readonly RiftMove[] }
export interface Mods { readonly boons: Readonly<Partial<Record<BoonId, 1|2>>>;
  readonly sets: Readonly<Partial<Record<FamilyId, 2|4>>>; readonly items: readonly ItemId[];
  readonly hpPct: number; readonly damagePct: number; readonly cooldownPct: number; readonly areaPct: number;
  readonly takenPct: number; readonly healPct: number; readonly critPct: number }
export interface HeroSpec extends Kit { readonly mods: Mods; readonly hp: number; readonly revived: boolean }
export interface Wave { readonly foes: readonly { readonly kind: ArchetypeId; readonly species: number;
  readonly hole: number }[] }
export interface RoomSpec { readonly room: number; readonly zone: 0|1|2; readonly kind: 'fight'|'elite'|'boss';
  readonly w: number; readonly h: number; readonly solid: Uint8Array;
  readonly spawn: readonly [number, number]; readonly holes: readonly (readonly [number, number])[];
  readonly waves: readonly Wave[]; readonly boss?: BossId; readonly risk: RiskLevel; readonly warnPct: number }
export interface Build { readonly boons: readonly { readonly id: BoonId; readonly rank: 1|2 }[];
  readonly items: readonly ItemId[] }
export interface Assist { readonly tempo: 70|85|100; readonly warnPct: 100|130|160; readonly damagePct: 100|70|40 }
export interface Perks { readonly hp: 0|1|2|3; readonly rerolls: 0|1|2|3; readonly sparks: 0|1|2|3;
  readonly items: readonly ItemId[] }
export interface RiftState { readonly rev: number; readonly daily: boolean;
  readonly phase: 'fork'|'room'|'offer'|'shop'|'rest'|'riddle'|'end';
  readonly room: number; readonly path: readonly number[]; readonly species: number; readonly hp: number;
  readonly sparks: number; readonly build: Build; readonly risk: RiskLevel; readonly perks: Perks;
  readonly assist: Assist; readonly eased: Assist;          // eased = strongest help used in this run
  readonly revived: boolean; readonly rerolled: number; readonly restarts: number; readonly roomRestarts: number;
  readonly ticks: number; readonly kills: number; readonly shards: number; readonly won: boolean }
export type RiftAction =
  | { readonly t: 'cleared'; readonly hp: number; readonly revived: boolean; readonly ticks: number; readonly kills: number }
  | { readonly t: 'down'; readonly ticks: number; readonly kills: number }
  | { readonly t: 'door'|'pick'|'buy'|'rest'|'answer'; readonly i: number }
  | { readonly t: 'reroll'|'skip'|'resume'|'quit' } | { readonly t: 'assist'; readonly assist: Assist };
export interface RiftMap { readonly families: readonly FamilyId[]; readonly doors: readonly (readonly RoomKind[])[] }
```

All simulation state lives in one `Int32Array` of 6,376 values. `stepWorld` allocates nothing.

```ts
// G/world.ts
export const FOE_CAP = 96, SHOT_CAP = 128, AREA_CAP = 48;
export const HEAD = ['tick','outcome','prevInput','hp','maxHp','x','y','px','py','heading','moveH','dodgeT',
 'dodgeCd','dashT','invulnT','bufferBits','bufferT','castSlot','castT','cd0','cd1','cd2','cd3','perfectCd',
 'burnT','poisonT','toxic','slowT','slowPct','chill','chillT','shield','healFrac','hits','streak','streakT',
 'nextHit','castCount','lastSlot','sameCount','beltUsed','revived','wave','waveT','spawnI','alive','pointsLeft',
 'nextId','rngFight','taken','dealt','kills','aliveMax','wavePoints','spare2','spare3'] as const;            // 56
export const FOE = ['kind','species','id','x','y','px','py','heading','hp','maxHp','state','t','cd','elite',
 'shield','burnT','poisonT','toxic','slowT','slowPct','chill','chillT','freezeT','stunT','sleepT','confuseT',
 'immuneT','crackT','weakT','pushH','pushT','pattern','phase','step','points','side'] as const;          // 36
export const SHOT = ['kind','owner','slot','x','y','px','py','vx','vy','r','life','pierce','homing','power',
 'type','lastHit'] as const;                                                                           // 16
export const AREA = ['shape','owner','source','x','y','heading','a','b','windup','windupMax','active','every',
 'power','type','hit0','hit1','hit2'] as const;                                                        // 17
export type Cols<K extends readonly string[]> = Readonly<Record<K[number], Int32Array>>;
export interface World {
  readonly m: Int32Array;                 // everything below is a view into m
  readonly h: Int32Array;                 // header, indexed by position in HEAD
  readonly foe: Cols<typeof FOE>; readonly shot: Cols<typeof SHOT>; readonly area: Cols<typeof AREA>;
  readonly room: RoomSpec; readonly hero: HeroSpec;     // immutable input, not hashed
  readonly rng: SeededRng;                // 'fight'; snapshot copied to h.rngFight each tick
  readonly ev: Int32Array; evN: number;   // 64×5 events for picture and sound, not hashed
}
export function createWorld(room: RoomSpec, hero: HeroSpec, seed: string): World;
export function stepWorld(w: World, input: number): void;  // exactly one tick; the only mutator
export function cloneWorld(w: World): World;
export function hashWorld(w: World): string;               // FNV-1a over m, 8 hex digits
export function outcome(w: World): Outcome;
```

| Rule | Columns |
|---|---|
| Slow strength | `slowPct`; the stronger slow wins |
| Frozen or stunned foe | `freezeT`, `stunT` |
| Chill, Drache row | `chill`+`chillT` (180 ticks); `streak`+`streakT` (cooldown of the feeding attack + 120 ticks) |
| Elektro dodge, Wasser Set 4 | `nextHit`, `castCount` |
| Metronom, Fokusgurt, Pflanze Set 4 | `lastSlot`+`sameCount`, `beltUsed`, `revived` |
| Heals below 1 HP | `healFrac`, hundredths |
| Dodge, dash, push | `moveH`, `dashT`; `pushH`, `pushT` |
| Elite, boss | `elite`, `shield`; `pattern`, `phase`, `step` |
| Waiting spawns | `spawnI` |

- A layout change alters every golden hash. After D-1 use a spare column; anything else needs a reason in the commit.
- `kind` or `shape` 0 means free. Allocate the lowest free index and iterate ascending; this order is a rule.
- **Full pools:** spawns wait, foes do not start the attack, and your cast does not start and costs no cooldown.
- **Tick order:** input → timers → hero → foe AI → movement and walls → separation → shots → areas → status → waves → outcome.

**Input: one uint16 per tick.** Bits 0–7 angle, 8 moving, 9 dodge, 10–13 attacks 1–4, 14–15 reserved. Edges come from `prevInput`. Held attacks repeat when ready. Presses are buffered for 8 ticks. No manual aim, no analog speed.

```ts
// G/input.ts
export interface InputParts { angle: number; moving: boolean; dodge: boolean; attacks: number }
export function encodeInput(p: InputParts): number;
export function decodeInput(i: number): InputParts;
export type InputLog = readonly (readonly [input: number, ticks: number])[];   // tests only
```

**Collision:** circles (hero 300 u, small foes 320, Wächter 480, bosses 900) against a tile bitmap, x then y, with corner sliding. Broad phase: 2-tile grid, counting sort into preallocated arrays, 3×3 lookup. Separation pushes at most 64 u per tick. The fastest shot moves 171 u per tick, so no sweep is needed.
A blocked step is led around the corner within the same tick, never against the push.

**Settled in D-1:** `Mods` percentages count from 100 (−10 % is 90). `spawn` and `holes` are tile coordinates; outside the room is wall. The dodge cooldown runs from start to start and the direction is fixed during the roll. Foes never push or block you. `evN` restarts every tick, so read events after each tick. `layout.ts` holds the columns and `World`; `world.ts` exports them. After foes moved, call `fillGrid` again before looking up neighbours. A foe pushed dead centre at a pillar can stand still, so the foe AI (D-4) steers around pillars. A room without waves never clears.

**Settled in D-3b:** The cooldown starts when an attack goes off; a dodge during the wind-up costs nothing. Areas hit each foe once, patches on every pulse. Lanes, dashes and shots end at walls (not Ghost); cones, rings, blasts and patches do not. Recoil is paid once per cast (at most 10 % of max HP, never the last HP). Electric jumps and the Dragon row count once per cast; the Dragon row lasts until 120 ticks after the cooldown of the attack that fed it. A warning started inside a tick does not count that tick, so 30 ticks are 30 inputs. Your own ailments come from the type of the foe's attack. A homing shot follows one foe, never a newcomer in the same place. A quick Dragon attack never shortens a row. When `ev` is full, a more important event replaces the latest of the least important: first you and `down`, then defeats and heals, then the rest. `hit0` of a foe area holds its starting tick. Only what your body would hit stops a dash. Remove foes only through `loseFoeHp`/`defeat`, which also frees shots and areas that belong to them. `areaPct` also widens the aiming range of cone and ring.

**Random streams:** ``new SeededRng(`${seed}:${stream}:${room}`)`` with `map` (doors and families, room 0), `waves` (fixed before entry), `fight` (AI, crits, rolls), `offers`, `shop`, `riddle`. Fight luck never changes later rooms. `Session.rng` stays unused.

## 4. From real data to real time

**Roster:** 18 curated Pokémon whose first types cover all 18 types, plus about 20 foe species.

**Stats:** scale base stats to a total of 480, clamp each to 50–120, then `quickStats(…, 50)`. HP is 125–195, all other stats 70–140.

| Value | Formula |
|---|---|
| Walk speed | `75 + idiv((speed−70)*27, 70)` u/tick = 4.4–6.0 tiles/s |
| Damage | `computeDamage`, level 50, power × mean hits, STAB, 1/24 crit, roll |
| Type effect | foes: clamp 0.25–2; **bosses: clamp 0.67–1.5** |
| Damage to you | no STAB, effect clamp 0.5–1.5, modifier 0.6 × zone 1/1.2/1.4 |
| Attack 1 | damaging STAB move, power 35–60; cooldown `clamp(14+idiv(power*2,5),24,48)` ticks |
| Attacks 2–4 | cooldown `clamp(90+(power−40)*3,120,420)`; priority moves −20 % |
| Wind-up | `4+idiv(100−accuracy,4)` ticks; no random misses; accuracy 0 = homing |
| Cone, ring, dash | damage ×1.15 |
| Drain, recoil | same fraction; drain at most 4 % of max HP per hit |
| After a hit | 40 ticks invulnerable |

At attack = defence = 100, power 40 with STAB deals about 26, power 90 about 56, and a foe with power 60 in zone 1 about 15.

**Boss clamp:** at 0.25–2, Stahlos would last 198 s against electric but 25 s against water. In addition, **every kit has a damaging move of at least neutral effect on each boss** (spec).

**Auto-aim:** nearest foe in range. Foes within ±45° of the walking direction count at half distance. Ties go to the lower index.

**Dodge:** 12 ticks at 205 u (2.4 tiles), invulnerable on ticks 1–9, cooldown 54. It cancels wind-ups. Without a direction you roll away from the nearest foe. A hit avoided this way shows „Perfekt!“ and takes 30 ticks off all cooldowns, at most every 120 ticks.

**Shapes:** shot 6 tiles at 171 u/tick; fan 3 shots, 40 % each; cone 90°, 2.5 tiles; lane 6 × 0.8; blast radius 1.5 at the target; ring radius 3, hole 50 %; dash 2.5; patch radius 1.2, 150 ticks, 25 % every 30 ticks.

```ts
export function toRiftMove(raw: RawMove, shape: MoveShape, slot: 0|1|2|3): RiftMove;                    // G/kit.ts, D-3a
export function heroFromKit(kit: Kit, mods: Mods, hp: number, revived: boolean): HeroSpec;              // G/kit.ts, D-3a
export function foldMods(s: Pick<RiftState, 'build'|'perks'|'assist'|'risk'>): Mods;                    // G/mods.ts, D-5
export function heroSpec(state: RiftState): HeroSpec;                                                   // G/run.ts, D-6a
```

**Data:** `tools/gen-rift-data.mjs` (using `csvColumns`) reads the slugs in `G/data/kits.ts`, checks that each Pokémon can learn its moves, and writes `G/data/rift-data.json` (moves, base stats, types; at most 12 kB). It is imported into the lazy chunk: no loader, no `sw.js` change. A spec compares its stats with `traits.json`.

**Type identities.** `kits.ts` sets the shape per move; the table shows the default. The effect applies to every damaging move of that type.

| Type | Shape | Effect |
|---|---|---|
| Normal | cone | every 4th hit crits |
| Feuer | cone | burns |
| Wasser | lane | pushes 1.5 tiles |
| Elektro | shot | jumps to 2 foes within 3 tiles, 50 % |
| Pflanze | patch | slows 30 %, heals 6 % of damage (drain cap) |
| Eis | fan | chill |
| Kampf | dash | interrupts wind-ups |
| Gift | patch | poisons |
| Boden | ring | slows 30 %, 60 ticks |
| Flug | dash | passes through foes, dodge cooldown −10 |
| Psycho | shot | homing, confuses 60 ticks |
| Käfer | fan | homing, pierces 1 |
| Gestein | blast | crack: +15 % damage taken, 180 ticks |
| Geist | lane | ignores walls |
| Drache | lane | +6 % per hit in a row, at most 5 |
| Unlicht | cone | +50 % on foes winding up |
| Stahl | cone | shield 3 % max HP per cast, at most 15 % |
| Fee | ring | target deals −25 %, 120 ticks |

| Status | Foe | You |
|---|---|---|
| Burn | maxHp/96 every 30 ticks for 180; deals −20 % | same loss only |
| Poison / toxic | maxHp/96 or /64 every 30 ticks for 360 | same |
| Paralysis | 50 % slower, 180 ticks | 30 % slower |
| Freeze (3 chill) | stopped 60 ticks | 40 % slower, 90 ticks |
| Sleep | 120 ticks, ends on hit, that hit ×1.5 | not used |
| Confusion | wanders | not used |

- Each loss is at least 1 HP and falls on `(tick + index) % 30 = 0`, so refreshing never delays it. Statuses refresh, never stack.
- After a full stop, a foe is immune to stops for 240 ticks.
- **Bosses:** a quarter of the damage over time, no stops, at most 30 % slower.
- **You never lose control.** Type immunities come from `canApplyStatus(status, types, 'none')`.

## 5. Foes, warnings, waves

| Archetype (from zone) | Points | HP | Speed u | Attack, power | Warning / pause in ticks |
|---|---|---|---|---|---|
| Schwärmer (1) | 1 | 60 | 60 | circle 0.8, 40 | 36 / 90 |
| Renner (1) | 2 | 140 | 56 | lane 5×1, charges, 65 | 42 / 150 |
| Schütze (1) | 2 | 110 | 40 | shot 85 u/tick with aim line, 30 | 36 / 165 |
| Werfer (2) | 3 | 150 | 36 | circle 1.5 on your spot, 70 | 54 / 150 |
| Wächter (2) | 4 | 320 | 32 | cone 90°, 90; frontal damage −60 % | 48 / 120 |
| Rufer (3) | 5 | 220 | 36 | calls 3 Schwärmer | 72 / 300 |

HP per zone ×1 / 1.4 / 1.8.

- **Central rule:** each area is both the picture of the warning and the hit test. **No contact damage.** Only announced attacks and visible shots hurt, and no warning is shorter than 30 ticks.
- **Fairness:** foes start attacks only within ±4.75 tiles horizontally and ±4.25 vertically of you, a box visible at 320 px and in landscape. At most 2/3/4 foes wind up at once per zone, plus one Schwärmer.
- **Waves:** `36 + 3*room` points (room 0–14) in three waves. The next starts at ≤ 20 % of its points left or after 720 ticks. Spawn rifts show for 45 ticks, at least 3 tiles away.
- **Alive at once:** 10/14/18; swarm rooms in zones 2 and 3: 28. Eighty is only the engine and probe requirement.
- **Elite room:** 60 % of the budget plus one Renner or Wächter with HP ×4 and one modifier (faster warnings, shield, or splits into Schwärmer).
- **AI** thinks every 4th tick, staggered by index. It has no path search, so templates may not have dead-end pockets (spec).
- **Look:** foe areas are orange-red with a white-and-dark outline, hatching and a fill that grows until the hit. Yours are pale blue, dotted, unhatched. The attacker shows „!“, and a sound plays.

```ts
// G/rooms.ts, D-4: needs neither RiftState nor buildMap
export function roomSpec(o: Pick<RoomSpec, 'room'|'kind'|'risk'|'warnPct'>, seed: string): RoomSpec;
```

**Settled in D-4:**

- **Waves:** at most 2 Renner, 1 Schütze, 3 Werfer, 2 Wächter and 1 Rufer per wave; draw weights 6 for Schwärmer, 2 each, 1 for Rufer. A Rufer calls at most 4 times. Swarm rooms are 1 in 4 fights of zones 2 and 3.
- **Elites** (`elite` on the wave foe): swift ones warn at 70 % (never below 30 ticks), shield ones have 30 % HP on top, splitting ones leave Schwärmer. Zone 1 has Renner only.
- **A room without waves is a stage:** foes walk but never attack, and it never clears. Bosses only walk until D-6b.
- **Steering and attacking use the same view** (`seesYou`, 128 u wide), or foes freeze at wall edges. Foe column `side` is the side of a pillar and the pause after turning round.
- **Spawn rifts** live in the area pool as `RIFT_SHAPE` 5, outside `AREA_SHAPE`. New events: `warn`, `guard`, `wave`, `cleared`.
- **Five zone-1 fights, simple bot, 3,000 untuned seeds:** Pikachu 74.8 %, Bulbasaur 78.9, Charmander 74.9, Squirtle 77.9, Eevee 86.4, Riolu 80.8; the good bot wins all. Rooms take 27–33 s.
- **The bot decides the level:** with `LATE` 12 the same kits win 25–45 %, with 0 nobody wins. So the numbers compare rooms and kits, not players. Tune on one seed prefix and report on another.
- **Open for D-6b:** in zones 2 and 3 the 18 kits lie far apart (good bot 2.5–100 % over four fights without boons).

## 6. Boons and items

`buildMap` picks four of six families per run. Boons are data with a closed effect list, not callbacks. A duplicate raises a boon to ★2 (×1.5). Sets count different boons of one family.

| Family | Attack 1 | Attacks 2–4 | Dodge | Passive | Set 2 | Set 4 |
|---|---|---|---|---|---|---|
| Feuer | burns | leave a fire patch | fire trail | +20 % vs burning | burn twice as long | burning foes burst on defeat |
| Elektro | +1 jump | +2 jumps | next hit paralyses | cooldowns −10 % | jumps deal 100 % | bolt every 300 ticks |
| Eis | +1 chill | +2 chill | ice ring | +25 % vs slowed | freeze +30 ticks | frozen foes shatter |
| Wasser | pushes | +25 % area | wave behind you | wall hit +20 damage | push ×1.5 | every 3rd attack sends a wave |
| Pflanze | heals 1 per hit | slow 45 ticks | seed patch | max HP +12 % | healing +30 % | once per run: back up at 30 % |
| Gestein | +15 % damage | stun 20 ticks | 5 % shield | damage taken −10 % | shield +5 % | broken shield stuns nearby |

**Items** (up to four, each once)

- Leben-Orb: damage +20 %, −1 HP per attack 2–4
- Überreste: 1 % per 5 s
- Scope-Linse: crit chance doubled
- Fokusgurt: once per room, stay at 1 HP
- Flinkklaue: cooldowns −10 %
- Großlinse: area +20 %
- Muschelglocke: heals 3 % of damage (drain cap)
- Metronom: same attack +8 %, up to 5×

**Decided before D-5** (numbers in `G/boons.ts` and `G/items.ts`):

- **★2** is half as much again, rounded up. A set counts different boons, whatever their rank.
- **Attacks of a boon** (patch, trail, ring, wave, burst, bolt) have power, type and the effect of their type like a move, with your better attacking stat and no STAB. They count as sources from 4 on, never set off another boon, cost nothing and are left out when the pool is full. Only the burst of Fire can set off the next one, because its type burns.
- **Jumps** work with every type and hit for 50 %; Electric keeps its own two.
- **Fire, attack 1** also makes your burns stronger, so that a Fire attack gains something. **Ice, passive** counts slowed, chilled and stopped foes. **Rock, set 2** gives a shield at the start of every wave, so set 4 always has one to break.
- **Offers skip what cannot work:** more damage to burning, slowed or pushed foes is offered only if your Pokémon or your build can burn, slow or push.
- **Percentages** of one kind are added, those of different sources (build, comforts, help, risk) multiplied. Cooldowns never go below 60 %.
- **Focus Sash** works once per room and before Grass set 4, which works once per run. Neither saves you from yourself, because recoil and Life Orb never take the last HP.

**Settled in D-5** (the two tables above are the plan, the tuned numbers are in `G/boons.ts` and `G/items.ts`):

- **How it is measured** (`src/testing/rift-measure.ts`): the effect is the larger of "deals more" and "loses less" per tick over 40 fixed fights. Boons at ★1 and items 3–30 %; sets as whole builds (four boons at ★1) at most 60 % with the simple bot, the good bot and the "roller", who rolls whenever foes are near.
- **Missed, to be settled in D-6b over whole runs:** the full Grass set (about 67 % with the good bot, 62 % with the roller; `grass-first` 5/8 would bring it to about 54 %) and `electric-dodge` with the good bot (0.8 ±3.2 %; 15.7 % with the roller).
- **All dodge boons share one pause** of 240 ticks (`DODGE_BOON_EVERY`). Each patch or trail exists once; a new one replaces the old. Rock, dodge, fills the shield up to its own value, whatever the set allows.
- **Foes that are pushed or stopped do not get ready to strike** meanwhile, but only if you own a boon that holds foes up. The fire patch of attacks 2–4 strikes once.
- **No fraction is lost:** burn bonuses are spread over the losses by the clock, healing bonuses are applied in `heal()` only, which keeps the remainder in `healFrac`. Shell Bell counts jumps, but not burns, poison or walls.
- **Boon attacks** never set off boons that work per attack, Life Orb, `castCount` or Metronome. With fewer than 6 free areas they are left out. Areas with `source >= SLOTS` belong to boons (`G/boon-moves.ts`).
- **World:** `spare2` is now `boltT`; `WORLD_SIZE` did not change. `w.rng` is `FightLuck`, the same numbers as `SeededRng` without garbage. Events 19 `sash` and 20 `revive`. `h[H.revived]` has to be carried to the next room (D-6a).
- **Offers:** they never repeat a card of the offer before, apart from the heal of the hurt. ★2 cards after a boss, also a third boon. Heals of 20 and 15 % are the last resort. Four items are known from the start: Leftovers, Focus Sash, Quick Claw, Wide Lens; the camp sells Life Orb with Shell Bell and Scope Lens with Metronome.
- **Cards** (`F/offer/`): a section of the page, not a `pvModal`, so that the gamepad stays with the input hub (level `menu`). They count after 500 ms without a press, at most 2 s; the A button takes only what the d-pad chose. The page fetches their chunk itself (`load-cards.ts`) before it shows them, because a failed `@defer` never tries again. Give them their offers from a `computed`: a new array is a new offer.
- **Picture and sound:** `RiftView.ticked(w)` gets every tick, because events are gone after the next one. On the floor yours come first, then spawn rifts, then warnings. Only elites have bars. At most four sounds at once.

**Offer:** one boon from a family you own, one from another, one item. The third becomes a 25 % heal below 40 % HP, or a boon once four items are held. Every card shows icon, family name, one sentence and „Set 1/2“. Nine offers follow fights, two follow bosses (★2), special rooms add up to three.

```ts
// G/offers.ts, D-5
export function rollOffer(s: RiftState, families: readonly FamilyId[], seed: string): readonly [Offer, Offer, Offer];
```

## 7. Run

| Zone | Theme | Boss, HP | Patterns (warning ticks) | Below 50 % |
|---|---|---|---|---|
| Blütenwiese | `route-1` | Relaxo, 3000 | circle 2.5 (66); ring (72) | slams twice |
| Kristallhöhle | `DEPTHS` | Stahlos, 5400 | three lanes (60); cone 120° (54) | crossed lanes |
| Sternenkrater | `starfall-crater` | Giratina, 8000 | lanes (54); rings with changing hole (66); calls 4 Schwärmer | two patterns, 30 ticks apart |

- Boss patterns have power 90–110 and are followed by a 60-tick opening. A phase change clears areas and shots. A test proves a reachable safe tile for every pattern.
- **Zone path:** fight → door (fight or elite) → door (two of shop, rest, riddle) → door (fight or elite) → boss. Doors show icon, word and reward.
- **Shop:** „Funken“ (fight 10, elite 20, boss 30) buy a boon (30), a 30 % heal (20) or a new offer (10). They end with the run.
- **Rest:** heal 35 % or raise one boon.
- **Riddle:** „Welcher Typ trifft Wasser doppelt?“ Three answers, no timer. Right gives a boon, wrong 10 Funken.
- Doors, shop, rest and riddle are DOM cards, not simulation.

| Time budget | Seconds |
|---|---|
| Fights, 40 + 50 + 50 per zone | 420 |
| Bosses, 55 + 65 + 80 | 200 |
| **Simulated: 37,200 ticks** | **620 = 10:20** |
| Cards per zone: special room 20, offers 24, doors 12, transitions 10 | 198 |
| **Run** | **818 = 13:38** |

Wave health is about 2,200–2,800, 4,400–5,200 and 7,400–8,400 HP per fight. The starting kit deals about 84 damage per second on paper. (D-3a: the 18 real kits deal 97–152, median about 115, so D-6b checks these HP values first.) Builds must reach about ×1.3 in zone 2 and ×2 in zone 3; D-5 and D-6b confirm this first.

```ts
// G/map.ts, G/run.ts, G/parse-run.ts, D-6a
export function buildMap(seed: string): RiftMap;
export function newRun(o: Pick<RiftState, 'species'|'risk'|'assist'|'perks'|'daily'>): RiftState;
export function reduceRun(s: RiftState, a: RiftAction, seed: string): RiftState;   // every change raises rev
export function parseRun(raw: unknown): RiftState | null;
```

**Decided before D-6a:**

- **`room`** counts 0–14, five per zone: fight, fight or elite, special, fight or elite, boss. `RiftMap.doors[room]` holds the kinds to choose from (one entry = no choice), `path[room]` the chosen index, so `path.length === room + 1` in every phase but `fork`. In `fork` the state still has the room that is done; `door` enters the next one. A room without a choice is entered at once.
- **Cleared:** Funken 10/20/30 and Risssplitter 2/4/(5, 15, 25) for fight, elite, boss; then the offer. The last boss ends the run with `won`.
- **`rerolled`** counts the new offers at this place and is 0 at the next. After a fight `perks.rerolls` of them are free, every further one costs 10 Funken.
- **Shop:** three cards (stream `shop`; boons and items, never a heal) for 30 each, 30 % heal for 20, new cards for 10, as often as the Funken last. Buying a card also lays out new ones (`rerolled` + 1), so nothing has to be stored. `buy` 0–2 is a card, 3 the heal, `reroll` new cards, `skip` leaves.
- **Rest:** `rest` 0 heals 35 %, `rest` n raises the n-th boon of `build.boons` that is at ★1.
- **Riddle:** three questions on the type chart (twice, half, no effect), one right answer of three. Right leads to an offer in the same room, wrong gives 10 Funken and goes on. The page says at once which answer was right.
- **Every heal between rooms** goes through one function: percent of the maximum, times `healPct` (Grass set 2, later risk 4), at least 1, never above the maximum. Cards and buttons show the result in HP, not the raw percentage alone. When the maximum rises, you gain the same amount.
- **Actions that do not fit the phase,** cost more than you have or point nowhere return the same object and leave `rev` alone.
- **`resume`** counts `restarts` and `roomRestarts` in phase `room` only. In the Tageslauf the second restart of a room halves the HP you entered with (at least 1), the third is a defeat.

**Settled in D-6a:**

- **`path.length === room + 1` in every phase,** also in `fork`, because the state still has the room that is done.
- **Loading takes two steps:** `parseRun(raw)` repairs what is possible in that room and gives null for a wrong phase, room, path or species. `fitToSeed(s, seed)` then sets the exact Risssplitter, drops boons of foreign families and limits the HP; null means there is no run. D-7 calls both. A `rev` above `COUNT_MOST` becomes `room`, so a damaged save never beats a good one in another tab.
- **`skip`** leaves the shop and a rest. After a fight you must take a card. The shop refuses a heal at full HP; `rest` 0 is accepted there, so nobody gets stuck.
- **Free new cards** count in every `offer` phase, also after a right riddle, never in the shop.
- **Riddles:** the seed decides which zone asks which of the three questions, so none repeats in a run. "Half" never offers a type without effect.
- **Every heal is shown in HP,** before and after. The door of a rest says when it would bring nothing.
- **A countdown also runs after a new picture,** and it waits while the picture is gone. Since D-8 that also holds for a picture that comes back by itself.
- **During a run the page never reloads by itself,** because nothing is saved yet. D-7 can change that in `onFailure` of `rift.ts`.
- **Not built yet:** the bonus of the risk levels on Risssplitter (when settling, D-10). In boss rooms an elite room stands in until D-6b (`withFoes()` in `run/run-course.ts`).
- `tools/rift-sim.mjs --runs` plays whole runs through all 15 rooms.
- **Size:** about 112 of 120 kB transferred for the whole route. D-6b and D-7 must save elsewhere what they add, or load it later.

**Decided before D-6b:** (this replaces boss HP, patterns and powers in the table at the top of section 7, the boss clamp in section 4 and the bot lines in section 13; all numbers were measured with a prototype on the D-6a rules)

- **Boss clamp:** every type effect between you and a boss lies in **0.8–1.5, in both directions** (`EFFECT_LIMITS.boss`). Your defences count normally; of the boss both defences count as their mean, `idiv(def + spDef, 2)`. Reason: with 0.67 Pikachu needs 1.7–1.9 × the median for Giratina, and with separate defences Corviknight 1.63 × for Steelix.
- **No boss calls foes.** Called Schwärmer never hit anybody (0 hits in all fights measured, fewer than one bite per fight), called Schützen let even the perfect bot lose 2–7 % of the fights. So a boss room holds one foe, and the contract line "calls 4 Schwärmer" is gone.

| Boss | HP | Speed | Walks between patterns, phase 1 / 2 | Order in phase 1 | Order in phase 2 |
|---|---|---|---|---|---|
| Snorlax | 6700 | 36 | 48 / 30 | slam, slam, quake | slam→slam2, quake |
| Steelix | 6800 | 44 | 36 / 18 | lanes, cross, tail | lanes→cross, tail |
| Giratina | 13400 | 48 | 18 / 6 | star, ring, star, disc | star→ring, star, ring→disc |

| Pattern | Id | Shape (u; tile = 1024) | Warn / least | Power, type | Starts if you are within |
|---|---|---|---|---|---|
| slam | 1 | circle 2560 on your spot, he lands there | 66 / 60 | 100 normal | 9 tiles |
| slam2 | 2 | circle 2048 on your new spot, he lands there | 60 / 60 | 90 normal | always |
| quake | 3 | ring 5120, hole 2048, around him | 72 / 60 | 90 ground | 4.75 |
| lanes | 4 | 3 lanes from him, 10240 long, half width 512, at you and ±32 | 60 / 54 | 100 ground | 8.5 and `seesYou` |
| cross | 5 | 4 lanes from **your** spot, 6144 long, half width 512, at heading + 32 + n·64 | 60 / 54 | 90 ground | always |
| tail | 6 | cone 3072, half angle 43 | 62 / 60 | 110 steel | 3 and `seesYou` |
| star | 7 | 6 lanes from it, 9216 long, half width 460, one at you, `idiv(n·256, 6)` | 54 / 50 | 90 ghost (goes through pillars) | 8.5 |
| ring | 8 | ring 5632, hole 2816, around it | 66 / 60 | 90 dragon | 5.25 |
| disc | 9 | circle 2432 around it | 66 / 62 | 90 dragon | 2.75 |

- **Warning** = `max(least, idiv(warn · warnPct, 100))`, set on `windup` and `windupMax` after `startFoeArea`. The column "least" keeps **18 ticks to stand still** for the slowest Pokémon (75 u) everywhere, also at risk 5.
- **Arrow `→`** = two parts. The second is laid when the first hits (slam→slam2), 30 ticks after the first began (lanes→cross) or **42 ticks** after it (star→ring, ring→disc). With 30, whoever takes the shortest way out of the ring is caught in 0.9 % of the ring→disc cases; with 42 nowhere.
- **Aim:** always you, at the moment a part is laid. Nothing turns or follows afterwards. The order is fixed; bosses use no luck. All parts are physical or special as `foeSheet` says.
- **Fairness box:** it does not hold for bosses (written exception to section 5): what can hurt you always starts at or passes your own place, so you see it. A boss needs 6 free areas to start; otherwise it tries again in the next tick.

| Constant (`G/bosses.ts`) | Value |
|---|---|
| Radius | 900 u (as in `collide.ts`) |
| Place | middle of tile `(w−1−spawnX, h−1−spawnY)` |
| Arrival | rift (`RIFT_SHAPE`) from the first tick for 60, then the boss steps out and looks for 60 |
| `far` for `steer` | 1.25 tiles, near 0 |
| `OPENING` after the last hit | 60, stands still, then walks as in the table |
| `PATIENCE` | 60: if the next pattern does not reach for so long, the one after it is next |
| `LEAP` | the last 24 ticks of slam and slam2 |
| Opening after the change of phase | 60 |

- **Columns, no new one:** `pattern` = id, `phase` 1/2, `step` = place in the order, `t` = ticks to the next part or the hit (idle: patience), `cd` = opening + walk (above "walk" it stands, below it walks, at 0 it starts). `state` gets the value **4 = leaping**. Header: `wave` 1 once the rift is open, `waveT` = age. `WORLD_SIZE` stays.
- **When** (`runBoss` in place of `think`, every tick, only while `aliveMax > 0`, so demo stages stay stages): idle at `cd` 0 → set `t` to 60 once, then ask every tick whether the pattern of `step` reaches; steer every 4th tick. Warning: at `t` 0 lay the second part, or stand, `cd` = 60 + walk, `step` + 1. If a second part finds no place, wait until the first has hit, then go on as after a hit.
- **Leap:** in each of the last 24 ticks `x += idiv(goal − x, t + 1)`, the same for y, straight over pillars. Goal = middle of the circle = your spot, moved into the room by 900 u and, if a wall is in the way, the nearest fitting place: 8 directions, steps of 128 u, at most 2048. Give it back in two module variables, not in an array. He can be hit all the time.
- **Change of phase** at the end of the tick in which HP ≤ half and he is not leaping (then right after the landing): all areas and shots of foes go, `phase` 2, `step` 0, `cd` = 60 + walk. New event `EV.phase` 21, value 1 when the boss steps out, 2 here. **Risk 5:** he comes in phase 2, without a change.
- **End:** when the boss falls, the room is `cleared` in the same tick. If you fall in the same tick, you are `down`.
- **Your effects on a boss:** burn and poison **1/8** (`BOSS_PART` 8; at 1/4 `fire-first` alone saved 24 % of the Steelix time, now 14 %), stops become 30 % slower for the same time, slow works on walking only, push, confusion and interrupt do nothing. Crack, weaken, burn −20 % and Dark +50 % work.

**Constants outside the bosses**

| Constant | Old → new | Why |
|---|---|---|
| `ZONE_MODIFIER` | .6 / .72 / .84 → .6 / .72 / **1.4** | with the sensible bots below the walker won 87 ±3 % with the old constants |
| `RECOIL_CAP_PCT` | 10 → **3**, everywhere | one Double-Edge could cost a tenth of the HP; no special rule for bosses |
| Steel shield per cast | 3 % up to 15 % → 3 % **up to 3 %** (`STEEL_MOST`; Rock keeps `shieldMost`) | steel kits won too often standing still |
| `DRAIN_CAP_PCT` | 4 → **3** | the same, for Clefairy |
| `grass-first` | 7/11 → **4/6** | sets at most +20 |
| `grass-passive` | 8/12 → **5/8** | the same |
| `grass4` | 25 → **10** | the same |
| `electric2` | 90 → **70** | the same |
| `LEFTOVERS_EVERY` | 300 → **600** | +19 ±3 points before (balance report) |
| Shell Bell | 1 % of the damage → **1 HP per 600 damage** (`ITEM_VALUES` 600; hundredths = `idiv(damage · 100, 600)`, added to the drain of the move, cap as before) | +50 points before (balance report) |
| Life Orb | pays only with **attack 4** | −18 ±2 points before (balance report) |
| `water-first` | pushes only foes whose middle is within **1.5 tiles** | −11 to −14 points before, −3 ±3 now; likely because it pushed foes out of reach (cause not proven) |

- Thrower power stays 70 and the budget, zone HP, attackers and pauses stay: with the bots below they were not the cause.
- **Kits**, six; the other twelve stay:

| Kit | Moves (changed parts bold) |
|---|---|
| Pikachu | electroweb/fan, brick-break/**cone**, thunderbolt/**lane**, play-rough/**blast** |
| Charmander | ember/**fan**, flame-charge/**ring**, dragon-pulse/lane, fire-blast/blast |
| Eevee | swift/fan, **bite/cone, shadow-ball/lane**, hyper-voice/ring |
| Lucario | force-palm/shot, extreme-speed/dash, aura-sphere/**blast**, dragon-pulse/lane |
| Crobat | **wing-attack/fan, steel-wing/ring**, sludge-bomb/patch, heat-wave/**cone** |
| Gengar | acid-spray/**fan**, **shadow-ball/lane, dazzling-gleam/ring, sludge-bomb/patch** |

  (Bulbasaur, Squirtle and Lucario keep a dash; the free six still play differently, every shape has at least 3 users.)

**Bots** (`src/testing/rift-bot.ts`)

- **`LATE` by size:** the simple bot leaves a warning when the slowest Pokémon can still get out of its middle: `max(15, ceil(way / 75))`, way = a + 300 for a circle, b + 300 for a lane, `idiv(a−b, 2)` + 300 for a ring, `idiv(a, 2)` + 300 for a cone. For the bite that is the old 15, so zone 1 does not change. It is the old meaning, written down for every size, and still no tuning knob. `--late N` keeps meaning a fixed number.
- **Button rules** for both bots in whole runs: no dash while a warning that is at least 12 ticks old lies within 3.5 tiles + min(a, 5 tiles) of you, and no move with recoil below 60 % HP. Without them kits with dashes and recoil look much weaker than they are. The D-4 check (zone 1) is played **without** them.
- **In boss rooms** both bots try 16 ways, cut at walls, with a stop every half tile, and take the fewest hits, then the shortest walk; standing counts too.
- **The "walker"** = good bot with the button rules that never dodges. **It stands for a good player.** The good bot with dodge only proves fairness, because every pattern can be walked out of.
- Choices in a run: random door, random card (a heal if one is offered), 7 of 10 riddles right, all from the seed.

**D-6b is done when** (replaces the list in section 13): 500 runs per bot, other seeds than those used for tuning

| What | Limit | Prototype |
|---|---|---|
| Good bot | at least 95 % | 98.6 ±0.5 (504 runs) |
| Walker | **65–85 %** (was 60–80 for the good bot) | 82.4 ±1.0 |
| Simple bot | 15–35 % | 20.5 ±1.0 |
| Every kit, walker | no kit more than 15 points below the average; above it is only reported | **not met yet:** the limit is 67.4; Pikachu 63 and Gengar 66 (±5 each) lie just below |
| Boss time, good bot | median 50–60 / 58–70 / 72–90 s; slowest kit at most 1.6 × | 54 / 61 / 79 s, 1.32 / 1.42 / 1.47 × |
| Fight time of won runs | 9–11.5 min | 9.4–9.8 |
| Boons and items, simple bot, 288 pairs | at most +12, sets at most +20, both plus one standard error | items up to about +8, boons up to about +11 ¹; sets by seed set Fire +10 to +16, Electric +10 to +23, Rock +16 to +24, all ±3; Grass +21 ±3 (one seed set) |
| Standing still with all buttons, 30 seeds per kit | at most 1 of 5 for any kit, 3 % over all | 1.5 / 0 / 0 %, worst Scizor 6 of 30 on Snorlax: **on the limit** |
| D-4 check without button rules | 70–**92** % for the free six (was 90) | 90.6 ±0.8; Eevee went from 86 to 99 with its new kit |

¹ Partly measured before the last small changes (`grass-first` 4/6, `grass-passive` 5/8, `electric2` 70, the new kits of Eevee and Gengar).

- **Changed after seeing the numbers,** so the next reader can judge it: the good player is now the walker, its band is 65–85, the D-4 limit is 92, and a kit may be *better* than average + 15 (Corviknight, Clefairy).
- **Safe tile test** (`bosses.spec.ts`): hero 75 u, walking only, real wall code. For every pattern and pair, warnings at 85 and 100 %, hero grid 1 tile, boss grid 1 tile: a way out after 18 ticks of standing. For the pairs also "the person": stand 15 ticks, shortest way out of part one, stop, 15 ticks after part two the shortest way out of all that is left. The full half-tile grid takes about a minute and belongs into `rift-sim`.
- **Boss bar and arrow:** the boss is outside the fairness box for up to half of the time if you keep 6 tiles away. The page shows a bar at the top with name, HP and a mark at half, and an arrow at the edge of the picture while the boss is off screen.

**Settled in D-6b** (only what differs from "Decided before D-6b" or must be known):

- **Steelix:** `tail` is a circle of 2432 around itself, warn 72, reach 2.75 tiles, no sight needed (a cone let you win by circling blind). `lanes` lie at you and at ±44, because the outer ones never met anybody further out. Powers: lanes 90, cross 80, tail 100.
- **Snorlax:** phase 1 is slam, quake (never two leaps in a row); the hole of the quake is 1792.
- **Giratina:** new `star2` (id 10), five Ghost lanes from **your** spot: 6144 long, half width 460, turns 26/77/128/179/230, warn 54, power 90. Phase 2 is star→ring, star→star2, ring→disc.
- **Least warnings:** slam 64, quake 70, lanes 56, tail 71, star 52, star2 52, disc 65. **Pairs:** lanes→cross after 34 ticks, star→ring and star→star2 after 42, ring→disc after 48. The two parts must be different patterns, because a pair is recognised by the id of its second part.
- **Proof:** `rift-sim --proof` checks grids 443, 512 and 700, pairs at warnings of 85, 100, 130 and 160 %. Longer warnings do not make a pair safer, because the time between its parts is fixed. `boss-proof.spec.ts` keeps the narrowest places found, `boss-blind.spec.ts` the blind ways.
- **`ZONE_MODIFIER`** of zone 3 is 1.75 (was 1.4).
- **`water-first`:** attack 1 breaks off attacks of foes within 2.5 tiles that are winding up, and pushes those foes. A push alone was worth nothing. **Rock set 2** also gives its shield once when the boss steps out.
- **Kits:** Pikachu thunderbolt/ring; Crobat heat-wave/ring; Clefairy water-pulse/fan instead of flamethrower/cone (its voice stays a ring: as a fan it beat Snorlax standing still); Gengar acid-spray/fan, giga-drain/shot, shadow-ball/lane, sludge-bomb/patch.
- **Page:** the call band stands on the other side of you than the boss, a hint line follows for 4 s, the arrow steps aside when it would cover you, and the pause menu lies above all of them.
- **Measured** (seeds finM, finN, finO): good bot 99.7, walker 84.2, simple 17.3 %; bosses about 54 / 61 / 80 s; sets Rock +17, Electric +16, Grass +15. The walker is just below its limit of 85 %, so do not make the run easier.
- **Open:** (1) walking blindly round the room of Steelix, 3 tiles from the middle, wins 53 % from 75 % HP and 69 % from full HP, circling it 17 to 31 % from 75 %; Snorlax round the room 35 % from 75 % HP. (2) The walker almost never loses to a boss; runs end in rooms 10 and 11. (3) The simple bot hardly ever wins with Marowak, Tyranitar, Squirtle, Eevee, Dragonite, Metagross and Mamoswine, and wins about 75 % with Clefairy: watch beginners with these first. (4) Mamoswine is on the kit limit with the walker. (5) Whole runs at risk 1 to 5 are not measured (D-10).

## 8. Saving

- `Session<RiftState>`, `v: 1`, under 2 kB. Save on entering a room and after every action, never mid-room.
- **Two slots:** free runs use `modes:rift:run`, the Tageslauf a new `modes:rift:dayrun`. `run`, `saveRun` and `clearRun` in `ModesStore` get an optional last parameter `slot: 'run'|'dayrun' = 'run'`; other modes do not change.
- **Other tabs:** as in `daybook.service.ts`, a stored run with another seed or a higher `rev` wins, and the page says so. A missing stored run was ended elsewhere.
- **Run id = `Session.seed`.** Free seeds are random, from the service.
- **Settling**, under one Web Lock. A crash can lose coins once, but never pays twice:
  1. Tageslauf only: `finishDaily`; if true, `award`.
  2. One `updateMeta` write adds Risssplitter, wins and the seed to `settled` (last 16), unless it is there already.
  3. `clearRun`.
- **Reload:** same room, waves and entry HP; `restarts` shows in the result. `resume` is saved before the room starts.
- **Tageslauf reload:** the first restart of a room is free, since phones close tabs. The second starts at half the entry HP, the third is a defeat. The resume dialog says so. `roomRestarts` resets in the next room.
- **Yesterday's Tageslauf** can be finished until a new one starts. Starting one asks first, then closes the old run: Risssplitter are banked, no coins.
- Maps, waves and offers are derived, not stored. An unknown boon or item id is dropped; an unknown species ends the run cleanly.
- A hidden tab, blur or lost WebGL context pauses at once. Resuming counts 3-2-1.

## 9. Picture

```ts
// F/render/rift-view.ts
export interface RiftView { mount(host: HTMLElement): Promise<void>; load(zone: 0|1|2, species: readonly number[]): Promise<void>;
  setRoom(room: RoomSpec): void; draw(w: World, alpha: number): void; resize(): void; destroy(): void }
```

- Pixi types never enter G. Copy the lifecycle of `pixi-overworld.ts`: lazy `pixi.js/unsafe-eval`, context loss, hidden pause.
- `F/room-map.ts` (pure, tested) turns a `RoomSpec` into a `MapDef`. `buildScene` gets an optional third parameter `theme`; `DEPTHS` is exported.
- **Coverage:** only `src/app/features/rift/render/**` joins `coverageExclude`. Loop, controls, service and pages stay measured.
- **Layers:** room `below` → area fills → shadows → y-sorted figures → room `above` → shots and effects → area outlines (60 %) → numbers (at most 24).
- Zoom `clamp(floor(min(w,h)/160),2,4)`: 11.7 tiles wide at 375 px, 10 at 320 px.
- **Figures:** front sprites cropped into one canvas atlas per zone; mirrored, with shadow, 2-px hop, lean during wind-up and white flash on hit. Bosses are double size. If missing after 4 s or offline: a drawn blob with type colour, type symbol and archetype sign.
- Areas are pre-rendered textures on sprites. No `Graphics` is rebuilt per frame.
- `HeavyAssetPolicy.lean()` sets resolution 1. Slow frames drop particles, then numbers, then resolution, never warnings.
- Reduced motion: no shake, flash, hop or particles. Without WebGL, `<pv-state>` explains it and links to „Spielen“.

**Budget (375×812, 4× CPU, 80 foes):** simulation ≤ 1.5 ms per tick, average ≥ 58 fps, frame p95 ≤ 20 ms. Lazy route ≤ 120 kB **transferred** without Pixi, all chunks of the page counted (D-5: about 98 kB gzip with the cards; the cards load on their own). Start bundle limits do not change.

**Settled in D-2a:** You are drawn a second time over the crowd (70 %, front half of the ring) and an arrow above your head lies over everything, in every view and quality. Decoration in cave and crater is flat, so only pillars look solid. An even slow beat (30 Hz screen) keeps full quality; savings that do not help are taken back. A lost graphics context shows a sentence and after 5 visible seconds the `failed` state; a retry goes on in the same world. Measured at 4× throttling with 80 foes on a quiet computer: 59–60 fps, p95 16.8 ms, 0.3–0.4 ms per tick. A busy computer misses it, so `perf-rift` prints the load.

## 10. Controls and HUD

The run is a fixed full-screen layer between `--z-sheet` (80) and `--z-modal` (100). Header, footer and navigation are `inert`, scrolling is locked, `touch-action` is `none`.

| | Move | Attacks 1–4 | Dodge | Pause |
|---|---|---|---|---|
| Keyboard | WASD / arrows | J K L I or 1–4 | Space | Esc |
| Gamepad | left stick / d-pad | A X Y RB | B | Start |
| Touch | floating stick | 4 buttons | button | top right |

**Touch cluster** (px from the right and bottom safe edges, gaps at least 12 px). It is 170 × 208 px, so 320 px leaves 150 px for the stick.

| Control | Diameter | Centre |
|---|---|---|
| Attack 1 | 76 | 58, 78 |
| Dodge | 60 | 134, 52 |
| Attack 2 | 56 | 142, 122 |
| Attack 3 | 56 | 104, 180 |
| Attack 4 | 56 | 36, 172 |

- **Stick:** left 45 % of the lower 55 %, ring 112 px, dead zone 10 px. One pointer per control, with `setPointerCapture`.
- **Camera:** you stand at 40 % height in portrait, so the fairness box stays above the buttons; 50 % in landscape.
- „Seiten tauschen“ mirrors everything. Safe areas are respected.
- Attack 1 fires automatically by default on touch, not on keyboard. The host sets the input bit.
- **HUD (DOM):** HP bar with number, room dots, Funken, 44-px pause button, boss bar, status icons with text. Attack buttons show type symbol, sweep and seconds. At most 10 updates per second.
- **Additive input changes:** `InputContext.releaseKey?(key: string)`; `PadState.ax`, `ay`, `held` (button bitmask). `RiftInput` registers at level `overworld`.

**Settled in D-2b:** After every pause, search or lost window focus a countdown of 3 × 0.6 s runs, also with reduced motion; it is a digit outside the fairness box and never runs while the window has no focus. „Weiter“ puts the focus on the heading, because Space on the pause button would open the menu again. On touch every finger can press pause, „Weiter“ and „Verlassen“, also while another one holds the stick. Attack 1 fires by itself only while foes are alive. Buttons held when a menu closes count again after they were released. `pv-rift-hud` has a free slot for room dots, Funken and the boss bar; `swap` in `rift.ts` mirrors everything (option since D-8).

**Settled in D-8:**

- **A start page comes before the first room** of a real run: Start, Options, Back to Play, and the honest sentence that the fights cannot be played with a screen reader. Demos (`?zone`, `?boons`, `?probe`, `?offer`) skip it, "Play again" does not show it again. D-7 can put the choice of the Pokémon there. A script that opens `#/rift` has to press "Start the run"; the buttons do not count for the first 0.5 s.
- **Options** open from the start page, the pause menu and the result page. They live in `F/options/`, load on the first press, and are saved as `pv:rift:options` (a preference, never part of a run). A damaged value falls back field by field.
- **Until somebody chooses, the device decides:** auto attack is on for touch, the calm view follows reduced motion, vibration follows the setting of the app. A choice always wins.
- **Help enters the run late:** warnings and damage when the next room begins, the tempo with the first tick at that tempo. So `eased` never holds help that was only looked at. No field was added to the state. The action `assist` can raise `rev` in the middle of a room; D-7 must expect that.
- **Tempo** only changes how fast ticks are played. The same inputs give the same hash at 100, 85, 70 and with changes in between.
- **Strong outlines:** white-on-dark rims and hatching, an edge on the growing fill, a ring for your shots and a star for theirs, outlined figures, a sign for every kind of foe. The rims lie above the room but below you, shots and effects; the wide waves of a ghost lane stay on the floor. Without the option the order of section 9 holds.
- **Pictures of areas are destroyed only when the room changes,** because Pixi may still hold them in its last batch.
- **Calm view** drops shake, flash, particles and the CSS movement of the page and draws your own areas weaker. Warnings stay as they are.
- **A picture lost on the start page** is replaced silently; there is no fight to protect yet.
- **Measured** (simple bot, risk 0, 504 runs each): 17.5 % wins at damage 100 %, 39.1 % at 70 %, 77.6 % at 40 %, 41.7 % with warnings 160 %. Repeat with `node tools/rift-sim.mjs --runs --damage 40` or `--warn 160`.
- **Size:** about 117 of 120 kB transferred for the route including the options (3.8 kB, loaded on demand). D-7 has to load the result, the help and the tutorial on demand too.

**Settled in D-7** (public since v3.11.0):

- **Every accepted action is saved at once.** `assist` in the middle of a room keeps how the room was entered, so a reload gives the same room, waves and HP. `parse` cannot see the seed, so the shared course has a second rule `fit(state, seed)` for `fitToSeed`.
- **The outcome of a fight is saved in the tick in which it falls.** The look back of 1.2 s only delays the page. A reload undoes neither a win nor a defeat.
- **The slot is emptied when the result is left,** not right after settling, or a reload could not bring the result back. `settled` (16 seeds) prevents counting twice.
- **An open run is replaced like in the other modes:** save the new one, then bank the old one. A crash exactly between the two loses the shards of the old run; that is the only gap.
- **`quit` carries `ticks` and `kills`** of the room that is left; they count only in the phase `room`.
- **`?seed=` runs live in memory only** and never count. A stored seed over 100 characters is no run.
- **A picture that fails twice reloads the page** when the run is saved. Otherwise the player decides.
- **First win:** `ModesStore.payMilestone` says what was still due, so a cut payment is completed on a later visit.
- **Tutorial:** a room of its own that writes only `taught` into `rift:options`. A hit counts only from close by, or attack 1 would finish the step by itself. Its text box has limits from the screen, so very large text grows only as far as your Pokémon stays visible (14 px at 320 × 568).
- **Diary:** a run that was won or lost counts, one that was ended by the player does not.
- **Good first choice:** Pikachu. Squirtle, Eevee and Lucario are marked "Needs practice" (0 to 5 % beginner wins in the simulation).
- **Size:** the 120 kB hold for what the start page, the first room and the options need: 119.4 kB. With every part that loads on demand it is about 149 kB. D-9 and D-10 must load their pages on demand.
- **`scene.ts` of the Adventure is split:** land and caves stay, houses are in `map-scene.ts`, which the Rift must not import.
- **Not seen yet:** a real phone, gamepad or screen reader; a last boss really fought to its end in the browser.

**Settled in D-9** (the camp):

- **Bosses give 5/15/25 Risssplitter instead of 10/15/20.** A win brings the same total. Before, ending every run after the first boss paid best; now a whole run pays most for every bot, with an empty and a full camp and under four sets of assumed menu times (`rewards.spec.ts`, `docs/economy.md`). The weakest case is a beginner with quick menus: hardly more at the end than after room 10. All 840 take about 12 wins or 25 runs of a beginner.
- **Balance with everything bought** (504 runs per bot, risk 0): simple 20 % instead of 17 %, walker 84 % instead of 83 %, good 100 % instead of 99 %. No rule was changed for it. The bots never use the comfort "new cards".
- **Marks of the twelve** come from 200 runs of the simple bot each: "Good first choice" Clefairy, Gengar and Crobat (51 to 69 %); "Needs practice" Metagross, Mamoswine, Dragonite, Tyranitar and Marowak (0 to 6 %).
- **What was bought counts from the next run on:** the perks are part of the state of a run. `?seed=` runs get nothing from the camp.
- **The lock is kept for 50 ms after the work** (`core/modes/lock.ts`), because in Chrome a lock can reach the next tab before what was written under it: 15 of 36 races between two tabs lost a write before, 0 of 60 now. Sealing a replaced run happens under the same lock. This holds for all modes. `ModesStore.beginDaily` has a lock of its own without that rest.
- **The door to the camp** appears after the first run, not after the tutorial.
- **The camp rests for half a second** after it opens and after every answer, so a double press neither buys twice nor asks for the next thing.
- **The button that starts a run is in sight at every size,** also with 18 Pokémon.
- **Size:** start page, first room and options are at 119.98 of 120 kB. The camp is 10 kB on demand. D-10 has to make room first.
- **Not seen yet:** a real phone, gamepad or screen reader; Safari and Firefox.

**Settled in D-10** (risk levels, Daily Run, collector's book, achievements):

- **Room first:** start page, first room and options went from 119.95 to 112.11 kB by splitting imports; with everything of this step they are at 119.23 of 120 kB. On demand: daily page 5.8 kB, book 6.4 kB, result 7.5 kB.
- **Risk 3 does more than one more attacker:** pauses between the attacks of a foe are also 15 % shorter, because the attacker alone changed nothing measurable (walker 70.9 to 70.3 %).
- **The first 15 Risssplitter of a run get no bonus.** With the bonus on all of them, leaving after the first boss paid the simple bot best at levels 4 and 5. A win gives about 69/74/79/84/90/96 at levels 0 to 5. The save keeps the number without the bonus.
- **Exception, accepted:** for the simple bot at levels 4 and 5 a whole run pays about as much per minute as leaving after the second boss (0.997 and 0.992 to 0.996, each ±0.006) instead of more. `rewards.spec.ts` allows 0.98 for exactly these two cases. A double bonus on the third boss did not cure it and would have paid good players 12 % more.
- **Steelix has an order of its own when it begins angry** (`BossDef.fromStart`, level 5): lanes+cross, tail, cross, tail. With the plain second phase it was easier at level 5 than at level 4 (99.4 against 94.7 % beaten by the simple bot); now the simple bot beats it in 89 %.
- **Win rates** (504 runs per cell, no camp, levels 0 to 5; level 5 measured before the new order of Steelix): simple 16.5/12.9/7.1/5.4/2.4/2.0 %, walker 83.3/80.6/71.4/66.3/54.2/53.0 %, good 98.8 to 99.6 % everywhere. After the new order at level 5 (1008 runs): simple 1.0 %, walker 55.1 %, good 99.0 %. For the good bot the levels make no measurable difference. These are bots, not people.
- **Levels open only in free runs.** Older saves with a win have level 1 open. The save keeps the highest open level, not the highest won one; the book says "open".
- **Daily Run:** 16 Pokémon, each once in 16 days, never twice in a row. **Marowak and Tyranitar stay out**, because beginners hardly get past the first boss with them (3 and 57 %). Everybody has the same Pokémon, so there is no choice of two.
- **The day and a restart are booked only when the picture of the room is there.** A room that cannot be loaded costs nothing.
- **What was agreed on holds** (`RiftService.agreed()`, v3.12.1): day and open run are taken when the button is pressed. If either is another one once the room is loaded, nothing is booked or charged and the page shows the new state.
- **An address cannot practise the Daily Run:** `?seed=` with a daily seed plays another run.
- **Days in saves:** `isDayKey` rejects days that do not exist. Later real days stay accepted, or a player with a wrong clock would lose an honest run.
- **A run that was only half closed** (day closed, shards not written) is closed on load, on return to the tab and before "Continue".
- **Known gap:** a tab that dies between closing the day and writing its coins loses the coins of that day. That is the price of never paying twice.
- **Taking over a running Daily Run in another tab** counts as a restart of the room.
- **Coins of the day are paid before the 100 of the first win:** what the cap cuts from the day is lost, what it cuts from the first win comes on another day.
- **Book:** 55 entries (24 cards, 8 items, 20 foes, 3 bosses), address `?book=all`. What is unknown shows only where to look.
- **Achievements:** `rift-win`, `rift-six`, `rift-risk` (a win at level 3 or higher, read from the open level). The profile reads only `facts.ts`.
- **Not seen yet:** a real phone, gamepad or screen reader; whole runs by people at levels 1 to 5; the drawing speed.

## 11. Accessibility

- **Options:** tempo 70/85/100 %; warnings 100/130/160 %; damage taken 100/70/40 %; auto attack; swap sides; calm view; strong outlines; vibration. Warnings and damage change from the next room, the rest at once.
- Pause, choices and results are normal DOM with focus handling. A polite live region reports room, boss and result.
- The fight itself is not playable by screen reader; the help says so.

## 12. Progress, rewards and names

- **Risssplitter:** 2 per fight, 4 per elite, 5/15/25 per boss. A win gives 63–75. A lost or quit run keeps them. They never become coins.
- **Lager:** 6 of 18 Pokémon free, 12 for 30 each. Four items from the start, two packs of two for 60 each. Three comforts with three levels (20/40/60): max HP +5 %, one more new offer, 10 starting Funken. **Total 840, finite.**
- **Risk 1–5, cumulative:** foe HP +15 %; warnings −15 % (never below 30 ticks); one more attacker at once; healing halved; bosses start in phase 2. Risssplitter +10 % per level, above the first 15 of a run. Level n+1 opens after a win of a free run at level n. Details in "Settled in D-10".
- **Tageslauf:** seed `rift-${dailyKey()}`, built by the service. Same Pokémon, map and waves for everyone; the same choices in the same situation give the same offers. All items unlocked, no comforts, risk 1. Assists are allowed; the result shows `eased`, including the lowest tempo.
- **Coins:** only the scored Tageslauf: 20 per cleared zone plus 20 for winning, inside the shared 150 cap, with a message when the cap applies. **Quitting pays no coins and uses up the attempt;** a defeat pays the cleared zones.
- **First win, any run:** `milestone('rift:first-win', 100)`. The cap can cut it, so the page asks again on every opening while `meta.wins > 0`.
- **Sammelbuch** lists seen boons, foes and bosses. Rift does not register catches.

**Names.** The English text is the i18n key. Route `rift`, title `Rift Hunter · PokéVerse Arena`. A star marks keys already in the dictionary.

| Group | English → German |
|---|---|
| Mode | Rift Hunter → Rissjäger; Rift shards → Risssplitter (code `riftShards`); Sparks → Funken; Rift Camp → Lager; Daily Run* → Tageslauf |
| Families | Fire*, Electric*, Ice*, Water*, Grass*, Rock* |
| Foes | Swarmer, Runner, Shooter, Thrower, Guard, Caller, in the order of section 5 |
| Zones | Blossom Meadow, Crystal Cave, Starfall Crater*, in the order of section 7 |
| Rooms | Battle* → Kampf; Elite*; Boss; Trader → Händler; Rest* → Rast; Riddle → Rätsel |
| Items | Life Orb*, Leftovers*, Scope Lens, Focus Sash*, Quick Claw, Wide Lens, Shell Bell, Metronome, in the order of section 6 |

- `Fight` is taken („Kämpfen“).
- Ice, Water, Grass, Rock and Starfall Crater must leave `de.data.rpg.ts`, because `i18n:check` rejects their use outside the Adventure.
- A spec checks every data text in G for a German entry.
- The German item names were checked against the PokéAPI data (D-5).

## 13. Steps, in build order

| Step | Files | Done when |
|---|---|---|
| **D-1** Core | G `types, fixed, input, world, hero, collide, grid, hash` with movement and dodge; `src/testing/rift-replay.ts` with fixture room and hero | 3 golden replays; clone at tick N = uninterrupted run; banned-word scan; 80 foes: median ≤ 1 ms per tick in CI, value logged |
| **D-2a** Picture | F `rift.ts, rift-loop.ts, room-map.ts, render/*`; `scene.ts` parameter; unlisted route; `coverageExclude`; `tools/perf-rift.mjs` | 30/60/144 Hz give the same hash; section 9 budget; context loss handled; `verify` green |
| **D-2b** Controls | hub and gamepad additions; F `controls/*`, HUD basics, pause; test shot only | two pointers at once; old input specs green; 320, 375, landscape |
| **D-3a** Data | generator, `rift-data.json`, `kits.ts`, `kit.ts` | generator twice identical; 18 valid kits; boss coverage spec |
| **D-3b** Combat | G `attack, areas, shots, effects, status` | table tests; 18 types pairwise different; neutral damage per type within ±25 % of the median |
| **D-4** Foes | G `foes, ai, waves, rooms`; `src/testing/rift-bot.ts`; `tools/rift-sim.mjs` | no damage without warning; attacker limit holds; simple bot survives 5 zone-1 fights in 70–90 % |
| **D-5** Boons | G `boons, items, mods, offers`; F `offer.ts` | on 40 fixed fights each boon and item changes damage dealt or taken by 3–30 % against none; no set above 60 % |
| **D-6a** Path | G `map, run, riddle, parse-run`, elites; F `fork, shop, rest, riddle` | 1,000 seeds valid; reducer tables; damaged states |
| **D-6b** Bosses | G `bosses`; F boss bar | list below |
| **D-8** Comfort | F `options`, outlines, calm view | axe green; greyscale readable; damage 40 % raises simple-bot wins by ≥ 15 points |
| **D-7** Public | F `rift.service.ts, result, help, tutorial`; G `meta`; `MODE_IDS`, page registry, play card and status, i18n, diary, docs, first-win bonus | reload in every phase; crash after each settling write; two tabs on one run; damaged and older save |
| **D-9** Lager | G `camp`; F `camp.ts` | spending tests; full runs earn more per minute than early quits; `economy.md` |
| **D-10** Daily | G `daily, risk`; F `codex`; `dayrun` slot, `storage.md`; achievements | two profiles get the same day; second attempt pays 0; free run and Tageslauf coexist; restart, quit and stale-day tests |

**D-6b is done when:** see the table at the end of "Decided before D-6b" in section 7.

**Notes**

- **Lead only:** `angular.json` and `src/testing/`.
- **Unlisted route:** `data: { unlisted: true }`. The two registry checks in `app-pages.spec.ts` skip it until D-7. `app.routes.spec.ts` and the German title change in D-2a.
- **`tools/rift-sim.mjs`** bundles G in memory with esbuild (0.28.2 in the lock file, not a direct dependency) and imports the result.
- **Bots:** the simple bot walks away, uses ready attacks and steps out of a warning late, 15 ticks before the hit (`LATE`, a definition, not a tuning knob). The good bot also dodges with a 12-tick reaction.
- **CI** simulates at most 20 full runs or 20 s; larger sweeps run locally. Golden replays use fixture constants, so tuning does not break them.
- Before D-7: run the replays once in Firefox and WebKit, and play one real session on a phone. **Done on 2026-12-27** in Chrome 159, Firefox 151 and WebKit 26.5: all replays and six whole runs gave the same result. The session on a phone is still open.

## 14. Changes to `docs/handoff.md` (applied)

1. **D-2, D-3 and D-6 are split.** Each mixes two risks.
2. **D-1** also gets dodge, all types and the full state layout.
3. **D-2a** adds the render folder to `coverageExclude`. Hatching, pause and reduced motion start in D-2.
4. **D-4** builds the simulation tool. Win rates for boons move from D-5 to D-6b, which also checks every starter.
5. **D-8 comes before D-7,** so nothing goes public before it is accessible.
6. **D-7** banks Risssplitter (was D-9), with `rev`, run id and settled list. It adds the first-win bonus and a skippable 40-second tutorial.
7. **D-10** adds the second run slot and the rules for restarts, quitting and stale days. The week pass stays unchanged.
8. **Correct `plan-v3.2.md`:** move data is not in the existing data base.

## 15. Risks

| Risk | Answer |
|---|---|
| Frame budget missed | D-2a decides go or no-go. Cut particles, numbers, resolution, then foes alive. Never the tick rate |
| Front sprites look flat from above | decide on D-2a screenshots |
| Thumbs hide foes | fairness box and camera; real phone after D-2b |
| Builds do not reach ×2 | lower zone HP first, then the wave budget |
| A starter fails its band | change its kit first, then the boss clamp |
| Bots are not children | wide bands, assists, real play before D-7 |
| Not checked yet | sprite sizes, real Pixi cost, iOS multi-touch, other gamepad layouts, sweep run time, learnsets for the boss coverage rule |
