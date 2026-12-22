import { ChangeDetectionStrategy, Component, afterNextRender, computed, ElementRef, inject, input, output, signal } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { RadioGroupDirective } from '../../../core/ui/radio-group/radio-group';
import { PLAYER_LOOKS } from '../../../game/rpg/cast';
import { LOOK_NAMES, NAME_MAX, trainerName, type PlayerLook } from './identity';
import { FaceComponent } from './face';
import { WalkerComponent } from './walker';

export interface NewTrainer {
  readonly name: string;
  readonly look: PlayerLook;
}

/** The step between "New Adventure" and the story: pick a look and a name. Both are prefilled. */
@Component({
  selector: 'pv-new-adventure',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, RadioGroupDirective, FaceComponent, WalkerComponent],
  template: `
    <form class="create" (submit)="start($event)">
      <h2 class="cr-title">{{ 'Who are you?' | t }}</h2>
      @if (nuzlocke()) { <p class="cr-nuz">💀 {{ 'Nuzlocke run' | t }}</p> }
      <div class="cr-looks" pvRadioGroup [attr.aria-label]="'Trainer look' | t">
        @for (l of looks; track l) {
          <button
            type="button"
            role="radio"
            class="cr-look"
            [attr.aria-checked]="look() === l"
            [attr.tabindex]="look() === l ? 0 : -1"
            [attr.aria-label]="names[l]"
            (click)="look.set(l)"
          >
            <pv-walker [key]="l" [walking]="look() === l" />
          </button>
        }
      </div>
      <div class="cr-who">
        <pv-face [key]="look()" />
        <label class="cr-name">
          <span>{{ 'Your name' | t }}</span>
          <input type="text" [attr.maxlength]="max" autocomplete="off" spellcheck="false" [value]="shown()" (input)="onInput($event)" />
        </label>
      </div>
      <div class="cr-actions">
        <button type="button" class="btn ghost" data-pad-back (click)="back.emit()">{{ 'Back' | t }}</button>
        <button type="submit" class="btn primary cr-start">{{ 'Start adventure' | t }}</button>
      </div>
    </form>
  `,
  styleUrl: './new-adventure.scss',
})
export class NewAdventureComponent {
  readonly nuzlocke = input(false);
  readonly started = output<NewTrainer>();
  readonly back = output<void>();

  protected readonly looks = PLAYER_LOOKS;
  protected readonly names = LOOK_NAMES;
  protected readonly max = NAME_MAX;
  protected readonly look = signal<PlayerLook>('boy');
  /** What was typed; until then the look's own name is offered. */
  private readonly typed = signal<string | null>(null);
  protected readonly shown = computed(() => this.typed() ?? LOOK_NAMES[this.look()]);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    // one tap (or Enter) starts: the start button is where focus lands
    afterNextRender(() => {
      host.querySelector<HTMLButtonElement>('.cr-start')?.focus({ preventScroll: true });
      host.scrollIntoView?.({ block: 'nearest' });
    });
  }

  protected onInput(e: Event): void {
    this.typed.set((e.target as HTMLInputElement).value);
  }

  protected start(e: Event): void {
    e.preventDefault();
    this.started.emit({ name: trainerName(this.shown(), LOOK_NAMES[this.look()]), look: this.look() });
  }
}
