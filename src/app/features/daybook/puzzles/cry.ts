/**
 * Puzzle 2: hear a cry, name the Pokémon. Three counted tries; a fact card stands in for the
 * cry when it cannot be heard, at a lower value.
 *
 * Outputs: `action` = one DaybookAction for the reducer; `announce` = a translated sentence for
 * the page's live region. The shell renders "Give up", the score stamp and "Next puzzle".
 */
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
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { SpeciesNamesService } from '../../../core/api/species-names';
import { CryService } from '../../../core/audio/cry.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { padId, titleCase } from '../../../core/ui/format';
import { IconComponent } from '../../../core/ui/icon/icon';
import { ShortcutsService } from '../../../core/ui/keyboard';
import { TypeBadgeComponent } from '../../../core/ui/type-badge/type-badge';
import { generationOfDexId } from '../../../core/utils/dex';
import { compareGuess, isFamilyMiss } from '../../../game/modes/daybook/compare';
import { cryMisses, cryWorth, CRY_TRIES } from '../../../game/modes/daybook/score';
import type { CryState, DaybookAction, GuessFeedback } from '../../../game/modes/daybook/types';
import { DaybookAssets, type DaybookData } from '../daybook-assets';
import { SpeciesSearchComponent, speciesLabel } from '../species-search';

const GENERATION_TEXT = {
  later: 'Target: a later generation',
  earlier: 'Target: an earlier generation',
  same: 'Target: the same generation',
} as const;
const GENERATION_MARK = { later: '▲', earlier: '▼', same: '=' } as const;
const WEIGHT_TEXT = {
  heavier: 'Target is heavier',
  lighter: 'Target is lighter',
  same: 'Target is equally heavy',
} as const;

/** iOS before 18.4 cannot decode the cries. */
const playsOgg = (): boolean =>
  typeof Audio !== 'undefined' && new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';

