import { DestroyRef, Injectable, InjectionToken, inject, signal } from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import { SaveService } from '../../../core/storage/save.service';
import { ToastService } from '../../../core/ui/toast/toast.service';
import type { SeededRng } from '../../../core/utils/rng';
import { getMap } from '../../../game/rpg/maps';
import { drawRng, randomSeed, type RngStream } from '../../../game/rpg/random';
import type { RpgSave } from '../../../game/rpg/rpg-types';
import { sanitizeSave } from '../../../game/rpg/save';
import { LESSON_KEY, asLessonState, hasBattled, type LessonState } from '../../../game/rpg/tutorial';

const SAVE_KEY = 'rpg:save';

/** Where new adventures get their seed; specs provide a fixed one. */
export const RPG_SEED = new InjectionToken<() => number>('rpg-seed', { providedIn: 'root', factory: () => randomSeed });

export type RpgPhase = 'title' | 'overworld' | 'battle' | 'dialogue' | 'menu' | 'shop' | 'starter' | 'evolve' | 'panel';

export type SaveSlot = 1 | 2 | 3;

/** Which camp, garden or notice board screen the `panel` phase shows. */
export type RpgPanel = { readonly kind: 'camp' } | { readonly kind: 'garden' } | { readonly kind: 'board'; readonly town: string };

/** Title-screen preview of one save slot. */
export type SlotInfo =
  | { readonly slot: SaveSlot; readonly empty: true }
  | {
      readonly slot: SaveSlot;
      readonly empty: false;
      readonly name: string;
      readonly badges: number;
      readonly party: number;
      readonly topLevel: number;
      readonly map: string;
      readonly nuzlocke: boolean;
      readonly fallen: number;
      readonly battled: boolean;
    };

/** Phases without the overworld on screen: its toast bubble can't be seen there. */
const BUBBLELESS: ReadonlySet<RpgPhase> = new Set(['battle', 'menu', 'shop', 'panel']);

/**
 * The state every part of the Adventure shares: the current save, its slot and persistence, the
 * phase on screen and the message bubble. Depends on no other Adventure service.
 */
@Injectable({ providedIn: 'root' })
export class RpgStore {
  private readonly storage = inject(SaveService);
  private readonly i18n = inject(I18nService);
  private readonly globalToast = inject(ToastService);

  readonly phase = signal<RpgPhase>('title');
  readonly game = signal<RpgSave | null>(null);
  readonly panel = signal<RpgPanel | null>(null);
  /** Which of the three save slots the session plays in (slot 1 = legacy key). */
  readonly slot = signal<SaveSlot>(1);
  /** Title-screen previews for all three slots. */
  readonly slots = signal<SlotInfo[]>(this.readSlots());
  readonly hasSave = signal<boolean>(this.readSave() !== null);
  /** A transient one-line message (signs, pickups, …). */
  readonly toast = signal<string | null>(null);
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  /** The save as last written or loaded (serialised), to skip flushes that change nothing. */
  private persisted: string | null = null;

