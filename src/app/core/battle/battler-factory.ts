import { Injectable, inject } from '@angular/core';
import { PokeApiClient } from '../api/pokeapi.client';
import { idFromUrl, officialArtwork } from '../api/pokeapi-endpoints';
import type { ChainLinkDto, MoveDto, PokemonDto } from '../dto/pokeapi.dto';
import { isPokemonType } from '../utils/type-chart';
import { quickStats, type StatKey } from '../utils/stat-calculator';
import {
  isAbilityId,
  pickMoveset,
  pickTeraType,
  type AbilityId,
  type Battler,
  type BattleMove,
} from '../../game/engine';
import { STRUGGLE } from '../../game/engine/battle-core';
import { convertMove } from '../../game/engine/move-convert';

/** Level mode (RPG): the most recently learned moves considered before filtering. */
const LEVEL_MOVE_CANDIDATES = 14;
/**
 * Default mode: the level-up learnset, latest-learned first, capped to bound the move requests
 * (late moves are the strong ones; 24 covers every role the picker fills).
 */
const LEARNSET_CAP = 24;
const MOVE_SLOTS = 4;
const HIGHEST_DEX_ID = 1025;

/** Base stats of a PokéAPI Pokémon keyed by stat name. */
export function baseStatsOf(dto: PokemonDto): Record<StatKey, number> {
  const stats = {} as Record<StatKey, number>;
  for (const s of dto.stats) stats[s.stat.name as StatKey] = s.base_stat;
  return stats;
}

/** First ability slot (non-hidden preferred) the engine actually models. */
export function pickAbility(dto: Pick<PokemonDto, 'abilities'>): AbilityId | undefined {
  const slots = [...(dto.abilities ?? [])].sort(
    (a, b) => Number(a.is_hidden) - Number(b.is_hidden) || a.slot - b.slot,
  );
  for (const s of slots) if (isAbilityId(s.ability.name)) return s.ability.name;
  return undefined;
}

/** Typing and level-50 stats of a DTO — what the moveset picker needs to know. */
function ownerOf(dto: PokemonDto): Pick<Battler, 'types' | 'stats'> {
  const types = [...dto.types]
    .sort((a, b) => a.slot - b.slot)
    .map((t) => t.type.name)
    .filter(isPokemonType);
  return { types: types.length ? types : ['normal'], stats: quickStats(baseStatsOf(dto), 50) };
}

/** The chain link of a species inside its evolution chain (depth-first). */
function findLink(link: ChainLinkDto, species: string): ChainLinkDto | undefined {
  if (link.species.name === species) return link;
  for (const next of link.evolves_to) {
    const hit = findLink(next, species);
    if (hit) return hit;
  }
  return undefined;
}

/**
 * Turns PokéAPI Pokémon into engine-ready {@link Battler}s (stats, types, ability, sprite,
 * Tera type, weight, whether it can still evolve, and a role-based four-move set). Shared by
 * Battle, Arena, Tournaments, Spire and Odyssey.
 */
@Injectable({ providedIn: 'root' })
export class BattlerFactory {
  private readonly api = inject(PokeApiClient);
  /** Default (role-based) move sets per species — level-independent, so computed once per session. */
  private readonly defaultSets = new Map<number, Promise<BattleMove[]>>();

  /** A random valid dex id, optionally excluding one (so foe ≠ player). */
  randomId(exclude?: number): number {
    let id = 1 + Math.floor(Math.random() * HIGHEST_DEX_ID);
    if (exclude && id === exclude) id = (id % HIGHEST_DEX_ID) + 1;
    return id;
  }

  /**
   * Build an engine-ready Battler from a Pokémon id/name at a given level.
   * Pass `{ levelMoves: true }` (RPG mode) to use the moves the species would
   * actually know at that level instead of its strongest four.
   */
  async buildBattler(
    idOrName: string | number,
    level = 50,
    opts?: { levelMoves?: boolean },
  ): Promise<Battler> {
    const dto = await this.api.pokemon(String(idOrName).toLowerCase());
    return this.buildBattlerFromDto(dto, level, opts);
  }

