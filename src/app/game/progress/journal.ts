/** The battle diary: short lists and totals, built from progress events. Pure. */
import {
  asArrayOf,
  asBoolean,
  asCount,
  asOneOf,
  isRecord,
  withDefaults,
  type Guard,
} from '../../core/storage/guards';
import { isNationalDexId } from '../../core/utils/dex';
import { POKEMON_TYPES, type PokemonType } from '../../core/utils/type-chart';
import {
  ACTIVITIES,
  BATTLE_MODES,
  type Activity,
  type BattleMode,
  type BattleReport,
  type ProgressEvent,
} from './events';

export const JOURNAL_KEY = 'progress:journal';

const MAX_RECENT = 30;
const MAX_DAYS = 35;
/** Pokémon kept per side of a recent battle. */
const MAX_TEAM = 6;
/** Different Pokémon kept per day. */
const MAX_DAY_USED = 30;
const MAX_COUNT = 999_999;
const MAX_TURNS = 999;

/** Battles fought and won. */
export interface Tally {
  readonly n: number;
  readonly w: number;
}

export interface BattleEntry {
  readonly d: string;
  readonly m: BattleMode;
  readonly won: boolean;
  readonly turns: number;
  readonly used: readonly number[];
  readonly foes: readonly number[];
}

export interface DayStat extends Tally {
  readonly d: string;
  readonly modes: readonly BattleMode[];
  /** Types used that day, one bit each in the order of `POKEMON_TYPES`. */
  readonly types: number;
  readonly used: readonly number[];
  /** Pokémon caught. */
  readonly c: number;
  /** What else was finished that day, each once. */
  readonly acts: readonly Activity[];
}

export interface Journal {
  /** Day of the first counted event; empty while nothing was counted. */
  readonly since: string;
  /** Newest first, without wild battles. */
  readonly recent: readonly BattleEntry[];
  readonly modes: Readonly<Partial<Record<BattleMode, Tally>>>;
  /** Battles in which an opponent of this type was on the field. */
  readonly vsType: Readonly<Partial<Record<PokemonType, Tally>>>;
  /** Wins in a row, now and at best (without wild battles). */
  readonly streak: number;
  readonly best: number;
  /** Oldest first. */
  readonly days: readonly DayStat[];
}

export const EMPTY_JOURNAL: Journal = {
  since: '',
  recent: [],
  modes: {},
  vsType: {},
  streak: 0,
  best: 0,
  days: [],
};

const NO_TALLY: Tally = { n: 0, w: 0 };
const EMPTY_DAY: Omit<DayStat, 'd'> = {
  ...NO_TALLY,
  modes: [],
  types: 0,
  used: [],
  c: 0,
  acts: [],
};

/** Distinct species numbers; forms and fusions have ids of their own and are left out. */
export function speciesIds(ids: readonly number[], max = Infinity): number[] {
  return [...new Set(ids.filter(isNationalDexId))].slice(0, max);
}

function count(tally: Tally | undefined, won: boolean): Tally {
  const { n, w } = tally ?? NO_TALLY;
  return { n: Math.min(n + 1, MAX_COUNT), w: Math.min(w + (won ? 1 : 0), MAX_COUNT) };
}

const typeBits = (types: readonly PokemonType[]) =>
  types.reduce((bits, type) => {
    const at = POKEMON_TYPES.indexOf(type);
    return at < 0 ? bits : bits | (1 << at);
  }, 0);

/** One entry per day, oldest first, only the latest ones. */
function tidyDays(days: readonly DayStat[]): DayStat[] {
  const byDay = new Map<string, DayStat>();
  for (const day of days) {
    const old = byDay.get(day.d);
    byDay.set(
      day.d,
      old
        ? {
            d: day.d,
            n: Math.min(old.n + day.n, MAX_COUNT),
            w: Math.min(old.w + day.w, MAX_COUNT),
            modes: [...new Set([...old.modes, ...day.modes])],
            types: old.types | day.types,
            used: speciesIds([...old.used, ...day.used], MAX_DAY_USED),
            c: Math.min(old.c + day.c, MAX_COUNT),
            acts: [...new Set([...old.acts, ...day.acts])],
          }
        : day,
    );
  }
  return [...byDay.values()].sort((a, b) => (a.d < b.d ? -1 : 1)).slice(-MAX_DAYS);
}

/** Add `stat` to the entry of `day`; the first one also starts the diary. */
function addToDay(journal: Journal, day: string, stat: Partial<Omit<DayStat, 'd'>>): Journal {
  return {
    ...journal,
    // A device clock that was set back must not leave anything from before the first day.
    since: journal.since && journal.since < day ? journal.since : day,
    days: tidyDays([...journal.days, { ...EMPTY_DAY, ...stat, d: day }]),
  };
}

/** The journal with `event` in it; the same object when the event brings nothing new. */
export function addToJournal(journal: Journal, event: ProgressEvent, day: string): Journal {
  switch (event.kind) {
    case 'battle':
      return addBattle(journal, event, day);
    case 'catch':
      return addToDay(journal, day, { c: 1 });
    case 'activity':
      return dayStat(journal, day).acts.includes(event.what)
        ? journal
        : addToDay(journal, day, { acts: [event.what] });
    case 'seen':
    case 'evolve':
      return journal;
  }
}

