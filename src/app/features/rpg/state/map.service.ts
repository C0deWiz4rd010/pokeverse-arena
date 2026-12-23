import { Injectable, inject, signal } from '@angular/core';
import { SfxService } from '../../../core/audio/sfx.service';
import { TRAVEL_BLOCK_TEXT, travelBlock, travelTo } from '../../../game/rpg/travel';
import { ActivityService } from './activity.service';
import { EncounterService } from './encounter.service';
import { RpgStore } from './rpg-store';
import { WorldService } from './world.service';

/** The world map screen and fast travel. */
@Injectable({ providedIn: 'root' })
export class MapService {
  private readonly store = inject(RpgStore);
  private readonly world = inject(WorldService);
  private readonly encounters = inject(EncounterService);
  private readonly sfx = inject(SfxService);
  private readonly activity = inject(ActivityService);

  readonly mapOpen = signal(false);
  /** Set right after flying somewhere, while the new town fades in. */
  readonly arriving = signal(false);

  /** From the overworld or the field menu (which it replaces). */
  openMap(): void {
    const phase = this.store.phase();
    if (this.encounters.approach() || (phase !== 'overworld' && phase !== 'menu')) return;
    // a bite would start its battle underneath the map
    this.encounters.cancelCast();
    this.store.phase.set('overworld');
    this.mapOpen.set(true);
  }

  closeMap(): void {
    this.mapOpen.set(false);
  }

  /** Fly to a town's Center door; says why when it can't. */
  travel(townId: string): boolean {
    const g = this.store.game();
    if (!g) return false;
    const approaching = !!this.encounters.approach();
    const block = travelBlock(g, townId, approaching);
    const next = block ? null : travelTo(g, townId);
    if (!next) {
      this.store.showToast(TRAVEL_BLOCK_TEXT[block ?? 'no-center']);
      return false;
    }
    this.encounters.cancelCast();
    this.store.commit(next);
    this.world.reset();
    this.sfx.play('select');
    this.arriving.set(true);
    this.mapOpen.set(false);
    this.activity.arrive();
    return true;
  }
}
