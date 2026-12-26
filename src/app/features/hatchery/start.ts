/** The way into a run: go on with the open one, or begin a new one; and the rules in four pictures. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { spriteUrl } from '../../core/utils/dex';
import { HatcheryEggComponent } from './egg';
import { HatcheryWords } from './hatchery-words';
import { HatcheryService } from './hatchery.service';

/** Pikachu and Jigglypuff fit each other; Cubone is somebody a client may ask for. */
const [MOTHER, FATHER, CLIENT] = [25, 39, 104];

/**
 * Inputs: `busy` = a run is being made, `offline` = the data could not be had, `blocked` = the
 * browser refused. Outputs: `go`, `resume`, `look` = at the last result, `reload`.
 */
@Component({
  selector: 'pv-hatchery-start',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, HatcheryEggComponent],
  templateUrl: './start.html',
  styleUrl: './start.scss',
})
export class HatcheryStartComponent {
  private readonly hatchery = inject(HatcheryService);
  private readonly i18n = inject(I18nService);
  private readonly words = inject(HatcheryWords);
  protected readonly art = [MOTHER, FATHER, CLIENT].map((dex) => spriteUrl(dex));
  protected readonly MOTHER = MOTHER;

  readonly busy = input(false);
  readonly offline = input(false);
  readonly blocked = input(false);
  readonly go = output<void>();
  readonly resume = output<void>();
  readonly look = output<void>();
  readonly reload = output<void>();

  protected readonly meta = this.hatchery.meta;
  protected readonly last = computed(() => this.hatchery.over()?.state ?? null);
  protected readonly open = computed(() => {
    const state = this.hatchery.open()?.state;
    if (!state) return null;
    return state.phase === 'pick'
      ? this.i18n.t('You were choosing your Pokémon.')
      : `${this.words.week(state)} · ${this.i18n.t('{0} points', [state.points])}`;
  });
}
