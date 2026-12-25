import { TRAITS, dex } from './cards.testing';
import { focusOf } from './deck';
import { DECKS, DECK_IDS, dailyDeck, openDecks } from './decks';

describe('the starter decks', () => {
  for (const id of DECK_IDS)
    it(`${id} has 32 species that are not too strong, at most two of a family`, () => {
      const mons = DECKS[id].species.map(dex);
      expect(new Set(mons.map((mon) => mon.id)).size).toBe(32);
      for (const mon of mons) {
        expect(
          mon.stats.reduce((sum, n) => sum + n, 0),
          mon.name,
        ).toBeLessThanOrEqual(450);
        expect(mon.legendary || mon.mythical, mon.name).toBe(false);
        expect(mons.filter((other) => other.chain === mon.chain).length).toBeLessThanOrEqual(2);
      }
    });

  // Counted, not chosen: four themes in section 2.8 name another type, shape or egg group.
  it('have these most frequent words, which the shop follows', () => {
    const focus = (id: (typeof DECK_IDS)[number]) =>
      Object.values(focusOf(DECKS[id].species, TRAITS));
    expect(Object.fromEntries(DECK_IDS.map((id) => [id, focus(id)]))).toEqual({
      meadow: ['brown', 'normal', 'quadruped', 'ground'],
      tide: ['blue', 'water', 'upright', 'ground'],
      ember: ['red', 'fire', 'quadruped', 'ground'],
      grove: ['green', 'grass', 'upright', 'ground'],
      sky: ['brown', 'normal', 'wings', 'ground'],
      dusk: ['purple', 'poison', 'upright', 'indeterminate'],
    });
  });

  it('open with the rounds won', () => {
    expect(openDecks(0)).toEqual(['meadow', 'tide']);
    expect([9, 10, 25, 45, 69, 70].map((rounds) => openDecks(rounds).length)).toEqual([
      2, 3, 4, 5, 5, 6,
    ]);
  });

  it('take turns in the daily run', () => {
    const days = ['01', '02', '03', '04', '05', '06', '07'].map((d) => dailyDeck(`2027-02-${d}`));
    expect(new Set(days).size).toBe(6);
    expect(days[6]).toBe(days[0]);
    const start = DECK_IDS.indexOf(days[0]!);
    days.forEach((deck, i) => expect(deck).toBe(DECK_IDS[(start + i) % 6]));
    expect(dailyDeck('1970-01-01')).toBe('meadow');
  });
});
