import { DE } from '../../../core/i18n/de';
import { interpolate, type I18nText } from '../../../core/i18n/i18n-params';
import type { BoonId, Build, Offer } from '../../../game/rift/types';
import { offerCard } from './offer-card';

const build = (...ids: BoonId[]): Build => ({
  boons: ids.map((id) => ({ id, rank: 1 })),
  items: [],
});
const boon = (id: BoonId, rank: 1 | 2 = 1): Offer => ({ t: 'boon', id, rank });
const read = (text: I18nText | null | undefined): string | null =>
  text ? interpolate(text.text, text.params) : null;

describe('the set on a card', () => {
  it.each<[string, readonly BoonId[], BoonId, number, number, string]>([
    ['the first boon', [], 'fire-first', 1, 2, 'open'],
    ['the second one', ['fire-first'], 'fire-dodge', 2, 2, 'new'],
    ['the third one', ['fire-first', 'fire-dodge'], 'fire-others', 3, 4, 'open'],
    ['the fourth one', ['fire-first', 'fire-dodge', 'fire-others'], 'fire-passive', 4, 4, 'new'],
    ['a better one alone', ['fire-first'], 'fire-first', 1, 2, 'open'],
    ['a better one of two', ['fire-first', 'fire-dodge'], 'fire-first', 2, 4, 'open'],
    [
      'a better one of four',
      ['fire-first', 'fire-dodge', 'fire-others', 'fire-passive'],
      'fire-first',
      4,
      4,
      'have',
    ],
    ['boons of other families', ['ice-first', 'ice-dodge'], 'fire-first', 1, 2, 'open'],
  ])('counts %s', (_, owned, id, have, goal, step) => {
    const rank = owned.includes(id) ? 2 : 1;
    expect(offerCard(boon(id, rank), build(...owned)).set).toMatchObject({ have, goal, step });
  });

  it('says what the set does and when', () => {
    expect(read(offerCard(boon('water-first'), build()).set?.text)).toMatch(
      /^With 2 from this family: You push/,
    );
    const done = offerCard(boon('water-dodge'), build('water-first'));
    expect(read(done.set?.text)).toMatch(/^Set complete: You push/);
  });
});

describe('the other lines', () => {
  it('name the rank in words, and whether you have the boon', () => {
    expect(read(offerCard(boon('ice-first'), build()).rank)).toBeNull();
    expect(read(offerCard(boon('ice-first', 2), build()).rank)).toBe('Rank 2');
    expect(read(offerCard(boon('ice-first', 2), build('ice-first')).rank)).toBe('Better: rank 2');
  });

  it('count the places for items', () => {
    const two: Build = { boons: [], items: ['leftovers', 'metronome'] };
    const card = offerCard({ t: 'item', id: 'life-orb' }, two);
    expect(read(card.place)).toBe('Item 3 of 4');
    expect(card).toMatchObject({ set: null, rank: null, family: null });
  });

  it('are translated', () => {
    const cards = [
      offerCard(boon('ice-first', 2), build()),
      offerCard(boon('ice-first', 2), build('ice-first', 'ice-dodge', 'ice-others', 'ice-passive')),
      offerCard(boon('ice-dodge'), build('ice-first')),
      offerCard({ t: 'item', id: 'life-orb' }, build()),
    ];
    const keys = cards.flatMap(({ rank, set, place }) =>
      [rank, set?.text, place].flatMap((text) => (text ? [text.text] : [])),
    );
    expect(new Set(keys).size).toBe(6);
    expect(keys.filter((key) => !DE[key])).toEqual([]);
  });
});
