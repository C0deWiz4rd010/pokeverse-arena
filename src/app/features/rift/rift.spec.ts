import type { Mock } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SfxService } from '../../core/audio/sfx.service';
import { OverlayService } from '../../core/ui/modal/overlay.service';
import { PAGE_RELOAD } from '../../core/update/page-reload';
import { TILE } from '../../game/rift/fixed';
import { EV } from '../../game/rift/events';
import { AREA_CAP, EVENT_SIZE, H, type World } from '../../game/rift/world';
import { COUNT_FROM, COUNT_MS } from './controls/pause';
import { LOAD_CARDS } from './offer/load-cards';
import { RIFT_VIEWS, type RiftView, type RiftViewOptions } from './render/rift-view';
import { RiftComponent } from './rift';

/** A picture that shows nothing and tells what it was asked for. */
class SilentView implements RiftView {
  readonly calls: string[] = [];
  /** Codes of all events it was told. */
  readonly events: number[] = [];
  world: World | null = null;
  fail = false;
  /** Mounting waits for this. */
  door: Promise<void> = Promise.resolve();
  constructor(readonly options: RiftViewOptions) {}
  async mount(): Promise<void> {
    this.calls.push('mount');
    await this.door;
    if (this.fail) throw new Error('no');
  }
  load(zone: number, species: readonly number[]): Promise<void> {
    this.calls.push(`load ${zone} ${species.length}`);
    return Promise.resolve();
  }
  setRoom(): void {
    this.calls.push('room');
  }
  ticked(w: World): void {
    for (let n = 0; n < w.evN; n++) this.events.push(w.ev[n * EVENT_SIZE]!);
  }
  draw(w: World): void {
    this.world = w;
  }
  resize(): void {
    this.calls.push('resize');
  }
  destroy(): void {
    this.calls.push('destroy');
  }
}

describe('RiftComponent', () => {
  let views: SilentView[];
  let supported: boolean;
  let failures: number;
  let door: Promise<void>;
  /** Waiting for the next frame, as in a browser; Angular asks for frames too. */
  let waiting: Map<number, FrameRequestCallback>;
  let asked: number;

  beforeEach(() => {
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

  async function open(inputs: Record<string, string> = {}) {
    const fixture = TestBed.createComponent(RiftComponent);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    const el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    const settle = async () => {
      for (let n = 0; n < 5; n++) await fixture.whenStable();
    };
    await settle();
    return { fixture, el, settle };
  }

  it('loads the picture, then runs the room', async () => {
    const { el, fixture } = await open();
    const [view] = views;
    expect(view!.calls).toEqual(['mount', 'load 0 7', 'room']);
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
    expect(views.map((view) => view.calls[1])).toEqual(['load 2 8', 'load 0 7']);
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
    expect(views[1]!.calls).toEqual(['mount', 'load 1 8', 'room']);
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
      expect(views[0]!.world).toBeNull();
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

  it('begins a new fight after a short countdown when one is over', async () => {
    const { el, fixture, settle } = await open();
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
    const { el, fixture, settle } = await open();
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
      const { el, fixture, settle } = await open();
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
    frame(300);
    frame(350);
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
    expect(views[1]!.calls).toEqual(['mount', 'load 0 7', 'room']);
    expect(el.querySelector('.banner')).toBeNull();
    frame(300);
    frame(350);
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
