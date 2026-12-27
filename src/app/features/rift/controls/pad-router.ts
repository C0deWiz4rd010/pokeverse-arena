/**
 * Where the gamepad goes: into the game, or through the pause menu when that is open. Start opens
 * and closes it, so its edge is watched here, across both.
 */
import type { PadState } from '../../../core/input/gamepad';
import type { InputHub } from '../../../core/input/input-hub';
import { driveControls } from '../../rpg/ui/pad-navigation';
import { scrollInstead } from './pad-scroll';
import { PAD_START } from './rift-input';

export interface PadRouterHost {
  /** The pause menu, while it is open and nothing lies over it. */
  menu(): HTMLElement | null;
  goOn(): void;
}

export class PadRouter {
  private startDown = false;

  constructor(
    private readonly hub: InputHub,
    private readonly host: PadRouterHost,
  ) {}

  /** One frame of the pad; null when there is none. */
  readonly frame = (state: PadState | null): void => {
    const down = ((state?.held ?? 0) & PAD_START) !== 0;
    const start = down && !this.startDown;
    this.startDown = down;
    // The menu as it was before this press, which may be the one that opens it.
    const menu = this.host.menu();
    if (this.hub.pad(state) || !state || !menu) return;
    if (start) this.host.goOn();
    else if (!scrollInstead(menu, state.nav)) driveControls(menu, state, () => this.host.goOn());
  };
}
