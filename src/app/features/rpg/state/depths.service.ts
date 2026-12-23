import { Injectable, inject } from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import { trainerSetup } from '../../../game/rpg/battle-outcome';
import { forageDay } from '../../../game/rpg/forage';
import { floorPlan } from '../../../game/rpg/depths/layout';
import {
  NO_DEPTHS,
  buyReward,
  chooseRelic,
  descend,
  drinkSpring,
  enterDepths,
  leaveDepths,
  mineVein,
  wardenDue,
} from '../../../game/rpg/depths/run';
import {
  afterBuying,
  compass,
  exchangeMenu,
  exitMenu,
  petraClosed,
  petraGreeting,
  recordsLine,
  relicMenu,
  startMenu,
  wardenDone,
  type Translate,
} from '../../../game/rpg/depths/script';
import { wardenTrainer } from '../../../game/rpg/depths/tables';
import type { DepthsAction, RpgSave, ScriptNode } from '../../../game/rpg/rpg-types';
import { relicById } from '../../../game/spire/relics';
import { EncounterService } from './encounter.service';
import { RpgStore } from './rpg-store';
import { WorldService } from './world.service';

/** Runs a script in the dialogue box; handed in, so this service never needs the facade. */
export type RunScript = (nodes: readonly ScriptNode[], portrait?: string) => void;

const PETRA = 'miner';

/** Petra, the Warden and the floor features of the Crystal Depths. Must not inject RpgService. */
@Injectable({ providedIn: 'root' })
export class DepthsService {
  private readonly store = inject(RpgStore);
  private readonly world = inject(WorldService);
  private readonly encounters = inject(EncounterService);
  private readonly i18n = inject(I18nService);
  private readonly t: Translate = (text, params) => this.i18n.t(text, params);

  /** A `depths` script node. Every change is checked against the save, so none happens twice. */
  handle(action: DepthsAction, run: RunScript): void {
    const g = this.store.game();
    if (!g) return;
    const depths = g.depths ?? NO_DEPTHS;
    const champion = !!g.flags['beat-champion'];
    switch (action.do) {
      case 'petra':
        run(champion ? petraGreeting(depths.shards, this.t) : petraClosed, PETRA);
        break;
      case 'start-menu':
        if (champion) run(startMenu(depths.lift, !!g.nuzlocke, this.t), PETRA);
        break;
      case 'records':
        run(recordsLine(depths, this.t), PETRA);
        break;
      case 'enter': {
        const next = enterDepths(g, action.floor, forageDay());
        if (next === g) break;
        this.arrive(next);
        this.offer(run);
        break;
      }
      case 'relic':
        if (this.change(g, chooseRelic(g, action.id))) this.store.showToast(`Relic gained: ${relicById(action.id)!.name}`);
        break;
      case 'warden':
        if (depths.run && !this.meetWarden(run)) run(wardenDone, 'spirit');
        break;
      case 'exchange':
        run(exchangeMenu(depths.shards, g.flags, action.page, this.t), PETRA);
        break;
      case 'buy': {
        const { save, result } = buyReward(g, action.id);
        this.change(g, save);
        run(afterBuying(result, 0), PETRA);
        break;
      }
      case 'leave': {
        const banked = depths.run?.shards ?? 0;
        if (!this.change(g, leaveDepths(g))) break;
        this.refreshNpcs();
        this.store.showToast(this.t('Shards banked: {0}.', [banked]));
        break;
      }
    }
  }

  /** A on the exit crystal, a vein or the spring at (x,y). */
  touch(kind: 'exit' | 'vein' | 'spring', x: number, y: number, run: RunScript): void {
    const g = this.store.game();
    const current = g?.depths?.run;
    if (!g || !current) return;
    if (kind === 'exit') {
      run(exitMenu(current.shards, this.t));
      return;
    }
    if (kind === 'vein') {
      const mined = mineVein(g, x, y);
      if (mined) this.spend(mined.save);
      this.store.showToast(mined ? this.t('+{0} crystal shards', [mined.gain]) : 'The vein is dull now.');
      return;
    }
    const drunk = drinkSpring(g, x, y);
    if (drunk) this.spend(drunk);
    this.store.showToast(drunk ? 'The spring refreshes your team.' : 'The spring has run dry.');
  }

  /** A step onto the stairs: the Warden first, then whatever it left, then the next floor. */
  deeper(run: RunScript): void {
    const g = this.store.game();
    if (!g?.depths?.run || this.store.phase() !== 'overworld' || this.meetWarden(run)) return;
    const next = descend(g);
    if (next !== g) this.arrive(next);
  }

  /** Fight an unbeaten Warden or take its relic; false when there is nothing left to settle. */
  private meetWarden(run: RunScript): boolean {
    const current = this.store.game()?.depths?.run;
    if (!current) return false;
    if (wardenDue(current)) {
      const trainer = wardenTrainer(current.floor);
      this.encounters.start({
        ...trainerSetup(trainer, 'spirit'),
        elite: { ai: 'elite', teraAce: trainer.team.length - 1 },
      });
      return true;
    }
    return this.offer(run);
  }

  private offer(run: RunScript): boolean {
    const offer = this.store.game()?.depths?.run?.offer;
    if (!offer?.length) return false;
    run(relicMenu(offer, this.t));
    return true;
  }

  private change(before: RpgSave, next: RpgSave): boolean {
    if (next === before) return false;
    this.store.commit(next);
    return true;
  }

  /** A feature was used up: the renderers redraw it. */
  private spend(next: RpgSave): void {
    this.store.commit(next);
    this.world.mapDirty.update((v) => v + 1);
  }

  private refreshNpcs(): void {
    const map = this.world.map();
    if (map) this.world.ensureNpcs(map);
  }

  /** A new floor is on screen: say which one and where the stairs are. */
  private arrive(save: RpgSave): void {
    this.store.commit(save);
    this.refreshNpcs();
    const floor = save.depths!.run!.floor;
    const { spawn, stairs } = floorPlan(save.map)!;
    this.store.showToast(
      floor % 5 === 0
        ? this.t('Floor {0}. The Crystal Warden waits by the stairs.', [floor])
        : this.t('Floor {0}. Stairs to the {1}.', [floor, this.t(compass(spawn, stairs))]),
    );
  }
}