  constructor() {
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') this.flush();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', this.flush);
    const destroyRef = inject(DestroyRef);
    this.storage.onCopy(() => {
      this.flush();
      return !this.unsaved();
    }, destroyRef);
    destroyRef.onDestroy(() => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', this.flush);
    });
  }

  persist(): void {
    const g = this.game();
    if (!g) return;
    if (this.storage.write(this.keyFor(this.slot()), g)) this.persisted = JSON.stringify(g);
    this.hasSave.set(true);
    if (this.phase() === 'title') this.refreshSlots();
  }

  /** Store a changed save and write it out. */
  commit(save: RpgSave): void {
    this.game.set(save);
    this.persist();
  }

  /** Read a slot into the session; null (and nothing changes) when it is empty. */
  load(slot: SaveSlot): RpgSave | null {
    const g = this.readSave(slot);
    if (g) {
      this.persisted = JSON.stringify(g);
      this.game.set(g);
    }
    return g;
  }

  refreshSlots(): void {
    this.slots.set(this.readSlots());
  }

  deleteSlot(slot: SaveSlot): void {
    // The save may be the only trace of earlier battles: its player needs no first-battle hints.
    const old = this.readSave(slot);
    if (old && hasBattled(old) && this.storage.read<LessonState | null>(LESSON_KEY, null, asLessonState) === null) {
      this.storage.write<LessonState>(LESSON_KEY, 'done');
    }
    this.storage.remove(this.keyFor(slot));
    this.refreshSlots();
    this.hasSave.set(this.slots().some((s) => !s.empty));
  }

  /** Erase the finished Nuzlocke run, go back to the title and say how it ended. */
  endRun(fallen: number): void {
    const name = this.game()?.name ?? 'Trainer';
    this.deleteSlot(this.slot());
    this.game.set(null);
    this.phase.set('title');
    this.globalToast.show({
      title: this.i18n.t("{0}'s Nuzlocke run is over", [name]),
      text: this.i18n.plural(
        fallen,
        '{0} partner fell along the way. The save has been laid to rest — honor them with a fresh start.',
        '{0} partners fell along the way. The save has been laid to rest — honor them with a fresh start.',
      ),
      icon: 'skull',
      kind: 'info',
    });
  }

  /**
   * The next random generator of `stream`, counted in the save. The count is written with the next
   * persist, together with whatever the draw led to.
   */
  draw(stream: RngStream): SeededRng | null {
    const g = this.game();
    if (!g) return null;
    const d = drawRng(g.rng, stream);
    this.game.set({ ...g, rng: d.state });
    return d.rng;
  }

  hasFlag(flag: string): boolean {
    return !!this.game()?.flags[flag];
  }

  setFlag(flag: string): void {
    const g = this.game();
    if (g) this.commit({ ...g, flags: { ...g.flags, [flag]: true } });
  }

  awardBadge(badge: string): void {
    const g = this.game();
    if (!g || g.badges.includes(badge)) return;
    this.commit({ ...g, badges: [...g.badges, badge] });
  }

  showToast(text: string, ms = 2600): void {
    if (BUBBLELESS.has(this.phase())) {
      this.globalToast.show({ title: text, icon: 'info', kind: 'info' }, ms);
      return;
    }
    this.toast.set(this.i18n.t(text));
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(null), ms);
  }

  /** Save when the page is hidden/closed or the save is copied — per-step persistence alone can lose the last moves. */
  private readonly flush = (): void => {
    // An untouched state must not overwrite what another tab or a restore wrote meanwhile.
    if (this.unsaved()) this.persist();
  };

  private unsaved(): boolean {
    return this.phase() !== 'title' && JSON.stringify(this.game()) !== this.persisted;
  }

  /** Slot 1 stays on the legacy key so existing adventures keep working. */
  private keyFor(slot: number): string {
    return slot === 1 ? SAVE_KEY : `${SAVE_KEY}:${slot}`;
  }

  private readSave(slot: SaveSlot = this.slot()): RpgSave | null {
    const key = this.keyFor(slot);
    const raw = this.storage.read<unknown>(key, null);
    if (raw === null) return null;
    const g = sanitizeSave(raw);
    // Unrecoverable: keep a copy for manual rescue instead of silently showing an empty slot.
    if (!g && this.storage.read<unknown>(`${key}:quarantine`, null) === null) this.storage.write(`${key}:quarantine`, raw);
    return g;
  }

  private readSlots(): SlotInfo[] {
    return ([1, 2, 3] as const).map((slot) => {
      const g = this.readSave(slot);
      if (!g) return { slot, empty: true as const };
      return {
        slot,
        empty: false as const,
        name: g.name,
        badges: g.badges.length,
        party: g.party.length,
        topLevel: g.party.reduce((m, p) => Math.max(m, p.level), 0),
        map: getMap(g.map)?.name ?? g.map,
        nuzlocke: !!g.nuzlocke,
        fallen: g.nuzlocke?.fallen.length ?? 0,
        battled: hasBattled(g),
      };
    });
  }
}
