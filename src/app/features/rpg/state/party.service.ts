import { Injectable, computed, inject, signal } from '@angular/core';
import { PokeApiClient } from '../../../core/api/pokeapi.client';
import { idFromUrl } from '../../../core/api/pokeapi-endpoints';
import { SpeciesNamesService } from '../../../core/api/species-names';
import { CollectionService } from '../../../core/collection/collection.service';
import { I18nService, tr, type I18nText } from '../../../core/i18n/i18n.service';
import { recordProgress } from '../../../core/progress/record';
import { titleCase } from '../../../core/ui/format';
import { addCatch, buryParty, evolveMon, healAtCenter, placeMon, withoutBattle } from '../../../game/rpg/battle-outcome';
import { evolutionAt, friendshipAt, friendshipEvolutions, levelUpEvolutions } from '../../../game/rpg/evolution';
import { BASE_HAPPINESS, newlyTrusting } from '../../../game/rpg/happiness';
import * as inventory from '../../../game/rpg/inventory';
import { depositToBox, makePartyMon, rename, setLead, withdrawFromBox } from '../../../game/rpg/party';
import type { FallenMon, ItemId, PartyMon } from '../../../game/rpg/rpg-types';
import { timeBand } from '../../../game/rpg/time';
import { BattleService } from '../../battle/battle.service';
import { IndividualService } from './individual.service';
import { RpgStore } from './rpg-store';

/** A queued evolution to play after a battle. */
export interface EvoEntry {
  readonly uid: string;
  readonly from: string;
  readonly fromId: number;
  readonly to: string;
  readonly toId: number;
  readonly level: number;
}

/** The player's Pokémon and belongings: team, box, Bag, money, dex and evolutions. */
@Injectable({ providedIn: 'root' })
export class PartyService {
  private readonly store = inject(RpgStore);
  private readonly battle = inject(BattleService);
  private readonly api = inject(PokeApiClient);
  private readonly collection = inject(CollectionService);
  private readonly individuals = inject(IndividualService);
  private readonly i18n = inject(I18nService);
  private readonly names = inject(SpeciesNamesService);

  readonly party = computed<PartyMon[]>(() => this.store.game()?.party ?? []);
  readonly box = computed(() => this.store.game()?.box ?? []);
  readonly bag = computed<Partial<Record<ItemId, number>>>(() => this.store.game()?.bag ?? {});
  readonly money = computed<number>(() => this.store.game()?.money ?? 0);
  readonly badges = computed<string[]>(() => this.store.game()?.badges ?? []);
  /** Memorial of lost partners (empty on classic saves). */
  readonly fallen = computed<readonly FallenMon[]>(() => this.store.game()?.nuzlocke?.fallen ?? []);
  /** Evolutions queued by the last battle, played in the `evolve` phase. */
  readonly evolutions = signal<EvoEntry[]>([]);

  /**
   * Build a Pokémon from species/level and add it to the party (or box if full). `flag` is set in
   * the same write, so a one-time gift can't be had twice by reloading.
   */
  async grant(species: string, level: number, flag?: string): Promise<PartyMon | null> {
    if (!this.store.game()) return null;
    try {
      const b = await this.battle.buildBattler(species, level);
      // The save moved on while we were loading: read it again.
      const g = this.store.game();
      if (!g) return null;
      const mon = makePartyMon(b.name, b.id, level, b.stats.hp);
      this.collection.register(b.id, { shiny: false, source: 'adventure' });
      const next = placeMon(g, mon).save;
      this.store.commit(flag ? { ...next, flags: { ...next.flags, [flag]: true } } : next);
      // nature, ability and moves; whatever is out of reach is filled at its first battle
      await this.individuals.ensure(mon.uid);
      return this.individuals.find(mon.uid) ?? mon;
    } catch {
      return null;
    }
  }

  /** Add a freshly-caught mon to the party (or box) and record the dex entry. */
  addCaught(mon: PartyMon): 'party' | 'box' {
    const g = this.store.game();
    if (!g) return 'box';
    const r = addCatch(g, mon, timeBand());
    this.collection.register(mon.dexId, { shiny: !!mon.shiny, source: 'adventure' });
    this.store.commit(r.save);
    recordProgress({ kind: 'catch', dex: mon.dexId });
    return r.where;
  }

  markSeen(dexId: number): void {
    const g = this.store.game();
    if (!g || g.seen.includes(dexId)) return;
    this.store.game.set({ ...g, seen: [...g.seen, dexId] });
  }

  /** Persist a party array (HP/XP/level writeback, catches). */
  applyParty(party: PartyMon[]): void {
    const g = this.store.game();
    if (g) this.store.commit(withoutBattle({ ...g, party }));
  }

  /**
   * Nuzlocke-aware party writeback: on a Nuzlocke save the fainted are moved
   * to the memorial and leave the party; classic saves persist unchanged.
   * Returns the survivors and whoever was lost (for the battle result lines).
   */
  applyPartyWithBurial(party: PartyMon[]): { survivors: PartyMon[]; lost: FallenMon[] } {
    const g = this.store.game();
    if (!g?.nuzlocke) {
      this.applyParty(party);
      return { survivors: party, lost: [] };
    }
    const r = buryParty({ ...g, nuzlocke: g.nuzlocke }, party);
    this.store.commit(r.save);
    return { survivors: r.survivors, lost: r.lost };
  }

  /** Heal the whole party (Pokémon Center). */
  healAtCenter(): void {
    const g = this.store.game();
    if (g) this.store.commit(healAtCenter(g));
  }

