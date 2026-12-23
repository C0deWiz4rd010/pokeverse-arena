import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { OdysseyService } from './odyssey.service';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { IconComponent } from '../../core/ui/icon/icon';
import { SpinnerComponent } from '../../core/ui/spinner/spinner';
import { TournamentMatchComponent } from '../tournaments/tournament-match/tournament-match';
import { SPRITE_BASE } from '../../core/api/pokeapi-endpoints';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { LocaleNumberPipe, LocalePercentPipe, PluralPipe } from '../../core/i18n/i18n.pipes';
import { SpeciesNamePipe } from '../../core/api/species-names';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { heldItemName } from '../../game/odyssey/odyssey';
import { OMENS } from '../../game/engine';
import type { PactId } from '../../game/run/pacts';
import { PactChipsComponent } from '../pacts/pact-chips';
import { PactPickerComponent } from '../pacts/pact-picker';
import { SealBoardComponent } from '../pacts/seal-board';

/**
 * Odyssey — the endless biome-march roguelike. Thin shell over
 * {@link OdysseyService}: hub → starter pick → wave preview → shared match
 * component → dazed-catch window → reward draft → next wave, until the party
 * drops. Caught species permanently grow the starter roster.
 */
@Component({
  selector: 'pv-odyssey',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    NgTemplateOutlet,
    PageHeaderComponent,
    IconComponent,
    SpinnerComponent,
    TournamentMatchComponent,
    SpeciesNamePipe,
    PluralPipe,
    LocaleNumberPipe,
    LocalePercentPipe,
    PactChipsComponent,
    PactPickerComponent,
    SealBoardComponent,
  ],
  templateUrl: './odyssey.html',
  styleUrl: './odyssey.scss',
})
export class OdysseyComponent {
  protected readonly svc = inject(OdysseyService);
  private readonly confirm = inject(ConfirmService);
  protected readonly omens = OMENS;
  protected readonly pactPicks = signal<readonly PactId[]>([]);

  constructor() {
    // A fight left mid-battle (the page was left) counts as a loss — no free retries.
    this.svc.settleAbandonedFight();
  }

  /** Start a march; a saved run is only replaced after confirming and is then recorded. */
  protected async begin(daily: boolean): Promise<void> {
    const saved = this.svc.savedRun();
    if (saved) {
      const ok = await this.confirm.ask({
        title: 'Abandon your saved march?',
        text: 'Your run at wave {0} will be recorded and replaced.',
        params: [saved.wave],
        confirm: 'Start a new march',
        danger: true,
      });
      if (!ok) return;
      this.svc.abandonSavedRun();
    }
    this.pactPicks.set([]);
    this.svc.startNewRun(daily);
  }

  /** Abandon the running march after confirming (it is recorded). */
  protected async abandon(): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Abandon this march?',
      text: 'The run ends at wave {0} and is recorded.',
      params: [this.svc.wave()],
      confirm: 'Abandon run',
      danger: true,
    });
    if (ok) this.svc.abandon();
  }

  /** Display name of a held item (for the holder picker). */
  protected itemName(id: string | undefined): string {
    return id ? heldItemName(id) : '';
  }

  protected sprite(dexId: number): string {
    return `${SPRITE_BASE}/pokemon/${dexId}.png`;
  }

  protected kindLabel(kind: 'wild' | 'elite' | 'boss'): string {
    return kind === 'boss' ? '👑 Guardian' : kind === 'elite' ? '⚔ Elite pack' : 'Wild encounter';
  }

  protected pct(chance: number): number {
    return Math.round(chance * 100);
  }
}
