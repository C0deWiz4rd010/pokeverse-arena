import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { german } from '../../../../testing/german';
import { SfxService } from '../../../core/audio/sfx.service';
import { ModesStore } from '../../../core/modes/modes.store';
import type { RiftState } from '../../../game/rift/types';
import { CAMP_ITEMS } from '../../../game/rift/camp';
import { EMPTY_RIFT_META, type RiftMeta } from '../../../game/rift/meta';
import { shardsOf } from '../../../game/rift/risk';
import { SETTLE_MS } from '../offer/settle';
import { OptionsMenu } from '../options/options-menu';
import { RiftService } from '../rift.service';
import type { RiftRun } from '../run/rift-run';
import { CLEARED, walkTo } from '../run/walk.testing';
import { RiftEndComponent } from './end';

const META = 'pv:modes:rift:meta';

describe('The result of a run', () => {
  let fixture: ComponentFixture<RiftEndComponent>;
  let el: HTMLElement;
  let rift: RiftService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), OptionsMenu, RiftService],
    });
    vi.spyOn(TestBed.inject(SfxService), 'play').mockImplementation(() => undefined);
    rift = TestBed.inject(RiftService);
  });
  afterEach(() => {
    el.remove();
    vi.useRealTimers();
    localStorage.clear();
  });

  const flush = () => new Promise((resolve) => setTimeout(resolve));
  function show(state: RiftState): void {
    // Only now: what is settled before needs real time.
    vi.useFakeTimers();
    fixture = TestBed.createComponent(RiftEndComponent);
    fixture.componentRef.setInput('state', state);
    el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    fixture.detectChanges();
  }
  const started = async (): Promise<RiftRun> => {
    await rift.start(4);
    return rift.play()!;
  };
  const text = (selector = 'section') =>
    el.querySelector(selector)!.textContent.replace(/\s+/g, ' ').trim();
  const rows = () =>
    [...el.querySelectorAll('dl > div')].map((row) =>
      [...row.children].map((part) => part.textContent.trim()).join(': '),
    );
  const buttons = () => [...el.querySelectorAll<HTMLElement>('.cards-actions button')];
  const click = (target: HTMLElement) => {
    vi.advanceTimersByTime(SETTLE_MS);
    fixture.detectChanges();
    target.click();
    fixture.detectChanges();
  };

  it('tells how far you came, what you got and what you own', async () => {
    const run = await started();
    walkTo(run, 'offer');
    run.act({ t: 'pick', i: 0 });
    walkTo(run, 'room');
    const { shards, ticks, build } = run.state();
    run.act({ t: 'down', ticks: 60 * 75 - ticks, kills: 9 });
    await flush();
    show(run.state());
    expect(document.activeElement).toBe(el.querySelector('h2'));
    expect(text('h2')).toBe('The run is over');
    expect(text('#rift-how')).toContain('worn out');
    expect(rows()).toEqual([
      'Your Pokémon: Charmander',
      'Room reached: 2 of 15',
      'Time in the rooms: 1:15',
      `Foes defeated: ${run.state().kills}`,
      `Rift shards from this run: ${shards}`,
      `All your Rift shards: ${shards}`,
    ]);
    expect(el.querySelectorAll('.build li')).toHaveLength(build.boons.length + build.items.length);
    expect(el.querySelector('.note, #rift-help')).toBeNull();
  });

  it('celebrates a win, and does not blame anybody for ending it', async () => {
    const won = walkTo(await started(), 'end').state();
    show(won);
    expect(text('h2')).toBe('You made it!');
    expect(rows()[1]).toBe('Room reached: 15 of 15');
    el.remove();
    show({ ...won, won: false, hp: 20 });
    expect(text('#rift-how')).toBe('You have ended it yourself.');
  });

  it('says what the first win paid, and why it was not all of it', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T12:00:00Z') });
    TestBed.inject(ModesStore).award('safari', 120);
    const won = walkTo(await started(), 'end').state();
    await flush();
    show(won);
    expect(text()).toContain('Your first win');
    expect(text('pv-payout-line')).toMatch(/\+30 coins.*Daily coin limit reached\./);
    el.remove();
    vi.useRealTimers();
    const run = await started();
    run.act({ t: 'quit' });
    await flush();
    show(run.state());
    expect(el.querySelector('pv-payout-line')).toBeNull();
  });

  it('counts the rooms begun anew, and names the help in a friendly way', async () => {
    const run = await started();
    run.act({ t: 'resume' });
    run.act({ t: 'assist', assist: { tempo: 85, warnPct: 160, damagePct: 100 } });
    run.act({ t: 'assist', assist: { tempo: 100, warnPct: 100, damagePct: 100 } });
    run.act({ t: 'quit' });
    show(run.state());
    expect(rows()).toContain('Rooms begun anew: 1');
    expect(text('#rift-help')).toBe('This is how you made it fit you');
    const help = [...el.querySelectorAll('[aria-labelledby="rift-help"] li')];
    expect(help.map((one) => one.textContent.replace(/\s+/g, ' ').trim())).toEqual([
      'Tempo 85%',
      'Warnings 160%',
    ]);
  });

  it('says it when the browser could not save, and tries again', async () => {
    const run = await started();
    const write = Storage.prototype.setItem.bind(localStorage);
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (key === META) throw new DOMException('full', 'QuotaExceededError');
      write(key, value);
    });
    run.act({ t: 'quit' });
    await flush();
    show(run.state());
    expect(el.querySelector('.note')!.getAttribute('role')).toBe('alert');
    expect(text('.note')).toContain('does not count yet');
    expect(text('dl')).not.toContain('All your Rift shards');
    spy.mockRestore();
    click(el.querySelector<HTMLElement>('.note button')!);
    vi.useRealTimers();
    await flush();
    fixture.detectChanges();
    expect(el.querySelector('.note')).toBeNull();
    expect(text('dl')).toContain('All your Rift shards');
  });

  it('says that a run which was only tried out does not count', () => {
    rift.startTrial(4, 'a');
    const run = rift.play()!;
    run.act({ t: 'quit' });
    show(run.state());
    expect(text('.note')).toContain('was not saved');
    expect(el.querySelector('.note button')).toBeNull();
  });

  describe('and the camp', () => {
    /** A run that brought nothing, over what was there before. */
    async function after(change: Partial<RiftMeta>): Promise<void> {
      const data = { ...EMPTY_RIFT_META, runs: 1, last: 4, ...change };
      localStorage.setItem(META, JSON.stringify({ v: 1, data }));
      const run = await started();
      run.act({ t: 'quit' });
      await flush();
      show(run.state());
    }
    const next = () =>
      [...el.querySelectorAll('[aria-labelledby="rift-next"] li')].map((one) =>
        one.textContent.trim(),
      );
    const door = () => buttons().map((one) => one.textContent.trim())[2];
    const hasBook = () => buttons().some((one) => one.textContent.trim() === 'Collector’s book');
    const heroes = CAMP_ITEMS.filter(({ kind }) => kind === 'hero').map(({ n }) => n);

    it('says what the shards are enough for', async () => {
      await after({ shards: 35 });
      expect(next()).toEqual(['An easier start', 'A new Pokémon']);
      expect(door()).toBe('Spend Rift shards');
      const open = vi.spyOn(TestBed.inject(OptionsMenu), 'open').mockResolvedValue();
      buttons()[2]!.click();
      expect(open).not.toHaveBeenCalled();
      click(buttons()[2]!);
      expect(open.mock.calls).toEqual([['camp']]);
    });

    it('counts what the next thing still needs, whatever is yours already', async () => {
      await after({ shards: 18 });
      expect(text('.next')).toMatch(/^2 more Rift shards, and/);
      expect([next(), door()]).toEqual([[], 'Rift Camp']);
      el.remove();
      vi.useRealTimers();
      const camp = { hp: 1, rerolls: 1, sparks: 1, heroes, packs: [1, 2] } as const;
      await after({ shards: 39, camp });
      TestBed.runInInjectionContext(() => rift['free'].course.refresh());
      fixture.detectChanges();
      expect(text('.next')).toMatch(/^1 more Rift shard, and/);
    });

    it('promises nothing when all is bought, or when the run does not count', async () => {
      const camp = { hp: 3, rerolls: 3, sparks: 3, heroes, packs: [1, 2] } as const;
      await after({ shards: 900, camp });
      expect(el.querySelector('#rift-next, .next')).toBeNull();
      expect([door(), hasBook()]).toEqual(['Rift Camp', true]);
      el.remove();
      rift.startTrial(4, 'a');
      const run = rift.play()!;
      run.act({ t: 'quit' });
      show(run.state());
      expect(el.querySelector('#rift-next, .next')).toBeNull();
      expect([door(), hasBook()]).toEqual(['Options', false]);
    });
  });

  describe('of a Daily Run', () => {
    const DAY = '2026-12-27';
    beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${DAY}T12:00:00Z`) }));
    const daily = async (): Promise<RiftRun> => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${DAY}T12:00:00Z`) });
      await rift.startDaily();
      return rift.play()!;
    };
    /** Through a boss, and down in the room behind it. */
    const downIn = (run: RiftRun, room: number) => {
      while (run.state().room < room) {
        if (run.state().phase === 'room') run.act(CLEARED);
        walkTo(run, 'room');
      }
      run.act({ t: 'down', ticks: 1, kills: 0 });
    };
    const end = async (run: RiftRun) => {
      await flush();
      show(run.state());
      vi.setSystemTime(new Date(`${DAY}T12:00:00Z`));
    };

    it('says what the cleared zones pay, and what the risk has brought', async () => {
      const run = await daily();
      downIn(run, 11);
      await end(run);
      expect(text('#rift-kind')).toBe('Daily Run · Risk level 1');
      expect(rows()).toContain('Zones cleared: 2 × 20 coins');
      expect(rows().join()).not.toContain('For winning');
      expect(text('pv-payout-line')).toBe('+40 coins');
      const more = shardsOf(run.state()) - run.state().shards;
      expect(more).toBeGreaterThan(0);
      expect(rows()).toContain(`Bonus for the risk in it: ${more}`);
      expect(el.querySelector('.opened')).toBeNull();
    });

    it('adds the coins for a win, and says it when the limit was reached', async () => {
      const run = await daily();
      TestBed.inject(ModesStore).award('safari', 150);
      walkTo(run, 'end');
      await end(run);
      expect(rows()).toContain('Zones cleared: 3 × 20 coins');
      expect(rows()).toContain('For winning: 20 coins');
      expect(text('pv-payout-line')).toBe('Daily coin limit reached.');
    });

    it('says why there are no coins', async () => {
      const run = await daily();
      walkTo(run, 'offer');
      run.act({ t: 'quit' });
      await end(run);
      expect(text('.next')).toBe('You ended the run yourself, so it brings no coins.');
      el.remove();
      show({ ...run.state(), hp: 0, room: 4 });
      expect(text('.next')).toBe('There are coins from the first zone you clear.');
      el.remove();
      show({ ...run.state(), hp: 0, room: 4, restarts: 3, roomRestarts: 3 });
      expect(text('#rift-how')).toBe('You have begun one room anew too often.');
      // With the third time the run was over, and no room began.
      expect(rows()).toContain('Rooms begun anew: 2');
    });

    it('says why a win has opened no level, to whoever could expect one', async () => {
      const news = 'New risk levels open only when you win a free run.';
      const run = await daily();
      walkTo(run, 'end');
      await end(run);
      expect(text()).toContain(news);
      el.remove();
      show({ ...run.state(), won: false, hp: 0 });
      expect(text()).not.toContain(news);
      el.remove();
      // With higher levels open it would not have opened one in a free run either.
      vi.spyOn(rift, 'meta').mockReturnValue({ ...rift.meta(), risk: 2 });
      show(run.state());
      expect(text()).not.toContain(news);
    });

    it('does not promise its coins again after a reload', async () => {
      const run = await daily();
      downIn(run, 5);
      // As after a reload, when the payout is not known any more.
      vi.spyOn(rift, 'payout').mockReturnValue(null);
      await end(run);
      expect(text()).toContain('These coins are already counted.');
      expect(el.querySelector('pv-payout-line')).toBeNull();
    });

    it('leads to a new run instead of the same one again, and can be shared', async () => {
      const run = await daily();
      downIn(run, 1);
      await end(run);
      const words = buttons().map((one) => one.textContent.trim());
      expect(words.slice(0, 2)).toEqual(['New run', 'Share']);
      expect(words).not.toContain('Play again');
      const heard: string[] = [];
      fixture.componentInstance.another.subscribe(() => heard.push('another'));
      click(buttons()[0]!);
      expect(heard).toEqual(['another']);
      const writeText = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal('navigator', { clipboard: { writeText } });
      click(buttons()[1]!);
      await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
      expect(writeText.mock.calls[0]![0]).toContain(`Rift Hunter · ${DAY}\n1 of 15 rooms done\n`);
      vi.unstubAllGlobals();
    });
  });

  it('says which level a win has opened, and what it adds', async () => {
    const run = await started();
    walkTo(run, 'end');
    await flush();
    show(run.state());
    expect(el.querySelector('#rift-kind')).toBeNull();
    expect(text('.opened')).toContain('Risk level 1 is open now!Foes and bosses have 15% more HP.');
    el.remove();
    show({ ...run.state(), risk: 5 });
    expect(text('#rift-kind')).toBe('Risk level 5');
  });

  it('leads to the next run, to another Pokémon and out, but not with an old press', async () => {
    const run = await started();
    run.act({ t: 'quit' });
    show(run.state());
    const heard: string[] = [];
    fixture.componentInstance.playAgain.subscribe(() => heard.push('again'));
    fixture.componentInstance.another.subscribe(() => heard.push('another'));
    const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const isStep = (one: HTMLElement) =>
      !['Options', 'Help', 'Rift Camp', 'Collector’s book'].includes(one.textContent.trim());
    for (const one of buttons().filter(isStep)) one.click();
    expect([heard, go.mock.calls]).toEqual([[], []]);
    click(buttons()[0]!);
    click(buttons()[1]!);
    click(buttons().at(-1)!);
    expect([heard, go.mock.calls]).toEqual([['again', 'another'], [['/play']]]);
  });

  it('speaks German', async () => {
    await german();
    const run = await started();
    run.act({ t: 'assist', assist: { tempo: 85, warnPct: 130, damagePct: 70 } });
    run.act({ t: 'quit' });
    show(run.state());
    expect(rows()[0]).toBe('Dein Pokémon: Glumanda');
    expect(text()).toContain('So hast Du es Dir passend gemacht');
    expect(text()).not.toMatch(/\b(Rift|Room|Warnings|Damage|Play)\b/);
  });
});
