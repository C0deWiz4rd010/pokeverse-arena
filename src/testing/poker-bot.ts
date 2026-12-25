/**
 * Players for Dex Poker that need no hands, to measure targets, prices and charms
 * (docs/poker-contract.md, section 10). They press the same buttons as a person, through `reduce`,
 * and use only what the page shows. The points of a hand always come from the rules.
 */
import type { Trait } from '../app/core/api/trait-index';
import { SeededRng, streamRng } from '../app/core/utils/rng';
import { awake } from '../app/game/modes/poker/bosses';
import { KING_CHIPS, METRONOME_MOST, charmOf } from '../app/game/modes/poker/charms';
import {
  BONUS,
  MAX_SIZE,
  MIN_SIZE,
  countingFeatures,
  groupsIn,
} from '../app/game/modes/poker/combo';
import { HAND_SIZE, dealRound, focusOf, swapSizeOf } from '../app/game/modes/poker/deck';
import { handCtx, reduce, startPoker } from '../app/game/modes/poker/reduce';
import { baseChips, cardChips, scoreHand } from '../app/game/modes/poker/score';
import {
  cardPrice,
  charmPrice,
  charmValue,
  evolutionsOf,
  evolvePrice,
  focusHits,
  rerollPrice,
} from '../app/game/modes/poker/shop';
import {
  DAILY_POOL,
  MAX_CHARMS,
  MAX_DECK,
  MIN_DECK,
  parsePokerState,
} from '../app/game/modes/poker/state';
import { ROUNDS, STAKES, targetOf } from '../app/game/modes/poker/targets';
import { slugsOf } from '../app/game/modes/trait-words';
import {
  FEATURES,
  type CharmId,
  type DeckId,
  type Feature,
  type Group,
  type HandCtx,
  type HandScore,
  type PokerAction,
  type PokerState,
} from '../app/game/modes/poker/types';

/** What a player sees before a play or a swap. */
export interface TableView {
  readonly state: PokerState;
  readonly ctx: HandCtx;
  readonly hand: readonly Trait[];
  /** The cards that can come next. Which ones are left can be worked out, their order cannot. */
  readonly pile: readonly Trait[];
  /** Points to the target. */
  readonly missing: number;
  /** Cards one swap may change. */
  readonly most: number;
  readonly traits: readonly Trait[];
  /** For players who decide by feel. */
  readonly luck: SeededRng;
}

/** The shop as a player uses it: `press` changes `state`. */
export interface Counter {
  readonly state: PokerState;
  readonly traits: readonly Trait[];
  readonly luck: SeededRng;
  readonly press: (action: PokerAction) => void;
}

/** The part of it that decides what a hand is worth. */
export type Table = Pick<TableView, 'hand' | 'ctx' | 'traits'>;

/** The cards a player would play now. */
export interface Choice {
  readonly at: readonly number[];
  readonly score: HandScore;
  /** Cards of the group it was chosen for. */
  readonly size: number;
}

export interface PokerPlayer {
  readonly choose: (view: TableView) => Choice;
  /** The cards to give away instead of playing; none = play. Asked only if a swap is left. */
  readonly swap: (view: TableView, choice: Choice) => readonly number[];
  readonly shop: (counter: Counter) => void;
}

/* ------------------------------------------------------------------- table */

const HAND_CARDS = 5;

/** A way to play some of eight cards. */
interface Way {
  readonly at: readonly number[];
  /** The same as bits. */
  readonly bits: number;
}

const bitsOf = (at: readonly number[]): number => at.reduce((bits, i) => bits | (1 << i), 0);

/** All 218 ways, in the order that decides between equal ones: more cards, then lower positions. */
const WAYS: readonly Way[] = Array.from({ length: 256 }, (_, n) => {
  const at = [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => n & (128 >> i));
  return { at, bits: bitsOf(at) };
})
  .filter(({ at }) => at.length > 0 && at.length <= HAND_CARDS)
  .reverse()
  .sort((a, b) => b.at.length - a.at.length);
const FIVES = WAYS.filter(({ at }) => at.length === HAND_CARDS);

/** How many bits are set in 0 to 255. */
const COUNT = Array.from({ length: 256 }, (_, n) => n.toString(2).replaceAll('0', '').length);

