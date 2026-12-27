/**
 * Who has hatched in a run. The run itself remembers it, because whoever was sold, or has forgotten
 * a move, can no longer be asked: the collection and the result read it here.
 */
import type { Animal, Born, HatcheryState } from './types';

export const NOBODY: Born = { chain: 0, dex: [], shiny: [] };

const joined = (old: readonly number[], more: readonly number[]): readonly number[] => {
  const all = [...new Set([...old, ...more])];
  return all.length === old.length ? old : all;
};

/** With those who have just hatched, as they came out of the egg. */
export function withBorn(born: Born, hatched: readonly Animal[]): Born {
  if (!hatched.length) return born;
  return {
    chain: Math.max(born.chain, ...hatched.flatMap(({ moves }) => moves.map(({ links }) => links))),
    dex: joined(
      born.dex,
      hatched.map(({ dex }) => dex),
    ),
    shiny: joined(
      born.shiny,
      hatched.filter(({ shiny }) => shiny).map(({ dex }) => dex),
    ),
  };
}

/** What can still be seen of it, for a save from before the run remembered. */
export const bornIn = ({ stable, delivered }: Pick<HatcheryState, 'stable' | 'delivered'>): Born =>
  withBorn(
    NOBODY,
    [...stable, ...delivered.map(({ animal }) => animal)].filter(({ gen }) => gen > 0),
  );
