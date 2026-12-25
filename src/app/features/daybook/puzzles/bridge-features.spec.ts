import { describe, expect, it } from 'vitest';
import { BRIDGE_FEATURES } from '../../../game/modes/daybook/bridge';
import { TRAITS } from '../../../game/modes/daybook/page.testing';
import { traitWords } from '../../../game/modes/trait-words';
import { featureWords, sharedWords } from './bridge-features';

describe('the words of the bridge puzzle', () => {
  it('are those of all modes, but "no eggs" says that it never counts', () => {
    let without = 0;
    for (const mon of TRAITS) {
      for (const feature of BRIDGE_FEATURES) {
        const words = featureWords(mon, feature);
        if (feature === 'egg' && mon.eggGroups.includes('no-eggs')) {
          expect(words).toEqual(['Undiscovered (never counts)']);
          without++;
        } else {
          expect(words).toEqual(traitWords(mon, feature));
        }
      }
    }
    expect(without).toBeGreaterThan(100);
  });

  it('leave that group out of what two species share', () => {
    const [mewtwo, mew] = [TRAITS[149]!, TRAITS[150]!];
    expect(sharedWords(mew, mewtwo, 'egg')).toEqual([]);
    expect(sharedWords(mew, mewtwo, 'type')).toEqual(['Psychic']);
  });
});