/** The bonus of a feature whose biggest group has 0, 1 … 5 cards, with the charms. */
function bonuses(feature: Feature, charms: readonly CharmId[]): readonly number[] {
  const factors = charms.map(charmOf).filter((charm) => charm.bonus === feature);
  const raised = BONUS[feature].map((bonus) =>
    factors.reduce((value, { n }) => Math.floor((value * n) / 100), bonus),
  );
  return [...Array<number>(MIN_SIZE).fill(0), ...raised];
}

/**
 * For each of the ways a number of points that it cannot beat. Mostly it is just what the hand
 * brings; only the Binding Band and two bosses are not looked at closely.
 */
function limits({ hand, ctx, traits }: Table, ways: readonly Way[]): number[] {
  const charms = awake(ctx.charms, ctx.boss);
  const luckIf = (id: CharmId): number => (charms.includes(id) ? charmOf(id).n : 0);
  const chips = hand.map((mon) => cardChips(mon, ctx, traits));
  const features = countingFeatures(ctx.round, ctx.boss);
  const groups = groupsIn(hand, features).filter(({ at }) => at.length > 1);
  const tables = features.map((feature) => ({
    isPrev: feature === ctx.prev,
    bonus: bonuses(feature, charms),
    groups: groups.filter((g) => g.feature === feature).map(({ at }) => bitsOf(at)),
  }));
  const bell = luckIf('soothe-bell');
  const lens = luckIf('scope-lens');
  const twins = hand.flatMap((mon, i) =>
    hand.flatMap((other, j) => (j < i && other.chain === mon.chain ? [bitsOf([i, j])] : [])),
  );
  const kings = bitsOf(hand.flatMap((mon, i) => (baseChips(mon) >= KING_CHIPS ? [i] : [])));
  const king = luckIf('kings-rock');
  const band = luckIf('binding-band');
  const again = Math.min(METRONOME_MOST, luckIf('metronome') * ctx.streak);
  // An empty hand has the luck that does not depend on the cards.
  const { luck } = scoreHand([], ctx, traits);

  return ways.map(({ at, bits }) => {
    const more = bell && twins.some((pair) => (bits & pair) === pair) ? bell : 0;
    let [first, second, third, prev] = [0, 0, 0, 0];
    for (const { isPrev, bonus, groups: own } of tables) {
      let size = 0;
      for (const group of own) size = Math.max(size, COUNT[bits & group]!);
      const value = bonus[Math.min(MAX_SIZE, size > 1 ? size + more : size)]!;
      if (isPrev) prev = value;
      if (value > first) [first, second, third] = [value, first, second];
      else if (value > second) [second, third] = [value, second];
      else if (value > third) third = value;
    }
    const combo = 100 + first + second + (lens ? third : 0);
    let percent = 100 + luck;
    if (bits & kings) percent += king;
    if (at.length === HAND_CARDS) percent += band;
    if (prev && prev === first) percent += again;
    let sum = 0;
    for (const i of at) sum += chips[i]!;
    return (sum * combo * percent) / 10_000;
  });
}

/**
 * The best of these ways to play, the same one as `bestHand` finds, but many times faster. The
 * limits only say where to look first and when to stop; the points are always those of the rules.
 */
function search(table: Table, ways: readonly Way[]): Omit<Choice, 'size'> {
  const { hand, ctx, traits } = table;
  const limit = limits(table, ways);
  const order = ways.map((_, i) => i).sort((a, b) => limit[b]! - limit[a]!);
  let best: { readonly i: number; readonly score: HandScore } | null = null;
  for (const i of order) {
    if (best && limit[i]! < best.score.points) break;
    const mons = ways[i]!.at.map((at) => hand[at]!);
    const score = scoreHand(mons, ctx, traits);
    const lead = best ? score.points - best.score.points : 1;
    // Of equal ones the first way wins, whatever the order here.
    if (!best || lead > 0 || (lead === 0 && i < best.i)) best = { i, score };
  }
  return { at: ways[best!.i]!.at, score: best!.score };
}

const biggest = (score: HandScore): number => Math.max(0, ...score.counted.map((c) => c.size));

/** What the star on the table selects. */
export function star(view: Table): Choice {
  const best = search(view, WAYS);
  return { ...best, size: biggest(best.score) };
}

/** Always five cards: against the Echo fewer can be more, but nobody finds that without the star. */
function bestFive(view: Table): Choice {
  const best = search(view, FIVES);
  return { ...best, size: biggest(best.score) };
}

