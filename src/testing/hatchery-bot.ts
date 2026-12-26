/**
 * Players for the Hatchery that need no hands, to measure what a plan is worth and whether a promise
 * can break (docs/hatchery-contract.md, section 10). They press the same buttons as a person,
 * through `reduce`; a refused press throws.
 */
import { streamRng, type SeededRng } from '../app/core/utils/rng';
import { ROOM } from '../app/game/modes/hatchery/check';
import { DITTO, motherOf } from '../app/game/modes/hatchery/compat';
import { certainSex, lastSexOf } from '../app/game/modes/hatchery/inherit';
import { certainOf, factsOf, orderState, restored, wantOf } from '../app/game/modes/hatchery/note';
import { visitorPrice } from '../app/game/modes/hatchery/now';
import { BIG, factOf, meets, orderPoints } from '../app/game/modes/hatchery/order';
import { PRICE } from '../app/game/modes/hatchery/prices';
import { endWeek, reduce } from '../app/game/modes/hatchery/reduce';
import { cheapest, work } from '../app/game/modes/hatchery/solver';
import { animalOf, clientsOf, crowdOf, isInNest, pairsIn } from '../app/game/modes/hatchery/stable';
import { pickSize, startHatchery, suggestion } from '../app/game/modes/hatchery/start';
import { parseHatcheryState } from '../app/game/modes/hatchery/state';
import { fill } from '../app/game/modes/hatchery/timetable';
import { actionsOf, tipOf } from '../app/game/modes/hatchery/tip';
import { visitorReason } from '../app/game/modes/hatchery/visitors';
import { breaks, forecast, type FirstSex } from '../app/game/modes/hatchery/week';
import type {
  Animal,
  Breeding,
  HatcheryAction,
  HatcheryState,
  Order,
} from '../app/game/modes/hatchery/types';

/**
 * - `tip` presses only the tip and End week.
 * - `note` does that too and gives a free nest to any pair, if nothing breaks.
 * - `expert` also buys incubator, third place and Power Bracer, and uses them.
 * - `direct` sees one step: a pair whose child is ordered. `directPlus` sends the impossible away.
 * - `random` puts any two together that fit.
 */
export const HATCHERY_PLAYERS = [
  'tip',
  'note',
  'expert',
  'direct',
  'directPlus',
  'random',
] as const;
export type HatcheryPlayer = (typeof HATCHERY_PLAYERS)[number];

export interface HatcherySetup {
  readonly weeks?: HatcheryState['weeks'];
  /** The first egg of every pair has the sex that the note does not want. */
  readonly worst?: boolean;
  /** Buys who comes with a reason, or anybody. */
  readonly visitors?: 'why' | 'blind';
  /** Buys the incubator as soon as there is money for it, to try out what "impossible" means. */
  readonly incubator?: boolean;
  /** Takes the second pair of the third place without asking the forecast. */
  readonly careless?: boolean;
  /** Counts what a look at the state costs: conflicts and states of the orders. */
  readonly look?: boolean;
  /** Compares every forecast with the week that follows. */
  readonly prove?: boolean;
  readonly level?: number;
  readonly heir?: Animal | null;
  /** Sees every accepted action with the state after it. */
  readonly watch?: (state: HatcheryState, action: HatcheryAction) => void;
}

/** What one week was like, before it ended. */
export interface WeekLog {
  readonly week: number;
  /** Client slots that nobody filled. */
  readonly empty: number;
  /** Searches of the change into this week; for week 1 of the start. */
  readonly searches: number;
  /** Pairs that fit. */
  readonly pairs: number;
  /** The certain orders want different pairs now. */
  readonly isConflict: boolean;
  /** The note wants nothing of the nest. */
  readonly isFree: boolean;
  /** Nothing to deliver, to pair for an order or to teach. */
  readonly isIdle: boolean;
  /** States of the orders that are not certain. */
  readonly luck: number;
  readonly none: number;
}

