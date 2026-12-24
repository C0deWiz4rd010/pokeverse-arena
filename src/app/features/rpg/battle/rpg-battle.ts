import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RpgService, type EvoEntry } from '../rpg.service';
import { HeavyAssetPolicy } from '../../../core/update/heavy-assets';
import { loadPp, restoreSide, snapshotSide, writeBackSides } from '../../../game/rpg/battle-checkpoint';
import { BattleService } from '../../battle/battle.service';
import { PokeApiClient } from '../../../core/api/pokeapi.client';
import { CryService } from '../../../core/audio/cry.service';
import { recordProgress } from '../../../core/progress/record';
import { SaveService } from '../../../core/storage/save.service';
import {
  TeamBattle,
  abilityName,
  pickTeraType,
  type Battler,
  type BattleMove,
  type SideIndex,
  type TeamAction,
  type BattleEvent,
} from '../../../game/engine';
import { TypeBadgeComponent } from '../../../core/ui/type-badge/type-badge';
import { StatusBadgeComponent } from '../../../core/ui/status-badge/status-badge';
import { MoveButtonComponent } from '../../../core/ui/move-button/move-button';
import { BattleFxComponent } from '../../battle/pixi/battle-fx';
import { BattlePresenterBase, type PresenterTimes } from '../../battle/battle-presenter';
import type { Impact } from '../../../game/battle/impact';
import { animatedSprite, officialArtwork } from '../../../core/api/pokeapi-endpoints';
import { titleCase } from '../../../core/ui/format';
import { applyXp, shareXp, xpProgress, xpSegments, xpYield, type XpSegment } from '../../../game/rpg/xp';
import { battleReport } from '../../../game/progress/events';
import { readJournal } from '../../../game/progress/store';
import { hasBattled, type LessonView } from '../../../game/rpg/tutorial';
import { firstAlive, makePartyMon } from '../../../game/rpg/party';
import { rollCatch, type CatchRoll, type RpgBallId } from '../../../game/rpg/catch';
import { comboXpMultiplier } from '../../../game/rpg/combo';
import { mealOf, mealStats } from '../../../game/rpg/cooking';
import { isDepths } from '../../../game/rpg/depths/ids';
import { depthsTeam } from '../../../game/rpg/depths/run';
import { battleFriendship, friendXp } from '../../../game/rpg/happiness';
import { catchBonus, xpBonus } from '../../../game/rpg/boons';
import { ITEMS, curesStatus, isBall } from '../../../game/rpg/items-catalog';
import { ballBonus } from '../../../game/rpg/balls';
import { timeBand } from '../../../game/rpg/time';
import { backdropFor } from '../../../game/rpg/backdrops';
import { isCast } from '../../../game/rpg/cast';
import { getMap } from '../../../game/rpg/maps';
import { IndividualService } from '../state/individual.service';
import { TeamBallsComponent, type BallState } from './team-balls';
import { BattleLesson } from './battle-lesson';
import { BattleBackdropComponent } from './battle-backdrop';
import { FaceComponent } from '../ui/face';
import { MusicService } from '../../../core/audio/music.service';
import { StateChipsComponent } from '../../battle/state-chips';
import { SPRITE_BASE } from '../../../core/api/pokeapi-endpoints';
import type { ItemId, PartyMon, PendingMove, WeatherKind } from '../../../game/rpg/rpg-types';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { INPUT_HUB, type InputPress } from '../../../core/input/input-hub';
import { tr, trNum, type I18nText } from '../../../core/i18n/i18n-params';
import { MoveNamePipe, SpeciesNamePipe, SpeciesNamesService } from '../../../core/api/species-names';

interface MoveSlot { readonly move: BattleMove; readonly pp: number; readonly maxPp: number | null; }
interface BagSlot { readonly id: ItemId; readonly name: string; readonly count: number; readonly ball: boolean; }
type Menu = LessonView['menu'];

/** A party member's name inside a sentence: the nickname as typed, else the translatable species. */
const monLabel = (m: { readonly nickname?: string; readonly species: string }): string | I18nText =>
  m.nickname ? titleCase(m.nickname) : tr(titleCase(m.species));

const fellLine = (f: { readonly nickname?: string; readonly species: string; readonly level: number }): I18nText =>
  tr('💀 {0} (Lv{1}) fell in battle… gone forever.', [monLabel(f), f.level]);

const REDUCED =
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where the thrown ball is in its little story. */
interface BallAnim {
  readonly kind: RpgBallId;
  readonly stage: 'throw' | 'absorb' | 'wobble' | 'click' | 'break';
  /** Counts the wobbles, so each one restarts the animation. */
  readonly n: number;
}

interface CaughtCard {
  readonly uid: string;
  readonly dexId: number;
  readonly species: string;
  readonly level: number;
  readonly types: readonly string[];
  readonly sprite: string;
  readonly first: boolean;
  readonly boxed: boolean;
  /** Shown only now: a wild Pokémon's nature is unknown until it is yours. */
  readonly nature: string;
}

interface StatGain {
  readonly label: string;
  readonly value: number;
}

/** One party member's XP bar on the result screen. */
interface XpCard {
  readonly uid: string;
  readonly name: string;
  readonly sprite: string;
  readonly gain: number;
  readonly level: number;
  readonly pct: number;
  /** The bar is filling (no transition while it jumps back to empty). */
  readonly moving: boolean;
  readonly levelUp: boolean;
  readonly stats: readonly StatGain[];
}

/** What a card animates through: the bar stretches and each level's stat gains. */
interface XpPlan {
  readonly segments: readonly XpSegment[];
  readonly stats: readonly (readonly StatGain[])[];
}

const STAT_LABELS = [
  ['hp', 'HP'],
  ['attack', 'Atk'],
  ['defense', 'Def'],
  ['special-attack', 'SpA'],
  ['special-defense', 'SpD'],
  ['speed', 'Spe'],
] as const;

/** The map's weather names, in the engine's words. */
const engineWeather = (w: WeatherKind) => (w === 'sandstorm' ? 'sand' : w);

const spriteOf = (dexId: number, shiny = false): string =>
  `${SPRITE_BASE}/pokemon/${shiny ? 'shiny/' : ''}${dexId}.png`;

