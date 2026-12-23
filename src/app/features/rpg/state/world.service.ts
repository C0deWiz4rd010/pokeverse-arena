import { Injectable, computed, inject, signal } from '@angular/core';
import { SfxService } from '../../../core/audio/sfx.service';
import { I18nService, tr } from '../../../core/i18n/i18n.service';
import { berryLoot, canForage, collectForage, forageDay, forageId, forageLoot } from '../../../game/rpg/forage';
import { addItem } from '../../../game/rpg/inventory';
import { ITEMS } from '../../../game/rpg/items-catalog';
import { getMap } from '../../../game/rpg/maps';
import { initNpcPositions, stepWanderers, type NpcPositions } from '../../../game/rpg/npc-walk';
import { stageMap } from '../../../game/rpg/rival';
import type { Direction, MapDef } from '../../../game/rpg/rpg-types';
import { canStep, resolveStep, trainerInSight, walkEffects } from '../../../game/rpg/step';
import { RpgStore } from './rpg-store';

/** Result of attempting a step, so the overworld can animate / react. */
export interface StepResult {
  readonly moved: boolean;
  readonly warped: boolean;
  readonly grass: boolean;
  /** The step was a two-tile ledge hop. */
  readonly hopped?: boolean;
  /** Stairs down were stepped on. */
  readonly deeper?: boolean;
}

/** The map the player is on: position, villagers, what a step or a bush yields. */
@Injectable({ providedIn: 'root' })
export class WorldService {
  private readonly store = inject(RpgStore);
  private readonly sfx = inject(SfxService);
  private readonly i18n = inject(I18nService);

  /** Runtime NPC positions (wanderers move; everyone else mirrors the map def). */
  readonly npcPos = signal<NpcPositions>({});
  private npcMapKey: string | null = null;
  /** Walkable steps since the last field-status (poison) tick. */
  private fieldSteps = 0;
  /** Bumped whenever tiles change without a map switch (renderer redraws). */
  readonly mapDirty = signal(0);

  readonly map = computed<MapDef | null>(() => {
    const g = this.store.game();
    const m = g && getMap(g.map);
    return m ? stageMap(m, g) : null;
  });
  readonly player = computed(() => {
    const g = this.store.game();
    return g ? { x: g.x, y: g.y, facing: g.facing } : null;
  });

  /** Another adventure is on screen now: forget what belonged to the previous one. */
  reset(): void {
    this.fieldSteps = 0;
    this.npcMapKey = null;
    const m = this.map();
    if (m) this.ensureNpcs(m);
  }

  /** Turn to face a direction without moving. */
  face(dir: Direction): void {
    const g = this.store.game();
    if (!g || g.facing === dir) return;
    this.store.game.set({ ...g, facing: dir });
  }

  /** Ensure runtime NPC positions exist for the current map. */
  ensureNpcs(m: MapDef): void {
    const key = m.id + (m.variant ?? '');
    if (this.npcMapKey === key) return;
    this.npcMapKey = key;
    this.npcPos.set(initNpcPositions(m));
  }

  /** Whether the tile ahead in `dir` can be entered (or ledge-hopped over). */
  canStep(dir: Direction): boolean {
    const g = this.store.game();
    const m = this.map();
    if (!g || !m) return false;
    this.ensureNpcs(m);
    return canStep(m, this.npcPos(), g.x, g.y, dir);
  }

  /**
   * Move one tile: applies warps and pickups and charges the step's field effects. `walked` is true
   * unless the player changed maps or stayed put: villagers and trainers take their turn then. `quiet`
   * steps meet no wild Pokémon (Repel, or an item was just found).
   */
  move(dir: Direction): StepResult & { readonly walked: boolean; readonly quiet: boolean } {
    const none = { moved: false, warped: false, grass: false, walked: false, quiet: true };
    const g = this.store.game();
    const m = this.map();
    if (!g || !m) return none;

    this.ensureNpcs(m);
    const step = resolveStep(g, m, this.npcPos(), dir);
    if (step.kind === 'blocked') {
      this.face(dir);
      return none;
    }
    if (step.kind === 'gate') {
      this.face(dir);
      const text = step.text ?? (step.badge && `Ranger: “The road ahead is closed until you hold the ${step.badge}.”`);
      if (text) this.store.showToast(text, 3000);
      return none;
    }
    if (step.kind === 'deeper') {
      this.face(dir);
      return { ...none, deeper: true };
    }
    const { hopped } = step;
    if (step.kind === 'warp') {
      this.store.commit(step.save);
      return { ...none, moved: true, warped: true, hopped };
    }

    const fx = walkEffects(step.save, this.fieldSteps);
    this.fieldSteps = fx.fieldSteps;
    this.store.game.set(fx.save);
    if (fx.repelWoreOff) this.store.showToast('The Repel wore off.');
    if (fx.poisoned !== null) {
      this.store.persist();
      this.store.showToast(`${fx.poisoned} is hurt by poison!`);
    }
    if (step.kind === 'pickup') {
      this.store.persist();
      const found = tr(ITEMS[step.item].name);
      this.store.showToast(
        step.qty > 1 ? this.i18n.t('Found {0} ×{1}!', [found, step.qty]) : this.i18n.t('Found {0}!', [found]),
      );
      this.sfx.play('item');
    }
    const quiet = fx.repelled || step.kind === 'pickup';
    return { moved: true, warped: false, grass: step.grass, hopped, walked: true, quiet };
  }

  /** Wandering villagers amble after the player moves. */
  wander(m: MapDef, player: { readonly x: number; readonly y: number }, rand: () => number): void {
    this.npcPos.set(stepWanderers(m, this.npcPos(), player, rand));
  }

  /** The trainer whose line of sight the player stands in. */
  spotter(m: MapDef): ReturnType<typeof trainerInSight> {
    const g = this.store.game();
    return g ? trainerInSight(g, m, this.npcPos()) : null;
  }

  /** True when the bush at (x,y) still holds today's berry. */
  canForageAt(x: number, y: number): boolean {
    const g = this.store.game();
    const m = this.map();
    if (!g || !m?.forage?.some((f) => f.x === x && f.y === y)) return false;
    return canForage(g.forage, forageId(m.id, x, y), forageDay());
  }

  /** Pick the bush at (x,y): seeded daily loot into the bag, spot spent. False if there is none. */
  forageAt(x: number, y: number): boolean {
    const g = this.store.game();
    const m = this.map();
    if (!g || !m?.forage?.some((f) => f.x === x && f.y === y)) return false;
    const id = forageId(m.id, x, y);
    const day = forageDay();
    if (!canForage(g.forage, id, day)) {
      this.store.showToast('The bush is picked bare — try again tomorrow.');
      return true;
    }
    const loot = forageLoot(id, day);
    const berry = berryLoot(id, day);
    this.store.commit(addItem(addItem({ ...g, forage: collectForage(g.forage, id, day) }, loot), berry, 2));
    this.store.showToast(this.i18n.t('🫐 You foraged a {0} and {1} ×2!', [tr(ITEMS[loot].name), tr(ITEMS[berry].name)]), 2600);
    this.mapDirty.update((v) => v + 1);
    return true;
  }
}
