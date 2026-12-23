/**
 * Puzzle 4: walk from one species to another, each step matching in two different features.
 * Every feature of the current species, the goal and the candidates is on screen, so nothing has
 * to be known by heart.
 *
 * Outputs: `action` = one DaybookAction for the reducer; `announce` = a translated sentence for
 * the page's live region. The shell renders "Give up", the score stamp and "Next puzzle".
 */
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
  output,
  signal,
  untracked,
} from '@angular/core';
import { SPRITE_BASE } from '../../../core/api/pokeapi-endpoints';
import { SpeciesNamesService } from '../../../core/api/species-names';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon/icon';
import { normalizePokemonQuery, searchDexEntries } from '../../../core/utils/search';
import {
  BRIDGE_FEATURES,
  BRIDGE_PAR,
  MAX_LINKS,
  MIN_SHARED,
  bridgeCandidates,
  filterCandidates,
  linksUsed,
  sharedFeatures,
  shortestPath,
  type BridgeFeature,
} from '../../../game/modes/daybook/bridge';
import type { BridgeState, DaybookAction } from '../../../game/modes/daybook/types';
import { DaybookAssets, type DaybookData } from '../daybook-assets';
import { speciesLabel } from '../species-search';
import { FEATURE_NAMES, GOAL_FILTERS, featureWords, sharedWords } from './bridge-features';

/** Candidate rows rendered at first and added per "Show more". */
export const PAGE_SIZE = 30;

