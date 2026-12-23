/** Puzzle 1: a Pokédex text with every name blacked out, and a ladder of hints. */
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
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { SpeciesNamesService } from '../../../core/api/species-names';
import { CryService } from '../../../core/audio/cry.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { titleCase } from '../../../core/ui/format';
import { IconComponent } from '../../../core/ui/icon/icon';
import { TypeBadgeComponent } from '../../../core/ui/type-badge/type-badge';
import { compareGuess } from '../../../game/modes/daybook/compare';
import { dossierLadder } from '../../../game/modes/daybook/reduce';
import { DOSSIER_GUESSES, dossierWorth } from '../../../game/modes/daybook/score';
import type { DaybookAction, DossierState, GuessFeedback } from '../../../game/modes/daybook/types';
import { DaybookAssets, type DaybookData } from '../daybook-assets';
import { SpeciesSearchComponent, speciesLabel } from '../species-search';

const GENERATION = {
  later: ['▲', 'Target: a later generation'],
  earlier: ['▼', 'Target: an earlier generation'],
  same: ['=', 'Target: the same generation'],
} as const;
const WEIGHT = {
  heavier: ['▲', 'Target is heavier'],
  lighter: ['▼', 'Target is lighter'],
  same: ['=', 'Target is equally heavy'],
} as const;

/**
 * Inputs: `state`, `data`. Outputs: `action` = a guess or a hint for the reducer; `announce` = a
 * translated sentence for the page's live region.
 */