  setLead(index: number): void {
    const g = this.store.game();
    if (g) this.store.commit({ ...g, party: setLead(g.party, index) });
  }

  deposit(index: number): void {
    const g = this.store.game();
    if (!g) return;
    const r = depositToBox(g.party, g.box, index);
    if (!r.ok) {
      this.store.showToast('You need at least one Pokémon with you.');
      return;
    }
    this.store.commit({ ...g, party: r.party, box: r.box });
  }

  withdraw(index: number): void {
    const g = this.store.game();
    if (!g) return;
    const r = withdrawFromBox(g.party, g.box, index);
    if (!r.ok) {
      this.store.showToast('Your team is full (6).');
      return;
    }
    this.store.commit({ ...g, party: r.party, box: r.box });
  }

  rename(uid: string, name: string): void {
    const g = this.store.game();
    if (g) this.store.commit({ ...g, party: rename(g.party, uid, name), box: rename(g.box, uid, name) });
  }

  itemCount(id: ItemId): number {
    const g = this.store.game();
    return g ? inventory.itemCount(g, id) : 0;
  }

  addItem(id: ItemId, qty = 1): void {
    const g = this.store.game();
    if (g) this.store.commit(inventory.addItem(g, id, qty));
  }

  /** Remove one of an item; returns false if none were held. */
  consumeItem(id: ItemId): boolean {
    const g = this.store.game();
    const next = g && inventory.consumeItem(g, id);
    if (!next) return false;
    this.store.commit(next);
    return true;
  }

  spend(amount: number): boolean {
    const g = this.store.game();
    const next = g && inventory.spend(g, amount);
    if (!next) return false;
    this.store.commit(next);
    return true;
  }

  /**
   * Use a healing/status/revive item on a party member from the field menu.
   * Returns a result message, or a reason string when it has no effect.
   */
  useFieldItem(id: ItemId, index: number, pp?: inventory.PpTarget): string {
    const g = this.store.game();
    if (!g) return 'You have none of those.';
    const r = inventory.useFieldItem(g, id, index, pp);
    if (r.save) this.store.commit(r.save);
    return r.message;
  }

  /** Unequip a party member's held item back into the Bag. */
  takeHeld(index: number): void {
    const g = this.store.game();
    const r = g && inventory.takeHeld(g, index);
    if (!r?.save) return;
    this.store.commit(r.save);
    this.store.showToast(r.message);
  }

  /** The evolution a species qualifies for at `level`, by level or else by friendship (cache-first). */
  async evolutionFor(
    species: string,
    level: number,
    happiness = BASE_HAPPINESS,
  ): Promise<{ to: string; toId: number; minLevel: number } | null> {
    try {
      const chain = await this.chainOf(species);
      const byLevel = evolutionAt(levelUpEvolutions(chain), species, level);
      if (byLevel) return byLevel;
      const friend = friendshipAt(friendshipEvolutions(chain), species, happiness, timeBand());
      return friend && { to: friend.to, toId: friend.toId, minLevel: level };
    } catch {
      return null;
    }
  }

  /** What to say about who has just come to trust the trainer, and whether an evolution may follow. */
  async trustLines(before: readonly PartyMon[], after: readonly PartyMon[]): Promise<I18nText[]> {
    const lines: I18nText[] = [];
    for (const mon of newlyTrusting(before, after)) {
      const grew = mon.level > before.find((b) => b.uid === mon.uid)!.level;
      let mayEvolve = false;
      try {
        // an evolution that follows from this very level-up needs no forecast
        mayEvolve =
          !!friendshipEvolutions(await this.chainOf(mon.species))[mon.species] &&
          !(grew && (await this.evolutionFor(mon.species, mon.level, mon.happiness)));
      } catch {
        /* offline: the plain sentence still holds */
      }
      const name = mon.nickname ? titleCase(mon.nickname) : this.names.name(mon.species);
      const text = mayEvolve
        ? '{0} trusts you completely. It may evolve at its next level.'
        : '{0} trusts you completely.';
      lines.push(tr(text, [name]));
    }
    return lines;
  }

  /** {@link trustLines} as toasts, for where there is no result screen. */
  async trustTips(before: readonly PartyMon[], after: readonly PartyMon[]): Promise<void> {
    for (const line of await this.trustLines(before, after)) {
      this.store.showToast(this.i18n.t(line.text, line.params), 4200);
    }
  }

  private async chainOf(species: string) {
    const sp = await this.api.species(species);
    return this.api.evolutionChain(idFromUrl(sp.evolution_chain.url));
  }

  /** Apply one evolution to a party member (recompute max HP, keep HP ratio, dex). */
  async applyEvolution(uid: string, to: string, toId: number): Promise<void> {
    const mon = this.store.game()?.party.find((m) => m.uid === uid);
    if (!mon) return;
    let maxHp = mon.maxHp;
    try {
      const built = await this.battle.buildBattler(to, mon.level);
      maxHp = built.stats.hp;
    } catch {
      /* keep old maxHp */
    }
    // The save moved on while we were loading (tap, menu, next evolution): read it again.
    const g = this.store.game();
    const next = g && evolveMon(g, uid, to, toId, maxHp);
    if (!next) return;
    this.collection.register(toId, { shiny: !!mon.shiny, source: 'adventure' });
    this.store.commit(next);
    recordProgress({ kind: 'evolve', to: toId });
    await this.individuals.afterEvolution(mon);
  }
}
