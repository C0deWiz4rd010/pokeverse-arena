import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { SpeciesNamePipe } from '../../core/api/species-names';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { StatusBadgeComponent } from '../../core/ui/status-badge/status-badge';
import { TypeBadgeComponent } from '../../core/ui/type-badge/type-badge';
import type { Battler, StatusCondition } from '../../game/engine';

export interface BenchMon {
  /** Position in the party. */
  readonly index: number;
  readonly mon: Battler;
  readonly hp: number;
  readonly maxHp: number;
  readonly status: StatusCondition;
}

/** The Pokémon a player could send in; a press only marks one. */
@Component({
  selector: 'pv-duel-bench',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, SpeciesNamePipe, StatusBadgeComponent, TypeBadgeComponent],
  template: `
    @for (m of mons(); track m.index; let i = $index) {
      <button
        type="button"
        class="mon"
        [class.on]="selected() === m.index"
        [attr.aria-pressed]="selected() === m.index"
        (click)="picked.emit(m.index)"
      >
        <img decoding="async" [src]="m.mon.sprite" alt="" />
        <span class="about">
          <strong>{{ m.mon.name | pvSpecies }}</strong>
          <span class="hp">
            {{ '{0} of {1} HP' | t: [m.hp, m.maxHp] }}
            @if (m.status !== 'none') {
              <pv-status-badge [status]="m.status" />
            }
          </span>
          <span class="types">
            @for (type of m.mon.types; track $index) {
              <pv-type-badge [type]="type" />
            }
          </span>
        </span>
        <span class="mark" aria-hidden="true">{{
          selected() === m.index ? '✓' : keys() ? i + 1 : ''
        }}</span>
      </button>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
      gap: 0.5rem;
    }
    .mon {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      min-height: 4rem;
      padding: 0.35rem 0.6rem;
      border: 1px solid var(--glass-border);
      border-radius: var(--radius-sm);
      background: color-mix(in srgb, var(--bg) 72%, #000);
      color: var(--text);
      text-align: left;
      cursor: pointer;
    }
    .mon.on {
      border-color: var(--text);
      box-shadow: inset 0 0 0 2px var(--text);
    }
    img {
      flex: none;
      width: 3rem;
      height: 3rem;
      object-fit: contain;
    }
    .about {
      display: grid;
      gap: 0.15rem;
      flex: 1;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .hp {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
      color: var(--text-dim);
      font-size: var(--fs-sm);
      font-variant-numeric: tabular-nums;
    }
    .types {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem;
    }
    .mark {
      flex: none;
      min-width: 1.2rem;
      color: var(--text-dim);
      font-weight: 700;
      text-align: center;
    }
    .on .mark {
      color: var(--text);
    }
  `,
})
export class DuelBenchComponent {
  readonly mons = input.required<readonly BenchMon[]>();
  readonly selected = input<number | null>(null);
  /** Show the number keys. */
  readonly keys = input(false);
  readonly picked = output<number>();
}
