/** The Type Lab's training tab: rounds of ten matchups that lean towards the weak ones. */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { recordProgress } from '../../core/progress/record';
import { SaveService } from '../../core/storage/save.service';
import { titleCase } from '../../core/ui/format';
import { IconComponent } from '../../core/ui/icon/icon';
import { TypeBadgeComponent } from '../../core/ui/type-badge/type-badge';
import { effectivenessLabel } from '../../core/utils/type-chart';
import {
  EMPTY_MASTERY,
  LEARNED_BOX,
  SINGLE_MATCHUPS,
  answer,
  buildRound,
  choicesFor,
  learnedCount,
  parseMastery,
  summary,
  type Mastery,
  type Multiplier,
  type Question,
  type Round,
} from '../../game/learn/type-quiz';

export const MASTERY_KEY = 'type-lab:mastery';

const SHOWN: Readonly<Record<Multiplier, string>> = {
  0: '×0',
  0.25: '×¼',
  0.5: '×½',
  1: '×1',
  2: '×2',
  4: '×4',
};

@Component({
  selector: 'pv-type-train',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, TypeBadgeComponent, IconComponent],
  templateUrl: './type-train.html',
  styleUrl: './type-train.scss',
  host: { '(keydown)': 'onKey($event)' },
})
export class TypeTrainComponent {
  readonly openChart = output<void>();

  private readonly save = inject(SaveService);
  private readonly i18n = inject(I18nService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly total = SINGLE_MATCHUPS;
  protected readonly learnedAfter = LEARNED_BOX;
  protected readonly shown = SHOWN;

  protected readonly mastery = signal<Mastery>(this.read());
  protected readonly round = signal<Round | null>(null);
  /** The answer just given, while its feedback is on screen. */
  protected readonly given = signal<Multiplier | null>(null);

  protected readonly learned = computed(() => learnedCount(this.mastery()));
  /** Position of the question on screen. */
  protected readonly at = computed(() => {
    const round = this.round();
    return round ? round.index - (this.given() === null ? 0 : 1) : 0;
  });
  protected readonly question = computed(() => this.round()?.questions[this.at()] ?? null);
  protected readonly choices = computed(() => {
    const q = this.question();
    return q ? choicesFor(q) : [];
  });
  protected readonly result = computed(() => {
    const round = this.round();
    if (!round || this.given() !== null || round.index < round.questions.length) return null;
    return summary(round, this.mastery());
  });

  protected readonly asked = computed(() => {
    const q = this.question();
    if (!q) return '';
    const [first = '', second] = q.defender.map((t) => this.typeName(t));
    const move = this.typeName(q.attacker);
    return second === undefined
      ? this.i18n.t('A {0} move hits a {1} Pokémon. How much damage?', [move, first])
      : this.i18n.t('A {0} move hits a {1}/{2} Pokémon. How much damage?', [move, first, second]);
  });

  protected readonly feedback = computed(() => {
    const q = this.question();
    const given = this.given();
    if (!q || given === null) return '';
    return given === q.answer
      ? `${this.i18n.t('Right!')} ${this.i18n.t(effectivenessLabel(q.answer))}.`
      : this.i18n.t('Not quite. It is {0}.', [SHOWN[q.answer]]);
  });

  constructor() {
    this.save.onExternalChange(
      MASTERY_KEY,
      () => this.mastery.set(this.read()),
      inject(DestroyRef),
    );
  }

  private read(): Mastery {
    return this.save.read(MASTERY_KEY, EMPTY_MASTERY, parseMastery);
  }

  private typeName(type: string): string {
    return this.i18n.t(titleCase(type));
  }

  protected label(value: Multiplier): string {
    return effectivenessLabel(value);
  }

  protected start(missed?: readonly Question[]): void {
    const only = missed?.map((q) => q.key);
    this.given.set(null);
    this.round.set(buildRound(this.mastery(), `${Date.now()}`, only ? { only } : {}));
    this.focus('.asked');
  }

  protected choose(value: Multiplier): void {
    const round = this.round();
    if (!round || this.given() !== null || !this.question()) return;
    const next = answer(round, this.mastery(), value);
    this.round.set(next.round);
    this.given.set(value);
    this.mastery.set(next.mastery);
    this.save.write(MASTERY_KEY, next.mastery);
    if (next.round.index >= next.round.questions.length)
      recordProgress({ kind: 'activity', what: 'type-train' });
    this.focus('.next');
  }

  protected next(): void {
    this.given.set(null);
    this.focus(this.result() ? '.score' : '.asked');
  }

  protected stop(): void {
    this.given.set(null);
    this.round.set(null);
    this.focus('.start');
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey || !this.question()) return;
    if (this.given() === null) {
      const choice = this.choices()[Number(event.key) - 1];
      if (choice === undefined) return;
      event.preventDefault();
      this.choose(choice);
    } else if (event.key === 'Enter' && !(event.target as Element).closest('button')) {
      // on a button, Enter already presses it
      event.preventDefault();
      this.next();
    }
  }

  /** The pressed button disappears with its screen; keep the focus inside. */
  private focus(selector: string): void {
    afterNextRender(
      () => {
        const el = this.host.nativeElement.querySelector<HTMLElement>(selector);
        el?.focus({ preventScroll: true });
        // Focus alone counts a button under the fixed bottom bar as visible; the scroll margin
        // of the styles knows better.
        el?.scrollIntoView?.({ block: 'nearest' });
      },
      { injector: this.injector },
    );
  }
}
