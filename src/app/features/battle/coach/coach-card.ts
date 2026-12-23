import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  InjectionToken,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { MoveNamePipe, SpeciesNamePipe } from '../../../core/api/species-names';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { safeGet, safeSet } from '../../../core/storage/safe-storage';
import type { BattleRecord, CoachChoice, CoachResult } from '../../../game/coach/types';
import { runCoach } from './coach-runner';

export const COACH_KEY = 'pv:battle:coach';

/** Swapped in specs. */
export const COACH_RUNNER = new InjectionToken<typeof runCoach>('COACH_RUNNER', {
  providedIn: 'root',
  factory: () => runCoach,
});

const LUCK_TEXT = {
  crit: 'Luck turned turn {0}: the foe landed a critical hit.',
  miss: 'Luck turned turn {0}: your attack missed.',
  flinch: 'Luck turned turn {0}: your Pokémon flinched.',
} as const;

/** The battle coach under a lost match: it searches on its own and can be switched off. */
@Component({
  selector: 'pv-coach-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, TranslatePipe, SpeciesNamePipe, MoveNamePipe],
  templateUrl: './coach-card.html',
  styleUrl: './coach-card.scss',
})
export class CoachCardComponent {
  /** The lost match to look at. */
  readonly record = input.required<BattleRecord>();

  private readonly run = inject(COACH_RUNNER);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly on = signal(safeGet(COACH_KEY) !== 'off');
  protected readonly progress = signal(0);
  protected readonly result = signal<CoachResult | null>(null);

  protected readonly advice = computed(() => {
    const r = this.result();
    return r?.kind === 'advice' ? r : null;
  });
  protected readonly luckText = LUCK_TEXT;

  constructor() {
    effect((onCleanup) => {
      const record = this.record();
      if (!this.on()) return;
      this.result.set(null);
      this.progress.set(0);
      onCleanup(
        this.run(record, {
          progress: (v) => this.progress.set(v),
          done: (result) => this.result.set(result),
        }),
      );
    });
  }

  protected toggle(on: boolean): void {
    safeSet(COACH_KEY, on ? 'on' : 'off');
    this.on.set(on);
    // The pressed button is gone with the switch; focus moves to the one that undoes it.
    afterNextRender(
      () =>
        this.host.nativeElement
          .querySelector<HTMLButtonElement>(on ? '.coach-off' : '.coach-ask')
          ?.focus(),
      { injector: this.injector },
    );
  }

  /** How a choice reads: a sentence with its names, or a bare move name. */
  protected label(c: CoachChoice): 'move' | 'tera' | 'pivot' | 'switch' | 'send' {
    if (c.kind !== 'move') return c.kind;
    if (c.pivotTo !== undefined) return 'pivot';
    return c.tera ? 'tera' : 'move';
  }

  protected moveOf(c: CoachChoice): string {
    return c.kind === 'move' ? c.move : '';
  }

  /** The Pokémon a switch or send-in brings. */
  protected nameOf(c: CoachChoice): string {
    return c.kind === 'move' ? '' : c.name;
  }
}
