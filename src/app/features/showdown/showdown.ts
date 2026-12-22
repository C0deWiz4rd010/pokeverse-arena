import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { endpoints, officialArtwork } from '../../core/api/pokeapi-endpoints';
import type { PokemonDto } from '../../core/dto/pokeapi.dto';
import { SaveService } from '../../core/storage/save.service';
import { asCount } from '../../core/storage/guards';
import { HapticsService } from '../../core/haptics/haptics.service';
import { ToastService } from '../../core/ui/toast/toast.service';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { StateComponent } from '../../core/ui/state/state';
import { TypeBadgeComponent } from '../../core/ui/type-badge/type-badge';
import {
  SHOWDOWN_STATS,
  type ShowdownMon,
  type ShowdownStat,
  decisiveStat,
  distinctIds,
  isCorrect,
  shareText,
  statValue,
} from '../../game/showdown/showdown-logic';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { LocaleNumberPipe, TranslatePartsPipe } from '../../core/i18n/i18n.pipes';
import { SpeciesNamePipe } from '../../core/api/species-names';

const MAX_ID = 1025;

type Phase = 'intro' | 'loading' | 'playing' | 'reveal' | 'over' | 'error';

/**
 * Stat Showdown — a fast, swipe/tap "higher-or-lower" duel. Two Pokémon appear;
 * guess which wins the highlighted base stat. Correct picks build a streak, one
 * miss ends the run. Fully mobile-first: stacked cards on phones, side-by-side
 * on desktop, arrow keys on hardware keyboards.
 */
