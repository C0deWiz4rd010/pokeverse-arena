import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { MoveNamePipe } from '../../../core/api/species-names';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TypeBadgeComponent } from '../../../core/ui/type-badge/type-badge';
import type { MoveInfo } from '../state/individual.service';

const CLASSES = { physical: 'Physical', special: 'Special', status: 'Status' } as const;

/** One move with everything about it. Without details (offline) only its name is shown. */
@Component({
  selector: 'pv-move-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, MoveNamePipe, TypeBadgeComponent],
  template: `
    <p class="head">
      <strong>{{ slug() | pvMove }}</strong>
      @if (info(); as i) {
        <pv-type-badge [type]="i.move.type" />
      }
    </p>
    @if (info(); as i) {
      <dl>
        <div><dt>{{ 'Class' | t }}</dt><dd>{{ classes[i.move.damageClass] | t }}</dd></div>
        <div><dt>{{ 'Power' | t }}</dt><dd>{{ i.move.damageClass !== 'status' && i.move.power > 1 ? i.move.power : '—' }}</dd></div>
        <div><dt>{{ 'Accuracy' | t }}</dt><dd>{{ i.move.accuracy ? i.move.accuracy + ' %' : '—' }}</dd></div>
        <div><dt>{{ 'PP' | t }}</dt><dd>{{ pp() === null ? (i.move.pp ?? '—') : pp() + '/' + (i.move.pp ?? '—') }}</dd></div>
      </dl>
      @if (effect(i); as text) {
        <p class="effect" [attr.lang]="german(i) ? 'de' : 'en'">{{ text }}</p>
      }
    }
  `,
  styles: `
    :host {
      display: grid; gap: 0.3rem; align-content: start; min-width: 0; text-align: left;
      padding: 0.55rem 0.7rem; border-radius: var(--radius-sm);
      background: var(--surface); border: 1px solid var(--glass-border);
    }
    p, dl, dd { margin: 0; }
    .head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.3rem; }
    dl { display: grid; grid-template-columns: repeat(4, auto); justify-content: space-between; gap: 0.2rem 0.5rem; }
    dt { font-size: 0.68rem; color: var(--text-dim); }
    dd { font-size: 0.85rem; font-weight: 700; font-variant-numeric: tabular-nums; }
    .effect { font-size: 0.76rem; line-height: 1.35; color: var(--text-dim); }
  `,
})
export class MoveCardComponent {
  private readonly i18n = inject(I18nService);
  readonly slug = input.required<string>();
  readonly info = input<MoveInfo | null | undefined>(null);
  /** PP left; null shows only the maximum. */
  readonly pp = input<number | null>(null);
  protected readonly classes = CLASSES;

  protected german(i: MoveInfo): boolean {
    return this.i18n.isGerman() && !!i.effectDe;
  }

  protected effect(i: MoveInfo): string {
    return this.german(i) ? i.effectDe : i.effectEn;
  }
}
