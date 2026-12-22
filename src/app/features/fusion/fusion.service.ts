import { Injectable, computed, inject, signal } from '@angular/core';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { SaveService } from '../../core/storage/save.service';
import { mapPokemon, type Pokemon } from '../../core/models/pokemon.model';
import { fusePokemon, type FusionResult } from '../../game/fusion/fusion';
import { isPokemonType, type PokemonType } from '../../core/utils/type-chart';
import {
  asArrayOf,
  asCount,
  asFiniteNumber,
  asPositiveInt,
  asString,
  isRecord,
  type Guard,
} from '../../core/storage/guards';

/** Highest species id offered by the random pickers (national dex, no forms). */
export const FUSION_MAX_ID = 1025;

/** A saved fusion — enough to rebuild the visual without refetching for the gallery. */
export interface SavedFusion {
  readonly name: string;
  readonly code: string;
  readonly headId: number;
  readonly bodyId: number;
  readonly types: PokemonType[];
  readonly bst: number;
  readonly hueShift: number;
  readonly savedAt: number;
}

const DEX_KEY = 'fusion:dex';

const asSavedFusion: Guard<SavedFusion> = (v) => {
  if (!isRecord(v)) return undefined;
  const name = asString(80)(v['name']);
  const code = asString(40)(v['code']);
  const headId = asPositiveInt(v['headId']);
  const bodyId = asPositiveInt(v['bodyId']);
  const types = asArrayOf<PokemonType>(
    (t) => (typeof t === 'string' && isPokemonType(t) ? t : undefined),
    2,
  )(v['types']);
  const bst = asCount(v['bst']);
  const hueShift = asFiniteNumber(v['hueShift']);
  const savedAt = asCount(v['savedAt']);
  if (
    name === undefined ||
    code === undefined ||
    headId === undefined ||
    bodyId === undefined ||
    !types?.length ||
    bst === undefined
  )
    return undefined;
  return { name, code, headId, bodyId, types, bst, hueShift: hueShift ?? 0, savedAt: savedAt ?? 0 };
};
const asSavedFusionList = asArrayOf(asSavedFusion, 500);

/**
 * Fusion Lab state: the two donor slots, their loaded Pokémon, the derived
 * fusion, and a persisted "Fusion Dex" of keeper splices.
 */
@Injectable({ providedIn: 'root' })
export class FusionService {
  private readonly api = inject(PokeApiClient);
  private readonly save = inject(SaveService);

  readonly headId = signal<number | null>(null);
  readonly bodyId = signal<number | null>(null);
  readonly head = signal<Pokemon | null>(null);
  readonly body = signal<Pokemon | null>(null);
  private readonly pending = signal(0);
  readonly loading = computed(() => this.pending() > 0);
  readonly error = signal<string | null>(null);

  /**
   * The fusion of the two loaded donors — only while the loaded Pokémon match the chosen
   * ids. While a donor is still loading (or after a failed load) there is no fusion, so it
   * can never be saved or shared with mismatched ids.
   */
  readonly fusion = computed<FusionResult | null>(() => {
    const h = this.head();
    const b = this.body();
    if (!h || !b || h.id !== this.headId() || b.id !== this.bodyId()) return null;
    return fusePokemon(h, b);
  });
  /** A complete, consistent fusion that can be registered and shared right now. */
  readonly ready = computed(() => !this.loading() && this.fusion() !== null);

  readonly dex = signal<readonly SavedFusion[]>(this.loadDex());
  readonly isSaved = computed(() => {
    const code = this.fusion()?.code;
    return !!code && this.dex().some((f) => f.code === code);
  });

  constructor() {
    this.save.onExternalChange(DEX_KEY, () => this.dex.set(this.loadDex()));
  }

  private loadDex(): SavedFusion[] {
    return this.save.read<SavedFusion[]>(DEX_KEY, [], asSavedFusionList);
  }

  /**
   * Load one donor slot; stale responses (user re-picked fast) are dropped. A failed load
   * restores the previous donor (id and Pokémon together), so the pair never mismatches.
   */
  async setSlot(slot: 'head' | 'body', id: number): Promise<void> {
    const idSig = slot === 'head' ? this.headId : this.bodyId;
    const monSig = slot === 'head' ? this.head : this.body;
    if (idSig() === id) return;
    const prevMon = monSig();
    const prevId = prevMon && prevMon.id === idSig() ? idSig() : null;
    idSig.set(id);
    this.pending.update((n) => n + 1);
    this.error.set(null);
    try {
      const mon = mapPokemon(await this.api.pokemon(id));
      if (idSig() === id) monSig.set(mon);
    } catch {
      if (idSig() === id) {
        idSig.set(prevId);
        monSig.set(prevId === null ? null : prevMon);
        this.error.set('Could not load that Pokémon — check your connection and retry.');
      }
    } finally {
      this.pending.update((n) => n - 1);
    }
  }

  async setPair(headId: number, bodyId: number): Promise<void> {
    await Promise.all([this.setSlot('head', headId), this.setSlot('body', bodyId)]);
  }

  /**
   * Swap head and body donors (a different fusion — order matters). Ignored while a donor is
   * loading: its response would no longer find its slot.
   */
  swap(): void {
    if (this.loading()) return;
    const h = this.head();
    const b = this.body();
    const hid = this.headId();
    const bid = this.bodyId();
    this.head.set(b);
    this.body.set(h);
    this.headId.set(bid);
    this.bodyId.set(hid);
  }

  randomId(exclude?: number | null): number {
    let id = 1 + Math.floor(Math.random() * FUSION_MAX_ID);
    if (exclude && id === exclude) id = (id % FUSION_MAX_ID) + 1;
    return id;
  }

  toggleSaved(): void {
    const f = this.fusion();
    const h = this.headId();
    const b = this.bodyId();
    if (!f || !h || !b || !this.ready()) return;
    const next = this.dex().some((s) => s.code === f.code)
      ? this.dex().filter((s) => s.code !== f.code)
      : [
          {
            name: f.name,
            code: f.code,
            headId: h,
            bodyId: b,
            types: f.types,
            bst: f.bst,
            hueShift: f.hueShift,
            savedAt: Date.now(),
          },
          ...this.dex(),
        ];
    this.dex.set(next);
    this.save.write(DEX_KEY, next);
  }

  remove(code: string): void {
    const next = this.dex().filter((s) => s.code !== code);
    this.dex.set(next);
    this.save.write(DEX_KEY, next);
  }
}
