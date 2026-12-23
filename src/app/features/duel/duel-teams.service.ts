import { Injectable, computed, inject, signal } from '@angular/core';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { TEAM_DATA_LOADER } from '../../core/api/team-data';
import { TRAIT_INDEX_LOADER, type Trait } from '../../core/api/trait-index';
import { BattlerFactory } from '../../core/battle/battler-factory';
import { resolveLoadout } from '../../core/battle/loadout';
import type { PokemonType } from '../../core/utils/type-chart';
import { fairPool } from '../../game/duel/fair-teams';
import { legalSet } from '../../game/duel/setup';
import { DUEL_LEVEL } from '../../game/duel/types';
import type { Battler } from '../../game/engine';
import { readTeamText, type ImportResult } from '../../game/team/team-import';
import type { TeamForm, TeamSet } from '../../game/team/team-set';

/** What the setup shows of a Pokémon before anything is loaded from PokéAPI. */
export interface Look {
  /** PokéAPI slug, '' while it is unknown. */
  readonly slug: string;
  readonly types: readonly PokemonType[];
}

export interface BuiltTeam {
  readonly team: Battler[];
  /** The sets that could not be loaded. */
  readonly failed: TeamSet[];
}

export type FriendTeam = ImportResult | { readonly ok: false; readonly error: 'offline' };

/** Ids above this are alternate forms. */
const FIRST_FORM_ID = 10001;

/** Species facts and battle-ready teams for the duel. */
@Injectable({ providedIn: 'root' })
export class DuelTeamsService {
  private readonly api = inject(PokeApiClient);
  private readonly battlers = inject(BattlerFactory);
  private readonly loadTraitIndex = inject(TRAIT_INDEX_LOADER);
  private readonly loadTeamData = inject(TEAM_DATA_LOADER);

  private readonly traits = signal<readonly Trait[]>([]);
  private readonly forms = signal<ReadonlyMap<number, TeamForm>>(new Map());
  /** The species a random team is drawn from; empty until loaded. */
  readonly pool = computed(() => fairPool(this.traits()));

  /** False when the species list could not be loaded. */
  async loadSpecies(): Promise<boolean> {
    if (this.traits().length) return true;
    try {
      this.traits.set(await this.loadTraitIndex());
      return true;
    } catch {
      return false;
    }
  }

  /** Names and types of alternate forms, only fetched when a team has one. */
  async loadForms(sets: readonly TeamSet[]): Promise<void> {
    if (this.forms().size || !sets.some((s) => s.id >= FIRST_FORM_ID)) return;
    try {
      this.keepForms((await this.loadTeamData()).forms);
    } catch {
      /* the form is shown by its number */
    }
  }

  look(id: number): Look {
    const known = this.traits()[id - 1] ?? this.forms().get(id);
    if (!known) return { slug: '', types: [] };
    return { slug: 'slug' in known ? known.slug : known.name, types: known.types };
  }

  /** Read a pasted link, code or team text. */
  async read(text: string): Promise<FriendTeam> {
    try {
      const data = await this.loadTeamData();
      this.keepForms(data.forms);
      return readTeamText(text, data);
    } catch {
      return { ok: false, error: 'offline' };
    }
  }

  async build(sets: readonly TeamSet[]): Promise<BuiltTeam> {
    const built = await Promise.all(sets.map((set) => this.member(set).catch(() => null)));
    const team = built.filter((b): b is Battler => b !== null);
    // A fight must not wait for pictures, nor show the board without them.
    for (const { sprite } of team) if (sprite) new Image().src = sprite;
    return { team, failed: sets.filter((_, i) => !built[i]) };
  }

  /** Rejects when anything of the set cannot be loaded, rather than fielding a weaker one. */
  private async member(set: TeamSet): Promise<Battler> {
    const dto = await this.api.pokemon(set.id);
    const learnable = dto.moves.map((m) => m.move.name);
    const legal = legalSet(
      set,
      new Set(learnable),
      new Set(dto.abilities.map((a) => a.ability.name)),
    );
    await Promise.all(legal.moves.map((move) => this.api.move(move)));
    const battler = await this.battlers.fromLoadout(resolveLoadout(legal), DUEL_LEVEL);
    // Struggle alone: either it knows nothing better, or no move could be loaded (offline).
    const known = battler.moves.some((m) => learnable.includes(m.name));
    if (!known && learnable[0]) await this.api.move(learnable[0]);
    return battler;
  }

  private keepForms(forms: readonly TeamForm[]): void {
    this.forms.set(new Map(forms.map((f) => [f.id, f])));
  }
}
