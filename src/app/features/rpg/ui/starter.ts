import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { RpgService } from '../rpg.service';
import { TypeBadgeComponent } from '../../../core/ui/type-badge/type-badge';
import { officialArtwork } from '../../../core/api/pokeapi-endpoints';
import type { PokemonType } from '../../../core/utils/type-chart';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { SpeciesNamePipe } from '../../../core/api/species-names';
import { INPUT_HUB } from '../../../core/input/input-hub';

interface Starter {
  readonly species: string;
  readonly dex: number;
  readonly type: PokemonType;
  readonly blurb: string;
}

/** Professor's starter choice — three classic first partners. */
@Component({
  selector: 'pv-starter',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, SpeciesNamePipe, TypeBadgeComponent],
  template: `
    <div class="starter">
      <h2 class="st-title">{{ 'Choose your first partner!' | t }}</h2>
      <p class="st-sub">{{ 'Prof. Oak: "Go on — pick the one that speaks to you."' | t }}</p>
      <div class="st-grid">
        @for (s of starters; track s.species) {
          <button class="st-card" type="button" [disabled]="pending()" [style.--type]="'var(--type-' + s.type + ')'" (click)="pick(s.species)">
            <img decoding="async" [src]="art(s.dex)" [alt]="s.species | pvSpecies" loading="lazy" />
            <strong>{{ s.species | pvSpecies }}</strong>
            <pv-type-badge [type]="s.type" />
            <span class="st-blurb">{{ s.blurb | t }}</span>
          </button>
        }
      </div>
    </div>
  `,
  styleUrl: './starter.scss',
})
export class StarterComponent {
  private readonly svc = inject(RpgService);

  constructor() {
    // Owns the input while it is up (the cards themselves are plain buttons).
    inject(DestroyRef).onDestroy(inject(INPUT_HUB).push({ level: 'menu', press: () => false }));
  }
  protected readonly art = (dex: number) => officialArtwork(dex);

  protected readonly starters: Starter[] = [
    { species: 'bulbasaur', dex: 1, type: 'grass', blurb: 'A sturdy all-rounder with strong Grass moves.' },
    { species: 'charmander', dex: 4, type: 'fire', blurb: 'A fierce attacker that grows into a powerhouse.' },
    { species: 'squirtle', dex: 7, type: 'water', blurb: 'A tough defender with reliable Water moves.' },
  ];

  /** A partner is being granted: the grant is async, so a second click must not add one. */
  protected readonly pending = signal(false);

  protected async pick(species: string): Promise<void> {
    if (this.pending()) return;
    this.pending.set(true);
    try {
      await this.svc.chooseStarter(species);
    } finally {
      this.pending.set(false);
    }
  }
}
