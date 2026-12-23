import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { SpeciesNamePipe } from '../../core/api/species-names';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { FieldBannerComponent } from '../../core/ui/field-banner/field-banner';
import { StatusBadgeComponent } from '../../core/ui/status-badge/status-badge';
import { TypeBadgeComponent } from '../../core/ui/type-badge/type-badge';
import { AMBIENCE_FOR_ENGINE, type Ambience } from '../../core/ui/weather-overlay/weather';
import { WeatherOverlayComponent } from '../../core/ui/weather-overlay/weather-overlay';
import { SeededRng } from '../../core/utils/rng';
import { HighlightRecorder, type ScoredMoment } from '../../game/battle/highlight';
import { replacementOrder } from '../../game/duel/setup';
import { advance, startFlow, type Command, type FlowInput } from '../../game/duel/turn';
import type { Pair, Wins } from '../../game/duel/types';
import {
  TeamBattle,
  freshStages,
  type Battler,
  type BattleEvent,
  type SideIndex,
} from '../../game/engine';
import { BattlePresenterBase } from '../battle/battle-presenter';
import { HighlightCardComponent } from '../battle/highlight/highlight-card';
import { toFighterState } from '../battle/highlight/fighter-state';
import { BattleFxComponent } from '../battle/pixi/battle-fx';
import { StateChipsComponent } from '../battle/state-chips';
import { DuelCurtainComponent } from './duel-curtain';
import { DuelPickComponent, type PickKind, type PickOptions } from './duel-pick';

export interface DuelMatchSetup {
  readonly names: Pair<string>;
  readonly teams: Pair<readonly Battler[]>;
  readonly seed: string;
  readonly tera: boolean;
  /** Who chooses first. */
  readonly first: SideIndex;
}

/** A button that just appeared ignores presses for this long: they were meant for the last one. */
const SETTLE_MS = 400;

/**
 * One fight between two people at one device. {@link advance} decides who may see what; this
 * component plays the turns and shows only what both may know, except inside `pv-duel-pick`.
 */
@Component({
  selector: 'pv-duel-match',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    SpeciesNamePipe,
    BattleFxComponent,
    DuelCurtainComponent,
    DuelPickComponent,
    FieldBannerComponent,
    HighlightCardComponent,
    StateChipsComponent,
    StatusBadgeComponent,
    TypeBadgeComponent,
    WeatherOverlayComponent,
  ],
  templateUrl: './duel-match.html',
  styleUrl: './duel-match.scss',
})
export class DuelMatchComponent extends BattlePresenterBase implements OnInit {
  readonly setup = input.required<DuelMatchSetup>();
  readonly wins = input.required<Wins>();

  /** The fight is decided; emitted once, before its last turn has played. */
  readonly settled = output<SideIndex>();
  readonly ended = output<void>();
  readonly rematch = output<void>();
  readonly changeTeams = output<void>();
  readonly resetSeries = output<void>();

