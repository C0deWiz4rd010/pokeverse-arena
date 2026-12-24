import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  BOSS_SCRIPTS,
  OMENS,
  TeamBattle,
  abilityName,
  freshStages,
  type Battler,
  type BattleEvent,
  type BattleMove,
  type BattleSide,
  type SideIndex,
  type TeamAction,
} from '../../../game/engine';
import { TypeBadgeComponent } from '../../../core/ui/type-badge/type-badge';
import { WeatherOverlayComponent } from '../../../core/ui/weather-overlay/weather-overlay';
import { StatusBadgeComponent } from '../../../core/ui/status-badge/status-badge';
import { FieldBannerComponent } from '../../../core/ui/field-banner/field-banner';
import { MoveButtonComponent } from '../../../core/ui/move-button/move-button';
import { BattleFxComponent } from '../../battle/pixi/battle-fx';
import { FieldChipsComponent, StateChipsComponent } from '../../battle/state-chips';
import { BattlePresenterBase } from '../../battle/battle-presenter';
import {
  pickWeather,
  weatherForType,
  AMBIENCE_FOR_ENGINE,
  type Ambience,
} from '../../../core/ui/weather-overlay/weather';
import { SeededRng } from '../../../core/utils/rng';
import { titleCase } from '../../../core/ui/format';
import type { MatchOutcome, PlayerMatchSetup } from '../../../game/tournament';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import {
  MoveNamePipe,
  SpeciesNamePipe,
  SpeciesNamesService,
} from '../../../core/api/species-names';
import { IconComponent } from '../../../core/ui/icon/icon';
import {
  HighlightRecorder,
  type FighterState,
  type ScoredMoment,
} from '../../../game/battle/highlight';
import { BattleJournal } from '../../../game/coach/record';
import type { BattleRecord } from '../../../game/coach/types';
import { appStore } from '../../../core/storage/envelope-store';
import { HeavyAssetPolicy } from '../../../core/update/heavy-assets';
import { recordProgress } from '../../../core/progress/record';
import { battleReport, type BattleMode } from '../../../game/progress/events';
import { backgroundOf } from '../../../game/shop/backgrounds';
import { readOwned } from '../../../game/shop/owned';
import { readWorn, wornItem } from '../../../game/shop/worn';
import { BattleSceneryComponent } from '../../battle/battle-scenery';
import { CoachCardComponent } from '../../battle/coach/coach-card';
import { HighlightCardComponent } from '../../battle/highlight/highlight-card';
import { toFighterState } from '../../battle/highlight/fighter-state';

interface TrayMon {
  readonly mon: Battler;
  readonly hp: number;
  readonly maxHp: number;
  readonly active: boolean;
  readonly fainted: boolean;
  readonly index: number;
  readonly switchable: boolean;
  /** Accessible name of the tray ball (English pattern + its parameters). */
  readonly label: string;
  readonly labelParams: readonly (string | number)[];
}
interface MoveSlot {
  readonly move: BattleMove;
  readonly pp: number;
  readonly maxPp: number | null;
  /** Locked out this turn (Choice lock, Encore, a charging move or Stage Fright). */
  readonly locked: boolean;
  /** Out only because it was used last turn (Stage Fright): the button says so. */
  readonly repeated: boolean;
}

/** What the boss's ace shows while it is on stage. */
interface BossView {
  /** Where the barrier sits on the HP bar, in percent; null once the phase has started. */
  readonly barrierAt: number | null;
  readonly strike: BattleMove | null;
  readonly recharging: boolean;
}

const NO_BOSS: BossView = { barrierAt: null, strike: null, recharging: false };

/**
 * Interactive 3-v-3 match on the party-aware {@link TeamBattle} engine: the
 * player chooses a move **or a switch** each turn, the field (weather/terrain/
 * hazards) persists across switches, and a forced switch is requested when the
 * active Pokémon faints. A pivot move (U-turn, Volt Switch, Flip Turn) asks for
 * its replacement up front, so the switch happens right after the hit. Reused by
 * Arena, Tournaments, the Spire and the Odyssey.
 *
 * Keyboard: 1–4 fire moves; with the switch tray open the digits pick the party
 * slot shown on each ball, Escape (or S) closes it; T arms Tera; Space / Enter
 * skip a turn that is playing.
 */