const chipsOf = ({ hand, ctx, traits }: TableView): number[] =>
  hand.map((mon) => cardChips(mon, ctx, traits));

const groupsOf = ({ hand, ctx }: TableView): Group[] =>
  groupsIn(hand, countingFeatures(ctx.round, ctx.boss));

/** The biggest group (of equal ones that with more chips), filled up with the strongest others. */
function childsHand(view: TableView): Choice {
  const chips = chipsOf(view);
  const strongest = (at: readonly number[]) => [...at].sort((a, b) => chips[b]! - chips[a]!);
  const sum = (at: readonly number[]) => at.reduce((total, i) => total + chips[i]!, 0);
  let own: readonly number[] = [];
  for (const group of groupsOf(view)) {
    const at = strongest(group.at).slice(0, HAND_CARDS);
    if (at.length > own.length || (at.length === own.length && sum(at) > sum(own))) own = at;
  }
  const rest = strongest(view.hand.map((_, i) => i).filter((i) => !own.includes(i)));
  const at = [...own, ...rest].slice(0, HAND_CARDS);
  const mons = at.map((i) => view.hand[i]!);
  return { at, score: scoreHand(mons, view.ctx, view.traits), size: own.length };
}

/** The bonus read off the table for a mean size between two whole numbers. */
function meanBonus(table: readonly number[], size: number): number {
  const low = Math.floor(size);
  const bonus = table[low]!;
  return bonus + (size - low) * ((table[low + 1] ?? bonus) - bonus);
}

/** The group worth collecting, and the cards that do not belong to it, the least useful first. */
function swapPlan(
  view: TableView,
  most: number,
): { readonly hope: number; readonly away: readonly number[] } {
  const { hand, pile, ctx } = view;
  const groups = groupsOf(view);
  const charms = awake(ctx.charms, ctx.boss);
  let hope = 0;
  let keep: Group | null = null;
  for (const group of groups) {
    const n = group.at.length;
    if (n < 2) continue;
    const share =
      pile.filter((mon) => slugsOf(mon, group.feature).includes(group.word)).length /
      Math.max(1, pile.length);
    const mean = Math.min(MAX_SIZE, n + Math.min(most, hand.length - n) * share);
    const bonus = meanBonus(bonuses(group.feature, charms), mean);
    if (keep && bonus <= hope) continue;
    hope = bonus;
    keep = group;
  }
  const chips = chipsOf(view);
  const use = hand.map((_, i) => {
    const others = groups.filter((g) => g !== keep && g.at.length >= MIN_SIZE && g.at.includes(i));
    return chips[i]! / 10 + 3 * others.length;
  });
  const away = hand
    .map((_, i) => i)
    .filter((i) => !keep?.at.includes(i))
    .sort((a, b) => use[a]! - use[b]!)
    .slice(0, most);
  return { hope, away };
}

/** Swaps when a better combo is likely enough for what is still missing. */
function weighSwap(view: TableView, { score, size }: Choice): readonly number[] {
  const { hands, swaps } = view.state;
  const isBehind = score.points < view.missing / hands;
  const isRich = swaps >= hands;
  if (size >= 4 && !isBehind && !isRich) return [];
  const { hope, away } = swapPlan(view, view.most);
  const isWorth =
    size < 4 || (isBehind && hope > 0.75 * score.combo) || (isRich && hope > 0.9 * score.combo);
  return isWorth ? away : [];
}

/** Swaps two cards when there is hardly a combo, with three of a kind only half of the time. */
const childsSwap = (view: TableView, { size }: Choice): readonly number[] =>
  size < 3 || (size === 3 && view.luck.next() < 0.5) ? swapPlan(view, 2).away : [];

/* -------------------------------------------------------------------- shop */

type Focus = ReturnType<typeof focusOf>;

const monsOf = ({ state, traits }: Pick<Counter, 'state' | 'traits'>): Trait[] =>
  state.deck.map((id) => traits[id - 1]!);

/** The focus features that are one of the two most frequent ones of the deck. */
function mainFeatures(mons: readonly Trait[], focus: Focus): readonly Feature[] {
  const count = (feature: Feature): number => {
    const word = focus[feature];
    return word === null ? 0 : mons.filter((mon) => slugsOf(mon, feature).includes(word)).length;
  };
  const counts = FEATURES.map(count);
  return FEATURES.filter((_, i) => counts.filter((n) => n > counts[i]!).length < 2);
}

