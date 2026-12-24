import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { TERRAIN_INFO, WEATHER_INFO, type Terrain, type Weather } from '../../../game/engine';
import { PluralPipe } from '../../i18n/i18n.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

interface Chip {
  readonly label: string;
  readonly turns: number;
  readonly kind: 'weather' | 'terrain';
}

/** A condition of one side or of the whole field: a screen, Tailwind, Trick Room, a hazard. */
export interface SideCondition {
  readonly id: string;
  readonly label: string;
  readonly owner: 'you' | 'foe' | 'field';
  readonly turns: number;
  /** Stacked hazard layers. */
  readonly layers?: number;
}

let nextId = 0;

/**
 * The active battle conditions. One is shown as a chip. Two or more would cover the name plates of
 * a narrow arena, so there they fold into one button; a wide arena lists them in its free corner.
 * The arena must be a size container.
 */
@Component({
  imports: [TranslatePipe, PluralPipe],
  selector: 'pv-field-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.many]': 'many()',
    '(keydown)': 'onKey($event)',
    '(focusin)': 'held.set(true)',
    '(focusout)': 'onFocusOut($event)',
    '(document:click)': 'onOutside($event)',
  },
  template: `
    @if (many()) {
      <button
        type="button"
        class="field-more"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="listId"
        (click)="open.set(!open())"
      >
        {{ total() | tn: '{0} field condition' : '{0} field conditions' }}
        <span aria-hidden="true">{{ open() ? '▴' : '▾' }}</span>
      </button>
    }
    @if (total() || held()) {
      <!-- a stop for the keyboard, because the list can scroll -->
      <div
        class="list"
        [id]="listId"
        [class.open]="open()"
        [attr.tabindex]="many() ? 0 : null"
        [attr.role]="many() ? 'group' : null"
        [attr.aria-label]="many() ? ('Field conditions' | t) : null"
      >
        @if (!total()) {
          <span class="chip">{{ 0 | tn: '{0} field condition' : '{0} field conditions' }}</span>
        }
        @if (chips().length) {
          <div class="field-banner" aria-live="polite">
            @for (c of chips(); track c.label) {
              <span
                class="chip"
                [class.weather]="c.kind === 'weather'"
                [class.terrain]="c.kind === 'terrain'"
              >
                {{ c.label | t }}
                @if (c.turns > 0) {
                  <small>{{ c.turns }}</small>
                }
              </span>
            }
          </div>
        }
        @if (sides().length) {
          <ul class="field-chips" [attr.aria-label]="many() ? null : ('Field conditions' | t)">
            @for (c of sides(); track c.id) {
              <li [attr.data-owner]="c.owner">
                @if (owners(); as names) {
                  @if (c.owner !== 'field') {
                    <bdi class="who">{{ names[c.owner === 'you' ? 0 : 1] }}</bdi>
                  }
                } @else {
                  <span class="who">{{
                    (c.owner === 'you' ? 'You' : c.owner === 'foe' ? 'Foe' : 'Field') | t
                  }}</span>
                }
                {{ c.label | t }}
                @if (c.turns > 0) {
                  <small>{{ c.turns }}</small>
                }
                @if ((c.layers ?? 0) > 1) {
                  <small>×{{ c.layers }}</small>
                }
              </li>
            }
          </ul>
        }
      </div>
    }
  `,
  styleUrl: './field-banner.scss',
})
export class FieldBannerComponent {
  readonly weather = input.required<Weather>();
  readonly terrain = input.required<Terrain>();
  readonly weatherTurns = input<number>(0);
  readonly terrainTurns = input<number>(0);
  readonly sides = input<readonly SideCondition[]>([]);
  /** Names that stand for "You" and "Foe" (a duel between two people). */
  readonly owners = input<readonly [string, string]>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly listId = `pv-field-list-${nextId++}`;
  protected readonly open = signal(false);
  /** The button or the list has focus: both stay when conditions run out, so focus is not lost. */
  protected readonly held = signal(false);

  protected readonly chips = computed<Chip[]>(() => {
    const out: Chip[] = [];
    const w = this.weather();
    if (w !== 'none')
      out.push({ label: WEATHER_INFO[w].label, turns: this.weatherTurns(), kind: 'weather' });
    const t = this.terrain();
    if (t !== 'none')
      out.push({ label: TERRAIN_INFO[t].label, turns: this.terrainTurns(), kind: 'terrain' });
    return out;
  });
  protected readonly total = computed(() => this.chips().length + this.sides().length);
  protected readonly many = computed(() => this.total() > 1 || this.held());

  constructor() {
    // otherwise the list would pop open by itself when the next condition starts
    effect(() => {
      if (!this.many()) this.open.set(false);
    });
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.open()) {
      event.preventDefault();
      this.open.set(false);
      this.host.nativeElement.querySelector<HTMLElement>('.field-more')?.focus();
      // the battles skip the playing turn on Space / Enter: on this button they open the list
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.stopPropagation();
    }
  }

  protected onFocusOut(event: FocusEvent): void {
    const to = event.relatedTarget as Node | null;
    if (this.host.nativeElement.contains(to)) return;
    this.held.set(false);
    // no target: the window lost the focus, or a click that onOutside judges
    if (to) this.open.set(false);
  }

  protected onOutside(event: Event): void {
    if (!this.host.nativeElement.contains(event.target as Node)) this.open.set(false);
  }
}
