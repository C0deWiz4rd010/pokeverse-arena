import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TypeTrainComponent } from './type-train';
import { TypeBadgeComponent } from '../../core/ui/type-badge/type-badge';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { IconComponent } from '../../core/ui/icon/icon';
import { titleCase, typeColorVar } from '../../core/ui/format';
import { SpeciesNamePipe } from '../../core/api/species-names';
import { PluralPipe } from '../../core/i18n/i18n.pipes';
import { RadioGroupDirective } from '../../core/ui/radio-group/radio-group';
import {
  POKEMON_TYPES,
  defensiveProfile,
  effectiveness,
  effectivenessLabel,
  offensiveProfile,
  singleEffectiveness,
  type PokemonType,
} from '../../core/utils/type-chart';
import {
  analyzeRatedTeam,
  rateTeam,
  teamCoverage,
  type RatedMember,
} from '../../game/team/team-rating';
import { TeamBuilderService } from '../team-builder/team-builder.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

type Tab = 'matrix' | 'calculator' | 'defender' | 'team' | 'train';

const TABS: readonly {
  id: Tab;
  label: string;
  icon: 'table' | 'calculator' | 'shield' | 'wrench' | 'target';
}[] = [
  { id: 'matrix', label: 'Chart', icon: 'table' },
  { id: 'calculator', label: 'Calculator', icon: 'calculator' },
  { id: 'defender', label: 'Defender', icon: 'shield' },
  { id: 'team', label: 'Team', icon: 'wrench' },
  { id: 'train', label: 'Training', icon: 'target' },
];

/** Matrix keyboard position: row/column -1 are the headers. */
interface MatrixPos {
  readonly r: number;
  readonly c: number;
}

interface TeamDefenseRow {
  readonly type: PokemonType;
  readonly weak: number;
  readonly resist: number;
  readonly uncovered: boolean;
}

interface ProfileBucket {
  readonly multiplier: number;
  readonly label: string;
  readonly types: PokemonType[];
}

/** `?tab=` opens a tab directly; anything unknown means the chart. */
function initialTab(route: ActivatedRoute | null): Tab {
  const wanted = route?.snapshot.queryParamMap.get('tab');
  return TABS.find((t) => t.id === wanted)?.id ?? 'matrix';
}

@Component({
  selector: 'pv-type-lab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    TypeTrainComponent,
    RadioGroupDirective,
    TranslatePipe,
    PluralPipe,
    SpeciesNamePipe,
    TypeBadgeComponent,
    PageHeaderComponent,
    IconComponent,
  ],
  templateUrl: './type-lab.html',
  styleUrl: './type-lab.scss',
})
export class TypeLabComponent {
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly types = POKEMON_TYPES;
  protected readonly titleCase = titleCase;
  protected readonly typeColorVar = typeColorVar;
  protected readonly tabs = TABS;

  protected readonly tab = signal<Tab>(initialTab(inject(ActivatedRoute, { optional: true })));

  /** Roving focus inside the matrix (one tab stop; arrows move, Enter/Space pin). */
  protected readonly matrixPos = signal<MatrixPos>({ r: 0, c: 0 });
  /** Message after "Load my team" (empty roster …). */
  protected readonly loadNote = signal<string | null>(null);
  protected readonly loadingTeam = signal(false);

  /** Matrix interaction: highlighted (hover) and pinned (click) row / column. */
  protected readonly hoverAttacker = signal<PokemonType | null>(null);
  protected readonly hoverDefender = signal<PokemonType | null>(null);
  protected readonly pinnedAttacker = signal<PokemonType | null>(null);
  protected readonly pinnedDefender = signal<PokemonType | null>(null);

  protected readonly activeAtk = computed(() => this.hoverAttacker() ?? this.pinnedAttacker());
  protected readonly activeDef = computed(() => this.hoverDefender() ?? this.pinnedDefender());