@Component({
  selector: 'pv-daybook-cry',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, TypeBadgeComponent, SpeciesSearchComponent, RouterLink],
  templateUrl: './cry.html',
  styleUrl: './cry.scss',
  host: { '(document:keydown)': 'onKey($event)' },
})
export class CryPuzzleComponent {
  private readonly assets = inject(DaybookAssets);
  private readonly names = inject(SpeciesNamesService);
  private readonly i18n = inject(I18nService);
  private readonly shortcuts = inject(ShortcutsService);
  protected readonly audio = inject(CryService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  /** Set by "Try again" until the fetch has an answer. */
  private retried = false;

  readonly state = input.required<CryState>();
  readonly data = input.required<DaybookData>();
  readonly action = output<DaybookAction>();
  readonly announce = output<string>();

  protected readonly playable = playsOgg();
  /** Bumped to ask for the cry again after a failed load. */
  private readonly attempt = signal(0);
  protected readonly heard = signal(false);

  protected readonly open = computed(() => this.state().status === 'open');
  private readonly url = computed(() => {
    this.attempt();
    return this.assets.cry(this.state().answer);
  });
  protected readonly cryUrl = computed(() => this.url()());
  protected readonly playing = computed(() => this.audio.playing() === this.state().answer);
  protected readonly misses = computed(() => cryMisses(this.state(), this.data().traits));
  protected readonly tryNumber = computed(() => Math.min(CRY_TRIES, this.misses() + 1));
  protected readonly worth = computed(() => cryWorth(this.state(), this.data().traits));
  protected readonly target = computed(() => this.data().traits[this.state().answer - 1]!);
  protected readonly generation = computed(() => generationOfDexId(this.state().answer));
  protected readonly art = computed(() => this.assets.art(this.state().answer)());
  protected readonly name = computed(() => this.label(this.state().answer));
  protected readonly number = computed(() => padId(this.state().answer));

  /** Wrong guesses, newest first. */
  protected readonly rows = computed(() => {
    const { guesses, answer } = this.state();
    const traits = this.data().traits;
    return guesses
      .filter((id) => id !== answer)
      .map((id) => this.row(compareGuess(id, answer, traits)!))
      .reverse();
  });
  /** The miss that cost no try: the first one inside the family. */
  protected readonly freeMiss = computed(() => {
    const { guesses, answer } = this.state();
    return guesses.find((id) => isFamilyMiss(id, answer, this.data().traits)) ?? null;
  });

  private seen: number | null = null;

  constructor() {
    void this.names.load();
    inject(DestroyRef).onDestroy(() => this.audio.stop());
    effect(() => {
      const count = this.state().guesses.length;
      untracked(() => {
        const added = this.seen !== null && count > this.seen;
        this.seen = count;
        if (!added) return;
        this.announce.emit(this.result());
        // The newest row is below the fold or behind the search dock.
        if (this.open()) {
          this.afterRender(() => this.find('.misses > li')?.scrollIntoView?.({ block: 'nearest' }));
        }
      });
    });
    effect(() => {
      if (this.cryUrl() === undefined || !this.retried) return;
      this.retried = false;
      // A second failure takes the play button away again.
      this.afterRender(() => this.keepFocus('.play', '.player .btn'));
    });
  }

  protected typeLabel(type: string): string {
    return this.i18n.t(titleCase(type));
  }

  protected play(): void {
    const url = this.cryUrl();
    if (!url) return;
    this.audio.playUrl(url, this.state().answer, 0.6);
    this.heard.set(true);
  }

  protected retry(): void {
    this.retried = true;
    this.attempt.update((n) => n + 1);
    this.afterRender(() => this.keepFocus('.play'));
  }

  protected unmute(): void {
    this.audio.toggleMute();
    this.afterRender(() => this.keepFocus('.play', '.player .btn', '.swap'));
  }

  protected guess(id: number): void {
    this.action.emit({ t: 'guess', id });
  }

  protected showCard(): void {
    this.action.emit({ t: 'card' });
    this.announce.emit(this.i18n.t('Fact card shown.'));
    this.afterRender(() => this.keepFocus('.card'));
  }

  private find(selector: string): HTMLElement | null {
    return this.host.nativeElement.querySelector<HTMLElement>(selector);
  }

  private afterRender(run: () => void): void {
    afterNextRender(run, { injector: this.injector });
  }

  /** The control just used is gone: focus the first of these instead of leaving it on the body. */
  private keepFocus(...selectors: string[]): void {
    const active = document.activeElement;
    if (active && active !== document.body && this.host.nativeElement.contains(active)) return;
    for (const selector of selectors) {
      const target = this.find(selector);
      if (target) return target.focus();
    }
  }

  /** R plays the cry again, as long as there is a cry to play. */
  protected onKey(event: KeyboardEvent): void {
    if (event.key.toLowerCase() !== 'r' || !this.shortcuts.accepts(event)) return;
    if (this.state().mode !== 'audio' || !this.playable) return;
    event.preventDefault();
    this.play();
  }

  private label(id: number): string {
    this.names.loaded();
    return speciesLabel(this.data().traits[id - 1]!.name, this.names, this.i18n.isGerman());
  }

  private row(feedback: GuessFeedback) {
    return {
      ...feedback,
      name: this.label(feedback.id),
      free: feedback.id === this.freeMiss(),
      generationText: GENERATION_TEXT[feedback.generation],
      generationMark: GENERATION_MARK[feedback.generation],
      weightText: WEIGHT_TEXT[feedback.weight],
    };
  }

  private result(): string {
    const { guesses, answer, status } = this.state();
    const last = guesses[guesses.length - 1]!;
    if (last === answer) return this.i18n.t("That's it: {0}!", [this.label(answer)]);
    if (status === 'failed') return this.i18n.t('It was {0}.', [this.label(answer)]);
    if (last === this.freeMiss()) return this.i18n.t('Right family! This try does not count.');
    return this.i18n.t('Not {0}. Tries left: {1}.', [this.label(last), CRY_TRIES - this.misses()]);
  }
}
