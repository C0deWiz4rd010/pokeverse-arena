import { Injectable, computed, inject } from '@angular/core';
import { PokeApiClient } from '../../../core/api/pokeapi.client';
import { SpeciesNamesService } from '../../../core/api/species-names';
import { baseStatsOf } from '../../../core/battle/battler-factory';
import type { MoveDto, PokemonDto } from '../../../core/dto/pokeapi.dto';
import { tr } from '../../../core/i18n/i18n-params';
import { I18nService } from '../../../core/i18n/i18n.service';
import { titleCase } from '../../../core/ui/format';
import { natureByName } from '../../../core/utils/natures';
import { quickStats, type StatKey } from '../../../core/utils/stat-calculator';
import type { Battler, BattleMove } from '../../../game/engine';
import { STRUGGLE } from '../../../game/engine/battle-core';
import { convertMove } from '../../../game/engine/move-convert';
import { catchKey, evolvedAbility, rollAbility, rollNature } from '../../../game/rpg/individual';
import {
  MOVE_SLOTS,
  REMINDER_FEE,
  canReplace,
  forgottenMoves,
  isUsableMove,
  learnedBetween,
  learnedOnEvolution,
  levelUpTable,
  swapMoves,
  teach,
} from '../../../game/rpg/learning';
import type { PartyMon, PendingMove, RpgSave } from '../../../game/rpg/rpg-types';
import { BattleService } from '../../battle/battle.service';
import { RpgStore } from './rpg-store';

/** A move as the Adventure's screens show it. */
export interface MoveInfo {
  readonly slug: string;
  readonly move: BattleMove;
  readonly effectEn: string;
  readonly effectDe: string;
}

const clean = (text: string): string => text.replace(/[\n\f\r­ ]+/g, ' ').trim();

export function moveInfoOf(dto: MoveDto): MoveInfo {
  const flavor = (lang: string): string =>
    clean([...(dto.flavor_text_entries ?? [])].reverse().find((e) => e.language.name === lang)?.flavor_text ?? '');
  const short = dto.effect_entries?.find((e) => e.language.name === 'en')?.short_effect ?? '';
  return {
    slug: dto.name,
    move: convertMove(dto),
    effectEn: clean(short.replaceAll('$effect_chance', String(dto.effect_chance ?? ''))) || flavor('en'),
    effectDe: flavor('de'),
  };
}

/**
 * Every Adventure Pokémon as an individual: its stored moves and PP, nature and ability, and the
 * moves it learns. Whatever can't be resolved right now (offline) is left open and filled later.
 */
@Injectable({ providedIn: 'root' })
export class IndividualService {
  private readonly store = inject(RpgStore);
  private readonly i18n = inject(I18nService);
  private readonly factory = inject(BattleService);
  private readonly api = inject(PokeApiClient);
  private readonly names = inject(SpeciesNamesService);

  /** Moves waiting for a choice. */
  readonly queue = computed<readonly PendingMove[]>(() => this.store.game()?.learn ?? []);

  find(uid: string): PartyMon | undefined {
    const g = this.store.game();
    return g?.party.find((m) => m.uid === uid) ?? g?.box.find((m) => m.uid === uid);
  }

  /** Change one Pokémon (party or box) and write the save. */
  private update(uid: string, change: (m: PartyMon) => PartyMon, extra: (g: RpgSave) => Partial<RpgSave> = () => ({})): void {
    const g = this.store.game();
    if (!g) return;
    const map = (list: PartyMon[]): PartyMon[] => list.map((m) => (m.uid === uid ? change(m) : m));
    this.store.commit({ ...g, ...extra(g), party: map(g.party), box: map(g.box) });
  }

  /** The species data, or null when it can't be had. */
  async dto(species: string): Promise<PokemonDto | null> {
    try {
      return await this.api.pokemon(species);
    } catch {
      return null;
    }
  }

  async moveInfo(slug: string): Promise<MoveInfo | null> {
    try {
      return moveInfoOf(await this.api.move(slug));
    } catch {
      return null;
    }
  }

  private async moveInfos(slugs: readonly string[]): Promise<MoveInfo[]> {
    const all = await Promise.all(slugs.map((s) => this.moveInfo(s)));
    return all.filter((m): m is MoveInfo => m !== null);
  }

