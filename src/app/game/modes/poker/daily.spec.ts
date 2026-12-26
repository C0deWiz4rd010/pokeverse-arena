import { describe, expect, it } from 'vitest';
import { TRAITS } from './cards.testing';
import { NEVER_LAST, bossesFor } from './bosses';
import { CHARM_IDS } from './charms';
import { dailySeed } from './daily';
import { DECK_IDS, dailyDeck } from './decks';
import { reduce, startPoker } from './reduce';
import { DAILY_POOL, parsePokerState } from './state';

const days = Array.from({ length: 366 }, (_, i) =>
  new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10),
);

describe('the daily Dex Poker', () => {
  it('has one seed a day', () => {
    expect(dailySeed('2027-01-15')).toBe('poker:2027-01-15');
    expect(new Set(days.map(dailySeed)).size).toBe(days.length);
  });

  it('takes the decks in turn and never ends with a boss that decides the day', () => {
    expect(new Set(days.slice(0, 6).map(dailyDeck))).toEqual(new Set(DECK_IDS));
    for (const day of days) {
      const deck = dailyDeck(day);
      const last = bossesFor(dailySeed(day), deck).at(-1)!;
      expect(NEVER_LAST[deck] ?? [], `${day} ${deck}`).not.toContain(last);
    }
  });

  it('deals the same first cards and offers all charms, whatever is open to the player', () => {
    const seed = dailySeed('2027-01-15');
    const start = () => startPoker(seed, dailyDeck('2027-01-15'), 1, DAILY_POOL);
    expect(start()).toEqual(start());
    expect(parsePokerState(start())).not.toBeNull();
    const offered = new Set<string>();
    for (const day of days) {
      const state = startPoker(dailySeed(day), dailyDeck(day), 1, DAILY_POOL);
      const shop = reduce({ ...state, score: 699 }, { t: 'play', at: [0] }, dailySeed(day), TRAITS);
      for (const id of shop.shop!.charms) if (id) offered.add(id);
    }
    expect(offered.size).toBe(CHARM_IDS.length);
  });
});
