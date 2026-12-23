import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { SpireService } from './spire.service';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { SpinnerComponent } from '../../core/ui/spinner/spinner';
import { TypeBadgeComponent } from '../../core/ui/type-badge/type-badge';
import { IconComponent } from '../../core/ui/icon/icon';
import { TournamentMatchComponent } from '../tournaments/tournament-match/tournament-match';
import type { MatchOutcome } from '../../game/tournament';
import { HELD_ITEMS, OMENS, type Battler, type ItemId } from '../../game/engine';
import type { PactId } from '../../game/run/pacts';
import { PactChipsComponent } from '../pacts/pact-chips';
import { PactPickerComponent } from '../pacts/pact-picker';
import { SealBoardComponent } from '../pacts/seal-board';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { isBossFloor, type RewardOption, type ShopEntry, type SpireNode } from '../../game/spire';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { LocaleNumberPipe, LocalePercentPipe, PluralPipe } from '../../core/i18n/i18n.pipes';
import { SpeciesNamePipe } from '../../core/api/species-names';

@Component({
  selector: 'pv-spire',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    PageHeaderComponent,
    SpinnerComponent,
    TypeBadgeComponent,
    IconComponent,
    TournamentMatchComponent,
    SpeciesNamePipe,
    PluralPipe,
    LocaleNumberPipe,
    LocalePercentPipe,
    PactChipsComponent,
    PactPickerComponent,
    SealBoardComponent,
  ],
  templateUrl: './spire.html',
  styleUrl: './spire.scss',
})
export class SpireComponent {
  protected readonly svc = inject(SpireService);
  private readonly confirm = inject(ConfirmService);

  protected readonly omens = OMENS;
  protected readonly picks = signal<Battler[]>([]);
  protected readonly pactPicks = signal<readonly PactId[]>([]);
  protected readonly canStart = computed(() => this.picks().length === 3);

  /** Visual climb track: one step per floor, flagging bosses and the current floor. */
  protected readonly climb = computed(() => {
    const cur = this.svc.floor();
    return Array.from({ length: this.svc.totalFloors }, (_, i) => {
      const n = i + 1;
      return { n, boss: isBossFloor(n), done: n < cur, current: n === cur };
    });
  });

  constructor() {
    // A fight left mid-battle (the page was left) counts as a loss — no free retries.
    this.svc.settleAbandonedFight();
  }

  protected newRun(): void {
    void this.startRun(false);
  }

  protected newDaily(): void {
    void this.startRun(true);
  }

  private async startRun(daily: boolean): Promise<void> {
    // Without a saved run nothing is asked, so the draft starts loading at once.
    if (this.svc.savedRun() && !(await this.replaceSavedRun())) return;
    this.picks.set([]);
    this.pactPicks.set([]);
    await this.svc.newRun(daily);
  }

  /** A saved run is only replaced after confirming; it is then recorded as a loss. */
  private async replaceSavedRun(): Promise<boolean> {
    const saved = this.svc.savedRun();
    if (!saved) return true;
    const ok = await this.confirm.ask({
      title: 'Abandon your saved climb?',
      text: 'Your run on floor {0} will be recorded as a loss.',
      params: [saved.floor],
      confirm: 'Start a new climb',
      danger: true,
    });
    if (ok) this.svc.abandonSavedRun();
    return ok;
  }

  /** Abandon the running climb after confirming (it is recorded as a loss). */
  protected async abandon(): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Abandon this climb?',
      text: 'Your run on floor {0} will be recorded as a loss.',
      params: [this.svc.floor()],
      confirm: 'Abandon',
      danger: true,
    });
    if (ok) this.svc.abandon();
  }

  protected togglePick(mon: Battler): void {
    this.picks.update((p) => {
      if (p.includes(mon)) return p.filter((m) => m !== mon);
      if (p.length >= 3) return p;
      return [...p, mon];
    });
  }

  protected isPicked(mon: Battler): boolean {
    return this.picks().includes(mon);
  }

  protected confirmStarters(): void {
    this.svc.confirmStarters(this.picks(), this.pactPicks());
    this.picks.set([]);
  }

  protected chooseNode(node: SpireNode): void {
    void this.svc.chooseNode(node);
  }

  protected onFinished(outcome: MatchOutcome): void {
    this.svc.onBattleFinished(outcome);
  }

  protected chooseReward(option: RewardOption): void {
    void this.svc.chooseReward(option);
  }

  protected buy(entry: ShopEntry): void {
    void this.svc.buy(entry);
  }

  /** Display name of a held item (for the holder picker). */
  protected itemName(id: ItemId | undefined): string {
    return id ? (HELD_ITEMS.find((i) => i.id === id)?.name ?? id) : '';
  }
}
