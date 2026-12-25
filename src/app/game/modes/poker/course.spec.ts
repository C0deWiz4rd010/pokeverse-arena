/** Random play: nothing a player can do throws, or makes a run that does not load again. */
import { SeededRng } from '../../../core/utils/rng';
import { TRAITS } from './cards.testing';
import { CHARM_IDS } from './charms';
import { dealRound } from './deck';
import { DECK_IDS } from './decks';
import { reduce, startPoker } from './reduce';
import { evolutionsOf } from './shop';
import { DAILY_POOL, parsePokerState } from './state';
import type { PokerAction, PokerState } from './types';

const SEEDS = 50;
/** Per seed: 20,000 together, ten times what the contract asks for, in about a second. */
const ACTIONS = 400;

const PLAYING = ['play', 'play', 'play', 'swap', 'swap'] as const;
// Offers are drawn from all species, the slowest thing here, so new ones are rare.
const SHOPPING = [
  'card',
  'card',
  'charm',
  'charm',
  'sell',
  'evolve',
  'evolve',
  'release',
  'release',
  'reroll',
  'next',
  'quit',
] as const;

/** Every third run is new, the others start later, rich and close to the next shop. */
function begin(seed: string, rng: SeededRng): PokerState {
  const state = startPoker(seed, rng.pick(DECK_IDS), rng.int(1, 8), rng.pick([0, 30, DAILY_POOL]));
  if (rng.int(1, 3) === 1) return state;
  // The last round comes more often, or hardly any run would be won.
  const round = Math.min(15, rng.int(1, 20));
  const late = dealRound(seed, {
    ...state,
    round,
    cleared: round - 1,
    money: rng.int(0, 200),
    charms: rng.shuffle(CHARM_IDS).slice(0, rng.int(0, 5)),
  });
  return { ...late, score: rng.pick([0, 9000]) };
}

/** Mostly something a page could send, now and then nonsense. */
function anyAction(s: PokerState, rng: SeededRng): PokerAction {
  // One place more on each side than there is.
  const near = (length: number) => rng.int(rng.int(1, 20) === 1 ? -1 : 0, length);
  const some = (length: number, most: number) =>
    Array.from({ length: rng.int(0, most) }, () => near(length - 1));
  const cards = (most: number) =>
    rng.int(1, 9) === 1
      ? some(8, 6)
      : rng.shuffle([0, 1, 2, 3, 4, 5, 6, 7]).slice(0, rng.int(1, most));
  const inShop = rng.int(1, 100) <= (s.phase === 'shop' ? 90 : 12);
  switch (rng.pick(inShop ? SHOPPING : PLAYING)) {
    case 'play':
      return { t: 'play', at: cards(5) };
    case 'swap':
      return { t: 'swap', at: cards(3) };
    case 'card':
      return { t: 'card', i: near(3) };
    case 'charm':
      return { t: 'charm', i: near(2), over: s.charms.length < 5 ? null : near(5) };
    case 'sell':
      return { t: 'sell', i: near(s.charms.length) };
    case 'evolve': {
      const slot = near(s.deck.length);
      const ways = s.deck[slot] ? evolutionsOf(s.deck[slot], TRAITS) : [];
      return { t: 'evolve', slot, to: ways.length ? rng.pick(ways).id : rng.int(0, 1026) };
    }
    case 'release':
      return { t: 'release', slots: some(s.deck.length, 3) };
    case 'reroll':
      return { t: 'reroll' };
    case 'next':
      return { t: 'next' };
    case 'quit':
      return { t: 'quit' };
  }
}

describe('random play', () => {
  it('never throws, and every state loads again as it was saved', () => {
    const accepted: Record<string, number> = {};
    const ends = { won: 0, lost: 0, quit: 0 };
    let refused = 0;
    for (let i = 0; i < SEEDS; i++) {
      const rng = new SeededRng(`random:${i}`);
      let seed = `run:${i}:0`;
      let state = begin(seed, rng);
      for (let n = 1; n <= ACTIONS; n++) {
        const action = anyAction(state, rng);
        const next = reduce(state, action, seed, TRAITS);
        if (next === state) {
          refused += 1;
        } else {
          accepted[action.t] = (accepted[action.t] ?? 0) + 1;
          const saved = JSON.stringify(next);
          const loaded = parsePokerState(JSON.parse(saved));
          // Comparing the texts is much faster; the slow one says what is wrong.
          if (next.rev !== state.rev + 1 || JSON.stringify(loaded) !== saved)
            expect(loaded).toEqual({ ...next, rev: state.rev + 1 });
          // From here on it is the loaded run that is played.
          state = loaded!;
        }
        // After its end a run still gets a few actions, all in vain.
        if (state.phase !== 'end' || rng.int(1, 3) > 1) continue;
        ends[state.won ? 'won' : state.quit ? 'quit' : 'lost'] += 1;
        seed = `run:${i}:${n}`;
        state = begin(seed, rng);
      }
    }
    // The test is worth something only if all of it really happened.
    for (const t of new Set([...PLAYING, ...SHOPPING])) expect(accepted[t], t).toBeGreaterThan(50);
    expect(refused).toBeGreaterThan(1000);
    expect(Math.min(ends.won, ends.lost, ends.quit)).toBeGreaterThan(10);
  });
});
