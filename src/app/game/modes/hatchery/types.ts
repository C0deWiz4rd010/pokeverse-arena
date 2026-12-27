/**
 * The Hatchery: twelve weeks (six in the daily run) of breeding what clients ask for. All shapes of
 * the mode (docs/hatchery-contract.md, section 3).
 */

/** `n` = no sex. */
export type Sex = 'f' | 'm' | 'n';
/** HP, Attack, Defense, Sp. Atk, Sp. Def, Speed. */
export type Stat = 0 | 1 | 2 | 3 | 4 | 5;
/** One value per {@link Stat}, 0–31. */
export type Six = readonly [number, number, number, number, number, number];

/** A special move (some line has it as an egg move) and how many lines it was passed through. */
export interface Known {
  /** PokéAPI move id. */
  readonly id: number;
  /** 1 for who learnt it or came with it. */
  readonly links: number;
}

export interface Animal {
  readonly id: number;
  /** Its line: the first stage of the family that can lay eggs. It never evolves here. */
  readonly dex: number;
  readonly sex: Sex;
  /** Position in `NATURES`. */
  readonly nature: number;
  readonly ivs: Six;
  /** At most four. */
  readonly moves: readonly Known[];
  /** Generations bred in this run; 0 = not hatched in it. */
  readonly gen: number;
  /** Whether the player has seen all six values. */
  readonly judged: boolean;
  readonly shiny: boolean;
  /** Dex numbers of the parents. */
  readonly from: readonly [mother: number, father: number] | null;
}

export interface Egg extends Animal {
  /** Weeks until it hatches. */
  readonly left: number;
  /** The Everstone made the nature, so it is known before the egg hatches. */
  readonly sure: boolean;
}

export interface Order {
  readonly no: number;
  /** 0 a line, 1 a move from one breeding, 2 a move over another line, 3 the big order. */
  readonly kind: 0 | 1 | 2 | 3;
  readonly dex: number;
  readonly moves: readonly number[];
  /** Required by the big order, else a wish. */
  readonly nature: number;
  /** The value the client would like to be high. */
  readonly stat: Stat;
  readonly from: number;
  readonly due: number;
  readonly client: number;
}

/** An animal or egg by its id, or the child or trainee of an earlier step of the same plan. */
export type Ref = { readonly own: number } | { readonly step: number };

export type Step =
  | {
      readonly t: 'breed';
      readonly mother: Ref;
      readonly father: Ref;
      readonly dex: number;
      /** null = any. */
      readonly sex: 'f' | 'm' | null;
      /** Who holds the Everstone: nobody, the mother or the father. */
      readonly holder: 0 | 1 | 2;
    }
  | { readonly t: 'train'; readonly who: Ref; readonly move: number };

/** How one order comes true: with the animal in `claim`, or with the child of the last step. */
export interface Plan {
  /** Number of the order. */
  readonly no: number;
  readonly claim: number | null;
  readonly steps: readonly Step[];
}

export type Cell = readonly [plan: number, step: number] | null;

/** A timetable that proves all its orders; row 0 is this week. */
export interface Note {
  readonly plans: readonly Plan[];
  readonly rows: readonly (readonly [nest: Cell, train: Cell])[];
}

export type Item = 'everstone' | 'bracer';

/** Everybody who has hatched in the run, however they left it. */
export interface Born {
  /** The longest chain of a move that somebody hatched with; 0 = nobody inherited one. */
  readonly chain: number;
  /** Their lines, each once. */
  readonly dex: readonly number[];
  /** Those of them that were shiny. */
  readonly shiny: readonly number[];
}

/** Which pair has laid before, and the sex of its last egg. Only pairs whose eggs can be both. */
export type PairMemory = readonly (readonly [a: number, b: number, last: 'f' | 'm'])[];

export interface HatcheryState {
  readonly gen: 1;
  readonly rev: number;
  readonly weeks: 12 | 6;
  /** `weeks + 1` is the closing day. */
  readonly week: number;
  readonly phase: 'pick' | 'week' | 'closing' | 'end';
  readonly level: number;
  readonly bridge: number;
  readonly offer: readonly Animal[];
  readonly stable: readonly Animal[];
  readonly eggs: readonly Egg[];
  /** Animal ids. Pairs are the places 1 + 2 and 2 + 3. */
  readonly places: readonly [number | null, number | null, number | null];
  /** Item → id of the animal that holds it. */
  readonly items: Readonly<Record<Item, number | null>>;
  readonly bracerStat: Stat;
  readonly owned: {
    readonly third: boolean;
    readonly incubator: boolean;
    readonly bracer: boolean;
  };
  readonly train: readonly [animal: number, move: number] | null;
  readonly pairs: PairMemory;
  readonly orders: readonly Order[];
  readonly orderNo: number;
  /** Lines of the last three orders. */
  readonly recent: readonly number[];
  readonly visitors: readonly (Animal | null)[];
  readonly note: Note | null;
  readonly nextId: number;
  readonly eggNo: number;
  readonly money: number;
  readonly points: number;
  readonly delivered: readonly {
    readonly order: Order;
    readonly animal: Animal;
    readonly points: number;
  }[];
  readonly missed: number;
  readonly tips: number;
  readonly born: Born;
  /** Ended with `finish` on the closing day, not given up. */
  readonly closed: boolean;
  readonly heir: number | null;
  readonly last: WeekReport | null;
}

