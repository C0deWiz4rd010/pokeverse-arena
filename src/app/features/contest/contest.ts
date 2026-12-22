import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ContestService } from './contest.service';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { IconComponent } from '../../core/ui/icon/icon';
import { SpinnerComponent } from '../../core/ui/spinner/spinner';
import {
  CONTEST_CATEGORIES,
  flavorForCategory,
  rankInfo,
  type Berry,
  type ContestCategory,
} from '../../game/contest/contest';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { SpeciesNamePipe } from '../../core/api/species-names';
import { PluralPipe, TranslatePartsPipe } from '../../core/i18n/i18n.pipes';
import { RadioGroupDirective } from '../../core/ui/radio-group/radio-group';

@Component({
  selector: 'pv-contest',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RadioGroupDirective,
    TranslatePipe,
    TranslatePartsPipe,
    PluralPipe,
    SpeciesNamePipe,
    PageHeaderComponent,
    SpinnerComponent,
    IconComponent,
  ],
  templateUrl: './contest.html',
  styleUrl: './contest.scss',
})
export class ContestComponent {
  protected readonly svc = inject(ContestService);
  protected readonly categories = CONTEST_CATEGORIES;
  protected readonly flavorForCategory = flavorForCategory;

  protected readonly query = signal('');

  /** Player vs top-rival hearts as a 0–100 lead bar for the judge meter. */
  protected readonly leadPct = computed(() => {
    const me = this.svc.playerHearts();
    const foe = this.svc.topRivalHearts();
    const total = me + foe;
    return total > 0 ? (me / total) * 100 : 50;
  });

  /** Categories the performer's types shine in. */
  protected readonly strongCategories = computed(() => {
    const aff = this.svc.affinity();
    return this.categories.filter((c) => aff[c.key] > 1);
  });

  protected info(key: ContestCategory) {
    return this.categories.find((c) => c.key === key)!;
  }

  /** The rank label of a category's own ladder. */
  protected rankLabelOf(key: ContestCategory): string {
    return rankInfo(this.svc.ranks()[key]).label;
  }

  protected moveName(key: ContestCategory): string {
    return this.svc.appealMoves[key].name;
  }

  protected search(): void {
    void this.svc.choosePerformer(this.query());
    this.query.set('');
  }

  protected berryHighlight(berry: Berry): number {
    const flavor = flavorForCategory(this.svc.category());
    return berry.flavors[flavor];
  }

  protected begin(): void {
    this.svc.beginPerformance();
  }

  protected appeal(key: ContestCategory): void {
    this.svc.appeal(key);
  }
}
