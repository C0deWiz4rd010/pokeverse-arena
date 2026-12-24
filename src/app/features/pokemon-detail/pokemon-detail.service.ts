import { Injectable, inject, signal } from '@angular/core';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { recordProgress } from '../../core/progress/record';
import { RecentPokemonService } from '../../core/recent/recent-pokemon.service';
import {
  mapAbility,
  mapEvolutionChain,
  mapMoveInfo,
  mapPokemon,
  mapSpecies,
  type AbilityInfo,
  type EvolutionNode,
  type MoveInfo,
  type Pokemon,
  type SpeciesInfo,
} from '../../core/models/pokemon.model';

interface DetailState {
  pokemon: Pokemon;
  species: SpeciesInfo;
  evolution: EvolutionNode;
}

/** Loads and aggregates everything the detail page needs for one Pokemon. */
@Injectable({ providedIn: 'root' })
export class PokemonDetailService {
  private readonly api = inject(PokeApiClient);
  private readonly recent = inject(RecentPokemonService);

  readonly state = signal<DetailState | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  /** Request token: only the newest load may write (rapid prev/next, key repeat, swipes). */
  private seq = 0;

  /**
   * Load everything for one Pokémon. The previous Pokémon stays in `state` while the next one
   * loads (no page flash); a slower, older request never overwrites a newer one.
   * Resolves to true when this load's data is now shown.
   */
  async load(idOrName: string | number): Promise<boolean> {
    const run = ++this.seq;
    this.loading.set(true);
    this.error.set(null);
    try {
      const pokemon = mapPokemon(await this.api.pokemon(idOrName));
      const speciesDto = await this.api.species(pokemon.speciesId);
      const species = mapSpecies(speciesDto);
      const evolution = mapEvolutionChain(await this.api.evolutionChain(species.evolutionChainId));
      if (run !== this.seq) return false;
      this.state.set({ pokemon, species, evolution });
      this.recent.record(pokemon.id, pokemon.name);
      recordProgress({ kind: 'seen', dex: pokemon.id });
      return true;
    } catch {
      if (run !== this.seq) return false;
      this.state.set(null);
      this.error.set('Could not load this Pokémon. It may not exist — try another.');
      return false;
    } finally {
      if (run === this.seq) this.loading.set(false);
    }
  }

  /** Lazy-load a single ability's effect text (used on demand in the UI). */
  async ability(name: string): Promise<AbilityInfo> {
    return mapAbility(await this.api.ability(name));
  }

  /** Lazy-load a single move's full data. */
  async move(name: string): Promise<MoveInfo> {
    return mapMoveInfo(await this.api.move(name));
  }
}
