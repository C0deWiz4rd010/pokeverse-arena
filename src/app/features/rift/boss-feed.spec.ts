import { bossOf } from '../../game/rift/bosses';
import { FOE_STATE } from '../../game/rift/codes';
import { EV, YOU, emit } from '../../game/rift/events';
import { roomSpec } from '../../game/rift/rooms';
import { H, createWorld, type World } from '../../game/rift/world';
import { BossFeed, CALL_TICKS, HINT_TICKS } from './boss-feed';
import { bossWorld, halve, playUntil } from './boss-room.testing';
import { demoHero, demoWorld } from './demo';

describe('BossFeed', () => {
  /** Every call in turn, from the countdown until the boss has fallen. */
  function setUp(w: World) {
    const feed = new BossFeed();
    feed.enter(w);
    return { feed, tick: (world: World) => feed.ticked(world) };
  }

  it('names the boss before the first tick, so there is time to read during the countdown', () => {
    const { feed } = setUp(bossWorld(1));
    expect(feed.call()).toMatchObject({ kind: 'comes', id: 'steelix' });
  });

  it('says nothing in every other room, and nothing twice after a look away', () => {
    const { feed, tick } = setUp(demoWorld(0, 80));
    tick(demoWorld(0, 80));
    expect(feed.call()).toBeNull();
    const w = bossWorld(0);
    w.h[H.tick] = 500;
    feed.enter(w);
    expect(feed.call()).toBeNull();
  });

  it.each([0, 1, 2] as const)('is out of the way before boss %i attacks', (zone) => {
    const w = bossWorld(zone);
    const { feed, tick } = setUp(w);
    let warnings = 0;
    const look = (world: World) => {
      tick(world);
      const attacks = world.foe.state.some((state) => state >= FOE_STATE.warning);
      if (attacks) expect(feed.call()).toBeNull();
      if (attacks) warnings++;
    };
    playUntil(w, (_, i) => i >= 0 && w.foe.phase[i] === 1 && warnings > 100, look);
    playUntil(w, (_, i) => w.foe.state[i]! < FOE_STATE.warning, look);
    halve(w, w.foe.phase.findIndex(Boolean));
    playUntil(w, (_, i) => w.foe.phase[i] === 2, look);
    expect(feed.call()).toMatchObject({ kind: 'second', id: w.room.boss });
    warnings = 0;
    playUntil(w, () => warnings > 10, look);
  });

  it.each([0, 1, 2] as const)('leaves time to read what is new in phase 2 of boss %i', (zone) => {
    const w = bossWorld(zone);
    const { feed, tick } = setUp(w);
    playUntil(w, (_, i) => i >= 0 && w.foe.phase[i] === 1, tick);
    expect(feed.hint()).toBeNull();
    halve(w, bossOf(w));
    playUntil(w, (_, i) => w.foe.phase[i] === 2, tick);
    let ticks = 0;
    let attacked = false;
    playUntil(
      w,
      (_, i) => {
        attacked ||= w.foe.state[i]! >= FOE_STATE.warning;
        return feed.hint() === null;
      },
      (world) => {
        expect(feed.hint()).toBe(w.room.boss);
        tick(world);
        ticks++;
      },
    );
    expect([ticks, attacked]).toEqual([HINT_TICKS, true]);
  });

  it.each([0, 1, 2] as const)('tells what boss %i does when it begins with phase 2', (zone) => {
    const w = bossWorld(zone, 5);
    const { feed, tick } = setUp(w);
    playUntil(w, (_, i) => i >= 0 && w.foe.phase[i]! > 0, tick);
    expect(w.foe.phase[bossOf(w)]).toBe(2);
    // One thing to read at a time, and no call of a change that did not happen.
    expect([feed.call(), feed.hint()]).toEqual([null, w.room.boss]);
    let ticks = 0;
    playUntil(
      w,
      () => feed.hint() === null,
      (world) => {
        tick(world);
        ticks++;
      },
    );
    expect(ticks).toBe(HINT_TICKS);
  });

  it('stands on the other side of you than the boss', () => {
    const sides = Array.from({ length: 12 }, (_, n) => {
      const room = roomSpec({ room: 4, kind: 'boss', risk: 0, warnPct: 100 }, `side ${n}`);
      const w = createWorld(room, demoHero(), 'side');
      const { feed, tick } = setUp(w);
      const { side } = feed.call()!;
      playUntil(w, (_, i) => i >= 0);
      const i = bossOf(w);
      expect(side).toBe(w.foe.y[i]! < w.h[H.y]! ? 'below' : 'above');
      // It may have changed by the time its second phase begins.
      for (const [dy, now] of [
        [-900, 'below'],
        [900, 'above'],
      ] as const) {
        w.evN = 0;
        w.foe.y[i] = w.h[H.y]! + dy;
        emit(w, EV.phase, i, 2);
        tick(w);
        expect(feed.call()!.side).toBe(now);
      }
      return side;
    });
    // Rooms are mirrored, so both happen.
    expect(new Set(sides).size).toBe(2);
  });

  it('goes by itself after a while', () => {
    const w = bossWorld(0);
    const { feed, tick } = setUp(w);
    w.evN = 0;
    for (let n = 1; n < CALL_TICKS; n++) tick(w);
    expect(feed.call()).not.toBeNull();
    tick(w);
    expect(feed.call()).toBeNull();
  });

  it('tells of its end, but not over your own', () => {
    const w = bossWorld(2);
    const { feed, tick } = setUp(w);
    playUntil(w, (_, i) => i >= 0);
    const boss = w.foe.kind.findIndex(Boolean);
    w.evN = 0;
    emit(w, EV.defeat, boss, w.foe.kind[boss]!);
    tick(w);
    expect(feed.call()).toMatchObject({ kind: 'defeated', id: 'giratina' });
    w.evN = 0;
    emit(w, EV.down, YOU, 0);
    tick(w);
    expect(feed.call()).toBeNull();
  });
});
