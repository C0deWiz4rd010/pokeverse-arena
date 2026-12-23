import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
  DestroyRef,
} from '@angular/core';
import { BattlerFactory } from '../../core/battle/battler-factory';
import { DailyService } from './daily.service';
import { buildShareText, turnEmoji } from '../../game/daily/daily';
import { isRecorded, recordProgress } from '../../core/progress/record';
import { battleReport } from '../../game/progress/events';
import { ToastService } from '../../core/ui/toast/toast.service';
import { Battle, abilityName, itemName, type Battler, type SideIndex } from '../../game/engine';
import { TypeBadgeComponent } from '../../core/ui/type-badge/type-badge';
import { SpinnerComponent } from '../../core/ui/spinner/spinner';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { WeatherOverlayComponent } from '../../core/ui/weather-overlay/weather-overlay';
import { StatusBadgeComponent } from '../../core/ui/status-badge/status-badge';
import { FieldBannerComponent } from '../../core/ui/field-banner/field-banner';
import { MoveButtonComponent } from '../../core/ui/move-button/move-button';
import { IconComponent } from '../../core/ui/icon/icon';
import { BattleFxComponent } from './pixi/battle-fx';
import { FieldChipsComponent, StateChipsComponent } from './state-chips';
import { HighlightRecorder, type ScoredMoment } from '../../game/battle/highlight';
import { HighlightCardComponent } from './highlight/highlight-card';
import { toFighterState } from './highlight/fighter-state';
import { BattlePresenterBase } from './battle-presenter';
import { PokedexService } from '../pokedex/pokedex.service';
import { titleCase } from '../../core/ui/format';
import { SeededRng } from '../../core/utils/rng';
import {
  pickWeather,
  AMBIENCE_FOR_ENGINE,
  AMBIENCE_INFO,
  type Ambience,
} from '../../core/ui/weather-overlay/weather';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { shareOrCopy } from '../../core/ui/share';
import { I18nService } from '../../core/i18n/i18n.service';
import { I18nFormat } from '../../core/i18n/i18n-format';
import { LocaleDatePipe } from '../../core/i18n/i18n.pipes';
import { SpeciesNamePipe, SpeciesNamesService } from '../../core/api/species-names';

type Phase = 'setup' | 'loading' | 'fighting' | 'done';

@Component({
  selector: 'pv-battle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    TypeBadgeComponent,
    SpinnerComponent,
    PageHeaderComponent,
    WeatherOverlayComponent,
    StatusBadgeComponent,
    FieldBannerComponent,
    MoveButtonComponent,
    IconComponent,
    BattleFxComponent,
    StateChipsComponent,
    FieldChipsComponent,
    SpeciesNamePipe,
    LocaleDatePipe,
    HighlightCardComponent,
  ],
  templateUrl: './battle.html',
  styleUrl: './battle.scss',
})
export class BattleComponent extends BattlePresenterBase {
  private readonly svc = inject(BattlerFactory);
  private readonly pokedex = inject(PokedexService);
  protected readonly daily = inject(DailyService);
  private readonly toasts = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private readonly format = inject(I18nFormat);
  private readonly species = inject(SpeciesNamesService);
  /** One emoji per player turn of the current daily run (for sharing). */
  private dailyMarks: string[] = [];
  /** The daily being fought: a run past midnight keeps its day, and only its first fight counts. */
  private dailyRun: { key: string; seed: number | string; counts: boolean } | null = null;

  /** `?daily=1` (e.g. from the command palette) jumps straight into the daily. */
  readonly dailyParam = input<string | undefined>(undefined, { alias: 'daily' });
  /** `?pokemon=<name>` pre-fills the player's fighter. */
  readonly pokemonParam = input<string | undefined>(undefined, { alias: 'pokemon' });
  /** 'daily' battles are seeded from the date and feed the streak record. */
  protected readonly mode = signal<'free' | 'daily'>('free');
  protected readonly abilityName = abilityName;
  protected readonly itemName = itemName;

  protected readonly phase = signal<Phase>('setup');
  protected readonly error = signal<string | null>(null);

  protected readonly playerInput = signal('');
  private readonly names = this.pokedex.names;
  /**
   * The name field's autocomplete: slugs, or German names in the German UI (alternate forms
   * stay slugs — their title-cased form name could not be resolved again).
   */
  protected readonly suggestions = computed(() => {
    const names = this.names();
    if (!this.i18n.isGerman()) return names;
    return names.map((slug) => {
      const shown = this.species.name(slug);
      return shown !== titleCase(slug) || !slug.includes('-') ? shown : slug;
    });
  });
  /** What `?pokemon=` last wrote into the name field. */
  private prefill: { wanted: string; shown: string } | null = null;

