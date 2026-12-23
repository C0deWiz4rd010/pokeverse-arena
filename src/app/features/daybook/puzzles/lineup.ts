/**
 * Puzzle 3: put five species in order of height or weight. Cards move with the arrow buttons,
 * by dragging the number, or with the keyboard (pick up, arrows, drop).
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
import { SpeciesNamesService } from '../../../core/api/species-names';
import { I18nService } from '../../../core/i18n/i18n.service';
import { trNum } from '../../../core/i18n/i18n-params';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon/icon';
import {
  canCheck,
  freePlace,
  lineupSorted,
  lineupValue,
  lockedPlaces,
} from '../../../game/modes/daybook/lineup';
import type { DaybookAction, LineupState } from '../../../game/modes/daybook/types';
import { DaybookAssets, type DaybookData } from '../daybook-assets';
import { speciesLabel } from '../species-search';

/** Pointer travel below this is a tap on the handle, not a drag. */
const DRAG_SLOP = 6;

interface Drag {
  readonly id: number;
  readonly startY: number;
  readonly dy: number;
  /** Row the pointer is over, when a drop there is allowed. */
  readonly over: number | null;
  /** Row boxes at the start, so the moving card does not disturb them. */
  readonly boxes: readonly { top: number; bottom: number }[];
}

@Component({
  selector: 'pv-daybook-lineup',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent],
  templateUrl: './lineup.html',
  styleUrl: './lineup.scss',
})
export class LineupPuzzleComponent {
  private readonly assets = inject(DaybookAssets);
  private readonly names = inject(SpeciesNamesService);
  private readonly i18n = inject(I18nService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly state = input.required<LineupState>();
  readonly data = input.required<DaybookData>();
  readonly action = output<DaybookAction>();
  readonly announce = output<string>();

  /** The card picked up with the keyboard or a tap. */
  protected readonly lifted = signal<number | null>(null);
  protected readonly drag = signal<Drag | null>(null);
  /** A drag ends with a click on the handle, which must not pick the card up. */
  private dragged = false;

  protected readonly open = computed(() => this.state().status === 'open');
  private readonly sorted = computed(() => {
    const { ids, key } = this.state();
    return lineupSorted(ids, key, this.data().traits);
  });
  private readonly locked = computed(() => lockedPlaces(this.state().first, this.sorted()));
  protected readonly checkable = computed(() => canCheck(this.state()));
  protected readonly checkNumber = computed(() => Math.min(2, this.state().checks + 1));

  /** The player's order while open. */
  protected readonly rows = computed(() => {
    const { order, first } = this.state();
    const locked = this.locked();
    return order.map((id, place) => ({
      ...this.card(id),
      locked: locked[place]!,
      // Only true while the card has not left the place it was checked at.
      wrong: !locked[place] && first?.[place] === id,
      top: locked.every((l, i) => i >= place || l),
      bottom: locked.every((l, i) => i <= place || l),
    }));
  });

  /** The right order with every value, after the puzzle. */
  protected readonly answers = computed(() => {
    const { order } = this.state();
    return this.sorted().map((id, place) => ({
      ...this.card(id),
      right: order[place] === id,
      yours: order.indexOf(id) + 1,
    }));
  });

  private checks: number | null = null;

  constructor() {
    void this.names.load();
    effect(() => {
      const checks = this.state().checks;
      untracked(() => {
        const checked = this.checks !== null && checks > this.checks;
        this.checks = checks;
        if (checked) this.announce.emit(this.checkText());
      });
    });
  }

  protected art(id: number): string | null | undefined {
    return this.assets.art(id)();
  }

  protected check(): void {
    this.lifted.set(null);
    this.action.emit({ t: 'check' });
    // The button disables itself until a card moves: go on at the first card that can.
    afterNextRender(
      () => {
        const grip = this.host.nativeElement.querySelector<HTMLElement>('[data-part="grip"]');
        grip?.focus({ preventScroll: true });
        // The card may sit under the sticky header, which focusing alone does not see.
        grip?.closest('li')?.scrollIntoView?.({ block: 'nearest' });
      },
      { injector: this.injector },
    );
  }

  protected step(id: number, dir: -1 | 1, part: 'up' | 'down' | 'grip'): void {
    const from = this.state().order.indexOf(id);
    const to = freePlace(this.locked(), from, dir);
    if (to === null) return;
    this.move(id, to, part);
  }

  protected toggle(id: number): void {
    if (this.dragged) {
      this.dragged = false;
      return;
    }
    const picked = this.lifted() === id ? null : id;
    this.lifted.set(picked);
    const place = this.state().order.indexOf(id) + 1;
    this.announce.emit(
      picked === null
        ? this.i18n.t('{0} placed at position {1}', [this.card(id).name, place])
        : this.i18n.t('{0} picked up, position {1} of 5', [this.card(id).name, place]),
    );
  }

  protected key(event: KeyboardEvent, id: number): void {
    if (this.lifted() !== id) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.toggle(id);
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      this.step(id, event.key === 'ArrowUp' ? -1 : 1, 'grip');
    }
  }