@Component({
  selector: 'pv-tournament-match',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    TypeBadgeComponent,
    WeatherOverlayComponent,
    StatusBadgeComponent,
    FieldBannerComponent,
    MoveButtonComponent,
    BattleFxComponent,
    BattleSceneryComponent,
    StateChipsComponent,
    FieldChipsComponent,
    SpeciesNamePipe,
    MoveNamePipe,
    IconComponent,
    HighlightCardComponent,
    CoachCardComponent,
  ],
  templateUrl: './tournament-match.html',
  styleUrl: './tournament-match.scss',
})
export class TournamentMatchComponent extends BattlePresenterBase {
  readonly setup = input.required<PlayerMatchSetup>();
  /** Where the fight happens (English source text), for the highlight card. */
  readonly modeLabel = input('Tournament');
  /** The mode the battle diary counts this fight for. */
  readonly diaryMode = input<BattleMode>('tournament');
  /** The way out after a loss; only a host with a bracket names one. */
  readonly backLabel = input('Continue');
  /**
   * The battle is decided: emitted exactly once, the moment the engine reports the result (before
   * the last turn has finished animating). Hosts persist the outcome here.
   */
  readonly settled = output<MatchOutcome>();
  /** The player left the result card: hosts navigate on. Same payload as {@link settled}. */
  readonly finished = output<MatchOutcome>();

  /** The background bought in the coin shop, or null: none in use, or Data Saver is on. */
  protected readonly background = inject(HeavyAssetPolicy).decorPictures()
    ? backgroundOf(wornItem(readWorn(appStore), readOwned(appStore), 'backdrop'))
    : null;

  protected readonly titleCase = titleCase;
  protected readonly abilityName = abilityName;

  protected readonly done = signal(false);
  protected readonly playerWon = signal(false);
  /** True while the player must pick a replacement after a faint. */
  protected readonly awaitingSwitch = signal(false);
  /** The forced switch comes from a pivot move (U-turn…), not from a faint. */
  protected readonly pivoting = signal(false);
  /** Whether the switch tray is open (manual switch chooser). */
  protected readonly switchOpen = signal(false);
  /** A pivot move (by index) waiting for the player to pick who comes in after its hit. */
  protected readonly pivotMove = signal<number | null>(null);
  protected readonly pivotMoveName = computed(() => {
    const i = this.pivotMove();
    return i === null ? null : (this.playerActive()?.moves[i]?.name ?? null);
  });

  protected readonly foeQuip = signal<string | null>(null);
  private foeAceShown = false;
  /** The one card under the result: the best moment of a win, the coach after a loss. */
  protected readonly moment = signal<ScoredMoment | null>(null);
  protected readonly record = signal<BattleRecord | null>(null);
  private recorder: HighlightRecorder | null = null;
  private journal: BattleJournal | null = null;
  /** Who has been on the field, per side (for the battle diary). */
  private fielded: readonly [Set<Battler>, Set<Battler>] = [new Set(), new Set()];

  protected readonly boss = signal<BossView>(NO_BOSS);
  protected readonly omens = computed(() => this.setup().rules?.omens ?? []);
  protected readonly omenInfo = OMENS;

  /** "Turn N" dividers keep long party matches readable. */
  protected override showTurnSeparators = true;
  protected override scaleVisualTimers = true;
  private readonly injector = inject(Injector);
  private readonly species = inject(SpeciesNamesService);

  /** Bumped after every engine mutation so tray/move computeds refresh. */
  private readonly version = signal(0);

  protected readonly playerAbility = computed(() => abilityName(this.playerActive()?.ability));
  protected readonly foeAbility = computed(() => abilityName(this.foeActive()?.ability));

