/** The share text of a daily run. It never names a card, a deck or a boss, and nothing of the player. */
import { interpolate } from '../../../core/i18n/i18n-params';
import type { ShareWording } from '../../daily/daily';
import { ROUNDS } from './targets';
import type { PokerState } from './types';

export interface PokerShareInput {
  readonly day: string;
  readonly run: Pick<PokerState, 'cleared' | 'won' | 'quit'>;
  /** Pass it only for today's run; shown from two days on. */
  readonly streak?: number;
}

const ENGLISH: ShareWording = {
  t: (text, params) => interpolate(text, params),
  plural: (count, one, other) => interpolate(count === 1 ? one : other, [count]),
  date: (key) => key,
};

/** Three lines of five, or a phone would break one line of fifteen anywhere. */
const PER_LINE = 5;

/** Won, lost, not reached. A round in which the run was given up is not lost. */
function squares({ cleared, won, quit }: PokerShareInput['run']): readonly string[] {
  const lost = won || quit ? -1 : cleared;
  const all = Array.from({ length: ROUNDS }, (_, i) =>
    i < cleared ? '🟩' : i === lost ? '🟥' : '⬜',
  );
  const lines: string[] = [];
  for (let i = 0; i < ROUNDS; i += PER_LINE) lines.push(all.slice(i, i + PER_LINE).join(''));
  return lines;
}

export function buildPokerShare(
  { day, run, streak = 0 }: PokerShareInput,
  say: ShareWording = ENGLISH,
): string {
  const round = say.t('Round {0} of 15', [Math.min(ROUNDS, run.cleared + 1)]);
  return [
    say.t('PokéVerse Dex Poker · {0}', [say.date(day)]),
    run.won ? `🏆 ${round}` : round,
    ...squares(run),
    ...(streak >= 2 ? [say.t('🔥 {0}-day streak', [streak])] : []),
    say.t('Same deck for every trainer — PokéVerse Arena'),
  ].join('\n');
}
