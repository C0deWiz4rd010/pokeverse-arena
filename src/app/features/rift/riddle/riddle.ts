import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { SfxService } from '../../../core/audio/sfx.service';
import { tr, type I18nText } from '../../../core/i18n/i18n-params';
import { PluralPipe } from '../../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { titleCase, typeColorVar } from '../../../core/ui/format';
import { IconComponent } from '../../../core/ui/icon/icon';
import { TYPE_ICONS } from '../../../core/ui/icon/type-icons';
import type { PokemonType } from '../../../core/utils/type-chart';
import type { Riddle } from '../../../game/rift/riddle';
import { CardPage } from '../cards/card-page';
import { RiftFaceComponent } from '../cards/face';
import { AnyFingerDirective } from '../controls/any-finger';

/** What came of an answer. */
export interface Answered {
  /** The question it belongs to: the run may be in the next room by now. */
  readonly riddle: Riddle;
  readonly index: number;
  /** Sparks you got all the same; 0 for the right one. */
  readonly sparks: number;
}

type Words = Readonly<Record<Riddle['ask'], string>>;
export const QUESTIONS: Words = {
  double: 'Which type hits {0} twice as hard?',
  half: 'Which type hits {0} only half as hard?',
  none: 'Which type does nothing at all to {0}?',
};
/** The question and its answer in one sentence. */
export const TRUTHS: Words = {
  double: '{0} hits {1} twice as hard.',
  half: '{0} hits {1} only half as hard.',
  none: '{0} does nothing at all to {1}.',
};

const nameOf = (type: PokemonType): I18nText => tr(titleCase(type));

/** One question about types without a clock, and right after the answer what is true. */
@Component({
  selector: 'pv-rift-riddle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AnyFingerDirective, IconComponent, PluralPipe, RiftFaceComponent, TranslatePipe],
  templateUrl: './riddle.html',
  styleUrl: './riddle.scss',
  host: { class: 'cards-page' },
})
export class RiftRiddleComponent {
  readonly riddle = input.required<Riddle>();
  /** Null as long as the question is open. */
  readonly result = input<Answered | null>(null);
  readonly answer = output<number>();
  readonly goOn = output<void>();

  private readonly sfx = inject(SfxService);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  protected readonly page = new CardPage({
    news: () => [this.riddle(), this.result()],
    heading: this.heading,
  });

  protected readonly question = computed(() => {
    const { ask, target } = this.riddle();
    return tr(QUESTIONS[ask], [nameOf(target)]);
  });
  protected readonly truth = computed(() => {
    const { ask, target, answers, right } = this.riddle();
    return tr(TRUTHS[ask], [nameOf(answers[right]), nameOf(target)]);
  });
  protected readonly target = computed(() => {
    const { target } = this.riddle();
    return { icon: TYPE_ICONS[target], color: typeColorVar(target) };
  });
  protected readonly solved = computed(() => this.result()?.index === this.riddle().right);
  protected readonly answers = computed(() => {
    const { answers, right } = this.riddle();
    const chosen = this.result()?.index;
    return answers.map((type, i) => ({
      face: { icon: TYPE_ICONS[type], name: titleCase(type) },
      color: typeColorVar(type),
      right: i === right,
      chosen: i === chosen,
    }));
  });

  protected choose(index: number): void {
    if (this.result() || !this.page.done()) return;
    this.sfx.play(index === this.riddle().right ? 'levelup' : 'tap');
    this.answer.emit(index);
  }

  protected leave(): void {
    if (!this.page.done()) return;
    this.sfx.play('tap');
    this.goOn.emit();
  }
}