/** What a charm is worth to the sensible player: the column "Rule" of section 2.5. */
function ruleOf(id: CharmId, { state, traits }: Counter, focus: Focus): number {
  const mons = monsOf({ state, traits });
  const { chips, n, bonus } = charmOf(id);
  if (chips) {
    const more = mons.filter((mon) => chips(mon, traits)).length * n;
    return Math.round((100 * more) / mons.reduce((sum, mon) => sum + baseChips(mon), 0));
  }
  const isMain = bonus !== undefined && mainFeatures(mons, focus).includes(bonus);
  const isEarly = state.round < 8;
  switch (id) {
    case 'prism-scale':
    case 'expert-belt':
      return isMain ? 20 : 8;
    case 'metal-powder':
      return isMain ? 18 : 6;
    case 'oval-stone':
      return isMain ? 16 : 6;
    case 'focus-sash':
      return 20;
    case 'quick-claw':
      return 15;
    case 'kings-rock':
      return 30 * Math.min(1, mons.filter((mon) => baseChips(mon) >= KING_CHIPS).length / 6);
    case 'lucky-egg':
      return Math.max(4, 1.5 * (ROUNDS - state.round));
    case 'amulet-coin':
      return isEarly ? 12 : 2;
    case 'exp-share':
      return isEarly ? 10 : 4;
    case 'big-root':
      return 7;
    case 'scope-lens':
    case 'soothe-bell':
      return 10;
    default:
      return 11;
  }
}

/** Buys good charms; with five it replaces the worst one if the new one is clearly better. */
function buyCharms(counter: Counter, focus: Focus): void {
  const rules = new Map<CharmId, number>();
  const worth = (id: CharmId): number => {
    const known = rules.get(id) ?? ruleOf(id, counter, focus);
    rules.set(id, known);
    return known;
  };
  const offered = (counter.state.shop?.charms ?? []).flatMap((id, i) => (id ? [{ id, i }] : []));
  offered.sort((a, b) => worth(b.id) - worth(a.id));
  for (const { id, i } of offered) {
    const { charms, money, stake } = counter.state;
    const price = charmPrice(id, stake);
    if (charms.length < MAX_CHARMS) {
      if (price <= money && worth(id) >= 7) counter.press({ t: 'charm', i, over: null });
      continue;
    }
    const worst = charms.reduce((a, b) => (worth(b) < worth(a) ? b : a));
    if (price - charmValue(worst, stake) <= money && worth(id) >= worth(worst) + 5)
      counter.press({ t: 'charm', i, over: charms.indexOf(worst) });
  }
}

/** The two cards that fit the deck least. */
const weakest = (mons: readonly Trait[], focus: Focus) =>
  mons
    .map((mon, slot) => ({ slot, hits: focusHits(mon, focus), chips: baseChips(mon) }))
    .sort((a, b) => a.hits * 20 + a.chips / 2 - (b.hits * 20 + b.chips / 2))
    .slice(0, 2);

function releaseMisfits(counter: Counter, focus: Focus): void {
  const { shop, money, stake, deck } = counter.state;
  if (shop?.released || money < STAKES[stake - 1]!.release || deck.length < MIN_DECK + 2) return;
  const worst = weakest(monsOf(counter), focus);
  if (worst.every(({ hits }) => hits <= 1))
    counter.press({ t: 'release', slots: worst.map(({ slot }) => slot) });
}

function buyCards(counter: Counter, focus: Focus): void {
  counter.state.shop?.cards.forEach((id, i) => {
    if (id === null || counter.state.deck.length >= MAX_DECK) return;
    const mon = counter.traits[id - 1]!;
    if (cardPrice(baseChips(mon)) <= counter.state.money && focusHits(mon, focus) >= 2)
      counter.press({ t: 'card', i });
  });
}

interface Evolution {
  readonly slot: number;
  readonly to: number;
  readonly worth: number;
}

/** The evolution that is worth most; of equal ones the first. */
function bestEvolution(
  mons: readonly Trait[],
  traits: readonly Trait[],
  worthOf: (mon: Trait, next: Trait) => number,
): Evolution | null {
  let best: Evolution | null = null;
  for (const [slot, mon] of mons.entries()) {
    for (const next of evolutionsOf(mon.id, traits)) {
      const worth = worthOf(mon, next);
      if (!best || worth > best.worth) best = { slot, to: next.id, worth };
    }
  }
  return best;
}

