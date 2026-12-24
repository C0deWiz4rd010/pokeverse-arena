/** What the player has done with each species. Pure. */
import { asCount, isRecord, type Guard } from '../../core/storage/guards';
import { NATIONAL_DEX_MAX, isNationalDexId } from '../../core/utils/dex';
import type { BattleReport, ProgressEvent } from './events';
import { speciesIds } from './journal';

export const SPECIES_KEY = 'progress:species';

/** Flag: this species was met, as an opponent for example. */
export const SEEN = 1;
/** Flag: a Pokémon of the player evolved into this species. */
export const EVOLVED = 2;

/** Room for flags of newer versions, so that an old tab does not drop them. */
const ALL_FLAGS = 0xff;

const MAX_COUNT = 999;

/** `[flags, battles fought with it, battles won with it]`: short, there are up to 1025 of them. */
export type SpeciesRec = readonly [flags: number, battles: number, wins: number];
/** By national Pokédex number. */
export type SpeciesLog = Readonly<Record<number, SpeciesRec>>;

const NEW: SpeciesRec = [0, 0, 0];

/** The log with `event` in it; the same object when the event brings nothing new. */
export function addToSpecies(log: SpeciesLog, event: ProgressEvent): SpeciesLog {
  switch (event.kind) {
    case 'battle':
      return addFight(log, event);
    case 'seen':
      return withFlag(log, event.dex, SEEN);
    case 'evolve':
      return withFlag(log, event.to, EVOLVED);
    case 'catch': // the collection keeps what is caught
    case 'activity':
      return log;
  }
}

/** Forms and fusions have ids of their own and are left out. */
function withFlag(log: SpeciesLog, id: number, flag: number): SpeciesLog {
  const [flags, battles, wins] = log[id] ?? NEW;
  if (!isNationalDexId(id) || flags & flag) return log;
  return { ...log, [id]: [flags | flag, battles, wins] };
}

function addFight(log: SpeciesLog, event: BattleReport): SpeciesLog {
  const next: Record<number, SpeciesRec> = { ...log };
  for (const id of speciesIds(event.used)) {
    const [flags, battles, wins] = next[id] ?? NEW;
    next[id] = [
      flags,
      Math.min(battles + 1, MAX_COUNT),
      Math.min(wins + (event.won ? 1 : 0), MAX_COUNT),
    ];
  }
  for (const id of speciesIds(event.foes)) {
    const [flags, battles, wins] = next[id] ?? NEW;
    next[id] = [flags | SEEN, battles, wins];
  }
  return next;
}

/* ---------------------------------------------------------- research stars */

/** Wins with a species that earn the last star. */
export const TRAINED_WINS = 5;

export interface Star {
  readonly id: 'seen' | 'caught' | 'used' | 'won' | 'trained';
  readonly done: boolean;
  readonly have: number;
  readonly need: number;
}

/**
 * The five research goals of a species, in no forced order. All of them can be reached with every
 * species: one that nothing evolves into earns the last star through its wins.
 */
export function starsOf(rec: SpeciesRec | undefined, caught: boolean): readonly Star[] {
  const [flags, battles, wins] = rec ?? NEW;
  const evolved = (flags & EVOLVED) !== 0;
  const star = (id: Star['id'], have: number, need = 1): Star => ({
    id,
    done: have >= need,
    have: Math.min(have, need),
    need,
  });
  return [
    star('seen', flags & SEEN || evolved || battles || caught ? 1 : 0),
    star('caught', caught ? 1 : 0),
    star('used', battles),
    star('won', wins),
    star('trained', evolved ? TRAINED_WINS : wins, TRAINED_WINS),
  ];
}

/** How many stars a species can have. */
export const STAR_COUNT = 5;

/** Stars earned by every species at once, for lists. A species without any is left out. */
export function starCounts(
  log: SpeciesLog,
  caught: ReadonlySet<number>,
): ReadonlyMap<number, number> {
  const counts = new Map<number, number>();
  for (const id of new Set([...Object.keys(log).map(Number), ...caught])) {
    const done = starsOf(log[id], caught.has(id)).filter((star) => star.done).length;
    if (done) counts.set(id, done);
  }
  return counts;
}

/* ---------------------------------------------------------------- guards */

const asRec: Guard<SpeciesRec> = (v) => {
  if (!Array.isArray(v)) return undefined;
  const [flags, battles, wins] = v.map((n) => asCount(n) ?? 0);
  const fought = Math.min(battles ?? 0, MAX_COUNT);
  const rec: SpeciesRec = [(flags ?? 0) & ALL_FLAGS, fought, Math.min(wins ?? 0, fought)];
  return rec[0] || fought ? rec : undefined;
};

/** Shape guard for the stored log: unknown numbers and damaged entries are dropped. */
export const asSpeciesLog: Guard<SpeciesLog> = (v) => {
  if (!isRecord(v)) return undefined;
  const out: Record<number, SpeciesRec> = {};
  for (let id = 1; id <= NATIONAL_DEX_MAX; id++) {
    const rec = Object.hasOwn(v, id) ? asRec(v[id]) : undefined;
    if (rec) out[id] = rec;
  }
  return out;
};