  /** Big live readout when both an attacker and defender are active. */
  protected readonly readout = computed(() => {
    const atk = this.activeAtk();
    const def = this.activeDef();
    if (!atk || !def) return null;
    const mult = singleEffectiveness(atk, def);
    return { atk, def, mult, label: this.offenseLabel(mult) };
  });

  /** Chart explorer (mobile): the single type whose matchups are shown. */
  protected readonly focusType = signal<PokemonType>('fire');

  /** Calculator state. */
  protected readonly calcAttacker = signal<PokemonType>('fire');
  protected readonly calcDefenders = signal<PokemonType[]>(['grass']);

  /** Defender profile state. */
  protected readonly defenderTypes = signal<PokemonType[]>(['fire', 'flying']);

  protected readonly calcResult = computed(() => {
    const attacker = this.calcAttacker();
    const defenders = this.calcDefenders();
    const mult = defenders.length ? effectiveness(attacker, defenders) : 1;
    return { mult, label: effectivenessLabel(mult) };
  });

  /** Per-defender breakdown for the calculator (shows how each type contributes). */
  protected readonly calcBreakdown = computed(() =>
    this.calcDefenders().map((def) => ({
      type: def,
      mult: singleEffectiveness(this.calcAttacker(), def),
    })),
  );

  /** Calculator — what the chosen attacking type hits, grouped by multiplier. */
  protected readonly calcOffense = computed<ProfileBucket[]>(() =>
    this.bucketize(offensiveProfile(this.calcAttacker()), (m) => this.offenseLabel(m)),
  );

  /* ----- team coverage analyzer ----- */
  protected readonly teamMembers = signal<RatedMember[]>([
    { name: '', types: ['fire'] },
    { name: '', types: ['water'] },
    { name: '', types: ['grass'] },
  ]);
  /** The 1–2 types currently being assembled into a new member. */
  protected readonly build = signal<PokemonType[]>([]);

  /** Same analysis, coverage and rating as the Team Builder (one formula, one gap logic). */
  protected readonly teamAnalysis = computed(() => analyzeRatedTeam(this.teamMembers()));
  protected readonly teamOffense = computed(() => teamCoverage(this.teamMembers()));
  protected readonly rating = computed(() => rateTeam(this.teamMembers()));

  /** Per-attacking-type defensive tally for the team heatmap. */
  protected readonly teamDefense = computed<TeamDefenseRow[]>(() => {
    const a = this.teamAnalysis();
    return POKEMON_TYPES.map((type) => ({
      type,
      weak: a.weaknesses[type],
      resist: a.resistances[type],
      uncovered: a.weaknesses[type] > 0 && a.resistances[type] === 0,
    }));
  });

  protected readonly teamScore = computed(() => {
    const r = this.rating();
    return {
      score: r.score,
      grade: r.grade,
      uncovered: this.teamAnalysis().uncovered.length,
      gaps: r.coverageGaps.length,
    };
  });

  /** Chart explorer — what the focused type does on offense, grouped by multiplier. */
  protected readonly focusOffense = computed<ProfileBucket[]>(() =>
    this.bucketize(offensiveProfile(this.focusType()), (m) => this.offenseLabel(m)),
  );

  /** Chart explorer — how the focused type fares on defense, grouped by multiplier. */
  protected readonly focusDefense = computed<ProfileBucket[]>(() =>
    this.bucketize(defensiveProfile([this.focusType()]), (m) => this.multLabel(m)),
  );

  /** Defensive buckets grouped by multiplier, sorted strongest threat first. */
  protected readonly defenderBuckets = computed<ProfileBucket[]>(() => {
    const defenders = this.defenderTypes();
    if (!defenders.length) return [];
    return this.bucketize(defensiveProfile(defenders), (m) => this.multLabel(m));
  });

