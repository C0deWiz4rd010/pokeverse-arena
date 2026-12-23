import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MoveNamePipe, SpeciesNamePipe } from '../../core/api/species-names';
import { officialArtwork } from '../../core/api/pokeapi-endpoints';
import type { EvolutionNode } from '../../core/models/pokemon.model';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

/** Recursively renders an evolution chain; highlights the current Pokémon. */
@Component({
  selector: 'pv-evolution-tree',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, SpeciesNamePipe, MoveNamePipe, RouterLink],
  template: `
    <div class="stage">
      <a
        class="node"
        [class.current]="node().id === currentId()"
        [routerLink]="['/pokemon', node().id]"
      >
        <span class="halo" aria-hidden="true"></span>
        <img
          decoding="async"
          [src]="node().artwork"
          alt=""
          loading="lazy"
          (error)="onError($event)"
        />
        <span>{{ node().name | pvSpecies }}</span>
      </a>

      @if (node().children.length) {
        <div class="branches">
          @for (child of node().children; track child.id) {
            <div class="branch">
              <!-- The condition is real text (not aria-hidden), so screen readers hear it too. -->
              <div class="arrow">
                <span class="sr-only">{{ 'Evolves into {0}' | t: [child.name | pvSpecies] }}:</span>
                @if (child.methods?.length) {
                  <span class="trigger">
                    @for (method of child.methods; track $index; let lastMethod = $last) {
                      <span class="method">
                        @for (p of method; track $index; let lastPart = $last) {
                          @if (p.text === 'Knows {0}') {
                            {{ p.text | t: [moveSlug(p.params[0]) | pvMove] }}
                          } @else {
                            {{ p.text | t: p.params : true }}
                          }
                          @if (!lastPart) {
                            <span aria-hidden="true">·</span>
                          }
                        }
                      </span>
                      @if (!lastMethod) {
                        <span class="or">{{ 'or' | t }}</span>
                      }
                    }
                  </span>
                } @else if (child.trigger) {
                  <span class="trigger">{{ child.trigger | t }}</span>
                }
                <span class="line" aria-hidden="true"></span>
                <span class="tip" aria-hidden="true">▸</span>
              </div>
              <pv-evolution-tree [node]="child" [currentId]="currentId()" />
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      .stage {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 0.6rem;
      }
      @media (min-width: 768px) {
        .stage {
          flex-direction: row;
        }
      }
      .node {
        position: relative;
        display: grid;
        place-items: center;
        gap: 0.2rem;
        padding: 0.5rem;
        border-radius: var(--radius-sm);
        transition:
          transform 0.15s ease,
          background 0.15s ease;
        text-transform: capitalize;
        font-weight: 700;
        font-size: 0.85rem;
        color: var(--text);
        text-decoration: none;
      }
      .node:hover {
        filter: brightness(1.12);
        border-color: var(--accent);
        background: rgba(255, 255, 255, 0.06);
      }
      .node img {
        width: 76px;
        height: 76px;
        object-fit: contain;
        position: relative;
        z-index: 1;
      }
      .halo {
        position: absolute;
        inset: 0;
        border-radius: 50%;
        opacity: 0;
        transition: opacity 0.3s ease;
      }
      .node.current {
        background: color-mix(in srgb, var(--accent, #6ce0ff) 14%, transparent);
        box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent, #6ce0ff) 45%, transparent);
      }
      .node.current .halo {
        opacity: 1;
        background: radial-gradient(
          circle at 50% 45%,
          color-mix(in srgb, var(--accent, #6ce0ff) 40%, transparent),
          transparent 65%
        );
        animation: pulse 2.4s ease-in-out infinite;
      }
      .node.current img {
        animation: bob 2.6s ease-in-out infinite;
      }
      .branches {
        display: flex;
        flex-direction: column;
        gap: 0.6rem;
      }
      .branch {
        display: flex;
        align-items: center;
        gap: 0.4rem;
      }
      .arrow {
        display: grid;
        justify-items: center;
        color: var(--text-faint);
        min-width: 64px;
      }
      .line {
        width: 40px;
        height: 2px;
        background: linear-gradient(90deg, var(--glass-border), var(--accent, #6ce0ff));
      }
      .trigger {
        display: grid;
        justify-items: center;
        max-width: 9rem;
        font-size: 0.68rem;
        line-height: 1.25;
        text-align: center;
        color: var(--accent-3);
      }
      .or {
        color: var(--text-faint);
        font-style: italic;
      }
      .tip {
        color: var(--accent);
      }
      @keyframes pulse {
        0%,
        100% {
          transform: scale(1);
          opacity: 0.8;
        }
        50% {
          transform: scale(1.08);
          opacity: 1;
        }
      }
      @keyframes bob {
        0%,
        100% {
          transform: translateY(0);
        }
        50% {
          transform: translateY(-4px);
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .node.current .halo,
        .node.current img {
          animation: none;
        }
      }
    `,
  ],
})
export class EvolutionTreeComponent {
  readonly node = input.required<EvolutionNode>();
  readonly currentId = input<number>(0);

  /** The model hands out move names title-cased; the pipe wants the slug back. */
  protected moveSlug(name: unknown): string {
    return String(name).toLowerCase().replace(/ /g, '-');
  }

  protected onError(event: Event): void {
    const img = event.target as HTMLImageElement;
    const fb = officialArtwork(this.node().id);
    if (img.src !== fb) img.src = fb;
  }
}
