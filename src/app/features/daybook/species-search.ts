/**
 * The guess input of the Daybook: an ARIA combobox over all species, in English and German
 * whatever the UI language. Dex numbers are not accepted, and nothing is submitted that the
 * player did not choose.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { SpeciesNamesService } from '../../core/api/species-names';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import {
  normalizePokemonQuery,
  parseDexNumber,
  searchDexEntries,
  type SearchableMon,
} from '../../core/utils/search';
import { englishName } from '../../game/modes/daybook/names';

export const SUGGESTIONS = 8;

/** Words that only name a form; the form counts as its species. */
const FORM_WORDS =
  /(?<![\p{L}])(mega|alola|alolan|alolas|galar|galarian|hisui|hisuian|paldea|paldean|gigantamax|gigadynamax|primal|proto)(?![\p{L}])/giu;
const NIDORAN = 'nidoran';

export interface Suggestions<T> {
  readonly hits: readonly T[];
  /** The hit Enter submits; -1 when the player has to choose. */
  readonly highlight: number;
  /** Offered when nothing matches; never submitted by itself. */
  readonly didYouMean: T | null;
}

/** Edits (insert, delete, replace, swap) from `a` to `b`. */
export function editDistance(a: string, b: string): number {
  let before: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        next[j] = Math.min(next[j]!, before[j - 2]! + 1);
      }
    }
    before = row;
    row = next;
  }
  return row[b.length]!;
}

export function suggestSpecies<T extends SearchableMon>(
  entries: readonly T[],
  query: string,
  aliases: (entry: T) => readonly string[],
  limit = SUGGESTIONS,
): Suggestions<T> {
  const none: Suggestions<T> = { hits: [], highlight: -1, didYouMean: null };
  const text = query.replace(FORM_WORDS, ' ');
  const q = normalizePokemonQuery(text);
  if (!q || parseDexNumber(text.trim()) !== null) return none;
  const keys = (e: T) => [e.name, ...aliases(e)];

  let hits = searchDexEntries(entries, q, limit, aliases);
  if (!hits.length) {
    // A full name with more words ("Deoxys Attack") means that species.
    let best = '';
    for (const entry of entries) {
      for (const key of keys(entry)) {
        if (key.length > best.length && q.startsWith(`${key}-`)) {
          best = key;
          hits = [entry];
        }
      }
    }
  }
  if (hits.length) {
    const exact = hits.findIndex((e) => keys(e).includes(q));
    return { hits, highlight: q === NIDORAN ? -1 : Math.max(0, exact), didYouMean: null };
  }

  const reach = q.length >= 9 ? 2 : q.length >= 5 ? 1 : 0;
  let nearest: T | null = null;
  let distance = reach + 1;
  for (const entry of reach ? entries : []) {
    for (const key of keys(entry)) {
      if (Math.abs(key.length - q.length) >= distance) continue;
      const d = editDistance(q, key);
      if (d < distance) {
        distance = d;
        nearest = entry;
      }
    }
  }
  return { ...none, didYouMean: nearest };
}

/** The species name in the UI language, as the games write it. */
export function speciesLabel(slug: string, names: SpeciesNamesService, german: boolean): string {
  const label = german ? names.name(slug) : englishName(slug);
  const sex = slug === 'nidoran-f' ? '♀' : slug === 'nidoran-m' ? '♂' : '';
  return sex && !label.endsWith(sex) ? label + sex : label;
}

let nextId = 0;

/**
 * Inputs: `entries` = all species (the traits), `tried` = ids shown as already guessed,
 * `disabled`. Outputs: `pick` = the chosen species id; `announce` = a translated sentence for
 * the page's live region. The list opens upwards, for the dock at the bottom of the screen.
 */
