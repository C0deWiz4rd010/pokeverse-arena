import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CAUGHT_KEY, CollectionService } from '../../core/collection/collection.service';
import { appStore } from '../../core/storage/envelope-store';
import { SAFARI_META_KEY } from '../../game/modes/safari/meta';
import { bagValue } from '../../game/modes/safari/score';
import { BULBASAUR, EASY, PIKACHU, TINY, stateOf } from '../../game/modes/safari/safari.testing';
import type { Catch, SafariMeta, SafariRegion, SafariState } from '../../game/modes/safari/types';
import { hear, loaders, meeting, save, seedThrows } from './page.testing';
import { SafariService } from './safari.service';

describe('SafariService', () => {
  let stubs: ReturnType<typeof loaders>;
  beforeEach(() => {
    localStorage.clear();
    stubs = loaders();
    TestBed.configureTestingModule({ providers: [SafariService, ...stubs.providers] });
  });

  const open = async () => {
    const safari = TestBed.inject(SafariService);
    TestBed.tick();
    await safari.load();
    return safari;
  };
  const meta = () =>
    appStore.read<SafariMeta | null>(SAFARI_META_KEY, null, (v) => v as SafariMeta);
  const bag: Catch[] = [
    { id: EASY, p: 30, a: 1 },
    { id: PIKACHU, p: 48, a: 2 },
  ];

  /** The browser refuses to save these keys until the returned function is called. */
  const refuse = (...keys: string[]) => {
    const real = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (keys.some((one) => key === `pv:${one}`)) throw new Error('quota');
      real(key, value);
    });
    return () => spy.mockRestore();
  };
  /** A start whose region takes a while; `arrive` brings the file. */
  const slowStart = (safari: SafariService) => {
    let arrive!: (region: SafariRegion) => void;
    stubs.region.mockImplementationOnce(() => new Promise((resolve) => (arrive = resolve)));
    const result = safari.start('johto');
    return { result, arrive: () => arrive(TINY) };
  };
  const inKanto = (over: Partial<SafariState> = {}) => stateOf({ region: 'kanto', ...over });

  it('loads only the region of the run, and starts nothing without its data', async () => {
    const safari = await open();
    expect(stubs.region).not.toHaveBeenCalled();
    expect(safari.status()).toBe('ready');
    stubs.region.mockRejectedValueOnce(new Error('offline'));
    expect(await safari.start('johto')).toBe('offline');
    expect(safari.run()).toBeNull();
    expect(await safari.start('johto')).toBe('started');
    expect(safari.areas()).toHaveLength(3);
    expect(safari.state()).toMatchObject({ rank: 1, kit: 0, steps: 30, balls: 20 });
  });

  it('says so when the region of a saved run is missing, and gets it on the next try', async () => {
    save(meeting(EASY));
    stubs.region.mockRejectedValue(new Error('offline'));
    const safari = await open();
    expect(safari.status()).toBe('offline');
    stubs.region.mockResolvedValue(TINY);
    await safari.load();
    expect(safari.status()).toBe('ready');
  });

  it('writes catches down as soon as they are safe, each of them once', async () => {
    save(meeting(EASY, { phase: 'trail', meet: null, bag, unrest: 60 }));
    const safari = await open();
    await safari.dispatch({ t: 'camp' });
    expect(TestBed.inject(CollectionService).caught().has(PIKACHU)).toBe(true);
    expect(meta()).toMatchObject({ runs: 0, book: { 1: [EASY], 2: [PIKACHU] } });
    expect([...safari.news().found]).toEqual([`1:${EASY}`, `2:${PIKACHU}`]);
    await safari.dispatch({ t: 'end' });
    expect(meta()).toMatchObject({ runs: 1, best: bagValue(bag), settled: 'safari:free:test' });
    expect(safari.news()).toMatchObject({ halved: 0, record: true });
    // Neither a second look nor another tab counts it again.
    hear();
    await safari.load();
    expect(meta()!.runs).toBe(1);
  });

  it('knows how much a backpack lost that counted half', async () => {
    const state = meeting(BULBASAUR, { balls: 1, steps: 1, bag });
    save(state, seedThrows(state, 'missed'));
    const safari = await open();
    await safari.dispatch({ t: 'ball' });
    await safari.dispatch({ t: 'end' });
    expect(safari.state()!.phase).toBe('end');
    expect(safari.state()!.banked).toBe(Math.floor(bagValue(bag) / 2));
    expect(safari.news().halved).toBe(bagValue(bag) - safari.state()!.banked);
  });

  it('counts an open run that a new one replaces, and forgets the news of it', async () => {
    save(meeting(EASY, { done: bag, banked: 93, camps: 1 }));
    const safari = await open();
    expect(await safari.start('kanto')).toBe('started');
    // It was given up: neither a run nor points, but the catches at camp stay.
    expect(meta()).toMatchObject({
      settled: 'safari:free:test',
      runs: 0,
      best: 0,
      stars: 0,
      book: { 1: [EASY] },
    });
    expect(safari.news().found.size).toBe(0);
    expect(safari.state()!.region).toBe('kanto');
  });

  it('does not replace a run that another tab began while the region was loading', async () => {
    const safari = await open();
    const { result, arrive } = slowStart(safari);
    save(inKanto({ walks: 2, steps: 28, unrest: 40 }), 'safari:free:other');
    hear();
    arrive();
    expect(await result).toBe('blocked');
    expect(safari.run()).toMatchObject({ seed: 'safari:free:other', state: { walks: 2 } });
  });

  it('does not replace a run that was played on while the region was loading', async () => {
    save(inKanto());
    const safari = await open();
    const { result, arrive } = slowStart(safari);
    await safari.dispatch({ t: 'end' });
    arrive();
    // Over and recorded: nothing is lost any more.
    expect(await result).toBe('started');

    save(inKanto(), 'safari:free:next');
    hear();
    stubs.region.mockResolvedValue(TINY);
    const again = safari.start('hoenn');
    save(inKanto({ rev: 3, walks: 1, steps: 29, unrest: 20 }), 'safari:free:next');
    expect(await again).toBe('blocked');
    expect(safari.state()!.walks).toBe(1);
  });

  it('keeps a finished run in the slot as long as its stars cannot be saved', async () => {
    save(stateOf({ walks: 9, steps: 9, banked: 900, done: bag, camps: 1 }));
    const safari = await open();
    const free = refuse(SAFARI_META_KEY);
    await safari.dispatch({ t: 'end' });
    expect(meta()).toBeNull();
    expect(await safari.start('johto')).toBe('blocked');
    expect(safari.state()).toMatchObject({ phase: 'end', banked: 900 });
    free();
    expect(await safari.start('johto')).toBe('started');
    expect(meta()).toMatchObject({ runs: 1, best: 900, stars: 3 });
  });

  it('keeps an open run whose catches cannot be recorded', async () => {
    save(inKanto({ walks: 9, steps: 9, banked: 78, done: bag, camps: 1 }));
    const safari = await open();
    const free = refuse(SAFARI_META_KEY);
    expect(await safari.start('johto')).toBe('blocked');
    expect(safari.state()).toMatchObject({ region: 'kanto', banked: 78 });
    free();
    expect(await safari.start('johto')).toBe('started');
    expect(safari.state()).toMatchObject({ region: 'johto', banked: 0 });
    expect(meta()).toMatchObject({ runs: 0, settled: 'safari:free:test' });
    expect(Object.keys(meta()!.book)).toHaveLength(2);
  });

  it('calls a run recorded only when its catches are in the living dex', async () => {
    save(meeting(EASY, { phase: 'trail', meet: null, bag, unrest: 60 }));
    const safari = await open();
    const free = refuse(CAUGHT_KEY, SAFARI_META_KEY);
    await safari.dispatch({ t: 'camp' });
    free();
    const refused = refuse(CAUGHT_KEY);
    await safari.dispatch({ t: 'end' });
    expect(meta()!.settled).toBeNull();
    refused();
    await safari.load();
    expect(appStore.read(CAUGHT_KEY, [])).toEqual([EASY, PIKACHU]);
    expect(meta()).toMatchObject({ runs: 1, settled: 'safari:free:test' });
  });

  it('keeps the news of a run to that run', async () => {
    save(stateOf({ walks: 9, steps: 9, banked: 900, done: bag, camps: 1 }));
    const safari = await open();
    await safari.dispatch({ t: 'end' });
    expect(safari.news()).toMatchObject({ record: true });
    expect(safari.news().found.size).toBe(2);
    save(stateOf({ walks: 1, steps: 9, rev: 2 }), 'safari:free:other');
    hear();
    expect(safari.news()).toMatchObject({ record: false, halved: null });
    await safari.dispatch({ t: 'end' });
    expect(safari.news()).toMatchObject({ record: false, halved: 0 });
    expect(safari.news().found.size).toBe(0);
  });
});