  private readonly confirm = inject(ConfirmService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected override showTurnSeparators = true;
  protected override scaleVisualTimers = true;
  protected readonly fx = viewChild(BattleFxComponent);
  private readonly logEl = viewChild<ElementRef<HTMLElement>>('logEl');

  private tb!: TeamBattle;
  private recorder!: HighlightRecorder;
  /** Holds the locked choices, so the template only gets {@link phase}. */
  private readonly flow = signal(startFlow(0));
  protected readonly phase = computed(() => this.flow().phase);
  private phaseSince = 0;
  /** Bumped after every change of the battle, which is not a signal. */
  private readonly version = signal(0);
  protected readonly moment = signal<ScoredMoment | null>(null);

  /** The turn being chosen or played. */
  protected readonly turn = computed(() => {
    this.version();
    const { k } = this.phase();
    const played = this.tb.state.turn;
    return k === 'pick' || k === 'curtain' || k === 'ready' ? played + 1 : Math.max(1, played);
  });
  protected readonly names = computed(() => this.setup().names);
  private winsBefore: Wins = [0, 0];
  /** The new score only once the last turn has played, or it would give the winner away. */
  protected readonly score = computed(() =>
    this.phase().k === 'over' ? this.wins() : this.winsBefore,
  );
  protected readonly weather = computed<Ambience>(() => {
    const weather = this.engWeather();
    return weather === 'none' ? 'clear' : AMBIENCE_FOR_ENGINE[weather];
  });

  /** Both sides as the board shows them; Player 1 stays at the bottom left. */
  protected readonly fighters = computed(() => [
    {
      side: 1 as const,
      mon: this.foeActive(),
      hp: this.fHp(),
      max: this.fMax(),
      pct: this.fHpPct(),
      status: this.fStatus(),
      stages: this.fStageChips(),
      states: this.fStateChips(),
      entering: this.enterFoe(),
    },
    {
      side: 0 as const,
      mon: this.playerActive(),
      hp: this.pHp(),
      max: this.pMax(),
      pct: this.pHpPct(),
      status: this.pStatus(),
      stages: this.pStageChips(),
      states: this.pStateChips(),
      entering: this.enterMine(),
    },
  ]);

  protected readonly parties = computed(() => {
    this.version();
    return ([0, 1] as const).map((side) => ({
      side,
      members: this.tb.state.parties[side].map((s, i) => ({
        mon: s.battler,
        active: i === this.tb.state.active[side],
        fainted: s.currentHp <= 0,
      })),
    }));
  });

  /** What the player whose turn it is to choose may see; null at any other time. */
  protected readonly options = computed<PickOptions | null>(() => {
    this.version();
    const phase = this.phase();
    return phase.k === 'pick' || phase.k === 'send' ? this.optionsFor(phase.side) : null;
  });
  protected readonly pickKind = computed<PickKind>(() => {
    const phase = this.phase();
    if (phase.k !== 'send') return 'action';
    return this.tb.active(phase.side).currentHp > 0 ? 'left' : 'fainted';
  });

  constructor() {
    super();
    effect(() => {
      this.log();
      const el = this.logEl()?.nativeElement;
      if (el) queueMicrotask(() => (el.scrollTop = el.scrollHeight));
    });
    effect(() => {
      this.phase();
      untracked(() => this.onPhase());
    });
  }

  ngOnInit(): void {
    const { teams, seed, first } = this.setup();
    this.tb = new TeamBattle(teams[0], teams[1], seed);
    this.recorder = new HighlightRecorder(
      [toFighterState(this.tb.active(0)), toFighterState(this.tb.active(1))],
      [teams[0].length, teams[1].length],
    );
    this.winsBefore = this.wins();
    this.flow.set(startFlow(first));
    this.syncAll();
    for (const side of [0, 1] as const)
      this.append(
        `${this.tb.active(side).battler.name} was sent out!`,
        'switch',
        undefined,
        this.who(side),
      );
  }

  /* ----------------------------------------------------------- the flow */

  protected other(side: SideIndex): SideIndex {
    return side === 0 ? 1 : 0;
  }

  /** A press on one of the buttons that lead to the next phase. */
  protected proceed(t: 'open' | 'play' | 'next'): void {
    if (performance.now() - this.phaseSince >= SETTLE_MS) this.dispatch({ t });
  }

  protected dispatch(input: FlowInput): void {
    const { flow, run } = advance(this.flow(), input, this.setup());
    if (flow === this.flow()) return;
    this.flow.set(flow);
    if (run) void this.play(run);
  }

  protected holdStill(event: KeyboardEvent): void {
    if (event.repeat) event.preventDefault();
  }

  protected async askToEnd(): Promise<void> {
    const yes = await this.confirm.ask({
      title: 'End this duel?',
      text: 'Nobody gets the win.',
      confirm: 'End duel',
      danger: true,
    });
    if (yes && !this.isDisposed) this.ended.emit();
  }

  @HostListener('document:visibilitychange')
  protected onVisibility(): void {
    if (document.hidden) this.dispatch({ t: 'hide' });
  }

  @HostListener('document:keydown', ['$event'])
  protected onKeydown(event: KeyboardEvent): void {
    if (!event.ctrlKey && !event.metaKey && !event.altKey && !event.repeat) this.skipKey(event);
  }

  /** The control that led here is gone: put the focus and the view on what comes next. */
  private onPhase(): void {
    this.phaseSince = performance.now();
    const { k } = this.phase();
    // Always from the same place, so the scroll position tells nothing about the last choice.
    if (k === 'curtain') this.host.scrollIntoView?.({ block: 'start' });
    // The curtain and the choice look after their own focus.
    if (k === 'curtain' || k === 'pick' || k === 'send') return;
    afterNextRender(
      () => {
        const el = this.host.querySelector<HTMLElement>('[data-next]');
        el?.focus({ preventScroll: true });
        if (k === 'resolving') this.host.scrollIntoView?.({ block: 'start' });
        else el?.scrollIntoView?.({ block: 'nearest' });
      },
      { injector: this.injector },
    );
  }

  /* --------------------------------------------------------- the battle */

  private async play(command: Command): Promise<void> {
    this.busy.set(true);
    if (command.t === 'turn') await this.show(this.tb.takeTurn(...command.actions));
    else await this.sendIn(command.sends);
    if (this.isDisposed) return;
    this.busy.set(false);
    const { winner } = this.tb.state;
    if (winner !== null) this.moment.set(this.recorder.best(winner, winner));
    this.dispatch({ t: 'settled', winner, owe: [this.tb.mustSwitch(0), this.tb.mustSwitch(1)] });
  }

  private async sendIn(sends: Pair<number | null>): Promise<void> {
    const [a, b] = sends;
    const { seed } = this.setup();
    const speed = (side: SideIndex, to: number) =>
      this.tb.state.parties[side][to]!.battler.stats.speed;
    const list =
      a !== null && b !== null
        ? replacementOrder(
            [a, b],
            [speed(0, a), speed(1, b)],
            new SeededRng(`${seed}:send:${this.tb.state.turn}`),
          )
        : [{ side: a !== null ? 0 : 1, to: a ?? b! } as const];
    for (const { side, to } of list) {
      await this.show(this.tb.forceSwitch(side, to));
      if (this.isDisposed) return;
    }
  }

  private async show(events: BattleEvent[]): Promise<void> {
    this.recorder.record(events, (ev) => {
      const snapshot = this.tb.switchSnapshot(ev);
      return snapshot && toFighterState(snapshot);
    });
    // Before the animation: leaving now must not take the win away.
    if (this.tb.state.winner !== null) this.settled.emit(this.tb.state.winner);
    await this.playEvents(events);
    if (!this.isDisposed) this.syncAll();
  }

  private optionsFor(side: SideIndex): PickOptions {
    const tb = this.tb;
    const me = tb.active(side);
    const foe = tb.active(this.other(side));
    const forced = tb.forcedMove(side);
    return {
      active: me.battler.name,
      slots: me.battler.moves.map((move, i) => ({
        move,
        pp: Number.isFinite(me.pp[i]) ? me.pp[i]! : null,
        // The second half of a two-turn move has been paid for, whatever PP are left.
        usable: forced === null ? me.pp[i]! > 0 && tb.moveLock(side, i) === null : forced === i,
      })),
      struggling: tb.mustStruggle(side),
      foeTypes: foe.terastallized ? [foe.terastallized] : foe.battler.types,
      tera:
        this.setup().tera && tb.canTerastallize(side)
          ? (me.battler.teraType ?? me.battler.types[0] ?? null)
          : null,
      bench: tb.benchedSwitches(side).map((index) => {
        const s = tb.state.parties[side][index]!;
        return { index, mon: s.battler, hp: s.currentHp, maxHp: s.maxHp, status: s.status };
      }),
    };
  }

  /* ----------------------------------------------------------- the board */

  protected override who(side: SideIndex): string {
    return this.names()[side];
  }

  private syncAll(): void {
    const [a, b] = [this.tb.active(0), this.tb.active(1)];
    this.playerActive.set(a.battler);
    this.foeActive.set(b.battler);
    this.applyBattleState(a, b, this.tb.state.field);
    this.version.update((v) => v + 1);
  }

  /** The turn is resolved before it plays: a newcomer is shown as it walked in. */
  protected syncSide(side: SideIndex, entry?: BattleEvent): void {
    const s = (entry && this.tb.switchSnapshot(entry)) ?? this.tb.active(side);
    const mine = side === 0;
    (mine ? this.playerActive : this.foeActive).set(s.battler);
    (mine ? this.pMax : this.fMax).set(s.maxHp);
    (mine ? this.pHp : this.fHp).set(s.currentHp);
    (mine ? this.pStatus : this.fStatus).set(s.status);
    (mine ? this.pStages : this.fStages).set(freshStages());
  }
}
