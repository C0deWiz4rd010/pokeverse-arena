import { DE } from '../../../core/i18n/de.bundle';
import { interpolate } from '../../../core/i18n/i18n-params';
import type { ShareWording } from '../../daily/daily';
import { buildPokerShare, type PokerShareInput } from './share';

const GERMAN: ShareWording = {
  t: (text, params) => {
    if (!DE[text]) throw new Error(`no German for "${text}"`);
    return interpolate(DE[text], params);
  },
  plural: (count, one, other) => GERMAN.t(count === 1 ? one : other, [count]),
  date: (key) => key.split('-').reverse().join('.'),
};
const lost = (cleared: number) => ({ cleared, won: false, quit: false });
const ofRun = (run: PokerShareInput['run'], streak?: number) =>
  buildPokerShare({ day: '2027-02-01', run, streak }).split('\n');

describe('the share text of a daily run', () => {
  it('shows the rounds as 15 squares, in English', () => {
    expect(ofRun(lost(11), 6)).toEqual([
      'PokéVerse Dex Poker · 2027-02-01',
      'Round 12 of 15',
      '🟩🟩🟩🟩🟩',
      '🟩🟩🟩🟩🟩',
      '🟩🟥⬜⬜⬜',
      '🔥 6-day streak',
      'Same deck for every trainer — PokéVerse Arena',
    ]);
  });

  it('and in German', () => {
    const text = buildPokerShare({ day: '2027-02-01', run: lost(4), streak: 2 }, GERMAN);
    expect(text.split('\n')).toEqual([
      'PokéVerse Dex-Poker · 01.02.2027',
      'Runde 5 von 15',
      '🟩🟩🟩🟩🟥',
      '⬜⬜⬜⬜⬜',
      '⬜⬜⬜⬜⬜',
      '🔥 2-Tage-Serie',
      'Dasselbe Deck für alle – PokéVerse Arena',
    ]);
  });

  it('has a cup for all 15 rounds, and no lost round after giving up', () => {
    const won = ofRun({ cleared: 15, won: true, quit: false });
    expect(won[1]).toBe('🏆 Round 15 of 15');
    expect(won.slice(2, 5)).toEqual(Array(3).fill('🟩🟩🟩🟩🟩'));
    const quit = ofRun({ cleared: 3, won: false, quit: true });
    expect(quit.slice(1, 3)).toEqual(['Round 4 of 15', '🟩🟩🟩⬜⬜']);
    // Given up in the shop after round 14, the last one was not reached.
    expect(ofRun({ cleared: 14, won: false, quit: true })[4]).toBe('🟩🟩🟩🟩⬜');
  });

  it('leaves out a streak of one, and one that is not given', () => {
    expect(ofRun(lost(0), 1).join()).not.toContain('streak');
    expect(ofRun(lost(0)).join()).not.toContain('streak');
  });
});