  /* Template-facing aliases onto the shared presenter signals. */
  protected readonly player = this.playerActive;
  protected readonly opponent = this.foeActive;
  protected readonly playerHp = this.pHp;
  protected readonly playerMaxHp = this.pMax;
  protected readonly oppHp = this.fHp;
  protected readonly oppMaxHp = this.fMax;
  protected readonly playerStatus = this.pStatus;
  protected readonly oppStatus = this.fStatus;
  protected readonly playerStages = this.pStages;
  protected readonly oppStages = this.fStages;

  protected readonly engineWeather = this.engWeather;
  protected readonly engineTerrain = this.engTerrain;
  protected readonly weatherTurns = this.wTurns;
  protected readonly terrainTurns = this.tTurns;

  protected readonly winner = signal<SideIndex | null>(null);
  /** The 1-v-1 loser stays down — no bench sends in a replacement. */
  protected override clearFaintAfterBeat = false;
  /** "Turn N" dividers keep the log readable. */
  protected override showTurnSeparators = true;
  protected override scaleVisualTimers = true;

  /** Cosmetic backdrop: engine weather if set, else a type-evoked ambiance. */
  protected readonly weather = computed<Ambience>(() => {
    const w = this.engineWeather();
    if (w !== 'none') return AMBIENCE_FOR_ENGINE[w];
    return this.ambientWeather();
  });
  protected readonly weatherInfo = computed(() => AMBIENCE_INFO[this.weather()]);
  private readonly ambientWeather = signal<Ambience>('clear');

  protected readonly playerHpPct = this.pHpPct;
  protected readonly oppHpPct = this.fHpPct;
  protected readonly playerMoves = computed(() => this.player()?.moves ?? []);
  /** Bumped after every engine mutation so the move lock state refreshes. */
  private readonly version = signal(0);
  /** Moves the player cannot pick right now: out of PP, or locked by Choice / Encore / a charge. */
  protected readonly blockedMoves = computed<boolean[]>(() => {
    this.version();
    const battle = this.battle;
    const moves = this.playerMoves();
    if (!battle) return moves.map(() => false);
    const forced = battle.forcedMove(0);
    return moves.map((_, i) => {
      const pp = battle.player.pp[i];
      const empty = pp !== undefined && Number.isFinite(pp) && pp <= 0;
      return empty || (forced !== null && forced !== i);
    });
  });
  /** Remaining PP per move (null for moves that do not track PP). */
  protected readonly movePp = computed<(number | null)[]>(() => {
    this.version();
    const battle = this.battle;
    return this.playerMoves().map((_, i) => {
      const pp = battle?.player.pp[i];
      return pp !== undefined && Number.isFinite(pp) ? pp : null;
    });
  });
  /** Every move is out of PP: only Struggle is left. */
  protected readonly struggling = computed(() => {
    this.version();
    return this.battle?.mustStruggle(0) ?? false;
  });
  protected readonly outcomeWon = computed(() => this.winner() === 0);
  /** The last turn's lines for the live region (the verdict is announced after them). */
  protected readonly spokenLines = computed(() =>
    this.turnReport().filter(
      (l) => l.text !== 'You won the battle!' && l.text !== 'You were defeated…',
    ),
  );
  /** The outcome, read out by a polite live region once the battle ends. */
  protected readonly resultAnnouncement = computed(() => {
    if (this.phase() !== 'done') return '';
    return this.outcomeWon() ? 'Victory!' : 'Defeat';
  });

  protected readonly playerStageChips = this.pStageChips;
  protected readonly oppStageChips = this.fStageChips;
  protected readonly playerAbility = computed(() => abilityName(this.player()?.ability));
  protected readonly oppAbility = computed(() => abilityName(this.opponent()?.ability));

  protected readonly fx = viewChild(BattleFxComponent);
  private readonly logEl = viewChild<ElementRef<HTMLElement>>('logLines');
  private battle: Battle | null = null;
  private recorder: HighlightRecorder | null = null;
  /** The best move of a won fight, shown under the result. */
  protected readonly moment = signal<ScoredMoment | null>(null);
  /** Set for a daily fight: the shared moment then names nothing of the matchup. */
  protected readonly dailyKey = computed(() =>
    this.mode() === 'daily' && this.moment() ? (this.dailyRun?.key ?? null) : null,
  );

