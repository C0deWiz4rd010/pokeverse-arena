/** The way into the family tree, from the start page and from the result. Empty before the first heir. */
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PluralPipe } from '../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { HatcheryService } from './hatchery.service';
import { FROM_HATCHERY, TREE_OPEN } from './tree-place';

@Component({
  selector: 'pv-hatchery-tree-link',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, PluralPipe, IconComponent],
  template: `
    @if (count(); as heirs) {
      <a class="tree-link" routerLink="/hatchery" [queryParams]="toTree" [state]="fromHere">
        <pv-icon name="dna" />
        <span class="facts">
          <strong>{{ 'Family tree' | t }}</strong
          >&ngsp;
          <span>{{ heirs | tn: '{0} heir' : '{0} heirs' }}</span>
        </span>
        <pv-icon name="arrow-right" />
      </a>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    :host:empty {
      display: none;
    }
    .tree-link {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--space-2);
      min-height: 3.25rem;
      padding: var(--space-1) var(--space-3);
      border: 1px solid var(--glass-border);
      border-radius: var(--radius-sm);
      background: var(--surface);
      color: var(--text);
      text-align: left;
      text-decoration: none;
      scroll-margin-block: calc(var(--header-h) + 1rem) calc(var(--bottom-offset) + 1.5rem);
    }
    .tree-link:hover {
      border-color: var(--accent-3);
    }
    .tree-link > pv-icon:first-child {
      color: var(--accent-3);
      font-size: 1.3rem;
    }
    .facts {
      display: flex;
      flex-wrap: wrap;
      gap: 0 var(--space-2);
      min-width: 0;
      font-size: var(--fs-sm);
      overflow-wrap: anywhere;
    }
  `,
})
export class HatcheryTreeLinkComponent {
  private readonly hatchery = inject(HatcheryService);

  protected readonly toTree = TREE_OPEN;
  protected readonly fromHere = FROM_HATCHERY;
  protected readonly count = computed(() => this.hatchery.meta().lineage.length);
}