function evolveOne(counter: Counter, focus: Focus): void {
  const { state, traits } = counter;
  if (state.shop?.evolved || state.money < evolvePrice(state.charms)) return;
  const best = bestEvolution(monsOf(counter), traits, (mon, next) => {
    const hits = focusHits(mon, focus);
    return baseChips(next) - baseChips(mon) + 15 * (focusHits(next, focus) - hits) + 2 * hits;
  });
  if (best && best.worth > 5) counter.press({ t: 'evolve', slot: best.slot, to: best.to });
}

/** What the sensible player does in a shop, in this order. */
const SHOPPING = {
  charms: buyCharms,
  release: releaseMisfits,
  cards: buyCards,
  evolve: evolveOne,
} as const;

/**
 * Shops by the rules of section 10, once more after one look at new offers. What is left out shows
 * what it is worth.
 */
const sensibleShop =
  (...leftOut: readonly (keyof typeof SHOPPING)[]) =>
  (counter: Counter): void => {
    const steps = (Object.keys(SHOPPING) as (keyof typeof SHOPPING)[]).filter(
      (step) => !leftOut.includes(step),
    );
    for (const isLast of [false, true]) {
      const focus = focusOf(counter.state.deck, counter.traits);
      for (const step of steps) SHOPPING[step](counter, focus);
      if (isLast || counter.state.money < 8) return;
      counter.press({ t: 'reroll' });
    }
  };

/** Buys what is affordable in 60 % of cases and never looks for more. */
function childsShop(counter: Counter): void {
  const { traits, luck, press } = counter;
  const isFancied = (price: number) => price <= counter.state.money && luck.next() < 0.6;
  const { cards, charms } = counter.state.shop!;
  for (const i of luck.shuffle(cards.map((_, at) => at))) {
    const price = cardPrice(baseChips(traits[cards[i]! - 1]!));
    if (counter.state.deck.length < MAX_DECK && isFancied(price)) press({ t: 'card', i });
  }
  charms.forEach((id, i) => {
    const { charms: own, stake } = counter.state;
    if (id && own.length < MAX_CHARMS && isFancied(charmPrice(id, stake)))
      press({ t: 'charm', i, over: null });
  });
}

/* --------------------------------------------------------------- optimizer */

/** Hands dealt in thought to judge a deck. */
const SAMPLES = 12;

/** Evens out a number, so that every card gets its own fixed place in each dealt hand. */
function scatter(card: number, deal: number): number {
  let x = Math.imul(Math.imul(card, 2654435761) ^ Math.imul(deal, 40503), 2246822519);
  x = Math.imul(x ^ (x >>> 13), 3266489917);
  return (x ^ (x >>> 16)) >>> 0;
}

/**
 * Mean points of the best hand without a swap, two rounds on. Two decks are compared with the same
 * luck: a card they share has the same place in every shuffle.
 */
function strengthOf(
  { state, traits }: Counter,
  deck: readonly number[] = state.deck,
  charms: readonly CharmId[] = state.charms,
): number {
  const ctx: HandCtx = {
    round: Math.min(ROUNDS, state.round + 2),
    boss: null,
    charms,
    eggs: state.eggs,
    first: false,
    last: false,
    prev: null,
    streak: 0,
  };
  const twins = new Map<number, number>();
  const cards = deck.map((id) => {
    const twin = twins.get(id) ?? 0;
    twins.set(id, twin + 1);
    return { mon: traits[id - 1]!, key: id + 2000 * twin };
  });
  let sum = 0;
  for (let k = 0; k < SAMPLES; k++) {
    const hand = cards
      .map(({ mon, key }) => ({ mon, at: scatter(key, state.round * 100 + k) }))
      .sort((a, b) => a.at - b.at)
      .slice(0, HAND_SIZE)
      .map(({ mon }) => mon);
    sum += star({ hand, ctx, traits }).score.points;
  }
  return sum / SAMPLES;
}

