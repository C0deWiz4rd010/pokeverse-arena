import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { SpeciesNamesService } from '../../core/api/species-names';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { SaveService } from '../../core/storage/save.service';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { RadioGroupDirective } from '../../core/ui/radio-group/radio-group';
import { SeededRng } from '../../core/utils/rng';
import { fairTeams, fillers } from '../../game/duel/fair-teams';
import { cleanName, distinctNames } from '../../game/duel/setup';
import { DUEL_LEVEL, TEAM_SIZES, withSide, type DuelRules } from '../../game/duel/types';
import type { SideIndex } from '../../game/engine';
import type { TeamSet } from '../../game/team/team-set';
import { TeamBuilderService } from '../team-builder/team-builder.service';
import { DuelMatchComponent, type DuelMatchSetup } from './duel-match';
import { DuelPlayerComponent, type LineupMember } from './duel-player';
import { DUEL_KEY, NEW_DUEL, asSavedDuel, type PlayerSetup, type SavedDuel } from './duel-save';
import { DuelTeamsService } from './duel-teams.service';

interface Side {
  readonly side: SideIndex;
  readonly roster: readonly TeamSet[];
  readonly picks: readonly number[];
  readonly lineup: readonly LineupMember[];
}

function randomSeed(): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(2)), (n) => n.toString(36)).join('-');
}

const LISTS_MISSING = 'The team lists could not be loaded. Check your connection and try again.';

/** A random Pokémon: no moves and no ability named, so it gets the usual set of its species. */
const randomSet = (id: number): TeamSet => ({
  id,
  nickname: '',
  ability: '',
  moves: [],
  level: DUEL_LEVEL,
  natureName: '',
});

/**
 * Two people, one device: set up both teams, fight, count the series. Nothing here pays coins,
 * counts towards records or unlocks anything.
 */