function addedLine(where: 'party' | 'box', shiny: boolean, name: I18nText): I18nText {
  if (where === 'party') {
    return shiny ? tr('✨ Shiny {0} was added to your team!', [name]) : tr('{0} was added to your team!', [name]);
  }
  return shiny
    ? tr('✨ Shiny {0} was added to your storage box!', [name])
    : tr('{0} was added to your storage box!', [name]);
}

/**
 * Classic RPG wild battle on the party-aware {@link TeamBattle} engine. Adds the
 * retro command menu (Fight / Pokémon / Run), distributes XP & level-ups, writes
 * HP back to the persisted party, and handles whiteouts. Catch/Bag arrive in P3.
 */
@Component({
  selector: 'pv-rpg-battle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    SpeciesNamePipe,
    MoveNamePipe,
    TypeBadgeComponent,
    StatusBadgeComponent,
    MoveButtonComponent,
    BattleFxComponent,
    BattleBackdropComponent,
    FaceComponent,
    StateChipsComponent,
    TeamBallsComponent,
  ],
  templateUrl: './rpg-battle.html',
  styleUrl: './rpg-battle.scss',
})
export class RpgBattleComponent extends BattlePresenterBase {
  protected readonly svc = inject(RpgService);
  private readonly battleSvc = inject(BattleService);
  private readonly api = inject(PokeApiClient);
  private readonly cry = inject(CryService);
  private readonly assets = inject(HeavyAssetPolicy);
  private readonly names = inject(SpeciesNamesService);
  private readonly music = inject(MusicService);
  private readonly individuals = inject(IndividualService);
  private readonly save = inject(SaveService);
  /** The first frame is drawable: the shell may now cover the map. */
  readonly shown = output<void>();
  protected readonly abilityName = abilityName;

  protected readonly loading = signal(true);
  protected readonly menu = signal<Menu>('main');
  protected readonly done = signal(false);
  /** The result is fully booked (XP, level-ups, evolutions): Continue may appear. */
  protected readonly ready = signal(false);
  /** Which sides' active Pokémon has fainted and not been replaced (sprite stays gone). */
  protected readonly down = signal<readonly [boolean, boolean]>([false, false]);
  protected readonly forcedSwitch = signal(false);

  protected readonly foeLevel = signal(1);
  /** Stored untranslated, so a language switch re-renders them. */
  protected readonly resultLines = signal<I18nText[]>([]);
  protected readonly playerWon = signal(false);

  /** Classic RPG pacing — a touch snappier than the arena match. */
  protected override readonly times: PresenterTimes = {
    switch: 420, move: 460, miss: 360, damage: 440, heal: 300, note: 280, stage: 280, faint: 640, end: 0,
  };

  private readonly version = signal(0);
  private tb: TeamBattle | null = null;
  private foeCatchRate = 120;
  /** Turns played before this view was built (a resumed battle). */
  private turnsBefore = 0;
  /** The Ether waiting for a move. */
  private pendingEther: ItemId | null = null;
  private xpReward = 0;
  private trainerReward = 0;
  private trainerFlag: string | undefined;
  private trainerDefeat = '';
  private trainerBadge: string | undefined;
  private trainerEnding: string | undefined;
  private started = false;
  private pendingEvos: EvoEntry[] = [];
  /** Wild battles allow catching/running; trainer battles won't. */
  protected readonly isWild = signal(true);
  protected readonly trainerName = signal<string | null>(null);
  /** Character key of the trainer across the field (null: wild, or no portrait). */
  protected readonly trainerFace = signal<string | null>(null);
  protected readonly trainerIntro = signal('');
  /** What the beaten trainer says, next to their portrait on the result screen. */
  protected readonly trainerSays = signal<I18nText | null>(null);
  protected readonly vsShown = signal(false);
  private vsTimer: ReturnType<typeof setTimeout> | null = null;

  /* juice: all of it is decoration, hidden from screen readers */
  protected readonly callout = signal<{ readonly text: string; readonly tone: 'crit' | 'super'; readonly id: number } | null>(null);
  protected readonly arrow = signal<{ readonly side: SideIndex; readonly up: boolean; readonly id: number } | null>(null);
  protected readonly ball = signal<BallAnim | null>(null);
  protected readonly caughtCard = signal<CaughtCard | null>(null);
  protected readonly nickname = signal('');
  protected readonly xpCards = signal<XpCard[]>([]);
  /** How many of the result lines the XP cards already show. */
  protected readonly xpLineCount = signal(0);
  private skipRest = false;
  private seq = 0;
  /** Picking a fainted member to revive (Bag → Revive → Pokémon list). */
  protected readonly reviveMode = signal(false);
  private pendingRevive: ItemId | null = null;
  /** Party indices that actually saw the field (earn full XP; bench needs EXP Share). */
  private readonly participants = new Set<number>();
  /** Indices of the opponents that were on the field, for the diary. */
  private readonly foesOut = new Set<number>();

  protected readonly fx = viewChild(BattleFxComponent);
  /** The hour the fight started in; the light doesn't change mid-battle. */
  private readonly hour = new Date().getHours() + new Date().getMinutes() / 60;
  protected readonly scene = computed(() => backdropFor(this.svc.map(), this.hour, !!this.svc.battleSetup()?.fishing));
  protected readonly playerLook = computed(() => this.svc.look());
  protected readonly playerName = computed(() => this.svc.game()?.name ?? '');
  protected readonly mineBalls = computed<BallState[]>(() => this.balls(0));
  protected readonly foeBalls = computed<BallState[]>(() => this.balls(1));
  private balls(side: SideIndex): BallState[] {
    this.version();
    this.pHp();
    this.fHp();
    return (this.tb?.state.parties[side] ?? []).map((s) =>
      s.currentHp <= 0 ? 'out' : s.status !== 'none' ? 'ill' : 'ok',
    );
  }
  protected readonly foeAnim = computed(() =>
    this.fieldSprite(this.foeActive(), !!this.svc.battleSetup()?.shiny),
  );
  protected readonly playerAnim = computed(() => {
    this.version();
    const lead = this.tb?.state.active[0] ?? 0;
    return this.fieldSprite(this.playerActive(), !!this.svc.party()[lead]?.shiny);
  });

  /** The animated GIF, or the battler's still sprite where heavy assets are off. */
  private fieldSprite(b: Battler | null, shiny: boolean): string {
    if (!b) return '';
    return this.assets.animatedSprites() ? animatedSprite(b.id, shiny) : (b.sprite ?? '');
  }

