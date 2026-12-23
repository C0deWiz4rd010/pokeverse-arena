import type { Trait } from '../../../core/api/trait-index';
import { SeededRng } from '../../../core/utils/rng';
import { famousPool, poolMaxId } from './famous';
import type { DaybookAnswers, PuzzleKind } from './types';

export { poolMaxId };

/** Release day of the Daybook: page number 1, and where the draw history begins. */
export const DAYBOOK_EPOCH = '2026-12-23';

/** A family drawn for the file or the cry stays out of both for this many days. */
export const FAMILY_PAUSE_DAYS = 30;

/** Species without enough readable text for the case file (a spec keeps this honest). */
export const NOT_DRAWABLE: ReadonlySet<number> = new Set<number>();

const DAY_MS = 86_400_000;

export const daybookSeed = (day: string): string => `daybook:${day}`;

/** Seed of a practice page; `random` is a 32-bit number drawn by the caller. */
export const freeSeed = (random: number): string => `daybook:free:${(random >>> 0).toString(36)}`;

/** Each puzzle has its own generator, so changing one never shifts another. */
export const puzzleSeed = (seed: string, puzzle: PuzzleKind): string => `${seed}:${puzzle}`;

/** The number of the page of `day`: 1 on the epoch. */
export function daybookNumber(day: string): number {
  return Math.round((Date.parse(day) - Date.parse(DAYBOOK_EPOCH)) / DAY_MS) + 1;
}

const addDays = (day: string, n: number): string =>
  new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10);

/** Draw both answers and add their families to `used`, so they also differ from each other. */
function draw(
  seed: string,
  day: string,
  traits: readonly Trait[],
  used: Set<number>,
): DaybookAnswers {
  const max = poolMaxId(day);
  const file = new SeededRng(puzzleSeed(seed, 'dossier'));
  let dossier: number;
  do dossier = file.int(1, max);
  while (used.has(traits[dossier - 1]!.chain) || NOT_DRAWABLE.has(dossier));
  used.add(traits[dossier - 1]!.chain);

  const open = famousPool(traits, day).filter((mon) => !used.has(mon.chain));
  const cry = new SeededRng(puzzleSeed(seed, 'cry')).pick(open);
  used.add(cry.chain);
  return { dossier, cry: cry.id };
}

/**
 * The file and cry answers of a day. The days since the epoch are replayed, because a family
 * drawn in the last 30 days is left out. A day before the epoch has no history.
 */
export function daybookAnswers(day: string, traits: readonly Trait[]): DaybookAnswers {
  const history: DaybookAnswers[] = [];
  const since = Math.max(0, daybookNumber(day) - 1);
  for (let back = since; back >= 0; back--) {
    const key = addDays(day, -back);
    const used = new Set(
      history
        .slice(-FAMILY_PAUSE_DAYS)
        .flatMap(({ dossier, cry }) => [traits[dossier - 1]!.chain, traits[cry - 1]!.chain]),
    );
    history.push(draw(daybookSeed(key), key, traits, used));
  }
  return history[history.length - 1]!;
}

/** The answers of a page: the daily seed follows the history, any other seed starts fresh. */
export function pageAnswers(seed: string, day: string, traits: readonly Trait[]): DaybookAnswers {
  return seed === daybookSeed(day)
    ? daybookAnswers(day, traits)
    : draw(seed, day, traits, new Set());
}
