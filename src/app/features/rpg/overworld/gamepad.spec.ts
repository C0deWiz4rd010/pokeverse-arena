import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GamepadPoller, type PadState } from './gamepad';

function fakePad(pressed: number[] = []): Gamepad {
  const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) }));
  return { connected: true, axes: [0, 0], buttons } as unknown as Gamepad;
}

describe('GamepadPoller', () => {
  let pads: (Gamepad | null)[] = [];
  let frames: (PadState | null)[] = [];
  let poller: GamepadPoller;

  beforeEach(() => {
    pads = [];
    frames = [];
    Object.defineProperty(navigator, 'getGamepads', { value: () => pads, configurable: true });
    poller = new GamepadPoller((s) => frames.push(s && { ...s }));
  });
  afterEach(() => {
    poller.stop();
    vi.restoreAllMocks();
  });

  it('reports a button press once, however long it is held', () => {
    pads = [fakePad([0])];
    poller.poll(0);
    poller.poll(16);
    expect(frames.map((f) => f!.aPressed)).toEqual([true, false]);
  });

  it('repeats a held direction for focus movement', () => {
    pads = [fakePad([13])];
    for (const t of [0, 100, 400, 450, 560]) poller.poll(t);
    expect(frames.map((f) => f!.nav)).toEqual(['down', null, 'down', null, 'down']);
  });

  it('only loops while a pad is connected, and stops with the route', () => {
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(7);
    const cancel = vi.spyOn(window, 'cancelAnimationFrame');
    poller.start();
    expect(raf).not.toHaveBeenCalled();
    pads = [fakePad()];
    window.dispatchEvent(new Event('gamepadconnected'));
    expect(raf).toHaveBeenCalledTimes(1);
    poller.stop();
    expect(cancel).toHaveBeenCalledWith(7);
    window.dispatchEvent(new Event('gamepadconnected'));
    expect(raf).toHaveBeenCalledTimes(1);
  });
});