  constructor() {
    super();
    void this.pokedex.ensureLoaded();
    // Leaving mid-fight frees the daily attempt for other tabs.
    inject(DestroyRef).onDestroy(() => this.daily.leave());
    // Keep the battle log pinned to the newest line as it streams in.
    effect(() => {
      this.log();
      const el = this.logEl()?.nativeElement;
      if (el) queueMicrotask(() => (el.scrollTop = el.scrollHeight));
    });
    // Deep link (?daily=1): start today's challenge as soon as we land — also
    // when the palette navigates here while a finished battle is on screen.
    let autoStarted = false;
    effect(() => {
      const idle = this.phase() === 'setup' || this.phase() === 'done';
      if (this.dailyParam() === '1' && !autoStarted && idle) {
        autoStarted = true;
        void this.startDaily();
      }
    });
    // Deep link (?pokemon=charizard, the detail page's "Battle" button): pre-fill the fighter.
    effect(() => {
      const wanted = this.pokemonParam()?.trim().toLowerCase();
      if (!wanted || !/^[a-z0-9-]{1,40}$/.test(wanted)) return;
      // German UI: show the German name, as long as it resolves back to the same Pokémon.
      const german = this.i18n.isGerman() ? this.species.name(wanted) : null;
      const shown = german && this.species.slugFor(german) === wanted ? german : wanted;
      untracked(() => {
        const last = this.prefill;
        if (last?.wanted === wanted && this.playerInput() !== last.shown) return;
        this.prefill = { wanted, shown };
        this.playerInput.set(shown);
      });
    });
  }

  protected setPlayerInput(event: Event): void {
    this.playerInput.set((event.target as HTMLInputElement).value);
  }

  protected async start(): Promise<void> {
    const typed = this.playerInput().trim();
    this.mode.set('free');
    this.phase.set('loading');
    this.error.set(null);
    try {
      if (typed && this.i18n.isGerman()) await this.species.load();
      const wanted = this.species.slugFor(typed) ?? typed.toLowerCase();
      const playerId = wanted || this.svc.randomId();
      const player = await this.svc.buildBattler(playerId);
      const opponent = await this.svc.buildBattler(this.svc.randomId(player.id));
      this.beginBattle(player, opponent);
    } catch {
      this.error.set('Could not load that Pokémon. Try another name or number.');
      this.phase.set('setup');
    }
  }

  protected async surpriseMe(): Promise<void> {
    this.playerInput.set('');
    await this.start();
  }

  /** Today's seeded matchup — identical for every trainer, streak on the line. */
  protected async startDaily(): Promise<void> {
    this.mode.set('daily');
    this.phase.set('loading');
    this.error.set(null);
    try {
      const key = this.daily.today;
      const m = this.daily.matchup;
      const [player, opponent] = await Promise.all([
        this.svc.buildBattler(m.playerId, m.level),
        this.svc.buildBattler(m.opponentId, m.level),
      ]);
      // The attempt counts from here — neither a failed download nor leaving during it
      // spends the day's try.
      if (this.isDisposed) return;
      this.dailyRun = { key, seed: m.seed, counts: true };
      void this.daily.begin();
      this.beginBattle(player, opponent, m.seed);
    } catch {
      this.error.set('Could not load today’s challengers. Check your connection and retry.');
      this.mode.set('free');
      this.phase.set('setup');
    }
  }

  private beginBattle(
    player: Battler,
    opponent: Battler,
    seed: number | string = Date.now(),
  ): void {
    this.dailyMarks = [];
    this.battle = new Battle(player, opponent, seed, undefined, 'strong');
    this.player.set(player);
    this.opponent.set(opponent);
    this.playerMaxHp.set(this.battle.player.maxHp);
    this.oppMaxHp.set(this.battle.opponent.maxHp);
    this.playerHp.set(this.battle.player.maxHp);
    this.oppHp.set(this.battle.opponent.maxHp);
    this.applyBattleState(this.battle.player, this.battle.opponent, this.battle.state.field);
    this.version.update((v) => v + 1);
    this.winner.set(null);
    this.moment.set(null);
    this.recorder = new HighlightRecorder(
      [toFighterState(this.battle.player), toFighterState(this.battle.opponent)],
      [1, 1],
    );

    const rng = new SeededRng(`${player.id}-${opponent.id}`);
    this.ambientWeather.set(pickWeather(player.types, opponent.types, (items) => rng.pick(items)));
    const info = AMBIENCE_INFO[this.weather()];
    this.log.set([
      { text: `A wild ${titleCase(opponent.name)} appeared!` },
      { text: `Go, ${titleCase(player.name)}!` },
      ...(this.weather() === 'clear' ? [] : [{ text: `${info.label}!` }]),
    ]);
    this.faintSide.set(null);
    this.floats.set([]);
    this.pulseEnter(0);
    this.pulseEnter(1);
    this.phase.set('fighting');
  }

