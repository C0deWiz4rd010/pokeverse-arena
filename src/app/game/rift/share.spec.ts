import { DE } from '../../core/i18n/de.bundle';
import { interpolate } from '../../core/i18n/i18n-params';
import type { ShareWording } from '../daily/daily';
import { dailyRun, dailySeed } from './daily';
import { buildRiftShare } from './share';
import type { RiftState } from './types';

const DAY = '2026-12-27';
const GERMAN: ShareWording = {
  t: (text, params) => {
    if (!DE[text]) throw new Error(`no German for "${text}"`);
    return interpolate(DE[text], params);
  },
  plural: (count, one, other) => GERMAN.t(count === 1 ? one : other, [count]),
  date: (key) => key.split('-').reverse().join('.'),
};
const ended = (change: Partial<RiftState>): RiftState => ({
  ...dailyRun(DAY),
  phase: 'end',
  ...change,
});
const share = (change: Partial<RiftState>, streak?: number, say?: ShareWording) =>
  buildRiftShare({ day: DAY, seed: dailySeed(DAY), state: ended(change), streak }, say).split('\n');

describe('the share text of a Daily Run', () => {
  it('shows the rooms as 15 squares, one line for each zone', () => {
    expect(share({ hp: 0, room: 7 }, 3)).toEqual([
      'PokéVerse Rift Hunter · 2026-12-27',
      '7 of 15 rooms done',
      '🟩🟩🟩🟩🟩',
      '🟩🟩🟥⬜⬜',
      '⬜⬜⬜⬜⬜',
      '🔥 3-day streak',
      'Same rooms for every trainer — PokéVerse Arena',
    ]);
  });

  it('and in German', () => {
    expect(share({ hp: 0, room: 0 }, 2, GERMAN)).toEqual([
      'PokéVerse Rissjäger · 27.12.2026',
      '0 von 15 Räumen geschafft',
      '🟥⬜⬜⬜⬜',
      '⬜⬜⬜⬜⬜',
      '⬜⬜⬜⬜⬜',
      '🔥 2-Tage-Serie',
      'Dieselben Räume für alle – PokéVerse Arena',
    ]);
  });

  it('has a cup for a win, and no lost room for a run that was ended', () => {
    const won = share({ won: true, room: 14 });
    expect(won[1]).toBe('🏆 15 of 15 rooms done');
    expect(won.slice(2, 5)).toEqual(Array(3).fill('🟩🟩🟩🟩🟩'));
    expect(share({ room: 3 }).join()).not.toContain('🟥');
  });

  it('leaves out a streak of one, and one that is not given', () => {
    expect(share({}, 1).join()).not.toContain('streak');
    expect(share({}).join()).not.toContain('streak');
  });
});
