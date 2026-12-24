import { computed, signal } from '@angular/core';
import type { KeyValueStore } from '../../../core/storage/envelope-store';
import {
  LESSON_KEY,
  asLessonState,
  lessonHint,
  shouldTeach,
  type LessonId,
  type LessonState,
  type LessonView,
} from '../../../game/rpg/tutorial';

/** The hints of one Adventure battle: whether it is explained, and which hint is due. */
export class BattleLesson {
  private readonly active = signal(false);
  private readonly seen = signal<ReadonlySet<LessonId>>(new Set());

  /** `view` is null while there is nothing to choose; the battle log has the place then. */
  constructor(
    private readonly save: KeyValueStore,
    private readonly view: () => LessonView | null,
  ) {}

  readonly hint = computed(() => {
    const view = this.active() ? this.view() : null;
    return view && lessonHint(view, this.seen());
  });

  /** A battle begins or is resumed. `battled`: this player has fought before. */
  begin(battled: () => boolean): void {
    const state = this.save.read<LessonState | null>(LESSON_KEY, null, asLessonState);
    const teach = shouldTeach(state, state === null && battled());
    // Written at once: this very battle would make a newcomer look experienced after a reload.
    if (state === null) this.save.write<LessonState>(LESSON_KEY, teach ? 'wanted' : 'done');
    this.active.set(teach);
  }

  /** The player acted: whatever was on screen has been read, on the command menu too. */
  advance(): void {
    const view = this.active() ? this.view() : null;
    if (!view) return;
    const seen = this.seen();
    const shown = [view, { ...view, menu: 'main' as const }].flatMap((v) => lessonHint(v, seen)?.id ?? []);
    if (shown.length) this.seen.set(new Set([...seen, ...shown]));
  }

  /** Skipped, or the battle is over. */
  finish(): void {
    if (!this.active()) return;
    this.active.set(false);
    this.save.write<LessonState>(LESSON_KEY, 'done');
  }
}