  /** The active Pokémon's moves with remaining PP. */
  protected readonly moveSlots = computed<MoveSlot[]>(() => {
    this.version();
    const side = this.tb?.active(0);
    if (!side) return [];
    return side.battler.moves.map((move, i) => {
      const lock = this.tb?.moveLock(0, i) ?? null;
      return {
        move,
        pp: Number.isFinite(side.pp[i]) ? side.pp[i]! : Infinity,
        maxPp: move.pp ?? null,
        locked: lock !== null,
        repeated: lock === 'repeat',
      };
    });
  });
  /** Every move is out of PP: the only option left is Struggle. */
  protected readonly struggling = computed(() => {
    this.version();
    return this.tb?.mustStruggle(0) ?? false;
  });
  /** Terastallization: armed for the next move. */
  protected readonly teraArmed = signal(false);
  protected readonly canTera = computed(() => {
    this.version();
    return !!this.tb && this.tb.canTerastallize(0) && !this.awaitingSwitch();
  });
  protected readonly teraType = computed(() => {
    const mon = this.playerActive();
    return mon ? (mon.teraType ?? mon.types[0] ?? null) : null;
  });
  protected readonly canSwitch = computed(() => {
    this.version();
    return !!this.tb?.canSwitch(0) && this.tb.benchedSwitches(0).length > 0;
  });
  /** Why a rule of this fight takes Tera or switching away; shown under the disabled button. */
  protected readonly teraRule = computed(() => {
    if (this.setup().teraLocked) return 'Unlit Crystal';
    return this.omens().includes('open-crystals') ? OMENS['open-crystals'].name : null;
  });
  protected readonly switchRule = computed(() => (this.setup().noSwitch ? 'No Retreat' : null));

  protected readonly playerTray = computed<TrayMon[]>(() => this.tray(0));
  protected readonly foeTray = computed<TrayMon[]>(() => this.tray(1));

  protected readonly ruleBanner = computed(() => {
    const rules = this.setup().rules;
    // An omen's chip already says what is different about this fight.
    if (rules?.omens?.length) return null;
    if (rules?.inverse) return 'Inverse battle — the type chart is flipped!';
    if (rules?.weatherBoostType)
      return `${titleCase(rules.weatherBoostType)}-type moves are boosted 1.5×!`;
    return null;
  });

  /** Cosmetic backdrop: engine weather if set, else a type-evoked ambiance. */
  protected readonly weather = computed<Ambience>(() => {
    const w = this.engWeather();
    if (w !== 'none') return AMBIENCE_FOR_ENGINE[w];
    const boost = this.setup().rules?.weatherBoostType;
    if (boost) {
      const wf = weatherForType(boost);
      if (wf !== 'clear') return wf;
    }
    const me = this.playerActive();
    const foe = this.foeActive();
    if (!me || !foe) return 'clear';
    const rng = new SeededRng(`${this.setup().match.id}-wx`);
    return pickWeather(me.types, foe.types, (items) => rng.pick(items));
  });

  protected readonly rules = computed(() => this.setup().rules);
  protected readonly foeTypes = computed(() => this.foeActive()?.types);

  /** Read out by a polite live region: the replacement prompt and the final result. */
  protected readonly announcement = computed(() => {
    if (this.done()) return this.playerWon() ? 'Victory!' : 'Defeated';
    if (this.awaitingSwitch())
      return this.pivoting() ? 'Choose who takes over!' : 'Choose your next Pokémon!';
    return '';
  });

  /** The last turn's lines for the live region; what {@link announcement} says is left out. */
  protected readonly spokenLines = computed(() => {
    const said = [this.announcement(), 'Match won!', 'You were knocked out…'];
    return this.turnReport().filter((l) => !said.includes(l.text));
  });

  private tb: TeamBattle | null = null;
  private started = false;
  private settledSent = false;
  protected readonly fx = viewChild(BattleFxComponent);
  private readonly logEl = viewChild<ElementRef<HTMLElement>>('logEl');
  private readonly trayEl = viewChild<ElementRef<HTMLElement>>('trayEl');

