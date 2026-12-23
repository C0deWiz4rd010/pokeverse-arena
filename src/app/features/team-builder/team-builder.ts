import { Location } from '@angular/common';
import { StateComponent } from '../../core/ui/state/state';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FORM_INDEX_LOADER, type FormEntry } from '../../core/api/form-index';
import { TEAM_DATA_LOADER } from '../../core/api/team-data';
import { SquadDoctorComponent, type DoctorHighlight } from '../squad-doctor/squad-doctor';
import { TeamImportBoxComponent } from '../team-share/team-import-box';
import { MemberExtrasComponent } from './member-extras';
import { TeamUndo } from './team-undo';
import {
  TeamBuilderService,
  MAX_TEAM,
  MAX_MOVES,
  MAX_NICKNAME,
  type MoveLearn,
  type MoveSummary,
  type TeamMember,
} from './team-builder.service';
import { PokedexService } from '../pokedex/pokedex.service';
import { TypeBadgeComponent } from '../../core/ui/type-badge/type-badge';
import { SpinnerComponent } from '../../core/ui/spinner/spinner';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { IconComponent } from '../../core/ui/icon/icon';
import { titleCase, typeColorVar } from '../../core/ui/format';
import { POKEMON_TYPES, type PokemonType } from '../../core/utils/type-chart';
import { animatedSprite } from '../../core/api/pokeapi-endpoints';
import { NATURES, natureByName, natureSummary } from '../../core/utils/natures';
import type { StatKey } from '../../core/utils/stat-calculator';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { ToastService } from '../../core/ui/toast/toast.service';
import { copyText, downloadBlob } from '../../core/ui/share';
import { spriteUrl } from '../../core/utils/dex';
import { localNameKeys, normalizePokemonQuery } from '../../core/utils/search';
import { GAUNTLET_TEAM_SIZE, TEAM_SIZE } from '../arena/arena-teams.service';
import { MoveNamePipe, SpeciesNamePipe, SpeciesNamesService } from '../../core/api/species-names';
import { HeavyAssetPolicy } from '../../core/update/heavy-assets';

type MoveSort = 'learn' | 'power' | 'name';

/** One row of the move picker. */
interface PickerMove {
  readonly name: string;
  readonly chosen: boolean;
  readonly learn: MoveLearn | undefined;
  readonly info: MoveSummary | undefined;
}

/** Moves shown per picker before "Show more" (keeps the DOM and the move lookups small). */
const PICKER_PAGE = 30;
const METHOD_ORDER = ['level-up', 'machine', 'tutor', 'egg'];

const STAT_ROWS: { key: StatKey; label: string }[] = [
  { key: 'hp', label: 'HP' },
  { key: 'attack', label: 'Atk' },
  { key: 'defense', label: 'Def' },
  { key: 'special-attack', label: 'SpA' },
  { key: 'special-defense', label: 'SpD' },
  { key: 'speed', label: 'Spe' },
];

const GENERATIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

