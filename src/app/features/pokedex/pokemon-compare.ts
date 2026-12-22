import { ModalDirective } from '../../core/ui/modal/modal';
import { StateComponent } from '../../core/ui/state/state';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { PokedexDetailService, type QuickDetail } from './pokedex-detail.service';
import { TypeBadgeComponent } from '../../core/ui/type-badge/type-badge';
import { IconComponent } from '../../core/ui/icon/icon';
import { padId } from '../../core/ui/format';
import { officialArtwork } from '../../core/api/pokeapi-endpoints';
import { defensiveProfile, POKEMON_TYPES, type PokemonType } from '../../core/utils/type-chart';
import type { StatKey } from '../../core/utils/stat-calculator';
import {
  RADAR_RINGS,
  RADAR_STATS,
  RADAR_VIEWBOX,
  labelPoint,
  radarPoint,
  shapePoints,
} from '../../core/ui/stat-radar/radar-geometry';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { SpeciesNamePipe } from '../../core/api/species-names';

/** Distinct polygon colors for up to four compared Pokémon. */
const COMPARE_COLORS = ['#6ce0ff', '#ff5d73', '#ffd166', '#56e39f'];

const STAT_ROWS: { key: StatKey; label: string }[] = [
  { key: 'hp', label: 'HP' },
  { key: 'attack', label: 'Attack' },
  { key: 'defense', label: 'Defense' },
  { key: 'special-attack', label: 'Sp. Atk' },
  { key: 'special-defense', label: 'Sp. Def' },
  { key: 'speed', label: 'Speed' },
];

/** Side-by-side comparison overlay for 2–4 Pokémon. */
@Component({
  selector: 'pv-pokemon-compare',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    SpeciesNamePipe,
    RouterLink,
    TypeBadgeComponent,
    IconComponent,
    ModalDirective,
    StateComponent,
  ],
  template: `
    <div class="backdrop" role="presentation" data-keep-live (click)="close.emit()"></div>
    <div
      class="panel"
      role="dialog"
      [attr.aria-label]="'Compare Pokémon' | t"
      pvModal
      (pvModalClose)="close.emit()"
    >
      <header class="head">
        <h2>{{ 'Compare' | t }}</h2>
        <button class="x" type="button" (click)="close.emit()" [attr.aria-label]="'Close' | t">
          <pv-icon name="x" />
        </button>
      </header>

      @if (loading()) {
        <p class="loading" role="status">{{ 'Loading…' | t }}</p>
      } @else if (!mons().length) {
        <pv-state
          kind="error"
          [card]="false"
          [title]="'Could not load these Pokémon' | t"
          [text]="'Check your connection and try again.' | t"
          [actionLabel]="'Try again' | t"
          (action)="reload()"
        />
      } @else {
        @if (failedCount() > 0) {
          <p class="partial" role="status">
            {{ 'Some Pokémon could not be loaded and are missing here.' | t }}
            <button class="link" type="button" (click)="reload()">{{ 'Try again' | t }}</button>
          </p>
        }
        <!-- overlaid stat radars: one polygon per Pokémon, color-coded -->
        <div class="radar-wrap">
          <svg
            class="radar"
            [attr.viewBox]="viewBox"
            role="img"
            [attr.aria-label]="'Overlaid stat radars' | t"
          >
            @for (ring of rings; track $index) {
              <polygon class="ring" [attr.points]="ring" />
            }
            @for (r of radarStats; track r.key; let i = $index) {
              <line class="axis" x1="90" y1="86" [attr.x2]="axisPt(i).x" [attr.y2]="axisPt(i).y" />
              <text class="lbl" [attr.x]="lblPt(i).x" [attr.y]="lblPt(i).y" text-anchor="middle">
                {{ r.label | t }}
              </text>
            }
            @for (m of mons(); track m.id; let i = $index) {
              <polygon
                class="shape"
                [attr.points]="shape(m)"
                [attr.stroke]="color(i)"
                [style.fill]="fill(i)"
              />
            }
          </svg>
          <div class="legend">
            @for (m of mons(); track m.id; let i = $index) {
              <span class="leg"><i [style.background]="color(i)"></i>{{ m.name | pvSpecies }}</span>
            }
          </div>
        </div>

        <div class="table" [style.--cols]="mons().length">
          <!-- header row -->
          <div class="corner"></div>
          @for (m of mons(); track m.id) {
            <div class="mon-head">
              <button
                class="rm"
                type="button"
                (click)="removeId.emit(m.id)"
                [attr.aria-label]="'Remove {0}' | t: [m.name | pvSpecies]"
              >
                <pv-icon name="x" />
              </button>
              <a [routerLink]="['/pokemon', m.id]"
                ><img decoding="async" [src]="art(m)" [alt]="m.name | pvSpecies"
              /></a>
              <strong>{{ m.name | pvSpecies }}</strong>
              <span class="num">{{ padId(m.id) }}</span>
              <div class="types">
                @for (t of m.types; track t) {
                  <pv-type-badge [type]="t" size="sm" />
                }
              </div>
            </div>
          }

          <!-- stat rows -->
          @for (r of statRows; track r.key) {
            <div class="row-label">{{ r.label | t }}</div>
            @for (m of mons(); track m.id) {
              <div class="cell" [class.best]="m.stats[r.key] === maxStat(r.key)">
                <span class="v">{{ m.stats[r.key] }}</span>
                <span class="bar"
                  ><span class="fill" [style.width.%]="pct(m.stats[r.key])"></span
                ></span>
              </div>
            }
          }

          <!-- BST -->
          <div class="row-label bst">{{ 'BST' | t }}</div>
          @for (m of mons(); track m.id) {
            <div class="cell bst" [class.best]="m.baseStatTotal === maxBst()">
              <strong>{{ m.baseStatTotal }}</strong>
            </div>
          }

          <!-- weaknesses -->
          <div class="row-label">{{ 'Weak to' | t }}</div>
          @for (m of mons(); track m.id) {
            <div class="cell weak">
              @for (t of weaknesses(m); track t) {
                <pv-type-badge [type]="t" size="sm" />
              }
            </div>
          }
        </div>
      }
    </div>
  `,
  styleUrl: './pokemon-compare.scss',
})
export class PokemonCompareComponent {
  readonly ids = input.required<number[]>();
  readonly shiny = input<boolean>(false);
  readonly close = output<void>();
  readonly removeId = output<number>();

