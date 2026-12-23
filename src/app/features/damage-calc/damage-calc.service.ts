/** Loads the two Pokémon of the damage calculator and holds what the player set on them. */
import { Injectable, Injector, computed, inject, signal } from '@angular/core';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { SpeciesNamesService } from '../../core/api/species-names';
import { BattlerFactory, baseStatsOf } from '../../core/battle/battler-factory';
import { resolveLoadout } from '../../core/battle/loadout';
import type { PokemonDto } from '../../core/dto/pokeapi.dto';
import { mapLearnset } from '../../core/models/pokemon.model';
import { natureByName } from '../../core/utils/natures';
import { normalizePokemonQuery, parseDexNumber } from '../../core/utils/search';
import { quickStats } from '../../core/utils/stat-calculator';
import type { SideSetup } from '../../game/calc/damage-calc';
import { isAbilityId } from '../../game/engine/abilities';
import type { BattleMove, Battler } from '../../game/engine/battle-types';
import type { ItemId } from '../../game/engine/items';
import { convertMove } from '../../game/engine/move-convert';
import type { BoostableStat } from '../../game/engine/stat-stages';
import { PokedexService } from '../pokedex/pokedex.service';
import { TeamBuilderService } from '../team-builder/team-builder.service';

export interface Loaded {
  readonly dto: PokemonDto;
  /** As the battle would field it, before the player's changes. */
  readonly base: Battler;
  readonly nickname: string;
  /** Index in the stored team, when it came from there. */
  readonly slot: number | null;
}

export interface TeamChoice {
  readonly slot: number;
  readonly nickname: string;
  readonly slug: string;
}

/** What this side was asked to show; it goes into the page's address. */
export interface Wanted {
  readonly id?: number;
  readonly slot?: number;
}

export class CalcSide {
  readonly mon = signal<Loaded | null>(null);
  readonly wanted = signal<Wanted>({});
  readonly loading = signal(false);
  /** Set when a load failed; calling it tries again. */
  readonly retry = signal<(() => void) | null>(null);

  readonly level = signal(50);
  readonly nature = signal('Hardy');
  readonly ability = signal('');
  readonly item = signal<ItemId | ''>('');
  readonly tera = signal(false);
  readonly status = signal<SideSetup['status']>('none');
  readonly hpPercent = signal(100);
  readonly stages = signal<Partial<Record<BoostableStat, number>>>({});

  /** The attack this side would use. */
  readonly move = signal<BattleMove | null>(null);
  readonly moveName = signal('');
  readonly moveFailed = signal(false);

  /** Answers to older requests are dropped. */
  speciesSeq = 0;
  moveSeq = 0;

  readonly setup = computed<SideSetup>(() => ({
    hpPercent: this.hpPercent(),
    stages: this.stages(),
    status: this.status(),
    tera: this.tera(),
  }));

  readonly battler = computed<Battler | null>(() => {
    const mon = this.mon();
    if (!mon) return null;
    const level = this.level();
    const ability = this.ability();
    return {
      ...mon.base,
      level,
      stats: quickStats(baseStatsOf(mon.dto), level, natureByName(this.nature())),
      ability: isAbilityId(ability) ? ability : undefined,
      item: this.item() || undefined,
    };
  });
}

const firstAttack = (moves: readonly BattleMove[]) =>
  moves.find((m) => m.damageClass !== 'status' && m.power > 0) ?? moves[0];

@Injectable()
export class DamageCalcService {
  private readonly api = inject(PokeApiClient);
  private readonly factory = inject(BattlerFactory);
  private readonly names = inject(SpeciesNamesService);
  private readonly pokedex = inject(PokedexService);
  private readonly injector = inject(Injector);

  readonly team = signal<readonly TeamChoice[]>([]);

  async loadTeamChoices(): Promise<void> {
    try {
      // injected on demand: the roster loads its Pokémon as soon as it exists
      const roster = this.injector.get(TeamBuilderService);
      await Promise.all([roster.ready, this.pokedex.ensureLoaded().catch(() => undefined)]);
      const slugs = this.pokedex.names();
      this.team.set(
        roster.stored().map((m, slot) => ({
          slot,
          nickname: m.nickname,
          slug: roster.team().find((t) => t.id === m.id)?.name ?? slugs[m.id - 1] ?? `${m.id}`,
        })),
      );
    } catch {
      this.team.set([]);
    }
  }

