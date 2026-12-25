/** Steering with the keyboard for looking at the picture. D-2b brings the real controls. */
import type { InputAction, InputContext, InputPress } from '../../core/input/input-hub';
import { headingOf } from '../../game/rift/fixed';
import { encodeInput } from '../../game/rift/input';

const WAY: Partial<Record<InputAction, readonly [x: number, y: number]>> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};
const DODGE: InputAction = 'confirm';

export class DemoKeys implements InputContext {
  readonly level = 'overworld';
  private readonly held = new Set<InputAction>();
  /** Pressed since the last tick: a short tap between two ticks counts too. */
  private tapped = false;

  press({ action, repeat }: InputPress): boolean {
    if (!action || !(WAY[action] || action === DODGE)) return false;
    this.held.add(action);
    if (action === DODGE && !repeat) this.tapped = true;
    return true;
  }

  release(action: InputAction): void {
    this.held.delete(action);
  }

  reset(): void {
    this.held.clear();
    this.tapped = false;
  }

  /** What to do in the next tick. */
  read(): number {
    let x = 0;
    let y = 0;
    for (const action of this.held) {
      const [dx, dy] = WAY[action] ?? [0, 0];
      x += dx;
      y += dy;
    }
    const dodge = this.tapped || this.held.has(DODGE);
    this.tapped = false;
    const moving = x !== 0 || y !== 0;
    return encodeInput({ angle: moving ? headingOf(x, y) : 0, moving, dodge, attacks: 0 });
  }
}