@Component({
  selector: 'pv-daybook-dossier',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, TypeBadgeComponent, SpeciesSearchComponent, RouterLink],
  templateUrl: './dossier.html',
  styleUrl: './dossier.scss',
})
export class DossierPuzzleComponent {
  private readonly assets = inject(DaybookAssets);
  private readonly names = inject(SpeciesNamesService);
  private readonly i18n = inject(I18nService);
  protected readonly cries = inject(CryService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly search = viewChild(SpeciesSearchComponent);

  readonly state = input.required<DossierState>();
  readonly data = input.required<DaybookData>();
  readonly action = output<DaybookAction>();
  readonly announce = output<string>();

  protected readonly open = computed(() => this.state().status === 'open');
  protected readonly worth = computed(() => dossierWorth(this.state(), this.data().traits));
  protected readonly left = computed(() => DOSSIER_GUESSES - this.state().guesses.length);
  protected readonly uiLang = computed(() => (this.i18n.isGerman() ? 'de' : 'en'));

  protected readonly segments = computed(() => {
    const { answer, textLang } = this.state();
    const data = this.data();
    return data.redactor(textLang).redact(data.flavor[textLang]![answer - 1]!, answer).segments;
  });
  /** Said when the file's language is not the one of the app. */
  protected readonly langNote = computed(() => {
    const { textLang } = this.state();
    if (textLang === this.uiLang()) return null;
    return textLang === 'de'
      ? 'This file stays in German, the language you opened it in.'
      : 'This file stays in English, the language you opened it in.';
  });

  private readonly answer = computed(() => this.state().answer);
  /** Bumped to ask for a picture again after a failed load. */
  private readonly retry = signal(0);
  private readonly art = computed(() => {
    this.retry();
    return this.assets.art(this.answer());
  });
  protected readonly artUrl = computed(() => this.art()());
  protected readonly cryUrl = computed(() => this.assets.cry(this.answer())());

  private readonly ladder = computed(() => dossierLadder(this.answer()));
  protected readonly hints = computed(() => {
    const mon = this.data().traits[this.answer() - 1]!;
    return this.ladder()
      .slice(0, this.state().hints)
      .map((kind, i) => ({
        kind,
        n: i + 1,
        genus: this.data().genus[mon.id - 1] ?? '',
        types: mon.types,
        height: this.i18n.formatNumber(mon.height / 10),
        weight: this.i18n.formatNumber(mon.weight / 10),
        color: titleCase(mon.color),
        shape: titleCase(mon.shape),
      }));
  });
  protected readonly nextHint = computed(() => this.ladder()[this.state().hints] ?? null);
  /** The silhouette is only charged once its picture is there. */
  protected readonly artMissing = computed(
    () => this.nextHint() === 'silhouette' && this.artUrl() === null,
  );
  protected readonly artPending = computed(
    () => this.nextHint() === 'silhouette' && this.artUrl() === undefined,
  );

  protected readonly rows = computed(() => {
    const { guesses, answer } = this.state();
    const { traits } = this.data();
    return guesses
      .filter((id) => id !== answer)
      .map((id) => compareGuess(id, answer, traits))
      .filter((row): row is GuessFeedback => row !== null)
      .reverse()
      .map((row) => ({
        ...row,
        name: this.label(row.id),
        generationMark: GENERATION[row.generation],
        weightMark: WEIGHT[row.weight],
      }));
  });
  protected readonly reveal = computed(() => ({
    id: this.answer(),
    name: this.label(this.answer()),
  }));

  private seen: { guesses: number; hints: number; open: boolean } | null = null;

  constructor() {
    void this.names.load();
    effect(() => {
      const state = this.state();
      untracked(() => this.tell(state));
    });
  }

  /** Say what changed since the last look; nothing on the first one (a reload). */
  private tell(state: DossierState): void {
    const before = this.seen;
    const open = state.status === 'open';
    this.seen = { guesses: state.guesses.length, hints: state.hints, open };
    if (!before) return;
    const name = this.label(state.answer);
    if (before.open && state.status === 'solved') {
      this.announce.emit(this.i18n.t("That's it: {0}!", [name]));
    } else if (before.open && !open) {
      this.announce.emit(this.i18n.t('It was {0}.', [name]));
    } else if (state.guesses.length > before.guesses) {
      const [row] = this.rows();
      if (!row) return;
      const said = this.i18n.t('Not {0}. Tries left: {1}.', [row.name, this.left()]);
      this.announce.emit(row.family ? `${this.i18n.t('Right family!')} ${said}` : said);
      // The newest row is below the fold or behind the search dock.
      afterNextRender(
        () =>
          this.host.nativeElement
            .querySelector('.feedback > li')
            ?.scrollIntoView?.({ block: 'nearest' }),
        { injector: this.injector },
      );
    } else if (state.hints > before.hints) {
      const hint = this.hints().at(-1)!;
      const what = {
        genus: hint.genus,
        types: hint.types.map((t) => this.i18n.t(titleCase(t))).join(', '),
        size: this.i18n.t('Height {0} m · Weight {1} kg', [hint.height, hint.weight]),
        look: this.i18n.t('Colour: {0} · Body shape: {1}', [hint.color, hint.shape], [0, 1]),
        silhouette: this.i18n.t('Silhouette of the Pokémon you are looking for'),
      }[hint.kind];
      this.announce.emit(this.i18n.t('Hint {0}: {1}', [hint.n, what]));
    }
  }

  private label(id: number): string {
    this.names.loaded();
    return speciesLabel(this.data().traits[id - 1]!.name, this.names, this.i18n.isGerman());
  }

  /** `byKey`: keyboard, shortcut or gamepad, where a removed button would strand the focus. */
  protected hint(byKey = false): void {
    if (this.artPending()) return;
    if (this.artMissing()) return this.again();
    this.action.emit({ t: 'hint' });
    // Not after a tap: focusing the field would open the on-screen keyboard.
    if (byKey) {
      afterNextRender(
        () => {
          if (!this.nextHint()) this.search()?.focus();
        },
        { injector: this.injector },
      );
    }
  }

  protected again(): void {
    this.retry.update((n) => n + 1);
  }

  protected play(url: string): void {
    this.cries.playUrl(url, this.answer());
  }
}
