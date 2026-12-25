import { H, stepWorld } from '../../../game/rift/world';
import { encodeInput } from '../../../game/rift/input';
import { demoWorld } from '../demo';
import { HudFeed, isLow, readHud } from './hud-state';

const press = (attacks: number, dodge = false) =>
  encodeInput({ angle: 0, moving: false, dodge, attacks });

describe('readHud', () => {
  it('shows your HP, and when they run low', () => {
    const w = demoWorld(0, 0);
    const { hp, maxHp } = readHud(w);
    expect(hp).toBe(w.h[H.maxHp]);
    expect(maxHp).toBe(hp);
    expect(readHud(w).statuses).toEqual([]);
    expect(isLow(hp, maxHp)).toBe(false);
    const quarter = Math.floor(maxHp / 4);
    expect([isLow(quarter, maxHp), isLow(quarter + 1, maxHp)]).toEqual([true, false]);
  });

  it('has five buttons that are ready at first and run out after use', () => {
    const w = demoWorld(0, 0);
    const ready = { left: 0, seconds: 0 };
    expect(readHud(w).buttons).toEqual([ready, ready, ready, ready, ready]);
    stepWorld(w, press(0, true));
    expect(readHud(w).buttons[0]).toEqual({ left: 100, seconds: 0 });
    // Attack 4 after the roll; its cooldown starts when it goes off.
    for (let t = 0; t < 60; t++) stepWorld(w, press(8));
    const { left, seconds } = readHud(w).buttons[4]!;
    expect(left).toBeGreaterThan(50);
    expect(left).toBeLessThanOrEqual(100);
    expect(seconds).toBeGreaterThan(1);
    expect(readHud(w).buttons[0]).toEqual(ready);
  });

  it('names every status in words, a good one apart from the bad', () => {
    const w = demoWorld(0, 0);
    Object.assign(w.h, {
      [H.shield]: 12,
      [H.burnT]: 5,
      [H.poisonT]: 5,
      [H.slowT]: 5,
      [H.chill]: 2,
    });
    expect(readHud(w).statuses.map(({ text, params, good }) => [text, params, good])).toEqual([
      ['Shield {0}', [12], true],
      ['Burned', [], false],
      ['Poisoned', [], false],
      ['Slowed', [], false],
      ['Chilled {0}/3', [2], false],
    ]);
    w.h[H.toxic] = 1;
    expect(readHud(w).statuses[2]!.text).toBe('Badly Poisoned');
  });
});

describe('HudFeed', () => {
  it('looks ten times per second and says nothing when nothing has changed', () => {
    const w = demoWorld(0, 0);
    const feed = new HudFeed();
    expect(feed.state()).toBeNull();
    feed.look(w);
    const first = feed.state();
    const seen = new Set<unknown>();
    for (let t = 0; t < 60; t++) {
      stepWorld(w, 0);
      feed.ticked(w);
    }
    expect(feed.state()).toBe(first);
    for (let t = 0; t < 60; t++) {
      w.h[H.hp] = w.h[H.hp]! - 1;
      stepWorld(w, 0);
      feed.ticked(w);
      seen.add(feed.state());
    }
    expect(seen.size).toBeLessThanOrEqual(11);
    expect(seen.size).toBeGreaterThanOrEqual(10);
  });
});