  /** Groups a type profile into multiplier buckets (skipping neutral), strongest first. */
  private bucketize(
    profile: Record<PokemonType, number>,
    label: (mult: number) => string,
  ): ProfileBucket[] {
    const groups = new Map<number, PokemonType[]>();
    for (const type of POKEMON_TYPES) {
      const mult = profile[type];
      if (mult === 1) continue;
      const list = groups.get(mult) ?? [];
      list.push(type);
      groups.set(mult, list);
    }
    return [...groups.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([multiplier, list]) => ({ multiplier, label: label(multiplier), types: list }));
  }

  protected setTab(tab: Tab): void {
    this.tab.set(tab);
  }

  /** WAI-ARIA tabs: Left/Right/Home/End move (and activate) the selected tab. */
  protected onTabKey(event: KeyboardEvent): void {
    const i = TABS.findIndex((t) => t.id === this.tab());
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
        next = (i + 1) % TABS.length;
        break;
      case 'ArrowLeft':
        next = (i - 1 + TABS.length) % TABS.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = TABS.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    const tab = TABS[next]!;
    this.tab.set(tab.id);
    this.host.nativeElement.querySelector<HTMLElement>(`#tl-tab-${tab.id}`)?.focus();
  }

  /* ----- matrix keyboard ----- */
  protected cellTab(r: number, c: number): 0 | -1 {
    const p = this.matrixPos();
    return p.r === r && p.c === c ? 0 : -1;
  }

  /** Focus mirrors hover: the readout follows the keyboard too. */
  protected onMatrixFocus(r: number, c: number): void {
    this.matrixPos.set({ r, c });
    this.hoverAttacker.set(r >= 0 ? (POKEMON_TYPES[r] ?? null) : null);
    this.hoverDefender.set(c >= 0 ? (POKEMON_TYPES[c] ?? null) : null);
  }

  protected onMatrixBlur(): void {
    this.hoverAttacker.set(null);
    this.hoverDefender.set(null);
  }

  protected onMatrixKey(event: KeyboardEvent, r: number, c: number): void {
    const max = POKEMON_TYPES.length - 1;
    let nr = r;
    let nc = c;
    switch (event.key) {
      case 'ArrowRight':
        nc = Math.min(max, c + 1);
        break;
      case 'ArrowLeft':
        nc = Math.max(-1, c - 1);
        break;
      case 'ArrowDown':
        nr = Math.min(max, r + 1);
        break;
      case 'ArrowUp':
        nr = Math.max(-1, r - 1);
        break;
      case 'Home':
        nc = -1;
        break;
      case 'End':
        nc = max;
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        this.activateCell(r, c);
        return;
      default:
        return;
    }
    event.preventDefault();
    // The empty corner cell is not a stop.
    if (nr === -1 && nc === -1) {
      if (event.key === 'ArrowUp') nr = r;
      else nc = c;
    }
    this.matrixPos.set({ r: nr, c: nc });
    this.host.nativeElement.querySelector<HTMLElement>(`[data-cell="${nr}:${nc}"]`)?.focus();
  }

  /** Click / Enter / Space on a header pins its row or column, on a cell both. */
  protected activateCell(r: number, c: number): void {
    const atk = POKEMON_TYPES[r];
    const def = POKEMON_TYPES[c];
    if (atk && def) this.pinCell(atk, def);
    else if (atk) this.pinAttacker(atk);
    else if (def) this.pinDefender(def);
  }

  /* ----- load the Team Builder roster ----- */
  protected async loadRoster(): Promise<void> {
    if (this.loadingTeam()) return;
    this.loadingTeam.set(true);
    this.loadNote.set(null);
    try {
      // Injected on demand: the Type Lab works offline and without a roster.
      const roster = this.injector.get(TeamBuilderService);
      await roster.ready;
      // Move data feeds the attack types of the rating — make sure it is there first.
      await roster.loadMoveInfo(roster.team().flatMap((m) => m.moves));
      const members = roster.ratedTeam();
      if (!members.length) {
        this.loadNote.set('Your Team Builder roster is empty.');
        return;
      }
      this.teamMembers.set(members.map((m) => ({ ...m, types: [...m.types] })));
      this.build.set([]);
    } finally {
      this.loadingTeam.set(false);
    }
  }

