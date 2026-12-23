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
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import { officialArtwork, SPRITE_BASE } from '../../../core/api/pokeapi-endpoints';
import { SpeciesNamesService } from '../../../core/api/species-names';
import { baseStatsOf, pickAbility } from '../../../core/battle/battler-factory';
import { LocaleNumberPipe } from '../../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { titleCase } from '../../../core/ui/format';
import { StatusBadgeComponent } from '../../../core/ui/status-badge/status-badge';
import { TypeBadgeComponent } from '../../../core/ui/type-badge/type-badge';
import { natureByName } from '../../../core/utils/natures';
import { quickStats, type StatKey } from '../../../core/utils/stat-calculator';
import { abilityById, isAbilityId, itemName } from '../../../game/engine';
import { happinessOf, hearts } from '../../../game/rpg/happiness';
import { xpProgress } from '../../../game/rpg/xp';
import { IndividualService, type MoveInfo } from '../state/individual.service';
import { MoveCardComponent } from './move-card';

const STATS: readonly (readonly [StatKey, string])[] = [
  ['hp', 'HP'],
  ['attack', 'Attack'],
  ['defense', 'Defense'],
  ['special-attack', 'Sp. Atk'],
  ['special-defense', 'Sp. Def'],
  ['speed', 'Speed'],
];

interface Details {
  readonly uid: string;
  readonly types: readonly string[];
  readonly stats: Record<StatKey, number> | null;
  readonly moves: readonly (MoveInfo | null)[];
}