  /** Build an engine-ready Battler from an already-fetched DTO (saves a request). */
  async buildBattlerFromDto(
    dto: PokemonDto,
    level = 50,
    opts?: { levelMoves?: boolean },
  ): Promise<Battler> {
    const stats = quickStats(baseStatsOf(dto), level);
    const sorted = dto.types
      .slice()
      .sort((a, b) => a.slot - b.slot)
      .map((t) => t.type.name)
      .filter(isPokemonType);
    const types = sorted.length ? sorted : (['normal'] as Battler['types']);
    const levelMode = opts?.levelMoves === true;
    const [moves, canEvolve] = await Promise.all([
      levelMode
        ? this.pickMoves(dto, level, { types, stats }).then((picked) => picked.moves)
        : // copies: a battler may get its moves tweaked (relics, loadouts) without touching the cache
          this.defaultSet(dto).then((set) => set.map((m) => ({ ...m }))),
      this.canEvolve(dto),
    ]);
    const battler: Battler = {
      id: dto.id,
      name: dto.name,
      level,
      types,
      stats,
      moves,
      ability: pickAbility(dto),
      sprite: this.battleSprite(dto, 'front'),
    };
    // PokéAPI weights are in hectograms.
    if (dto.weight > 0) battler.weight = dto.weight / 10;
    if (canEvolve !== undefined) battler.canEvolve = canEvolve;
    // Level-mode (RPG) Pokémon stay Tera-less; everyone else gets a Tera type that fits its set.
    if (!levelMode) battler.teraType = pickTeraType(battler, moves);
    return battler;
  }

  /**
   * The level-mode (RPG) set on its own: what {@link buildBattlerFromDto} would pick at `level`,
   * and whether every candidate move could be loaded (false: don't keep it).
   */
  levelMoveset(
    dto: PokemonDto,
    level: number,
  ): Promise<{ moves: BattleMove[]; complete: boolean }> {
    return this.pickMoves(dto, level, {
      types: ownerOf(dto).types,
      stats: quickStats(baseStatsOf(dto), level),
    });
  }

  /** First ability slot (non-hidden preferred) the engine actually models. */
  pickAbility(dto: PokemonDto): AbilityId | undefined {
    return pickAbility(dto);
  }

  /** Whether the species still has an evolution (Eviolite); undefined when unknown. */
  private async canEvolve(dto: PokemonDto): Promise<boolean | undefined> {
    try {
      const speciesName = dto.species?.name ?? dto.name;
      const species = await this.api.species(speciesName);
      const chain = await this.api.evolutionChain(idFromUrl(species.evolution_chain.url));
      const link = findLink(chain.chain, species.name);
      return link ? link.evolves_to.length > 0 : undefined;
    } catch {
      return undefined;
    }
  }

  /** Base-stat total (BST) — used to gauge a Pokémon's raw power tier. */
  totalBaseStats(dto: PokemonDto): number {
    return dto.stats.reduce((sum, s) => sum + s.base_stat, 0);
  }

  /**
   * Battle sprite for a fighter. We prefer the high-resolution official artwork
   * so it stays crisp when scaled up on desktop; the small Showdown pixel
   * sprites blur badly at 140px. Falls back to Showdown, then the artwork CDN.
   */
  battleSprite(dto: PokemonDto, facing: 'front' | 'back'): string {
    const art = dto.sprites.other?.['official-artwork']?.front_default;
    const showdown = dto.sprites.other?.showdown;
    const fallback = facing === 'back' ? showdown?.back_default : showdown?.front_default;
    return art ?? fallback ?? officialArtwork(dto.id);
  }

  /* ------------------------------------------------------------- internals */

  /**
   * Pick up to four moves. Default: a role-based set from the species' whole level-up learnset
   * (best attacks with type coverage plus one utility move, see {@link pickMoveset}). When
   * `atLevel` is given (RPG mode): the moves known at that level, most-recently-learned first —
   * so movesets scale as a Pokémon levels up. A Pokémon left with nothing usable gets Struggle.
   */
  private async pickMoves(
    dto: PokemonDto,
    atLevel?: number,
    owner: Pick<Battler, 'types' | 'stats'> = ownerOf(dto),
  ): Promise<{ moves: BattleMove[]; complete: boolean }> {
    let names: string[];
    if (atLevel !== undefined) {
      // Earliest level-up level per move, capped at the current level.
      const byMove = new Map<string, number>();
      for (const m of dto.moves) {
        for (const d of m.version_group_details) {
          if (d.move_learn_method.name !== 'level-up') continue;
          if (d.level_learned_at > atLevel) continue;
          const prev = byMove.get(m.move.name);
          if (prev === undefined || d.level_learned_at < prev)
            byMove.set(m.move.name, d.level_learned_at);
        }
      }
      names = [...byMove.entries()]
        .sort((a, b) => b[1] - a[1]) // most recently learned first
        .slice(0, LEVEL_MOVE_CANDIDATES)
        .map(([name]) => name);
    } else {
      // The whole level-up learnset (not just the first entries in API order), latest first.
      const learnedAt = new Map<string, number>();
      for (const m of dto.moves) {
        for (const d of m.version_group_details) {
          if (d.move_learn_method.name !== 'level-up') continue;
          learnedAt.set(m.move.name, Math.max(learnedAt.get(m.move.name) ?? 0, d.level_learned_at));
        }
      }
      names = [...learnedAt.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, LEARNSET_CAP)
        .map(([name]) => name);
    }

    const details = await Promise.all(
      names.map((n) => this.api.move(n).catch(() => null as MoveDto | null)),
    );
    const all = details.filter((d): d is MoveDto => !!d).map((d) => convertMove(d));

    let chosen: BattleMove[];
    if (atLevel !== undefined) {
      // Level mode keeps recency order; one utility move joins when there are two attacks.
      const damaging = all.filter((m) => m.damageClass !== 'status' && m.power > 0);
      const utility = pickMoveset(
        all.filter((m) => m.damageClass === 'status'),
        owner,
      );
      chosen =
        utility.length && damaging.length > 1
          ? [...damaging.slice(0, MOVE_SLOTS - 1), utility[0]!]
          : damaging.slice(0, MOVE_SLOTS);
      if (!chosen.length) chosen = utility.slice(0, MOVE_SLOTS);
    } else {
      chosen = pickMoveset(all, owner, MOVE_SLOTS);
    }
    return { moves: chosen.length ? chosen : [STRUGGLE], complete: all.length === names.length };
  }

