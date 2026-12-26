import { describe, expect, it } from 'vitest';
import { DE } from '../../core/i18n/de.bundle';
import { DE_DATA_POKER } from '../../core/i18n/de.data.poker';
import { BOSS_IDS, bossOf } from '../../game/modes/poker/bosses';
import { TRAITS } from '../../game/modes/poker/cards.testing';
import { CHARM_IDS } from '../../game/modes/poker/charms';
import { DECKS, DECK_IDS } from '../../game/modes/poker/decks';
import { DECK_LOOK } from './deck-look';
import { BOSS_TEXTS, CHARM_TEXTS, CUT_WORDS, STAKE_TEXTS } from './effects';
import { focusTags, sharedTags } from './focus';
import { RARITY } from './shop';

/** Tables of texts, which `npm run i18n:check` does not see. */
describe('texts of Dex Poker', () => {
  const slots = (text: string) => [...text.matchAll(/\{\d\}/g)].map(([slot]) => slot).sort();

  it.each([
    ...CHARM_IDS.map((id) => [id, CHARM_TEXTS[id]] as const),
    ...BOSS_IDS.map((id) => [id, BOSS_TEXTS[id]] as const),
    ...STAKE_TEXTS.map((says, i) => [`stake ${i + 1}`, says] as const),
  ])('says what %s does, in German too, with every number', (_, { text, params }) => {
    const german = DE[text];
    expect(german, text).toBeTruthy();
    expect(slots(german!)).toEqual(slots(text));
    expect(new Set(slots(text)).size).toBe(params.length);
    for (const param of params) if (typeof param === 'string') expect(DE[param]).toBeTruthy();
  });

  it('never leaves a percent sign alone on the next line', () => {
    const german = Object.values(DE_DATA_POKER).filter((text) => text.includes('%'));
    expect(german.length).toBeGreaterThan(10);
    // A no-break space (U+00A0) stands before each of them.
    for (const text of german) expect(text).not.toMatch(/[^\u00a0]%/);
  });

  it('has a word, in German too, for the cards that a boss cuts', () => {
    for (const id of BOSS_IDS) {
      const word = CUT_WORDS[id];
      expect(!!word, id).toBe(!!bossOf(id).cuts);
      if (word) expect(DE[word], word).toBeTruthy();
    }
  });

  it('has German for the rarities and for the way the offers were drawn', () => {
    const all = [...Object.values(RARITY), 'Fits your deck', 'Fits a little', 'Surprise'];
    for (const text of all) expect(DE[text], text).toBeTruthy();
  });

  it('shows on every deck tile cards that are in it and share its color or type', () => {
    for (const id of DECK_IDS) {
      const { species } = DECKS[id];
      const tags = focusTags(species, TRAITS).slice(0, 2);
      for (const mon of DECK_LOOK[id]) {
        expect(species, id).toContain(mon);
        expect(sharedTags(TRAITS[mon - 1]!, tags).length, `${id} ${mon}`).toBeGreaterThan(0);
      }
    }
  });
});
