import { LEAP } from '../../../game/rift/bosses';
import { FOE_STATE } from '../../../game/rift/codes';
import type { World } from '../../../game/rift/world';
import { bossWorld, playUntil } from '../boss-room.testing';
import { GROW_MS, airOf, crouchOf, grownOf, liftOf, squashOf } from './boss-moves';

const inAir = ({ foe }: World, i: number) => i >= 0 && foe.state[i] === FOE_STATE.leaping;

describe('the moves of a boss', () => {
  it('crouches, rises and comes down with the leap of the rules', () => {
    const w = bossWorld(0);
    const crouch: number[] = [];
    const air: number[] = [];
    playUntil(w, inAir, () => {
      const i = w.foe.kind.findIndex(Boolean);
      if (i >= 0) crouch.push(crouchOf(w, i, 1));
      if (i >= 0 && inAir(w, i)) air.push(airOf(w, i, 0));
    });
    // The last one is in the air already.
    expect(crouch.at(-1)).toBe(0);
    expect(crouch.at(-2)).toBeGreaterThan(0.9);
    expect(crouch[0]).toBe(0);
    playUntil(
      w,
      (_, i) => !inAir(w, i),
      () => {
        const i = w.foe.kind.findIndex(Boolean);
        if (inAir(w, i)) air.push(airOf(w, i, 0));
      },
    );
    expect(air.length).toBe(LEAP - 1);
    expect(air[0]).toBeLessThan(0.15);
    expect(Math.max(...air)).toBeGreaterThan(0.99);
    expect(air.at(-1)).toBeLessThan(0.15);
    const landed = w.foe.kind.findIndex(Boolean);
    expect(airOf(w, landed, 0.5)).toBe(0);
  });

  it('crouches for nothing but a leap', () => {
    const w = bossWorld(1);
    playUntil(w, (_, i) => i >= 0 && w.foe.state[i] === FOE_STATE.warning && w.foe.t[i]! < 10);
    expect(crouchOf(w, w.foe.kind.findIndex(Boolean), 0)).toBe(0);
  });

  it('flies lower in calm motion, but still says that it flies', () => {
    expect(liftOf(1, true)).toBeGreaterThan(8);
    expect(liftOf(1, true)).toBeLessThan(liftOf(1, false) / 2);
    expect(liftOf(0, false)).toBe(0);
  });

  it('is flat before the leap and long during it', () => {
    expect(squashOf(1, 0)).toBeLessThan(0.9);
    expect(squashOf(0, 0)).toBe(1);
    expect(squashOf(0, 1)).toBeGreaterThan(1);
  });

  it('grows out of its rift, a little too large before it settles', () => {
    expect(grownOf(0)).toBeCloseTo(0);
    const sizes = Array.from({ length: 40 }, (_, n) => grownOf((GROW_MS * n) / 40));
    expect(Math.max(...sizes)).toBeGreaterThan(1.02);
    expect(Math.max(...sizes)).toBeLessThan(1.2);
    expect(grownOf(GROW_MS)).toBe(1);
  });
});