  /* --------------------------------------------- trainer loadouts (Team Builder, v3.1.7) */

  /**
   * Build a battler from a trainer's saved loadout (Team Builder member): the chosen moves,
   * ability, nature and nickname are applied. `level` overrides the loadout's own level when a
   * mode dictates one (Arena, Gauntlet). Invalid or status-only move choices fall back to the
   * default set, an unmodelled ability to the default ability. Resolve the nature with
   * `resolveLoadout` from `./loadout`.
   */
  async fromLoadout(
    loadout: {
      readonly id: number | string;
      readonly nickname?: string;
      readonly ability?: string;
      readonly moves?: readonly string[];
      readonly level?: number;
      readonly nature?: { readonly increased: StatKey | null; readonly decreased: StatKey | null };
    },
    level?: number,
  ): Promise<Battler> {
    const dto = await this.api.pokemon(String(loadout.id).toLowerCase());
    const lvl = level ?? loadout.level ?? 50;
    // The regular build supplies types, sprite, weight, evolution flag and the default set.
    const [base, chosen] = await Promise.all([
      this.buildBattlerFromDto(dto, lvl),
      this.loadoutMoves(loadout.moves ?? []),
    ]);
    const canFight = chosen.some((m) => m.damageClass !== 'status' && m.power > 0);
    const moves = canFight ? chosen : base.moves;
    const ability =
      loadout.ability && isAbilityId(loadout.ability) ? loadout.ability : base.ability;
    const nickname = loadout.nickname?.trim();
    const battler: Battler = {
      ...base,
      name: nickname || base.name,
      stats: quickStats(baseStatsOf(dto), lvl, loadout.nature),
      moves,
      ability,
    };
    // The Tera type follows the moves the trainer actually picked.
    if (canFight && base.teraType !== undefined) battler.teraType = pickTeraType(battler, moves);
    return battler;
  }

  /** The default move set's names (the engine's own pick), for new loadouts. */
  async defaultMoveNames(dto: PokemonDto): Promise<string[]> {
    const moves = await this.defaultSet(dto);
    return moves.filter((m) => m !== STRUGGLE && m.name !== STRUGGLE.name).map((m) => m.name);
  }

  /** The cached role-based set of a species (picked against its level-50 stats). */
  private defaultSet(dto: PokemonDto): Promise<BattleMove[]> {
    let set = this.defaultSets.get(dto.id);
    if (!set) {
      const forget = () => this.defaultSets.delete(dto.id);
      set = this.pickMoves(dto).then(
        ({ moves, complete }) => {
          // A set picked with moves missing (offline) must not stick for the whole session.
          if (!complete) forget();
          return moves;
        },
        (error: unknown) => {
          forget();
          throw error;
        },
      );
      this.defaultSets.set(dto.id, set);
    }
    return set;
  }

  /** Engine moves for the chosen move names (unknown or unreachable ones are skipped). */
  private async loadoutMoves(names: readonly string[]): Promise<BattleMove[]> {
    const unique = [...new Set(names)].slice(0, MOVE_SLOTS);
    const moves = await Promise.all(
      unique.map(async (name): Promise<BattleMove | null> => {
        try {
          return convertMove(await this.api.move(name));
        } catch {
          return null;
        }
      }),
    );
    return moves.filter((m): m is BattleMove => m !== null);
  }
}
