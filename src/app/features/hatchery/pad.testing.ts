/** A gamepad for the specs whose buttons the test holds down; the page asks for it once per frame. */
import { vi } from 'vitest';

export const DPAD = { up: 1 << 12, down: 1 << 13, left: 1 << 14, right: 1 << 15 } as const;
export const RB = 1 << 5;

/** Put it in before the page is made, or it is only seen once the browser reports it. */
export function plugIn() {
  let held = 0;
  let connected = true;
  let asked = 0;
  const read = () => {
    asked++;
    return [
      {
        connected,
        axes: [0, 0],
        buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: !!(held & (1 << i)) })),
      },
    ] as unknown as Gamepad[];
  };
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: read });
  /** Until the page has looked at the buttons twice more, however slow the frames are. */
  const seen = async () => {
    const target = asked + 2;
    await vi.waitFor(
      () => {
        if (asked < target) throw new Error('nobody reads the gamepad');
      },
      { timeout: 5000, interval: 5 },
    );
  };
  return {
    seen,
    hold: async (bits: number) => {
      held = bits;
      await seen();
    },
    /** Down and up again. */
    push: async (bits: number) => {
      held = bits;
      await seen();
      held = 0;
      await seen();
    },
    /** The battery is empty; the page asks one last time. */
    pullOut: async () => {
      const last = asked;
      connected = false;
      await vi.waitFor(() => {
        if (asked === last) throw new Error('nobody reads the gamepad');
      });
    },
    remove: () => void Reflect.deleteProperty(navigator, 'getGamepads'),
  };
}
