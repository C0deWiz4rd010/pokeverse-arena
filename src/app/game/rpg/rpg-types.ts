/**
 * Classic RPG mode — framework-free domain types shared by the pure logic
 * (movement, encounters, xp, save) and the Angular feature. Kept dependency-light
 * so every module stays unit-testable.
 */
import type { ItemId as HeldItemId, StatusCondition } from '../engine';
import type { RelicId } from '../spire/relics';

export type Direction = 'up' | 'down' | 'left' | 'right';

/** Ambient overworld weather (drives particles + a colour tint). */
export type WeatherKind = 'rain' | 'snow' | 'sun' | 'sandstorm';

/** Visual + behavioural tile kinds (walkability/grass derived in tiles.ts). */
export type TileKind =
  | 'grass'
  | 'tallgrass'
  | 'path'
  | 'sand'
  | 'water'
  | 'tree'
  | 'wall'
  | 'floor'
  | 'rug'
  | 'door'
  | 'sign'
  | 'ledge'
  | 'flower'
  | 'counter'
  | 'roof'
  | 'house'
  | 'fence'
  | 'rock'
  | 'bush'
  | 'stump';

export type ItemId =
  | 'poke-ball'
  | 'great-ball'
  | 'ultra-ball'
  | 'potion'
  | 'super-potion'
  | 'hyper-potion'
  | 'antidote'
  | 'paralyze-heal'
  | 'awakening'
  | 'burn-heal'
  | 'ice-heal'
  | 'full-heal'
  | 'revive'
  | 'max-potion'
  | 'max-revive'
  | 'premier-ball'
  | 'quick-ball'
  | 'dusk-ball'
  | 'net-ball'
  | 'ether'
  | 'max-ether'
  // Held items (ids match the engine's ItemId so they wire straight into battle).
  | 'leftovers'
  | 'sitrus-berry'
  | 'lum-berry'
  | 'muscle-band'
  | 'wise-glasses'
  // Field items.
  | 'repel'
  // Key items (passive, owned once).
  | 'exp-share'
  | 'old-rod'
  | BerryId;

/** Cooking ingredients and garden crops; they cannot be bought or sold. */
export type BerryId = 'cheri-berry' | 'pecha-berry' | 'oran-berry' | 'leppa-berry';

/** A persisted party/box Pokémon (rebuilt into an engine Battler for battle). */
export interface PartyMon {
  readonly uid: string;
  readonly species: string; // PokéAPI name, lowercase
  readonly dexId: number;
  readonly nickname?: string;
  level: number;
  xp: number; // total accumulated xp
  currentHp: number;
  maxHp: number; // cached for the overworld; recomputed on build
  status: StatusCondition;
  /** Engine held item carried into every battle (given/taken via the Bag). */
  heldItem?: HeldItemId;
  /** Rare sparkling variant — kept for life once caught. */
  shiny?: boolean;
  /** Known moves (PokéAPI names, 1–4) in the order shown; absent until first resolved. */
  moves?: string[];
  /** Remaining PP per entry of `moves`; absent = full. */
  pp?: number[];
  /** Nature key (see `core/utils/natures`), rolled from the save's randomness. */
  nature?: string;
  /** Ability the engine models, as rolled at the catch. */
  ability?: string;
  /** Friendship 0–255; absent = the starting value. */
  happiness?: number;
}

/* ----------------------------------------------------------------- scripting */

/** A dialogue/event script step run when the player interacts with an NPC/tile. */
export type ScriptNode =
  | { readonly say: string; readonly speaker?: string }
  | { readonly choice: string; readonly options: readonly { readonly label: string; readonly then: readonly ScriptNode[] }[] }
  | { readonly giveItem: ItemId; readonly qty?: number }
  | { readonly giveStarter: true }
  | { readonly startTrainer: true }
  | { readonly rematch: true }
  | { readonly heal: true }
  | { readonly openShop: true }
  | { readonly setFlag: string }
  | { readonly badge: string }
  | { readonly starter: true }
  | { readonly ifFlag: string; readonly then: readonly ScriptNode[]; readonly else?: readonly ScriptNode[] }
  /** A quieter tune until the script ends. */
  | { readonly mood: 'sad' }
  | { readonly depths: DepthsAction };

/* -------------------------------------------------------------------- world */

export interface WarpDef {
  readonly x: number;
  readonly y: number;
  readonly to: string; // target map id
  readonly toX: number;
  readonly toY: number;
  readonly toFacing?: Direction;
  /** Badge required to pass (a ranger turns you back without it). */
  readonly requiresBadge?: string;
  /** Flag required to pass; `blocked` is what is said without it. */
  readonly requiresFlag?: string;
  readonly blocked?: string;
}

export interface SignDef {
  readonly x: number;
  readonly y: number;
  readonly text: string;
}

export interface GroundItemDef {
  readonly x: number;
  readonly y: number;
  readonly item: ItemId;
  readonly qty: number;
  readonly flag: string; // once-only pickup flag
}