/** What a charm brings that hands dealt in thought do not show, as a share. */
function hiddenWorth(id: CharmId, round: number): number {
  switch (id) {
    case 'focus-sash':
      return 0.25;
    case 'metronome':
      return 0.18;
    case 'quick-claw':
      return 0.17;
    case 'leftovers':
      return 0.13;
    case 'life-orb':
      return -0.13;
    case 'big-root':
      return 0.05;
    case 'amulet-coin':
      return round < 8 ? 0.12 : 0;
    case 'exp-share':
      return round < 9 ? 0.06 : 0;
    case 'lucky-egg':
      return (ROUNDS - round) * 0.018;
    default:
      return 0;
  }
}

interface Deal {
  readonly action: PokerAction;
  readonly price: number;
  /** Share by which the deck gets stronger. */
  readonly gain: number;
}

/** Everything that can be bought now. */
function dealsOf(counter: Counter): Deal[] {
  const { state, traits } = counter;
  const { deck, charms, money, stake, round } = state;
  const shop = state.shop!;
  const focus = focusOf(deck, traits);
  const mons = monsOf(counter);
  const now = strengthOf(counter);
  const gainOf = (newDeck: readonly number[], newCharms = charms): number =>
    strengthOf(counter, newDeck, newCharms) / now - 1;
  // The small extras below stand for later rounds, which the dealt hands do not show.
  const deals: Deal[] = [];
  const offer = (action: PokerAction, price: number, gain: () => number): void => {
    if (price <= money) deals.push({ action, price, gain: gain() });
  };

  shop.charms.forEach((id, i) => {
    if (!id) return;
    const places = charms.length < MAX_CHARMS ? [null] : charms.map((_, over) => over);
    for (const over of places) {
      const old = over === null ? null : charms[over]!;
      const price = charmPrice(id, stake) - (old ? charmValue(old, stake) : 0);
      const next = [...charms.filter((charm) => charm !== old), id];
      const hidden = hiddenWorth(id, round) - (old ? hiddenWorth(old, round) : 0);
      offer({ t: 'charm', i, over }, price, () => gainOf(deck, next) + hidden);
    }
  });
  shop.cards.forEach((id, i) => {
    if (id === null || deck.length >= MAX_DECK) return;
    const price = cardPrice(baseChips(traits[id - 1]!));
    offer({ t: 'card', i }, price, () => gainOf([...deck, id]) + 0.004);
  });
  if (!shop.released && deck.length >= MIN_DECK + 2) {
    const slots = weakest(mons, focus).map(({ slot }) => slot);
    const rest = deck.filter((_, slot) => !slots.includes(slot));
    offer({ t: 'release', slots }, STAKES[stake - 1]!.release, () => gainOf(rest) + 0.015);
  }
  if (!shop.evolved) {
    const best = bestEvolution(mons, traits, (mon, next) => {
      const hits = focusHits(mon, focus);
      const more = baseChips(next) - baseChips(mon) + 12 * (focusHits(next, focus) - hits);
      return more + 2 * hits + baseChips(mon) / 20;
    });
    if (best && best.worth > 0) {
      const { slot, to } = best;
      const grown = deck.map((id, at) => (at === slot ? to : id));
      offer({ t: 'evolve', slot, to }, evolvePrice(charms), () => gainOf(grown) + 0.008);
    }
  }
  return deals;
}

/** Buys what makes the deck stronger per Mark until nothing does, with up to two new looks. */
function optimizersShop(counter: Counter): void {
  const worth = ({ gain, price }: Deal): number => gain / Math.max(1, price) ** 0.6;
  for (;;) {
    const deals = dealsOf(counter).filter(({ gain }) => gain > 0.006);
    if (deals.length) {
      counter.press(deals.reduce((a, b) => (worth(b) > worth(a) ? b : a)).action);
      continue;
    }
    const { shop, money } = counter.state;
    if (shop!.roll >= 2 || money < rerollPrice(shop!.roll) + 8) return;
    counter.press({ t: 'reroll' });
  }
}

/* ----------------------------------------------------------------- players */

/** The measure for all numbers of the mode. */
const sensible: PokerPlayer = {
  choose: bestFive,
  swap: weighSwap,
  shop: sensibleShop(),
};