  /** Every move is out of PP (or barred): only Struggle is left. */
  protected readonly struggling = computed(() => {
    this.version();
    return this.tb?.mustStruggle(0) ?? false;
  });

  protected readonly playerAbility = computed(() => abilityName(this.playerActive()?.ability));

  protected readonly moveSlots = computed<MoveSlot[]>(() => {
    this.version();
    const side = this.tb?.active(0);
    if (!side) return [];
    return side.battler.moves.map((move, i) => ({
      move,
      pp: Number.isFinite(side.pp[i]) ? side.pp[i]! : Infinity,
      maxPp: move.pp ?? null,
    }));
  });
  protected readonly bagSlots = computed<BagSlot[]>(() => {
    const bag = this.svc.bag();
    return (Object.keys(bag) as ItemId[])
      .filter((id) => (bag[id] ?? 0) > 0 && ITEMS[id]?.usableInBattle)
      .map((id) => ({ id, name: ITEMS[id].name, count: bag[id] ?? 0, ball: isBall(id) }));
  });

  /** Hints for the first battle; they stand in for the log while the player chooses. */
  protected readonly lesson = new BattleLesson(this.save, () => this.lessonView());
  private lessonView(): LessonView | null {
    this.version();
    const tb = this.tb;
    if (!tb || this.loading() || this.busy() || this.done() || this.vsShown()) return null;
    const bag = this.bagSlots();
    return {
      menu: this.menu(),
      turns: this.turnsBefore + tb.state.turn,
      wild: this.isWild(),
      forced: this.forcedSwitch(),
      hpPct: this.pHpPct(),
      foeHpPct: this.fHpPct(),
      hasPotion: bag.some((it) => ITEMS[it.id].heal !== undefined),
      hasBall: bag.some((it) => it.ball),
      canCatch: !this.svc.nuzlocke() || this.svc.nuzCatchAllowed(),
    };
  }

  /** Anyone who fought on this device before, in any slot, knows how it goes. */
  private hasFoughtBefore(): boolean {
    const game = this.svc.game();
    return (
      (!!game && hasBattled(game)) ||
      this.svc.slots().some((s) => !s.empty && s.battled && s.slot !== this.svc.slot()) ||
      (readJournal(this.save).modes.adventure?.n ?? 0) > 0
    );
  }

  protected readonly switchList = computed(() => {
    this.version();
    const tb = this.tb;
    if (!tb) return [];
    return tb.state.parties[0].map((s, i) => ({
      name: this.names.name(s.battler.name),
      hp: s.currentHp,
      maxHp: s.maxHp,
      active: i === tb.state.active[0],
      fainted: s.currentHp <= 0,
      index: i,
    }));
  });

