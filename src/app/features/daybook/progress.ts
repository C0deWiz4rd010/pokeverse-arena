/** The head of the page and the progress: index tabs below lg, a rail from there on. */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { I18nFormat } from '../../core/i18n/i18n-format';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { PUZZLES } from '../../game/modes/daybook/score';
import type { PuzzleKind, Scores, Status } from '../../game/modes/daybook/types';

export const PUZZLE_TITLES: Readonly<Record<PuzzleKind, string>> = {
  dossier: 'Redacted file',
  cry: 'Cry',
  lineup: 'Tape measure',
  bridge: 'Bridge',
};

export const PUZZLE_RULES: Readonly<Record<PuzzleKind, string>> = {
  dossier:
    'Name the Pokémon its Pokédex text describes. You have 8 guesses. A hint costs 15 points and a wrong guess 5; a miss in the right family costs none.',
  cry: 'Name the Pokémon by its cry. Three tries are worth 100, 60 or 30 points, and the first miss in the right family is free. With a fact card instead of the cry you get at most 60.',
  lineup:
    'Put the five Pokémon in order. You have two checks: 20 points for each one in place at the first check, 10 for each one you fix at the second.',
  bridge:
    'Lead from one Pokémon to the other. Each step must share two of these: type, egg group, colour, body shape. Three steps are worth 100; each extra step costs 15 and each step back 5.',
};

const STATUS_WORDS: Readonly<Record<Status | 'waiting', string>> = {
  open: 'Current puzzle',
  solved: 'Solved',
  failed: 'Not solved',
  waiting: 'Not started',
};
const SYMBOLS: Readonly<Record<Status | 'waiting', string>> = {
  open: '●',
  solved: '✓',
  failed: '✗',
  waiting: '·',
};

/**
 * Inputs: `step` = current puzzle 0–3; `statuses` and `scores` = per puzzle, in page order (an
 * open one scores 0); `number` = page number; `date` = day of the page; `old` = it is from an
 * earlier day; `streak`; `practice`.
 * Outputs: `back` = to the start of the Daybook, `archive`.
 */
@Component({
  selector: 'pv-daybook-progress',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent],
  templateUrl: './progress.html',
  styleUrl: './progress.scss',
})
export class DaybookProgressComponent {
  private readonly format = inject(I18nFormat);

  readonly step = input.required<number>();
  readonly statuses = input.required<readonly Status[]>();
  readonly scores = input.required<Scores>();
  readonly number = input.required<number>();
  readonly date = input.required<string>();
  readonly old = input(false);
  readonly streak = input(0);
  readonly practice = input(false);
  readonly back = output<void>();
  readonly archive = output<void>();

  /** Closed again when the next puzzle comes up. */
  protected readonly rulesOpen = linkedSignal({ source: this.step, computation: () => false });
  protected readonly rule = computed(() => PUZZLE_RULES[PUZZLES[this.step()]!]);
  protected readonly shortDate = computed(() =>
    this.format.date(this.date(), { weekday: 'short', day: 'numeric', month: 'short' }),
  );
  protected readonly tabs = computed(() =>
    PUZZLES.map((kind, i) => {
      // A later puzzle is open too, but has not been started.
      const status = this.statuses()[i]!;
      const key = status === 'open' && i !== this.step() ? 'waiting' : status;
      return {
        kind,
        title: PUZZLE_TITLES[kind],
        status: STATUS_WORDS[key],
        symbol: SYMBOLS[key],
        closed: status !== 'open',
        score: this.scores()[i]!,
        current: i === this.step(),
      };
    }),
  );
}