/** Most differ from the sensible one in one thing only, to show what it is worth. */
export const PLAYERS = {
  sensible,
  never: { ...sensible, swap: () => [] },
  always: { ...sensible, swap: (view) => swapPlan(view, view.most).away },
  onlyCharms: { ...sensible, shop: sensibleShop('release', 'cards', 'evolve') },
  onlyCards: { ...sensible, shop: sensibleShop('charms') },
  /** Everything but new cards: they have to be worth their Marks with every deck. */
  noCards: { ...sensible, shop: sensibleShop('cards') },
  noRelease: { ...sensible, shop: sensibleShop('release') },
  /** Knows neither the star nor a plan. */
  child: { choose: childsHand, swap: childsSwap, shop: childsShop },
  /** Uses the star and weighs swaps, but shops like the child. */
  button: { choose: star, swap: weighSwap, shop: childsShop },
  /** Tries in thought what every purchase would bring. Slow. */
  optimizer: { ...sensible, shop: optimizersShop },
} as const satisfies Record<string, PokerPlayer>;

export type PlayerId = keyof typeof PLAYERS;

/* -------------------------------------------------------------------- runs */

export interface PokerSetup {
  readonly stake?: number;
  /** Rounds won before, which decide the open charms; if left out, all of them are open. */
  readonly pool?: number;
  /** Charms the run starts with. */
  readonly charms?: readonly CharmId[];
  /** Marks besides those of the stake. */
  readonly marks?: number;
  /** Sees every state: the first one, then the one after each action. */
  readonly watch?: (state: PokerState) => void;
  /** Sees every hand that is played. */
  readonly onHand?: (score: HandScore, round: number) => void;
}

export interface PokerResult {
  /** The last state of the run; `cleared` = rounds won. */
  readonly state: PokerState;
  readonly hands: number;
  readonly swaps: number;
}

/** One whole run. */
export function playPoker(
  seed: string,
  deckId: DeckId,
  traits: readonly Trait[],
  player: PokerPlayer,
  setup: PokerSetup = {},
): PokerResult {
  const { stake = 1, pool = DAILY_POOL, charms = [], marks = 0, watch, onHand } = setup;
  const luck = streamRng(seed, 'player', 0);
  const fresh = startPoker(seed, deckId, stake, pool);
  // Dealt again, because a charm can change the swaps of the first round.
  let state = dealRound(seed, { ...fresh, charms, money: fresh.money + marks });
  let hands = 0;
  let swaps = 0;
  watch?.(state);

  const press = (action: PokerAction): void => {
    const next = reduce(state, action, seed, traits);
    // A refusal would be asked for again and again.
    if (next === state) throw new Error(`refused: ${JSON.stringify(action)}`);
    state = next;
    watch?.(state);
  };
  const counter: Counter = {
    get state() {
      return state;
    },
    traits,
    luck,
    press,
  };

  while (state.phase !== 'end') {
    if (state.phase === 'shop') {
      player.shop(counter);
      press({ t: 'next' });
      continue;
    }
    const view = viewOf(state, seed, traits, luck);
    const choice = player.choose(view);
    if (state.swaps > 0 && choice.score.points < view.missing) {
      const away = player.swap(view, choice);
      if (away.length) {
        press({ t: 'swap', at: away });
        swaps += 1;
        continue;
      }
    }
    onHand?.(choice.score, state.round);
    press({ t: 'play', at: choice.at });
    hands += 1;
  }
  return { state, hands, swaps };
}

function viewOf(
  state: PokerState,
  seed: string,
  traits: readonly Trait[],
  luck: SeededRng,
): TableView {
  const { deck, draw, hand, used, round, stake, score, charms } = state;
  const monAt = (slot: number): Trait => traits[deck[slot]! - 1]!;
  const ctx = handCtx(state, seed);
  return {
    state,
    ctx,
    hand: hand.map(monAt),
    pile: (draw.length ? draw : used).map(monAt),
    missing: targetOf(round, stake) - score,
    most: swapSizeOf(charms, ctx.boss),
    traits,
    luck,
  };
}

/** Whether a state that is saved as the page does it comes back unchanged. */
export function loadsAgain(state: PokerState): boolean {
  const saved = JSON.stringify(state);
  const loaded = parsePokerState(JSON.parse(saved));
  // The parser has its own order of the fields, so its values go into a copy of the state. Not with
  // a spread: Vitest runs older code, in which that is slow.
  return (
    loaded !== null &&
    Object.keys(loaded).length === Object.keys(state).length &&
    JSON.stringify(Object.assign({}, state, loaded)) === saved
  );
}