export interface EncounterEntry {
  readonly species: string;
  readonly min: number;
  readonly max: number;
  readonly weight: number;
  /** Species capture rate 0–255 (higher = easier). Defaults applied in catch. */
  readonly catchRate?: number;
  /** Restrict this entry to a time of day; omitted = appears at any hour. */
  readonly time?: import('./time').TimeBand;
}
export interface EncounterZone {
  /** Probability per qualifying step that a wild encounter triggers (0–1). */
  readonly rate: number;
  readonly table: readonly EncounterEntry[];
  /** Cave mode: encounters roll on every walkable step, not just tall grass. */
  readonly everywhere?: boolean;
}

export interface TrainerDef {
  readonly name: string;
  readonly team: readonly { readonly species: string; readonly level: number }[];
  readonly reward: number;
  readonly intro: string;
  readonly defeat: string;
  readonly flag: string; // set once beaten
  /** Line-of-sight range in tiles — the trainer challenges when it spots you. */
  readonly sight?: number;
  /** Gym leaders award a badge on defeat. */
  readonly badge?: string;
  /** Shown as a victory epilogue (e.g. the demo's "to be continued"). */
  readonly ending?: string;
}

export type NpcKind = 'talk' | 'trainer' | 'heal' | 'shop' | 'professor';

export interface NpcDef {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly facing: Direction;
  /** A character palette key ('boy','girl','oldman','nurse','clerk','prof') or a dex id for a roaming Pokémon. */
  readonly sprite: string;
  readonly kind: NpcKind;
  readonly script: readonly ScriptNode[];
  readonly trainer?: TrainerDef;
  /** Wander radius in tiles around the home tile (omit for a static NPC). */
  readonly wander?: number;
  /** The rival's appearance at this stage of the story. */
  readonly rival?: RivalStage;
}

export interface MapDef {
  readonly id: string;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly outdoor: boolean;
  /** Row-major tile grid: tiles[y][x]. */
  readonly tiles: readonly (readonly TileKind[])[];
  readonly warps: readonly WarpDef[];
  readonly signs: readonly SignDef[];
  readonly npcs: readonly NpcDef[];
  readonly items: readonly GroundItemDef[];
  readonly encounter?: EncounterZone;
  /** Wild rolls when fishing off this map's water tiles (needs the Old Rod). */
  readonly fishing?: EncounterZone;
  /** Ambient weather rendered by the overworld (particles + tint). */
  readonly weather?: WeatherKind;
  /** Daily berry-bush spots (one seeded pickup per spot per day). */
  readonly forage?: readonly { readonly x: number; readonly y: number }[];
  /** Which staging of the map this is; renderers rebuild when it changes. */
  readonly variant?: string;
  /** The town's notice board. */
  readonly board?: { readonly x: number; readonly y: number };
  /** Garden plots. */
  readonly plots?: readonly { readonly x: number; readonly y: number }[];
}

/* --------------------------------------------------------------------- save */

/** A partner lost forever during a Nuzlocke run (memorial entry). */
export interface FallenMon {
  readonly species: string;
  readonly nickname?: string;
  readonly dexId: number;
  readonly level: number;
}

export type DishId = 'skewer' | 'stew' | 'compote' | 'tart' | 'salad';

export interface CampState {
  /** The dish whose battle bonus is active. */
  readonly meal?: DishId;
  /** Day keys of the last meal and play that counted for friendship. */
  readonly fed?: string;
  readonly played?: string;
}

/** One planted garden plot. */
export interface Plot {
  readonly berry: BerryId;
  readonly readyAt: number;
  readonly watered?: true;
}

export interface Outbreak {
  readonly day: string;
  readonly map: string;
  readonly species: string;
}

/** The notice boards read today: progress and claims per town. */
export interface BoardState {
  readonly day: string;
  readonly towns: Readonly<Record<string, { readonly n: readonly number[]; readonly done: readonly boolean[] }>>;
}

export type DepthsBuyId = 'balls' | 'ethers' | 'potions' | 'revives' | 'wise' | 'muscle' | 'leftovers';

export interface DepthsRun {
  readonly seed: number;
  readonly floor: number;
  readonly relics: readonly RelicId[];
  /** Relics waiting to be picked from. */
  readonly offer?: readonly RelicId[];
  /** "x,y" of veins and springs spent on this floor. */
  readonly used: readonly string[];
  /** Deepest guardian floor beaten in this run (0 = none). */
  readonly beaten: number;
  /** Carried, not yet banked. */
  readonly shards: number;
}

export interface DepthsState {
  readonly shards: number;
  readonly deepest: number;
  readonly best: number;
  readonly guardians: number;
  readonly runs: number;
  /** Floor the lift starts at (1 = none yet). */
  readonly lift: number;
  readonly run?: DepthsRun;
}

export type DepthsAction =
  | { readonly do: 'petra' | 'warden' | 'start-menu' | 'records' | 'leave' }
  | { readonly do: 'enter'; readonly floor: number }
  | { readonly do: 'relic'; readonly id: RelicId }
  | { readonly do: 'exchange'; readonly page: number }
  | { readonly do: 'buy'; readonly id: DepthsBuyId };