  /** Give a stored Pokémon whatever it is still missing: nature, ability, moves. */
  async ensure(uid: string): Promise<PartyMon | undefined> {
    const g = this.store.game();
    const mon = this.find(uid);
    if (!g || !mon) return mon;
    if (!mon.nature) this.update(uid, (m) => ({ ...m, nature: rollNature(g.rng.seed, m.uid) }));
    if (mon.ability && mon.moves) return this.find(uid);
    const dto = await this.dto(mon.species);
    if (!dto) return this.find(uid);
    const ability = mon.ability ?? (dto.abilities ? rollAbility(dto.abilities, g.rng.seed, uid) : undefined);
    const moves = mon.moves ? undefined : await this.levelSet(dto, mon.level);
    // the save moved on while loading: fill only what is still open
    const now = this.find(uid);
    if (now && now.species === mon.species && ((ability && !now.ability) || (moves && !now.moves))) {
      this.update(uid, (m) => ({ ...m, ...(ability && !m.ability ? { ability } : {}), ...(moves && !m.moves ? { moves } : {}) }));
    }
    return this.find(uid);
  }

  /** The names of today's level-mode set, only if it could be resolved completely. */
  private async levelSet(dto: PokemonDto, level: number): Promise<string[] | undefined> {
    try {
      const r = await this.factory.levelMoveset(dto, level);
      const names = r.moves.map((m) => m.name).filter((n) => n !== STRUGGLE.name);
      return r.complete && names.length ? names : undefined;
    } catch {
      return undefined;
    }
  }

  /** The battler of an own Pokémon: its moves, nature and ability. */
  async build(mon: PartyMon): Promise<Battler> {
    const own = (await this.ensure(mon.uid)) ?? mon;
    let battler = await this.factory.buildBattler(own.species, own.level, { levelMoves: true });
    const dto = await this.dto(own.species);
    if (dto?.stats) battler = { ...battler, stats: quickStats(baseStatsOf(dto), own.level, natureByName(own.nature ?? '')) };
    if (dto?.abilities) battler = { ...battler, ability: own.ability as Battler['ability'] };
    if (own.moves) {
      const infos = await this.moveInfos(own.moves);
      // all of them or today's pick: a part of the set would be a different Pokémon
      if (infos.length === own.moves.length) battler = { ...battler, moves: infos.map((i) => i.move) };
    }
    return battler;
  }

  async statsOf(species: string, level: number, nature?: string): Promise<Record<StatKey, number>> {
    const dto = await this.dto(species);
    if (dto?.stats) return quickStats(baseStatsOf(dto), level, natureByName(nature ?? ''));
    return (await this.factory.buildBattler(species, level)).stats;
  }

  /** Nature, ability and moves of a Pokémon that was just caught. */
  async forCatch(mon: PartyMon, ppLeft: ReadonlyMap<string, number>): Promise<PartyMon> {
    const g = this.store.game();
    if (!g) return mon;
    const key = catchKey(g.rng, mon.dexId, mon.level);
    const out: PartyMon = { ...mon, nature: rollNature(g.rng.seed, key) };
    const dto = await this.dto(mon.species);
    if (!dto) return out;
    const ability = dto.abilities ? rollAbility(dto.abilities, g.rng.seed, key) : undefined;
    if (ability) out.ability = ability;
    const moves = await this.levelSet(dto, mon.level);
    if (moves) {
      out.moves = moves;
      const pp = moves.map((n) => ppLeft.get(n));
      if (pp.every((p): p is number => p !== undefined && Number.isFinite(p))) out.pp = pp;
    }
    return out;
  }

  /** The usable moves among `slugs` that the Pokémon doesn't know. */
  private async usable(slugs: readonly string[], known: readonly string[]): Promise<MoveInfo[]> {
    const infos = await this.moveInfos(slugs.filter((s) => !known.includes(s)));
    return infos.filter((i) => isUsableMove(i.move));
  }

  /** Moves a Pokémon reaches by growing from `from` to `to`. */
  async newMoves(mon: PartyMon, from: number, to: number): Promise<MoveInfo[]> {
    const dto = await this.dto(mon.species);
    if (!dto?.moves) return [];
    return this.usable(learnedBetween(levelUpTable(dto), from, to), mon.moves ?? []);
  }

