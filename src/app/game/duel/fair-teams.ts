import type { Trait } from '../../core/api/trait-index';
import type { SeededRng } from '../../core/utils/rng';

/** Fully grown, but neither a legend nor a lightweight. */
const MIN_TOTAL = 440;
const MAX_TOTAL = 540;
/** How far apart the base stat totals of two opposite Pokémon may be. */
const BAND = 15;

const total = (t: Trait): number => t.stats.reduce((sum, n) => sum + n, 0);

/** The species a random duel team is drawn from. */
export function fairPool(traits: readonly Trait[]): Trait[] {
  const evolves = new Set(traits.map((t) => t.evolvesFrom));
  return traits.filter((t) => {
    if (t.legendary || t.mythical || t.baby || evolves.has(t.id)) return false;
    const sum = total(t);
    return sum >= MIN_TOTAL && sum <= MAX_TOTAL;
  });
}

/** What fits into `team`: nobody twice in the match, no family and no first type twice in a team. */
function options(pool: readonly Trait[], team: readonly Trait[], taken: ReadonlySet<number>) {
  const chains = new Set(team.map((t) => t.chain));
  const types = new Set(team.map((t) => t.types[0]));
  return pool.filter((t) => !taken.has(t.id) && !chains.has(t.chain) && !types.has(t.types[0]));
}

function closeTo(list: readonly Trait[], target: number): readonly Trait[] {
  for (let band = BAND; band < MAX_TOTAL; band += BAND) {
    const near = list.filter((t) => Math.abs(total(t) - target) <= band);
    if (near.length) return near;
  }
  return list;
}

/** Two random teams of equal strength, slot by slot. The same rng state gives the same teams. */
export function fairTeams(
  pool: readonly Trait[],
  rng: SeededRng,
  size: number,
): [number[], number[]] {
  const teams: [Trait[], Trait[]] = [[], []];
  const taken = new Set<number>();
  for (let slot = 0; slot < size; slot++) {
    const forA = options(pool, teams[0], taken);
    if (!forA.length) break;
    const a = rng.pick(forA);
    taken.add(a.id);
    const forB = options(pool, teams[1], taken);
    if (!forB.length) break;
    const b = rng.pick(closeTo(forB, total(a)));
    taken.add(b.id);
    teams[0].push(a);
    teams[1].push(b);
  }
  return [teams[0].map((t) => t.id), teams[1].map((t) => t.id)];
}

/** Random partners for the Pokémon `have` until the team has `size`. */
export function fillers(
  pool: readonly Trait[],
  rng: SeededRng,
  size: number,
  have: readonly number[],
  taken: ReadonlySet<number>,
): number[] {
  const used = new Set([...taken, ...have]);
  const team = pool.filter((t) => have.includes(t.id));
  const added: number[] = [];
  while (have.length + added.length < size) {
    const fitting = options(pool, team, used);
    const list = fitting.length ? fitting : pool.filter((t) => !used.has(t.id));
    if (!list.length) break;
    const pick = rng.pick(list);
    used.add(pick.id);
    team.push(pick);
    added.push(pick.id);
  }
  return added;
}