/** Everything about one Pokémon of the team or the box, with paging through its neighbours. */
@Component({
  selector: 'pv-mon-summary',
  host: { '(keydown)': 'onKey($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, LocaleNumberPipe, TypeBadgeComponent, StatusBadgeComponent, MoveCardComponent],
  template: `
    @if (mon(); as m) {
      <section class="sum" aria-labelledby="sum-title">
        <div class="row nav">
          <button type="button" class="btn-s prev" [disabled]="count() < 2" [attr.aria-label]="'Previous Pokémon' | t" (click)="page(-1)">‹</button>
          <p class="sub" aria-hidden="true">{{ at() + 1 }} / {{ count() }}</p>
          <button type="button" class="btn-s next" [disabled]="count() < 2" [attr.aria-label]="'Next Pokémon' | t" (click)="page(1)">›</button>
          <button type="button" class="btn-s close" data-pad-back (click)="closed.emit()">{{ 'Close' | t }}</button>
        </div>

        <header class="hero">
          <img decoding="async" class="art" [src]="art()" (error)="artFailed.set(true)" alt="" width="160" height="160" />
          <div class="who">
            <h2 class="title" id="sum-title">{{ name() }} <span class="sub">{{ 'Lv{0}' | t: [m.level] }}</span></h2>
            <!-- says who is up after paging -->
            <p class="sr-only" role="status">{{ '{0} · Lv{1}' | t: [name(), m.level] }}</p>
            @if (m.nickname) { <p class="sub">{{ species() }}</p> }
            <p class="row">
              <span class="sub">#{{ m.dexId }}</span>
              @for (t of details()?.types ?? []; track t) { <pv-type-badge [type]="$any(t)" /> }
              @if (m.status !== 'none') { <pv-status-badge [status]="m.status" /> }
              @if (m.shiny) { <span class="shiny">✨ {{ 'Shiny' | t }}</span> }
            </p>
            <div class="xp">
              <span class="bar" role="progressbar" [attr.aria-label]="'XP of {0}' | t: [name()]" aria-valuemin="0" aria-valuemax="100" [attr.aria-valuenow]="xp().pct"><span [style.width.%]="xp().pct"></span></span>
              <p class="sub">{{ 'XP: {0}' | t: [(m.xp | pvNumber)] }} · {{ '{0} to next' | t: [xp().span - xp().into] }}</p>
            </div>
            <p class="friendship" role="img" [attr.aria-label]="'Friendship {0} of 5' | t: [friendship()]">@for (n of HEARTS; track n) {<span [class.full]="n <= friendship()">♥&#xFE0E;</span>}</p>
            <p class="sub">{{ m.heldItem ? ('Holding: {0}' | t: [item()] : true) : ('Holding nothing' | t) }}</p>
          </div>
        </header>

        <div class="traits">
          <div>
            <h3 class="label">{{ 'Nature' | t }}</h3>
            <p><strong>{{ nature().name | t }}</strong></p>
            <p class="sub">
              @if (nature().increased; as up) {
                {{ 'Raises {0}, lowers {1}' | t: [statName(up), statName(nature().decreased!)] : true }}
              } @else {
                {{ 'No effect on stats' | t }}
              }
            </p>
          </div>
          <div>
            <h3 class="label">{{ 'Ability' | t }}</h3>
            @if (ability(); as a) {
              <p><strong>{{ a.name | t }}</strong></p>
              <p class="sub">{{ a.blurb | t }}</p>
            } @else {
              <p class="sub">{{ 'No ability with an effect in battle' | t }}</p>
            }
          </div>
        </div>

        <h3 class="label">{{ 'Stats' | t }}</h3>
        @if (bars(); as list) {
          <dl class="stats">
            @for (s of list; track s.key) {
              <div [class.up]="s.mark === 1" [class.down]="s.mark === -1">
                <dt>{{ s.label | t }}
                  @if (s.mark) { <span class="mark"><span aria-hidden="true">{{ s.mark > 0 ? '▲' : '▼' }}</span><span class="sr-only">{{ (s.mark > 0 ? 'raised by nature' : 'lowered by nature') | t }}</span></span> }
                </dt>
                <dd><span class="val">{{ s.key === 'hp' ? m.currentHp + '/' + s.value : s.value }}</span><span class="bar" aria-hidden="true"><span [style.width.%]="s.pct"></span></span></dd>
              </div>
            }
          </dl>
        } @else {
          <p class="sub">{{ (details() ? 'Stats are unavailable offline.' : 'Loading…') | t }}</p>
        }

        <h3 class="label">{{ 'Moves' | t }}</h3>
        <ul class="moves">
          @for (slug of m.moves ?? []; track slug; let i = $index) {
            <li><pv-move-card [slug]="slug" [info]="details()?.moves?.[i]" [pp]="m.pp?.[i] ?? details()?.moves?.[i]?.move?.pp ?? null" /></li>
          } @empty {
            <li class="sub">{{ (details() ? 'Moves appear once their data has loaded (online).' : 'Loading…') | t }}</li>
          }
        </ul>
      </section>
    }
  `,
  styleUrl: './individual.scss',
  styles: `
    .sum { display: grid; gap: 0.6rem; min-width: 0; }
    .nav { justify-content: flex-start; }
    .close { margin-left: auto; }
    .hero { display: grid; gap: 0.5rem 0.9rem; grid-template-columns: minmax(0, 7rem) minmax(0, 1fr); align-items: center; }
    .art { width: 100%; height: auto; aspect-ratio: 1; object-fit: contain; }
    .who { display: grid; gap: 0.3rem; min-width: 0; }
    .shiny { font-size: 0.8rem; font-weight: 700; color: var(--accent-3); }
    .bar { display: block; height: 6px; border-radius: 999px; background: rgba(0, 0, 0, 0.35); overflow: hidden; }
    .bar > span { display: block; height: 100%; background: linear-gradient(90deg, var(--accent), var(--accent-2)); }
    .label { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--accent-3); }
    .traits { display: grid; gap: 0.6rem; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); }
    .stats { display: grid; gap: 0.2rem; }
    .stats > div { display: grid; grid-template-columns: 7.5rem minmax(0, 1fr); gap: 0.6rem; align-items: center; }
    .stats dt { font-size: 0.82rem; }
    .stats dd { display: grid; grid-template-columns: 4.5rem minmax(0, 1fr); gap: 0.5rem; align-items: center; }
    .val { font-weight: 700; font-size: 0.85rem; font-variant-numeric: tabular-nums; text-align: right; }
    .mark { font-weight: 800; }
    .up .mark { color: #ff9a9a; }
    .down .mark { color: #8fc4ff; }
    @media (min-width: 768px) {
      .hero { grid-template-columns: 10rem minmax(0, 1fr); }
    }
  `,
})
export class MonSummaryComponent {
  private readonly individuals = inject(IndividualService);
  private readonly names = inject(SpeciesNamesService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  /** The list paged through (party or box), and where to start. */
  readonly uids = input.required<readonly string[]>();
  readonly start = input(0);
  readonly closed = output<void>();

  protected readonly at = linkedSignal(() => this.start());
  protected readonly count = computed(() => this.uids().length);
  protected readonly uid = computed(() => this.uids()[this.at()] ?? '');
  protected readonly mon = computed(() => this.individuals.find(this.uid()));
  private readonly loaded = signal<Details | null>(null);
  /** Null while loading, also right after paging. */
  protected readonly details = computed(() => (this.loaded()?.uid === this.uid() ? this.loaded() : null));
  protected readonly artFailed = linkedSignal({ source: () => this.uid(), computation: () => false });

  constructor() {
    effect(() => {
      const uid = this.uid();
      untracked(() => void this.load(uid));
    });
    afterNextRender(() => this.host.querySelector<HTMLElement>('.close')?.focus(), { injector: this.injector });
  }

  private async load(uid: string): Promise<void> {
    const mon = await this.individuals.ensure(uid);
    if (!mon) return;
    const dto = await this.individuals.dto(mon.species);
    const moves = await Promise.all((mon.moves ?? []).map((s) => this.individuals.moveInfo(s)));
    if (uid !== this.uid()) return;
    this.loaded.set({
      uid,
      moves,
      types: [...(dto?.types ?? [])].sort((a, b) => a.slot - b.slot).map((t) => t.type.name),
      stats: dto?.stats ? quickStats(baseStatsOf(dto), mon.level, natureByName(mon.nature ?? '')) : null,
    });
    // a Pokémon from before abilities were stored, whose species has none the engine models
    this.fallbackAbility.set(dto?.abilities && !mon.ability ? undefined : pickAbility({ abilities: dto?.abilities ?? [] }));
  }

  private readonly fallbackAbility = signal<string | undefined>(undefined);

  protected readonly species = computed(() => this.names.name(this.mon()?.species ?? ''));
  protected readonly name = computed(() => {
    const nick = this.mon()?.nickname;
    return nick ? titleCase(nick) : this.species();
  });
  protected readonly art = computed(() => {
    const m = this.mon();
    if (!m) return '';
    if (this.artFailed()) return `${SPRITE_BASE}/pokemon/${m.shiny ? 'shiny/' : ''}${m.dexId}.png`;
    return officialArtwork(m.dexId, m.shiny);
  });
  protected readonly xp = computed(() => xpProgress(this.mon()?.xp ?? 0, this.mon()?.level ?? 1));
  protected readonly HEARTS = [1, 2, 3, 4, 5];
  protected readonly friendship = computed(() => hearts(happinessOf(this.mon() ?? {})));
  protected readonly item = computed(() => itemName(this.mon()?.heldItem));
  protected readonly nature = computed(() => natureByName(this.mon()?.nature ?? ''));
  protected readonly ability = computed(() => {
    const id = this.mon()?.ability ?? this.fallbackAbility();
    return id && isAbilityId(id) ? abilityById(id) : undefined;
  });
  protected readonly bars = computed(() => {
    const stats = this.details()?.stats;
    if (!stats) return null;
    const top = Math.max(...Object.values(stats));
    const n = this.nature();
    return STATS.map(([key, label]) => ({
      key,
      label,
      value: stats[key],
      pct: Math.round((stats[key] / top) * 100),
      mark: n.increased === key ? 1 : n.decreased === key ? -1 : 0,
    }));
  });

  protected statName(key: StatKey): string {
    return STATS.find(([k]) => k === key)![1];
  }

  protected page(step: number): void {
    const n = this.count();
    if (n > 1) this.at.update((i) => (i + step + n) % n);
  }

  protected onKey(e: KeyboardEvent): void {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    this.page(e.key === 'ArrowLeft' ? -1 : 1);
  }
}
