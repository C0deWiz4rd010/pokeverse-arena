import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { I18nService } from '../../core/i18n/i18n.service';
import { TRAITS, card, ctx } from '../../game/modes/poker/cards.testing';
import { scoreHand } from '../../game/modes/poker/score';
import type { HandCtx } from '../../game/modes/poker/types';
import { loaders } from './page.testing';
import { PokerAssets } from './poker-assets';
import { PokerWords } from './poker-words';

describe('PokerWords', () => {
  let words: PokerWords;
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [PokerAssets, PokerWords, ...loaders().providers],
    });
    words = TestBed.inject(PokerWords);
  });

  /** Water cards of one egg group, all in other colors and shapes, with the colors switched off. */
  const score = (egg: string, cards: number, over: Partial<HandCtx> = {}) =>
    scoreHand(
      (['red', 'blue', 'green', 'brown', 'white'] as const)
        .slice(0, cards)
        .map((color) => card({ color, types: ['water'], eggGroups: [egg] })),
      ctx({ round: 12, boss: 'fog', ...over }),
      TRAITS,
    );

  it('never lets the number of an egg group look like a count of cards', async () => {
    expect(words.sources(score('water1', 5)).slice(0, 2)).toEqual([
      '5× Water',
      '5× Egg group Water 1',
    ]);
    expect(words.sources(score('water3', 3))).toContain('3× Egg group Water 3');
    expect(words.preview(score('water3', 3), false)).toMatch(
      /= [\d,]+\. 3 cards Water, 3 cards Egg group Water 3/,
    );
    await TestBed.inject(I18nService).set('de');
    expect(words.sources(score('water1', 5))).toContain('5× Eigruppe Wasser 1');
    expect(words.preview(score('water1', 5), false)).toContain('5 Karten Eigruppe Wasser 1');
  });

  it('says of a hand that wins the round, too, what counted', () => {
    expect(words.preview(score('water1', 5), true)).toMatch(
      /= [\d,]+\. That wins the round! 5 cards Water, 5 cards Egg group Water 1/,
    );
  });
});
