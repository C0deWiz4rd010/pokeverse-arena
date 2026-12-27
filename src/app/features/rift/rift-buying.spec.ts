/** What a purchase in the camp does to the save, whatever happens to the tab that makes it. */
import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ModesStore } from '../../core/modes/modes.store';
import { appStore } from '../../core/storage/envelope-store';
import { CAMP_ITEMS, affordable, hasItem, type CampItem } from '../../game/rift/camp';
import { EMPTY_RIFT_META, asRiftMeta, type RiftMeta } from '../../game/rift/meta';
import { ownedCount } from '../../game/rift/perks';
import { purchase } from './camp/purchase';
import { RiftService } from './rift.service';
import { walkTo } from './run/walk.testing';

const META = 'pv:modes:rift:meta';
const FULL = CAMP_ITEMS.reduce((sum, { price }) => sum + price, 0);

describe('Buying in the camp', () => {
  const tabs: EnvironmentInjector[] = [];
  /** Opens the page in a tab of its own. */
  const open = (): RiftService => {
    const tab = createEnvironmentInjector(
      [ModesStore, RiftService],
      TestBed.inject(EnvironmentInjector),
    );
    tabs.push(tab);
    return tab.get(RiftService);
  };
  const flush = () => new Promise((resolve) => setTimeout(resolve));
  const kept = (): RiftMeta => {
    const text = localStorage.getItem(META);
    return (text && asRiftMeta((JSON.parse(text) as { data: unknown }).data)) || EMPTY_RIFT_META;
  };
  const put = (change: Partial<RiftMeta>) =>
    localStorage.setItem(
      META,
      JSON.stringify({ v: 1, data: { ...EMPTY_RIFT_META, runs: 2, ...change } }),
    );
  const item = (kind: CampItem['kind'], n: number) =>
    CAMP_ITEMS.find((one) => one.kind === kind && one.n === n)!;
  const spyOnWrites = () => {
    const write = Storage.prototype.setItem.bind(localStorage);
    return vi.spyOn(Storage.prototype, 'setItem').mockImplementation(write);
  };
  /** Locks as a browser has them; jsdom has none. Holds back what waits until the next task. */
  const withLocks = () => {
    let last: Promise<unknown> = Promise.resolve();
    let held = 0;
    const request = (_: string, work: () => unknown) => {
      const mine = last.then(flush).then(async () => {
        held++;
        try {
          return await work();
        } finally {
          held--;
        }
      });
      last = mine.catch(() => undefined);
      return mine;
    };
    vi.stubGlobal('navigator', Object.create(navigator, { locks: { value: { request } } }));
    return { held: () => held > 0, idle: () => last };
  };

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    for (const tab of tabs.splice(0)) tab.destroy();
    localStorage.clear();
  });

  it('gets every one of the 23 things for 840 shards, each with one write', async () => {
    put({ shards: FULL });
    const rift = open();
    const writes = spyOnWrites();
    for (const [n, one] of CAMP_ITEMS.entries()) {
      expect(await purchase(rift, one)).toBe('done');
      expect(writes).toHaveBeenCalledTimes(n + 1);
      expect(hasItem(kept().camp, one)).toBe(true);
    }
    expect(FULL).toBe(840);
    expect(kept()).toMatchObject({ shards: 0, runs: 2 });
    expect([ownedCount(kept().camp), affordable(kept())]).toEqual([23, []]);
    expect(rift.meta()).toEqual(kept());
    // And the next visit has all of it.
    expect(open().meta()).toEqual(kept());
  });

  it('refuses what is too dear, yours already, or a level too high, and writes nothing', async () => {
    put({ shards: 25 });
    const rift = open();
    expect(await purchase(rift, item('hp', 1))).toBe('done');
    const before = localStorage.getItem(META);
    const writes = spyOnWrites();
    expect(await purchase(rift, item('hp', 1))).toBe('owned');
    expect(await purchase(rift, item('hp', 3))).toBe('order');
    expect(await purchase(rift, item('hero', 94))).toBe('shards');
    expect(writes).not.toHaveBeenCalled();
    expect(localStorage.getItem(META)).toBe(before);
  });

  it('buys nothing when the browser refuses to save, and can do it again later', async () => {
    put({ shards: 30 });
    const rift = open();
    const before = localStorage.getItem(META);
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(await purchase(rift, item('hero', 94))).toBe('unsaved');
    expect(localStorage.getItem(META)).toBe(before);
    expect(rift.meta()).toMatchObject({ shards: 30, camp: EMPTY_RIFT_META.camp });
    spy.mockRestore();
    expect(await purchase(rift, item('hero', 94))).toBe('done');
    expect(kept()).toMatchObject({ shards: 0, camp: { heroes: [94] } });
  });

  it('leaves before and after every write a save in which price and purchase fit', async () => {
    put({ shards: 120 });
    const rift = open();
    const states = [kept()];
    const write = Storage.prototype.setItem.bind(localStorage);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      write(key, value);
      states.push(kept());
    });
    for (const one of [item('hp', 1), item('hero', 35), item('hp', 2), item('hero', 94)]) {
      await purchase(rift, one);
    }
    expect(states).toHaveLength(5);
    for (const { shards, camp } of states) {
      const own = CAMP_ITEMS.filter((one) => hasItem(camp, one));
      expect(shards + own.reduce((sum, { price }) => sum + price, 0)).toBe(120);
    }
  });

  it.each([false, true])('takes one press twice as one purchase (locks: %s)', async (isLocked) => {
    if (isLocked) withLocks();
    put({ shards: 90 });
    const rift = open();
    const both = await Promise.all([
      purchase(rift, item('hero', 94)),
      purchase(rift, item('hero', 94)),
    ]);
    expect(both).toEqual(['done', 'owned']);
    expect(kept().shards).toBe(60);
  });

  it.each([false, true])('never spends a shard in two tabs (locks: %s)', async (isLocked) => {
    if (isLocked) withLocks();
    put({ shards: 40 });
    const [a, b] = [open(), open()];
    const both = await Promise.all([purchase(a, item('hero', 94)), purchase(b, item('hero', 35))]);
    expect(both).toEqual(['done', 'shards']);
    expect(kept()).toMatchObject({ shards: 10, camp: { heroes: [94] } });
    // The other tab sees at once why, and hears of a purchase also without trying one.
    expect(b.meta()).toEqual(kept());
    expect(await purchase(a, item('hp', 1))).toBe('shards');
    put({ shards: 7 });
    appStore.handleStorageEvent({ key: META });
    expect(a.meta().shards).toBe(7);
  });

  it('writes only while no other tab does, also what a run notes on its way', async () => {
    put({ shards: 60 });
    const locks = withLocks();
    const rift = open();
    await locks.idle();
    const write = Storage.prototype.setItem.bind(localStorage);
    const free: string[] = [];
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (key === META && !locks.held()) free.push(value);
      write(key, value);
    });
    expect(await rift.start(4)).toBeNull();
    const run = rift.play()!;
    walkTo(run, 'offer');
    const other = open();
    expect(await purchase(other, item('hero', 94))).toBe('done');
    await locks.idle();
    run.act({ t: 'quit' });
    await flush();
    await locks.idle();
    expect(free).toEqual([]);
    expect(kept().camp.heroes).toEqual([94]);
    expect(kept().seen.boons.length).toBeGreaterThan(0);
    const shards = 30 + run.state().shards;
    expect(kept()).toMatchObject({ last: 4, runs: 3, shards });
    // A new run seals the open one, which adds its shards.
    await rift.start(4);
    walkTo(rift.play()!, 'offer');
    const more = rift.play()!.state().shards;
    expect(await rift.start(7)).toBeNull();
    await locks.idle();
    expect(free).toEqual([]);
    expect(more).toBeGreaterThan(0);
    expect(kept()).toMatchObject({ last: 7, runs: 4, shards: shards + more });
  });

  it('counts from the next run on: the open one keeps what it began with, also after a reload', async () => {
    put({ shards: FULL });
    const rift = open();
    await purchase(rift, item('hp', 1));
    await purchase(rift, item('pack', 2));
    await rift.start(25);
    const { perks, hp, sparks } = rift.play()!.state();
    expect(perks).toEqual({ hp: 1, rerolls: 0, sparks: 0, items: ['scope-lens', 'metronome'] });
    for (const one of CAMP_ITEMS) await purchase(rift, one);
    expect(ownedCount(kept().camp)).toBe(23);
    const again = open();
    expect(await again.resume()).toBe(true);
    expect(again.play()!.state()).toMatchObject({ perks, hp, sparks });
    expect(await again.start(94)).toBeNull();
    expect(again.play()!.state()).toMatchObject({
      species: 94,
      sparks: 30,
      perks: { hp: 3, rerolls: 3, sparks: 3 },
    });
    expect(again.play()!.state().perks.items).toHaveLength(4);
  });

  it('is there for a run without saving, but not for one that the address names', async () => {
    put({ shards: 20 });
    const rift = open();
    await purchase(rift, item('sparks', 1));
    rift.startTrial(25);
    expect(rift.play()!.state().sparks).toBe(10);
    rift.startTrial(25, 'a');
    expect(rift.play()!.state()).toMatchObject({ sparks: 0, perks: { sparks: 0, items: [] } });
  });
});
