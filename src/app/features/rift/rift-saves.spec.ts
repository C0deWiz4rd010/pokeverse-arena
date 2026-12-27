/** The page and the saved run: leaving, loading anew, ending, and other tabs. */
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { appStore } from '../../core/storage/envelope-store';
import { asRiftMeta } from '../../game/rift/meta';
import type { RiftState } from '../../game/rift/types';
import { H } from '../../game/rift/world';
import { startSession } from '../../game/run/session';
import type { Pause } from './controls/pause';
import { RIFT_VIEWS, type RiftViewOptions } from './render/rift-view';
import { RiftComponent } from './rift';
import { startRun, type RiftRun } from './run/rift-run';
import { CLEARED, walkTo } from './run/walk.testing';
import { SilentView } from './silent-view.testing';

const WAIT = { timeout: 8000, interval: 20 };
const RUN = 'pv:modes:rift:run';
const META = 'pv:modes:rift:meta';

const LAST_ROOM = 14;

interface Insides {
  readonly pause: Pause;
  readonly run: () => RiftRun | null;
  readonly nextRoom: () => void;
}

describe('The saved run of Rift Hunter', () => {
  let views: SilentView[];
  let frames: FrameRequestCallback[];
  let fixture: ComponentFixture<RiftComponent>;
  let el: HTMLElement;
  let page: Insides;
  let now = 0;

  beforeEach(() => {
    localStorage.clear();
    views = [];
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run));
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: RIFT_VIEWS,
          useValue: {
            supported: () => true,
            create: (options: RiftViewOptions) => {
              const view = new SilentView(options);
              views.push(view);
              return view;
            },
          },
        },
      ],
    });
  });
  afterEach(() => {
    fixture.destroy();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  const read = <T>(key: string): T | null => {
    const text = localStorage.getItem(key);
    return text === null ? null : (JSON.parse(text) as { data: T }).data;
  };
  const slot = () => read<{ seed: string; state: RiftState }>(RUN);
  const kept = () => asRiftMeta(read(META))!;
  const text = (selector = '.rift') =>
    el.querySelector(selector)?.textContent.replace(/\s+/g, ' ').trim() ?? '';
  const button = (name: string) =>
    [...el.querySelectorAll('button')].find((one) => one.textContent.trim() === name)!;

  /** Opens the page like a reload: what was there before is gone without a goodbye. */
  async function load(inputs: Record<string, string> = {}): Promise<void> {
    fixture = TestBed.createComponent(RiftComponent);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    el = fixture.nativeElement as HTMLElement;
    page = fixture.componentInstance as unknown as Insides;
    document.body.append(el);
    await see('pv-rift-start, pv-rift-end');
  }
  /** A reload never destroys the page, so the saves have to be as they were. */
  async function reload(): Promise<void> {
    const before = { ...localStorage };
    fixture.destroy();
    localStorage.clear();
    for (const [key, value] of Object.entries(before)) localStorage.setItem(key, value);
    await load();
  }
  const see = (selector: string) =>
    vi.waitFor(async () => {
      await fixture.whenStable();
      expect(el.querySelector(selector)).not.toBeNull();
    }, WAIT);
  /** Presses a button as soon as it may be pressed. */
  async function press(name: string): Promise<void> {
    await vi.waitFor(() => {
      expect(button(name)?.getAttribute('aria-disabled') ?? null).toBeNull();
      expect(button(name)).toBeDefined();
    }, WAIT);
    button(name).click();
    await fixture.whenStable();
  }
  async function start(): Promise<void> {
    await press('Start the run');
    await see('pv-rift-hud');
    page.pause.clear();
  }
  /** The fight is over in this tick, and nobody has seen it yet. */
  function decide(how: 1 | 2): void {
    const { h } = views.at(-1)!.world!;
    // The first frame only sets the clock.
    play(2);
    h[H.outcome] = how;
    if (how === 2) h[H.hp] = 0;
    play(1);
  }
  function play(times: number): void {
    for (let n = 0; n < times; n++) for (const run of frames.splice(0)) run((now += 50));
  }
  /** In the last room of a run that was saved there. */
  async function atTheLastBoss(): Promise<void> {
    const run = walkTo(startRun('a'), 'room');
    while (run.state().room < LAST_ROOM) {
      run.act(CLEARED);
      walkTo(run, 'room');
    }
    const session = startSession('rift', 'a', run.state);
    localStorage.setItem(RUN, JSON.stringify({ v: 1, data: session }));
    await load();
    await press('Continue');
    await see('pv-rift-hud');
    page.pause.clear();
  }
  /** Ends the fight and waits for what follows. */
  async function finish(how: 1 | 2, next: string): Promise<void> {
    page.pause.clear();
    const { h } = views.at(-1)!.world!;
    h[H.outcome] = how;
    if (how === 2) h[H.hp] = 0;
    play(40);
    await see(next);
  }

  it('begins the same room anew after each reload, and says so before', async () => {
    await load();
    await start();
    const { room: before } = views[0]!.world!;
    const { seed } = slot()!;
    for (const time of [1, 2]) {
      await reload();
      expect(text('h2')).toBe('Your open run');
      expect(text('pv-rift-start')).toContain('You begin this room anew');
      await press('Continue');
      await see('pv-rift-hud');
      const { room, h } = views.at(-1)!.world!;
      expect(room).toEqual(before);
      expect(h[H.hp]).toBe(h[H.maxHp]);
      expect(slot()).toMatchObject({ seed, state: { restarts: time, roomRestarts: time } });
    }
  });

  it.each(['offer', 'fork', 'shop', 'rest', 'riddle'] as const)(
    'comes back to the same page after a reload: %s',
    async (phase) => {
      const { state } = walkTo(startRun('a'), phase);
      const session = startSession('rift', 'a', state);
      const before = JSON.stringify({ v: 1, data: session });
      localStorage.setItem(RUN, before);
      await load();
      const seen: string[] = [];
      for (let n = 0; n < 3; n++) {
        if (n > 0) await reload();
        await press('Continue');
        await see(`pv-rift-${phase}`);
        seen.push(text(`pv-rift-${phase}`));
        expect(localStorage.getItem(RUN)).toBe(before);
      }
      expect(seen).toEqual([seen[0], seen[0], seen[0]]);
      // The picture of the next room comes meanwhile.
      expect(views.at(-1)!.calls.some((call) => call.startsWith('load'))).toBe(true);
    },
  );

  it('comes back to the result until you have read it', async () => {
    await load();
    await start();
    await finish(2, 'pv-rift-end');
    const before = text('dl');
    for (let n = 0; n < 2; n++) {
      await reload();
      expect(text('dl')).toBe(before);
      expect(kept().runs).toBe(1);
    }
    await press('Another Pokémon');
    await see('.heroes');
    expect(slot()).toBeNull();
    await reload();
    expect(el.querySelector('.heroes')).not.toBeNull();
  });

  it('puts the result away when you leave the page', async () => {
    await load();
    await start();
    await finish(2, 'pv-rift-end');
    fixture.destroy();
    await vi.waitFor(() => expect(slot()).toBeNull(), WAIT);
    expect(kept().runs).toBe(1);
    await load();
    expect(el.querySelector('.heroes')).not.toBeNull();
  });

  it('plays again with the same Pokémon in the same picture', async () => {
    await load({ hero: '7' });
    await start();
    const { seed } = slot()!;
    await finish(2, 'pv-rift-end');
    await press('Play again');
    await see('pv-rift-hud');
    expect(slot()).toMatchObject({ state: { species: 7, room: 0, phase: 'room' } });
    expect(slot()!.seed).not.toBe(seed);
    expect(views).toHaveLength(1);
  });

  describe('keeps what was decided in the moment before the page goes on', () => {
    const goesOn: [string, () => void | Promise<void>][] = [
      ['the pause menu', () => page.pause.open()],
      [
        'a phone call',
        () => {
          vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
          document.dispatchEvent(new Event('visibilitychange'));
          vi.restoreAllMocks();
        },
      ],
      ['a reload', () => reload()],
    ];

    it.each(goesOn)('the last boss, whatever comes: %s', async (_, happens) => {
      await atTheLastBoss();
      decide(1);
      await happens();
      await vi.waitFor(() => expect(kept()).toMatchObject({ runs: 1, wins: 1 }), WAIT);
      expect(slot()!.state).toMatchObject({ phase: 'end', won: true });
      if (el.querySelector('[role="dialog"]')) {
        // Nothing is left that could be ended, or begun anew.
        expect(button('End the run')).toBeUndefined();
        expect(text('[role="dialog"]')).not.toContain('anew');
        await press('Continue');
        page.pause.clear();
        play(40);
      }
      await see('pv-rift-end');
      expect(text('#rift-end')).toBe('You made it!');
      expect(kept().wins).toBe(1);
    });

    it('any other room, also when the run is ended right then', async () => {
      await load();
      await start();
      decide(1);
      const { shards, kills } = slot()!.state;
      expect([slot()!.state.phase, shards > 0]).toEqual(['offer', true]);
      page.pause.open();
      await see('[role="dialog"]');
      expect(text('[role="dialog"]')).toContain('If you leave, your run is still there.');
      expect(text('[role="dialog"]')).not.toContain('anew');
      await press('End the run');
      await press('End the run');
      await see('pv-rift-end');
      expect(slot()!.state).toMatchObject({ phase: 'end', shards, kills });
      expect(kept()).toMatchObject({ runs: 1, shards });
    });

    it('a defeat, which no reload takes back', async () => {
      await load();
      await start();
      decide(2);
      await reload();
      expect(text('#rift-how')).toBe('Your Pokémon is worn out and needs a rest.');
    });

    it('and the next room is a new one when the picture was lost in it', async () => {
      await load();
      await start();
      decide(1);
      const old = views[0]!.world;
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      views[0]!.options.lost(true);
      vi.advanceTimersByTime(5000);
      vi.useRealTimers();
      await see('pv-state');
      await press('Try again');
      await see('pv-rift-offer');
      walkTo(page.run()!, 'room');
      page.nextRoom();
      await see('pv-rift-hud');
      expect(views.at(-1)!.world).not.toBe(old);
      expect(views.at(-1)!.world!.room.room).toBe(page.run()!.state().room);
    });
  });

  it('counts the time and the foes of the room in which you end it', async () => {
    await load();
    await start();
    play(2);
    const { h } = views[0]!.world!;
    h[H.tick] = 720;
    h[H.kills] = 9;
    page.pause.open();
    await see('[role="dialog"]');
    await press('End the run');
    await press('End the run');
    await see('pv-rift-end');
    expect(text('dl')).toContain('Time in the rooms0:12');
    expect(text('dl')).toContain('Foes defeated9');
    expect(text('[aria-live]')).toBe('Room 1 of 15 reached, 9 foes defeated.');
  });

  it.each(['fight', 'cards', 'doors'])('can be ended out of the menu, in the %s', async (where) => {
    await load();
    await start();
    if (where === 'fight') page.pause.open();
    else {
      await finish(1, 'pv-rift-offer');
      if (where === 'doors') {
        await vi.waitFor(() => {
          el.querySelector<HTMLElement>('pv-rift-offer .card')?.click();
          expect(page.run()!.state().phase).toBe('fork');
        }, WAIT);
        await see('pv-rift-fork');
      }
      const init = { key: 'Escape', bubbles: true, cancelable: true };
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', init));
    }
    await see('[role="dialog"]');
    await press('End the run');
    expect(text('[role="dialog"] h2')).toBe('End this run?');
    await press('End the run');
    await see('pv-rift-end');
    expect(text('#rift-how')).toBe('You have ended it yourself.');
    expect(el.querySelector('[role="dialog"]')).toBeNull();
    const { shards } = slot()!.state;
    expect(kept()).toMatchObject({ runs: 1, shards });
    expect(shards > 0).toBe(where !== 'fight');
    // The same as in the result, whether this room was done or not.
    expect(text('dl')).toContain('Room reached1 of 15');
    expect(text('[aria-live]')).toContain('Room 1 of 15 reached');
  });

  it('ends the open run only when the new one starts', async () => {
    await load();
    await start();
    const { seed } = slot()!;
    await reload();
    await press('New run');
    await press('New run');
    expect(slot()!.seed).toBe(seed);
    await start();
    expect(slot()!.seed).not.toBe(seed);
    expect(kept()).toMatchObject({ runs: 1, settled: [seed] });
  });

  it('stops when another tab has gone on, and offers what is there now', async () => {
    await load();
    await start();
    const own = fixture;
    const mine = el;
    await load();
    await press('Continue');
    await see('pv-rift-hud');
    page.run()!.act(CLEARED);
    const theirs = slot();
    const other = fixture;
    [fixture, el] = [own, mine];
    appStore.handleStorageEvent({ key: RUN });
    await see('pv-rift-start');
    expect(text('.trouble')).toContain('Something has changed, for example in another tab.');
    expect(text('h2')).toBe('Your open run');
    expect(slot()).toEqual(theirs);
    other.destroy();
  });

  it('offers a run without saving when the browser refuses', async () => {
    const write = Storage.prototype.setItem.bind(localStorage);
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (key === RUN || key === META) throw new DOMException('full', 'QuotaExceededError');
      write(key, value);
    });
    await load();
    await press('Start the run');
    await see('.trouble');
    await press('Play without saving');
    await see('pv-rift-hud');
    await finish(2, 'pv-rift-end');
    expect(text('.note')).toContain('This run was not saved');
    spy.mockRestore();
    expect([slot(), read(META)]).toEqual([null, null]);
  });

  it('does not touch the saved run when the address names another one', async () => {
    await load();
    await start();
    const before = localStorage.getItem(RUN);
    fixture.destroy();
    await load({ seed: 'a', hero: '35' });
    await start();
    expect(page.run()!.state().species).toBe(35);
    await finish(2, 'pv-rift-end');
    fixture.destroy();
    expect(localStorage.getItem(RUN)).toBe(before);
    expect(kept().runs).toBe(0);
  });
});