@Component({
  selector: 'pv-showdown',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    TranslatePartsPipe,
    LocaleNumberPipe,
    SpeciesNamePipe,
    PageHeaderComponent,
    TypeBadgeComponent,
    StateComponent,
  ],
  host: { '(document:keydown)': 'onKey($event)' },
  template: `
    <pv-page-header
      [title]="'Stat Showdown' | t"
      [subtitle]="'Higher or lower — guess the stronger stat' | t"
      icon="dices"
    />

    @if (phase() === 'intro') {
      <section class="intro glass">
        <p class="lead">
          {{ 'Two Pokémon. One stat. Pick the winner and stack your streak.' | t }}
        </p>
        <ul class="rules">
          <li>{{ '🎯 Tap the Pokémon you think wins the highlighted stat.' | t }}</li>
          <li>{{ '🔥 Every correct pick grows your streak.' | t }}</li>
          <li>{{ '💥 One miss ends the run — ties always count for you.' | t }}</li>
        </ul>
        <p class="best">
          @for (p of 'Best streak: {0}' | tParts: [best()]; track $index) {
            @if (p.slot) {
              <strong>{{ p.text }}</strong>
            } @else {
              {{ p.text }}
            }
          }
        </p>
        <button class="btn btn-primary big" type="button" (click)="start()">
          {{ 'Start Showdown' | t }}
        </button>
      </section>
    }

    @if (phase() === 'error') {
      <pv-state
        kind="error"
        [title]="'Could not load the next round' | t"
        [text]="'Check your connection and try again.' | t"
        [actionLabel]="'Try again' | t"
        (action)="retry()"
      />
    } @else if (phase() !== 'intro') {
      <div class="hud">
        <span class="chip"
          >{{ '🔥 Streak' | t }} <strong>{{ streak() }}</strong></span
        >
        <span class="chip"
          >{{ '🏅 Best' | t }} <strong>{{ best() }}</strong></span
        >
      </div>

      <div class="prompt">
        @for (p of 'Which has the {0}?' | tParts: [stat().label] : true; track $index) {
          @if (p.slot) {
            <span class="stat-label">{{ p.text }}?</span>
          } @else if (p.text.trim() !== '?') {
            <span class="q">{{ p.text }}</span>
          }
        }
      </div>

      <div class="arena" [class.revealing]="phase() === 'reveal' || phase() === 'over'">
        @for (side of sides; track side) {
          @if (mon(side); as m) {
            <button
              class="card glass"
              type="button"
              [class.picked]="picked() === side"
              [class.win]="revealed() && sideWins(side)"
              [class.lose]="revealed() && !sideWins(side)"
              [disabled]="phase() !== 'playing'"
              (click)="pick(side)"
            >
              <img
                class="art"
                [src]="m.artwork"
                [alt]="m.name | pvSpecies"
                loading="eager"
                decoding="async"
              />
              <span class="mon-name">{{ m.name | pvSpecies }}</span>
              <span class="types">
                @for (t of m.types; track t) {
                  <pv-type-badge [type]="t" />
                }
              </span>
              @if (revealed()) {
                <span class="value" [class.hi]="sideWins(side)">{{ valueOf(m) | pvNumber }}</span>
              } @else {
                <span class="tap-hint">{{ 'Tap to pick' | t }}</span>
              }
            </button>
          } @else {
            <div class="card glass skeleton"><span class="spin"></span></div>
          }
        }
        <div class="vs" aria-hidden="true">{{ 'VS' | t }}</div>
      </div>

      @if (phase() === 'over') {
        <section class="over glass">
          <h2>{{ streak() > 0 ? ('Run over!' | t) : ('So close!' | t) }}</h2>
          <p class="final">
            @for (p of 'You reached a streak of {0}.' | tParts: [streak()]; track $index) {
              @if (p.slot) {
                <strong>{{ p.text }}</strong>
              } @else {
                {{ p.text }}
              }
            }
          </p>
          @if (newBest()) {
            <p class="record">{{ '🏆 New personal best!' | t }}</p>
          }
          <div class="over-actions">
            <button class="btn btn-primary" type="button" (click)="start()">
              {{ 'Play again' | t }}
            </button>
            <button class="btn" type="button" (click)="share()">{{ 'Share' | t }}</button>
          </div>
        </section>
      }
    }
  `,
  styleUrl: './showdown.scss',
})
export class ShowdownComponent {
  private readonly api = inject(PokeApiClient);
  private readonly save = inject(SaveService);
  private readonly haptics = inject(HapticsService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.token++; // drop any round still loading
      clearTimeout(this.timer);
    });
  }

  protected readonly sides = ['left', 'right'] as const;

  protected readonly phase = signal<Phase>('intro');
  protected readonly left = signal<ShowdownMon | null>(null);
  protected readonly right = signal<ShowdownMon | null>(null);
  protected readonly stat = signal<ShowdownStat>(SHOWDOWN_STATS[0]!);
  protected readonly streak = signal(0);
  protected readonly best = signal(this.save.read('showdown-best', 0, asCount));
  protected readonly picked = signal<'left' | 'right' | null>(null);
  protected readonly newBest = signal(false);

  private token = 0;

  protected mon(side: 'left' | 'right'): ShowdownMon | null {
    return side === 'left' ? this.left() : this.right();
  }

  protected revealed(): boolean {
    return this.phase() === 'reveal' || this.phase() === 'over';
  }

  protected sideWins(side: 'left' | 'right'): boolean {
    const l = this.left();
    const r = this.right();
    if (!l || !r) return false;
    const lv = statValue(l, this.stat().key);
    const rv = statValue(r, this.stat().key);
    if (lv === rv) return true; // tie: both glow
    return side === 'left' ? lv > rv : rv > lv;
  }

  protected valueOf(m: ShowdownMon): number {
    return statValue(m, this.stat().key);
  }

  /** The best streak when this run started (for the end-of-run "new best" banner). */
  private runStartBest = 0;

  protected async start(): Promise<void> {
    this.streak.set(0);
    this.newBest.set(false);
    this.runStartBest = this.best();
    this.haptics.fire('select');
    await this.loadRound();
  }

  protected async retry(): Promise<void> {
    await this.loadRound();
  }

  protected onKey(e: KeyboardEvent): void {
    if (this.phase() !== 'playing') return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      this.pick('left');
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      this.pick('right');
    }
  }

  protected pick(side: 'left' | 'right'): void {
    if (this.phase() !== 'playing') return;
    const l = this.left();
    const r = this.right();
    if (!l || !r) return;

    this.picked.set(side);
    const correct = isCorrect(side, l, r, this.stat().key);
    this.phase.set('reveal');

    if (correct) {
      this.haptics.fire('success');
      this.streak.update((s) => s + 1);
      // Save a record the moment it is set — leaving or a network error must not lose it.
      if (this.streak() > this.best()) {
        this.best.set(this.streak());
        this.save.write('showdown-best', this.streak());
      }
      this.timer = setTimeout(() => void this.loadRound(), 1150);
    } else {
      this.haptics.fire('error');
      this.newBest.set(this.streak() > this.runStartBest);
      this.timer = setTimeout(() => this.phase.set('over'), 900);
    }
  }

  protected async share(): Promise<void> {
    const text = shareText(this.streak(), this.best(), (key, params) => this.i18n.t(key, params));
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ text });
      } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        this.toast.show({ title: 'Copied to clipboard', icon: 'copy', kind: 'info' });
      }
    } catch {
      /* user dismissed the share sheet — nothing to do */
    }
  }

  private async loadRound(): Promise<void> {
    const run = ++this.token;
    this.phase.set('loading');
    this.picked.set(null);
    this.left.set(null);
    this.right.set(null);
    const preferred = SHOWDOWN_STATS[Math.floor(Math.random() * SHOWDOWN_STATS.length)]!;

    let a: ShowdownMon;
    let second: ShowdownMon;
    try {
      // Two different species from the start; each side retries without ever landing on
      // the other one (offline fallbacks are two different Pokémon, too).
      const [idA, idB] = distinctIds(MAX_ID);
      a = await this.fetchMon(idA, 25, null);
      second = await this.fetchMon(idB, 133, a.id);
    } catch {
      // Offline with nothing cached: surface a retry instead of hanging on the spinner.
      if (run === this.token) this.phase.set('error');
      return;
    }

    if (run !== this.token) return; // a newer round superseded this one
    // Never a Pokémon against itself, and never a dead-even stat (a tie would be a free point).
    const stat = a.id === second.id ? null : decisiveStat(a, second, preferred);
    if (!stat) {
      this.phase.set('error');
      return;
    }
    this.stat.set(stat);
    this.left.set(a);
    this.right.set(second);
    this.phase.set('playing');
  }

  /**
   * Fetch a fighter: the wanted id first, then random others (never `exclude`), then a fixed
   * fallback id. Throws when nothing can be loaded.
   */
  private async fetchMon(
    wanted: number,
    fallback: number,
    exclude: number | null,
  ): Promise<ShowdownMon> {
    let id = wanted;
    for (let attempt = 0; attempt < 6; attempt++) {
      if (id !== exclude) {
        try {
          const dto = await this.api.get<PokemonDto>(endpoints.pokemon(id));
          return this.toMon(dto);
        } catch {
          /* transient miss — try another id */
        }
      }
      id = 1 + Math.floor(Math.random() * MAX_ID);
    }
    const last = fallback === exclude ? (fallback === 25 ? 133 : 25) : fallback;
    const dto = await this.api.get<PokemonDto>(endpoints.pokemon(last));
    return this.toMon(dto);
  }

  private toMon(dto: PokemonDto): ShowdownMon {
    const stats = {
      hp: 0,
      attack: 0,
      defense: 0,
      'special-attack': 0,
      'special-defense': 0,
      speed: 0,
    } as ShowdownMon['stats'];
    let bst = 0;
    for (const s of dto.stats) {
      const key = s.stat.name as keyof ShowdownMon['stats'];
      if (key in stats) stats[key] = s.base_stat;
      bst += s.base_stat;
    }
    return {
      id: dto.id,
      name: dto.name,
      artwork: officialArtwork(dto.id),
      types: dto.types.map((t) => t.type.name),
      stats,
      bst,
    };
  }
}