/** Add a decided battle that ended on `day` ('YYYY-MM-DD', UTC). */
export function addBattle(journal: Journal, battle: BattleReport, day: string): Journal {
  const { won, mode } = battle;
  const vsType = { ...journal.vsType };
  for (const type of new Set(battle.foeTypes)) vsType[type] = count(vsType[type], won);

  const next: Journal = {
    ...addToDay(journal, day, {
      ...count(undefined, won),
      modes: [mode],
      types: typeBits(battle.usedTypes),
      used: speciesIds(battle.used, MAX_DAY_USED),
    }),
    modes: { ...journal.modes, [mode]: count(journal.modes[mode], won) },
    vsType,
  };
  if (battle.wild) return next;

  const streak = won ? Math.min(journal.streak + 1, MAX_COUNT) : 0;
  const entry: BattleEntry = {
    d: day,
    m: mode,
    won,
    turns: Math.min(battle.turns, MAX_TURNS),
    used: speciesIds(battle.used, MAX_TEAM),
    foes: speciesIds(battle.foes, MAX_TEAM),
  };
  return {
    ...next,
    recent: [entry, ...journal.recent].slice(0, MAX_RECENT),
    streak,
    best: Math.max(journal.best, streak),
  };
}

/** Every counted battle of all modes together. */
export function totals(journal: Journal): Tally {
  return Object.values(journal.modes).reduce<Tally>(
    (sum, t) => ({ n: sum.n + t.n, w: sum.w + t.w }),
    NO_TALLY,
  );
}

/** What was counted on `day`; all zero when there was nothing. */
export function dayStat(journal: Journal, day: string): DayStat {
  return journal.days.find((stat) => stat.d === day) ?? { ...EMPTY_DAY, d: day };
}

/** Whether a battle of this mode was counted on `day`. */
export function foughtOn(journal: Journal, mode: BattleMode, day: string): boolean {
  return dayStat(journal, day).modes.includes(mode);
}

/** Whether one of the player's Pokémon in that day's battles had this type. */
export function usedType(stat: DayStat, type: PokemonType): boolean {
  return (stat.types & typeBits([type])) !== 0;
}

/** The oldest day the diary still knows, to stand in for a lost `since`. */
const oldestDay = ({ days, recent }: Journal): string =>
  [...days, ...recent].reduce((day, { d }) => (day && day < d ? day : d), '');

/* ---------------------------------------------------------------- guards */

const asDay: Guard<string> = (v) =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
    ? v
    : undefined;

const asCapped =
  (max: number): Guard<number> =>
  (v) => {
    const n = asCount(v);
    return n === undefined ? undefined : Math.min(n, max);
  };

const asSpecies =
  (max: number): Guard<number[]> =>
  (v) => {
    const ids = asArrayOf((id) => (typeof id === 'number' ? id : undefined))(v);
    return ids && speciesIds(ids, max);
  };

const asTally: Guard<Tally> = (v) => {
  if (!isRecord(v)) return undefined;
  const n = asCapped(MAX_COUNT)(v['n']);
  const w = asCapped(MAX_COUNT)(v['w']);
  return n && w !== undefined ? { n, w: Math.min(n, w) } : undefined;
};

/** The tallies of the known `keys`; anything else in the stored record is dropped. */
const asTallies =
  <K extends string>(keys: readonly K[]): Guard<Partial<Record<K, Tally>>> =>
  (v) => {
    if (!isRecord(v)) return undefined;
    const out: Partial<Record<K, Tally>> = {};
    for (const key of keys) {
      const tally = Object.hasOwn(v, key) ? asTally(v[key]) : undefined;
      if (tally) out[key] = tally;
    }
    return out;
  };

const asMode = asOneOf(BATTLE_MODES);
const asActivity = asOneOf(ACTIVITIES);

const asEntry: Guard<BattleEntry> = (v) => {
  if (!isRecord(v)) return undefined;
  const d = asDay(v['d']);
  const m = asMode(v['m']);
  const won = asBoolean(v['won']);
  if (d === undefined || m === undefined || won === undefined) return undefined;
  return {
    d,
    m,
    won,
    turns: asCapped(MAX_TURNS)(v['turns']) ?? 0,
    used: asSpecies(MAX_TEAM)(v['used']) ?? [],
    foes: asSpecies(MAX_TEAM)(v['foes']) ?? [],
  };
};

const asDayStat: Guard<DayStat> = (v) => {
  if (!isRecord(v)) return undefined;
  const d = asDay(v['d']);
  if (d === undefined) return undefined;
  return {
    d,
    ...(asTally(v) ?? NO_TALLY),
    modes: [...new Set(asArrayOf(asMode)(v['modes']) ?? [])],
    types: (asCount(v['types']) ?? 0) & ((1 << POKEMON_TYPES.length) - 1),
    used: asSpecies(MAX_DAY_USED)(v['used']) ?? [],
    // Days written before v3.6.19 have neither.
    c: asCapped(MAX_COUNT)(v['c']) ?? 0,
    acts: [...new Set(asArrayOf(asActivity)(v['acts']) ?? [])],
  };
};

const asFields = withDefaults<Journal>(EMPTY_JOURNAL, {
  since: asDay,
  recent: asArrayOf(asEntry, MAX_RECENT),
  modes: asTallies(BATTLE_MODES),
  vsType: asTallies(POKEMON_TYPES),
  streak: asCapped(MAX_COUNT),
  best: asCapped(MAX_COUNT),
  days: (v) => {
    const days = asArrayOf(asDayStat)(v);
    return days && tidyDays(days);
  },
});

/** Shape guard for the stored diary: a damaged field is emptied, the rest stays. */
export const asJournal: Guard<Journal> = (v) => {
  const journal = asFields(v);
  return (
    journal && {
      ...journal,
      since: journal.since || oldestDay(journal),
      best: Math.max(journal.best, journal.streak),
    }
  );
};
