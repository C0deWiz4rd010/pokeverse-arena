import { beforeEach, describe, expect, it } from 'vitest';
import { appStore } from '../../../core/storage/envelope-store';
import { LESSON_KEY, type LessonView } from '../../../game/rpg/tutorial';
import { BattleLesson } from './battle-lesson';

const view: LessonView = {
  menu: 'main',
  turns: 3,
  wild: false,
  forced: false,
  hpPct: 10,
  foeHpPct: 100,
  hasPotion: true,
  hasBall: false,
  canCatch: false,
};

describe('BattleLesson asked for again while a battle runs', () => {
  const stored = () => appStore.read<string | null>(LESSON_KEY, null);
  const battle = () => new BattleLesson(appStore, () => view);

  beforeEach(() => localStorage.clear());

  it('leaves the running battle alone and explains the next one', () => {
    appStore.write(LESSON_KEY, 'done');
    const running = battle();
    running.begin(() => true);
    appStore.write(LESSON_KEY, 'wanted');
    running.advance();
    expect(running.hint()).toBeNull();
    running.finish();
    expect(stored()).toBe('wanted');

    const next = battle();
    next.begin(() => true);
    expect(next.hint()?.id).toBe('potion');
  });
});
