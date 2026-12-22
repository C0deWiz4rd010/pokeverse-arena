import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { TournamentService } from './tournaments.service';
import { TournamentMatchComponent } from './tournament-match/tournament-match';
import type { MatchOutcome } from '../../game/tournament';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { SpinnerComponent } from '../../core/ui/spinner/spinner';
import { TypeBadgeComponent } from '../../core/ui/type-badge/type-badge';
import { IconComponent } from '../../core/ui/icon/icon';
import { titleCase } from '../../core/ui/format';
import type { Battler } from '../../game/engine';
import {
  ROUND_LABEL,
  ROUND_ORDER,
  TOURNAMENT_MODES,
  TOURNAMENT_FORMATS,
  winOdds,
  oddsTier,
  oddsVerdict,
  scoutMatchup,
  bestLead,
  rivalTaunt,
  rivalMeetings,
  type BracketFormat,
  type BracketMatch,
  type ModeId,
  type PlayerMatchSetup,
} from '../../game/tournament';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

@Component({
  selector: 'pv-tournaments',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    NgTemplateOutlet,
    TournamentMatchComponent,
    PageHeaderComponent,
    SpinnerComponent,
    TypeBadgeComponent,
    IconComponent,
  ],
  templateUrl: './tournaments.html',
  styleUrl: './tournaments.scss',
})
export class TournamentsComponent {
  protected readonly svc = inject(TournamentService);
  private readonly confirm = inject(ConfirmService);
  protected readonly titleCase = titleCase;
  protected readonly modes = TOURNAMENT_MODES;
  protected readonly formats = TOURNAMENT_FORMATS;
  protected readonly roundLabel = ROUND_LABEL;

  protected readonly selectedFormat = signal<BracketFormat>('single-elim');
  protected readonly isLeague = computed(() => this.svc.format() !== 'single-elim');

  /**
   * The match on screen. Held apart from the run: its result is saved the moment the battle
   * ends, while the victory card stays up until Continue.
   */
  protected readonly liveSetup = signal<PlayerMatchSetup | null>(null);
  protected readonly draftPicks = signal<Battler[]>([]);
  protected readonly draftSize = computed(() => this.svc.mode()?.teamSize ?? 3);
  protected readonly canConfirmDraft = computed(
    () => this.draftPicks().length === this.draftSize(),
  );

  /* ----------------------------------------------------- bracket groupings */

  private readonly r16 = computed(() => this.svc.bracket()?.rounds.r16 ?? []);
  private readonly qf = computed(() => this.svc.bracket()?.rounds.qf ?? []);
  private readonly sf = computed(() => this.svc.bracket()?.rounds.sf ?? []);

  protected readonly leftR16 = computed(() => this.r16().slice(0, 4));
  protected readonly rightR16 = computed(() => this.r16().slice(4, 8));
  protected readonly leftQf = computed(() => this.qf().slice(0, 2));
  protected readonly rightQf = computed(() => this.qf().slice(2, 4));
  protected readonly leftSf = computed(() => this.sf().slice(0, 1));
  protected readonly rightSf = computed(() => this.sf().slice(1, 2));
  protected readonly final = computed(() => this.svc.bracket()?.rounds.final[0] ?? null);

  /** Round-by-round columns for the mobile/scroll layout. */
  protected readonly columns = computed(() => {
    const b = this.svc.bracket();
    if (!b) return [];
    return ROUND_ORDER.map((id) => ({ id, label: ROUND_LABEL[id], matches: b.rounds[id] }));
  });

  protected readonly championIsPlayer = computed(() => this.svc.champion()?.isPlayer ?? false);

  /** Estimated win chance (%) for the player's upcoming match (read with the mode rules). */
  protected readonly matchOdds = computed(() => {
    const setup = this.svc.currentMatchSetup();
    return setup ? winOdds(setup.playerTeam, setup.foeTeam, setup.rules) : 50;
  });

  /** A short verdict label derived from the odds. */
  protected readonly oddsVerdict = computed(() => oddsVerdict(this.matchOdds()));
  protected readonly oddsTier = computed(() => oddsTier(this.matchOdds()));

  /** Type-matchup scouting for the upcoming match (Inverse/Weather rules applied). */
  protected readonly scouting = computed(() => {
    const setup = this.svc.currentMatchSetup();
    return setup ? scoutMatchup(setup.playerTeam, setup.foeTeam, setup.rules) : null;
  });

  /** Suggested lead against the upcoming foe team. */
  protected readonly lead = computed(() => {
    const setup = this.svc.currentMatchSetup();
    return setup ? bestLead(setup.playerTeam, setup.foeTeam, setup.rules) : null;
  });

  /** Lobby subtitle for the selected format (field size, bracket vs. standings). */
  protected readonly subtitle = computed(() => {
    switch (this.selectedFormat()) {
      case 'round-robin':
        return 'Pick a format, then play an 8-trainer league where everyone meets everyone once. You play your matches — the rest of the table resolves itself.';
      case 'swiss':
        return 'Pick a format, then play four Swiss rounds against 15 rivals paired by record. You play your matches — the rest of the field resolves itself.';
      default:
        return 'Pick a format, then climb a 16-trainer bracket to the final. You play your matches — the rest of the field resolves itself.';
    }
  });