export interface HatcheryResult {
  readonly state: HatcheryState;
  readonly log: readonly WeekLog[];
  /** Orders given, with the big one. */
  readonly asked: number;
  /** Deliveries by the kind of the order. */
  readonly kinds: readonly [number, number, number, number];
  readonly bought: number;
  /** Second pairs that were wanted, and those that the forecast forbade. */
  readonly second: number;
  readonly refused: number;
  /** Orders that a forecast promised and the week took. Must be 0. */
  readonly broken: number;
  /** Orders that were called impossible and later were not, without a new animal. Must be 0. */
  readonly wrongNone: number;
  /** Most animals and eggs at once. */
  readonly crowd: number;
  /** Size of the largest save. */
  readonly bytes: number;
}

/** One whole run. */
export const playHatchery = (
  seed: string,
  player: HatcheryPlayer,
  data: Breeding,
  setup: HatcherySetup = {},
): HatcheryResult => new Run(seed, player, data, setup).play();

/**
 * Whether a state that is saved comes back unchanged, and with a note that still proves its orders:
 * otherwise a promise could be gone after a reload.
 */
export function loadsAgain(state: HatcheryState, data: Breeding): boolean {
  const loaded = parseHatcheryState(JSON.parse(JSON.stringify(state)));
  return loaded !== null && isSame(loaded, state) && restored(loaded, data) === loaded;
}

/** The parser has its own order of the fields, so the text alone says nothing. */
function isSame(a: unknown, b: unknown): boolean {
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return a === b;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => isSame((a as Fields)[key], (b as Fields)[key]))
  );
}
type Fields = Readonly<Record<string, unknown>>;

type Pair = readonly [Animal, Animal];

const byWeight = (a: Order, b: Order): number =>
  Number(b.kind === BIG) - Number(a.kind === BIG) || a.due - b.due;

class Run {
  private state: HatcheryState;
  private readonly rng: SeededRng;
  private readonly isSmart: boolean;
  private readonly log: WeekLog[] = [];
  private readonly given = new Set<number>([0]);
  private readonly impossible = new Set<number>();
  private searches = 0;
  private bought = 0;
  private second = 0;
  private refused = 0;
  private broken = 0;
  private wrongNone = 0;
  private crowd = 0;
  private bytes = 0;

  constructor(
    private readonly seed: string,
    private readonly player: HatcheryPlayer,
    private readonly data: Breeding,
    private readonly setup: HatcherySetup,
  ) {
    this.rng = streamRng(seed, 'player', 0);
    this.isSmart = player === 'tip' || player === 'note' || player === 'expert';
    const { weeks = 12, level, heir } = setup;
    this.state = startHatchery(seed, { weeks, level, heir }, data);
  }

  play(): HatcheryResult {
    if (this.state.phase === 'pick') this.pick();
    this.searches = work.searches;
    while (this.state.phase === 'week') {
      this.deliver();
      if (this.setup.visitors && (this.player !== 'expert' || this.hasUpgrades()))
        this.buyVisitors();
      if (this.setup.look) this.checkImpossible();
      if (this.player === 'expert') this.buyUpgrades();
      else if (this.setup.incubator) this.buyUpgrade('incubator');
      if (this.player === 'directPlus') this.sendAway();
      this.deliver();
      const isIdle = this.isSmart ? this.followTips() : false;
      if (this.setup.look) this.look(isIdle);
      if (this.player === 'note' || this.player === 'expert') this.useFreeNest();
      if (this.player === 'direct' || this.player === 'directPlus') this.placeDirect();
      if (this.player === 'random') this.placeRandom();
      if (this.player === 'expert') this.useUpgrades();
      this.end();
    }
    this.deliver();
    this.press({ t: 'finish' });
    const kinds: [number, number, number, number] = [0, 0, 0, 0];
    for (const { order } of this.state.delivered) kinds[order.kind]++;
    const { state, log, bought, second, refused, broken, wrongNone, crowd, bytes } = this;
    const asked = this.given.size;
    return { state, log, asked, kinds, bought, second, refused, broken, wrongNone, crowd, bytes };
  }

  private press(action: HatcheryAction): void {
    const next = reduce(this.state, action, this.seed, this.data);
    // A refusal would be asked for again and again.
    if (next === this.state)
      throw new Error(`refused in week ${this.state.week}: ${JSON.stringify(action)}`);
    this.moveTo(next, action);
  }