  /** The command area on screen (commands, moves, bag, party or result). */
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly logEl = viewChild<ElementRef<HTMLElement>>('logLines');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    super();
    inject(DestroyRef).onDestroy(() => {
      if (this.vsTimer) clearTimeout(this.vsTimer);
    });
    inject(DestroyRef).onDestroy(inject(INPUT_HUB).push({ level: 'battle', press: (p) => this.onPress(p) }));
    effect(() => {
      const setup = this.svc.battleSetup();
      if (this.started || !setup) return;
      this.started = true;
      void this.begin();
    });
    // Classic cursor behaviour: the first choice of whatever menu is up takes focus
    // (FIGHT on the command menu), so keyboard and AT users never fall out of the battle.
    effect(() => {
      const panel = this.panel()?.nativeElement;
      this.reviveMode();
      this.forcedSwitch();
      this.ready();
      this.vsShown();
      this.lesson.hint(); // "Skip help" goes away with its hint
      if (!panel || this.loading() || this.busy() || this.vsShown()) return;
      queueMicrotask(() => {
        const at = document.activeElement;
        if (at && at !== document.body && !this.host.contains(at)) return;
        panel.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus();
      });
    });
    // Keep the battle log pinned to the newest line.
    effect(() => {
      this.log();
      const el = this.logEl()?.nativeElement;
      if (el) queueMicrotask(() => (el.scrollTop = el.scrollHeight));
    });
  }

  /* --------------------------------------------------- presenter hooks */

  /** Track participants for XP and play the incomer's cry. */
  protected override onSwitched(side: SideIndex): void {
    if (side === 0) this.participants.add(this.tb!.state.active[0]);
    this.setDown(side, false);
    this.cry.play(this.tb!.active(side).battler.id, 0.3);
  }

  protected override onFainted(side: SideIndex): void {
    this.setDown(side, true);
    this.cry.play(this.tb!.active(side).battler.id, 0.25);
  }

  private setDown(side: SideIndex, value: boolean): void {
    this.down.update((d) => (side === 0 ? [value, d[1]] : [d[0], value]));
  }

  /** A crit or super-effective hit is called out over the field. */
  protected override onImpact(_side: SideIndex, impact: Impact): void {
    if (!impact.crit && impact.effect !== 'super') return;
    const id = ++this.seq;
    const tone = impact.crit ? 'crit' : 'super';
    this.callout.set({ text: tone === 'crit' ? 'A critical hit!' : "It's super effective!", tone, id });
    this.later(() => this.callout.update((c) => (c?.id === id ? null : c)), 900);
  }

  /** Stat changes get arrows over the Pokémon, so a turn is played in pieces around them. */
  protected override async playEvents(events: BattleEvent[]): Promise<void> {
    this.skipRest = false;
    let from = 0;
    for (let i = 1; i <= events.length; i++) {
      const next = events[i];
      if (next && next.kind !== 'stage-change') continue;
      const piece = events.slice(from, i);
      from = i;
      const first = piece[0];
      // every piece ends a skip, a skipped turn stays skipped
      if (this.skipRest) this.skipping.set(true);
      else if (first?.kind === 'stage-change') this.showArrow(first.side, first.delta > 0);
      await super.playEvents(piece);
      if (this.isDisposed) return;
    }
  }

  private showArrow(side: SideIndex, up: boolean): void {
    const id = ++this.seq;
    this.arrow.set({ side, up, id });
    this.later(() => this.arrow.update((a) => (a?.id === id ? null : a)), 900);
  }

  /** Fast-forward whatever is playing: the turn, the ball, the XP bars. */
  protected fastForward(): void {
    if (!this.busy()) return;
    this.skipRest = true;
    this.skipTurn();
    this.callout.set(null);
    this.arrow.set(null);
  }

  protected syncSide(side: SideIndex): void {
    const s = this.tb?.active(side);
    if (!s) return;
    if (side === 0) {
      this.playerActive.set(s.battler);
      this.pMax.set(s.maxHp);
      this.pHp.set(s.currentHp);
      this.pStatus.set(s.status);
    } else {
      this.foeActive.set(s.battler);
      this.fMax.set(s.maxHp);
      this.fHp.set(s.currentHp);
      this.fStatus.set(s.status);
    }
    this.version.update((v) => v + 1);
  }

  /** Escape / X goes back a menu; number keys pick a move. */
  private onPress({ action, key, repeat }: InputPress): boolean {
    if (this.loading()) return false;
    const advance = action === 'confirm' || action === 'cancel';
    if (this.vsShown()) {
      if (advance && !repeat) this.endIntro();
      return advance;
    }
    if (this.busy()) {
      if (advance && !repeat) this.fastForward();
      return advance;
    }
    if (this.done()) return false;
    const menu = this.menu();
    if (action === 'cancel' && menu !== 'main') {
      this.backToMain();
      return true;
    }
    if (menu !== 'fight') return false;
    const n = Number(key);
    const usable = this.struggling() ? n === 1 : (this.moveSlots()[n - 1]?.pp ?? 0) > 0;
    if (!usable) return false;
    if (!repeat) void this.useMove(n - 1);
    return true;
  }

  /* ------------------------------------------------------------- setup */

  /** The versus screen: both sides, their teams and the challenge. A tap moves on. */
  private showIntro(setup: { readonly portrait?: string; readonly winFlag?: string }): void {
    const rematch = !!setup.winFlag && this.svc.hasFlag(setup.winFlag);
    const def = getMap(this.svc.game()?.map ?? '')?.npcs.find((n) => n.trainer?.flag === setup.winFlag)?.trainer;
    this.trainerIntro.set(rematch ? 'Show me how much stronger you have become!' : (def?.intro ?? ''));
    this.vsShown.set(true);
    this.vsTimer = setTimeout(() => this.endIntro(), REDUCED ? 2400 : 3600);
  }

  /** Both sides walk on stage. */
  private enterField(): void {
    this.pulseEnter(0);
    this.pulseEnter(1);
    this.cry.play(this.tb!.active(1).battler.id, 0.4);
  }

  protected endIntro(): void {
    if (this.vsTimer) clearTimeout(this.vsTimer);
    this.vsTimer = null;
    if (!this.vsShown()) return;
    this.vsShown.set(false);
    this.enterField();
  }

  private async begin(): Promise<void> {
    const setup = this.svc.battleSetup();
    const party = this.svc.party();
    const saved = this.svc.game()?.battle;
    // No checkpoint means this fight was already settled (left on the result screen).
    if (!setup || !party.length || !saved) {
      this.svc.endBattle();
      this.svc.settleWipe();
      return;
    }
    const resumed = saved.foe.length > 0;
    this.lesson.begin(() => this.hasFoughtBefore());
    try {
      const isTrainer = setup.kind === 'trainer';
      this.isWild.set(!isTrainer);

      let foeTeam: Battler[];
      if (isTrainer && setup.team?.length) {
        foeTeam = await Promise.all(setup.team.map((t) => this.battleSvc.buildBattler(t.species, t.level, { levelMoves: true })));
        this.trainerName.set(setup.trainerName ?? 'Trainer');
        this.trainerFace.set(isCast(setup.portrait) ? setup.portrait : null);
        this.trainerReward = setup.reward ?? 0;
        this.trainerFlag = setup.winFlag;
        this.trainerDefeat = setup.defeatText ?? '';
        this.trainerBadge = setup.badge;
        this.trainerEnding = setup.ending;
        this.xpReward = setup.team.reduce((s, t) => s + xpYield(64, t.level), 0);
        this.foeLevel.set(setup.team[0]!.level);
      } else {
        const dto = await this.api.pokemon(setup.foeSpecies);
        this.foeCatchRate = setup.foeCatchRate;
        let foe = await this.battleSvc.buildBattlerFromDto(dto, setup.foeLevel, { levelMoves: true });
        if (setup.shiny) foe = { ...foe, sprite: officialArtwork(dto.id, true) };
        foeTeam = [foe];
        this.xpReward = xpYield(dto.base_experience ?? 64, setup.foeLevel);
        this.foeLevel.set(setup.foeLevel);
      }
      // Hard Training (Knuckle Badge) + an active same-species catch combo pay bonus XP.
      const combo = this.svc.game()?.combo;
      const comboMult = !isTrainer && combo && setup.foeSpecies === combo.species ? comboXpMultiplier(combo.count) : 1;
      const game = this.svc.game()!;
      this.xpReward = Math.round(this.xpReward * xpBonus(this.svc.badges()) * comboMult * (mealOf(game)?.xp ?? 1));

      foeTeam.forEach((f) => this.svc.markSeen(f.id));

      // A rematch ace brings a Tera type fitting its set; everyone else stays without.
      const elite = isTrainer ? setup.elite : undefined;
      const ace = elite?.teraAce === undefined ? undefined : foeTeam[elite.teraAce];
      if (ace) foeTeam = foeTeam.map((f) => (f === ace ? { ...f, teraType: pickTeraType(f, f.moves) } : f));

      let playerBattlers = await Promise.all(party.map(async (m) => {
        const b = await this.individuals.build(m);
        const fed = { ...b, stats: mealStats(b.stats, game) };
        const own = m.shiny ? { ...fed, sprite: officialArtwork(b.id, true) } : fed;
        return m.heldItem ? { ...own, item: m.heldItem } : own;
      }));
      if (this.isDisposed) return;
      const run = isDepths(game.map) ? game.depths?.run : undefined;
      if (run) playerBattlers = depthsTeam(playerBattlers, run.relics, saved.participants[0] ?? Math.max(0, firstAlive(party)));
      const startHpA = party.map((m) => m.currentHp);

      this.tb = new TeamBattle(playerBattlers, foeTeam, `rpg-${Date.now()}`, {
        aiTier: elite?.ai ?? (isTrainer ? 'strong' : 'basic'),
        ...(elite?.weather ? { field: { weather: engineWeather(elite.weather) } } : {}),
        startHpA,
        startStatusA: party.map((m) => m.status),
        ...(resumed
          ? { startHpB: saved.foe.map((s) => s.hp), startStatusB: saved.foe.map((s) => s.status) }
          : {}),
      });
      this.participants.clear();
      this.foesOut.clear();
      this.tb.state.parties[0].forEach((s, i) => loadPp(s, party[i]!));
      if (resumed) {
        const state = this.tb.state;
        state.parties[0].forEach((s, i) => restoreSide(s, saved.mine[i]));
        state.parties[1].forEach((s, i) => restoreSide(s, saved.foe[i]));
        if (state.parties[0][saved.active]) state.active[0] = saved.active;
        if (state.parties[1][saved.foeActive]) state.active[1] = saved.foeActive;
        saved.participants.forEach((i) => this.participants.add(i));
        // Battles saved before v3.6.7 don't carry the list: whoever is hurt was out.
        const out = saved.foesOut ?? state.parties[1].flatMap((s, i) => (s.currentHp < s.maxHp ? [i] : []));
        out.forEach((i) => this.foesOut.add(i));
        this.turnsBefore = saved.turns ?? 0;
        if (saved.foe.some((s) => s.tera)) state.teraUsed[1] = true;
        this.down.set([this.tb.active(0).currentHp <= 0, this.tb.active(1).currentHp <= 0]);
      } else {
        // Lead with the first non-fainted party member.
        const lead = firstAlive(party);
        if (lead > 0) this.tb.forceSwitch(0, lead);
      }
      this.participants.add(this.tb.state.active[0]);
      this.foesOut.add(this.tb.state.active[1]);

      this.loading.set(false);
      this.syncAll();
      if (isTrainer && !resumed) this.showIntro(setup);
      else this.enterField();
      this.shown.emit();
      if (isTrainer) this.append(`${this.trainerName()} wants to battle!`, 'switch');
      else if (setup.fishing) this.append(`The hooked ${titleCase(this.tb.active(1).battler.name)} attacks!`);
      else this.append(`A wild ${titleCase(this.tb.active(1).battler.name)} appeared!`);
      if (setup.shiny && !isTrainer) this.append('✨ It sparkles — a shiny!', 'win');
      this.append(`Go, ${titleCase(this.tb.active(0).battler.name)}!`);
    } catch {
      if (this.isDisposed) return;
      if (resumed) {
        this.svc.showToast('The battle could not be restored. Try again once you are online.', 5000);
        this.svc.suspendBattle();
      } else {
        this.svc.showToast('The wild Pokémon fled before the battle began.');
        this.svc.endBattle();
      }
      return;
    }
    if (!resumed) return;
    const tb = this.tb!;
    if (saved.foeTurnOwed && tb.survivors(0) > 0 && tb.survivors(1) > 0) {
      this.busy.set(true);
      await this.passTurn();
    } else {
      await this.afterResolve();
    }
  }

  /** Save the fight as it stands, before any of it is animated. */
  private checkpoint(foeTurnOwed = false): void {
    const tb = this.tb;
    const setup = this.svc.battleSetup();
    if (!tb || !setup) return;
    const [mine, foe] = tb.state.parties;
    this.participants.add(tb.state.active[0]);
    this.foesOut.add(tb.state.active[1]);
    this.svc.saveBattle(writeBackSides(this.svc.party(), mine), {
      setup,
      catchAllowed: this.svc.nuzCatchAllowed(),
      active: tb.state.active[0],
      foeActive: tb.state.active[1],
      participants: [...this.participants],
      foesOut: [...this.foesOut],
      turns: this.turnsBefore + tb.state.turn,
      mine: mine.map(snapshotSide),
      foe: foe.map(snapshotSide),
      ...(foeTurnOwed ? { foeTurnOwed } : {}),
    });
  }

  /* ------------------------------------------------------------- actions */

  protected openFight(): void { this.menu.set('fight'); }
  protected openPokemon(): void { this.menu.set('pokemon'); }
  protected openBag(): void {
    this.lesson.advance();
    this.menu.set('bag');
  }
  protected backToMain(): void {
    this.pendingEther = null;
    if (this.reviveMode()) {
      this.reviveMode.set(false);
      this.pendingRevive = null;
    }
    if (!this.forcedSwitch()) this.menu.set('main');
  }

  /** Use a bag item in battle: a ball attempts a catch, others heal/cure the active. */
  protected async useBagItem(id: ItemId): Promise<void> {
    if (this.busy() || this.done()) return;
    if (isBall(id)) {
      await this.throwBall(id as RpgBallId);
      return;
    }
    const tb = this.tb;
    const def = ITEMS[id];
    if (!tb) return;
    const me = tb.active(0);
    if (def.revive) {
      if (!tb.state.parties[0].some((s) => s.currentHp <= 0)) {
        this.svc.showToast('No fainted Pokémon to revive.');
        return;
      }
      this.pendingRevive = id;
      this.reviveMode.set(true);
      this.menu.set('pokemon');
      return;
    }
    if (def.pp !== undefined) {
      if (!me.battler.moves.some((m, i) => me.pp[i]! < (m.pp ?? 0))) {
        this.svc.showToast('It would have no effect.');
        return;
      }
      this.pendingEther = id;
      this.menu.set('pp');
      return;
    }
    if (def.heal !== undefined) {
      if (me.currentHp >= me.maxHp) { this.svc.showToast('HP is already full.'); return; }
      me.currentHp = Math.min(me.maxHp, me.currentHp + (def.heal === Infinity ? me.maxHp : def.heal));
    } else if (def.cure) {
      if (!curesStatus(def.cure, me.status)) {
        this.svc.showToast('It would have no effect.');
        return;
      }
      me.status = 'none';
      me.toxicCounter = 0;
    } else {
      this.svc.showToast('You cannot use that now.');
      return;
    }
    this.svc.consumeItem(id);
    this.checkpoint(true);
    this.menu.set('main');
    this.busy.set(true);
    this.append(`You used a ${def.name}.`);
    this.syncAll();
    await this.wait(420);
    await this.passTurn();
  }

  /** Give PP back to one move of the Pokémon out; costs the turn like other items. */
  protected async restoreMove(index: number): Promise<void> {
    const me = this.tb?.active(0);
    const id = this.pendingEther;
    const amount = id ? ITEMS[id].pp : undefined;
    const max = me?.battler.moves[index]?.pp;
    if (this.busy() || this.done() || !me || !id || amount === undefined || max === undefined) return;
    if (me.pp[index]! >= max || !this.svc.consumeItem(id)) return;
    this.pendingEther = null;
    me.pp[index] = Math.min(max, me.pp[index]! + amount);
    this.checkpoint(true);
    this.menu.set('main');
    this.busy.set(true);
    this.append(`You used a ${ITEMS[id].name}.`);
    this.syncAll();
    await this.wait(420);
    await this.passTurn();
  }

  private async throwBall(ball: RpgBallId): Promise<void> {
    const tb = this.tb;
    if (!tb) return;
    if (!this.isWild()) {
      this.svc.showToast("You can't catch another Trainer's Pokémon!");
      return;
    }
    if (this.svc.nuzlocke() && !this.svc.nuzCatchAllowed()) {
      this.append("Nuzlocke: this route's only catch chance is already spent!", 'faint');
      this.menu.set('main');
      return;
    }
    if (!this.svc.consumeItem(ball)) return;
    // the saved stream: reloading and throwing again gives the same result
    const rng = this.svc.catchRng();
    if (!rng) return;
    this.menu.set('main');
    this.busy.set(true);
    const foe = tb.active(1);
    this.append(`You threw a ${ITEMS[ball].name}!`);
    const hpPct = foe.currentHp / foe.maxHp;
    // Keen Throw (Hive Badge) nudges every ball's odds.
    const special = ballBonus(ball, {
      turn: this.turnsBefore + tb.state.turn + 1,
      night: timeBand() === 'night',
      cave: !!this.svc.map()?.encounter?.everywhere,
      types: foe.battler.types,
    });
    const meal = mealOf(this.svc.game()!)?.catch ?? 1;
    const rate = Math.min(255, this.foeCatchRate * catchBonus(this.svc.badges()) * special * meal);
    const roll = rollCatch(rate, hpPct, foe.status, ball, rng);
    if (!roll.caught) this.checkpoint(true);
    await this.playThrow(ball, roll);
    if (this.isDisposed) return;
    if (roll.caught) {
      this.append(`Gotcha! ${titleCase(foe.battler.name)} was caught!`, 'win');
      this.music.duck(1600);
      this.sfx.play('catch');
      this.buzz('success');
      await this.wait(700);
      this.skipping.set(false);
      await this.finalizeCaught();
    } else {
      this.append(`Oh no! ${titleCase(foe.battler.name)} broke free!`);
      await this.wait(300);
      this.ball.set(null);
      await this.passTurn();
    }
  }

  /** Arc, absorb, the wobbles the roll earned, then the click or the burst. */
  private async playThrow(kind: RpgBallId, roll: CatchRoll): Promise<void> {
    const beat = (ms: number): Promise<void> => this.wait(REDUCED ? Math.round(ms * 0.4) : ms);
    this.ball.set({ kind, stage: 'throw', n: 0 });
    this.sound('whoosh');
    await beat(560);
    this.ball.set({ kind, stage: 'absorb', n: 0 });
    this.sound('down');
    await beat(620);
    for (let n = 1; n <= roll.shakes; n++) {
      this.ball.set({ kind, stage: 'wobble', n });
      this.sound('tap');
      this.buzz('tap');
      // one line that grows with each wobble, not one line per wobble
      const dots = Array<string>(n).fill('…').join(' ');
      if (n === 1) this.append(dots);
      else this.log.update((l) => [...l.slice(0, -1), { text: dots }]);
      await beat(650);
    }
    this.ball.set({ kind, stage: roll.caught ? 'click' : 'break', n: roll.shakes });
    this.sound(roll.caught ? 'select' : 'hit');
    await beat(420);
  }

  private async passTurn(): Promise<void> {
    const tb = this.tb;
    if (!tb || this.isDisposed) return;
    const events = tb.takeTurn({ type: 'pass' }, tb.chooseAction(1));
    this.checkpoint();
    await this.playEvents(events);
    this.syncAll();
    await this.afterResolve();
  }

  protected async useMove(index: number): Promise<void> {
    if (this.busy() || this.done()) return;
    this.lesson.advance();
    this.menu.set('main');
    await this.resolveTurn({ type: 'move', index });
  }

  protected async chooseSwitch(index: number): Promise<void> {
    const tb = this.tb;
    if (!tb || this.busy() || this.done()) return;
    if (this.reviveMode()) {
      await this.reviveTarget(index);
      return;
    }
    if (index === tb.state.active[0] || tb.state.parties[0]![index]!.currentHp <= 0) return;
    this.lesson.advance();
    if (this.forcedSwitch()) {
      this.forcedSwitch.set(false);
      this.busy.set(true);
      const events = tb.forceSwitch(0, index);
      this.checkpoint();
      await this.playEvents(events);
      this.syncAll();
      this.menu.set('main');
      // Entry hazards can KO the newcomer (and end the battle) — let the normal flow handle it.
      await this.afterResolve();
      return;
    }
    this.menu.set('main');
    await this.resolveTurn({ type: 'switch', to: index });
  }

  protected run(): void {
    if (this.busy() || this.done()) return;
    this.append('Got away safely!');
    void this.finalize(false, true);
  }

  /** Revive a fainted bench member mid-battle; costs the turn like other items. */
  private async reviveTarget(index: number): Promise<void> {
    const tb = this.tb;
    const def = this.pendingRevive ? ITEMS[this.pendingRevive] : null;
    const side = tb?.state.parties[0][index];
    if (!tb || !side || !def?.revive || side.currentHp > 0) return;
    if (!this.svc.consumeItem(this.pendingRevive!)) return;
    this.reviveMode.set(false);
    this.pendingRevive = null;
    this.menu.set('main');
    this.busy.set(true);
    side.currentHp = Math.max(1, Math.floor(side.maxHp * def.revive));
    side.status = 'none';
    side.toxicCounter = 0;
    this.checkpoint(true);
    this.append(`${titleCase(side.battler.name)} was revived!`, 'switch');
    this.syncAll();
    await this.wait(420);
    await this.passTurn();
  }

  /* ------------------------------------------------------------- engine */

  private async resolveTurn(action: TeamAction): Promise<void> {
    const tb = this.tb;
    if (!tb) return;
    this.busy.set(true);
    const events = tb.takeTurn(action, tb.chooseAction(1));
    this.checkpoint();
    await this.playEvents(events);
    this.syncAll();
    await this.afterResolve();
  }

  /** Shared post-turn handling: end, foe forced-switch, or player forced-switch. */
  private async afterResolve(): Promise<void> {
    const tb = this.tb;
    // Left mid-turn: the checkpoint has it all, the battle resumes on return.
    if (!tb || this.isDisposed) return;
    // A restored battle may already be decided without the engine knowing it.
    if (tb.state.finished || tb.survivors(0) === 0 || tb.survivors(1) === 0) {
      await this.finalize(tb.state.finished ? tb.state.winner === 0 : tb.survivors(0) > 0, false);
      return;
    }
    if (tb.mustSwitch(1)) {
      await this.wait(350);
      if (this.isDisposed) return;
      const events = tb.autoForceSwitch(1);
      this.checkpoint();
      await this.playEvents(events);
      this.syncAll();
      if (tb.state.finished) {
        await this.finalize(tb.state.winner === 0, false);
        return;
      }
    }
    if (tb.mustSwitch(0)) {
      this.forcedSwitch.set(true);
      this.menu.set('pokemon');
      this.append('Choose your next Pokémon!');
      this.busy.set(false);
      return;
    }
    this.busy.set(false);
  }

  /* ------------------------------------------------------------- finish */

  private async finalize(won: boolean, ran: boolean): Promise<void> {
    const tb = this.tb;
    this.lesson.finish();
    this.done.set(true);
    this.menu.set('done');
    this.busy.set(false);
    this.playerWon.set(won);
    // A wild battle that ends without a catch snaps the catch combo.
    if (this.isWild()) this.svc.breakCatchCombo();

    const party = this.svc.party();
    if (!tb || !party.length) {
      this.svc.endBattle();
      return;
    }

    const fought = writeBackSides(party, tb.state.parties[0]);
    const hasShare = (this.svc.bag()['exp-share'] ?? 0) > 0;
    const lines: I18nText[] = [];
    /** After all XP lines: those are shown as bars and counted from the front. */
    const learned: I18nText[] = [];
    const updated: PartyMon[] = [];
    const cards: XpCard[] = [];
    const plans: XpPlan[] = [];
    /** Lines about XP and levels: shown as bars, and read out from the list. */
    let xpLines = 0;
    const offers: PendingMove[] = [];

    for (let i = 0; i < party.length; i++) {
      // Status sticks after battle (burn/poison/…); fainting clears it.
      const mon = { ...fought[i]! };

      // XP on a win: participants earn the full yield, the bench needs an EXP Share.
      const gain = won && mon.currentHp > 0 ? friendXp(mon, shareXp(this.xpReward, this.participants.has(i), hasShare)) : 0;
      let levels = 0;
      if (gain > 0) {
        const r = applyXp(mon.xp, mon.level, gain);
        const segments = xpSegments(mon.xp, mon.level, gain);
        const oldLevel = mon.level;
        const stats: StatGain[][] = [];
        lines.push(
          this.participants.has(i)
            ? tr('{0} gained {1} XP!', [monLabel(mon), gain])
            : tr('{0} gained {1} XP! (EXP Share)', [monLabel(mon), gain]),
        );
        xpLines++;
        cards.push({
          uid: mon.uid,
          name: mon.nickname ? titleCase(mon.nickname) : this.names.name(mon.species),
          sprite: spriteOf(mon.dexId, mon.shiny),
          gain,
          level: oldLevel,
          pct: segments[0]?.from ?? xpProgress(mon.xp, oldLevel).pct,
          moving: false,
          levelUp: false,
          stats: [],
        });
        plans.push({ segments, stats });
        mon.xp = r.xp;
        if (r.leveledTo.length) {
          levels = r.leveledTo.length;
          mon.level = r.level;
          lines.push(tr('{0} grew to Lv{1}!', [monLabel(mon), r.level]));
          xpLines++;
          // Recompute max HP at the new level and carry the gain into current HP.
          try {
            let before = await this.individuals.statsOf(mon.species, oldLevel, mon.nature);
            for (const level of r.leveledTo) {
              const next = await this.individuals.statsOf(mon.species, level, mon.nature);
              stats.push(
                STAT_LABELS.map(([key, label]) => ({ label, value: next[key] - before[key] })).filter(
                  (s) => s.value > 0,
                ),
              );
              before = next;
            }
            const newMax = before.hp;
            mon.currentHp = Math.min(newMax, mon.currentHp + Math.max(0, newMax - mon.maxHp));
            mon.maxHp = newMax;
          } catch {
            /* keep old maxHp on failure */
          }
          const taught = this.individuals.learnFree(mon, await this.individuals.newMoves(mon, oldLevel, r.level));
          Object.assign(mon, taught.mon);
          offers.push(...taught.pending);
          for (const slug of taught.learned) learned.push(this.individuals.learnedText(mon, slug));
          // Left while loading: nothing is booked yet, the checkpoint settles it on return.
          if (this.isDisposed) return;
        }
      }
      updated.push(battleFriendship(mon, { participated: this.participants.has(i), won, levels }));
    }

    // Looked up before anything is booked, so the XP and the trainer's flag stay one write.
    const trust = await this.svc.trustLines(party, updated);
    if (this.isDisposed) return;
    lines.push(...learned, ...trust);

    // Nuzlocke permadeath: the fainted leave the party for the memorial.
    const burial = this.svc.applyPartyWithBurial(updated);
    // same tick as the XP: a reload finds both or neither
    this.individuals.enqueue(offers);
    if (!ran) this.writeDiary(tb, won);
    for (const f of burial.lost) {
      lines.push(fellLine(f));
    }
    if (won && this.isWild()) this.svc.recordTask('defeat', this.svc.battleSetup()!.foeSpecies);

    // Trainer payout + win flag (+ badge).
    if (won && !this.isWild()) {
      if (this.trainerDefeat) this.trainerSays.set(tr(this.trainerDefeat));
      if (this.trainerReward) lines.push(tr('You got {0} ₽ for winning!', [trNum(this.trainerReward)]));
      if (this.trainerBadge) lines.push(tr('🏅 You earned the {0}!', [tr(this.trainerBadge)]));
      if (this.trainerEnding) lines.push(tr(this.trainerEnding));
      this.svc.finishTrainer(this.trainerReward, this.trainerFlag, this.trainerBadge);
    }
    this.resultLines.set(ran ? [] : lines);
    this.xpLineCount.set(ran ? 0 : xpLines);
    this.xpCards.set(ran ? [] : cards);

    // Queue level-up evolutions for any member that gained a level.
    this.pendingEvos = [];
    if (won) {
      for (let i = 0; i < updated.length; i++) {
        if (updated[i]!.level > party[i]!.level) {
          const step = await this.svc.evolutionFor(updated[i]!.species, updated[i]!.level, updated[i]!.happiness);
          if (step) this.pendingEvos.push({ uid: updated[i]!.uid, from: updated[i]!.species, fromId: party[i]!.dexId, to: step.to, toId: step.toId, level: updated[i]!.level });
        }
      }
    }

    // Decided by who is left, not by who won: a double knock-out empties both sides.
    if (!burial.survivors.some((m) => m.currentHp > 0)) {
      if (this.svc.nuzlocke()) {
        // Rule 3: no survivors — the run and its save end here.
        this.append('Your whole party has fallen. The run ends here…', 'faint');
        await this.wait(1400);
        this.svc.nuzlockeGameOver();
        return;
      }
      // Whiteout: short beat, then heal + respawn.
      this.append('You are out of usable Pokémon…', 'faint');
      await this.wait(900);
      this.svc.whiteout();
      return;
    }
    if (!ran) await this.playXp(plans);
    if (this.isDisposed) return;
    this.ready.set(true);
  }

  /**
   * Count the decided battle. Call it in the tick that books the party: that write drops the
   * checkpoint, so a battle that is played on after a reload is counted once, not twice.
   */
  private writeDiary(tb: TeamBattle, won: boolean): void {
    const [mine, foes] = tb.state.parties;
    recordProgress(
      battleReport({
        mode: 'adventure',
        won,
        wild: this.isWild(),
        turns: this.turnsBefore + tb.state.turn,
        used: mine.filter((_, i) => this.participants.has(i)).map((s) => s.battler),
        foes: foes.filter((_, i) => this.foesOut.has(i)).map((s) => s.battler),
      }),
    );
  }

  /** Fill the bars one after the other; a tap jumps to the end. */
  private async playXp(plans: readonly XpPlan[]): Promise<void> {
    if (!plans.length) return;
    this.busy.set(true);
    this.skipping.set(false);
    const patch = (i: number, change: Partial<XpCard>): void =>
      this.xpCards.update((cards) => cards.map((c, j) => (j === i ? { ...c, ...change } : c)));
    for (const [i, plan] of plans.entries()) {
      for (const [n, segment] of plan.segments.entries()) {
        patch(i, { level: segment.level, pct: segment.from, moving: false });
        await this.wait(80);
        patch(i, { pct: segment.to, moving: !REDUCED && !this.skipping() });
        await this.wait(650);
        if (this.isDisposed) return;
        if (!segment.levelUp) continue;
        patch(i, { level: segment.level + 1, levelUp: true, stats: plan.stats[n] ?? [] });
        if (!this.skipping()) this.music.duck(900);
        this.sound('levelup');
        this.buzz('success');
        await this.wait(900);
      }
    }
    // Skipped or not, the cards end on the final numbers and the sum of the gains.
    plans.forEach((plan, i) => {
      const last = plan.segments[plan.segments.length - 1]!;
      const total = new Map<string, number>();
      for (const s of plan.stats.flat()) total.set(s.label, (total.get(s.label) ?? 0) + s.value);
      patch(i, {
        level: last.level,
        pct: last.to,
        moving: false,
        levelUp: plan.segments.length > 1,
        stats: [...total].map(([label, value]) => ({ label, value })),
      });
    });
    this.skipping.set(false);
    this.busy.set(false);
  }

  /** Caught the wild Pokémon: write back party HP, add the catch, show the result. */
  private async finalizeCaught(): Promise<void> {
    const tb = this.tb;
    this.lesson.finish();
    this.done.set(true);
    this.menu.set('done');
    this.busy.set(false);
    this.playerWon.set(true);
    if (!tb) return;
    const foe = tb.active(1);
    const updated = writeBackSides(this.svc.party(), tb.state.parties[0]);
    const wild = makePartyMon(foe.battler.name, foe.battler.id, this.foeLevel(), foe.maxHp);
    wild.currentHp = foe.currentHp;
    wild.status = foe.status;
    if (this.svc.battleSetup()?.shiny) wild.shiny = true;
    const ppLeft = new Map(foe.battler.moves.map((m, i) => [m.name, foe.pp[i]!]));
    // before anything is booked: left while loading, the checkpoint still has the fight
    const mon = await this.individuals.forCatch(wild, ppLeft);
    if (this.isDisposed) return;
    const burial = this.svc.applyPartyWithBurial(updated);
    const first = !this.svc.game()?.caught.includes(mon.dexId);
    const where = this.svc.addCaught(mon);
    this.writeDiary(tb, true);
    this.svc.bumpCatchCombo(this.svc.battleSetup()?.foeSpecies ?? foe.battler.name);
    this.svc.recordTask('catch', this.svc.battleSetup()?.foeSpecies ?? foe.battler.name);
    this.resultLines.set([
      addedLine(where, !!mon.shiny, tr(titleCase(foe.battler.name))),
      ...burial.lost.map(fellLine),
    ]);
    this.nickname.set('');
    this.caughtCard.set({
      uid: mon.uid,
      dexId: mon.dexId,
      species: mon.species,
      level: mon.level,
      types: foe.battler.types,
      sprite: spriteOf(mon.dexId, mon.shiny),
      first,
      boxed: where === 'box',
      nature: mon.nature ?? '',
    });
    this.ready.set(true);
  }

  /** Leave the result overlay → play any evolutions, else return to the overworld. */
  protected onNickname(e: Event): void {
    this.nickname.set((e.target as HTMLInputElement).value);
  }

  protected close(): void {
    const card = this.caughtCard();
    if (card && this.nickname().trim()) this.svc.rename(card.uid, this.nickname());
    // the scene after the fight: evolutions, then moves waiting for a choice
    if (this.pendingEvos.length || this.individuals.queue().length) this.svc.startEvolutions(this.pendingEvos);
    else this.svc.endBattle();
  }

  /* ------------------------------------------------------------- sync */

  private syncAll(): void {
    const tb = this.tb;
    if (!tb) return;
    const me = tb.active(0);
    const foe = tb.active(1);
    this.playerActive.set(me.battler);
    this.foeActive.set(foe.battler);
    this.applyBattleState(me, foe, tb.state.field);
    this.version.update((v) => v + 1);
  }
}