  constructor() {
    super();
    effect(() => {
      const s = this.setup();
      if (this.started || !s) return;
      this.started = true;
      this.begin(s);
    });
    // Keep the battle log pinned to the newest line as it streams in.
    effect(() => {
      this.log();
      const el = this.logEl()?.nativeElement;
      if (el) queueMicrotask(() => (el.scrollTop = el.scrollHeight));
    });
  }

  /* ----------------------------------------------------------- actions */

  /**
   * Keyboard: 1–4 fire moves, S toggles the switch tray, T arms Tera. While the tray is open
   * the digits pick the party slot numbered on each ball (the tray order) and Escape closes it.
   * Space / Enter skip a turn that is playing.
   */
  @HostListener('document:keydown', ['$event'])
  protected onKeydown(event: KeyboardEvent): void {
    if (this.done() || event.ctrlKey || event.metaKey || event.altKey) return;
    if (this.busy()) {
      this.skipKey(event);
      return;
    }
    const key = event.key.toLowerCase();
    if (this.awaitingSwitch() || this.switchOpen()) {
      if ((key === 'escape' || key === 's') && !this.awaitingSwitch()) {
        event.preventDefault();
        this.closeTray();
        return;
      }
      const tray = this.playerTray();
      const n = this.digitKey(event, tray.length);
      if (n !== null && tray[n - 1]?.switchable) {
        event.preventDefault();
        void this.onTraySelect(0, n - 1);
      }
      return;
    }
    if (key === 't') {
      if (this.canTera()) {
        event.preventDefault();
        this.toggleTera();
      }
      return;
    }
    if (key === 's') {
      if (this.canSwitch()) {
        event.preventDefault();
        this.toggleSwitch();
      }
      return;
    }
    const n = this.digitKey(event, this.moveSlots().length);
    if (n !== null) {
      const slot = this.moveSlots()[n - 1]!;
      if (slot.pp > 0 && !slot.locked) {
        event.preventDefault();
        void this.useMove(n - 1);
      }
    }
  }

  /**
   * Fire a move. A pivot move (U-turn…) with more than one possible replacement first opens
   * the tray to pick who comes in; with exactly one, that one is sent. Either way the target
   * goes to the engine as `pivotTo`, so the switch happens right after the hit.
   */
  protected async useMove(index: number): Promise<void> {
    const tb = this.tb;
    if (!tb || !this.ready()) return;
    this.pivotMove.set(null);
    const move = tb.active(0).battler.moves[index];
    const bench = tb.benchedSwitches(0);
    if (move?.pivot && !this.struggling() && bench.length > 1) {
      this.pivotMove.set(index);
      this.switchOpen.set(true);
      this.focusTray();
      return;
    }
    await this.sendMove(index, move?.pivot && bench.length === 1 ? bench[0] : undefined);
  }

  private async sendMove(index: number, pivotTo?: number): Promise<void> {
    this.switchOpen.set(false);
    this.pivotMove.set(null);
    const tera = this.teraArmed() && this.canTera();
    this.teraArmed.set(false);
    const action: TeamAction =
      pivotTo === undefined
        ? { type: 'move', index, tera }
        : { type: 'move', index, tera, pivotTo };
    await this.resolveTurn(action);
  }

  protected toggleTera(): void {
    if (this.busy() || this.done() || !this.canTera()) return;
    this.teraArmed.update((v) => !v);
  }

  protected toggleSwitch(): void {
    if (this.busy() || this.done()) return;
    if (this.switchOpen()) {
      this.closeTray();
      return;
    }
    this.switchOpen.set(true);
    this.focusTray();
  }

  /** Close a voluntary tray (manual switch or pivot target); a forced switch stays open. */
  protected closeTray(): void {
    if (this.awaitingSwitch()) return;
    this.switchOpen.set(false);
    this.pivotMove.set(null);
  }