  /** Number keys 1–4 fire the matching move while fighting; Space / Enter skip a playing turn. */
  @HostListener('document:keydown', ['$event'])
  protected onKeydown(event: KeyboardEvent): void {
    if (this.phase() !== 'fighting') return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (this.busy()) {
      this.skipKey(event);
      return;
    }
    const n = this.digitKey(event, this.playerMoves().length);
    if (n !== null && !this.blockedMoves()[n - 1]) {
      event.preventDefault();
      void this.useMove(n - 1);
    }
  }

  protected async useMove(index: number): Promise<void> {
    if (!this.battle || this.busy() || this.phase() !== 'fighting') return;
    this.busy.set(true);
    const events = this.battle.takeTurn(index);
    if (this.battle.state.finished) this.writeDiary(this.battle);
    // One against one: nobody ever enters mid-fight.
    this.recorder?.record(events, () => undefined);
    if (this.mode() === 'daily') this.dailyMarks.push(turnEmoji(events));
    await this.playEvents(events);
    this.syncState();
    this.busy.set(false);
    if (this.battle.state.finished) {
      this.winner.set(this.battle.state.winner);
      if (this.battle.state.winner === 0) this.moment.set(this.recorder?.best(0) ?? null);
      this.phase.set('done');
      // First daily attempt of the day feeds the streak; retries are for fun.
      if (this.mode() === 'daily' && this.dailyRun?.counts)
        this.daily.report(this.battle.state.winner === 0);
    }
  }

  /**
   * Count the decided battle, before its last turn has played: leaving now keeps it. The daily
   * battle replays the same luck, so only the first one of its day that is fought to the end
   * counts. The diary itself is asked: the daily record also books an attempt that was left.
   */
  private writeDiary(battle: Battle): void {
    const daily = this.mode() === 'daily' ? this.dailyRun : null;
    if (daily && (!daily.counts || isRecorded('daily', daily.key))) return;
    recordProgress(
      battleReport({
        mode: daily ? 'daily' : 'quick',
        won: battle.state.winner === 0,
        turns: battle.state.turn,
        used: [battle.player.battler],
        foes: [battle.opponent.battler],
      }),
      daily?.key,
    );
  }

  /** Copy (or natively share) the Wordle-style result of a daily run. */
  protected async shareDaily(): Promise<void> {
    const text = buildShareText(
      {
        key: this.dailyRun?.key ?? this.daily.today,
        won: this.outcomeWon(),
        turns: this.battle?.state.turn ?? this.dailyMarks.length,
        streak: this.daily.streak(),
        marks: this.dailyMarks,
      },
      {
        t: (key, params) => this.i18n.t(key, params),
        plural: (count, one, other) => this.i18n.plural(count, one, other),
        date: (key) => (this.i18n.isGerman() ? this.format.date(key) : key),
      },
    );
    // The shared helper: a cancelled share sheet stays a cancel, a blocked one falls back to copy.
    const outcome = await shareOrCopy({ text });
    if (outcome === 'copied') {
      this.toasts.show({
        title: 'Result copied to clipboard',
        text: 'Paste it anywhere to challenge a friend.',
        icon: 'copy',
        kind: 'info',
      });
    } else if (outcome === 'failed') {
      this.toasts.show({
        title: 'Could not copy the result',
        icon: 'triangle-alert',
        kind: 'info',
      });
    }
  }

  protected rematch(): void {
    const player = this.player();
    const opponent = this.opponent();
    if (!player || !opponent) return;
    // A daily rematch replays the exact same seeded battle.
    const daily = this.mode() === 'daily' ? this.dailyRun : null;
    if (daily) daily.counts = false;
    this.beginBattle(player, opponent, daily?.seed ?? Date.now());
  }

  protected newBattle(): void {
    this.mode.set('free');
    this.battle = null;
    this.player.set(null);
    this.opponent.set(null);
    this.log.set([]);
    this.winner.set(null);
    this.phase.set('setup');
  }

  /* --------------------------------------------------- event presentation */

  /** 1-v-1 has no switches — nothing to resync mid-stream. */
  protected syncSide(): void {}

  protected override onEnd(winner: SideIndex): void {
    this.append(
      winner === 0 ? 'You won the battle!' : 'You were defeated…',
      winner === 0 ? 'win' : 'faint',
    );
  }

  /** Pull authoritative status/stages/field state from the engine after a turn. */
  private syncState(): void {
    if (!this.battle) return;
    const p = this.battle.player;
    const o = this.battle.opponent;
    this.applyBattleState(p, o, this.battle.state.field);
    this.version.update((v) => v + 1);
  }
}
