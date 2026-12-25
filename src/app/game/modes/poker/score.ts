/** What a hand is worth (`docs/poker-contract.md`, sections 2.3, 2.5 and 2.7). Whole numbers only. */
import type { Trait } from '../../../core/api/trait-index';
import { awake, bossOf } from './bosses';
import { KING_CHIPS, METRONOME_MOST, charmOf } from './charms';
import { BONUS, MAX_SIZE, MIN_SIZE, countingFeatures, groupsIn } from './combo';
import type { CharmId, Combo, Feature, Group, HandCtx, HandScore } from './types';

/** So many combos count, before the Scope Lens. */
const COUNTED = 2;
const HAND_CARDS = 5;

const sumOf = (numbers: readonly number[]): number => numbers.reduce((sum, n) => sum + n, 0);

/** The chips of a card alone: its strength. */
export const baseChips = (mon: Trait): number => Math.floor(sumOf(mon.stats) / 10);

/** The chips a card brings into a hand: the charms add first, then the boss cuts. */
export function cardChips(mon: Trait, ctx: HandCtx, traits: readonly Trait[]): number {
  let chips = baseChips(mon);
  for (const id of awake(ctx.charms, ctx.boss)) {
    const charm = charmOf(id);
    if (charm.chips?.(mon, traits)) chips += charm.n;
  }
  const cut = ctx.boss !== null && bossOf(ctx.boss).cuts?.(mon);
  return cut ? Math.floor((chips * 3) / 4) : chips;
}

/** Cards on the table and all that is the same for every hand played from them, worked out once. */
interface Table {
  readonly mons: readonly Trait[];
  /** Chips of each card, after charms and boss. */
  readonly chips: readonly number[];
  readonly ctx: HandCtx;
  /** Those that work. */
  readonly charms: readonly CharmId[];
  /** Counting groups of two or more cards; a single one never makes a combo. */
  readonly groups: readonly Group[];
  readonly bonus: Readonly<Record<Feature, readonly number[]>>;
}

function lay(mons: readonly Trait[], ctx: HandCtx, traits: readonly Trait[]): Table {
  const charms = awake(ctx.charms, ctx.boss);
  const raised = (feature: Feature): number[] => {
    const factors = charms.map(charmOf).filter((charm) => charm.bonus === feature);
    return BONUS[feature].map((bonus) =>
      factors.reduce((value, charm) => Math.floor((value * charm.n) / 100), bonus),
    );
  };
  return {
    mons,
    chips: mons.map((mon) => cardChips(mon, ctx, traits)),
    ctx,
    charms,
    groups: groupsIn(mons, countingFeatures(ctx.round, ctx.boss)).filter((g) => g.at.length > 1),
    bonus: {
      color: raised('color'),
      type: raised('type'),
      shape: raised('shape'),
      egg: raised('egg'),
    },
  };
}

/** A combo of the played cards and its group on the table. */
interface Found extends Combo {
  readonly group: Group;
}

/** The combos that pay for the cards at these positions, best first. */
function combosOf(table: Table, at: readonly number[]): Found[] {
  const { mons, ctx, charms, groups, bonus } = table;
  const twins = new Set(at.map((i) => mons[i]!.chain)).size < at.length;
  const more = twins && charms.includes('soothe-bell') ? charmOf('soothe-bell').n : 0;
  const biggest = new Map<Feature, { readonly group: Group; readonly cards: number }>();
  for (const group of groups) {
    const cards = at.filter((i) => group.at.includes(i)).length;
    // Only a bigger one replaces it, so of two equal groups the first word stays.
    if (cards > (biggest.get(group.feature)?.cards ?? 0))
      biggest.set(group.feature, { group, cards });
  }
  const combos: Found[] = [];
  for (const [feature, { group, cards }] of biggest) {
    const size = Math.min(MAX_SIZE, cards + (cards > 1 ? more : 0));
    if (size < MIN_SIZE) continue;
    combos.push({
      feature,
      word: group.word,
      size,
      bonus: bonus[feature][size - MIN_SIZE]!,
      group,
    });
  }
  // The sort is stable: equal bonuses stay in the order of the features.
  combos.sort((a, b) => b.bonus - a.bonus);
  const lens = charms.includes('scope-lens') ? charmOf('scope-lens').n : 0;
  const counted = combos.slice(0, COUNTED + lens);
  return ctx.boss === 'tunnel'
    ? counted.map((c, i) => (i ? { ...c, bonus: Math.floor(c.bonus / 2) } : c))
    : counted;
}

