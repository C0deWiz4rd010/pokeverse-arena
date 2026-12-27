/** What the end of the week has brought: who hatched, the new eggs, a learnt move, new clients. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { spriteUrl } from '../../core/utils/dex';
import { animalOf } from '../../game/modes/hatchery/stable';
import type { Animal, HatcheryState, WeekReport } from '../../game/modes/hatchery/types';
import { PokerDialogComponent } from '../poker/dialog';
import { HatcheryEggComponent } from './egg';
import { HatcheryWords } from './hatchery-words';
import { readyFor } from './needs';
import { HatcheryService } from './hatchery.service';
import { hasRoom, slowStart } from './outlook';

/**
 * Inputs: `state` after the week, `before` = the state in which it was ended, because the report has
 * only numbers of what is gone since; `report`. Output: `closed`.
 */
@Component({
  selector: 'pv-hatchery-week-report',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, PokerDialogComponent, HatcheryEggComponent],
  template: `
    <pv-poker-dialog [title]="title()" [reading]="true" (closed)="closed.emit()">
      <!-- The button has the focus and is described by all of this, so that ears get it at once. -->
      <div id="hatchery-report">
        @for (one of hatched(); track one.id) {
          <div class="born" [class.shiny]="one.isShiny">
            <span class="pop"><img [src]="one.sprite" alt="" width="96" height="96" /></span>
            <p>
              <strong>{{ one.text }}</strong>
              <span>{{ one.facts }}</span>
              @if (one.isShiny) {
                <b><pv-icon name="sparkles" /> {{ 'It shines in another colour!' | t }}</b>
              }
              @if (one.isReady) {
                <b><pv-icon name="star" /> {{ 'That is ordered!' | t }}</b>
              }
            </p>
          </div>
        }
        <ul>
          @for (egg of laid(); track egg.id) {
            <li>
              <pv-hatchery-egg [dex]="egg.dex" /> <span>{{ egg.text }}</span>
            </li>
          }
          @for (line of lines(); track $index) {
            <li [attr.data-line]="line.t">
              <pv-icon [name]="line.icon" /> <span>{{ line.text }}</span>
            </li>
          }
        </ul>
      </div>
      <button
        class="btn btn-primary"
        type="button"
        foot
        data-autofocus
        aria-describedby="hatchery-report"
        (click)="closed.emit()"
      >
        {{ 'Continue' | t }}
      </button>
    </pv-poker-dialog>
  `,
  styleUrl: './week-report.scss',
})
export class HatcheryWeekReportComponent {
  private readonly i18n = inject(I18nService);
  private readonly words = inject(HatcheryWords);
  private readonly hatchery = inject(HatcheryService);

  readonly state = input.required<HatcheryState>();
  readonly before = input.required<HatcheryState>();
  readonly report = input.required<WeekReport>();
  readonly closed = output<void>();

  protected readonly title = computed(() => {
    const { week, weeks } = this.state();
    return week > weeks
      ? this.i18n.t('It is the closing day!')
      : this.i18n.t('Week {0} begins', [week]);
  });

  protected readonly hatched = computed(() => {
    const state = this.state();
    return this.report().hatched.flatMap((id) => {
      const animal = animalOf(state, id);
      if (!animal) return [];
      const moves = animal.moves.map((move) => this.words.move(move.id));
      return [
        {
          id,
          sprite: spriteUrl(animal.dex, animal.shiny),
          isShiny: animal.shiny,
          text: this.i18n.t('{0} has hatched!', [this.words.who(animal)]),
          facts: [this.words.nature(animal.nature), ...moves].join(' · '),
          isReady: state.orders.some((order) => readyFor({ stable: [animal] }, order).length > 0),
        },
      ];
    });
  });

  protected readonly laid = computed(() =>
    this.report().laid.flatMap((id) => {
      const egg = this.state().eggs.find((one) => one.id === id);
      if (!egg) return [];
      const text = this.i18n.t('A new egg: {0}. {1}.', [
        this.words.species(egg.dex),
        this.words.left(egg.left, this.state()),
      ]);
      return [{ id, dex: egg.dex, text }];
    }),
  );

  protected readonly lines = computed(() => {
    const state = this.state();
    const { laid, learnt, full, gone, came } = this.report();
    const pupil = learnt && animalOf(state, learnt[0]);
    const lost = this.before().orders.filter(({ no }) => gone.includes(no));
    const orders = state.orders.filter(({ no }) => came.includes(no));
    const data = this.hatchery.data();
    const start = data && slowStart(state, data);
    return [
      ...(pupil
        ? [
            {
              t: 'learnt',
              icon: 'target' as const,
              text: this.lesson(pupil, learnt[1]),
            },
          ]
        : []),
      ...(full
        ? [
            {
              t: 'full',
              icon: 'triangle-alert' as const,
              text: this.i18n.t('No new egg: the stable is full.'),
            },
          ]
        : []),
      // The one place that tells what the week has brought also says why it brought nothing.
      ...(!laid.length && !full
        ? [
            {
              t: 'none',
              icon: 'egg' as const,
              text: this.i18n.t('No new egg: no pair that fits was in the nest.'),
            },
          ]
        : []),
      ...lost.map((order) => ({
        t: 'gone',
        icon: 'x' as const,
        text: this.i18n.t('The client for {0} did not want to wait any longer.', [
          this.words.order(order),
        ]),
      })),
      ...orders.map((order) => ({
        t: 'came',
        icon: 'clipboard-list' as const,
        text: this.i18n.t('New order: {0}.', [this.words.order(order)]),
      })),
      // Only when there is room for one: with two clients nobody was expected.
      ...(!orders.length && hasRoom(state)
        ? [
            {
              t: 'nobody',
              icon: 'clipboard-list' as const,
              text: `${this.i18n.t('No new client this week.')} ${this.i18n.t(
                'Clients only come while their wish can surely still come true in time.',
              )}`,
            },
          ]
        : []),
      ...(start === 'wait'
        ? [
            {
              t: 'patience',
              icon: 'info' as const,
              text: this.i18n.t(
                'The first order is often ready only in week 4. Eggs take their time.',
              ),
            },
          ]
        : []),
      ...(start === 'nest'
        ? [
            {
              t: 'nest',
              icon: 'info' as const,
              text: this.i18n.t(
                'Put a pair that fits into the nest now, or ask for a tip. An egg takes at least a week.',
              ),
            },
          ]
        : []),
      ...(state.phase === 'closing'
        ? [
            {
              t: 'closing',
              icon: 'crown' as const,
              text: this.i18n.t('Hand over what is ready, then finish your run.'),
            },
          ]
        : []),
    ];
  });

  /** A fifth move takes the place of another one: that must not happen without a word. */
  private lesson(pupil: Animal, move: number): string {
    const words = this.i18n.t('{0} has learned {1}.', [
      this.words.who(pupil),
      this.words.move(move),
    ]);
    const old = animalOf(this.before(), pupil.id)?.moves ?? [];
    const lost = old.find(({ id }) => !pupil.moves.some((known) => known.id === id));
    return lost
      ? `${words} ${this.i18n.t('It has forgotten {0} for it.', [this.words.move(lost.id)])}`
      : words;
  }
}
