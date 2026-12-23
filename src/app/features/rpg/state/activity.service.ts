import { Injectable, effect, inject, untracked } from '@angular/core';
import { SpeciesNamesService } from '../../../core/api/species-names';
import { I18nService } from '../../../core/i18n/i18n.service';
import { claim, openBoard, recordTask, type Reward } from '../../../game/rpg/board';
import { cook, playWithTeam, type Dish, DISHES } from '../../../game/rpg/cooking';
import { forageDay } from '../../../game/rpg/forage';
import { clampGarden, harvest, plant, water } from '../../../game/rpg/garden';
import { ensureOutbreak, outbreakOn } from '../../../game/rpg/outbreak';
import type { BerryId, DishId, RpgSave } from '../../../game/rpg/rpg-types';
import { PartyService } from './party.service';
import { RpgStore, type RpgPanel } from './rpg-store';
import { WorldService } from './world.service';

/** Camp, berry garden, notice boards and the day's mass outbreak. */
@Injectable({ providedIn: 'root' })
export class ActivityService {
  private readonly store = inject(RpgStore);
  private readonly world = inject(WorldService);
  private readonly team = inject(PartyService);
  private readonly i18n = inject(I18nService);
  private readonly names = inject(SpeciesNamesService);
  /** The map just arrived at, while its news is still to be told. */
  private arrivedAt: string | null = null;

  constructor() {
    effect(() => {
      if (this.store.phase() === 'overworld') untracked(() => this.announce());
    });
  }

  /* ------------------------------------------------------------ screens */

  openCamp(): void {
    const phase = this.store.phase();
    if ((phase === 'menu' || phase === 'overworld') && this.world.map()?.id.startsWith('route-')) this.show({ kind: 'camp' });
  }

  openGarden(): void {
    this.change((g) => clampGarden(g, Date.now()));
    this.show({ kind: 'garden' });
  }

  openBoard(town: string): void {
    this.change((g) => openBoard(g, town, forageDay()));
    this.show({ kind: 'board', town });
  }

  private show(panel: RpgPanel): void {
    this.store.panel.set(panel);
    this.store.phase.set('panel');
  }

  /* ------------------------------------------------------------- camp */

  cook(id: DishId): { readonly dish: Dish } | null {
    const g = this.store.game();
    const r = g && cook(g, id, forageDay());
    if (!g || !r) return null;
    this.store.commit(r.save);
    void this.team.trustTips(g.party, r.save.party);
    return { dish: DISHES.find((d) => d.id === id)! };
  }

  /** False when the team already played today. */
  play(): boolean {
    const g = this.store.game();
    const next = g && playWithTeam(g, forageDay());
    if (!g || !next) return false;
    this.store.commit(next);
    void this.team.trustTips(g.party, next.party);
    return true;
  }

  /* ------------------------------------------------------------ garden */

  plant(plot: number, berry: BerryId): boolean {
    return this.redraw(this.change((g) => plant(g, plot, berry, Date.now())));
  }

  water(plot: number): boolean {
    return this.change((g) => water(g, plot, Date.now()));
  }

  harvest(plot: number): { readonly berry: BerryId; readonly qty: number } | null {
    const g = this.store.game();
    const r = g && harvest(g, plot, Date.now());
    if (!r) return null;
    this.store.commit(r.save);
    this.redraw(true);
    return r;
  }

  /* ------------------------------------------------------------ boards */

  /** Null when there is nothing to claim; after midnight the board shows the new tasks instead. */
  claim(town: string, task: number): Reward | null {
    const g = this.store.game();
    const r = g && claim(g, town, task, forageDay());
    if (!r) {
      this.change((s) => openBoard(s, town, forageDay()));
      return null;
    }
    this.store.commit(r.save);
    return r.reward;
  }

  recordTask(kind: 'catch' | 'defeat', species: string): void {
    this.change((g) => recordTask(g, kind, species, forageDay()));
  }

  /* ---------------------------------------------------------- outbreak */

  ensureOutbreak(): void {
    this.change((g) => ensureOutbreak(g, forageDay()));
  }

  /** The player came to another map: say so if it swarms. */
  arrive(): void {
    this.ensureOutbreak();
    this.arrivedAt = this.store.game()?.map ?? null;
    this.announce();
  }

  /** Once per arrival, and not behind a dialogue, where the toast would run out unread. */
  private announce(): void {
    const map = this.arrivedAt;
    if (!map || this.store.phase() === 'dialogue') return;
    this.arrivedAt = null;
    const g = this.store.game();
    const o = g?.map === map ? outbreakOn(g, map, forageDay()) : null;
    if (o) this.store.showToast(this.i18n.t('The grass is rustling: a mass outbreak of {0}!', [this.names.name(o.species)]), 3600);
  }

  /** One write of a pure step; false when it changed nothing. */
  private change(step: (save: RpgSave) => RpgSave | null): boolean {
    const g = this.store.game();
    const next = g && step(g);
    if (!next || next === g) return false;
    this.store.commit(next);
    return true;
  }

  private redraw(changed: boolean): boolean {
    if (changed) this.world.mapDirty.update((v) => v + 1);
    return changed;
  }
}