  /** A typed name or number (English or German); `false` when it cannot be a Pokémon. */
  pickTyped(side: CalcSide, typed: string): boolean {
    const num = parseDexNumber(typed);
    const key = num !== null ? String(num) : normalizePokemonQuery(typed);
    // only plain slugs and numbers may become part of a request path
    const slug = this.names.slugFor(typed) ?? (/^[a-z0-9-]{1,60}$/.test(key) ? key : null);
    if (!slug) return false;
    void this.loadSpecies(side, slug);
    return true;
  }

  loadSpecies(side: CalcSide, idOrName: string | number, move?: string): Promise<void> {
    return this.load(side, typeof idOrName === 'number' ? { id: idOrName } : {}, move, async () => {
      const dto = await this.api.pokemon(idOrName);
      const base = await this.factory.buildBattlerFromDto(dto, 50);
      return { dto, base, nickname: '', slot: null, nature: 'Hardy' };
    });
  }

  /** A member of the stored team, with the set the battle would really use. */
  loadSlot(side: CalcSide, slot: number, move?: string): Promise<void> {
    return this.load(side, { slot }, move, async () => {
      const roster = this.injector.get(TeamBuilderService);
      await roster.ready;
      const stored = roster.stored()[slot];
      if (!stored) return null;
      const dto = await this.api.pokemon(stored.id);
      const base = await this.factory.fromLoadout(resolveLoadout(stored));
      const nickname = stored.nickname.trim();
      return { dto, base, nickname, slot, nature: stored.natureName || 'Hardy' };
    });
  }

  private async load(
    side: CalcSide,
    wanted: Wanted,
    move: string | undefined,
    build: () => Promise<(Loaded & { nature: string }) | null>,
  ): Promise<void> {
    const seq = ++side.speciesSeq;
    side.moveSeq++;
    side.wanted.set(wanted);
    if (move) side.moveName.set(move);
    side.retry.set(null);
    side.loading.set(true);
    try {
      const found = await build();
      if (seq !== side.speciesSeq) return;
      if (!found) {
        side.wanted.set(side.mon() ? { id: side.mon()!.dto.id } : {});
        return;
      }
      const { nature, ...mon } = found;
      side.mon.set(mon);
      side.wanted.set(mon.slot === null ? { id: mon.dto.id } : { slot: mon.slot });
      side.level.set(mon.base.level);
      side.nature.set(nature);
      side.ability.set(mon.base.ability ?? defaultAbilitySlug(mon.dto));
      side.item.set('');
      side.tera.set(false);
      side.status.set('none');
      side.hpPercent.set(100);
      side.stages.set({});
      const fallback = firstAttack(mon.base.moves);
      const usable = move && this.knows(mon, move) ? move : (fallback?.name ?? '');
      await this.pickMove(side, usable);
    } catch {
      if (seq !== side.speciesSeq) return;
      side.retry.set(() => void this.load(side, wanted, move, build));
    } finally {
      if (seq === side.speciesSeq) side.loading.set(false);
    }
  }

  private knows(mon: Loaded, move: string): boolean {
    return (
      mon.base.moves.some((m) => m.name === move) || mon.dto.moves.some((m) => m.move.name === move)
    );
  }

  /** "Usual set" first, then every other move the species can learn, sorted by its shown name. */
  learnable(mon: Loaded): string[] {
    const usual = new Set(mon.base.moves.map((m) => m.name));
    return mapLearnset(mon.dto)
      .map((m) => m.name)
      .filter((name) => !usual.has(name))
      .sort((a, b) => this.names.move(a).localeCompare(this.names.move(b)));
  }

  async pickMove(side: CalcSide, name: string): Promise<void> {
    const mon = side.mon();
    if (!mon) return;
    const seq = ++side.moveSeq;
    side.moveName.set(name);
    side.moveFailed.set(false);
    const usual = mon.base.moves.find((m) => m.name === name);
    if (usual) {
      side.move.set(usual);
      return;
    }
    // the old attack must not stand under the new name
    side.move.set(null);
    try {
      const move = convertMove(await this.api.move(name));
      if (seq === side.moveSeq) side.move.set(move);
    } catch {
      if (seq === side.moveSeq) side.moveFailed.set(true);
    }
  }
}

function defaultAbilitySlug(dto: PokemonDto): string {
  const sorted = [...(dto.abilities ?? [])].sort((a, b) => a.slot - b.slot);
  return sorted[0]?.ability.name ?? '';
}