/** The percent one charm adds to this hand. `again` = same best feature as the hand before. */
function luckOf(
  id: CharmId,
  table: Table,
  at: readonly number[],
  combos: readonly Found[],
  again: boolean,
): number {
  const { mons, ctx } = table;
  const { n } = charmOf(id);
  switch (id) {
    case 'binding-band':
      return at.length === HAND_CARDS &&
        at.every((i) => combos.some(({ group }) => group.at.includes(i)))
        ? n
        : 0;
    case 'quick-claw':
      return ctx.first ? n : 0;
    case 'focus-sash':
      return ctx.last ? n : 0;
    case 'life-orb':
      return n;
    case 'metronome':
      return again ? Math.min(METRONOME_MOST, n * ctx.streak) : 0;
    case 'kings-rock':
      return at.some((i) => baseChips(mons[i]!) >= KING_CHIPS) ? n : 0;
    case 'lucky-egg':
      return n * ctx.eggs;
    default:
      return 0;
  }
}

/** The cards at these positions of the table as one hand. */
function rate(table: Table, at: readonly number[]): HandScore {
  const { ctx, charms } = table;
  const combos = combosOf(table, at);
  const best = combos[0]?.feature ?? null;
  const again = best !== null && best === ctx.prev;
  const chips = sumOf(at.map((i) => table.chips[i]!));
  const bonus = sumOf(combos.map((c) => c.bonus));
  const combo = ctx.boss === 'echo' && again ? Math.floor(bonus / 2) : bonus;
  const luckBy = charms
    .map((charm) => ({ charm, pct: luckOf(charm, table, at, combos, again) }))
    .filter(({ pct }) => pct > 0);
  const luck = sumOf(luckBy.map(({ pct }) => pct));
  return {
    points: Math.floor((chips * (100 + combo) * (100 + luck)) / 10_000),
    chips,
    combo,
    luck,
    counted: combos.map(({ feature, word, size, bonus }) => ({ feature, word, size, bonus })),
    best,
    luckBy,
  };
}

/** The points of the 1 to 5 cards played, and where they come from. */
export const scoreHand = (
  mons: readonly Trait[],
  ctx: HandCtx,
  traits: readonly Trait[],
): HandScore =>
  rate(
    lay(mons, ctx, traits),
    mons.map((_, i) => i),
  );

/** All ways to play 1 to 5 of 8 cards: more cards first, then the lower positions. */
const CHOICES: readonly (readonly number[])[] = Array.from({ length: 256 }, (_, bits) =>
  [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => bits & (128 >> i)),
)
  .filter((at) => at.length > 0 && at.length <= HAND_CARDS)
  .reverse()
  .sort((a, b) => b.length - a.length);

/**
 * The hand with the most points. Of equal ones the first of {@link CHOICES} wins: whoever plays
 * more cards sees more new ones.
 */
export function bestHand(
  mons: readonly Trait[],
  ctx: HandCtx,
  traits: readonly Trait[],
): { readonly at: readonly number[]; readonly score: HandScore } {
  const table = lay(mons, ctx, traits);
  let best: { at: readonly number[]; score: HandScore } = { at: [], score: rate(table, []) };
  for (const at of CHOICES) {
    // A round that is over leaves fewer than eight cards.
    if (at[at.length - 1]! >= mons.length) continue;
    const score = rate(table, at);
    if (score.points > best.score.points) best = { at, score };
  }
  return best;
}
