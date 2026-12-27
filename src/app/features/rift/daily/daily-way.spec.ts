/** The Daily Run and the risk levels through the whole page: begin, come back, end, and what follows. */
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { dailyHero } from '../../../game/rift/daily';
import { EMPTY_RIFT_META, type RiftMeta } from '../../../game/rift/meta';
import type { RiftState } from '../../../game/rift/types';
import { LOAD_OPTIONS } from '../options/options-menu';
import { RIFT_VIEWS, type RiftViewOptions } from '../render/rift-view';
import { RiftComponent } from '../rift';
import type { RiftRun } from '../run/rift-run';
import { CLEARED, walkTo } from '../run/walk.testing';
import { SilentView } from '../silent-view.testing';

const WAIT = { timeout: 8000, interval: 20 };
const DAY = '2026-12-27';

interface Insides {
  readonly run: () => RiftRun;
  readonly pause: { clear(): void; open(): void };
  nextRoom(): void;
}

describe('The way through the Daily Run', () => {
  let fixture: ComponentFixture<RiftComponent>;
  let el: HTMLElement;
  let page: Insides;
  /** The pictures of all rooms fail, as without a network. */
  let isDark: boolean;
  /** Every picture waits for this. */
  let door: Promise<void>;
  let views: SilentView[];

  beforeEach(() => {
    isDark = false;
    door = Promise.resolve();
    views = [];
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${DAY}T12:00:00Z`) });
    vi.stubGlobal('requestAnimationFrame', () => 1);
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
              view.fail = isDark;
              view.door = door;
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
    vi.useRealTimers();
    localStorage.clear();
  });

  const slot = (name: string) =>
    (
      JSON.parse(localStorage.getItem(`pv:modes:rift:${name}`) ?? '{}') as {
        data?: { state: RiftState };
      }
    ).data?.state;
  const text = (selector: string) =>
    el.querySelector(selector)?.textContent.replace(/\s+/g, ' ').trim() ?? '';
  const see = (selector: string) =>
    vi.waitFor(async () => {
      await fixture.whenStable();
      expect(el.querySelector(selector), selector).not.toBeNull();
    }, WAIT);
  const gone = (selector: string) =>
    vi.waitFor(async () => {
      await fixture.whenStable();
      expect(el.querySelector(selector), selector).toBeNull();
    }, WAIT);
  async function press(inside: string, name: string): Promise<void> {
    const find = () =>
      [...el.querySelectorAll<HTMLElement>(`${inside} button`)].find((one) =>
        one.textContent.includes(name),
      );
    await vi.waitFor(() => {
      expect(find(), name).toBeDefined();
      expect(find()!.getAttribute('aria-disabled')).toBeNull();
    }, WAIT);
    find()!.focus();
    find()!.click();
    await fixture.whenStable();
  }
  async function load(change?: Partial<RiftMeta>): Promise<void> {
    if (change) {
      const data = { ...EMPTY_RIFT_META, runs: 1, last: 25, ...change };
      localStorage.setItem('pv:modes:rift:meta', JSON.stringify({ v: 1, data }));
    }
    fixture = TestBed.createComponent(RiftComponent);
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

  it('begins it beside an open free run, comes back to it, and gives up after three times', async () => {
    await load({});
    await press('pv-rift-start', 'Start the run');
    await see('pv-rift-hud');
    await reload();
    expect(text('pv-rift-start h2')).toBe('Your open run');
    const free = slot('run');
    await press('pv-rift-daily-card', 'Daily Run');
    await see('pv-rift-daily');
    await press('pv-rift-daily', 'Start the Daily Run');
    await see('pv-rift-hud');
    expect(el.querySelector('pv-rift-daily')).toBeNull();
    expect(page.run().state()).toMatchObject({ species: dailyHero(DAY), daily: true, risk: 1 });
    page.pause.open();
    await see('pv-rift-pause');
    expect(text('pv-rift-pause .kind')).toBe('Daily Run · Risk level 1');

    for (const [button, cost] of [
      ['Continue', 'now for free'],
      ['Continue', 'for the last time'],
      ['Show the result', 'the run is over now'],
    ] as const) {
      await reload();
      expect(text('pv-rift-daily-card')).toContain('You are in room 1 of 15');
      await press('pv-rift-daily-card', 'Daily Run');
      await see('pv-rift-daily .cost');
      expect(text('pv-rift-daily .cost')).toContain(cost);
      await press('pv-rift-daily', button);
      await see('pv-rift-hud, pv-rift-end');
    }
    expect(text('#rift-how')).toBe('You have begun one room anew too often.');
    await press('pv-rift-end', 'New run');
    await see('pv-rift-start');
    expect(text('pv-rift-daily-card')).toContain('0 of 15 rooms done');
    expect([slot('run'), slot('dayrun')]).toEqual([free, undefined]);
  });

  /** From the next visit on the picture takes its time, until what is returned here is called. */
  const holdPicture = () => {
    let isThere = () => undefined as void;
    door = new Promise((done) => (isThere = done));
    return isThere;
  };
  const isOff = async () => {
    await see('pv-rift-start .trouble');
    expect(text('.trouble')).toContain('Something has changed');
  };

  it.each(['begins', 'goes on'])(
    'and %s in a new picture when the start page has lost its own for good',
    async (how) => {
      await load({});
      if (how === 'goes on') {
        await press('pv-rift-daily-card', 'Daily Run');
        await press('pv-rift-daily', 'Start the Daily Run');
        await see('pv-rift-hud');
        await reload();
      }
      await vi.waitFor(() => expect(views.at(-1)?.calls).toContain('mount'), WAIT);
      const lost = views.at(-1)!;
      lost.options.lost(true);
      await vi.waitFor(() => expect(lost.calls).toContain('destroy'), WAIT);
      await press('pv-rift-daily-card', 'Daily Run');
      await press('pv-rift-daily', how === 'begins' ? 'Start the Daily Run' : 'Continue');
      await see('pv-rift-hud');
      expect(views.at(-1)).not.toBe(lost);
      expect(el.querySelector('.banner')).toBeNull();
      expect(el.querySelector('.count')).not.toBeNull();
    },
    20_000,
  );

  it('does not begin the next day when midnight passes and you come back while it loads', async () => {
    const isThere = holdPicture();
    await load({});
    await press('pv-rift-daily-card', 'Daily Run');
    await press('pv-rift-daily', 'Start the Daily Run');
    vi.setSystemTime(new Date('2026-12-28T12:00:00Z'));
    document.dispatchEvent(new Event('visibilitychange'));
    isThere();
    await isOff();
    expect([slot('dayrun'), localStorage.getItem('pv:modes:rift:daily')]).toEqual([
      undefined,
      null,
    ]);
  });

  it('does not charge more than it said when another tab goes on while it loads', async () => {
    await load({});
    await press('pv-rift-daily-card', 'Daily Run');
    await press('pv-rift-daily', 'Start the Daily Run');
    await see('pv-rift-hud');
    const isThere = holdPicture();
    await reload();
    await press('pv-rift-daily-card', 'Daily Run');
    await see('pv-rift-daily .cost');
    expect(text('pv-rift-daily .cost')).toContain('now for free');
    await press('pv-rift-daily', 'Continue');
    const other = { ...slot('dayrun')!, restarts: 1, roomRestarts: 1 };
    other.rev++;
    const saved = JSON.parse(localStorage.getItem('pv:modes:rift:dayrun')!) as {
      data: { state: RiftState };
    };
    saved.data.state = other;
    localStorage.setItem('pv:modes:rift:dayrun', JSON.stringify(saved));
    window.dispatchEvent(new StorageEvent('storage', { key: 'pv:modes:rift:dayrun' }));
    isThere();
    await isOff();
    expect(slot('dayrun')).toEqual(other);
    // Now it says what the next one costs.
    await press('pv-rift-daily-card', 'Daily Run');
    await see('pv-rift-daily .cost');
    expect(text('pv-rift-daily .cost')).toContain('for the last time');
  });

  it('uses up neither the day nor a restart while its room cannot be shown', async () => {
    isDark = true;
    await load({});
    for (let n = 0; n < 2; n++) {
      await press('pv-rift-daily-card', 'Daily Run');
      await press('pv-rift-daily', 'Start the Daily Run');
      await see('pv-rift-start .trouble');
      expect(text('.trouble')).toContain('The rift of your Daily Run did not open.');
      expect([slot('dayrun'), localStorage.getItem('pv:modes:rift:daily')]).toEqual([
        undefined,
        null,
      ]);
    }
    // The network is back, without a reload.
    isDark = false;
    await press('pv-rift-daily-card', 'Daily Run');
    await press('pv-rift-daily', 'Start the Daily Run');
    await see('pv-rift-hud');
    const before = slot('dayrun')!;

    isDark = true;
    for (let n = 0; n < 3; n++) {
      await reload();
      await press('pv-rift-daily-card', 'Daily Run');
      await see('pv-rift-daily .cost');
      expect(text('pv-rift-daily .cost')).toContain('now for free');
      await press('pv-rift-daily', 'Continue');
      await see('pv-rift-start .trouble');
      expect(slot('dayrun')).toEqual(before);
    }
    isDark = false;
    await press('pv-rift-daily-card', 'Daily Run');
    await press('pv-rift-daily', 'Continue');
    await see('pv-rift-hud');
    expect(slot('dayrun')).toMatchObject({ phase: 'room', restarts: 1, roomRestarts: 1 });
  });

  it('closes with Escape, back to its card', async () => {
    await load({});
    await press('pv-rift-daily-card', 'Daily Run');
    await see('pv-rift-daily');
    await vi.waitFor(() => expect(document.activeElement!.id).toBe('rift-daily'), WAIT);
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    await gone('pv-rift-daily');
    await vi.waitFor(
      () => expect(document.activeElement!.closest('pv-rift-daily-card')).not.toBeNull(),
      WAIT,
    );
  });

  it('says so when its page cannot be fetched', async () => {
    TestBed.overrideProvider(LOAD_OPTIONS, {
      useValue: () => Promise.reject(new Error('offline')),
    });
    await load({});
    await press('pv-rift-daily-card', 'Daily Run');
    await see('pv-rift-daily-card [role="alert"]');
    expect(text('pv-rift-daily-card')).toContain('The Daily Run did not load.');
  });

  it('starts free runs at the chosen level, which a win can raise, and plays again at the same', async () => {
    await load({ risk: 1, wins: 1 });
    await press('pv-rift-risk', 'Risk level 1');
    await press('pv-rift-start', 'Start the run');
    await see('pv-rift-hud');
    expect(page.run().state().risk).toBe(1);
    page.pause.clear();
    walkTo(page.run(), 'offer');
    walkTo(page.run(), 'end');
    page.nextRoom();
    await see('pv-rift-end .opened');
    expect(text('pv-rift-end .opened')).toContain('Risk level 2 is open now!');
    await press('pv-rift-end', 'Play again');
    await see('pv-rift-hud');
    expect(page.run().state().risk).toBe(1);
    page.pause.clear();
    page.run().act(CLEARED);
    await reload();
    expect(text('pv-rift-start .where')).toContain('Risk level 1');
  });
});
