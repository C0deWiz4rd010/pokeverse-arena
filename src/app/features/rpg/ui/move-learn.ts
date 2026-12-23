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
  output,
  signal,
  untracked,
} from '@angular/core';
import { MoveNamePipe, SpeciesNamesService } from '../../../core/api/species-names';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { titleCase } from '../../../core/ui/format';
import { ModalDirective } from '../../../core/ui/modal/modal';
import { canReplace } from '../../../game/rpg/learning';
import type { PendingMove } from '../../../game/rpg/rpg-types';
import { GamepadPoller } from '../../../core/input/gamepad';
import { IndividualService, type MoveInfo } from '../state/individual.service';
import { MoveCardComponent } from './move-card';
import { driveControls } from './pad-navigation';

interface Offer {
  readonly entry: PendingMove;
  readonly name: string;
  readonly next: MoveInfo | null;
  readonly known: readonly { readonly slug: string; readonly info: MoveInfo | null; readonly pp: number | null }[];
}

/**
 * The queued "wants to learn" questions, one after the other: the new move beside the four known
 * ones. Nothing is forgotten without a button press, and "don't learn" asks twice.
 */
@Component({
  selector: 'pv-move-learn',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, MoveNamePipe, ModalDirective, MoveCardComponent],
  template: `
    <div class="scrim" data-keep-live></div>
    <div class="sheet" role="dialog" aria-labelledby="ml-title" tabindex="-1" pvModal (pvModalClose)="back()">
      @if (offer(); as o) {
        <h2 class="title" id="ml-title">{{ '{0} wants to learn {1}.' | t: [o.name, (o.entry.move | pvMove)] }}</h2>
        @if (confirming()) {
          <p>{{ 'Stop learning {0}?' | t: [(o.entry.move | pvMove)] }}</p>
          <div class="row end">
            <button type="button" class="btn-s" data-pad-back (click)="confirming.set(false)">{{ '‹ Back' | t }}</button>
            <button type="button" class="btn-s primary yes" (click)="answer(null)">{{ "Don't learn" | t }}</button>
          </div>
        } @else {
          @if (left() > 1) {
            <p class="sub">{{ '{0} moves are waiting for a choice.' | t: [left()] }}</p>
          }
          <p class="sub">{{ 'A Pokémon can only know four moves. Which one should it forget?' | t }}</p>
          <h3 class="label">{{ 'New move' | t }}</h3>
          <pv-move-card class="new" [slug]="o.entry.move" [info]="o.next" />
          <h3 class="label">{{ 'Known moves' | t }}</h3>
          <ul class="moves">
            @for (m of o.known; track m.slug; let i = $index) {
              <li>
                <pv-move-card [slug]="m.slug" [info]="m.info" [pp]="m.pp" />
                @if (allowed(o, i)) {
                  <button type="button" class="btn-s replace" (click)="answer(i)">{{ 'Forget {0}' | t: [(m.slug | pvMove)] }}</button>
                } @else {
                  <p class="sub why">{{ o.next && m.info ? ('The last damaging move has to stay.' | t) : ('Move details are unavailable offline.' | t) }}</p>
                }
              </li>
            }
          </ul>
          <div class="row end">
            @if (!o.next) {
              <button type="button" class="btn-s later" (click)="done.emit()">{{ 'Decide later' | t }}</button>
            }
            <button type="button" class="btn-s skip" data-pad-back (click)="confirming.set(true)">{{ "Don't learn {0}" | t: [(o.entry.move | pvMove)] }}</button>
          </div>
        }
      } @else {
        <p class="title" id="ml-title">{{ 'Loading…' | t }}</p>
      }
    </div>
  `,
  styleUrl: './individual.scss',
  styles: `
    .scrim { position: fixed; inset: 0; z-index: 89; background: rgba(5, 6, 15, 0.75); }
    .sheet {
      position: fixed; z-index: 90; left: 50%; top: 50%; translate: -50% -50%;
      width: min(40rem, calc(100vw - 1rem)); max-height: calc(100dvh - 1rem); overflow-y: auto; overscroll-behavior: contain;
      display: grid; gap: 0.6rem; align-content: start; padding: 0.9rem;
      border-radius: var(--radius); border: 1px solid var(--glass-border); background: var(--surface-solid); color: var(--text);
    }
    li { display: grid; gap: 0.3rem; grid-template-rows: 1fr auto; }
    .label { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--accent-3); }
    .new { border-color: var(--accent-3); }
    .why { min-height: 44px; display: grid; align-items: center; }
  `,
})
export class MoveLearnComponent {
  private readonly individuals = inject(IndividualService);
  private readonly names = inject(SpeciesNamesService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  /** Nothing left to ask (or the player put it off). */
  readonly done = output<void>();

  protected readonly offer = signal<Offer | null>(null);
  protected readonly confirming = signal(false);
  protected readonly left = computed(() => this.individuals.queue().length);
  private readonly head = computed(() => this.individuals.queue()[0] ?? null, {
    equal: (a, b) => a?.uid === b?.uid && a?.move === b?.move,
  });

  constructor() {
    effect(() => {
      const entry = this.head();
      untracked(() => void this.load(entry));
    });
    effect(() => {
      this.offer();
      this.confirming();
      // the dialog itself takes the focus, so no key or pad press can forget a move unseen; in the
      // confirmation the first button is the harmless "Back"
      const selector = this.confirming() ? '.sheet button' : '.sheet';
      afterNextRender(() => this.host.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true }), {
        injector: this.injector,
      });
    });
    // the page's gamepad handling stands back while a dialog is open, so this one drives it
    let armed = false;
    const pad = new GamepadPoller((s) => {
      if (!s) return;
      // a button still held from the screen before must not answer here
      armed ||= !s.aPressed && !s.bPressed;
      if (armed) driveControls(this.host.querySelector<HTMLElement>('.sheet')!, s, () => this.back());
    });
    pad.start();
    inject(DestroyRef).onDestroy(() => pad.stop());
  }

  private async load(entry: PendingMove | null): Promise<void> {
    this.confirming.set(false);
    this.offer.set(null);
    if (!entry) {
      this.done.emit();
      return;
    }
    const mon = this.individuals.find(entry.uid);
    if (!mon?.moves || mon.moves.includes(entry.move)) {
      this.individuals.answer(null);
      return;
    }
    const [next, ...known] = await Promise.all([entry.move, ...mon.moves].map((s) => this.individuals.moveInfo(s)));
    if (this.head()?.uid !== entry.uid || this.head()?.move !== entry.move) return;
    this.offer.set({
      entry,
      name: mon.nickname ? titleCase(mon.nickname) : this.names.name(mon.species),
      next: next ?? null,
      known: mon.moves.map((slug, i) => ({ slug, info: known[i] ?? null, pp: mon.pp?.[i] ?? null })),
    });
  }

  protected allowed(o: Offer, slot: number): boolean {
    const infos = o.known.map((k) => k.info?.move);
    if (!o.next || infos.some((m) => !m)) return false;
    return canReplace(infos as MoveInfo['move'][], slot, o.next.move);
  }

  protected answer(slot: number | null): void {
    this.individuals.answer(slot, this.offer()?.next ?? undefined);
  }

  /** Escape / B: ask before giving the move up; a second time returns to the choice. */
  protected back(): void {
    if (this.offer()) this.confirming.update((v) => !v);
    else this.done.emit();
  }
}