  /** Career totals from the lifetime store (never shrink when old runs leave the history). */
  protected readonly career = computed(() => {
    const life = this.svc.lifetime();
    if (!life.runs) return null;
    return {
      runs: life.runs,
      earnings: life.prizes,
      wins: life.titles,
      matchWins: life.matchWins,
      best: life.bestPlacement,
    };
  });

  /** True when the upcoming foe is your persistent rival. */
  protected readonly foeIsRival = computed(() => !!this.svc.currentMatchSetup()?.foe.isRival);

  /** The rival's pre-match taunt (null unless the rival is up next). */
  protected readonly rivalLine = computed(() =>
    this.foeIsRival() ? rivalTaunt(this.svc.rival()) : null,
  );

  /** Head-to-head record vs the rival (null until you have actually met). */
  protected readonly rivalry = computed(() => {
    const r = this.svc.rival();
    return rivalMeetings(r) > 0 ? r : null;
  });

  /**
   * Crystal-ball choices (empty once a pick is made, locked, or the run ended). Only trainers
   * still in the running are offered, priced against each other — results already shown are
   * not free value.
   */
  protected readonly pickOptions = computed(() => {
    if (this.svc.pick() || this.svc.pickLocked() || this.svc.status() !== 'ready') return [];
    const field = this.svc.contenders();
    if (field.length < 2) return [];
    return field
      .map((t) => ({
        id: t.id,
        name: t.isPlayer ? 'You' : t.name,
        avatar: t.avatar,
        isRival: !!t.isRival,
        ...this.svc.pickPrice(t),
      }))
      .sort((a, b) => a.mult - b.mult);
  });

  constructor() {
    // A match left mid-battle (navigated away) is settled as a loss — no free retries.
    this.svc.settleAbandonedMatch();
  }

  /* --------------------------------------------------------------- actions */

  protected setFormat(format: BracketFormat): void {
    this.selectedFormat.set(format);
  }

  protected async start(mode: ModeId): Promise<void> {
    if (this.svc.savedRun()) {
      const ok = await this.confirm.ask({
        title: 'Start a new cup?',
        text: 'Your saved cup will be recorded as a loss and replaced.',
        confirm: 'Start new cup',
        danger: true,
      });
      if (!ok) return;
      this.svc.abandonSavedRun();
    }
    this.liveSetup.set(null);
    await this.svc.startMode(mode, this.selectedFormat());
  }

  /** Continue the saved cup from the lobby. */
  protected resume(): void {
    this.liveSetup.set(null);
    this.svc.resumeRun();
  }

  protected toggleDraft(mon: Battler): void {
    const size = this.draftSize();
    this.draftPicks.update((picks) => {
      if (picks.includes(mon)) return picks.filter((m) => m !== mon);
      if (picks.length >= size) return picks;
      return [...picks, mon];
    });
  }

  protected isPicked(mon: Battler): boolean {
    return this.draftPicks().includes(mon);
  }

  protected confirmDraft(): void {
    void this.svc.confirmDraft(this.draftPicks());
    this.draftPicks.set([]);
  }

  protected battle(): void {
    // Locks the call, gives this attempt its seed and marks the match in progress.
    this.svc.beginMatch();
    this.liveSetup.set(this.svc.currentMatchSetup());
  }

  protected onSettled(outcome: MatchOutcome): void {
    const setup = this.liveSetup();
    if (setup) this.svc.settleMatch(setup.match.id, outcome);
  }

  protected onFinished(outcome: MatchOutcome): void {
    this.onSettled(outcome);
    this.liveSetup.set(null);
  }

  /** Leave a finished run for the lobby. */
  protected restart(): void {
    this.liveSetup.set(null);
    this.draftPicks.set([]);
    this.svc.reset();
  }

  /** Quit a running cup: after confirming, the remaining matches count as losses and it is logged. */
  protected async quit(): Promise<void> {
    if (this.svc.status() === 'ready') {
      const ok = await this.confirm.ask({
        title: 'Quit this cup?',
        text: 'Your remaining matches count as losses. The run is recorded but pays no prize.',
        confirm: 'Quit cup',
        danger: true,
      });
      if (!ok) return;
    }
    this.liveSetup.set(null);
    this.draftPicks.set([]);
    this.svc.forfeitRun();
  }

  /* -------------------------------------------------------------- helpers */

  protected hasPlayer(m: BracketMatch): boolean {
    return !!(m.a?.isPlayer || m.b?.isPlayer);
  }

  protected isLive(m: BracketMatch): boolean {
    return this.hasPlayer(m) && !m.played && m.a !== null && m.b !== null;
  }

  /** Whether a card should show a pre-match odds bar (both sides set, unplayed). */
  protected showCardOdds(m: BracketMatch): boolean {
    return !m.played && m.a !== null && m.b !== null;
  }

  /** Side A's share (%) of the head-to-head power for a card's odds bar. */
  protected cardOddsA(m: BracketMatch): number {
    if (!m.a || !m.b) return 50;
    return winOdds(m.a.team, m.b.team, this.svc.matchRules(m.id));
  }
}
