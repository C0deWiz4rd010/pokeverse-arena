import { Injectable, inject } from '@angular/core';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import type { PokemonDto } from '../../core/dto/pokeapi.dto';
import { BattlerFactory, baseStatsOf, pickAbility } from '../../core/battle/battler-factory';
import { quickStats } from '../../core/utils/stat-calculator';
import { isPokemonType, type PokemonType } from '../../core/utils/type-chart';
import type { Battler } from '../../game/engine';
import { NATIONAL_DEX_MAX } from '../../core/utils/dex';
import {
  LEGENDARY_POOL,
  cpuLoadout,
  isLittleCupEligible,
  makeTrainer,
  sampleDistinct,
  type TournamentMode,
  type Trainer,
} from '../../game/tournament';

const ALL_DEX_IDS: readonly number[] = Array.from({ length: NATIONAL_DEX_MAX }, (_, i) => i + 1);

function idFromUrl(url: string): number | null {
  const m = url.match(/\/pokemon\/(\d+)\/?$/);
  return m ? Number(m[1]) : null;
}

/**
 * Fetches candidate Pokémon for a tournament mode and turns them into trainers: the
 * player gets fully built battlers, CPU trainers the cheap synthetic ones.
 */
@Injectable({ providedIn: 'root' })
export class TournamentRoster {
  private readonly api = inject(PokeApiClient);
  private readonly battle = inject(BattlerFactory);

  /**
   * Fetch `count` distinct DTOs for the mode. Species are sampled without replacement from the
   * mode's pool (a Mono-Type Cup's type list, the Legendary Cup's titans, the whole dex), and a
   * failed fetch is topped up from the same pool — so a field never repeats a species while the
   * pool lasts and a Mono-Type Cup never gets an off-type refill. The Little Cup keeps only
   * unevolved, low-BST species (judged by their species record).
   */
  async selectDtos(
    mode: TournamentMode,
    count: number,
    monoType: PokemonType | null,
    exclude: Iterable<number> = [],
  ): Promise<PokemonDto[]> {
    const pool = await this.candidatePool(mode, monoType);
    // `exclude`: species already in play (e.g. the player's draft) never join the CPU field.
    const tried = new Set<number>(exclude);
    const out: PokemonDto[] = [];
    const oversample = mode.pool === 'little' ? 3 : 1.25;
    for (let round = 0; out.length < count && round < 12; round++) {
      const need = count - out.length;
      let ids = sampleDistinct(pool, Math.ceil(need * oversample), tried);
      // Pool exhausted (tiny type lists, many failures): reuse it rather than leave the type.
      if (!ids.length) {
        ids = Array.from({ length: need }, () => pool[Math.floor(Math.random() * pool.length)]!);
      }
      ids.forEach((id) => tried.add(id));
      let dtos = await this.fetchDtos(ids);
      if (mode.pool === 'little') dtos = await this.littleCupOnly(dtos);
      out.push(...dtos.slice(0, need));
    }
    if (mode.pool === 'little')
      out.sort((a, b) => this.battle.totalBaseStats(a) - this.battle.totalBaseStats(b));
    else if (mode.pool === 'legendary')
      out.sort((a, b) => this.battle.totalBaseStats(b) - this.battle.totalBaseStats(a));
    // A short field would hand out smaller, easier teams: fail so the player can retry.
    if (out.length < count) throw new Error('Could not load enough Pokémon.');
    return out.slice(0, count);
  }

  /** The dex ids a mode may draw from. */
  private async candidatePool(
    mode: TournamentMode,
    monoType: PokemonType | null,
  ): Promise<readonly number[]> {
    if (mode.monotype && monoType) {
      const typed = await this.typeIds(monoType);
      if (typed.length) return typed;
    }
    if (mode.pool === 'legendary') return LEGENDARY_POOL;
    return ALL_DEX_IDS;
  }

  /** Keep the unevolved, non-legendary, low-BST species (a failed species lookup drops the mon). */
  private async littleCupOnly(dtos: PokemonDto[]): Promise<PokemonDto[]> {
    const checks = await Promise.all(
      dtos.map(async (d) => {
        try {
          const species = await this.api.species(d.id);
          return isLittleCupEligible(species, this.battle.totalBaseStats(d)) ? d : null;
        } catch {
          return null;
        }
      }),
    );
    return checks.filter((d): d is PokemonDto => !!d);
  }

