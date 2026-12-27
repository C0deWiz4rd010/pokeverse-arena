import { DE } from '../../../core/i18n/de';
import { interpolate, type I18nText } from '../../../core/i18n/i18n-params';
import { maxHpOf, offersOf, reduceRun } from '../../../game/rift/run';
import type { BoonId, Offer, RiftState } from '../../../game/rift/types';
import { startRun } from '../run/rift-run';
import { offerCard } from './offer-card';

/** A run in which you have these boons already. */
const build = (...ids: BoonId[]): RiftState => ({
  ...startRun('a').state(),
  build: { boons: ids.map((id) => ({ id, rank: 1 })), items: [] },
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
    const two: RiftState = {
      ...build(),
      build: { boons: [], items: ['leftovers', 'metronome'] },
    };
    const card = offerCard({ t: 'item', id: 'life-orb' }, two);
    expect(read(card.place)).toBe('Item 3 of 4');
    expect(card).toMatchObject({ set: null, rank: null, color: 'var(--accent-2)' });
  });

  it('say how little heals at the level of risk of this run', () => {
    const state = { ...build(), risk: 4 } as const;
    expect(read(offerCard({ t: 'item', id: 'leftovers' }, state).text)).toContain('0.5%');
    expect(read(offerCard(boon('grass-first'), state).text)).toContain('you get back 2 HP');
  });

  it('promise exactly the HP that a heal gives, with the healing bonus of the set', () => {
    // An offer after a hard fight, with everything that heals worth 10 % more.
    const seed = 'heal';
    const start = { ...build('grass-first', 'grass-others'), phase: 'offer', hp: 20 } as const;
    const card = offerCard({ t: 'heal', pct: 25 }, start);
    const [gain] = /\d+/.exec(read(card.text)!)!;
    expect(Number(gain)).toBe(Math.floor((maxHpOf(start) * 25 * 110) / 10_000));
    expect(read(card.limit)).toBe(`Then you have ${20 + Number(gain)} of ${maxHpOf(start)} HP.`);
    // The rules lay this card out for whoever is hurt.
    const index = offersOf(start, seed).findIndex(({ t }) => t === 'heal');
    expect(reduceRun(start, { t: 'pick', i: index }, seed).hp).toBe(20 + Number(gain));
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