@Component({
  selector: 'pv-daybook-bridge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent],
  templateUrl: './bridge.html',
  styleUrl: './bridge.scss',
})
export class BridgePuzzleComponent {
  private readonly assets = inject(DaybookAssets);
  private readonly names = inject(SpeciesNamesService);
  private readonly i18n = inject(I18nService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly state = input.required<BridgeState>();
  readonly data = input.required<DaybookData>();
  readonly action = output<DaybookAction>();
  readonly announce = output<string>();

  protected readonly filters = BRIDGE_FEATURES;
  protected readonly filterNames = GOAL_FILTERS;
  protected readonly par = BRIDGE_PAR;

  protected readonly query = signal('');
  protected readonly wanted = signal<readonly BridgeFeature[]>([]);
  protected readonly shown = signal(PAGE_SIZE);

  protected readonly open = computed(() => this.state().status === 'open');
  protected readonly links = computed(() => linksUsed(this.state().path));
  /** A solved path holds the goal, which is not a pick. */
  protected readonly spent = computed(() => this.open() && this.links() >= MAX_LINKS - 1);

  private readonly current = computed(() => this.state().path[this.state().path.length - 1]!);
  protected readonly goal = computed(() => this.node(this.state().goal));
  protected readonly trail = computed(() => this.steps(this.state().path));
  protected readonly currentName = computed(() => this.name(this.current()));

  /** Feature by feature: where the current species stands against the goal. */
  protected readonly compare = computed(() => {
    const here = this.mon(this.current());
    const there = this.mon(this.state().goal);
    const shared = sharedFeatures(here, there);
    return BRIDGE_FEATURES.map((feature) => ({
      feature,
      label: FEATURE_NAMES[feature],
      mine: this.words(featureWords(here, feature)),
      goals: this.words(featureWords(there, feature)),
      match: shared.includes(feature),
    }));
  });
  protected readonly matches = computed(() => this.compare().filter((row) => row.match).length);
  protected readonly needed = MIN_SHARED;

  private readonly candidates = computed(() =>
    this.open() && !this.spent()
      ? bridgeCandidates(this.data().traits, this.state().path, this.state().goal)
      : [],
  );
  protected readonly total = computed(() => this.candidates().length);
  private readonly found = computed(() => {
    const list = filterCandidates(this.candidates(), this.wanted());
    const query = normalizePokemonQuery(this.query());
    if (!query) return list;
    this.names.loaded();
    const byId = new Map(list.map((c) => [c.id, c]));
    return searchDexEntries(
      list.map((c) => this.mon(c.id)),
      query,
      list.length,
      (mon) => this.names.searchKeys(mon.id),
    ).map((mon) => byId.get(mon.id)!);
  });
  protected readonly count = computed(() => this.found().length);
  protected readonly rows = computed(() => {
    const here = this.mon(this.current());
    return this.found()
      .slice(0, this.shown())
      .map((c) => {
        const mon = this.mon(c.id);
        return {
          id: c.id,
          name: this.name(c.id),
          sprite: `${SPRITE_BASE}/pokemon/${c.id}.png`,
          shared: c.shared.map((feature) => ({
            label: FEATURE_NAMES[feature],
            words: this.words(sharedWords(here, mon, feature)),
          })),
          goal: c.goalShared.map((feature) => this.i18n.t(FEATURE_NAMES[feature])).join(', '),
        };
      });
  });

  /** Why a species the player searched for is not among the candidates. */
  protected readonly miss = computed(() => {
    const query = normalizePokemonQuery(this.query());
    if (!query || this.count() > 0) return null;
    this.names.loaded();
    const [mon] = searchDexEntries(this.data().traits, query, 1, (m) =>
      this.names.searchKeys(m.id),
    );
    if (!mon) return this.i18n.t('No Pokémon found');
    const name = this.name(mon.id);
    const current = this.currentName();
    if (mon.id === this.state().goal) {
      return this.i18n.t('{0} is the goal. It joins by itself once you are one step away.', [name]);
    }
    if (this.state().path.includes(mon.id)) {
      return this.i18n.t('{0} is already in your chain.', [name]);
    }
    const shared = sharedFeatures(this.mon(this.current()), mon);
    if (shared.length >= MIN_SHARED) return this.i18n.t('No candidates match your filters.');
    return shared.length
      ? this.i18n.t('{0} only matches {1} in: {2}.', [
          name,
          current,
          this.i18n.t(FEATURE_NAMES[shared[0]!]),
        ])
      : this.i18n.t('{0} has nothing in common with {1}.', [name, current]);
  });

  /** A shortest way, shown after giving up or after a long way round. */
  protected readonly shortest = computed(() => {
    const { status, start, goal } = this.state();
    if (status === 'open' || (status === 'solved' && this.links() <= BRIDGE_PAR)) return null;
    return this.steps(shortestPath(this.data().traits, start, goal));
  });

  private length: number | null = null;

  constructor() {
    void this.names.load();
    effect(() => {
      const length = this.state().path.length;
      const status = this.state().status;
      untracked(() => {
        const before = this.length;
        this.length = length;
        if (before === null || before === length) return;
        this.query.set('');
        this.wanted.set([]);
        this.shown.set(PAGE_SIZE);
        this.announce.emit(this.moved(before < length, status === 'solved'));
        // The picked row is gone; go to the species that is current now.
        afterNextRender(
          () => this.host.nativeElement.querySelector<HTMLElement>('[data-current]')?.focus(),
          { injector: this.injector },
        );
      });
    });
  }

  protected art(id: number): string | null | undefined {
    return this.assets.art(id)();
  }

  protected pick(id: number): void {
    this.action.emit({ t: 'stepTo', id });
  }

  protected undo(): void {
    this.action.emit({ t: 'undo' });
  }

  protected type(value: string): void {
    this.query.set(value);
    this.shown.set(PAGE_SIZE);
  }

  protected toggle(feature: BridgeFeature): void {
    this.wanted.update((list) =>
      list.includes(feature) ? list.filter((f) => f !== feature) : [...list, feature],
    );
    this.shown.set(PAGE_SIZE);
  }

  protected more(): void {
    this.shown.update((n) => n + PAGE_SIZE);
  }

  /** Hide a sprite that cannot be loaded, so the row keeps its text only. */
  protected broken(event: Event): void {
    (event.target as HTMLElement).style.visibility = 'hidden';
  }

  private moved(added: boolean, solved: boolean): string {
    if (solved) return this.i18n.t('Bridge complete in {0} links.', [this.links()]);
    if (!added) return this.i18n.t('Step removed. Back at {0}.', [this.currentName()]);
    const path = this.state().path;
    const shared = sharedFeatures(this.mon(path[path.length - 2]!), this.mon(this.current()));
    return this.i18n.t('{0} matches in {1} features. Step {2}.', [
      this.currentName(),
      shared.length,
      this.links(),
    ]);
  }

  private mon(id: number) {
    return this.data().traits[id - 1]!;
  }

  private name(id: number): string {
    this.names.loaded();
    return speciesLabel(this.mon(id).name, this.names, this.i18n.isGerman());
  }

  private words(words: readonly string[]): string {
    return words.map((word) => this.i18n.t(word)).join(', ');
  }

  private node(id: number) {
    const mon = this.mon(id);
    return {
      id,
      name: this.name(id),
      features: BRIDGE_FEATURES.map((feature) => ({
        label: FEATURE_NAMES[feature],
        words: this.words(featureWords(mon, feature)),
      })),
    };
  }

  /** The species of a path, each with what links it to the one before. */
  private steps(path: readonly number[]) {
    return path.map((id, i) => ({
      id,
      name: this.name(id),
      sprite: `${SPRITE_BASE}/pokemon/${id}.png`,
      via: i
        ? sharedFeatures(this.mon(path[i - 1]!), this.mon(id))
            .map((feature) => this.i18n.t(FEATURE_NAMES[feature]))
            .join(', ')
        : '',
      goal: id === this.state().goal,
    }));
  }
}