  protected setFocusType(type: PokemonType): void {
    this.focusType.set(type);
  }

  /* ----- matrix pinning ----- */
  protected pinAttacker(type: PokemonType): void {
    this.pinnedAttacker.set(this.pinnedAttacker() === type ? null : type);
  }
  protected pinDefender(type: PokemonType): void {
    this.pinnedDefender.set(this.pinnedDefender() === type ? null : type);
  }
  protected pinCell(atk: PokemonType, def: PokemonType): void {
    const same = this.pinnedAttacker() === atk && this.pinnedDefender() === def;
    this.pinnedAttacker.set(same ? null : atk);
    this.pinnedDefender.set(same ? null : def);
  }
  protected clearPins(): void {
    this.pinnedAttacker.set(null);
    this.pinnedDefender.set(null);
  }
  protected get hasPins(): boolean {
    return this.pinnedAttacker() !== null || this.pinnedDefender() !== null;
  }

  /* ----- team builder ----- */
  protected toggleBuild(type: PokemonType): void {
    const cur = this.build();
    if (cur.includes(type)) this.build.set(cur.filter((t) => t !== type));
    else if (cur.length < 2) this.build.set([...cur, type]);
    else this.build.set([cur[1]!, type]);
  }
  protected addMember(): void {
    const types = this.build();
    if (!types.length || this.teamMembers().length >= 6) return;
    this.teamMembers.update((m) => [...m, { name: '', types: [...types] }]);
    this.build.set([]);
  }
  protected removeMember(index: number): void {
    this.teamMembers.update((m) => m.filter((_, i) => i !== index));
  }
  protected clearTeam(): void {
    this.teamMembers.set([]);
    this.build.set([]);
  }

  protected cellMult(attacker: PokemonType, defender: PokemonType): number {
    return singleEffectiveness(attacker, defender);
  }

  protected cellClass(mult: number): string {
    if (mult === 0) return 'm0';
    if (mult === 0.5) return 'm05';
    if (mult === 2) return 'm2';
    return 'm1';
  }

  protected multLabel(mult: number): string {
    if (mult === 0) return 'Immune (0×)';
    if (mult === 0.25) return 'Doubly resists (¼×)';
    if (mult === 0.5) return 'Resists (½×)';
    if (mult === 2) return 'Weak (2×)';
    if (mult === 4) return 'Doubly weak (4×)';
    return `${mult}×`;
  }

  /** Multiplier label phrased from the attacker's point of view. */
  protected offenseLabel(mult: number): string {
    if (mult === 0) return 'No effect (0×)';
    if (mult === 0.5) return 'Not very effective (½×)';
    if (mult === 2) return 'Super effective (2×)';
    return `${mult}×`;
  }

  protected formatMult(mult: number): string {
    if (mult === 0.25) return '¼×';
    if (mult === 0.5) return '½×';
    return `${mult}×`;
  }

  protected setCalcAttacker(type: PokemonType): void {
    this.calcAttacker.set(type);
  }

  protected toggleCalcDefender(type: PokemonType): void {
    this.toggleIn(this.calcDefenders, type);
  }

  protected toggleDefenderType(type: PokemonType): void {
    this.toggleIn(this.defenderTypes, type);
  }

  private toggleIn(target: ReturnType<typeof signal<PokemonType[]>>, type: PokemonType): void {
    const current = target();
    if (current.includes(type)) {
      target.set(current.filter((t) => t !== type));
    } else if (current.length < 2) {
      target.set([...current, type]);
    } else {
      // Replace the oldest selection so a tap always does something useful.
      target.set([current[1]!, type]);
    }
  }
}
