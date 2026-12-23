import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { DISHES, claimed, mealOf, missingFor } from '../../../game/rpg/cooking';
import { forageDay } from '../../../game/rpg/forage';
import { ITEMS } from '../../../game/rpg/items-catalog';
import type { BerryId, DishId } from '../../../game/rpg/rpg-types';
import { RpgService } from '../rpg.service';
import { PanelComponent } from './panel';

/** Route camp: cook one of five dishes, play with the team. */
@Component({
  selector: 'pv-camp-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, PanelComponent],
  template: `
    <pv-panel icon="⛺" heading="Camp" closeLabel="Pack up" [status]="status()">
      <p>{{ 'The fire crackles. What shall we cook?' | t }}</p>
      <ul class="pnl-list">
        @for (d of dishes(); track d.id) {
          <li class="pnl-card">
            <h3>{{ d.name | t }}</h3>
            <p class="pnl-sub">{{ d.bonus | t }}{{ d.active ? ' · ' + ('Active' | t) : '' }}</p>
            <p class="pnl-sub">
              @for (n of d.needs; track n.name) { <span>{{ n.name | t }} {{ n.have }}/{{ n.qty }} </span> }
            </p>
            <button
              type="button"
              class="pnl-btn cook"
              [disabled]="!!d.missing"
              [attr.aria-label]="(armed() === d.id ? 'Sure? Tap again' : 'Cook {0}') | t: [d.name] : true"
              [attr.aria-describedby]="d.missing ? 'missing-' + d.id : null"
              (click)="cook(d.id)"
            >
              {{ (armed() === d.id ? 'Sure? Tap again' : 'Cook') | t }}
            </button>
            @if (d.missing) { <p class="pnl-sub" [id]="'missing-' + d.id">{{ 'Missing: {0}' | t: [d.missing] }}</p> }
          </li>
        }
      </ul>
      <button type="button" class="pnl-btn play" (click)="play()">{{ 'Play with your team' | t }}</button>
    </pv-panel>
  `,
})
export class CampPanelComponent {
  private readonly svc = inject(RpgService);
  private readonly i18n = inject(I18nService);

  protected readonly status = signal('');
  /** The dish whose second tap replaces the active meal. */
  protected readonly armed = signal<DishId | null>(null);

  protected readonly dishes = computed(() => {
    const g = this.svc.game();
    this.i18n.locale();
    if (!g) return [];
    const active = mealOf(g)?.id;
    const count = (id: BerryId): number => g.bag[id] ?? 0;
    return DISHES.map((d) => ({
      id: d.id,
      name: d.name,
      bonus: d.bonus,
      active: d.id === active,
      needs: d.needs.map(([item, qty]) => ({ name: ITEMS[item].name, qty, have: count(item) })),
      missing: missingFor(g, d.id)
        .map((m) => this.i18n.t('{0} ×{1}', [this.i18n.t(ITEMS[m.item].name), m.qty]))
        .join(', '),
    }));
  });

  protected cook(id: DishId): void {
    const g = this.svc.game();
    const active = g && mealOf(g);
    if (active && active.id !== id && this.armed() !== id) {
      this.armed.set(id);
      this.status.set(this.i18n.t('Tap again to replace the active meal.'));
      return;
    }
    this.armed.set(null);
    const r = this.svc.cook(id);
    if (!r) return;
    this.status.set(
      this.i18n.t('Everyone enjoyed the {0}! The bonus lasts until your next Pokémon Center.', [this.i18n.t(r.dish.name)]),
    );
  }

  protected play(): void {
    const g = this.svc.game();
    this.armed.set(null);
    if (this.svc.playAtCamp()) this.status.set(this.i18n.t('Your team had a wonderful time.'));
    else if (g && claimed(g.camp?.played, forageDay())) {
      this.status.set(this.i18n.t('They are still happy from earlier. Play again tomorrow.'));
    }
  }
}