export type StarterSpecies = 'bulbasaur' | 'charmander' | 'squirtle';
export type RivalStage = 1 | 2 | 3 | 4 | 5;

/** Nuzlocke challenge state — its presence on a save marks the run as one. */
export interface NuzlockeState {
  /** Map ids whose single wild-catch chance has been used. */
  readonly usedEncounters: readonly string[];
  /** Partners lost to the permadeath rule. */
  readonly fallen: readonly FallenMon[];
}

/** A level-up move waiting for the player to choose what it replaces (since v4). */
export interface PendingMove {
  readonly uid: string;
  readonly move: string;
}

export interface RpgSave {
  v: number;
  created: number;
  name: string;
  map: string;
  x: number;
  y: number;
  facing: Direction;
  party: PartyMon[];
  box: PartyMon[];
  bag: Partial<Record<ItemId, number>>;
  money: number;
  flags: Record<string, boolean>;
  seen: number[];
  caught: number[];
  badges: string[];
  /** Where a whiteout returns the player (last Pokémon Center). */
  respawn: { map: string; x: number; y: number };
  /** Chosen player overworld look (character-sheet key; defaults to 'boy'). */
  appearance?: string;
  /** The player's own design; without one the preset named by `appearance` is drawn. */
  look?: import('./trainer/look').TrainerLook;
  /** Where an interior's exit door (`@return`) drops the player back outside. */
  doorReturn?: { map: string; x: number; y: number; facing: Direction };
  /** Remaining Repel steps (wild encounters are suppressed while > 0). */
  repelSteps?: number;
  /** Nuzlocke challenge state (absent on classic saves). */
  nuzlocke?: NuzlockeState;
  /** Catch-combo chain (same-species streak boosting shiny odds + XP). */
  combo?: import('./combo').CatchCombo;
  /** Daily berry-bush pickups (spots refill at local midnight). */
  forage?: import('./forage').ForageState;
  /** Moves offered to Pokémon that already know four, oldest first. */
  learn?: readonly PendingMove[];
  /** The battle in progress (absent outside battle). */
  battle?: BattleCheckpoint;
  camp?: CampState;
  /** The four garden plots; null = empty. */
  garden?: readonly (Plot | null)[];
  outbreak?: Outbreak;
  board?: BoardState;
  /** Crystal Depths records and the run in progress. */
  depths?: DepthsState;
  /** The partner Oak gave; the rival's team follows from it. */
  starter?: StarterSpecies;
  /** Seed and draw counts of the game's randomness (since v3). */
  rng: import('./random').RpgRngState;
}

/* ------------------------------------------------------------------- battle */

/** A pending battle the RpgBattleComponent picks up. */
export interface BattleSetup {
  readonly kind: 'wild' | 'trainer';
  readonly foeSpecies: string; // wild: the species; trainer: first team member (display)
  readonly foeLevel: number;
  readonly foeCatchRate: number;
  /** Trainer-only. */
  readonly trainerName?: string;
  readonly team?: readonly { readonly species: string; readonly level: number }[];
  readonly reward?: number;
  readonly winFlag?: string;
  readonly defeatText?: string;
  readonly badge?: string;
  readonly ending?: string;
  /** Trainer-only: character key for the VS-banner faceset. */
  readonly portrait?: string;
  /** Wild-only: a rare sparkling variant (kept for life when caught). */
  readonly shiny?: boolean;
  /** Wild-only: the encounter was reeled in with the Old Rod. */
  readonly fishing?: boolean;
  /** Trainer-only: a rematch tier — stronger AI, a Terastallising ace, the gym's own weather. */
  readonly elite?: {
    readonly ai: import('../engine').AiTier;
    /** Index in `team` of the Pokémon that may Terastallise. */
    readonly teraAce?: number;
    readonly weather?: WeatherKind;
  };
}

/** One combatant's state inside a {@link BattleCheckpoint}. */
export interface BattleSideState {
  readonly hp: number;
  readonly status: StatusCondition;
  readonly toxic: number;
  /** Remaining PP per move; null = the move does not track PP. */
  readonly pp: readonly (number | null)[];
  readonly itemUsed: boolean;
  /** It has Terastallized (rematch aces). */
  readonly tera?: boolean;
}

/** The running battle, saved after every turn so leaving the page can't undo it. */
export interface BattleCheckpoint {
  readonly setup: BattleSetup;
  readonly catchAllowed: boolean;
  /** Indices of the active Pokémon (player / foe). */
  readonly active: number;
  readonly foeActive: number;
  /** Turns played so far (a Quick Ball only counts on the first). */
  readonly turns?: number;
  readonly participants: readonly number[];
  /** Opponents that were on the field so far; missing in saves from before v3.6.7. */
  readonly foesOut?: readonly number[];
  /** Both empty until the first turn was resolved. */
  readonly mine: readonly BattleSideState[];
  readonly foe: readonly BattleSideState[];
  /** A ball or item was used and the foe's free turn has not happened yet. */
  readonly foeTurnOwed?: boolean;
}