  private moveTo(next: HatcheryState, action: HatcheryAction): void {
    this.state = next;
    for (const { no } of next.orders) this.given.add(no);
    this.crowd = Math.max(this.crowd, crowdOf(next));
    this.setup.watch?.(next, action);
  }

  /** The suggestion, or for whoever plays at random any animals that bring two clients. */
  private pick(): void {
    if (this.player !== 'random') return this.press({ t: 'pick', ids: suggestion(this.state) });
    const all = this.state.offer.map(({ id }) => id);
    for (let i = 0; i < 100; i++) {
      const ids = this.rng.shuffle(all).slice(0, pickSize(this.state));
      const action = { t: 'pick', ids } as const;
      const next = reduce(this.state, action, this.seed, this.data);
      if (next !== this.state) return this.moveTo(next, action);
    }
    this.press({ t: 'pick', ids: suggestion(this.state) });
  }

  /** Everything that can be delivered; whoever is smart loses no other order for it. */
  private deliver(): void {
    for (let isNew = true; isNew; ) {
      isNew = false;
      for (const order of [...this.state.orders].sort(byWeight)) {
        const fitting = this.state.stable
          .filter((animal) => meets(factOf(animal), order))
          .sort((a, b) => orderPoints(b, order) - orderPoints(a, order));
        const isFine = ({ id }: Animal) =>
          !this.isSmart || !this.breaks({ t: 'deliver', no: order.no, id });
        const animal = fitting.find(isFine);
        if (!animal) continue;
        if (this.impossible.has(order.no)) this.wrongNone++;
        this.press({ t: 'deliver', no: order.no, id: animal.id });
        isNew = true;
        break;
      }
    }
  }

  private breaks(action: HatcheryAction): boolean {
    return breaks(this.state, action, this.data).length > 0;
  }

  /** Do what the tip says until the week can end. Returns whether there was nothing to do. */
  private followTips(): boolean {
    let isIdle = true;
    for (let i = 0; i < 20; i++) {
      const tip = tipOf(this.state, this.data);
      if (tip.t === 'ready') return false;
      if (tip.t === 'idle' || tip.t === 'free') return isIdle;
      isIdle = false;
      for (const action of actionsOf(this.state, tip)) this.press(action);
    }
    throw new Error('the tip never ends');
  }

  /** Pairs that fit and are not needed for anything else. */
  private freePairs(): Pair[] {
    const { stable, train } = this.state;
    return pairsIn(stable, this.data).filter((pair) => !pair.some(({ id }) => id === train?.[0]));
  }

  private placeAt(at: 0 | 1 | 2, id: number | null): void {
    if (this.state.places[at] !== id) this.press({ t: 'place', at, id });
  }

  private place([a, b]: Pair): void {
    this.placeAt(0, a.id);
    this.placeAt(1, b.id);
  }

  private emptyNest(): void {
    for (const at of [0, 1, 2] as const) this.placeAt(at, null);
  }

  /** The nest is only free when the note does not want it. */
  private isNestFree(): boolean {
    return !this.state.note?.rows[0]?.[0];
  }

  /** Any pair is better than none, as long as it breaks nothing and leaves some room. */
  private useFreeNest(): void {
    if (!this.isNestFree()) return;
    this.emptyNest();
    if (crowdOf(this.state) > ROOM - 6) return;
    for (const pair of this.rng.shuffle(this.freePairs()).slice(0, 3)) {
      this.place(pair);
      if (!this.breaks({ t: 'endWeek' })) return;
      this.emptyNest();
    }
  }

  /** Whether the child of the two is what somebody ordered, without looking any further. */
  private isOrdered(pair: Pair, { dex, moves }: Order): boolean {
    const mother = motherOf(...pair);
    if (mother.dex !== dex) return false;
    const { egg } = this.data.lines.get(dex)!;
    return moves.every(
      (move) => egg.has(move) && pair.some((one) => one.moves.some(({ id }) => id === move)),
    );
  }

