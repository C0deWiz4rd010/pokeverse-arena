import { interpolate } from '../../core/i18n/i18n-params';
import type { ItemId } from '../../game/engine';
import type { RunCore } from '../../game/run/run-snapshot';
import { makeBattler } from '../../../testing/battle';
import { RunBag } from './run-bag';

const mon = (name: string, item?: ItemId) => makeBattler({ name, item });

function bagWith(...party: ReturnType<typeof mon>[]): RunBag {
  const bag = new RunBag((relic, refund) => ['{0} again: {1}', [relic, refund]]);
  bag.start(party, []);
  return bag;
}

/** The message as an English player reads it. */
const message = (bag: RunBag) => interpolate(bag.toast() ?? '', bag.toastParams());
const items = (bag: RunBag) => bag.party().map((m) => m.item);

describe('RunBag', () => {
  it('starts a run healthy and with empty pockets', () => {
    const bag = bagWith(mon('old'));
    bag.addRelic('swift-feather');
    bag.addCoins(10);
    bag.start([mon('a'), mon('b')], ['no-retreat']);
    expect(bag.partyView().map((v) => [v.mon.name, v.hpPct])).toEqual([
      ['a', 100],
      ['b', 100],
    ]);
    expect([bag.coins(), bag.relics(), bag.pacts()]).toEqual([0, [], ['no-retreat']]);
  });

  it('restores a saved run, a waiting item included', () => {
    const run: RunCore = {
      seed: 's',
      coins: 70,
      relics: ['lucky-coin'],
      party: [mon('a', 'leftovers')],
      hpFraction: [0.4],
    };
    const bag = bagWith(mon('old'));
    bag.say('something older');
    bag.restore({ ...run, pendingItem: { item: 'life-orb', then: 'stay' } });
    expect({ seed: 's', ...bag.contents() }).toEqual(run);
    expect(bag.itemChoice()).toEqual({ item: 'life-orb', name: 'Life Orb', then: 'stay' });
    expect(bag.toast()).toBeNull();
    bag.restore(run);
    expect(bag.itemChoice()).toBeNull();
  });

  it('pays for a relic the player owns, raised by the Lucky Coin', () => {
    const bag = bagWith(mon('a'));
    bag.addRelic('lucky-coin');
    expect(message(bag)).toBe('Relic gained: Lucky Coin');
    expect(bag.relicList().map((r) => r.name)).toEqual(['Lucky Coin']);
    bag.addRelic('lucky-coin');
    expect(bag.relics()).toEqual(['lucky-coin']);
    expect(bag.coins()).toBe(60);
    expect(message(bag)).toBe('Lucky Coin again: 40');
  });

  it('heals the fainted too, but only half as much under the short-rations pact', () => {
    const bag = bagWith(mon('a'), mon('b'));
    bag.hpFraction.set([0, 0.8]);
    bag.heal(0.5);
    expect(bag.hpFraction()).toEqual([0.5, 1]);
    bag.pacts.set(['short-rations']);
    bag.hpFraction.set([0, 0.5]);
    bag.heal(0.5);
    expect(bag.hpFraction()).toEqual([0.25, 0.75]);
  });

  it('lets new members join at full health until the party is full', () => {
    const bag = bagWith(mon('a'));
    bag.hpFraction.set([0.2]);
    bag.join(mon('b'));
    expect(bag.partyView().map((v) => v.hpPct)).toEqual([20, 100]);
    expect(bag.isFull()).toBe(false);
    for (let i = 0; i < 4; i++) bag.join(mon('c'));
    expect(bag.isFull()).toBe(true);
  });

  describe('held items', () => {
    it('go to the first free hand', () => {
      const bag = bagWith(mon('a', 'leftovers'), mon('mr-mime'), mon('c'));
      expect(bag.offerItem('life-orb', 'advance')).toBe(true);
      expect(items(bag)).toEqual(['leftovers', 'life-orb', undefined]);
      expect(bag.itemChoice()).toBeNull();
      expect(message(bag)).toBe('Mr Mime now holds Life Orb.');
    });

    it('wait for a decision when all hands are full, and swap', () => {
      const bag = bagWith(mon('a', 'leftovers'), mon('b', 'lum-berry'));
      expect(bag.offerItem('life-orb', 'stay')).toBe(false);
      expect(items(bag)).toEqual(['leftovers', 'lum-berry']);
      // Nobody stands there: the item keeps waiting.
      expect(bag.giveChoiceTo(-1)).toBeNull();
      expect(bag.giveChoiceTo(2)).toBeNull();
      expect(bag.itemChoice()?.name).toBe('Life Orb');
      expect(bag.giveChoiceTo(1)).toBe('stay');
      expect(items(bag)).toEqual(['leftovers', 'life-orb']);
      expect(message(bag)).toBe('B swapped Lum Berry for Life Orb.');
      expect(bag.giveChoiceTo(0)).toBeNull();
    });

    it('can be sold instead, once', () => {
      const bag = bagWith(mon('a', 'leftovers'));
      expect(bag.sellChoice()).toBeNull();
      bag.offerItem('life-orb', 'advance');
      expect(bag.sellChoice()).toBe('advance');
      expect(bag.sellChoice()).toBeNull();
      expect(bag.coins()).toBe(30);
      expect(items(bag)).toEqual(['leftovers']);
      expect(message(bag)).toBe('Sold Life Orb for coins.');
    });
  });
});