  private readonly detailSvc = inject(PokedexDetailService);
  protected readonly statRows = STAT_ROWS;
  protected readonly padId = padId;

  /* --- overlaid stat radar --- */
  protected readonly viewBox = RADAR_VIEWBOX;
  protected readonly rings = RADAR_RINGS;
  protected readonly radarStats = RADAR_STATS;

  protected axisPt(i: number): { x: number; y: number } {
    return radarPoint(i, 1);
  }
  protected lblPt(i: number): { x: number; y: number } {
    return labelPoint(i);
  }
  protected shape(m: QuickDetail): string {
    return shapePoints(m.stats);
  }
  protected color(i: number): string {
    return COMPARE_COLORS[i % COMPARE_COLORS.length]!;
  }
  /** Translucent fill derived from the stroke color. */
  protected fill(i: number): string {
    return `color-mix(in srgb, ${this.color(i)} 22%, transparent)`;
  }

  protected readonly mons = signal<QuickDetail[]>([]);
  protected readonly loading = signal(true);
  protected readonly failedCount = signal(0);
  private readonly retry = signal(0);
  /** Only the newest request may write its result (ids can change while loading). */
  private seq = 0;

  constructor() {
    effect(() => {
      const ids = this.ids();
      this.retry();
      const run = ++this.seq;
      this.loading.set(true);
      void Promise.all(ids.map((id) => this.detailSvc.load(id).catch(() => null))).then((list) => {
        if (run !== this.seq) return;
        const ok = list.filter((m): m is QuickDetail => m !== null);
        this.mons.set(ok);
        this.failedCount.set(list.length - ok.length);
        this.loading.set(false);
      });
    });
  }

  protected reload(): void {
    this.retry.update((n) => n + 1);
  }

  protected art(m: QuickDetail): string {
    return this.shiny() ? officialArtwork(m.id, true) : m.sprites.default;
  }

  protected pct(v: number): number {
    return Math.min(100, (v / 200) * 100);
  }

  protected maxStat(key: StatKey): number {
    return Math.max(...this.mons().map((m) => m.stats[key]), 0);
  }

  protected maxBst = computed(() => Math.max(...this.mons().map((m) => m.baseStatTotal), 0));

  protected weaknesses(m: QuickDetail): PokemonType[] {
    const profile = defensiveProfile(m.types);
    return POKEMON_TYPES.filter((t) => profile[t] > 1);
  }
}