  /** Drop a lifted card once focus moves to something else (not when the row is re-ordered). */
  protected left(event: FocusEvent, id: number): void {
    const next = event.relatedTarget as HTMLElement | null;
    if (next && this.lifted() === id && next.closest('li')?.dataset['id'] !== String(id)) {
      this.lifted.set(null);
    }
  }

  protected down(event: PointerEvent, id: number, handle: boolean): void {
    this.dragged = false;
    // Touch scrolls the page everywhere but on the handle.
    if (!this.open() || (!handle && event.pointerType !== 'mouse') || event.button > 0) return;
    const place = this.state().order.indexOf(id);
    if (this.locked()[place] || (!handle && (event.target as Element).closest('button'))) return;
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    const boxes = [...this.host.nativeElement.querySelectorAll('li')].map((li) =>
      li.getBoundingClientRect(),
    );
    this.drag.set({ id, startY: event.clientY, dy: 0, over: null, boxes });
    event.stopPropagation();
  }

  protected dragMove(event: PointerEvent): void {
    const drag = this.drag();
    if (!drag) return;
    const dy = event.clientY - drag.startY;
    if (Math.abs(dy) > DRAG_SLOP) this.dragged = true;
    const hit = drag.boxes.findIndex((b) => event.clientY >= b.top && event.clientY < b.bottom);
    const from = this.state().order.indexOf(drag.id);
    const over = hit >= 0 && hit !== from && !this.locked()[hit] ? hit : null;
    this.drag.set({ ...drag, dy, over });
  }

  protected drop(cancelled = false): void {
    const drag = this.drag();
    if (!drag) return;
    this.drag.set(null);
    if (!cancelled && this.dragged && drag.over !== null) this.move(drag.id, drag.over, 'grip');
  }

  private move(id: number, to: number, part: 'up' | 'down' | 'grip'): void {
    this.action.emit({ t: 'move', id, to });
    this.announce.emit(this.i18n.t('{0} placed at position {1}', [this.card(id).name, to + 1]));
    // Re-ordering the list takes the focus away; put it back on the card that moved.
    afterNextRender(
      () => {
        const card = this.host.nativeElement.querySelector(`li[data-id="${id}"]`);
        const find = (p: string) =>
          card?.querySelector<HTMLButtonElement>(`[data-part="${p}"]:not(:disabled)`);
        (find(part) ?? find(part === 'up' ? 'down' : 'up'))?.focus();
      },
      { injector: this.injector },
    );
  }

  private card(id: number) {
    this.names.loaded();
    const mon = this.data().traits[id - 1]!;
    const { key } = this.state();
    const amount = lineupValue(mon, key) / 10;
    return {
      id,
      name: speciesLabel(mon.name, this.names, this.i18n.isGerman()),
      value: this.i18n.t(key === 'h' ? '{0} m' : '{0} kg', [
        trNum(amount, { maximumFractionDigits: 1 }),
      ]),
    };
  }

  private checkText(): string {
    const { order } = this.state();
    const sorted = this.sorted();
    const right = order.filter((id, i) => id === sorted[i]).length;
    const lines = [this.i18n.t('{0} of 5 in the right place.', [right])];
    this.locked().forEach((locked, i) => {
      if (locked) {
        lines.push(this.i18n.t('{0} is locked at place {1}.', [this.card(sorted[i]!).name, i + 1]));
      }
    });
    return lines.join(' ');
  }
}
