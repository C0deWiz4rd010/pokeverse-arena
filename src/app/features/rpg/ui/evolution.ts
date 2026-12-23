import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnDestroy,
  afterNextRender,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RpgService, type EvoEntry } from '../rpg.service';
import { officialArtwork } from '../../../core/api/pokeapi-endpoints';
import { titleCase } from '../../../core/ui/format';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { INPUT_HUB } from '../../../core/input/input-hub';
import { RpgStore } from '../state/rpg-store';
import { MoveLearnComponent } from './move-learn';

/**
 * Plays the queued post-battle evolutions: pulse → white flash → reveal. A tap reveals at once
 * (never dropping the evolution), a second tap moves on. With reduced motion there are no
 * timers: the result is shown and waits for the button. Moves waiting for a choice are asked about
 * afterwards.
 */
@Component({
  imports: [TranslatePipe, MoveLearnComponent],
  selector: 'pv-evolution',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- eslint-disable-next-line @angular-eslint/template/click-events-have-key-events, @angular-eslint/template/interactive-supports-focus -->
    <div class="evo" (click)="skip()" [hidden]="learning()">
      <img
        decoding="async"
        class="evo-sprite"
        [class.flash]="flash()"
        [class.pulse]="pulse()"
        [src]="art(spriteId())"
        [alt]="caption() | t"
      />
      <p class="evo-text" role="status">{{ caption() | t }}</p>
      @if (waiting()) {
        <button #next type="button" class="evo-next">{{ 'Continue ›' | t }}</button>
      }
    </div>
    @if (learning()) {
      <pv-move-learn (done)="finish()" />
    }
  `,
  styleUrl: './evolution.scss',
  styles: `
    .evo-next {
      font: inherit;
      font-weight: 700;
      min-height: 2.75rem;
      padding: 0.5rem 1.2rem;
      cursor: pointer;
      color: var(--text);
      background: var(--surface);
      border: 1px solid var(--glass-border);
      border-radius: var(--radius-sm);
    }
  `,
})
export class EvolutionComponent implements OnDestroy {
  private readonly svc = inject(RpgService);
  private readonly store = inject(RpgStore);
  /** The evolutions are over; the move questions are up. */
  protected readonly learning = signal(false);
  /** Evolutions still being booked (they may add a move question). */
  private readonly applying = new Set<Promise<void>>();
  protected readonly art = (id: number) => officialArtwork(id);
  protected readonly spriteId = signal(0);
  protected readonly caption = signal('');
  protected readonly flash = signal(false);
  protected readonly pulse = signal(false);
  /** Reduced motion: the Continue button moves on, not a clock. */
  protected readonly waiting = signal(false);

  private readonly reducedMotion =
    typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly button = viewChild<ElementRef<HTMLButtonElement>>('next');
  private i = 0;
  private current: EvoEntry | null = null;
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor() {
    // Owns the input while it plays (tap or the focused button moves on).
    inject(DestroyRef).onDestroy(inject(INPUT_HUB).push({ level: 'menu', press: () => false }));
    afterNextRender(() => this.runEntry(0));
    effect(() => this.button()?.nativeElement.focus());
  }

  ngOnDestroy(): void {
    this.clearTimers();
  }

  private at(ms: number, fn: () => void): void {
    this.timers.push(setTimeout(fn, ms));
  }

  private clearTimers(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  private runEntry(i: number): void {
    this.clearTimers();
    const list = this.svc.evolutions();
    if (i >= list.length) {
      if (this.applying.size) void Promise.allSettled(this.applying).then(() => this.conclude());
      else this.conclude();
      return;
    }
    this.i = i;
    const e = list[i]!;
    this.current = e;
    this.flash.set(false);
    if (this.reducedMotion) {
      this.reveal();
      this.waiting.set(true);
      return;
    }
    this.spriteId.set(e.fromId);
    this.caption.set(`What? ${titleCase(e.from)} is evolving!`);
    this.pulse.set(true);
    this.at(1300, () => this.flash.set(true));
    this.at(1900, () => {
      this.reveal();
      this.at(1700, () => this.runEntry(this.i + 1));
    });
  }

  /** After the last evolution: ask about waiting moves, else leave. */
  private conclude(): void {
    if (this.store.game()?.learn?.length) this.learning.set(true);
    else this.finish();
  }

  protected finish(): void {
    this.svc.finishEvolutions();
  }

  /** Apply the running evolution (once) and show the result. */
  private reveal(): void {
    const e = this.current;
    if (!e) return;
    this.current = null;
    const booked = this.svc.applyEvolution(e.uid, e.to, e.toId);
    this.applying.add(booked);
    void booked.finally(() => this.applying.delete(booked));
    this.spriteId.set(e.toId);
    this.flash.set(false);
    this.pulse.set(false);
    this.caption.set(`Congratulations! ${titleCase(e.from)} evolved into ${titleCase(e.to)}!`);
  }

  /** Tap: reveal the running evolution, or move on from a revealed one. */
  protected skip(): void {
    if (!this.current) {
      this.runEntry(this.i + 1);
      return;
    }
    this.clearTimers();
    this.reveal();
    this.at(1700, () => this.runEntry(this.i + 1));
  }
}
