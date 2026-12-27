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
import { RouterLink } from '@angular/router';
import { SpeciesNamesService } from '../../../core/api/species-names';
import { PluralPipe } from '../../../core/i18n/i18n.pipes';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { typeColorVar } from '../../../core/ui/format';
import { IconComponent } from '../../../core/ui/icon/icon';
import { ModalDirective } from '../../../core/ui/modal/modal';
import { nextStart, type NextStart } from '../../../game/rift/daily';
import { shardsOf } from '../../../game/rift/risk';
import type { RiftState } from '../../../game/rift/types';
import { RiftOptionsButtonComponent } from '../options/options-button';
import { AnyFingerDirective } from './any-finger';
import { keyOf, type ButtonInfo } from './labels';
import type { InputMode } from './rift-input';

/** What closes the menu or presses a button in it. */
const PRESSES: readonly string[] = ['Escape', 'Enter', ' '];

/** By what the next start of the room costs, which leaving brings about. */
const DAILY_FATES: Readonly<Record<NextStart, string>> = {
  free: 'If you leave, your run is still there. This room then begins anew, this time for free.',
  half: 'If you leave, your run is still there. This room then begins anew, but with only half your HP.',
  defeat:
    'Stay and finish this room! It cannot begin anew any more: if you leave now, the run is over.',
};

/**
 * The game stands still: go on, leave or end the run, and which button does what. Leaving keeps the
 * run, ending it does not, so only that is asked about.
 */
@Component({
  selector: 'pv-rift-pause',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AnyFingerDirective,
    IconComponent,
    ModalDirective,
    PluralPipe,
    RiftOptionsButtonComponent,
    RouterLink,
    TranslatePipe,
  ],
  template: `
    <div
      class="layer"
      role="dialog"
      aria-labelledby="rift-pause"
      [attr.aria-describedby]="!asking() && run()?.risk ? 'rift-kind' : null"
      pvModal
      (pvModalClose)="asking() ? ask(false) : goOn.emit()"
    >
      <div class="panel">
        @if (asking()) {
          <h2 id="rift-pause">{{ 'End this run?' | t }}</h2>
          <p class="fate">
            {{ 'You cannot go on with it after that.' | t }}
            @if (run()?.daily) {
              {{ 'Your one try is then used up, and it brings no coins.' | t }}
            }
            @if (saved() && shards(); as more) {
              {{ more | tn: 'You keep its {0} Rift shard.' : 'You keep its {0} Rift shards.' }}
            }
          </p>
          <div class="actions">
            <button
              type="button"
              class="btn btn-primary"
              data-autofocus
              data-pad-back
              pvAnyFinger
              (click)="ask(false)"
            >
              {{ 'Keep playing' | t }}
            </button>
            <button type="button" class="btn" pvAnyFinger (click)="quit.emit()">
              {{ 'End the run' | t }}
            </button>
          </div>
        } @else {
          <h2 id="rift-pause">{{ 'Paused' | t }}</h2>
          <!-- The Daily Run has a level too, and level 0 is no news. -->
          @if (run()?.risk; as level) {
            <p id="rift-kind" class="kind">
              @if (run()?.daily) {
                {{ 'Daily Run' | t }} ·
              }
              {{ 'Risk level {0}' | t: [level] }}
            </p>
          }
          <div class="actions">
            <button
              type="button"
              class="btn btn-primary"
              data-autofocus
              pvAnyFinger
              (click)="goOn.emit()"
            >
              {{ 'Continue' | t }}
            </button>
            <pv-rift-options-button />
            <pv-rift-options-button page="help" />
            @if (run()) {
              <pv-rift-options-button page="book" />
            }
            @if (lesson()) {
              <button type="button" class="btn btn-ghost" pvAnyFinger (click)="quit.emit()">
                {{ 'Skip the tutorial' | t }}
              </button>
            }
            <a class="btn btn-ghost" pvAnyFinger routerLink="/play">{{ 'Leave' | t }}</a>
            @if (run()) {
              <button type="button" class="btn btn-ghost" data-ask pvAnyFinger (click)="ask(true)">
                {{ 'End the run' | t }}
              </button>
            }
          </div>
          @if (run()) {
            <p class="fate">{{ fate() | t }}</p>
          }
          <ul [attr.aria-label]="'Your attacks' | t">
            @for (row of rows(); track row.id) {
              <li>
                <span class="sign" [style.--c]="row.color"><pv-icon [name]="row.icon" /></span>
                <span class="name">{{ row.name }}</span>
                @if (row.key) {
                  <kbd>{{ row.key }}</kbd>
                }
              </li>
            }
          </ul>
          @if (mode() === 'keys') {
            <p>{{ 'Walk with WASD or the arrow keys. The keys 1 to 4 attack too.' | t }}</p>
          } @else if (mode() === 'pad') {
            <p>{{ 'Walk with the left stick or the d-pad.' | t }}</p>
          }
        }
      </div>
    </div>
  `,
  styleUrl: './pause-dialog.scss',
})
export class RiftPauseComponent {
  readonly buttons = input.required<readonly ButtonInfo[]>();
  readonly mode = input.required<InputMode>();
  /** The run you are in, if any: a demo has nothing that could be left or ended. */
  readonly run = input<RiftState | null>(null);
  /** Whether it is still there after you leave. */
  readonly saved = input(false);
  /** You are in the tutorial, which can be skipped. */
  readonly lesson = input(false);
  readonly goOn = output<void>();
  /** The run or the tutorial ends here and now. */
  readonly quit = output<void>();

  private readonly i18n = inject(I18nService);
  private readonly names = inject(SpeciesNamesService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly asking = signal(false);
  protected readonly shards = computed(() => shardsOf(this.run()!));

  /** What becomes of the run when you leave: in the Daily Run a room cannot begin anew forever. */
  protected readonly fate = computed(() => {
    const run = this.run()!;
    if (!this.saved()) return 'Not everything of this run is saved. If you leave, you may lose it.';
    if (run.phase !== 'room') return 'If you leave, your run is still there.';
    if (!run.daily) return 'If you leave, your run is still there. This room then begins anew.';
    return DAILY_FATES[nextStart(run)];
  });

  constructor() {
    // On the way down, before the dialog and its buttons hear of it.
    this.host.addEventListener('keydown', ignoreRepeats, true);
  }

  /** The button that was pressed goes away with its half of the menu, so the focus moves on. */
  protected ask(on: boolean): void {
    this.asking.set(on);
    const next = on ? '[data-autofocus]' : '[data-ask]';
    afterNextRender(() => this.host.querySelector<HTMLElement>(next)?.focus(), {
      injector: this.injector,
    });
  }

  /** The attacks first; the dodge has the lowest number but comes last. */
  protected readonly rows = computed(() => {
    const [dodge, ...attacks] = this.buttons();
    return [...attacks, dodge!].map((button) => ({
      id: button.id,
      icon: button.icon,
      color: button.type ? typeColorVar(button.type) : null,
      name: button.move ? this.names.move(button.move) : this.i18n.t('Dodge'),
      key: keyOf(this.mode(), button.id, this.i18n.t('Space')),
    }));
  });
}

/** The key that opened a menu may still be down, and its repeats must not press anything in it. */
export function ignoreRepeats(event: KeyboardEvent): void {
  if (!event.repeat || !PRESSES.includes(event.key)) return;
  event.preventDefault();
  event.stopPropagation();
}
