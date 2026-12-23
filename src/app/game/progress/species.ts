/** What the player has done with each species. Pure. */
import { asCount, isRecord, type Guard } from '../../core/storage/guards';
import { NATIONAL_DEX_MAX } from '../../core/utils/dex';
import type { ProgressEvent } from './events';
import { speciesIds } from './journal';

export const SPECIES_KEY = 'progress:species';

/** Flag: this species was met, as an opponent for example. */
export const SEEN = 1;

/** Room for flags of newer versions, so that an old tab does not drop them. */
const ALL_FLAGS = 0xff;

const MAX_COUNT = 999;

/** `[flags, battles fought with it, battles won with it]`: short, there are up to 1025 of them. */
export type SpeciesRec = readonly [flags: number, battles: number, wins: number];
/** By national Pokédex number. */
export type SpeciesLog = Readonly<Record<number, SpeciesRec>>;

const NEW: SpeciesRec = [0, 0, 0];

export function addToSpecies(log: SpeciesLog, event: ProgressEvent): SpeciesLog {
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