  private placeDirect(): void {
    this.emptyNest();
    const pairs = this.freePairs();
    let chosen: Pair | undefined;
    for (const order of [...this.state.orders].sort((a, b) => a.due - b.due)) {
      chosen = pairs.find((pair) => this.isOrdered(pair, order));
      if (!chosen) continue;
      const holder = chosen.find(({ nature }) => nature === order.nature);
      if (holder && this.state.items.everstone !== holder.id)
        this.press({ t: 'hold', item: 'everstone', id: holder.id });
      break;
    }
    if (chosen) this.place(chosen);
    this.teachWanted();
    if (chosen) return;
    const free = this.freePairs();
    if (free.length) this.place(this.rng.pick(free));
  }

  /** The first move of an order that somebody outside of the nest can learn. */
  private teachWanted(): void {
    const wanted = this.state.orders.flatMap(({ moves }) => moves);
    for (const { id, dex, moves } of this.state.stable) {
      if (isInNest(this.state, id)) continue;
      const level = this.data.lines.get(dex)?.level;
      const move = wanted.find((one) => level?.has(one) && !moves.some((own) => own.id === one));
      if (move) return this.press({ t: 'train', id, move });
    }
  }

  private placeRandom(): void {
    this.emptyNest();
    const pairs = this.freePairs();
    if (pairs.length) this.place(this.rng.pick(pairs));
    const pupils = this.state.stable.flatMap(({ id, dex, moves }) => {
      if (isInNest(this.state, id)) return [];
      const level = [...(this.data.lines.get(dex)?.level ?? [])];
      const open = level.filter((move) => !moves.some((own) => own.id === move));
      return open.length ? [{ id, open }] : [];
    });
    if (!pupils.length) return;
    const { id, open } = this.rng.pick(pupils);
    this.press({ t: 'train', id, move: this.rng.pick(open) });
  }

  private hasUpgrades(): boolean {
    const { incubator, third } = this.state.owned;
    return incubator && third;
  }

  private buyUpgrades(): void {
    for (const what of ['incubator', 'third', 'bracer'] as const)
      if (!this.buyUpgrade(what)) return;
  }

  /** Returns whether it is owned now. */
  private buyUpgrade(what: 'incubator' | 'third' | 'bracer'): boolean {
    if (this.state.owned[what]) return true;
    if (this.state.money < PRICE[what]) return false;
    this.press({ t: 'upgrade', what });
    return true;
  }

  /** At most one a week. */
  private buyVisitors(): void {
    for (const i of [0, 1] as const) {
      const visitor = this.state.visitors[i];
      if (!visitor) continue;
      if (this.setup.visitors === 'why' && !visitorReason(this.state, i, this.seed, this.data))
        continue;
      if (this.state.money < visitorPrice(visitor) || crowdOf(this.state) >= ROOM) continue;
      if (this.breaks({ t: 'buy', i })) continue;
      this.press({ t: 'buy', i });
      this.bought++;
      this.impossible.clear();
      return;
    }
  }

  private sendAway(): void {
    for (const { no } of clientsOf(this.state)) {
      if (orderState(this.state, no, this.data) === 'none') this.press({ t: 'dismiss', no });
    }
  }

  /** A second pair with one of the first two animals, and the Power Bracer for a good value. */
  private useUpgrades(): void {
    if (this.state.owned.third) this.addSecondPair();
    if (this.state.owned.bracer) this.giveBracer();
  }

  private addSecondPair(): void {
    this.placeAt(2, null);
    const [one, two] = this.state.places;
    if (one === null || two === null || crowdOf(this.state) >= ROOM - 1) return;
    let best: { worth: number; middle: number; other: number } | null = null;
    for (const pair of this.freePairs()) {
      const shared = pair.filter(({ id }) => id === one || id === two);
      if (shared.length !== 1) continue;
      const order = this.state.orders.find((wish) => this.isOrdered(pair, wish));
      const worth = order ? (order.kind === BIG ? 3 : 2) : 0;
      if (worth <= (best?.worth ?? 0)) continue;
      const middle = shared[0]!.id;
      best = { worth, middle, other: pair.find(({ id }) => id !== middle)!.id };
    }
    if (!best) return;
    this.second++;
    // The one they share sits in the middle.
    if (this.state.places[1] !== best.middle) this.press({ t: 'place', at: 1, id: best.middle });
    this.press({ t: 'place', at: 2, id: best.other });
    if (this.setup.careless || !this.breaks({ t: 'endWeek' })) return;
    this.refused++;
    this.placeAt(2, null);
  }