  protected async onTraySelect(side: SideIndex, index: number): Promise<void> {
    if (side !== 0 || !this.tb) return;
    if (!this.tb.benchedSwitches(0).includes(index)) return;
    if (this.awaitingSwitch()) {
      await this.doForcedSwitch(index);
      return;
    }
    // The balls stay focusable while the tray is closed: only an open tray switches.
    if (!this.switchOpen() || !this.ready()) return;
    const pivot = this.pivotMove();
    if (pivot !== null) {
      await this.sendMove(pivot, index);
      return;
    }
    this.switchOpen.set(false);
    await this.resolveTurn({ type: 'switch', to: index });
  }

  /** Move keyboard focus to the first ball that can be sent out (after the tray renders). */
  private focusTray(): void {
    if (this.isDisposed) return;
    afterNextRender(
      () => this.trayEl()?.nativeElement.querySelector<HTMLElement>('.ball.switchable')?.focus(),
      { injector: this.injector },
    );
  }

  protected continue(): void {
    this.finished.emit(this.outcome());
  }

  private outcome(): MatchOutcome {
    return {
      playerWon: this.tb?.state.winner === 0,
      playerFinalHp: this.tb?.carriedHp(0) ?? [],
      foeFinalHp: this.tb?.carriedHp(1) ?? [],
    };
  }

  /**
   * Report a decided battle right after the engine call that decided it, before its events play:
   * leaving (or reloading) during the last animation or on the result card keeps the result.
   */
  private settle(): void {
    if (this.settledSent || !this.tb?.state.finished) return;
    this.settledSent = true;
    const outcome = this.outcome();
    this.settled.emit(outcome);
    recordProgress(
      battleReport({
        mode: this.diaryMode(),
        won: outcome.playerWon,
        turns: this.tb.state.turn,
        used: this.fielded[0],
        foes: this.fielded[1],
      }),
    );
  }

  private ready(): boolean {
    return !!this.tb && !this.busy() && !this.done() && !this.awaitingSwitch();
  }

  /* ----------------------------------------------------------- engine */

  private begin(s: PlayerMatchSetup): void {
    this.foeAceShown = false;
    // A per-attempt seed (from the host) keeps retries from replaying the same luck.
    this.tb = new TeamBattle(s.playerTeam, s.foeTeam, s.seed ?? s.match.id, {
      rules: s.rules,
      aiTier: s.aiTier ?? 'strong',
      startHpA: s.playerStartHp,
      startHpB: s.foeStartHp,
      field: s.field,
      boss: s.boss,
      teraLocked: s.teraLocked,
      noSwitch: s.noSwitch,
    });
    // The journal mirrors these options exactly, or the coach's replay drifts.
    this.journal = new BattleJournal({
      seed: s.seed ?? s.match.id,
      teams: [s.playerTeam, s.foeTeam],
      rules: s.rules,
      aiTier: s.aiTier ?? 'strong',
      startHpA: s.playerStartHp,
      startHpB: s.foeStartHp,
      field: s.field,
      boss: s.boss,
      teraLocked: s.teraLocked,
      noSwitch: s.noSwitch,
    });
    this.fielded = [new Set([this.tb.active(0).battler]), new Set([this.tb.active(1).battler])];
    this.recorder = new HighlightRecorder(
      [toFighterState(this.tb.active(0)), toFighterState(this.tb.active(1))],
      [this.tb.survivors(0), this.tb.survivors(1)],
    );
    this.log.set([{ text: `${s.foe.name} wants to battle!` }]);
    this.syncAll();
    this.pulseEnter(0);
    this.pulseEnter(1);
    this.append(`Go, ${titleCase(this.tb.active(0).battler.name)}!`);
    this.append(`${s.foe.name} sent out ${titleCase(this.tb.active(1).battler.name)}!`);
    this.maybeAceQuip();
  }

