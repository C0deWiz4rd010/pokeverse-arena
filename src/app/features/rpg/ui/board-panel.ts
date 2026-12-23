import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { SpeciesNamesService } from '../../../core/api/species-names';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TASK_TEXT, taskViews, type Reward } from '../../../game/rpg/board';
import { ITEMS } from '../../../game/rpg/items-catalog';
import { MAPS } from '../../../game/rpg/maps';
import { RpgService } from '../rpg.service';
import { PanelComponent } from './panel';

/** A town's notice board: three requests a day. */
@Component({
  selector: 'pv-board-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, PanelComponent],
  template: `
    <pv-panel icon="📌" heading="Notice board" [status]="status()">
      <p class="pnl-sub">{{ townName() | t }} · {{ "Today's requests" | t }}</p>
      <ul class="pnl-list">
        @for (v of tasks(); track $index) {
          <li class="pnl-card">
            <p>{{ v.text | t: [v.what, v.need] }}</p>
            <p class="pnl-sub">{{ 'Progress {0}/{1}' | t: [v.have, v.need] }}</p>
            @if (v.done) {
              <p class="pnl-sub">{{ 'Done for today' | t }}</p>
            } @else {
              <button type="button" class="pnl-btn claim" [disabled]="!v.ready" (click)="claim($index)">
                {{ (v.deliver ? 'Hand over' : 'Claim reward') | t }}
              </button>
            }
          </li>
        }
      </ul>
      <p class="pnl-sub">{{ 'New requests arrive tomorrow.' | t }}</p>
    </pv-panel>
  `,
})
export class BoardPanelComponent {
  private readonly svc = inject(RpgService);
  private readonly i18n = inject(I18nService);
  private readonly names = inject(SpeciesNamesService);

  protected readonly status = signal('');
  private readonly town = computed(() => {
    const panel = this.svc.panel();
    return panel?.kind === 'board' ? panel.town : '';
  });
  protected readonly townName = computed(() => MAPS[this.town()]?.name ?? '');

  protected readonly tasks = computed(() => {
    const g = this.svc.game();
    this.i18n.locale();
    if (!g) return [];
    return taskViews(g, this.town()).map(({ task, have, done, ready }) => ({
      text: TASK_TEXT[task.kind],
      what: task.kind === 'deliver' ? this.i18n.t(ITEMS[task.item].name) : this.names.name(task.species),
      need: task.need,
      deliver: task.kind === 'deliver',
      have,
      done,
      ready,
    }));
  });

  protected claim(task: number): void {
    const reward = this.svc.claimTask(this.town(), task);
    if (reward) this.status.set(this.rewardText(reward));
  }

  private rewardText({ money, item, qty, bonus }: Reward): string {
    const lines = [
      item
        ? this.i18n.t('You received {0} ×{1}.', [this.i18n.t(ITEMS[item].name), qty!])
        : this.i18n.t('You received {0} ₽.', [money!]),
    ];
    if (bonus) {
      lines.push(
        this.i18n.t('All three done! Here is a little extra.'),
        this.i18n.t('You received {0} ×{1}.', [this.i18n.t(ITEMS[bonus.item].name), bonus.qty]),
      );
    }
    return lines.join(' ');
  }
}