@Component({
  selector: 'pv-species-search',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent],
  template: `
    <form (submit)="submit($event)">
      <label class="sr-only" [for]="id">{{ 'Name a Pokémon…' | t }}</label>
      <pv-icon class="glass-icon" name="search" />
      <input
        #box
        role="combobox"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        enterkeyhint="send"
        aria-autocomplete="list"
        [id]="id"
        [disabled]="disabled()"
        [value]="query()"
        [placeholder]="'Name a Pokémon…' | t"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="id + '-list'"
        [attr.aria-activedescendant]="open() && active() >= 0 ? id + '-' + active() : null"
        (input)="type(box.value)"
        (keydown)="key($event)"
        (blur)="closed.set(true)"
        (focus)="closed.set(false)"
      />
      <button class="btn btn-primary" type="submit" [disabled]="disabled() || !choosable()">
        {{ 'Guess' | t }}
      </button>
    </form>
    <ul role="listbox" [id]="id + '-list'" [hidden]="!open()" [attr.aria-label]="'Guess' | t">
      @for (row of rows(); track row.id; let i = $index) {
        <li
          role="option"
          tabindex="-1"
          [id]="id + '-' + i"
          [class.active]="i === active()"
          [attr.aria-selected]="i === active()"
          [attr.aria-disabled]="row.tried"
          (mousedown)="$event.preventDefault()"
          (click)="choose(row.id)"
          (keydown.enter)="choose(row.id)"
        >
          <span>{{ row.label }}</span>
          @if (row.tried) {
            <pv-icon name="check" />
          }
        </li>
      }
    </ul>
    @if (suggestion(); as s) {
      <button class="btn mean" type="button" (click)="type(s.label)">
        {{ 'Did you mean {0}?' | t: [s.label] }}
      </button>
    } @else if (query() && !found().hits.length) {
      <p class="empty">{{ 'No Pokémon found' | t }}</p>
    }
  `,
  styles: `
    :host {
      display: block;
      position: relative;
    }
    form {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      padding: var(--space-2);
      background: var(--surface-solid);
      border: 1px solid var(--glass-border);
      border-radius: var(--radius);
    }
    .glass-icon {
      flex: none;
      color: var(--text-dim);
    }
    input {
      flex: 1;
      min-width: 0;
      min-height: var(--tap);
      border: 0;
      background: transparent;
      color: var(--text);
      font: inherit;
      font-size: var(--fs-md);
    }
    input:focus-visible {
      outline: 2px solid var(--accent);
    }
    .btn {
      min-height: var(--tap);
    }
    ul {
      position: absolute;
      inset-inline: 0;
      bottom: 100%;
      z-index: var(--z-sticky);
      max-height: min(15rem, calc(var(--dvh) * 40));
      overflow-y: auto;
      margin: 0 0 var(--space-1);
      padding: var(--space-1);
      list-style: none;
      background: var(--surface-solid);
      border: 1px solid var(--glass-border);
      border-radius: var(--radius-sm);
      box-shadow: var(--shadow);
    }
    ul[hidden] {
      display: none;
    }
    li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
      min-height: 3rem;
      padding: 0 var(--space-3);
      border-radius: var(--radius-sm);
      cursor: pointer;
    }
    li.active {
      background: color-mix(in srgb, var(--accent) 20%, transparent);
      box-shadow: inset 3px 0 0 var(--accent);
    }
    li[aria-disabled='true'] {
      color: var(--text-faint);
      cursor: default;
    }
    .mean,
    .empty {
      margin: var(--space-2) 0 0;
    }
    .empty {
      color: var(--text-dim);
      font-size: var(--fs-sm);
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `,
})
export class SpeciesSearchComponent {
  private readonly names = inject(SpeciesNamesService);
  private readonly i18n = inject(I18nService);

  readonly entries = input.required<readonly SearchableMon[]>();
  readonly tried = input<readonly number[]>([]);
  readonly disabled = input(false);
  readonly pick = output<number>();
  readonly announce = output<string>();

  protected readonly id = `pv-species-${nextId++}`;
  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>('box');

  protected readonly query = signal('');
  protected readonly closed = signal(false);
  private readonly moved = signal<number | null>(null);

  protected readonly found = computed(() => {
    // The German names are search keys in both languages, so re-run when they arrive.
    this.names.loaded();
    return suggestSpecies(this.entries(), this.query(), (e) => this.names.searchKeys(e.id));
  });
  private label(mon: SearchableMon): string {
    return speciesLabel(mon.name, this.names, this.i18n.isGerman());
  }
  protected readonly rows = computed(() => {
    const tried = new Set(this.tried());
    return this.found().hits.map((mon) => ({
      id: mon.id,
      label: this.label(mon),
      tried: tried.has(mon.id),
    }));
  });
  protected readonly suggestion = computed(() => {
    const mon = this.found().didYouMean;
    return mon ? { label: this.label(mon) } : null;
  });
  protected readonly open = computed(() => !this.closed() && this.rows().length > 0);
  protected readonly active = computed(() => this.moved() ?? this.found().highlight);
  protected readonly choosable = computed(() => {
    const row = this.rows()[this.active()];
    return !!row && !row.tried;
  });

  constructor() {
    void this.names.load();
    effect(() => {
      const count = this.rows().length;
      const typed = this.query();
      if (!typed) return;
      untracked(() =>
        this.announce.emit(
          count ? this.i18n.t('{0} suggestions', [count]) : this.i18n.t('No Pokémon found'),
        ),
      );
    });
  }

  focus(): void {
    this.box().nativeElement.focus();
  }

  protected type(value: string): void {
    this.query.set(value);
    this.moved.set(null);
    this.closed.set(false);
  }

  protected key(event: KeyboardEvent): void {
    const count = this.rows().length;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.type('');
    } else if (count && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      const dir = event.key === 'ArrowDown' ? 1 : -1;
      const from = this.active() < 0 && dir < 0 ? 0 : this.active();
      this.moved.set((from + dir + count) % count);
      this.closed.set(false);
    }
  }

  protected submit(event: Event): void {
    event.preventDefault();
    const row = this.rows()[this.active()];
    if (row) this.choose(row.id);
  }

  protected choose(id: number): void {
    if (this.disabled() || this.tried().includes(id)) return;
    this.type('');
    this.pick.emit(id);
  }
}
