import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon/icon';
import { AnyFingerDirective } from '../controls/any-finger';
import { keyOf } from '../controls/labels';
import type { InputMode } from '../controls/rift-input';
import { LESSON_STEPS, type Lesson } from './lesson';

type Words = Readonly<Record<InputMode, string>>;

const WALK: Words = {
  keys: 'Walk around with WASD or the arrow keys.',
  pad: 'Walk around with the left stick or the d-pad.',
  touch: 'Walk around: put your thumb on the stick and push it.',
};
const ATTACK: Words = {
  keys: 'There is a foe! Walk right up to it and press {0}: up close it hits hardest.',
  pad: 'There is a foe! Walk right up to it and press {0}: up close it hits hardest.',
  touch:
    'There is a foe! Walk right up to it and tap the big round button: up close it hits hardest.',
};
const DODGE: Words = {
  keys: 'Watch out! An attack is about to land in the marked area. Roll out of it: press {0}.',
  pad: 'Watch out! An attack is about to land in the marked area. Roll out of it: press {0}.',
  touch:
    'Watch out! An attack is about to land in the marked area. Roll out of it: tap the button with the wind.',
};
const WALKED: Words = {
  keys: 'Walking out of it works too. But rolling is faster! Try it now: press {0}.',
  pad: 'Walking out of it works too. But rolling is faster! Try it now: press {0}.',
  touch:
    'Walking out of it works too. But rolling is faster! Try it now: tap the button with the wind.',
};
/** Without a direction you roll away from the foe, and that may be into a wall. */
const HIT: Words = {
  keys: 'That one hit you. It costs you nothing here. Try again: walk and press {0} at the same time.',
  pad: 'That one hit you. It costs you nothing here. Try again: walk and press {0} at the same time.',
  touch:
    'That one hit you. It costs you nothing here. Try again: walk and tap the button with the wind at the same time.',
};
const SECOND: Words = {
  keys: 'You have three more attacks. They are stronger but need a break each time. Try one: {0}, {1} or {2}.',
  pad: 'You have three more attacks. They are stronger but need a break each time. Try one: {0}, {1} or {2}.',
  touch:
    'You have three more attacks. They are stronger but need a break each time. Tap one of the smaller buttons with a type sign.',
};

/**
 * What to do now, over the room of the tutorial, in the words for what you play with. The way out is
 * always there: this button, and the pause menu for whoever has no pointer at hand.
 */
@Component({
  selector: 'pv-rift-coach',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AnyFingerDirective, IconComponent, TranslatePipe],
  template: `
    <div class="steps">
      <span class="sr-only">{{ 'Step {0} of {1}' | t: [index() + 1, steps.length] }}</span>
      @for (step of steps; track step) {
        <span class="step" aria-hidden="true" [class.now]="$index === index()">
          @if ($index < index()) {
            <pv-icon name="check" [strokeWidth]="4" />
          } @else {
            {{ $index + 1 }}
          }
        </span>
      }
      <button type="button" class="btn btn-ghost" pvAnyFinger (click)="skip.emit()">
        {{ 'Skip' | t }}
      </button>
    </div>
    <p class="text" aria-live="polite">{{ text() | t: keys() }}</p>
    @if (menuKey(); as key) {
      <p class="more">{{ 'Pause or skip: {0}' | t: [key] }}</p>
    }
  `,
  styleUrl: './coach.scss',
  host: { '[class.swap]': 'swap()' },
})
export class RiftCoachComponent {
  readonly lesson = input.required<Lesson>();
  readonly mode = input.required<InputMode>();
  /** Attack 1 goes off by itself, so nobody has to press for it. */
  readonly auto = input(false);
  /** Everything on the other side, see the controls. */
  readonly swap = input(false);
  readonly skip = output<void>();

  private readonly i18n = inject(I18nService);
  protected readonly steps = LESSON_STEPS;
  protected readonly index = computed(() => LESSON_STEPS.indexOf(this.lesson().step()));

  protected readonly text = computed(() => {
    const mode = this.mode();
    switch (this.lesson().step()) {
      case 'walk':
        return WALK[mode];
      case 'attack':
        return this.auto()
          ? 'There is a foe! Your first attack goes off by itself. Walk right up to it: up close it hits hardest.'
          : ATTACK[mode];
      case 'dodge': {
        const note = this.lesson().note();
        return (note === 'hit' ? HIT : note === 'walked' ? WALKED : DODGE)[mode];
      }
      case 'second':
        return SECOND[mode];
      case 'card':
        return 'Very good! That was all the fighting.';
    }
  });

  /** The keys that the text names, none for fingers. */
  protected readonly keys = computed(() => {
    const step = this.lesson().step();
    const buttons = step === 'dodge' ? [0] : step === 'attack' ? [1] : [2, 3, 4];
    return buttons.map((button) => keyOf(this.mode(), button, this.i18n.t('Space')) ?? '');
  });
  protected readonly menuKey = computed(
    () => ({ keys: 'Esc', pad: 'Start', touch: null })[this.mode()],
  );
}