@Component({
  selector: 'pv-duel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    PageHeaderComponent,
    RadioGroupDirective,
    DuelPlayerComponent,
    DuelMatchComponent,
  ],
  templateUrl: './duel.html',
  styleUrl: './duel.scss',
})
export class DuelComponent {
  private readonly save = inject(SaveService);
  private readonly confirm = inject(ConfirmService);
  private readonly i18n = inject(I18nService);
  private readonly teams = inject(DuelTeamsService);
  private readonly species = inject(SpeciesNamesService);
  private readonly builder = inject(TeamBuilderService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  private readonly state = signal<SavedDuel>(this.save.read(DUEL_KEY, NEW_DUEL, asSavedDuel));
  protected readonly players = computed(() => this.state().players);
  protected readonly rules = computed(() => this.state().rules);
  protected readonly wins = computed(() => this.state().wins);
  protected readonly names = computed(() => {
    const name = (side: SideIndex) =>
      cleanName(this.players()[side].name, this.i18n.t('Player {0}', [side + 1]));
    return distinctNames(name(0), name(1));
  });
  /** The score line stays once it was shown, also after a reset to 0 : 0. */
  protected readonly showSeries = signal(this.wins()[0] + this.wins()[1] > 0);
  protected readonly sizes = TEAM_SIZES;

  /** The species list, needed for random teams: null while loading. */
  protected readonly listed = signal<boolean | null>(null);
  private readonly roll = signal(randomSeed());
  /** Pokémon that could not be loaded and were swapped for random ones. */
  private readonly replaced = signal<ReadonlySet<number>>(new Set());

  protected readonly starting = signal(false);
  protected readonly failed = signal<readonly TeamSet[]>([]);
  protected readonly failedNames = computed(() =>
    this.failed()
      .map((s) => s.nickname || this.species.name(this.teams.look(s.id).slug) || `#${s.id}`)
      .join(', '),
  );

  protected readonly match = signal<DuelMatchSetup | null>(null);
  /** A list, so that a rematch builds a new match component. */
  protected readonly matches = computed(() => {
    const match = this.match();
    return match ? [match] : [];
  });
  private readonly decided = signal(false);
  private readonly running = computed(() => !!this.match() && !this.decided());
  private gone = false;

  protected readonly sides = computed<readonly [Side, Side]>(() => {
    const { size } = this.rules();
    const chosen = ([0, 1] as const).map((side) => this.chosen(side, size)) as [
      ReturnType<DuelComponent['chosen']>,
      ReturnType<DuelComponent['chosen']>,
    ];
    const drawn = this.draw(chosen[0].sets, chosen[1].sets, size);
    return ([0, 1] as const).map((side): Side => {
      const { roster, picks, sets } = chosen[side];
      const member = (set: TeamSet, isDrawn: boolean): LineupMember => ({
        set,
        look: this.teams.look(set.id),
        drawn: isDrawn,
      });
      // Nothing pasted yet: an empty team, not a random one the player never asked for.
      const waiting = this.players()[side].source === 'friend' && !roster.length;
      return {
        side,
        roster,
        picks,
        lineup: waiting
          ? []
          : [
              ...sets.map((s) => member(s, false)),
              ...drawn[side].map((id) => member(randomSet(id), true)),
            ],
      };
    }) as [Side, Side];
  });

  protected readonly anyRandom = computed(() =>
    this.sides().some((s) => s.lineup.some((m) => m.drawn)),
  );
  /** Why the duel cannot start yet (English, with the player's name as `{0}`), or null. */
  protected readonly missing = computed<{ text: string; name: string } | null>(() => {
    for (const { side, lineup } of this.sides()) {
      if (lineup.length === this.rules().size) continue;
      const name = this.names()[side];
      if (!lineup.length && this.players()[side].source === 'friend')
        return { text: 'Paste a team for {0} first.', name };
      if (this.listed() === null) return { text: 'Loading…', name };
      return {
        text: this.listed() ? 'No Pokémon left for a random team.' : LISTS_MISSING,
        name,
      };
    }
    return null;
  });
  /** Somebody gets random partners although they brought a team of their own. */
  protected readonly filledUp = computed(() =>
    this.sides()
      .filter(
        ({ side, lineup }) =>
          this.players()[side].source !== 'random' && lineup.some((m) => m.drawn),
      )
      .map(({ side }) => this.names()[side]),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.gone = true));
    void this.loadSpecies();
    effect(() => void this.teams.loadForms(this.sides().flatMap((s) => s.roster)));
    // Reloading or closing the page does not go through the route; there the browser asks. Only
    // while a fight runs, because the listener keeps the page out of the back/forward cache.
    effect((onCleanup) => {
      if (!this.running()) return;
      const ask = (event: Event) => event.preventDefault();
      window.addEventListener('beforeunload', ask);
      onCleanup(() => window.removeEventListener('beforeunload', ask));
    });
  }

  /** Asked by the route before leaving; a running match asks the players first. */
  canLeave(): boolean | Promise<boolean> {
    if (!this.running()) return true;
    return this.confirm.ask({
      title: 'Leave the duel?',
      text: 'This fight is lost.',
      confirm: 'Leave',
      danger: true,
    });
  }

  /* ------------------------------------------------------------- setup */

  private update(change: (state: SavedDuel) => SavedDuel): void {
    this.state.update(change);
    this.save.write(DUEL_KEY, this.state());
  }

  protected retryLists(): void {
    this.focusStart();
    void this.loadSpecies();
  }

  private async loadSpecies(): Promise<void> {
    this.listed.set(null);
    this.listed.set(await this.teams.loadSpecies());
  }

  protected change(side: SideIndex, change: Partial<PlayerSetup>): void {
    this.failed.set([]);
    // A team chosen anew gets another chance to load.
    if (change.source || change.friend) this.replaced.set(new Set());
    this.update((s) => ({
      ...s,
      players: withSide(s.players, side, { ...s.players[side], ...change }),
    }));
  }

  protected setRules(change: Partial<DuelRules>): void {
    this.failed.set([]);
    const { size = 0 } = change;
    const players = this.players().map((p) =>
      size > this.rules().size ? { ...p, picks: this.morePicks(p, size) } : p,
    ) as [PlayerSetup, PlayerSetup];
    this.update((s) => ({ ...s, players, rules: { ...s.rules, ...change } }));
  }

  /** Who had no place in the smaller team joins the bigger one before random partners do. */
  private morePicks(player: PlayerSetup, size: number): readonly number[] | null {
    if (!player.picks) return null;
    const own = this.rosterOf(player).map((_, i) => i);
    const picks = player.picks.filter((i) => i < own.length);
    return [...picks, ...own.filter((i) => !picks.includes(i))].slice(0, size);
  }

  protected rollAgain(): void {
    this.failed.set([]);
    this.roll.set(randomSeed());
  }

  protected replaceFailed(): void {
    this.replaced.update((ids) => new Set([...ids, ...this.failed().map((s) => s.id)]));
    this.failed.set([]);
    this.focusStart();
    void this.start();
  }

  /** The pressed button disappears; the start button is what it was for. */
  private focusStart(): void {
    this.host.querySelector<HTMLElement>('.start')?.focus();
  }

  protected resetSeries(): void {
    this.showSeries.set(true);
    this.update((s) => ({ ...s, wins: [0, 0] }));
  }

  private rosterOf({ source, friend }: PlayerSetup): readonly TeamSet[] {
    return source === 'mine' ? this.builder.stored() : source === 'friend' ? friend : [];
  }

  /** The Pokémon a player brought and who of them fights. */
  private chosen(side: SideIndex, size: number) {
    const player = this.players()[side];
    const { picks: wanted } = player;
    const roster = this.rosterOf(player);
    const picks = (wanted ?? roster.map((_, i) => i)).filter((i) => i < roster.length);
    const kept = picks.slice(0, size);
    const sets = kept.map((i) => roster[i]!).filter((s) => !this.replaced().has(s.id));
    return { roster, picks: kept, sets };
  }

  /** Random Pokémon for the free places; two random teams are drawn as an even pair. */
  private draw(
    a: readonly TeamSet[],
    b: readonly TeamSet[],
    size: number,
  ): readonly [number[], number[]] {
    const out = this.replaced();
    const pool = this.teams.pool().filter((t) => !out.has(t.id));
    const rng = new SeededRng(this.roll());
    if (!a.length && !b.length) return fairTeams(pool, rng, size);
    const ids = [a.map((s) => s.id), b.map((s) => s.id)] as const;
    const forA = fillers(pool, rng, size, ids[0], new Set(ids[1]));
    const forB = fillers(pool, rng, size, ids[1], new Set([...ids[0], ...forA]));
    return [forA, forB];
  }

  /* ------------------------------------------------------------- fight */

  protected async start(): Promise<void> {
    if (this.starting() || this.missing()) return;
    const sides = this.sides();
    this.starting.set(true);
    this.failed.set([]);
    const [a, b] = await Promise.all([
      this.teams.build(sides[0].lineup.map((m) => m.set)),
      this.teams.build(sides[1].lineup.map((m) => m.set)),
    ]);
    this.starting.set(false);
    // Left, or changed something in the meantime: that team is no longer wanted.
    if (this.gone || this.sides() !== sides) return;
    const failed = [...a.failed, ...b.failed];
    if (failed.length) {
      this.failed.set(failed);
      return;
    }
    this.begin({
      names: this.names(),
      teams: [a.team, b.team],
      seed: randomSeed(),
      tera: this.rules().tera,
      first: this.state().first,
    });
  }

  private begin(match: DuelMatchSetup): void {
    this.decided.set(false);
    this.match.set(match);
  }

  protected onSettled(winner: SideIndex): void {
    this.decided.set(true);
    this.showSeries.set(true);
    this.update((s) => ({
      ...s,
      wins: withSide(s.wins, winner, s.wins[winner] + 1),
      // Choosing first is no advantage, but it is fair to take turns.
      first: s.first === 0 ? 1 : 0,
    }));
  }

  protected rematch(): void {
    const last = this.match();
    if (last) this.begin({ ...last, seed: randomSeed(), first: this.state().first });
  }

  protected backToSetup(): void {
    this.match.set(null);
    afterNextRender(
      () => {
        const heading = this.host.querySelector('h1');
        heading?.setAttribute('tabindex', '-1');
        heading?.focus();
      },
      { injector: this.injector },
    );
  }
}
