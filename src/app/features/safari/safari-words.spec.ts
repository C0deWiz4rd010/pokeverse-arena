import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { I18nService } from '../../core/i18n/i18n.service';
import { EASY, stateOf } from '../../game/modes/safari/safari.testing';
import type { Catch } from '../../game/modes/safari/types';
import { loaders } from './page.testing';
import { SafariWords } from './safari-words';
import { SafariService } from './safari.service';

const BAG: Catch[] = [{ id: EASY, p: 30, a: 1 }];

describe('SafariWords', () => {
  let words: SafariWords;
  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [SafariService, SafariWords, ...loaders().providers],
    });
    await TestBed.inject(SafariService).load();
    words = TestBed.inject(SafariWords);
  });

  it('tells species of the same name apart and never shows a slug', () => {
    expect(words.species(29)).toMatch(/♀$/);
    expect(words.species(32)).toMatch(/♂$/);
    expect(words.species(122)).toBe('Mr. Mime');
    expect(words.species(5000)).toBe('#5000');
  });

  it.each([
    [{ steps: 10, balls: 4 }, 'Final stretch: 4 balls left.', 'Keep 2 steps for the way to camp.'],
    [
      { steps: 2, balls: 1 },
      'Final stretch: 2 steps left.',
      'Go to camp now, or your backpack counts half!',
    ],
    [
      { steps: 1, balls: 9 },
      'Final stretch: 1 step left.',
      'Not enough steps for camp: your backpack counts half.',
    ],
    [{ steps: 10, balls: 5 }, null, null],
    // Without balls there is nothing left to decide.
    [{ steps: 1, balls: 0 }, null, null],
  ])('announces the last steps and balls: %o', (over, stretch, advice) => {
    const state = stateOf({ walks: 3, unrest: 60, bag: BAG, ...over });
    expect(words.stretch(state)).toBe(stretch);
    expect(words.advice(state)).toBe(advice);
    expect(words.advice({ ...state, bag: [] })).toBeNull();
  });

  it('writes numbers as the language does', async () => {
    expect(words.percent(125)).toBe('12.5');
    expect(words.percent(80)).toBe('8');
    await TestBed.inject(I18nService).set('de');
    expect(words.percent(125)).toBe('12,5');
    await TestBed.inject(I18nService).set('en');
  });
});
