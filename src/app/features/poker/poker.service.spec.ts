import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DECKS } from '../../game/modes/poker/decks';
import { EMPTY_META, POKER_META_KEY, POKER_RUN_KEY } from '../../game/modes/poker/meta';
import { appStore } from '../../core/storage/envelope-store';
import { PokerAssets } from './poker-assets';
import { PokerService } from './poker.service';
import {
  SEED,
  dealt,
  hear,
  inShop,
  loaders,
  nearly,
  save,
  savedMeta,
  savedRun,
} from './page.testing';

describe('PokerService', () => {
  let stubs: ReturnType<typeof loaders>;
  beforeEach(() => {
    localStorage.clear();
    stubs = loaders();
    TestBed.configureTestingModule({
      providers: [PokerAssets, PokerService, ...stubs.providers],
    });
  });

  const open = async () => {
    const poker = TestBed.inject(PokerService);
    TestBed.tick();
    await poker.load();
    return poker;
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

  it('starts a free run without a day, and nothing without the cards', async () => {
    stubs.traits.mockRejectedValueOnce(new Error('offline'));
    const poker = await open();
    stubs.traits.mockRejectedValueOnce(new Error('offline'));
    expect(await poker.start('tide')).toBe('offline');
    expect(poker.run()).toBeNull();
    expect(poker.status()).toBe('offline');
    expect(await poker.start('tide')).toBe('started');
    expect(poker.run()!.day).toBeUndefined();
    expect(poker.state()).toMatchObject({ deckId: 'tide', stake: 1, pool: 0, round: 1 });
    expect(poker.state()!.deck).toEqual(DECKS.tide.species);
  });

  it('knows the Marks of a round it has seen, not after a reload', async () => {
    save(nearly());
    const poker = await open();
    await poker.dispatch({ t: 'play', at: [0] });
    expect(poker.state()!.phase).toBe('shop');
    expect(poker.paid()).toBe(poker.state()!.money - 4);
    await poker.dispatch({ t: 'next' });
    expect(poker.paid()).toBeNull();
    save(inShop());
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [PokerAssets, PokerService, ...loaders().providers],
    });
    expect((await open()).paid()).toBeNull();
  });

  it('records a lost run once, also when it is looked at again or heard of', async () => {
    save(dealt({ round: 12, hands: 1, bestHand: 900 }));
    const poker = await open();
    await poker.dispatch({ t: 'play', at: [0] });
    expect(poker.over()).not.toBeNull();
    const once = savedMeta()!;
    expect(once).toMatchObject({ runs: 1, rounds: 11, wins: 0, bestHand: 900, settled: SEED });
    expect(poker.news()).toMatchObject({ record: true, decks: ['ember'] });
    expect(poker.news().charms.length).toBeGreaterThan(0);
    await poker.resume();
    hear();
    await poker.load();
    expect(savedMeta()).toEqual(once);
  });

  it('settles a run that a closed tab left unsettled', async () => {
    save({ ...dealt({ round: 3 }), phase: 'end', quit: true });
    await open();
    expect(savedMeta()).toMatchObject({ runs: 1, rounds: 2 });
  });

  it('counts the rounds of a run that is replaced, and opens charms for the new one', async () => {
    save(dealt({ round: 8, bestHand: 1200 }));
    const poker = await open();
    expect(await poker.start('meadow')).toBe('started');
    expect(savedMeta()).toMatchObject({ runs: 0, rounds: 7, bestHand: 1200, settled: SEED });
    expect(poker.state()!.pool).toBe(7);
    // The news belong to the old one.
    expect(poker.news()).toEqual({ record: false, decks: [], charms: [], stake: null });
  });

  it('does not count a replaced run twice when it is started again', async () => {
    save(dealt({ round: 8 }));
    const poker = await open();
    await poker.start('meadow');
    await poker.start('meadow');
    expect(savedMeta()).toMatchObject({ runs: 0, rounds: 7 });
    expect(poker.state()!.pool).toBe(7);
  });

  it('does not replace a run that another tab has played on', async () => {
    save(dealt());
    const poker = await open();
    save(nearly({ rev: 5 }));
    expect(await poker.start('tide')).toBe('blocked');
    expect(poker.state()!.rev).toBe(5);
    expect(poker.state()!.deckId).toBe('meadow');
    // Asked again, now about the run on screen.
    expect(await poker.start('tide')).toBe('started');
  });

  it('keeps the slot while a finished run cannot be recorded', async () => {
    save(dealt({ round: 6, hands: 1 }));
    const poker = await open();
    const allow = refuse(POKER_META_KEY);
    await poker.dispatch({ t: 'play', at: [0] });
    expect(poker.over()).not.toBeNull();
    expect(await poker.start('meadow')).toBe('blocked');
    expect(savedRun()!.seed).toBe(SEED);
    allow();
    expect(await poker.start('meadow')).toBe('started');
    expect(savedMeta()).toMatchObject({ runs: 1, rounds: 5 });
  });

  it('keeps an open run whose rounds cannot be recorded, and does not show them as saved', async () => {
    const old = dealt({ round: 10, bestHand: 1500 });
    save(old);
    const poker = await open();
    const allow = refuse(POKER_META_KEY);
    expect(await poker.start('tide')).toBe('blocked');
    expect(savedRun()).toMatchObject({ seed: SEED, state: old });
    expect(poker.open()!.seed).toBe(SEED);
    expect(poker.meta().rounds).toBe(0);
    allow();
    expect(await poker.start('tide')).toBe('started');
    expect(savedMeta()).toMatchObject({ runs: 0, rounds: 9, bestHand: 1500, settled: SEED });
    expect(poker.state()).toMatchObject({ deckId: 'tide', pool: 9 });
  });

  it('does not go on with a run that is recorded, though the slot never heard of its end', async () => {
    save(dealt({ round: 6, hands: 1 }));
    let poker = await open();
    const allow = refuse(POKER_RUN_KEY);
    await poker.dispatch({ t: 'play', at: [0] });
    allow();
    expect(savedMeta()).toMatchObject({ runs: 1, rounds: 5, settled: SEED });
    expect(savedRun()!.state.phase).toBe('play');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [PokerAssets, PokerService, ...loaders().providers],
    });
    poker = await open();
    expect(poker.open()).toBeNull();
    // Nobody was asked about it, and nobody has to be.
    expect(await poker.start('meadow')).toBe('started');
    expect(savedMeta()).toMatchObject({ runs: 1, rounds: 5 });
  });

  it('starts nothing that cannot be saved, and says so when an action is not', async () => {
    const poker = await open();
    const allow = refuse(POKER_RUN_KEY);
    expect(await poker.start('meadow')).toBe('blocked');
    allow();
    await poker.start('meadow');
    const again = refuse(POKER_RUN_KEY);
    await poker.dispatch({ t: 'swap', at: [0] });
    again();
    expect(poker.notice()!.kind).toBe('unsaved');
    expect(poker.state()!.swaps).toBe(2);
  });

  it('shows the run of another tab instead of playing over it', async () => {
    save(dealt());
    const poker = await open();
    const other = nearly({ rev: 3 });
    save(other);
    await poker.dispatch({ t: 'play', at: [0] });
    expect(poker.notice()!.kind).toBe('synced');
    expect(poker.state()).toEqual(other);
  });

  it('reads damaged progress as empty and a damaged run as none', async () => {
    appStore.write(POKER_META_KEY, { v: 1, rounds: 'many' });
    save({ ...dealt(), hand: [1, 1] } as never);
    const poker = await open();
    expect(poker.meta()).toEqual(EMPTY_META);
    expect(poker.run()).toBeNull();
  });
});
