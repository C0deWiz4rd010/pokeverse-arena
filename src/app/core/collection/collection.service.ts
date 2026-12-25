import { Injectable, computed, inject, signal } from '@angular/core';
import { SaveService } from '../storage/save.service';
import { asIdList } from '../storage/guards';
import { isNationalDexId } from '../utils/dex';

/** Save keys of the living dex (kept from the World Explorer, so no migration is needed). */
export const CAUGHT_KEY = 'world:caught';
export const SHINY_KEY = 'world:shiny';

/** Where a catch happened (for messages and future per-source stats). */
export type CatchSource =
  | 'world'
  | 'odyssey'
  | 'spire'
  | 'adventure'
  | 'safari'
  | 'hatchery'
  | 'other';

/**
 * The trainer's living dex: one signal of caught species (plus shinies) shared by the
 * Pokédex, its progress HUD, the command palette and the Profile. Every mode registers its
 * catches here, so a catch shows up everywhere at once — no stale copies.
 */
@Injectable({ providedIn: 'root' })
export class CollectionService {
  private readonly save = inject(SaveService);

  private readonly _caught = signal<ReadonlySet<number>>(this.readIds(CAUGHT_KEY));
  private readonly _shiny = signal<ReadonlySet<number>>(this.readIds(SHINY_KEY));
  readonly caught = this._caught.asReadonly();
  readonly shiny = this._shiny.asReadonly();
  readonly caughtCount = computed(() => this._caught().size);
  /** Catches whose write failed: kept in every re-read until a later write succeeds. */
  private readonly unsavedCaught = new Set<number>();
  private readonly unsavedShiny = new Set<number>();

  constructor() {
    // Another tab caught something: adopt it instead of overwriting it later.
    this.save.onExternalChange(CAUGHT_KEY, () => this.refresh());
    this.save.onExternalChange(SHINY_KEY, () => this.refresh());
  }

  isCaught(dex: number): boolean {
    return this._caught().has(dex);
  }

  isShiny(dex: number): boolean {
    return this._shiny().has(dex);
  }

  /** False while a catch is only in memory, because the browser refused to save it. */
  isSaved(dex: number): boolean {
    return !this.unsavedCaught.has(dex);
  }

  /**
   * Record a catch. Only real National Dex numbers count (fusions and forms do not).
   * Returns true when the species is new to the collection.
   */
  register(dex: number, opts: { shiny?: boolean; source?: CatchSource } = {}): boolean {
    if (!isNationalDexId(dex)) return false;
    // Re-read first so a write from another part of the app is never dropped.
    this.refresh();
    const isNew = !this._caught().has(dex);
    // One that could not be saved is written again: nothing else would before the next new species.
    if (isNew || !this.isSaved(dex)) {
      const next = new Set(this._caught()).add(dex);
      this._caught.set(next);
      this.persist(CAUGHT_KEY, next, dex, this.unsavedCaught);
    }
    if (opts.shiny && (!this._shiny().has(dex) || this.unsavedShiny.has(dex))) {
      const next = new Set(this._shiny()).add(dex);
      this._shiny.set(next);
      this.persist(SHINY_KEY, next, dex, this.unsavedShiny);
    }
    return isNew;
  }

  /**
   * Re-read the saved collection. Cheap; pages call it when they open so catches written
   * directly to the save by a mode that does not use {@link register} yet appear at once.
   */
  refresh(): void {
    const caught = new Set([...this.readIds(CAUGHT_KEY), ...this.unsavedCaught]);
    const shiny = new Set([...this.readIds(SHINY_KEY), ...this.unsavedShiny]);
    if (!sameSet(caught, this._caught())) this._caught.set(caught);
    if (!sameSet(shiny, this._shiny())) this._shiny.set(shiny);
  }

  private persist(
    key: string,
    ids: ReadonlySet<number>,
    added: number,
    unsaved: Set<number>,
  ): void {
    if (this.save.write(key, [...ids])) unsaved.clear();
    else unsaved.add(added);
  }

  private readIds(key: string): ReadonlySet<number> {
    return new Set(this.save.read<number[]>(key, [], asIdList));
  }
}

function sameSet(a: ReadonlySet<number>, b: ReadonlySet<number>): boolean {
  if (a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
}
