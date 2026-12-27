import type { Mock } from 'vitest';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SfxService } from '../../core/audio/sfx.service';
import { OverlayService } from '../../core/ui/modal/overlay.service';
import { PAGE_RELOAD } from '../../core/update/page-reload';
import { FOE_STATE } from '../../game/rift/codes';
import { TILE } from '../../game/rift/fixed';
import { EV } from '../../game/rift/events';
import { AREA_CAP, H } from '../../game/rift/world';
import { COUNT_FROM, COUNT_MS, type Pause } from './controls/pause';
import { LOAD_CARDS } from './offer/load-cards';
import { SETTLE_MS } from './offer/settle';
import { RIFT_VIEWS, type RiftViewOptions } from './render/rift-view';
import { RiftComponent } from './rift';
import type { RiftRun } from './run/rift-run';
import { CLEARED, walkTo } from './run/walk.testing';
import { SilentView } from './silent-view.testing';

/** For what comes by itself: long enough for a slow computer, and over as soon as it is there. */
const WAIT = { timeout: 8000, interval: 20 };

describe('RiftComponent', () => {
  let views: SilentView[];
  let supported: boolean;
  let failures: number;
  let door: Promise<void>;
  /** Waiting for the next frame, as in a browser; Angular asks for frames too. */
  let waiting: Map<number, FrameRequestCallback>;
  let asked: number;

  beforeEach(() => {
    localStorage.clear();
    views = [];
    supported = true;
    failures = 0;
    door = Promise.resolve();
    waiting = new Map();
    asked = 0;
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
      waiting.set(++asked, run);
      return asked;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => waiting.delete(id));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: RIFT_VIEWS,
          useValue: {
            supported: () => supported,
            create: (options: RiftViewOptions) => {
              const view = new SilentView(options);
              view.fail = failures-- > 0;
              view.door = door;
              views.push(view);
              return view;
            },
          },
        },
      ],
    });
  });

  function frame(now: number): void {
    const due = [...waiting.values()];
    waiting.clear();
    for (const run of due) run(now);
  }

  /** Waits for the countdown that runs now, in real time: its timer has started already. */
  async function countdown(settle: () => Promise<void>): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, COUNT_FROM * COUNT_MS + 50));
    await settle();
  }

  async function open(inputs: Record<string, string> = {}) {
    const fixture = TestBed.createComponent(RiftComponent);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    const el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    const settle = async () => {
      // Code and picture come one after the other, and none of that keeps Angular from being stable.
      for (let n = 0; n < 5; n++) {
        await new Promise((resolve) => setTimeout(resolve));
        await fixture.whenStable();
      }
    };
    // Demos have a chunk of their own.
    if ('zone' in inputs || 'boons' in inputs) await import('./demo-course');
    await settle();
    // A run begins with a page that has its own specs, and its countdown is in the way here.
    if (el.querySelector('pv-rift-start')) await begin(fixture, settle);
    return { fixture, el, settle };
  }

  async function begin(
    { nativeElement, componentInstance }: ComponentFixture<RiftComponent>,
    settle: () => Promise<void>,
  ): Promise<void> {
    await press((nativeElement as HTMLElement).querySelector('pv-rift-start .btn-primary')!);
    await settle();
    const { pause } = componentInstance as unknown as { pause: Pause };
    if (pause.state() === 'count') pause.clear();
    await settle();
  }

  /** Cards and the like cannot be pressed in their first moment. */
  async function press(button: HTMLElement): Promise<void> {
    await vi.waitFor(() => expect(button.getAttribute('aria-disabled')).toBeNull(), WAIT);
    button.click();
  }

  it('loads the picture, then runs the room', async () => {
    const { el, fixture } = await open();
    const [view] = views;
    expect(view!.calls).toEqual(['mount', 'load 0 8', 'room']);
    expect(el.querySelector('.field')!.classList).not.toContain('hidden');
    expect(el.querySelector('h1')!.textContent).toBe('Rift Hunter');
    frame(0);
    frame(50);
    expect(view!.world!.h[H.tick]).toBe(3);
    // The picture hears of every single tick, not only of the last one in a frame.
    expect(view!.events).toContain(EV.wave);
    fixture.destroy();
  });

  it('takes the zone from the address and ignores nonsense', async () => {
    (await open({ zone: '2' })).fixture.destroy();
    (await open({ zone: 'x' })).fixture.destroy();
    expect(views.map((view) => view.calls[1])).toEqual(['load 2 9', 'load 0 8']);
  });

  it('begins anew with everybody of the new zone when the address changes', async () => {
    const { fixture, el, settle } = await open({ zone: '0' });
    frame(0);
    frame(50);
    const [first] = views;
    const before = first!.world!;
    fixture.componentRef.setInput('zone', '1');
    await settle();
    expect(first!.calls.at(-1)).toBe('destroy');
    expect(views).toHaveLength(2);
    expect(views[1]!.calls).toEqual(['mount', 'load 1 9', 'room']);
    frame(100);
    frame(150);
    expect(views[1]!.world!.room.zone).toBe(1);
    expect(views[1]!.world!.h[H.tick]).toBe(3);
    // Nobody plays the old one any more.
    expect([first!.world, before.h[H.tick]]).toEqual([before, 3]);
    fixture.componentRef.setInput('hero', '4');
    await settle();
    frame(200);
    expect(views[2]!.world!.hero.species).toBe(4);
    expect(el.querySelectorAll('.round')[1]!.getAttribute('aria-label')).toContain('Ember');
    fixture.destroy();
  });

  it('follows the address to the cards and back, also out of the pause', async () => {
    const { fixture, el, settle } = await open();
    frame(0);
    el.querySelector<HTMLElement>('.pause')!.click();
    await settle();
    fixture.componentRef.setInput('offer', 'start');
    await settle();
    await vi.waitFor(() => expect(el.querySelectorAll('pv-rift-offer .card')).toHaveLength(3));
    expect(el.querySelector('[role="dialog"], pv-rift-hud')).toBeNull();
    expect(TestBed.inject(OverlayService).anyOpen()).toBe(false);
    expect(views[0]!.calls.at(-1)).toBe('destroy');
    // Other cards take the focus like the first ones, and the page does not take it away again.
    const text = () => el.querySelector('.cards')!.textContent;
    const before = text();
    fixture.componentRef.setInput('offer', 'boss');
    await settle();
    expect(text()).not.toBe(before);
    expect(document.activeElement).toBe(el.querySelector('#rift-offer'));
    fixture.componentRef.setInput('offer', undefined);
    await settle();
    expect(el.querySelector('pv-rift-offer')).toBeNull();
    await begin(fixture, settle);
    frame(1000);
    frame(1050);
    expect(views[1]!.world!.h[H.tick]).toBe(3);
    fixture.destroy();
  });

  describe('when the code of the cards cannot be fetched', () => {
    let load: Mock<() => Promise<unknown>>;
    let reload: Mock<() => void>;
    beforeEach(() => {
      load = vi.fn(() => Promise.reject(new Error('Failed to fetch dynamically imported module')));
      reload = vi.fn();
      TestBed.overrideProvider(LOAD_CARDS, { useValue: load });
      TestBed.overrideProvider(PAGE_RELOAD, { useValue: reload });
    });
    const again = (el: HTMLElement) =>
      el.querySelector<HTMLButtonElement>('pv-state button')!.click();

    it('says so, shows a way back and tries again', async () => {
      const { el, fixture, settle } = await open({ offer: 'start' });
      expect(el.querySelector('.state')!.getAttribute('role')).toBe('alert');
      expect(el.querySelector('.state')!.textContent).toContain('The rift did not open');
      expect(el.querySelector('a.to-play')!.getAttribute('href')).toBe('/play');
      expect(document.activeElement).toBe(el.querySelector('h1'));
      load.mockResolvedValue(null);
      again(el);
      await settle();
      await vi.waitFor(() => expect(el.querySelectorAll('pv-rift-offer .card')).toHaveLength(3));
      expect(el.querySelector('pv-state')).toBeNull();
      expect(reload).not.toHaveBeenCalled();
      fixture.destroy();
    });

    it('loads the page anew if a new version has replaced it, but not without a net', async () => {
      const net = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      const { el, fixture, settle } = await open({ offer: 'start' });
      again(el);
      await settle();
      expect(load).toHaveBeenCalledTimes(2);
      expect(reload).not.toHaveBeenCalled();
      net.mockReturnValue(true);
      again(el);
      await settle();
      expect(reload).toHaveBeenCalledTimes(1);
      fixture.destroy();
    });

    it('shows that it is loading, and nothing of it once the page is somewhere else', async () => {
      let no = () => {};
      load.mockReturnValue(new Promise((_, reject) => (no = () => reject(new Error('no')))));
      const { el, fixture, settle } = await open({ offer: 'start' });
      expect(el.querySelector('pv-state')!.textContent).toContain('Opening the rift');
      expect(el.querySelector('.leave')!.getAttribute('href')).toBe('/play');
      fixture.componentRef.setInput('offer', undefined);
      await settle();
      no();
      await settle();
      expect(el.querySelector('pv-state')).toBeNull();
      await begin(fixture, settle);
      expect(views[0]!.calls).toContain('room');
      fixture.destroy();
    });
  });

  it('forgets a room that was still loading when the address changed', async () => {
    let go = () => {};
    door = new Promise((resolve) => (go = resolve));
    const { fixture, settle } = await open();
    door = Promise.resolve();
    fixture.componentRef.setInput('zone', '2');
    await settle();
    go();
    await settle();
    expect(views.map((view) => view.calls.includes('room'))).toEqual([false, true]);
    frame(0);
    expect(views[1]!.world!.room.zone).toBe(2);
    fixture.destroy();
  });

  it('plays a real Pokémon with its own attacks', async () => {
    const names = async (hero?: string) => {
      // The one before would be offered first.
      localStorage.clear();
      const { el, fixture } = await open(hero ? { hero } : {});
      frame(0);
      const list = [...el.querySelectorAll('.round')].map((b) => b.getAttribute('aria-label'));
      fixture.destroy();
      return list.slice(1, 3);
    };
    expect(await names('4')).toEqual(['Attack 1: Ember, J', 'Attack 2: Flame Charge, K']);
    expect(views[0]!.world!.hero.species).toBe(4);
    expect(await names('x')).toEqual(await names());
    expect(views[1]!.world!.hero.species).toBe(25);
  });

  it('takes a build from the address and ignores unknown ids', async () => {
    const { fixture } = await open({ boons: 'fire-first,nope', items: 'life-orb,nope' });
    frame(0);
    const { mods } = views[0]!.world!.hero;
    expect([mods.boons, mods.items]).toEqual([{ 'fire-first': 1 }, ['life-orb']]);
    fixture.destroy();
  });

  it('plays what there is to hear through the sound of the app', async () => {
    const layered = vi.spyOn(TestBed.inject(SfxService), 'layered').mockReturnValue();
    const { fixture } = await open();
    frame(0);
    frame(50);
    expect(layered.mock.calls.map(([key]) => key)).toEqual(['rift-wave']);
    fixture.destroy();
  });

  describe('pause', () => {
    const COUNTDOWN = COUNT_FROM * COUNT_MS;
    const press = (key: string, target: EventTarget = document.body) =>
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    const dialog = (el: HTMLElement) => el.querySelector<HTMLElement>('[role="dialog"]');

    /** Counts to zero without real time; Angular needs its own timers in between. */
    async function count(settle: () => Promise<void>, act: () => void) {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      act();
      vi.advanceTimersByTime(COUNTDOWN);
      vi.useRealTimers();
      await settle();
    }

    it('opens with Escape, starts on "Continue" and goes on after a countdown', async () => {
      const { el, fixture, settle } = await open();
      frame(0);
      frame(50);
      const world = views[0]!.world!;
      const before = world.h[H.tick]!;
      press('Escape');
      await settle();
      expect(document.activeElement!.textContent).toContain('Continue');
      frame(1000);
      expect(world.h[H.tick]).toBe(before);
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      (document.activeElement as HTMLElement).click();
      vi.advanceTimersByTime(COUNTDOWN - 1);
      frame(2000);
      expect(world.h[H.tick]).toBe(before);
      vi.advanceTimersByTime(1);
      vi.useRealTimers();
      await settle();
      expect(dialog(el)).toBeNull();
      expect(document.activeElement).toBe(el.querySelector('h1'));
      frame(3000);
      frame(3050);
      expect(world.h[H.tick]).toBe(before + 3);
      fixture.destroy();
    });

    it('counts visibly, and Escape opens the menu again', async () => {
      const { el, fixture, settle } = await open();
      el.querySelector<HTMLElement>('.pause')!.click();
      await settle();
      press('Escape', document.activeElement!);
      await settle();
      expect(dialog(el)).toBeNull();
      // Only the number is to be seen, because words would lie over the fight.
      expect(el.querySelector('.count .sr-only')!.textContent).toBe('Get ready!');
      expect(el.querySelector('.count .number')!.textContent).toBe('3');
      press('Escape');
      await settle();
      expect(dialog(el)).not.toBeNull();
      expect(el.querySelector('.count')).toBeNull();
      fixture.destroy();
    });

    it('stays open for a key that is held a little too long', async () => {
      const { el, fixture, settle } = await open();
      const repeat = (key: string) => {
        const init = { key, repeat: true, bubbles: true, cancelable: true };
        return document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', init));
      };
      press('Escape');
      await settle();
      repeat('Escape');
      await settle();
      expect(dialog(el)).not.toBeNull();
      // Enter on the pause button: its repeats would click "Continue", which has the focus by now.
      expect([repeat('Enter'), repeat(' '), repeat('Tab')]).toEqual([false, false, true]);
      expect(press('Enter', document.activeElement!)).toBe(true);
      press('Escape', document.activeElement!);
      await settle();
      expect(dialog(el)).toBeNull();
      fixture.destroy();
    });

    it('is open for whoever comes back to a window in which it began without them', async () => {
      let go = () => {};
      door = new Promise((resolve) => (go = resolve));
      const { el, fixture, settle } = await open();
      window.dispatchEvent(new Event('blur'));
      go();
      await settle();
      expect(dialog(el)).not.toBeNull();
      window.dispatchEvent(new Event('focus'));
      await settle();
      expect(dialog(el)).not.toBeNull();
      frame(0);
      frame(50);
      // Painted once, but no time has passed.
      expect(views[0]!.world!.h[H.tick]).toBe(0);
      fixture.destroy();
    });

    it('takes nothing that was held into the menu and back', async () => {
      const { fixture, settle } = await open();
      const world = () => views[0]!.world!;
      frame(0);
      press('d');
      frame(50);
      const x = world().h[H.x]!;
      expect(x).toBeGreaterThan(world().room.spawn[0] * TILE + TILE / 2);
      press('Escape');
      await settle();
      await count(settle, () => (document.activeElement as HTMLElement).click());
      frame(1000);
      frame(1050);
      expect(world().h[H.x]).toBe(x);
      fixture.destroy();
    });

    it('waits while the search of the app is open', async () => {
      const { el, fixture, settle } = await open();
      frame(0);
      frame(50);
      const world = views[0]!.world!;
      const before = world.h[H.tick]!;
      const palette = document.createElement('div');
      document.body.append(palette);
      const layer = TestBed.inject(OverlayService).open(palette);
      await settle();
      frame(100);
      expect(world.h[H.tick]).toBe(before);
      expect(dialog(el)).toBeNull();
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      layer.release();
      TestBed.tick();
      vi.advanceTimersByTime(COUNTDOWN);
      vi.useRealTimers();
      await settle();
      frame(1000);
      frame(1050);
      expect(world.h[H.tick]).toBe(before + 3);
      palette.remove();
      fixture.destroy();
    });

    it('waits for a search that opens in the moment in which the menu closes', async () => {
      const { el, fixture, settle } = await open();
      press('Escape');
      await settle();
      const palette = document.createElement('div');
      document.body.append(palette);
      (document.activeElement as HTMLElement).click();
      const layer = TestBed.inject(OverlayService).open(palette);
      await settle();
      expect([dialog(el), el.querySelector('.count')]).toEqual([null, null]);
      layer.release();
      await settle();
      expect(el.querySelector('.count')).not.toBeNull();
      palette.remove();
      fixture.destroy();
    });

    it('is open for whoever comes back to a tab that was loading in the back', async () => {
      vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
      const { el, fixture } = await open();
      expect(dialog(el)).not.toBeNull();
      fixture.destroy();
    });

    it('closes when the picture does not come back, and the focus stays on the page', async () => {
      const { el, fixture, settle } = await open();
      press('Escape');
      await settle();
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      views[0]!.options.lost(true);
      vi.advanceTimersByTime(5000);
      vi.useRealTimers();
      await settle();
      expect(dialog(el)).toBeNull();
      expect(document.activeElement).toBe(el.querySelector('h1'));
      expect(TestBed.inject(OverlayService).anyOpen()).toBe(false);
      fixture.destroy();
    });
  });

  it('begins a new fight of a demo after a short countdown when one is over', async () => {
    const { el, fixture, settle } = await open({ zone: '0' });
    frame(0);
    const first = views[0]!.world!;
    first.h[H.hp] = 0;
    frame(50);
    await settle();
    expect(el.querySelector('.count')).not.toBeNull();
    expect(views[0]!.calls.filter((call) => call === 'room')).toHaveLength(2);
    expect(el.querySelector('[role="meter"]')!.getAttribute('aria-valuenow')).toBe(
      String(first.h[H.maxHp]),
    );
    fixture.destroy();
  });

  describe('a run', () => {
    type Page = Awaited<ReturnType<typeof open>>;
    const text = (el: Element) => el.textContent.replace(/\s+/g, ' ');
    const later = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const loads = (view = views[0]!) => view.calls.filter((call) => call.startsWith('load'));
    let now = 0;

    /** Ends the fight and lets the moment after it pass. */
    async function finish({ settle }: Page, { how = 1, hp = 60 } = {}): Promise<void> {
      const world = views.at(-1)!.world!;
      world.h[H.outcome] = how;
      world.h[H.hp] = how === 1 ? hp : 0;
      // The world stays the same until the cards come.
      for (let n = 0; n < 40; n++) frame((now += 50));
      await settle();
    }

    /** Clicks what can be clicked now, after the quiet moment. */
    async function choose({ el, settle }: Page, selector: string): Promise<void> {
      await later(SETTLE_MS + 50);
      await settle();
      el.querySelector<HTMLElement>(selector)!.click();
      await settle();
    }

    /** Through the cards without looking at them, into the next fight. */
    async function onward(page: Page): Promise<void> {
      const rift = page.fixture.componentInstance as unknown as {
        run: () => RiftRun;
        nextRoom: () => void;
        pause: Pause;
      };
      walkTo(rift.run(), 'room');
      rift.nextRoom();
      await page.settle();
      // Nobody waits for the countdown here.
      rift.pause.clear();
    }

    it('goes from the fight to the cards, through a door and into the next fight', async () => {
      const page = await open({ seed: 'a' });
      const { el, fixture } = page;
      expect(text(el.querySelector('pv-rift-hud')!)).toContain('Room 1 of 5');
      const world = views[0]!.world!;
      world.h[H.outcome] = 1;
      world.h[H.hp] = 60;
      frame((now += 50));
      frame((now += 50));
      await page.settle();
      // The check mark can still be seen.
      expect(el.querySelector('pv-rift-cards')).toBeNull();
      await finish(page);
      expect(el.querySelector('pv-rift-controls')).toBeNull();
      expect(document.activeElement).toBe(el.querySelector('pv-rift-offer h2'));
      await choose(page, 'pv-rift-offer .card');
      expect(document.activeElement).toBe(el.querySelector('pv-rift-fork h2'));
      await choose(page, 'pv-rift-fork .card');
      expect(el.querySelector('pv-rift-cards')).toBeNull();
      expect(el.querySelector('.count')).not.toBeNull();
      // Painted before the clock runs, or the countdown would show the old room.
      expect(views[0]!.world!.room.room).toBe(1);
      expect(views[0]!.world!.h[H.hp]).toBe(60);
      expect(loads()).toEqual(['load 0 8']);
      expect(document.activeElement).toBe(el.querySelector('h1'));
      expect(text(el)).toContain('Blossom Meadow, room 2 of 5');
      fixture.destroy();
    });

    it('fetches the next zone while you still look at the cards', async () => {
      const page = await open({ seed: 'a' });
      for (let n = 0; n < 9 && views[0]!.world!.room.room < 4; n++) {
        await finish(page);
        await onward(page);
      }
      expect(loads()).toHaveLength(1);
      await finish(page);
      expect(page.el.querySelector('pv-rift-offer')).not.toBeNull();
      expect(loads()).toHaveLength(2);
      expect(loads()[1]).toMatch(/^load 1 /);
      await onward(page);
      expect(loads()).toHaveLength(2);
      expect(views[0]!.world!.room).toMatchObject({ room: 5, zone: 1 });
      page.fixture.destroy();
    });

    it('keeps the run when the next zone does not come', async () => {
      const page = await open({ seed: 'a' });
      for (let n = 0; n < 9 && views[0]!.world!.room.room < 4; n++) {
        await finish(page);
        await onward(page);
      }
      views[0]!.failLoad = true;
      await finish(page);
      // Nobody needs to know before the picture is needed.
      expect(page.el.querySelector('pv-rift-offer')).not.toBeNull();
      await onward(page);
      expect(text(page.el.querySelector('.state')!)).toContain('Your run is still there.');
      page.el.querySelector<HTMLButtonElement>('pv-state button')!.click();
      await page.settle();
      expect(views[1]!.world!.room.room).toBe(5);
      page.fixture.destroy();
    });

    it('asks again for cards that did not come, and keeps the run', async () => {
      const asked: string[] = [];
      let works = false;
      TestBed.overrideProvider(LOAD_CARDS, {
        useValue: (part: string) => {
          asked.push(part);
          return works ? Promise.resolve() : Promise.reject(new Error('offline'));
        },
      });
      const page = await open({ seed: 'a' });
      // Once ahead of time, and nobody notices that it failed.
      expect(asked).toEqual(['cards']);
      expect(page.el.querySelector('pv-state')).toBeNull();
      await finish(page);
      expect(text(page.el.querySelector('.state')!)).toContain('Your run is still there.');
      works = true;
      page.el.querySelector<HTMLButtonElement>('pv-state button')!.click();
      await page.settle();
      expect(text(page.el.querySelector('pv-rift-line')!)).toContain('10 Sparks');
      page.fixture.destroy();
    });

    it('loads the page anew by itself when the run is saved', async () => {
      const reload = vi.fn();
      TestBed.overrideProvider(PAGE_RELOAD, { useValue: reload });
      TestBed.overrideProvider(LOAD_CARDS, {
        useValue: () => Promise.reject(new Error('replaced')),
      });
      const page = await open();
      await finish(page);
      expect(reload).not.toHaveBeenCalled();
      page.el.querySelector<HTMLButtonElement>('pv-state button')!.click();
      await page.settle();
      expect(reload).toHaveBeenCalledOnce();
      page.fixture.destroy();
    });

    it('leaves it to you to load the page anew when that would lose the run', async () => {
      const reload = vi.fn();
      let works = false;
      TestBed.overrideProvider(PAGE_RELOAD, { useValue: reload });
      TestBed.overrideProvider(LOAD_CARDS, {
        useValue: () => (works ? Promise.resolve() : Promise.reject(new Error('replaced'))),
      });
      const page = await open({ seed: 'a' });
      const buttons = () => [...page.el.querySelectorAll<HTMLButtonElement>('.note button')];
      const said = () => text(page.el.querySelector('.state')!);
      await finish(page);
      expect(buttons()).toHaveLength(1);
      for (let n = 0; n < 3; n++) {
        buttons()[0]!.click();
        await page.settle();
        expect(said()).toContain('so you may lose it.');
        expect(buttons().map((one) => text(one).trim())).toEqual([
          'Try again',
          'Load the page anew',
        ]);
      }
      expect(reload).not.toHaveBeenCalled();
      buttons()[1]!.click();
      await page.settle();
      expect(reload).toHaveBeenCalledOnce();
      // Whoever tries once more instead still has everything.
      works = true;
      buttons()[0]!.click();
      await page.settle();
      expect(text(page.el.querySelector('pv-rift-line')!)).toContain('10 Sparks');
      page.fixture.destroy();
    });

    it('counts down only once the new room can be seen', async () => {
      const page = await open({ seed: 'a' });
      const { el, settle } = page;
      const tick = () => {
        frame((now += 50));
        frame((now += 50));
        return views.at(-1)!.world!.h[H.tick];
      };
      await finish(page);
      await choose(page, 'pv-rift-offer .card');
      views[0]!.options.lost(true);
      await choose(page, 'pv-rift-fork .card');
      expect(el.querySelector('.banner')).not.toBeNull();
      await countdown(settle);
      expect([el.querySelector('.count'), tick()]).toEqual([null, 0]);
      // Back in time: the whole countdown is still to come.
      views[0]!.options.lost(false);
      await settle();
      expect(el.querySelector('.count .number')!.textContent).toBe('3');
      expect(tick()).toBe(0);
      // And gone again, this time for good: it comes with the new picture.
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      views[0]!.options.lost(true);
      vi.advanceTimersByTime(5000);
      vi.useRealTimers();
      await settle();
      expect(text(el.querySelector('.state')!)).toContain('The picture is gone');
      el.querySelector<HTMLButtonElement>('pv-state button')!.click();
      await settle();
      expect(el.querySelector('.count .number')!.textContent).toBe('3');
      expect(tick()).toBe(0);
      await countdown(settle);
      expect(tick()).toBeGreaterThan(0);
      page.fixture.destroy();
    });

    it('calls out the boss, but not over the message about a lost picture', async () => {
      const page = await open({ seed: 'a' });
      const { el, settle } = page;
      await finish(page);
      const { run } = page.fixture.componentInstance as unknown as { run: () => RiftRun };
      walkTo(run(), 'room');
      while (run().state().room < 4) {
        run().act(CLEARED);
        walkTo(run(), 'room');
      }
      await onward(page);
      const world = views[0]!.world!;
      const call = () => el.querySelector('pv-rift-boss-call .title')?.textContent;
      expect([world.room.boss, call()]).toEqual(['snorlax', 'Snorlax']);
      views[0]!.options.lost(true);
      await settle();
      expect(el.querySelector('.banner')).not.toBeNull();
      expect(call()).toBeUndefined();
      views[0]!.options.lost(false);
      await settle();
      expect([el.querySelector('.banner'), call()]).toEqual([null, 'Snorlax']);

      // The menu lies over the words. They stay in the page, or they would be read out once more.
      el.querySelector<HTMLElement>('.pause')!.click();
      await settle();
      const layer = el.querySelector('pv-rift-pause .layer')!;
      expect([getComputedStyle(layer).zIndex, call()]).toEqual(['1', 'Snorlax']);
      el.querySelector<HTMLElement>('pv-rift-pause .btn-primary')!.click();
      await settle();
      expect([el.querySelector('pv-rift-pause'), call()]).toEqual([null, 'Snorlax']);
      await countdown(settle);

      // Into its second phase, and until it attacks: the large words go, the small line stays.
      const play = (until: () => boolean) => {
        for (let n = 0; n < 400 && !until(); n++) {
          world.h[H.hp] = world.h[H.maxHp]!;
          frame((now += 50));
        }
        return settle();
      };
      await play(() => world.foe.phase[0] === 1);
      world.foe.hp[0] = world.foe.maxHp[0]! / 2;
      await play(() => world.foe.phase[0] === 2);
      const hint = () => el.querySelector('.boss-hint')?.textContent;
      expect([call(), hint()]).toEqual(['Phase 2', 'Now it jumps twice in a row!']);
      await play(() => world.foe.state[0] === FOE_STATE.warning);
      expect([call(), hint()]).toEqual([undefined, 'Now it jumps twice in a row!']);
      page.fixture.destroy();
    });

    it('does not mind a picture that is lost while you choose', async () => {
      const page = await open({ seed: 'a' });
      await finish(page);
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      views[0]!.options.lost(true);
      vi.advanceTimersByTime(5000);
      vi.useRealTimers();
      await page.settle();
      expect(page.el.querySelector('pv-rift-offer')).not.toBeNull();
      await onward(page);
      expect(views[1]!.calls).toEqual(['mount', 'load 0 8', 'room']);
      expect(page.el.querySelector('.banner')).toBeNull();
      page.fixture.destroy();
    });

    it('opens the menu over the cards and goes back to them without a countdown', async () => {
      const page = await open({ seed: 'a' });
      const { el, settle } = page;
      await finish(page);
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
      await settle();
      const dialog = el.querySelector('[role="dialog"]')!;
      expect(text(dialog)).toContain('Leave');
      dialog.querySelector('button')!.click();
      await settle();
      expect(el.querySelector('[role="dialog"]')).toBeNull();
      expect(el.querySelector('.count')).toBeNull();
      expect(el.querySelector('pv-rift-offer')).not.toBeNull();
      page.fixture.destroy();
    });

    it('ends when you go down, and begins anew in the same picture', async () => {
      const page = await open({ seed: 'a' });
      await finish(page, { how: 2 });
      expect(text(page.el.querySelector('pv-rift-end')!)).toContain('The run is over');
      const first = views[0]!.world;
      await choose(page, 'pv-rift-end button');
      expect(views).toHaveLength(1);
      expect(views[0]!.world).not.toBe(first);
      expect(views[0]!.world!.h[H.hp]).toBe(first!.h[H.maxHp]);
      expect(views[0]!.world!.room).toEqual(first!.room);
      page.fixture.destroy();
    });

    it('is another one each time, unless the address names a seed', async () => {
      const seedOf = ({ fixture }: Page) =>
        (fixture.componentInstance as unknown as { run: () => RiftRun }).run().seed;
      const seeds: string[] = [];
      for (const inputs of [{}, {}, { seed: 'a' }] as Record<string, string>[]) {
        localStorage.clear();
        const page = await open(inputs);
        seeds.push(seedOf(page));
        page.fixture.destroy();
      }
      expect(new Set(seeds).size).toBe(3);
      expect(seeds[2]).toBe('a');
    });
  });

  it('measures a full crowd only when asked', async () => {
    const plain = await open();
    expect(window.riftStats).toBeUndefined();
    plain.fixture.destroy();
    const { fixture } = await open({ probe: '1' });
    // What moves the crowd comes in a chunk of its own.
    await vi.waitFor(() => expect(views[1]!.calls).toContain('room'));
    for (let t = 0; t < 200; t++) frame(t * 17);
    const { foe, area } = views[1]!.world!;
    expect(foe.kind.filter(Boolean).length).toBe(80);
    expect(area.shape.filter(Boolean).length).toBeGreaterThan(AREA_CAP / 2);
    expect(window.riftStats!.report().frames).toBe(200);
    fixture.destroy();
    expect(window.riftStats).toBeUndefined();
  });

  it('explains missing WebGL and shows the way to the other games', async () => {
    supported = false;
    const { el, fixture } = await open();
    expect(views).toEqual([]);
    expect(el.querySelector('pv-state')!.textContent).toContain('cannot show Rift Hunter');
    expect(el.querySelector<HTMLAnchorElement>('a.to-play')!.getAttribute('href')).toBe('/play');
    expect(el.querySelector('.leave')).toBeNull();
    fixture.destroy();
  });

  it('can be tried again after a failure and keeps the focus on the page', async () => {
    failures = 1;
    const { el, fixture, settle } = await open({ zone: '0' });
    expect(views[0]!.calls).toEqual(['mount', 'destroy']);
    expect(el.querySelector('.state')!.getAttribute('role')).toBe('alert');
    el.querySelector<HTMLButtonElement>('pv-state button')!.click();
    expect(document.activeElement).toBe(el.querySelector('h1'));
    await settle();
    expect(views[1]!.calls).toContain('room');
    expect(el.querySelector('pv-state')).toBeNull();
    fixture.destroy();
  });

  it('never loses the focus when loading fails', async () => {
    const other = document.createElement('button');
    document.body.append(other);
    const failWith = async (focus: (link: HTMLElement) => void) => {
      let go = () => {};
      door = new Promise((resolve) => (go = resolve));
      failures = 1;
      const { el, fixture, settle } = await open({ zone: '0' });
      const link = el.querySelector<HTMLElement>('.leave')!;
      focus(link);
      go();
      await settle();
      expect(el.querySelector('.state')!.getAttribute('role')).toBe('alert');
      expect(link.isConnected).toBe(false);
      const { activeElement } = document;
      const heading = el.querySelector('h1');
      fixture.destroy();
      return activeElement === heading ? 'heading' : activeElement;
    };
    expect(await failWith((link) => link.focus())).toBe('heading');
    expect(await failWith(() => (document.activeElement as HTMLElement).blur())).toBe('heading');
    // Something else on the page keeps it, for example the search of the app.
    expect(await failWith(() => other.focus())).toBe(other);
    other.remove();
  });

  it('says that it stands still, for a lost picture and a window in the back', async () => {
    const { el, fixture, settle } = await open();
    frame(0);
    views[0]!.options.lost(true);
    await settle();
    expect(el.querySelector('.banner')!.textContent).toContain('will be right back');
    const world = views[0]!.world!;
    const before = world.h[H.tick];
    frame(100);
    frame(200);
    expect(world.h[H.tick]).toBe(before);
    views[0]!.options.lost(false);
    await settle();
    expect(el.querySelector('.banner')).toBeNull();
    // You could see nothing for a while, so you get the time to find yourself again.
    expect(el.querySelector('.count .number')!.textContent).toBe('3');
    frame(300);
    frame(350);
    expect(world.h[H.tick]).toBe(before);
    await countdown(settle);
    frame(400);
    frame(450);
    expect(world.h[H.tick]).toBe(before! + 3);
    window.dispatchEvent(new Event('blur'));
    await settle();
    expect(el.querySelector('[role="dialog"]')!.textContent).toContain('Paused');
    fixture.destroy();
  });

  it('offers a new picture when the old one does not come back, and the room goes on', async () => {
    const { el, fixture, settle } = await open();
    frame(0);
    frame(50);
    const world = views[0]!.world!;
    el.querySelector<HTMLElement>('.pause')!.focus();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    views[0]!.options.lost(true);
    vi.advanceTimersByTime(4900);
    expect(views[0]!.calls).not.toContain('destroy');
    vi.advanceTimersByTime(100);
    vi.useRealTimers();
    await settle();
    expect(views[0]!.calls.at(-1)).toBe('destroy');
    expect(el.querySelector('.state')!.textContent).toContain('The picture is gone');
    expect(document.activeElement).toBe(el.querySelector('h1'));
    // Nothing happens to the room while nobody can see it.
    frame(100);
    frame(200);
    expect(world.h[H.tick]).toBe(3);
    el.querySelector<HTMLButtonElement>('pv-state button')!.click();
    await settle();
    expect(views[1]!.calls).toEqual(['mount', 'load 0 8', 'room']);
    expect(el.querySelector('.banner')).toBeNull();
    // Foes and warnings are where they were, but your eyes are not.
    expect(el.querySelector('.count')).not.toBeNull();
    frame(300);
    frame(350);
    expect(world.h[H.tick]).toBe(3);
    await countdown(settle);
    frame(400);
    frame(450);
    expect(views[1]!.world).toBe(world);
    expect(world.h[H.tick]).toBe(6);
    fixture.destroy();
  });

  it('stays open when the picture comes back in time', async () => {
    const { el, fixture, settle } = await open();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    views[0]!.options.lost(true);
    vi.advanceTimersByTime(4000);
    views[0]!.options.lost(false);
    vi.advanceTimersByTime(20_000);
    vi.useRealTimers();
    await settle();
    expect(views[0]!.calls).not.toContain('destroy');
    expect(el.querySelector('pv-state')).toBeNull();
    fixture.destroy();
  });

  it('starts nothing when it is left while loading', async () => {
    const fixture = TestBed.createComponent(RiftComponent);
    fixture.detectChanges();
    fixture.destroy();
    await new Promise((resolve) => setTimeout(resolve));
    expect(views.flatMap((view) => view.calls)).not.toContain('room');
    frame(0);
    expect(views.every((view) => view.world === null)).toBe(true);
  });

  it('gives the page back when it is left', async () => {
    const bar = document.createElement('header');
    bar.className = 'topbar';
    document.body.append(bar);
    const { fixture } = await open();
    expect(bar.hasAttribute('inert')).toBe(true);
    fixture.destroy();
    expect(bar.hasAttribute('inert')).toBe(false);
    expect(views[0]!.calls.at(-1)).toBe('destroy');
    bar.remove();
  });
});