  private async resolveTurn(playerAction: TeamAction): Promise<void> {
    const tb = this.tb;
    if (!tb) return;
    this.busy.set(true);
    // The announced attack is landing now, so "next turn" no longer holds.
    this.boss.update((b) => ({ ...b, strike: null, recharging: false }));
    const foe = tb.chooseAction(1);
    this.journal?.turn(playerAction, foe);
    const events = tb.takeTurn(playerAction, foe);
    this.note(events);
    this.settle();
    await this.playEvents(events);
    // Left mid-turn (route change): the screen is gone, so is the post-turn flow.
    if (this.isDisposed) return;
    this.syncAll();
    await this.afterTurn();
  }

  /** Resolve forced switches and decide whether control returns to the player. */
  private async afterTurn(): Promise<void> {
    const tb = this.tb!;
    if (tb.state.finished) return this.end();

    // A replacement can faint to the hazards on its way in and needs replacing again.
    while (tb.mustSwitch(1)) {
      await this.wait(350);
      if (this.isDisposed) return;
      const events = tb.autoForceSwitch(1);
      this.journal?.send(1, tb.state.active[1]);
      this.note(events);
      this.settle();
      await this.playEvents(events);
      if (this.isDisposed) return;
      this.syncAll();
      if (tb.state.finished) return this.end();
    }

    if (tb.mustSwitch(0)) {
      this.askForSwitch();
      this.busy.set(false); // tray is interactive, moves stay locked
      return;
    }
    this.busy.set(false);
  }

  /** The tray opens for a replacement (after a faint) or for a pivot move's switch. */
  private askForSwitch(): void {
    const pivoting = (this.tb?.active(0).currentHp ?? 0) > 0;
    this.pivoting.set(pivoting);
    this.pivotMove.set(null);
    this.awaitingSwitch.set(true);
    this.switchOpen.set(true);
    this.append(pivoting ? 'Choose who takes over!' : 'Choose your next Pokémon!');
    this.focusTray();
  }

  private async doForcedSwitch(index: number): Promise<void> {
    const tb = this.tb!;
    this.awaitingSwitch.set(false);
    this.switchOpen.set(false);
    this.busy.set(true);
    const events = tb.forceSwitch(0, index);
    this.journal?.send(0, index);
    this.note(events);
    this.settle();
    await this.playEvents(events);
    if (this.isDisposed) return;
    this.syncAll();
    // A hazard could KO the incoming Pokémon → ask again, or end the match.
    if (tb.state.finished) return this.end();
    if (tb.mustSwitch(0)) {
      this.askForSwitch();
      this.busy.set(false);
      return;
    }
    this.busy.set(false);
  }

  /** Hand every event list of the engine to the coach's journal, the highlights and the diary. */
  private note(events: readonly BattleEvent[]): void {
    for (const ev of events) {
      const entered = ev.kind === 'switch' && this.tb?.switchSnapshot(ev);
      if (entered) this.fielded[ev.side].add(entered.battler);
    }
    this.journal?.events(events);
    this.recorder?.record(events, (ev): FighterState | undefined => {
      const snapshot = this.tb?.switchSnapshot(ev);
      return snapshot && toFighterState(snapshot);
    });
  }

  private end(): void {
    const tb = this.tb!;
    this.playerWon.set(tb.state.winner === 0);
    if (tb.state.winner === 0) this.moment.set(this.recorder?.best(0) ?? null);
    else this.record.set(this.journal?.finish() ?? null);
    this.done.set(true);
    this.busy.set(false);
    this.append(
      this.playerWon() ? 'Match won!' : 'You were knocked out…',
      this.playerWon() ? 'win' : 'faint',
    );
  }

  /* ----------------------------------------------------------- sync + fx */

  private syncAll(): void {
    const tb = this.tb;
    if (!tb) return;
    const me = tb.active(0);
    const foe = tb.active(1);
    this.playerActive.set(me.battler);
    this.foeActive.set(foe.battler);
    this.applyBattleState(me, foe, tb.state.field);
    this.version.update((v) => v + 1);
    this.boss.set(this.bossView(foe));
  }

