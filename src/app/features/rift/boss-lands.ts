import { bossOf } from '../../game/rift/bosses';
import { FOE_STATE } from '../../game/rift/codes';
import type { World } from '../../game/rift/world';

/** Tells when a boss comes down from a leap. No event does, because it changes nothing in the game. */
export class BossLands {
  /** It was in the air in the last tick. */
  private flying = false;

  /** After every tick; true in the one in which it lands. */
  ticked(w: World): boolean {
    const i = w.room.boss ? bossOf(w) : -1;
    const flew = this.flying;
    this.flying = i >= 0 && w.foe.state[i] === FOE_STATE.leaping;
    return flew && !this.flying && i >= 0;
  }
}