@Component({
  selector: 'pv-team-builder',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    MemberExtrasComponent,
    SquadDoctorComponent,
    TeamImportBoxComponent,
    TranslatePipe,
    SpeciesNamePipe,
    MoveNamePipe,
    StateComponent,
    TypeBadgeComponent,
    SpinnerComponent,
    PageHeaderComponent,
    IconComponent,
  ],
  templateUrl: './team-builder.html',
  styleUrl: './team-builder.scss',
})
export class TeamBuilderComponent {
  protected readonly store = inject(TeamBuilderService);
  private readonly pokedex = inject(PokedexService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly teamUndo = inject(TeamUndo);
  private readonly loadFormIndex = inject(FORM_INDEX_LOADER);
  protected readonly i18n = inject(I18nService);
  protected readonly speciesNames = inject(SpeciesNamesService);
  /** Reduced motion, Data Saver and 2G keep the still art (no GIF download). */
  protected readonly animationAllowed = inject(HeavyAssetPolicy).animatedSprites();

  protected readonly MAX_TEAM = MAX_TEAM;
  /** How many members the Arena (gym fights) and the Champion Gauntlet field. */
  protected readonly arenaSize = TEAM_SIZE;
  protected readonly gauntletSize = GAUNTLET_TEAM_SIZE;
  protected readonly spriteUrl = spriteUrl;

  /* ----- move picker (per member) ----- */
  protected readonly moveQuery = signal<Readonly<Record<string, string>>>({});
  protected readonly moveSort = signal<Readonly<Record<string, MoveSort>>>({});
  private readonly moveLimit = signal<Readonly<Record<string, number>>>({});
  private readonly openPickers = signal<ReadonlySet<string>>(new Set());

  /** Member whose card is hovered — only that one loads its animated sprite. */
  protected readonly hoveredUid = signal<string | null>(null);
  /** Dex ids without an animated sprite (no retry, no broken image). */
  protected readonly animFailed = signal<ReadonlySet<number>>(new Set());
  protected readonly MAX_MOVES = MAX_MOVES;
  protected readonly MAX_NICKNAME = MAX_NICKNAME;
  protected readonly types = POKEMON_TYPES;
  protected readonly generations = GENERATIONS;
  protected readonly natures = NATURES;
  protected readonly statRows = STAT_ROWS;
  protected readonly titleCase = titleCase;
  protected readonly typeColorVar = typeColorVar;
  protected readonly natureSummary = natureSummary;

  protected readonly query = signal('');
  /** Alternate forms for the name field; empty until it is used for the first time. */
  protected readonly forms = signal<readonly FormEntry[]>([]);
  protected readonly showImport = signal(false);
  protected readonly importFile = signal<File | null>(null);

  /** `?doctor=1` opens the Squad Doctor at once. */
  readonly doctor = input<string>();
  private readonly doctorAsked = signal(false);
  protected readonly doctorOpen = computed(() => this.doctorAsked() || this.doctor() === '1');
  protected readonly highlight = signal<DoctorHighlight | null>(null);
  private readonly injector = inject(Injector);
  private jumped = false;
  private readonly doctorBox = viewChild<ElementRef<HTMLElement>>('doctorBox');
  private readonly pasteButton = viewChild<ElementRef<HTMLElement>>('pasteButton');
  protected readonly copied = signal<'json' | 'showdown' | null>(null);
  protected readonly animatedSprite = animatedSprite;

  protected readonly names = this.pokedex.names;

  /** Attacking types at least one member is weak to and nobody resists. */
  protected readonly blindSpots = computed(() => this.store.analysis().uncovered);

  /** Offensive coverage of the whole roster from the chosen moves (STAB while unknown). */
  protected readonly coverage = this.store.coverage;

  /** Average computed stat across the roster, for the team profile bars. */
  protected readonly teamAverages = computed<{ key: StatKey; label: string; value: number }[]>(
    () => {
      const stats = this.store.memberStats();
      const members = this.store.team();
      if (!members.length) return STAT_ROWS.map((r) => ({ ...r, value: 0 }));
      return STAT_ROWS.map((r) => {
        const sum = members.reduce((acc, m) => acc + (stats.get(m.uid)?.[r.key] ?? 0), 0);
        return { ...r, value: Math.round(sum / members.length) };
      });
    },
  );

  /** Members ordered fastest-first — a quick speed-tier read. */
  protected readonly speedTier = computed(() => {
    const stats = this.store.memberStats();
    return this.store
      .team()
      .map((m) => ({ member: m, speed: stats.get(m.uid)?.speed ?? 0 }))
      .sort((a, b) => b.speed - a.speed);
  });

  /** Animated, eased count-up of the team rating score. */
  protected readonly displayScore = signal(0);

  private rafScore = 0;

  /** Sorted shared-weakness rows (most exposed first), only where count > 0. */
  protected readonly weaknessRows = computed(() => {
    const w = this.store.analysis().weaknesses;
    return POKEMON_TYPES.map((t) => ({ type: t, count: w[t] }))
      .filter((r) => r.count > 0)
      .sort((a, b) => b.count - a.count);
  });

  constructor() {
    void this.pokedex.ensureLoaded();
    // The Showdown text must be ready at the click: a clipboard does not wait for a download.
    void inject(TEAM_DATA_LOADER)().catch(() => undefined);
    // Ease the rating score toward its target whenever the roster changes.
    effect(() => {
      const target = this.store.rating().score;
      cancelAnimationFrame(this.rafScore);
      const from = this.displayScore();
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / 500);
        this.displayScore.set(Math.round(from + (target - from) * (1 - Math.pow(1 - t, 3))));
        if (t < 1) this.rafScore = requestAnimationFrame(tick);
      };
      this.rafScore = requestAnimationFrame(tick);
    });
    // Load type and power for the moves an open picker shows (lazily, cached by the client).
    effect(() => {
      const open = this.openPickers();
      if (!open.size) return;
      const names = this.store
        .team()
        .filter((m) => open.has(m.uid))
        .flatMap((m) => this.pickerMoves(m).map((p) => p.name));
      void this.store.loadMoveInfo(names);
    });
  }

  /* ------------------------------------------------------------ move picker */

  private filteredMoves(member: TeamMember): PickerMove[] {
    const q = normalizePokemonQuery(this.moveQuery()[member.uid] ?? '');
    const info = this.store.moveInfo();
    // Search the slug and the name on screen; sort by the latter.
    const shown = (name: string) => this.speciesNames.move(name);
    const byName = (a: PickerMove, b: PickerMove) => shown(a.name).localeCompare(shown(b.name));
    const matches = (name: string) =>
      [name, ...localNameKeys(shown(name))].some(
        (key) => key.includes(q) || key.replace(/-/g, '').includes(q),
      );
    const rows: PickerMove[] = member.movePool
      .filter((name) => !q || matches(name))
      .map((name) => ({
        name,
        chosen: member.moves.includes(name),
        learn: member.moveLearn[name],
        info: info.get(name),
      }));
    const sort = this.moveSort()[member.uid] ?? 'learn';
    const methodRank = (l: MoveLearn | undefined) => {
      const i = METHOD_ORDER.indexOf(l?.method ?? '');
      return i < 0 ? METHOD_ORDER.length : i;
    };
    if (sort === 'learn') {
      rows.sort(
        (a, b) =>
          methodRank(a.learn) - methodRank(b.learn) ||
          (a.learn?.level ?? 0) - (b.learn?.level ?? 0) ||
          byName(a, b),
      );
    } else if (sort === 'power') {
      const power = (r: PickerMove) => (r.info ? (r.info.power ?? 0) : -1);
      rows.sort((a, b) => power(b) - power(a) || byName(a, b));
    } else {
      rows.sort(byName);
    }
    // Chosen moves always stay visible at the top.
    return [...rows.filter((r) => r.chosen), ...rows.filter((r) => !r.chosen)];
  }

  /** The moves the picker shows for a member: filtered, sorted, paged. */
  protected pickerMoves(member: TeamMember): PickerMove[] {
    const limit = this.moveLimit()[member.uid] ?? PICKER_PAGE;
    return this.filteredMoves(member).slice(0, limit);
  }

  protected pickerTotal(member: TeamMember): number {
    return this.filteredMoves(member).length;
  }

  protected onPickerToggle(member: TeamMember, event: Event): void {
    const open = (event.target as HTMLDetailsElement).open;
    this.openPickers.update((s) => {
      const next = new Set(s);
      if (open) next.add(member.uid);
      else next.delete(member.uid);
      return next;
    });
  }

  protected setMoveQuery(member: TeamMember, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.moveQuery.update((m) => ({ ...m, [member.uid]: value }));
    this.moveLimit.update((m) => ({ ...m, [member.uid]: PICKER_PAGE }));
  }

  protected setMoveSort(member: TeamMember, event: Event): void {
    const v = (event.target as HTMLSelectElement).value;
    const sort: MoveSort = v === 'power' || v === 'name' ? v : 'learn';
    this.moveSort.update((m) => ({ ...m, [member.uid]: sort }));
  }

  protected showMoreMoves(member: TeamMember): void {
    this.moveLimit.update((m) => ({
      ...m,
      [member.uid]: (m[member.uid] ?? PICKER_PAGE) + PICKER_PAGE,
    }));
  }

  /** "Lv 12", "TM", "Egg" … for a move's learn method. */
  protected learnLabel(learn: MoveLearn): string {
    switch (learn.method) {
      case 'level-up':
        return learn.level > 0 ? 'Lv {0}' : 'Evolution';
      case 'machine':
        return 'TM';
      case 'tutor':
        return 'Tutor';
      case 'egg':
        return 'Egg';
      default:
        return 'Other';
    }
  }

  protected onAnimError(id: number): void {
    this.animFailed.update((s) => new Set(s).add(id));
  }

  protected displayName(member: TeamMember): string {
    return member.nickname || this.speciesNames.name(member.name);
  }

  /** Colour a stat value the same way the stat bars do. */
  protected statColor(v: number): string {
    if (v >= 130) return 'linear-gradient(90deg,#56e39f,#6ce0ff)';
    if (v >= 100) return 'linear-gradient(90deg,#9be36b,#56e39f)';
    if (v >= 70) return 'linear-gradient(90deg,#ffd166,#9be36b)';
    if (v >= 45) return 'linear-gradient(90deg,#ff9d55,#ffd166)';
    return 'linear-gradient(90deg,#ff5d73,#ff9d55)';
  }

  protected statPct(v: number): number {
    return Math.min(100, (v / 255) * 100);
  }

  protected retryPending(): void {
    void this.store.retryPending();
  }

  /** Ask first, then clear — and still offer an undo. */
  protected async clearTeam(): Promise<void> {
    const count = this.store.team().length + this.store.pending().length;
    if (!count) return;
    const yes = await this.confirm.ask({
      title: 'Clear the whole team?',
      text: 'All {0} members with their moves, natures and levels are removed.',
      params: [count],
      confirm: 'Clear team',
      danger: true,
    });
    if (!yes) return;
    await this.store.clear();
    this.teamUndo.offer('Team cleared');
  }

  protected removeMember(member: TeamMember): void {
    this.store.remove(member.uid);
    this.teamUndo.offer(this.i18n.t('{0} left the team', [this.displayName(member)]));
  }

  protected undo(): void {
    this.teamUndo.run();
  }

  /** The button goes away, so the focus moves to what takes its place. */
  protected openDoctor(): void {
    this.doctorBox()?.nativeElement.focus();
    this.doctorAsked.set(true);
    // Already here, so no jump; but Back from a suggestion's page must find the doctor open. Not a
    // navigation, which would fade the page. The state keeps the scroll position restorable.
    this.jumped = true;
    const url = this.router.createUrlTree([], {
      relativeTo: this.route,
      queryParams: { doctor: 1 },
      queryParamsHandling: 'merge',
    });
    this.location.replaceState(this.router.serializeUrl(url), '', this.location.getState());
  }

  protected onHighlight(highlight: DoctorHighlight | null): void {
    this.highlight.set(highlight);
    if (this.jumped || this.doctor() !== '1') return;
    // Its first word means it is on the page; only a link from elsewhere scrolls to it.
    this.jumped = true;
    afterNextRender(
      () => {
        const box = this.doctorBox()?.nativeElement;
        box?.focus({ preventScroll: true });
        box?.scrollIntoView?.({ block: 'start' });
      },
      { injector: this.injector },
    );
  }

  protected loadForms(): void {
    if (this.forms().length) return;
    this.loadFormIndex().then(
      (species) => this.forms.set(species.flatMap((s) => s.forms)),
      () => undefined, // Only suggestions; the next focus tries again.
    );
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    const value = this.query();
    if (!value.trim()) return;
    // "Mega Charizard X" as offered below the field is not the name the data uses.
    const typed = value.trim().toLowerCase();
    const form = this.forms().find((f) => [f.de, f.en].some((n) => n.toLowerCase() === typed));
    void this.store.add(form?.slug ?? value).then(() => {
      if (!this.store.error()) this.query.set('');
    });
  }

  protected statsFor(member: TeamMember): { key: StatKey; label: string; value: number }[] {
    const stats = this.store.memberStats().get(member.uid);
    return STAT_ROWS.map((r) => ({ ...r, value: stats?.[r.key] ?? 0 }));
  }

  protected natureMod(member: TeamMember, key: StatKey): 'up' | 'down' | '' {
    const nat = natureByName(member.natureName);
    if (nat.increased === key) return 'up';
    if (nat.decreased === key) return 'down';
    return '';
  }

  protected onNickname(member: TeamMember, event: Event): void {
    this.store.patch(member.uid, { nickname: (event.target as HTMLInputElement).value });
  }

  protected onLevel(member: TeamMember, event: Event): void {
    this.store.patch(member.uid, { level: Number((event.target as HTMLInputElement).value) });
  }

  protected onNature(member: TeamMember, event: Event): void {
    this.store.patch(member.uid, { natureName: (event.target as HTMLSelectElement).value });
  }

  protected onAbility(member: TeamMember, event: Event): void {
    this.store.patch(member.uid, { ability: (event.target as HTMLSelectElement).value });
  }

  protected exportTeam(): void {
    const json = this.store.exportJson();
    // Revoked later by the helper: some browsers abort a download whose URL is already gone.
    downloadBlob(new Blob([json], { type: 'application/json' }), 'pokeverse-team.json');
  }

  protected async copyTeam(): Promise<void> {
    if (await copyText(this.store.exportJson())) this.flashCopied('json');
  }

  protected async copyShowdown(): Promise<void> {
    const text = await this.store.exportShowdown().catch(() => null);
    if (text === null) {
      this.toast.show({
        title: 'Could not load it. Check your connection.',
        icon: 'triangle-alert',
        kind: 'error',
      });
    } else if (await copyText(text)) this.flashCopied('showdown');
    else
      this.toast.show({
        title: 'Could not copy',
        text: 'The clipboard is blocked in this browser.',
        icon: 'triangle-alert',
        kind: 'error',
      });
  }

  private flashCopied(what: 'json' | 'showdown'): void {
    this.copied.set(what);
    setTimeout(() => this.copied.set(null), 1500);
  }

  /** The file opens in the paste panel: preview and errors are the same there. */
  protected onImportFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // Reset, so choosing the same file again imports it again.
    input.value = '';
    if (!file) return;
    this.importFile.set(file);
    this.showImport.set(true);
  }

  protected toggleImport(): void {
    this.importFile.set(null);
    this.showImport.update((open) => !open);
  }

  /** The panel goes away with the button that had the focus. */
  protected closeImport(): void {
    this.showImport.set(false);
    this.importFile.set(null);
    this.pasteButton()?.nativeElement.focus();
  }

  protected setQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected onFilterType(event: Event): void {
    const v = (event.target as HTMLSelectElement).value;
    this.store.setFilterType(v ? (v as PokemonType) : null);
  }

  protected onFilterGen(event: Event): void {
    const v = (event.target as HTMLSelectElement).value;
    this.store.setFilterGen(v ? Number(v) : null);
  }

  protected addRandom(): void {
    void this.store.addRandom();
  }

  protected fillRandom(): void {
    void this.store.fillRandom();
  }
}
