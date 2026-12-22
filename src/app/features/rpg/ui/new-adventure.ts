import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { RadioGroupDirective } from '../../../core/ui/radio-group/radio-group';
import { PLAYER_LOOKS } from '../../../game/rpg/cast';
import { PRESET_LOOKS } from '../../../game/rpg/trainer/cast-looks';
import type { TrainerLook } from '../../../game/rpg/trainer/look';
import { sameLook } from '../../../game/rpg/trainer/look-codec';
import { LOOK_NAMES, NAME_MAX, trainerName, type PlayerLook } from './identity';
import { LookEditorComponent } from './look-editor';
import { LookPreviewComponent } from './look-preview';
import { WalkerComponent } from './walker';

export interface NewTrainer {
  readonly name: string;
  /** The chosen preset. */
  readonly look: PlayerLook;
  /** The player's own design on top of it, or null to wear the preset. */
  readonly design: TrainerLook | null;
}

/**
 * The step between "New Adventure" and the story: pick a look (a preset, or design one) and a name.
 * Both are prefilled, so one tap starts.
 */
@Component({
  selector: 'pv-new-adventure',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, RadioGroupDirective, LookEditorComponent, LookPreviewComponent, WalkerComponent],
  template: `
    <form class="create" [class.custom]="customising()" (submit)="start($event)" (keydown.escape)="done()">
      <h2 class="cr-title">{{ (customising() ? 'Design your trainer' : 'Who are you?') | t }}</h2>
      @if (nuzlocke()) { <p class="cr-nuz">💀 {{ 'Nuzlocke run' | t }}</p> }
      @if (customising()) {
        <pv-look-editor [look]="current()" (changed)="design.set($event)" />
      } @else {
        <div class="cr-looks" pvRadioGroup [attr.aria-label]="'Trainer look' | t">
          @for (l of looks; track l) {
            <button
              type="button"
              role="radio"
              class="cr-look"
              [attr.aria-checked]="!design() && preset() === l"
              [attr.tabindex]="preset() === l ? 0 : -1"
              [attr.aria-label]="names[l]"
              (click)="pick(l)"
            >
              <pv-walker [look]="presetLooks[l]" [walking]="!design() && preset() === l" />
            </button>
          }
        </div>
        <pv-look-preview [look]="current()" />
        <button type="button" class="btn cr-custom" (click)="customise()">
          <span aria-hidden="true">✎</span> {{ 'Customise' | t }}
        </button>
      }
      <label class="cr-name">
        <span>{{ 'Your name' | t }}</span>
        <input type="text" [attr.maxlength]="max" autocomplete="off" spellcheck="false" [value]="shown()" (input)="onInput($event)" />
      </label>
      <div class="cr-actions">
        @if (customising()) {
          <button type="button" class="btn ghost cr-done" data-pad-back (click)="done()">{{ 'Done' | t }}</button>
        } @else {
          <button type="button" class="btn ghost" data-pad-back (click)="back.emit()">{{ 'Back' | t }}</button>
        }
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
  protected readonly presetLooks = PRESET_LOOKS;
  protected readonly names = LOOK_NAMES;
  protected readonly max = NAME_MAX;
  protected readonly preset = signal<PlayerLook>('boy');
  protected readonly design = signal<TrainerLook | null>(null);
  protected readonly current = computed(() => this.design() ?? PRESET_LOOKS[this.preset()]);
  protected readonly customising = signal(false);
  /** What was typed; until then the preset's own name is offered. */
  private readonly typed = signal<string | null>(null);
  protected readonly shown = computed(() => this.typed() ?? LOOK_NAMES[this.preset()]);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  constructor() {
    // one tap (or Enter) starts: the start button is where focus lands
    afterNextRender(() => {
      this.host.querySelector<HTMLButtonElement>('.cr-start')?.focus({ preventScroll: true });
      this.host.scrollIntoView?.({ block: 'nearest' });
    });
  }

  protected pick(l: PlayerLook): void {
    this.preset.set(l);
    this.design.set(null);
  }

  protected customise(): void {
    this.customising.set(true);
    this.focusLater('[role="tab"]');
  }

  protected done(): void {
    if (!this.customising()) return;
    this.customising.set(false);
    this.focusLater('.cr-custom');
  }

  /** The control that was used is gone after the switch: put the focus where it continues. */
  private focusLater(selector: string): void {
    afterNextRender(() => this.host.querySelector<HTMLElement>(selector)?.focus(), { injector: this.injector });
  }

  protected onInput(e: Event): void {
    this.typed.set((e.target as HTMLInputElement).value);
  }

  protected start(e: Event): void {
    e.preventDefault();
    const look = this.preset();
    const own = this.design();
    this.started.emit({
      name: trainerName(this.shown(), LOOK_NAMES[look]),
      look,
      design: own && !sameLook(own, PRESET_LOOKS[look]) ? own : null,
    });
  }
}
