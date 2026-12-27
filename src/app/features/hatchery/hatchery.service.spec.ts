import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CollectionService } from '../../core/collection/collection.service';
import { appStore } from '../../core/storage/envelope-store';
import { FAMILY, animal, dexOf, moveId, order } from '../../game/modes/hatchery/hatchery.testing';
import {
  EMPTY_HATCHERY_META,
  HATCHERY_META_KEY,
  HATCHERY_RUN_KEY,
  applyRun,
} from '../../game/modes/hatchery/meta';
import { levelOf } from '../../game/modes/hatchery/score';
import { JOURNAL_KEY } from '../../game/progress/journal';
import { HatcheryAssets } from './hatchery-assets';
import { HatcheryService } from './hatchery.service';
import { SEED, hear, inRun, loaders, save, savedMeta, savedRun } from './page.testing';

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

  it('makes up for a tab that died before the collection, also when the animal is sold then', async () => {
    const son = animal('pikachu', 'm', ['wish'], { id: 10, gen: 1 });
    // The run is saved in week 2, the collection and the chain are not.
    save(inRun([...FAMILY, { ...son, moves: [{ id: WISH, links: 2 }] }], [], { week: 2 }));
    const hatchery = await open();
    const collection = TestBed.inject(CollectionService);
    expect(collection.isCaught(dexOf('pikachu'))).toBe(true);
    expect(collection.isCaught(dexOf('eevee'))).toBe(false);
    expect(savedMeta()).toMatchObject({ chain: 2, runs: 0, settled: null });
    // Again and again: nothing is written twice.
    const register = vi.spyOn(collection, 'register');
    await hatchery.resume();
    await hatchery.dispatch({ t: 'sell', id: 10 });
    await hatchery.dispatch({ t: 'end' });
    expect(register).not.toHaveBeenCalled();
    expect(savedMeta()).toMatchObject({ chain: 2, runs: 0, settled: SEED });
  });

  it('collects who was sold in the very week in which the collection could not be saved', async () => {
    save(inRun(FAMILY, [], { places: [1, 2, null] }));
    const hatchery = await open();
    const allow = refuse('world:caught', HATCHERY_META_KEY);
    await hatchery.dispatch({ t: 'endWeek' });
    await hatchery.dispatch({ t: 'sell', id: hatchery.state()!.stable.at(-1)!.id });
    expect(hatchery.state()!.born).toMatchObject({ chain: 2, dex: [dexOf('pikachu')] });
    expect(hatchery.isCollected()).toBe(false);
    allow();
    await hatchery.dispatch({ t: 'end' });
    expect(hatchery.isCollected()).toBe(true);
    expect(appStore.read<unknown>('world:caught', null, (v) => v)).toEqual([dexOf('pikachu')]);
    expect(savedMeta()!.chain).toBe(2);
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

  describe('records a run exactly once', () => {
    const closing = (over: Parameters<typeof inRun>[2] = {}) =>
      inRun(FAMILY, [], { week: 13, phase: 'closing', points: 700, ...over });
    const son = animal('pikachu', 'm', ['wish'], { id: 10, gen: 1 });
    const again = () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [HatcheryAssets, HatcheryService, ...stubs.providers],
      });
      return open();
    };

    it('when the tab died between the save of the run and that of the progress', async () => {
      save({ ...closing({ stable: [...FAMILY, son], nextId: 11 }), phase: 'end', closed: true });
      expect(savedMeta()).toBeNull();
      await open();
      expect(savedMeta()).toMatchObject({ runs: 1, points: 700, best: 700 });
      // Who hatched right before is collected too, as somebody from here.
      const collection = TestBed.inject(CollectionService);
      expect(collection.isCaught(dexOf('pikachu'))).toBe(true);
      // The next visits find the mark.
      await again();
      await again();
      expect(savedMeta()).toMatchObject({ runs: 1, points: 700, best: 700 });
    });

    it('when a second tab has recorded it already', async () => {
      save(closing());
      const hatchery = await open();
      const finished = { ...closing(), rev: 9, phase: 'end', closed: true } as const;
      // The other tab: the run first, then the progress.
      save(finished);
      appStore.write(HATCHERY_META_KEY, applyRun(EMPTY_HATCHERY_META, SEED, finished));
      await hatchery.dispatch({ t: 'finish' });
      await hatchery.load();
      expect(savedMeta()).toMatchObject({ runs: 1, points: 700, big: 0, bigClean: 0 });
      expect(hatchery.over()).not.toBeNull();
    });

    it('and one that gives way to a new one leaves only its chain', async () => {
      const heir = { ...son, moves: [{ id: WISH, links: 3 }] };
      save(inRun([...FAMILY, heir], [], { week: 5, points: 400 }));
      const hatchery = await open();
      expect(await hatchery.start()).toBe('started');
      expect(savedMeta()).toMatchObject({
        settled: SEED,
        runs: 0,
        points: 0,
        best: 0,
        big: 0,
        bigClean: 0,
        chain: 3,
      });
    });

    it('and opens the gifts of the reputation from the first point on', async () => {
      save(closing({ points: 1600 }));
      const hatchery = await open();
      expect(hatchery.level()).toBe(0);
      await hatchery.dispatch({ t: 'finish' });
      expect(levelOf(savedMeta()!.points)).toBe(1);
      expect(hatchery.level()).toBe(1);
      expect(await hatchery.start()).toBe('started');
      expect(hatchery.state()).toMatchObject({ level: 1, stable: [] });
      expect(hatchery.state()!.offer).toHaveLength(11);
    });
  });

  describe('the gifts and the heir', () => {
    const son = {
      ...animal('pikachu', 'm', [], { id: 10, gen: 1, nature: 3, from: [25, 175] }),
      ivs: [31, 31, 31, 31, 31, 31] as const,
      moves: [{ id: WISH, links: 2 }],
    };
    const lastDay = (over: Parameters<typeof inRun>[2] = {}) =>
      inRun([...FAMILY, son], [order('pikachu', [], { no: 2 })], {
        week: 13,
        phase: 'closing',
        points: 700,
        ...over,
      });
    const progress = (over: object) =>
      appStore.write(HATCHERY_META_KEY, { ...EMPTY_HATCHERY_META, ...over });
    const again = () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [HatcheryAssets, HatcheryService, ...stubs.providers],
      });
      return open();
    };
    const heirs = () => savedMeta()!.lineage.length;

    it('open at once for the points of the versions before', async () => {
      // As v3.10.0 and v3.10.1 wrote it.
      progress({ settled: 'hatchery:free:a', runs: 9, points: 8000, best: 1450, chain: 3 });
      const hatchery = await open();
      expect(hatchery.level()).toBe(3);
      expect(hatchery.heir()).toBeNull();
      await hatchery.start();
      expect(hatchery.state()).toMatchObject({ level: 3, money: 150, stable: [] });
    });

    it('come along to the next free run, and four fifths of the values with the heir', async () => {
      save(lastDay());
      const hatchery = await open();
      await hatchery.dispatch({ t: 'heir', id: 10 });
      await hatchery.dispatch({ t: 'finish' });
      expect(hatchery.heir()).toMatchObject({ ivs: [24, 24, 24, 24, 24, 24], nature: 3 });
      expect(heirs()).toBe(1);
      expect(await hatchery.start()).toBe('started');
      const { stable } = hatchery.state()!;
      expect(stable).toHaveLength(1);
      expect(stable[0]).toMatchObject({ dex: son.dex, gen: 0, moves: [{ id: WISH, links: 1 }] });
      // It stays the heir whatever happens to it there, until somebody else is chosen.
      await hatchery.dispatch({ t: 'end' });
      expect(savedMeta()!.heir).toMatchObject({ dex: son.dex });
      expect(heirs()).toBe(1);
    });

    it('do not reach the daily run, and that run changes neither', async () => {
      const own = applyRun(EMPTY_HATCHERY_META, 'hatchery:free:a', {
        ...lastDay({ heir: 10 }),
        phase: 'end',
        closed: true,
      });
      progress({ ...own, points: 22_000 });
      const hatchery = await open();
      expect(hatchery.level()).toBe(5);
      await hatchery.startDaily();
      expect(hatchery.state()).toMatchObject({ level: 0, money: 100, owned: { bracer: false } });
      expect(hatchery.state()!.stable).toHaveLength(6);
      expect(hatchery.state()!.stable.every(({ from }) => from === null)).toBe(true);
      await hatchery.dispatch({ t: 'end' });
      expect(hatchery.heir()).toEqual(own.heir);
      expect(heirs()).toBe(1);
    });

    it('keep the choice over a reload, and take it back when the chosen one is delivered', async () => {
      save(lastDay());
      const hatchery = await open();
      await hatchery.dispatch({ t: 'heir', id: 10 });
      const later = await again();
      expect(later.state()!.heir).toBe(10);
      await later.dispatch({ t: 'deliver', no: 2, id: 10 });
      expect(later.state()!.heir).toBeNull();
      await later.dispatch({ t: 'finish' });
      expect(savedMeta()).toMatchObject({ runs: 1, heir: null, lineage: [] });
    });

    it('are lost with a run that is given up, and the old heir stays', async () => {
      const old = applyRun(EMPTY_HATCHERY_META, 'hatchery:free:a', {
        ...lastDay({ heir: 10 }),
        phase: 'end',
        closed: true,
      });
      progress(old);
      save(lastDay({ heir: 10 }));
      const hatchery = await open();
      await hatchery.dispatch({ t: 'end' });
      expect(savedMeta()).toMatchObject({ settled: SEED, runs: 1, heir: old.heir });
      expect(heirs()).toBe(1);
    });

    it('survive a tab that dies between any two writes, and enter the tree only once', async () => {
      const ended = { ...lastDay({ heir: 10 }), rev: 3, phase: 'end', closed: true } as const;
      // The run is saved as over, but nothing of its progress.
      save(ended);
      await open();
      expect(savedMeta()).toMatchObject({ settled: SEED, runs: 1, heir: { dex: son.dex } });
      await again();
      expect(heirs()).toBe(1);
      // The progress is saved, but the run still stands on its closing day.
      save(lastDay({ heir: 10 }));
      const later = await again();
      expect(later.open()).toBeNull();
      await later.dispatch({ t: 'finish' });
      expect([savedMeta()!.runs, heirs()]).toEqual([1, 1]);
    });

    it('are recorded once when a second tab has finished the run with another choice', async () => {
      save(lastDay());
      const hatchery = await open();
      // The other tab: no heir.
      const other = { ...lastDay(), rev: 9, phase: 'end', closed: true } as const;
      save(other);
      appStore.write(HATCHERY_META_KEY, applyRun(EMPTY_HATCHERY_META, SEED, other));
      await hatchery.dispatch({ t: 'heir', id: 10 });
      await hatchery.dispatch({ t: 'finish' });
      await hatchery.load();
      expect(savedMeta()).toMatchObject({ runs: 1, points: 700, heir: null, lineage: [] });
    });

    it('promise nobody while the browser refuses to save, and keep the choice for later', async () => {
      save(lastDay({ heir: 10 }));
      const hatchery = await open();
      const allow = refuse(HATCHERY_META_KEY);
      await hatchery.dispatch({ t: 'finish' });
      expect(hatchery.heir()).toBeNull();
      expect(await hatchery.start()).toBe('blocked');
      allow();
      hatchery.refresh();
      await vi.waitFor(() => expect(hatchery.heir()).toMatchObject({ dex: son.dex }));
      expect(heirs()).toBe(1);
      expect(await hatchery.start()).toBe('started');
      expect(hatchery.state()!.stable).toHaveLength(1);
    });

    it('announce nobody whose line the data have lost, and lose only a damaged heir', async () => {
      const ended = { ...lastDay({ heir: 10 }), phase: 'end', closed: true } as const;
      const own = applyRun(EMPTY_HATCHERY_META, 'hatchery:free:a', ended);
      progress({ ...own, heir: { ...own.heir!, dex: 1025 } });
      expect((await open()).heir()).toBeNull();
      progress({ ...own, heir: { ...own.heir!, ivs: 'x' }, points: 1500 });
      const hatchery = await again();
      expect(hatchery.heir()).toBeNull();
      expect(hatchery.level()).toBe(1);
      expect(hatchery.meta().lineage).toEqual(own.lineage);
      await hatchery.start();
      expect(hatchery.state()).toMatchObject({ level: 1, stable: [] });
    });
  });

  it('does not count who hatches as a catch', async () => {
    save(inRun(FAMILY, [], { places: [1, 2, null] }));
    const hatchery = await open();
    const register = vi.spyOn(TestBed.inject(CollectionService), 'register');
    await hatchery.dispatch({ t: 'endWeek' });
    expect(register).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledWith(
      dexOf('pikachu'),
      expect.objectContaining({ source: 'hatchery' }),
    );
    // `c` counts the catches of a day in the diary.
    const journal = appStore.read<unknown>(JOURNAL_KEY, null, (v) => v);
    expect(JSON.stringify(journal)).not.toMatch(/"c":[1-9]/);
  });

  it('keeps a finished run that the browser will not record, and starts no other over it', async () => {
    save(inRun(FAMILY, [], { week: 13, phase: 'closing', points: 700 }));
    const hatchery = await open();
    const allow = refuse(HATCHERY_META_KEY);
    await hatchery.dispatch({ t: 'finish' });
    expect(savedMeta()).toBeNull();
    expect(hatchery.isUnsaved()).toBe(true);
    expect(await hatchery.start()).toBe('blocked');
    expect(savedRun()!.state.points).toBe(700);
    allow();
    expect(await hatchery.start()).toBe('started');
    expect(savedMeta()).toMatchObject({ runs: 1, points: 700 });
    expect(savedRun()!.state.phase).toBe('pick');
  });

  it('records a finished run as soon as the browser takes it, when the player comes back', async () => {
    save(inRun(FAMILY, [], { week: 13, phase: 'closing', points: 700 }));
    const hatchery = await open();
    expect(hatchery.isUnsaved()).toBe(false);
    const allow = refuse(HATCHERY_META_KEY, HATCHERY_RUN_KEY);
    await hatchery.dispatch({ t: 'finish' });
    hatchery.refresh();
    await vi.waitFor(() => expect(hatchery.isUnsaved()).toBe(true));
    allow();
    hatchery.refresh();
    await vi.waitFor(() => expect(hatchery.isUnsaved()).toBe(false));
    expect(savedMeta()).toMatchObject({ runs: 1, points: 700, settled: SEED });
    hatchery.refresh();
    expect(savedMeta()!.runs).toBe(1);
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