  /**
   * Learn what fits into free slots. Returns the changed Pokémon, the moves learned and those that
   * need a choice.
   */
  learnFree(mon: PartyMon, offers: readonly MoveInfo[]): { mon: PartyMon; learned: string[]; pending: PendingMove[] } {
    let next = mon;
    const learned: string[] = [];
    const pending: PendingMove[] = [];
    for (const offer of offers) {
      if (!next.moves || next.moves.includes(offer.slug)) continue;
      const taught = next.moves.length < MOVE_SLOTS ? teach(next, offer.slug, offer.move.pp ?? 0) : null;
      if (taught) {
        next = taught;
        learned.push(offer.slug);
      } else pending.push({ uid: mon.uid, move: offer.slug });
    }
    return { mon: next, learned, pending };
  }

  /** Add moves to the queue (for Pokémon still with us). */
  enqueue(entries: readonly PendingMove[]): void {
    const g = this.store.game();
    if (!g || !entries.length) return;
    const queued = [...(g.learn ?? [])];
    for (const e of entries) {
      const there = g.party.some((m) => m.uid === e.uid) || g.box.some((m) => m.uid === e.uid);
      if (there && !queued.some((q) => q.uid === e.uid && q.move === e.move)) queued.push(e);
    }
    this.store.commit({ ...g, learn: queued });
  }

  /**
   * Answer the first queued offer: replace the move in `slot`, or `null` for "don't learn". One
   * write, so a reload finds either the question or the answer.
   */
  answer(slot: number | null, offer?: MoveInfo): void {
    const g = this.store.game();
    const head = g?.learn?.[0];
    if (!g || !head) return;
    const rest = g.learn!.slice(1);
    this.update(
      head.uid,
      (m) => (slot === null || !offer ? m : teach(m, offer.slug, offer.move.pp ?? 0, slot) ?? m),
      () => ({ learn: rest.length ? rest : undefined }),
    );
  }

  /** Follow an evolution: the ability keeps its kind, and the new species may offer a move. */
  async afterEvolution(before: PartyMon): Promise<void> {
    const g = this.store.game();
    const mon = this.find(before.uid);
    if (!g || !mon) return;
    const [oldDto, dto] = await Promise.all([this.dto(before.species), this.dto(mon.species)]);
    if (!dto) return;
    if (before.ability && oldDto?.abilities && dto.abilities) {
      const ability = evolvedAbility(oldDto.abilities, dto.abilities, before.ability);
      this.update(mon.uid, (m) => {
        const next: PartyMon = { ...m, ability };
        if (!ability) delete next.ability;
        return next;
      });
    }
    if (!dto.moves) return;
    const offers = await this.usable(learnedOnEvolution(levelUpTable(dto), mon.level), this.find(mon.uid)?.moves ?? []);
    const now = this.find(mon.uid);
    if (!now) return;
    const r = this.learnFree(now, offers);
    if (r.learned.length) this.update(mon.uid, () => r.mon);
    this.enqueue(r.pending);
    for (const slug of r.learned) {
      const line = this.learnedText(r.mon, slug);
      this.store.showToast(this.i18n.t(line.text, line.params), 3200);
    }
  }

  /** The line for the battle log / result screen. */
  learnedText(mon: PartyMon, slug: string) {
    const name = mon.nickname ? titleCase(mon.nickname) : tr(titleCase(mon.species));
    return tr('{0} learned {1}!', [name, this.names.move(slug)]);
  }

  /* ------------------------------------------------------------ move reminder */

  /** Level-up moves the Pokémon could be reminded of. */
  async reminderMoves(mon: PartyMon): Promise<MoveInfo[] | null> {
    const dto = await this.dto(mon.species);
    if (!dto?.moves) return null;
    return this.usable(forgottenMoves(levelUpTable(dto), mon.level, mon.moves ?? []), []);
  }

  /** Teach a remembered move for the fee. False (and nothing paid) when it can't be done. */
  remember(uid: string, offer: MoveInfo, known: readonly BattleMove[], slot?: number): boolean {
    const g = this.store.game();
    const mon = this.find(uid);
    if (!g || !mon || g.money < REMINDER_FEE) return false;
    if (slot !== undefined && !canReplace(known, slot, offer.move)) return false;
    const next = teach(mon, offer.slug, offer.move.pp ?? 0, slot);
    if (!next) return false;
    this.update(uid, () => next, (s) => ({ money: s.money - REMINDER_FEE }));
    return true;
  }

  reorder(uid: string, a: number, b: number): void {
    this.update(uid, (m) => swapMoves(m, a, b));
  }
}
