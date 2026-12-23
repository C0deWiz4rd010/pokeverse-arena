import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MoveNamePipe, SpeciesNamePipe } from '../../core/api/species-names';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { titleCase } from '../../core/ui/format';
import { ShortcutsService } from '../../core/ui/keyboard';
import { MoveButtonComponent } from '../../core/ui/move-button/move-button';
import type { PokemonType } from '../../core/utils/type-chart';
import type { BattleMove, TeamAction } from '../../game/engine';
import { DuelBenchComponent, type BenchMon } from './duel-bench';

export interface MoveSlot {
  readonly move: BattleMove;
  /** Null: the move does not run out. */
  readonly pp: number | null;
  readonly usable: boolean;
}

/** Everything one player may know when choosing; built only while that player chooses. */
export interface PickOptions {
  /** The Pokémon in battle. */
  readonly active: string;
  readonly slots: readonly MoveSlot[];
  /** Nothing left but Struggle. */
  readonly struggling: boolean;
  readonly foeTypes: readonly PokemonType[];
  /** The Tera type while Terastallizing is still possible. */
  readonly tera: PokemonType | null;
  readonly bench: readonly BenchMon[];
}

/** What is being chosen: an action, or who comes in for a Pokémon that fainted or left. */
export type PickKind = 'action' | 'fainted' | 'left';

/**
 * One player's choice: mark something, then lock it in. The match creates it when the player opens
 * the curtain and destroys it with the lock, so nothing of the choice stays behind.
 */
@Component({
  selector: 'pv-duel-pick',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, SpeciesNamePipe, MoveNamePipe, MoveButtonComponent, DuelBenchComponent],
  templateUrl: './duel-pick.html',
  styleUrl: './duel-pick.scss',
})
export class DuelPickComponent {
  readonly name = input.required<string>();
  readonly turn = input.required<number>();
  readonly options = input.required<PickOptions>();
  readonly kind = input<PickKind>('action');

  readonly locked = output<TeamAction>();
  readonly sent = output<number>();

  protected readonly titleCase = titleCase;
  protected readonly shortcuts = inject(ShortcutsService);

  protected readonly switching = signal(false);
  protected readonly move = signal<number | null>(null);
  /** Who comes in: by a switch, a replacement or after the marked pivot move. */
  protected readonly target = signal<number | null>(null);
  protected readonly teraArmed = signal(false);

  protected readonly showBench = computed(() => this.kind() !== 'action' || this.switching());
  /** The marked move takes its user out, and there is more than one Pokémon to come in. */
  protected readonly pivotMove = computed(() => {
    const index = this.move();
    if (index === null || this.showBench() || this.options().struggling) return null;
    const move = this.options().slots[index]?.move;
    return move?.pivot && this.options().bench.length > 1 ? move : null;
  });
  /** The complete choice, or null while something is missing. */
  protected readonly choice = computed<TeamAction | null>(() => {
    const target = this.target();
    if (this.showBench()) return target === null ? null : { type: 'switch', to: target };
    const index = this.move();
    if (index === null) return null;
    const tera = this.teraArmed() && this.options().tera !== null;
    const { slots, bench, struggling } = this.options();
    if (struggling || !slots[index]?.move.pivot || !bench.length)
      return { type: 'move', index, tera };
    const pivotTo = bench.length === 1 ? bench[0]!.index : target;
    return pivotTo === null ? null : { type: 'move', index, tera, pivotTo };
  });

  protected readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  protected readonly lockButton = viewChild.required<ElementRef<HTMLElement>>('lockButton');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    // The heading, never a move: where the focus lands says nothing about anybody's plans.
    afterNextRender(() => {
      this.heading().nativeElement.focus({ preventScroll: true });
      this.host.scrollIntoView?.({ block: 'nearest' });
    });
  }

  @HostListener('document:keydown', ['$event'])
  protected onKeydown(event: KeyboardEvent): void {
    if (!this.shortcuts.accepts(event)) return;
    const key = event.key.toLowerCase();
    if (key === 's' && this.kind() === 'action' && this.options().bench.length) this.toggleSwitch();
    else if (key === 't' && this.options().tera && !this.showBench()) this.toggleTera();
    else if (!this.pickByNumber(Number(key))) return;
    event.preventDefault();
  }

  private pickByNumber(n: number): boolean {
    if (this.showBench()) {
      const mon = this.options().bench[n - 1];
      if (!mon) return false;
      this.target.set(mon.index);
    } else {
      if (!this.options().slots[n - 1]?.usable || this.options().struggling) return false;
      this.mark(n - 1);
    }
    // Enter then locks it in.
    this.lockButton().nativeElement.focus();
    return true;
  }

  protected mark(index: number): void {
    if (this.move() !== index) this.target.set(null);
    this.move.set(index);
  }

  protected toggleSwitch(): void {
    this.switching.update((v) => !v);
    this.move.set(null);
    this.target.set(null);
  }

  protected toggleTera(): void {
    this.teraArmed.update((v) => !v);
  }

  protected lockIn(): void {
    const choice = this.choice();
    if (!choice) return;
    if (this.kind() === 'action') this.locked.emit(choice);
    else if (choice.type === 'switch') this.sent.emit(choice.to);
  }
}
