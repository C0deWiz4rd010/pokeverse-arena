import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { GROW_MS, plotViews, plotsOf } from '../../../game/rpg/garden';
import { ITEMS } from '../../../game/rpg/items-catalog';
import type { BerryId } from '../../../game/rpg/rpg-types';
import { RpgService } from '../rpg.service';
import { PanelComponent } from './panel';

/** The four berry beds: plant, water, harvest. */
@Component({
  selector: 'pv-garden-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, PanelComponent],
  template: `
    <pv-panel icon="🌱" heading="Berry garden" [status]="status()">
      <ul class="pnl-list">
        @for (p of plots(); track p.i) {
          <li class="pnl-card">
            <h3 [id]="'plot-' + p.i">
              @switch (p.state) {
                @case ('empty') { {{ 'Plot {0}: empty' | t: [p.i + 1] }} }
                @case ('ripe') { {{ '{0} is ripe!' | t: [p.name] : true }} }
                @default { {{ '{0}: ready in {1} h {2} min' | t: [p.name, p.hours, p.minutes] : true }} }
              }
            </h3>
            <div class="pnl-row" role="group" [attr.aria-labelledby]="'plot-' + p.i">
              @if (p.state === 'empty') {
                @for (b of berries(); track b.id) {
                  <button type="button" class="pnl-btn plant" (click)="plant(p.i, b.id)">{{ 'Plant {0}' | t: [b.name] : true }} (×{{ b.count }})</button>
                } @empty {
                  <p class="pnl-sub">{{ 'You have no berries to plant.' | t }}</p>
                }
              } @else if (p.state === 'ripe') {
                <button type="button" class="pnl-btn harvest" (click)="harvest(p.i)">{{ 'Harvest' | t }}</button>
              } @else {
                <button type="button" class="pnl-btn water" [disabled]="p.watered" (click)="water(p.i)">{{ 'Water the plot' | t }}</button>
              }
            </div>
          </li>
        }
      </ul>
    </pv-panel>
  `,
})
export class GardenPanelComponent {
  private readonly svc = inject(RpgService);
  private readonly i18n = inject(I18nService);

  protected readonly status = signal('');
  private readonly now = signal(Date.now());

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 20_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected readonly plots = computed(() => {
    const g = this.svc.game();
    if (!g) return [];
    const now = this.now();
    const states = plotViews(g, now);
    return plotsOf(g).map((plot, i) => {
      const left = plot ? Math.ceil(Math.max(0, plot.readyAt - now) / 60_000) : 0;
      return {
        i,
        state: states[i]!,
        name: plot ? ITEMS[plot.berry].name : '',
        watered: !!plot?.watered,
        hours: Math.floor(left / 60),
        minutes: left % 60,
      };
    });
  });

  protected readonly berries = computed(() =>
    (Object.keys(GROW_MS) as BerryId[])
      .map((id) => ({ id, name: ITEMS[id].name, count: this.svc.bag()[id] ?? 0 }))
      .filter((b) => b.count > 0),
  );

  protected plant(plot: number, berry: BerryId): void {
    if (this.svc.plantBerry(plot, berry)) this.say('You planted a {0}.', [this.i18n.t(ITEMS[berry].name)]);
  }

  protected water(plot: number): void {
    if (this.svc.waterPlot(plot)) this.say('The soil soaks it up. It will ripen sooner.');
  }

  protected harvest(plot: number): void {
    const r = this.svc.harvestPlot(plot);
    if (r) this.say('You harvested {0} ×{1}.', [this.i18n.t(ITEMS[r.berry].name), r.qty]);
  }

  /** Runs after the change, so a fresh plot never seems to need a minute more than its berry takes. */
  private say(text: string, params?: readonly (string | number)[]): void {
    this.now.set(Date.now());
    this.status.set(this.i18n.t(text, params));
  }
}
