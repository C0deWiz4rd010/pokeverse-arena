import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { german } from '../../../../testing/german';
import { SfxService } from '../../../core/audio/sfx.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { ModesStore } from '../../../core/modes/modes.store';
import { CAMP_ITEMS } from '../../../game/rift/camp';
import { KITS } from '../../../game/rift/data/kits';
import { EMPTY_RIFT_META, FREE_HEROES, type RiftMeta } from '../../../game/rift/meta';
import { SETTLE_MS } from '../offer/settle';
import { OptionsMenu } from '../options/options-menu';
import { RiftService } from '../rift.service';
import { CLEARED, walkTo } from '../run/walk.testing';
import { heroOf } from './heroes';
import { RiftDailyCardComponent } from './daily-card';
import { RiftStartComponent } from './start';

describe('The start page of Rift Hunter', () => {
  let fixture: ComponentFixture<RiftStartComponent>;
  let el: HTMLElement;
  let rift: RiftService;
  let heard: string[];

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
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

  function show(inputs: Record<string, unknown> = {}): void {
    heard = [];
    fixture = TestBed.createComponent(RiftStartComponent);
    for (const [name, value] of Object.entries({ hero: 25, ...inputs })) {
      fixture.componentRef.setInput(name, value);
    }
    const page = fixture.componentInstance;
    page.begin.subscribe((species) => heard.push(`begin ${species}`));
    page.anyway.subscribe((species) => heard.push(`anyway ${species}`));
    page.resume.subscribe(() => heard.push('resume'));
    page.learn.subscribe(() => heard.push('learn'));
    el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    fixture.detectChanges();
  }
  const text = (selector = 'section') =>
    el.querySelector(selector)!.textContent.replace(/\s+/g, ' ').trim();
  const button = (name: string) =>
    [...el.querySelectorAll('button')].find((one) => one.textContent.trim() === name)!;
  const heroes = () => [...el.querySelectorAll<HTMLElement>('.heroes .card')];
  const chosen = () => heroes().findIndex((one) => one.getAttribute('aria-pressed') === 'true');
  const click = (target: HTMLElement) => {
    vi.advanceTimersByTime(SETTLE_MS);
    fixture.detectChanges();
    target.click();
    fixture.detectChanges();
  };

  it('shows six Pokémon with their types and one sentence, and marks a good first choice', () => {
    show();
    expect(heroes()).toHaveLength(6);
    expect(chosen()).toBe(0);
    expect(document.activeElement).toBe(el.querySelector('h2'));
    const first = heroes()[0]!.textContent.replace(/\s+/g, ' ');
    for (const word of ['Pikachu', 'Electric', 'Good first choice', 'Very fast']) {
      expect(first).toContain(word);
    }
    expect(text().match(/Good first choice/g)).toHaveLength(1);
    // Whoever is new has other things to read first.
    expect(el.querySelector('.camp')).toBeNull();
  });

  it('starts with the one that is chosen, and not in the first moment', () => {
    show({ hero: 4 });
    expect(chosen()).toBe(0);
    heroes()[2]!.click();
    button('Start the run').click();
    fixture.detectChanges();
    expect([chosen(), heard]).toEqual([0, []]);
    click(heroes()[2]!);
    expect(chosen()).toBe(2);
    // Choosing is no step, so the next press counts at once.
    button('Start the run').click();
    expect(heard).toEqual(['begin 1']);
  });

  it('has a door to the collector’s book once something is in it, and none in a trial', () => {
    const put = (change: Partial<RiftMeta>) => {
      const data = { ...EMPTY_RIFT_META, ...change };
      localStorage.setItem('pv:modes:rift:meta', JSON.stringify({ v: 1, data }));
      TestBed.runInInjectionContext(() => rift['free'].course.refresh());
      fixture.detectChanges();
    };
    show();
    expect(button('Collector’s book')).toBeUndefined();
    // Also in the middle of the very first run.
    put({ seen: { ...EMPTY_RIFT_META.seen, foes: [10] } });
    const asked = vi
      .spyOn(fixture.debugElement.injector.get(OptionsMenu), 'open')
      .mockResolvedValue();
    click(button('Collector’s book'));
    expect(asked.mock.calls).toEqual([['book']]);
    fixture.componentRef.setInput('trial', true);
    fixture.detectChanges();
    expect(button('Collector’s book')).toBeUndefined();
  });

  describe('with a camp', () => {
    const put = (change: Partial<RiftMeta>) => {
      const data = { ...EMPTY_RIFT_META, runs: 1, last: 25, ...change };
      localStorage.setItem('pv:modes:rift:meta', JSON.stringify({ v: 1, data }));
      TestBed.runInInjectionContext(() => rift['free'].course.refresh());
    };
    const camp = (change: Partial<RiftMeta['camp']>) => ({
      camp: { ...EMPTY_RIFT_META.camp, ...change },
    });

    it('says how many shards you have, and the first time that they are enough for something', () => {
      put({ shards: 19 });
      show();
      expect(text('.camp')).toBe('19 Rift shards Rift Camp');
      put({ shards: 20 });
      fixture.detectChanges();
      expect(text('.camp')).toContain('for the first time!');
      put({ shards: 500, ...camp({ hp: 1 }) });
      fixture.detectChanges();
      expect(text('.camp')).toBe('500 Rift shards Rift Camp');
    });

    it('opens it, but not with a press from before, and not for a run to try out', async () => {
      put({ shards: 1 });
      const menu = TestBed.inject(OptionsMenu);
      const asked = vi.spyOn(menu, 'open').mockResolvedValue();
      show();
      button('Rift Camp').click();
      expect(asked).not.toHaveBeenCalled();
      click(button('Rift Camp'));
      expect(asked.mock.calls).toEqual([['camp']]);
      el.remove();
      show({ trial: true });
      expect(el.querySelector('.camp')).toBeNull();
      el.remove();
      await rift.start(4);
      show();
      expect(text('.camp')).toContain('Rift Camp');
    });

    it('hides the door until the first run is over, whatever became of the tutorial', async () => {
      show();
      click(button('No, thanks'));
      expect(el.querySelector('.camp')).toBeNull();
      el.remove();
      await rift.start(4);
      walkTo(rift.play()!, 'offer');
      show();
      // The shards of the open run cannot be spent yet, and it says so.
      expect(el.querySelector('.camp')).toBeNull();
      expect(text('.where')).toContain('In this run so far: 2 Rift shards');
      el.remove();
      rift.play()!.act({ t: 'quit' });
      await vi.waitFor(() => expect(rift.meta().runs).toBe(1));
      show();
      expect(text('.camp')).toBe('2 Rift shards Rift Camp');
      el.remove();
      // A save whose count of runs was damaged keeps the way to its shards.
      put({ runs: 0, last: null, shards: 7 });
      show();
      expect(text('.camp')).toBe('7 Rift shards Rift Camp');
    });

    it('offers whom you have bought behind the free ones, and the last one first', () => {
      put(camp({ heroes: [94, 35] }));
      show({ hero: 35 });
      const names = heroes().map((one) => one.querySelector('strong')!.textContent.trim());
      expect(names).toEqual([
        'Clefairy',
        'Pikachu',
        'Bulbasaur',
        'Charmander',
        'Squirtle',
        'Eevee',
        'Lucario',
        'Gengar',
      ]);
      expect(chosen()).toBe(0);
      click(heroes()[7]!);
      click(button('Start the run'));
      expect(heard).toEqual(['begin 94']);
      // One that is bought while the page is open joins the others and moves nobody.
      const all = CAMP_ITEMS.filter(({ kind }) => kind === 'hero').map(({ n }) => n);
      put(camp({ heroes: all }));
      fixture.detectChanges();
      expect(heroes()).toHaveLength(18);
      expect(heroes()[0]!.textContent).toContain('Clefairy');
      expect(heroes()[chosen()]!.textContent).toContain('Gengar');
    });

    it('has the Pokémon of an address to try out, also one you do not own', () => {
      show({ hero: 150, trial: true });
      expect(heroes()).toHaveLength(7);
      expect(heroes()[0]!.textContent).toContain('Mewtwo');
      expect(chosen()).toBe(0);
    });
  });

  it('offers the open run first, and asks before a new one ends it', async () => {
    await rift.start(4);
    const run = rift.play()!;
    walkTo(run, 'offer');
    show();
    expect(text('h2')).toBe('Your open run');
    expect(text('.where')).toContain('Charmander');
    expect(text('.where')).toContain('Blossom Meadow, room 1 of 5');
    expect(el.querySelector('[role="meter"]')!.getAttribute('aria-valuenow')).toBe('50');
    expect(heroes()).toEqual([]);
    click(button('Continue'));
    click(button('New run'));
    expect(text('h2')).toBe('Start a new run?');
    const { shards } = run.state();
    expect(text('#rift-ends')).toMatch(new RegExp(`You keep its ${shards} Rift shards?\\.`));
    click(button('Continue the open run'));
    click(button('New run'));
    expect(heroes()).toHaveLength(6);
    click(button('Start the run'));
    expect(heard).toEqual(['resume', 'resume', 'begin 25']);
    // Only the start itself ends the old one, and that is up to the page around it.
    expect(rift.open()?.seed).toBe(run.seed);
  });

  describe('and the risk', () => {
    const meta = (risk: number) =>
      localStorage.setItem(
        'pv:modes:rift:meta',
        JSON.stringify({ v: 1, data: { ...EMPTY_RIFT_META, runs: 1, wins: 1, last: 25, risk } }),
      );
    const reopen = (risk: number, inputs = {}) => {
      meta(risk);
      TestBed.inject(RiftService);
      TestBed.runInInjectionContext(() => rift['free'].course.refresh());
      show(inputs);
    };
    const levels = () => [...el.querySelectorAll<HTMLElement>('pv-rift-risk [role="radio"]')];
    const picked = () => levels().findIndex((one) => one.getAttribute('aria-checked') === 'true');

    it('is not there before the first win, nor for a run to try out', () => {
      show();
      expect(el.querySelector('pv-rift-risk')).toBeNull();
      el.remove();
      reopen(2, { trial: true });
      expect(el.querySelector('pv-rift-risk')).toBeNull();
    });

    it('offers what is open, with what it adds and brings, and says how the next one opens', () => {
      reopen(2);
      expect(levels()).toHaveLength(3);
      expect(picked()).toBe(0);
      expect(levels()[0]!.textContent).not.toContain('%');
      const second = levels()[2]!.textContent.replace(/\s+/g, ' ');
      expect(second).toContain('You see attacks for a shorter time');
      expect(second).toContain('+20% Rift shards');
      expect(text('.locked')).toBe(
        'Risk level 3 is still locked. Win a free run at level 2 to open it.',
      );
      el.remove();
      reopen(5);
      expect(levels()).toHaveLength(6);
      expect(el.querySelector('.locked')).toBeNull();
    });

    it('is kept for the next time, as far as it is open', () => {
      reopen(2);
      levels()[1]!.click();
      expect(picked()).toBe(0);
      click(levels()[2]!);
      expect(picked()).toBe(2);
      expect(text('pv-rift-risk summary')).toBe('Risk level 2 +20% Rift shards');
      el.remove();
      show();
      expect(picked()).toBe(2);
      el.remove();
      reopen(1);
      expect(picked()).toBe(1);
    });
  });

  describe('and the Daily Run', () => {
    const card = () => el.querySelector<HTMLElement>('pv-rift-daily-card button')!;
    const says = () => text('pv-rift-daily-card');
    beforeEach(() => vi.setSystemTime(new Date('2026-12-27T21:30:00Z')));

    it('says who plays, what it can bring and how long it is still there', () => {
      vi.setSystemTime(new Date('2026-12-27T21:30:00Z'));
      rift.lookAtDay();
      show();
      expect(says()).toContain('Daily Run:');
      expect(says()).toMatch(/Up to 80 coins today Streak 0 New in 2 h 30 min$/);
      const open = vi.spyOn(TestBed.inject(OptionsMenu), 'open').mockResolvedValue();
      card().click();
      expect(open).not.toHaveBeenCalled();
      click(card());
      card().click();
      expect(open.mock.calls).toEqual([['daily']]);
    });

    it('says how it stands: limit reached, running, done, still open from yesterday', async () => {
      rift.lookAtDay();
      TestBed.inject(ModesStore).award('safari', 150);
      show();
      expect(says()).toContain('Daily coin limit reached.');
      await rift.startDaily();
      fixture.detectChanges();
      expect(says()).toContain('You are in room 1 of 15');
      vi.setSystemTime(new Date('2026-12-28T00:00:10Z'));
      vi.advanceTimersByTime(15_000);
      fixture.detectChanges();
      expect(says()).toContain('Your older Daily Run is still open');
      await rift.resumeDaily();
      rift.play()!.act({ t: 'quit' });
      await rift.startDaily();
      rift.play()!.act({ t: 'down', ticks: 1, kills: 0 });
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(says()).toContain('0 of 15 rooms done');
      });
    });

    it('is not there while you are asked something, nor for a run to try out', async () => {
      show({ trial: true });
      expect(card()).toBeNull();
      el.remove();
      await rift.start(4);
      show();
      expect(card()).not.toBeNull();
      click(button('New run'));
      expect(card()).toBeNull();
    });

    it('says so when its page cannot be fetched', () => {
      show();
      Object.assign(TestBed.inject(OptionsMenu), { failed: () => 'daily' });
      const other = TestBed.createComponent(RiftDailyCardComponent);
      other.detectChanges();
      const { textContent } = other.nativeElement as HTMLElement;
      expect(textContent).toContain('The Daily Run did not load.');
    });
  });

  it('takes the question back when the run has moved on', async () => {
    await rift.start(4);
    show();
    expect(text()).toContain('You begin this room anew');
    click(button('New run'));
    rift.play()!.act(CLEARED);
    fixture.detectChanges();
    expect(text('h2')).toBe('Your open run');
    expect(text()).not.toContain('You begin this room anew');
  });

  it('says why no run could start, and offers to play without saving', () => {
    show({ trouble: 'unsaved' });
    expect(el.querySelector('.trouble')!.getAttribute('role')).toBe('alert');
    click(heroes()[3]!);
    click(button('Play without saving'));
    expect(heard).toEqual(['anyway 7']);
    fixture.componentRef.setInput('trouble', 'elsewhere');
    fixture.detectChanges();
    expect(text('.trouble')).toContain('another tab');
    expect(button('Play without saving')).toBeUndefined();
    fixture.componentRef.setInput('trouble', 'picture');
    fixture.detectChanges();
    expect(text('.trouble')).toContain('That costs you nothing.');
  });

  it('keeps the button to begin or go on in sight, however much stands above it', async () => {
    show();
    expect(el.querySelector('.main .btn-primary')!.textContent.trim()).toBe('Start the run');
    el.remove();
    await rift.start(4);
    show();
    expect(el.querySelector('.main .btn-primary')!.textContent.trim()).toBe('Continue');
  });

  it('offers the tutorial before the first run, and only until you have answered', () => {
    show();
    expect(text('.lesson')).toContain('New here?');
    // Nothing has to be answered: the run starts as always.
    click(button('Start the run'));
    click(button('Start the tutorial'));
    expect(heard).toEqual(['begin 25', 'learn']);
    click(button('No, thanks'));
    expect(el.querySelector('.lesson')).toBeNull();
    expect(document.activeElement).toBe(el.querySelector('h2'));
    el.remove();
    show();
    expect(el.querySelector('.lesson')).toBeNull();
  });

  it('does not offer it to somebody who has begun a run, or tries one out', async () => {
    show({ trial: true });
    expect(el.querySelector('.lesson')).toBeNull();
    el.remove();
    await rift.start(4);
    show();
    click(button('New run'));
    click(button('New run'));
    expect(heroes()).toHaveLength(6);
    expect(el.querySelector('.lesson')).toBeNull();
  });

  it('tells about coins of the first win that came later, and nothing when none came', () => {
    vi.setSystemTime(new Date('2026-12-23T12:00:00Z'));
    const meta = { ...EMPTY_RIFT_META, runs: 1, wins: 1, last: 25 };
    localStorage.setItem('pv:modes:rift:meta', JSON.stringify({ v: 1, data: meta }));
    const other = TestBed.inject(ModesStore);
    other.award('safari', 150);
    TestBed.runInInjectionContext(() => rift['payFirstWin']());
    show();
    expect(el.querySelector('.paid')).toBeNull();
    vi.setSystemTime(new Date('2026-12-24T12:00:00Z'));
    rift['payFirstWin']();
    fixture.detectChanges();
    expect(text('.paid')).toBe('Your first win: +100 coins');
  });

  it('leaves the saved run out of it when the address names one to try out', async () => {
    await rift.start(4);
    show({ trial: true });
    expect(heroes()).toHaveLength(6);
  });

  it('goes back to Play, but not with a press from before', () => {
    show();
    const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    button('Back to Play').click();
    expect(go).not.toHaveBeenCalled();
    click(button('Back to Play'));
    expect(go.mock.calls).toEqual([['/play']]);
  });

  it('speaks German, also where the words come from code', async () => {
    await german();
    const i18n = TestBed.inject(I18nService);
    const t = (key: string) => i18n.t(key);
    await rift.start(4);
    show();
    expect(text('.where')).toContain('Glumanda');
    click(button(t('New run')));
    click(button(t('New run')));
    for (const { species } of KITS) expect(t(heroOf(species).text)).not.toBe(heroOf(species).text);
    for (const { text: words, tag } of FREE_HEROES.map(heroOf)) {
      expect(text()).toContain(t(words));
      if (tag) expect(text()).toMatch(/Gut für den Anfang|Braucht Übung/);
    }
  });
});