  private bossView(foe: BattleSide): BossView {
    const tb = this.tb;
    const boss = tb?.state.boss;
    // The ace is the last of the foe's team; the chips say nothing about the others.
    if (!tb || !boss || tb.state.finished) return NO_BOSS;
    if (tb.state.active[1] !== tb.state.parties[1].length - 1 || foe.currentHp <= 0) return NO_BOSS;
    const strike = boss.strike?.turn === tb.state.turn + 1 ? boss.strike : null;
    return {
      barrierAt: boss.fired ? null : BOSS_SCRIPTS[boss.script].at * 100,
      strike: strike ? (foe.battler.moves[strike.moveIndex] ?? null) : null,
      recharging: foe.volatiles.recharging,
    };
  }

  private maybeAceQuip(): void {
    const s = this.setup();
    const tb = this.tb;
    if (!tb || !s.foeAce || this.foeAceShown || s.foeTeam.length < 2) return;
    if (tb.state.active[1] !== s.foeTeam.length - 1) return;
    this.foeAceShown = true;
    this.foeQuip.set(s.foeAce);
    this.append(s.foeAce);
    // Reading time, so not scaled by the battle speed — but cancelled when the match is left.
    this.later(() => this.foeQuip.set(null), 3200);
  }

  /** The ace gets its quip the moment it walks on stage. */
  protected override onSwitched(side: SideIndex): void {
    if (side === 1) this.maybeAceQuip();
  }

  /**
   * Update one side's active sprite + HP mid-animation (after a switch). The engine has already
   * resolved the whole turn, so the newcomer is shown as it walked in, from the switch snapshot.
   */
  protected syncSide(side: SideIndex, entry?: BattleEvent): void {
    const s = (entry && this.tb?.switchSnapshot(entry)) ?? this.tb?.active(side);
    if (!s) return;
    if (side === 0) {
      this.playerActive.set(s.battler);
      this.pMax.set(s.maxHp);
      this.pHp.set(s.currentHp);
      this.pStatus.set(s.status);
      this.pStages.set(freshStages());
    } else {
      this.foeActive.set(s.battler);
      this.fMax.set(s.maxHp);
      this.fHp.set(s.currentHp);
      this.fStatus.set(s.status);
      this.fStages.set(freshStages());
      // The ace walking in shows its barrier at once, not only after the turn.
      const tb = this.tb;
      const state = tb?.state.boss;
      const ace = tb?.state.parties[1].at(-1)?.battler;
      this.boss.set(
        state && !state.fired && ace?.name === s.battler.name
          ? { ...NO_BOSS, barrierAt: BOSS_SCRIPTS[state.script].at * 100 }
          : NO_BOSS,
      );
    }
    this.version.update((v) => v + 1);
  }

  private tray(side: SideIndex): TrayMon[] {
    this.version();
    const tb = this.tb;
    if (!tb) return [];
    const benched = side === 0 ? tb.benchedSwitches(0) : [];
    const picking = this.switchOpen() || this.awaitingSwitch();
    return tb.state.parties[side].map((s, i) => {
      const active = i === tb.state.active[side];
      const fainted = s.currentHp <= 0;
      const switchable = side === 0 && benched.includes(i) && picking;
      const name = this.species.name(s.battler.name);
      const hp = Math.max(0, s.currentHp);
      const [label, labelParams] = fainted
        ? (['{0} — fainted', [name]] as const)
        : active
          ? (['{0} — in battle, {1}/{2} HP', [name, hp, s.maxHp]] as const)
          : switchable
            ? (['Send out {0} — {1}/{2} HP', [name, hp, s.maxHp]] as const)
            : (['{0} — {1}/{2} HP', [name, hp, s.maxHp]] as const);
      return {
        mon: s.battler,
        hp: s.currentHp,
        maxHp: s.maxHp,
        active,
        fainted,
        index: i,
        switchable,
        label,
        labelParams,
      };
    });
  }
}