  /** Snake-distribute DTOs into teams; balanced mode sorts by BST first to even out totals. */
  distribute(dtos: PokemonDto[], teams: number, size: number, balanced: boolean): PokemonDto[][] {
    const ordered = balanced
      ? [...dtos].sort((a, b) => this.battle.totalBaseStats(b) - this.battle.totalBaseStats(a))
      : this.shuffle(dtos);
    const out: PokemonDto[][] = Array.from({ length: teams }, () => []);
    let idx = 0;
    for (let r = 0; r < size; r++) {
      const order = r % 2 === 0 ? this.range(teams) : this.range(teams).reverse();
      for (const t of order) {
        if (idx < ordered.length) out[t]!.push(ordered[idx++]!);
      }
    }
    return out;
  }

  /** The draft pool the player picks from (fully built battlers). */
  async draftPool(
    mode: TournamentMode,
    count: number,
    monoType: PokemonType | null,
  ): Promise<Battler[]> {
    const dtos = await this.selectDtos(mode, count, monoType);
    return Promise.all(dtos.map((d) => this.battle.buildBattlerFromDto(d, mode.baseLevel)));
  }

  /** Trainers for `teams`; the one at `playerIndex` is the player with fully built battlers. */
  async buildTrainers(
    teams: PokemonDto[][],
    mode: TournamentMode,
    playerIndex: number,
  ): Promise<Trainer[]> {
    const out: Trainer[] = [];
    for (let i = 0; i < teams.length; i++) {
      const isPlayer = i === playerIndex;
      const team = isPlayer
        ? await Promise.all(
            teams[i]!.map((d) => this.battle.buildBattlerFromDto(d, mode.baseLevel)),
          )
        : teams[i]!.map((d) => this.buildLight(d, mode.baseLevel));
      out.push(makeTrainer(i, isPlayer, team));
    }
    return out;
  }

  /** CPU trainers numbered from 1 (index 0 is the drafted player). */
  buildCpuTrainers(teams: PokemonDto[][], mode: TournamentMode): Trainer[] {
    return teams.map((team, i) =>
      makeTrainer(
        i + 1,
        false,
        team.map((d) => this.buildLight(d, mode.baseLevel)),
      ),
    );
  }

  /**
   * A CPU Pokémon without any move requests: real moves in the class of its stronger attacking
   * stat (with PP), its modelled ability, a role item and a Tera type.
   */
  private buildLight(dto: PokemonDto, level: number): Battler {
    const types = dto.types
      .slice()
      .sort((a, b) => a.slot - b.slot)
      .map((t) => t.type.name)
      .filter(isPokemonType);
    const t = types.length ? types : (['normal'] as PokemonType[]);
    const stats = quickStats(baseStatsOf(dto), level);
    const loadout = cpuLoadout(t, stats);
    const battler: Battler = {
      id: dto.id,
      name: dto.name,
      level,
      types: t,
      stats,
      moves: loadout.moves,
      ability: pickAbility(dto),
      item: loadout.item,
      teraType: loadout.teraType,
      sprite: this.battle.battleSprite(dto, 'front'),
    };
    if (dto.weight > 0) battler.weight = dto.weight / 10;
    return battler;
  }

  /** Distinct National Dex ids of one type (forms beyond the dex are ignored). */
  private async typeIds(type: PokemonType): Promise<number[]> {
    const dto = await this.api.type(type);
    return [
      ...new Set(
        dto.pokemon
          .map((p) => idFromUrl(p.pokemon.url))
          .filter((id): id is number => id !== null && id <= NATIONAL_DEX_MAX),
      ),
    ];
  }

  private async fetchDtos(ids: number[]): Promise<PokemonDto[]> {
    const res = await Promise.all(ids.map((id) => this.api.pokemon(id).catch(() => null)));
    return res.filter((d): d is PokemonDto => !!d);
  }

  private range(n: number): number[] {
    return Array.from({ length: n }, (_, i) => i);
  }

  private shuffle<T>(items: T[]): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j]!, copy[i]!];
    }
    return copy;
  }
}
