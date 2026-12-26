/** The filled page: points, stars, the four answers, coins and sharing. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SpeciesNamesService } from '../../core/api/species-names';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { shareOrCopy } from '../../core/ui/share';
import { ToastService } from '../../core/ui/toast/toast.service';
import { PUZZLES, pageScores, stars, total } from '../../game/modes/daybook/score';
import type { DaybookState, PuzzleKind } from '../../game/modes/daybook/types';
import { injectCountdown } from './countdown';
import type { DaybookData } from './daybook-assets';
import { DaybookAssets } from './daybook-assets';
import { missingCoins } from '../../core/modes/payout';
import type { Payout } from './daybook.service';
import { starText } from './days';
import { PUZZLE_TITLES } from './progress';
import { toastShare } from './share-toast';
import { speciesLabel } from './species-search';

/**
 * Inputs: `state` (all four puzzles closed); `data`; `payout` = coins just granted (null after a
 * reload and in practice); `streak`;
 * `practice`; `shareText` = the text to share (null in practice).
 * Outputs: `archive`, `practise` (random), `back`.
 */
@Component({
  selector: 'pv-daybook-result',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, RouterLink],
  templateUrl: './result.html',
  styleUrl: './result.scss',
})
export class DaybookResultComponent {
  private readonly assets = inject(DaybookAssets);
  private readonly names = inject(SpeciesNamesService);
  private readonly i18n = inject(I18nService);
  private readonly toasts = inject(ToastService);

  readonly state = input.required<DaybookState>();
  readonly data = input.required<DaybookData>();
  readonly payout = input<Payout | null>(null);
  readonly streak = input(0);
  readonly practice = input(false);
  readonly shareText = input<string | null>(null);
  readonly archive = output<void>();
  readonly practise = output<void>();
  readonly back = output<void>();

  protected readonly left = injectCountdown();
  protected readonly missing = computed(() => {
    const payout = this.payout();
    return payout ? missingCoins(payout) : [];
  });
  private readonly scores = computed(() => pageScores(this.state(), this.data().traits));
  protected readonly points = computed(() => total(this.scores()));
  protected readonly starCount = computed(() => stars(this.points()));
  protected readonly starText = computed(() => starText(this.starCount()));

  protected readonly cards = computed(() => {
    const { dossier, cry, lineup, bridge } = this.state();
    const shown: Readonly<Record<PuzzleKind, readonly number[]>> = {
      dossier: [dossier.answer],
      cry: [cry.answer],
      lineup: lineup.ids,
      // A crossed bridge shows the way taken, otherwise its two ends.
      bridge: bridge.status === 'solved' ? bridge.path : [bridge.start, bridge.goal],
    };
    return PUZZLES.map((kind, i) => ({
      kind,
      title: PUZZLE_TITLES[kind],
      score: this.scores()[i]!,
      species: shown[kind].map((id) => this.species(id)),
    }));
  });

  constructor() {
    void this.names.load();
  }

  private species(id: number) {
    this.names.loaded();
    return {
      id,
      name: speciesLabel(this.data().traits[id - 1]!.name, this.names, this.i18n.isGerman()),
      art: this.assets.art(id),
    };
  }

  /** Straight from the click, so the browser still sees the gesture. */
  protected async share(): Promise<void> {
    const text = this.shareText();
    if (text) toastShare(this.toasts, await shareOrCopy({ text }));
  }
}
