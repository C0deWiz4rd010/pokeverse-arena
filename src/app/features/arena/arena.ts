import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ArenaService } from './arena.service';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { IconComponent } from '../../core/ui/icon/icon';
import { SpinnerComponent } from '../../core/ui/spinner/spinner';
import { TypeBadgeComponent } from '../../core/ui/type-badge/type-badge';
import { TournamentMatchComponent } from '../tournaments/tournament-match/tournament-match';
import { PokedexService } from '../pokedex/pokedex.service';
import { SPRITE_BASE } from '../../core/api/pokeapi-endpoints';
import { titleCase } from '../../core/ui/format';
import { bestLead, oddsTier, oddsVerdict, scoutMatchup, winOdds } from '../../game/tournament';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import type { GymLeader } from '../../game/arena/gym-leaders';
import type { MatchOutcome } from '../../game/tournament';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { LocaleNumberPipe, LocalePercentPipe, PluralPipe } from '../../core/i18n/i18n.pipes';
import { SpeciesNamePipe } from '../../core/api/species-names';

interface ScoutMon {
  readonly species: string;
  readonly art: string | undefined;
  readonly ace: boolean;
}

@Component({
  selector: 'pv-arena',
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
  ],
  templateUrl: './arena.html',
  styleUrl: './arena.scss',
})
export class ArenaComponent {
  protected readonly svc = inject(ArenaService);
  private readonly dex = inject(PokedexService);
  private readonly confirm = inject(ConfirmService);
  protected readonly titleCase = titleCase;

  constructor() {
    // The Pokédex index (cache-first, one request) gives us species → artwork
    // for the scouting previews without any per-Pokémon fetches.
    void this.dex.ensureLoaded();
    // Coins may have been earned in Spire or a cup since the hub was last shown.
    this.svc.refreshWallet();
    // A fight left mid-battle (the page was left) counts as a loss — no free retries.
    this.svc.settleAbandonedMatch();
  }

  /** species name → lightweight pixel-sprite URL, from the cached Pokédex index. */
  private readonly artByName = computed(() => {
    const m = new Map<string, string>();
    for (const e of this.dex.entries()) m.set(e.name, `${SPRITE_BASE}/pokemon/${e.id}.png`);
    return m;
  });

  /** The leader's signature team as scoutable thumbnails (ace flagged). */
  protected scout(leader: GymLeader): ScoutMon[] {
    const art = this.artByName();
    const last = leader.team.length - 1;
    return leader.team.map((mon, i) => ({
      species: mon.species,
      art: art.get(mon.species),
      ace: i === last,
    }));
  }

  /** [filled, empty] pip helpers for a 3-star rating. */
  protected stars(n: number): boolean[] {
    return [n >= 1, n >= 2, n >= 3];
  }

  /** Pre-battle intel for the VS splash (odds, type edge, suggested lead). */
  protected readonly intel = computed(() => {
    const g = this.svc.intro();
    if (!g) return null;
    const odds = winOdds(g.playerTeam, g.foeTeam);
    const scout = scoutMatchup(g.playerTeam, g.foeTeam);
    const lead = bestLead(g.playerTeam, g.foeTeam);
    return { odds, verdict: oddsVerdict(odds), scout, lead, tier: oddsTier(odds) };
  });

  protected challenge(leader: GymLeader): void {
    void this.svc.challenge(leader);
  }

  protected rematch(leader: GymLeader): void {
    this.svc.rematch(leader);
  }

  protected begin(): void {
    this.svc.beginBattle();
  }

  /** Leave a running gym battle — after confirming, it counts as a loss. */
  protected async leaveGym(): Promise<void> {
    // The battle is over and saved: nothing left to lose.
    if (this.svc.reward()) {
      this.svc.abandon();
      return;
    }
    const ok = await this.confirm.ask({
      title: 'Leave the gym?',
      text: 'This battle counts as a loss.',
      confirm: 'Leave gym',
      danger: true,
    });
    if (ok) this.svc.abandon();
  }

  /** Forfeit the gauntlet run (it counts as lost) after confirming. */
  protected async forfeitGauntlet(): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Forfeit the gauntlet?',
      text: 'The run ends and counts as lost.',
      confirm: 'Forfeit',
      danger: true,
    });
    if (ok) this.svc.abandonGauntlet();
  }

  /** Start a fresh gauntlet; an unfinished run is given up (after confirming) first. */
  protected async startGauntlet(): Promise<void> {
    if (this.svc.gauntletResumable() !== null) {
      const ok = await this.confirm.ask({
        title: 'Start a new gauntlet?',
        text: 'Your unfinished run on stage {0} counts as lost.',
        params: [this.svc.gauntletResumable() ?? 1],
        confirm: 'Start over',
        danger: true,
      });
      if (!ok) return;
      this.svc.abandonGauntlet();
    }
    await this.svc.startGauntlet();
  }

  protected resumeGauntlet(): void {
    void this.svc.resumeGauntlet();
  }

  protected retryGauntlet(): void {
    void this.svc.retryGauntletMatch();
  }

  protected onGymSettled(outcome: MatchOutcome): void {
    this.svc.settle(outcome);
  }

  protected onGauntletSettled(outcome: MatchOutcome): void {
    this.svc.settleGauntletMatch(outcome);
  }

  protected onGymFinished(outcome: MatchOutcome): void {
    this.svc.finish(outcome);
  }

  protected onGauntletFinished(outcome: MatchOutcome): void {
    void this.svc.finishGauntletMatch(outcome);
  }
}
