import { ModalDirective } from '../../core/ui/modal/modal';
import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { IconComponent } from '../../core/ui/icon/icon';
import { CryService } from '../../core/audio/cry.service';
import { officialArtwork } from '../../core/api/pokeapi-endpoints';
import type { PokedexEntry } from '../../core/models/pokemon.model';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { TranslatePartsPipe } from '../../core/i18n/i18n.pipes';
import { SpeciesNamePipe } from '../../core/api/species-names';
import { SaveService } from '../../core/storage/save.service';
import { asCount } from '../../core/storage/guards';

/** Save key of the best Who's That streak (feeds the Profile's records and achievements). */
export const WHOS_THAT_BEST_KEY = 'whos-that:best';

/** "Who's That Pokémon?" — guess the silhouette from three choices. */
@Component({
  selector: 'pv-whos-that',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, TranslatePartsPipe, SpeciesNamePipe, IconComponent, ModalDirective],
  template: `
    <div class="backdrop" role="presentation" data-keep-live (click)="close.emit()"></div>
    <div
      class="panel"
      role="dialog"
      [attr.aria-label]="'Who’s That Pokémon?' | t"
      pvModal
      (pvModalClose)="close.emit()"
    >
      <header class="head">
        <h2>{{ 'Who’s That Pokémon?' | t }}</h2>
        <button class="x" type="button" (click)="close.emit()" [attr.aria-label]="'Close' | t">
          <pv-icon name="x" />
        </button>
      </header>

      <div class="score">
        <span
          >{{ 'Streak' | t }} <strong>{{ streak() }}</strong></span
        >
        <span
          >{{ 'Best' | t }} <strong>{{ best() }}</strong></span
        >
      </div>

      @if (answer(); as a) {
        <div class="board">
          <div class="silhouette" [class.revealed]="revealed()">
            <img
              decoding="async"
              [src]="art(a)"
              [alt]="revealed() ? (a.name | pvSpecies) : ('Mystery Pokémon' | t)"
            />
          </div>

          <div class="answers">
            @if (revealed()) {
              <p
                class="verdict"
                role="status"
                [class.right]="lastCorrect()"
                [class.wrong]="!lastCorrect()"
              >
                @for (p of verdict() | tParts: [a.name | pvSpecies]; track $index) {
                  @if (p.slot) {
                    <strong>{{ p.text }}</strong>
                  } @else {
                    <span>{{ p.text }}</span>
                  }
                }
              </p>
              <button class="btn next" type="button" (click)="newRound()">
                {{ 'Next ›' | t }}
              </button>
            } @else {
              <div class="options">
                @for (o of options(); track o.id) {
                  <button class="opt" type="button" (click)="guess(o)">
                    {{ o.name | pvSpecies }}
                  </button>
                }
              </div>
            }
          </div>
        </div>
      } @else {
        <p class="loading">{{ 'Shuffling the tall grass…' | t }}</p>
      }
    </div>
  `,
  styleUrl: './whos-that.scss',
})
export class WhosThatComponent {
  readonly pool = input.required<readonly PokedexEntry[]>();
  readonly close = output<void>();

  private readonly cry = inject(CryService);
  private readonly save = inject(SaveService);

  protected readonly answer = signal<PokedexEntry | null>(null);
  protected readonly options = signal<PokedexEntry[]>([]);
  protected readonly revealed = signal(false);
  protected readonly lastCorrect = signal(false);
  protected readonly streak = signal(0);
  /** All-time best streak — kept across sessions. */
  protected readonly best = signal(this.save.read(WHOS_THAT_BEST_KEY, 0, asCount));

  constructor() {
    // The pool is a required input: it can only be read once Angular has bound it.
    effect(() => {
      this.pool();
      untracked(() => this.newRound());
    });
  }

  protected verdict(): string {
    return this.lastCorrect() ? "It's {0}!" : 'It was {0}.';
  }

  protected art(a: PokedexEntry): string {
    return officialArtwork(a.id);
  }

  protected newRound(): void {
    const pool = this.pool();
    if (pool.length < 3) return;
    const answer = pool[Math.floor(Math.random() * pool.length)]!;
    const opts = new Set<PokedexEntry>([answer]);
    let guard = 0;
    while (opts.size < 3 && guard++ < 50) opts.add(pool[Math.floor(Math.random() * pool.length)]!);
    this.answer.set(answer);
    this.options.set(shuffle([...opts]));
    this.revealed.set(false);
  }

  protected guess(option: PokedexEntry): void {
    const answer = this.answer();
    if (!answer || this.revealed()) return;
    const correct = option.id === answer.id;
    this.lastCorrect.set(correct);
    this.revealed.set(true);
    if (correct) {
      this.cry.play(answer.id);
      const s = this.streak() + 1;
      this.streak.set(s);
      if (s > this.best()) {
        this.best.set(s);
        this.save.write(WHOS_THAT_BEST_KEY, s);
      }
    } else {
      this.streak.set(0);
    }
  }
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}