  private giveBracer(): void {
    const [a, b] = this.state.places.map((id) => animalOf(this.state, id));
    if (!a || !b || a.dex === DITTO || b.dex === DITTO) return;
    const order = this.state.orders.find(({ dex }) => dex === motherOf(a, b).dex);
    if (!order) return;
    const { stat } = order;
    const strong = [a, b]
      .filter(({ id }) => id !== this.state.items.everstone)
      .sort((x, y) => y.ivs[stat] - x.ivs[stat])[0]!;
    const { items, bracerStat } = this.state;
    if (strong.ivs[stat] < 20 || (items.bracer === strong.id && bracerStat === stat)) return;
    this.press({ t: 'hold', item: 'bracer', id: strong.id, stat });
  }

  /** What is called impossible must stay so until an animal is bought, whatever else happens. */
  private checkImpossible(): void {
    for (const { no } of this.state.orders) {
      if (orderState(this.state, no, this.data) === 'none') this.impossible.add(no);
      else if (this.impossible.delete(no)) this.wrongNone++;
    }
  }

  /** What the week was like, seen from the note. */
  private look(isIdle: boolean): void {
    this.checkImpossible();
    const { state, data } = this;
    const certain = certainOf(state);
    const facts = factsOf(state);
    const wanted = new Set<string>();
    let luck = 0;
    let none = 0;
    for (const order of state.orders) {
      if (!certain.has(order.no)) {
        if (this.impossible.has(order.no)) none++;
        else luck++;
        continue;
      }
      if (facts.animals.some((one) => meets(one, order))) continue;
      const weeks = order.due - state.week;
      const way = cheapest(facts, wantOf(order), weeks, data).get(order.dex);
      if (!way) continue;
      const plan = { no: order.no, claim: null, steps: way.steps };
      const nest = fill([plan], [], facts, data)[0]?.[0];
      const step = nest && plan.steps[nest[1]];
      if (step?.t === 'breed') wanted.add(JSON.stringify([step.mother, step.father]));
    }
    this.log.push({
      week: state.week,
      empty: 2 - clientsOf(state).length,
      searches: this.searches,
      pairs: pairsIn(state.stable, data).length,
      isConflict: wanted.size > 1,
      isFree: this.isNestFree(),
      isIdle,
      luck,
      none,
    });
  }

  private end(): void {
    const { state, data } = this;
    const kept = this.setup.prove ? forecast(state, data) : null;
    if (this.setup.look) this.bytes = Math.max(this.bytes, JSON.stringify(state).length);
    if (this.setup.worst) {
      work.searches = 0;
      const next = endWeek(state, this.seed, data, this.worstSexes());
      this.moveTo({ ...next, rev: state.rev + 1 }, { t: 'endWeek' });
    } else this.press({ t: 'endWeek' });
    this.searches = work.searches;
    const certain = certainOf(this.state);
    for (const no of kept ?? []) if (!certain.has(no)) this.broken++;
  }

  /** For every pair that lays its first egg: the sex that the note does not want. */
  private worstSexes(): FirstSex[] {
    const { places, pairs, note } = this.state;
    const sexes: FirstSex[] = [];
    for (const at of [0, 1] as const) {
      const [a, b] = [animalOf(this.state, places[at]), animalOf(this.state, places[at + 1]!)];
      const pair = a && b && pairsIn([a, b], this.data)[0];
      if (!pair) continue;
      const mother = motherOf(...pair);
      const father = mother === pair[0] ? pair[1] : pair[0];
      const line = this.data.lines.get(mother.dex)!;
      if (certainSex(line, lastSexOf(pairs, mother.id, father.id))) continue;
      const steps = note?.plans.flatMap((plan) => plan.steps) ?? [];
      const step = steps.find(
        (one) =>
          one.t === 'breed' &&
          one.sex !== null &&
          'own' in one.mother &&
          'own' in one.father &&
          one.mother.own === mother.id &&
          one.father.own === father.id,
      );
      sexes.push(step?.t === 'breed' && step.sex === 'm' ? 'f' : 'm');
    }
    return sexes;
  }
}
