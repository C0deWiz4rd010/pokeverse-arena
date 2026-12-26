import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CollectionService } from '../../core/collection/collection.service';
import { FAMILY, animal, dexOf, moveId, order } from '../../game/modes/hatchery/hatchery.testing';
import { HATCHERY_META_KEY, HATCHERY_RUN_KEY } from '../../game/modes/hatchery/meta';
import { HatcheryAssets } from './hatchery-assets';
import { HatcheryService } from './hatchery.service';
import { hear, inRun, loaders, save, savedMeta, savedRun } from './page.testing';

const WISH = moveId('wish');

describe('HatcheryService', () => {
  let stubs: ReturnType<typeof loaders>;
  beforeEach(() => {
    localStorage.clear();
    stubs = loaders();
    TestBed.configureTestingModule({
      providers: [HatcheryAssets, HatcheryService, ...stubs.providers],
    });
  });

  const open = async () => {
    const hatchery = TestBed.inject(HatcheryService);
    TestBed.tick();
    await hatchery.load();
    return hatchery;
  };
  /** The browser refuses to save this key until the returned function is called. */
  const refuse = (...keys: string[]) => {
    const real = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (keys.some((one) => key === `pv:${one}`)) throw new Error('quota');
      real(key, value);
    });
    return () => spy.mockRestore();
  };

  it('starts a free run without a day, and nothing without the data', async () => {
    stubs.breeding.mockRejectedValueOnce(new Error('offline'));
    const hatchery = await open();
    stubs.breeding.mockRejectedValueOnce(new Error('offline'));
    expect(await hatchery.start()).toBe('offline');
    expect(hatchery.run()).toBeNull();
    expect(hatchery.status()).toBe('offline');
    expect(await hatchery.start()).toBe('started');
    expect(hatchery.run()).not.toHaveProperty('day');
    expect(hatchery.state()).toMatchObject({ weeks: 12, phase: 'pick', level: 0 });
    expect(hatchery.state()!.offer).toHaveLength(10);
    // Paused, not over: it can be continued.
    expect(hatchery.open()).not.toBeNull();
  });

  it('gives a loaded run back the certainty that its note has lost', async () => {
    const whole = inRun(FAMILY, [order('eevee', ['wish'], { due: 9 })]);
    expect(whole.note).not.toBeNull();
    save({ ...whole, note: null });
    const hatchery = await open();
    expect(hatchery.orderStates().get(1)).toBe('certain');
    // The same object each time, or every reader would search again.
    expect(hatchery.state()).toBe(hatchery.state());
    // A refused press changes nothing and counts for nothing.
    await hatchery.dispatch({ t: 'sell', id: 99 });
    expect(savedRun()!.state.rev).toBe(whole.rev);
    await hatchery.dispatch({ t: 'place', at: 0, id: 1 });
    expect(savedRun()!.state).toMatchObject({ rev: whole.rev + 1, places: [1, null, null] });
    expect(savedRun()!.state.note).not.toBeNull();
  });

  it('puts who hatches into the collection, but not who was there before', async () => {
    save(inRun(FAMILY, [], { places: [1, 2, null] }));
    const hatchery = await open();
    const collection = TestBed.inject(CollectionService);
    await hatchery.dispatch({ t: 'endWeek' });
    expect(hatchery.state()!.last!.hatched).toHaveLength(1);
    expect(collection.isCaught(dexOf('pikachu'))).toBe(true);
    expect(collection.isCaught(dexOf('eevee'))).toBe(false);
    // Togetic would have passed on Wish over one line.
    expect(savedMeta()?.chain).toBe(2);
  });

  it('counts a finished run once and one that was given up without its points', async () => {
    const state = inRun(FAMILY, [], { week: 13, phase: 'closing', points: 700 });
    save(state);
    const hatchery = await open();
    await hatchery.dispatch({ t: 'finish' });
    expect(savedMeta()).toMatchObject({ runs: 1, points: 700, best: 700 });
    expect(hatchery.open()).toBeNull();
    expect(hatchery.over()).not.toBeNull();
    hear();
    await hatchery.load();
    expect(savedMeta()!.runs).toBe(1);

    save({ ...state, rev: 0 }, 'hatchery:free:second');
    hear();
    await hatchery.dispatch({ t: 'end' });
    expect(savedMeta()).toMatchObject({ points: 700, best: 700 });
  });

  it('keeps a finished run that the browser will not record, and starts no other over it', async () => {
    save(inRun(FAMILY, [], { week: 13, phase: 'closing', points: 700 }));
    const hatchery = await open();
    const allow = refuse(HATCHERY_META_KEY);
    await hatchery.dispatch({ t: 'finish' });
    expect(savedMeta()).toBeNull();
    expect(await hatchery.start()).toBe('blocked');
    expect(savedRun()!.state.points).toBe(700);
    allow();
    expect(await hatchery.start()).toBe('started');
    expect(savedMeta()).toMatchObject({ runs: 1, points: 700 });
    expect(savedRun()!.state.phase).toBe('pick');
  });

  it('starts nothing over a run that another tab has played on', async () => {
    const state = inRun(FAMILY, []);
    save(state);
    const hatchery = await open();
    save({ ...state, rev: 5, points: 300 });
    expect(await hatchery.start()).toBe('blocked');
    expect(savedRun()!.state.points).toBe(300);
    expect(hatchery.state()!.points).toBe(300);
  });

  it('knows what a press would break, and asks nothing about the others', async () => {
    const son = animal('pikachu', 'm', ['wish'], { id: 10, gen: 1, nature: 3 });
    const orders = [order('eevee', ['wish'], { due: 9 }), order('pikachu', [], { no: 2, due: 9 })];
    save(inRun([...FAMILY, son], orders, { week: 6, pairs: [[1, 2, 'm']] }));
    const hatchery = await open();
    const nos = (action: Parameters<typeof hatchery.broken>[0]) =>
      hatchery.broken(action).map(({ no }) => no);
    expect(nos({ t: 'deliver', no: 2, id: 10 })).toEqual([1]);
    expect(nos({ t: 'forget', id: 10, move: WISH })).toEqual([1]);
    expect(nos({ t: 'sell', id: 2 })).toEqual([]);
  });

  it('only lets a run be ended whose line the data have lost', async () => {
    const lost = { ...animal('pikachu', 'f', [], { id: 9 }), dex: 1025 };
    save(inRun([...FAMILY], []));
    const run = savedRun()!;
    save({ ...run.state, stable: [...run.state.stable, lost], nextId: 10 });
    const hatchery = await open();
    expect(hatchery.fits()).toBe(false);
    expect(hatchery.tip()).toBeNull();
    expect(hatchery.orderStates().size).toBe(0);
    await hatchery.dispatch({ t: 'endWeek' });
    expect(hatchery.state()!.week).toBe(1);
    await hatchery.dispatch({ t: 'end' });
    expect(savedRun()!.state.phase).toBe('end');
  });

  it('says so when the run itself cannot be saved', async () => {
    save(inRun(FAMILY, []));
    const hatchery = await open();
    const allow = refuse(HATCHERY_RUN_KEY);
    await hatchery.dispatch({ t: 'place', at: 0, id: 1 });
    expect(hatchery.notice()?.kind).toBe('unsaved');
    allow();
  });
});