/** What the last week change brought: ids of animals and eggs, numbers of orders. */
export interface WeekReport {
  readonly laid: readonly number[];
  readonly hatched: readonly number[];
  readonly learnt: readonly [animal: number, move: number] | null;
  readonly gone: readonly number[];
  readonly came: readonly number[];
  /** A pair laid nothing, because the stable was full. */
  readonly full: boolean;
}

export type HatcheryAction =
  | { readonly t: 'pick'; readonly ids: readonly number[] }
  | { readonly t: 'place'; readonly at: 0 | 1 | 2; readonly id: number | null }
  | { readonly t: 'hold'; readonly item: Item; readonly id: number | null; readonly stat?: Stat }
  | { readonly t: 'train'; readonly id: number | null; readonly move: number }
  | { readonly t: 'deliver'; readonly no: number; readonly id: number }
  | { readonly t: 'buy'; readonly i: 0 | 1 }
  | { readonly t: 'upgrade'; readonly what: 'third' | 'incubator' | 'bracer' }
  | { readonly t: 'sell'; readonly id: number }
  | { readonly t: 'judge' | 'heir'; readonly id: number }
  | { readonly t: 'forget'; readonly id: number; readonly move: number }
  | { readonly t: 'dismiss'; readonly no: number }
  | { readonly t: 'tip' | 'endWeek' | 'finish' | 'end' };

/** What the data say about a line. */
export interface Line {
  readonly dex: number;
  /** Egg groups as slugs of `traits.json`; their names are in `TRAIT_LABELS`. */
  readonly groups: readonly string[];
  /** The same groups as bits: two lines share one when `a.mask & b.mask` is not 0. */
  readonly mask: number;
  /** Eighths that are female; -1 = no sex. */
  readonly rate: number;
  /** Weeks to hatch. */
  readonly hatch: 1 | 2 | 3 | 4;
  /** Moves its children can inherit. */
  readonly egg: ReadonlySet<number>;
  /** Special moves it can be trained in. */
  readonly level: ReadonlySet<number>;
}

export interface Breeding {
  /** By dex number, without Ditto. */
  readonly lines: ReadonlyMap<number, Line>;
  /** Move id → PokéAPI slug. */
  readonly slug: ReadonlyMap<number, string>;
}

/** Everything besides the parents that decides about an egg. */
export interface EggContext {
  readonly seed: string;
  readonly eggNo: number;
  /** Id of the egg, and later of the animal. */
  readonly id: number;
  /** Sex of the last egg of this pair, null for the first one. */
  readonly last: 'f' | 'm' | null;
  /** Id of the animal that holds the Everstone. */
  readonly everstone: number | null;
  readonly bracer: readonly [id: number, stat: Stat] | null;
  readonly incubator: boolean;
  /** Moves that open orders ask for. */
  readonly wanted: ReadonlySet<number>;
  readonly data: Breeding;
}

/** An animal as search and checker see it. */
export interface Fact {
  readonly id: number;
  readonly dex: number;
  readonly sex: Sex;
  /** -1 = unknown. */
  readonly nature: number;
  readonly moves: readonly number[];
  readonly hatched: boolean;
  /** Weeks until it can breed. */
  readonly wait: number;
}

/** All that search and checker may know. */
export interface Facts {
  readonly week: number;
  readonly animals: readonly Fact[];
  readonly pairs: PairMemory;
  readonly orders: readonly Order[];
  readonly incubator: boolean;
}

/** On the note · off it, but not impossible · impossible without a new animal. */
export type OrderState = 'certain' | 'luck' | 'none';

export interface HatcheryMeta {
  readonly v: 1;
  /** Seed of the last run that was paid. */
  readonly settled: string | null;
  readonly runs: number;
  /** Points of all finished runs: the reputation. */
  readonly points: number;
  readonly best: number;
  readonly big: number;
  readonly bigClean: number;
  /** Longest chain a move was passed on. */
  readonly chain: number;
  readonly heir: Animal | null;
  /** The family tree, one entry per heir. */
  readonly lineage: readonly {
    readonly dex: number;
    readonly nature: number;
    readonly moves: readonly Known[];
    readonly from: readonly [number, number];
  }[];
}
