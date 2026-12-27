/** The tutorial as you meet it: offered on the start page, played, skipped, and found in the help. */
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { german } from '../../../../testing/german';
import type { PadState } from '../../../core/input/gamepad';
import { I18nService } from '../../../core/i18n/i18n.service';
import { H, outcome, type World } from '../../../game/rift/world';
import type { Course } from '../course';
import type { Pause } from '../controls/pause';
import type { PadRouter } from '../controls/pad-router';
import { PAD_START, type InputMode, type RiftInput } from '../controls/rift-input';
import { LOAD_CARDS } from '../offer/load-cards';
import { RiftOptionsService } from '../options/options.service';
import { RIFT_VIEWS, type RiftViewOptions } from '../render/rift-view';
import { RiftComponent } from '../rift';
import { SilentView } from '../silent-view.testing';
import { RiftCoachComponent } from './coach';
import { LESSON_STEPS } from './lesson';

const WAIT = { timeout: 8000, interval: 20 };
const HOLDS_NOTHING: PadState = {
  up: false,
  down: false,
  left: false,
  right: false,
  run: false,
  aPressed: false,
  bPressed: false,
  nav: null,
};

interface Insides {
  readonly pause: Pause;
  readonly input: RiftInput;
  readonly course: () => Course | null;
  readonly pad: { readonly onFrame?: PadRouter['frame'] };
}

describe('The tutorial on the page', () => {
  let views: SilentView[];
  let waiting: FrameRequestCallback[];
  let now: number;
  let fixture: ComponentFixture<RiftComponent>;
  let el: HTMLElement;
  let page: Insides;

  beforeEach(() => {
    localStorage.clear();
    views = [];
    waiting = [];
    now = 0;
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => waiting.push(run));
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

  const find = <T extends HTMLElement = HTMLElement>(selector: string) =>
    el.querySelector<T>(selector);
  const byText = (selector: string, text: string) =>
    [...el.querySelectorAll<HTMLElement>(selector)].find((one) => one.textContent.includes(text))!;
  const seen = (selector: string) =>
    vi.waitFor(() => {
      const one = find(selector);
      expect(one, selector).not.toBeNull();
      return one!;
    }, WAIT);
  const world = () => views.at(-1)!.world!;
  const saved = () => Object.keys(localStorage).filter((key) => key.startsWith('pv:modes:'));

  async function open(): Promise<void> {
    fixture = TestBed.createComponent(RiftComponent);
    el = fixture.nativeElement as HTMLElement;
    page = fixture.componentInstance as unknown as Insides;
    document.body.append(el);
    await seen('pv-rift-start');
  }
  async function press(button: HTMLElement): Promise<void> {
    await vi.waitFor(() => expect(button.getAttribute('aria-disabled')).toBeNull(), WAIT);
    button.click();
    await fixture.whenStable();
  }
  async function begin(): Promise<void> {
    await press(byText('.lesson button', 'Start the tutorial'));
    await seen('pv-rift-coach');
  }
  /** One frame of the browser with three ticks in it. */
  function frame(): void {
    const due = waiting;
    waiting = [];
    now += 50;
    for (const run of due) run(now);
  }
  function key(name: string, type = 'keydown'): void {
    const init = { key: name, bubbles: true, cancelable: true };
    (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent(type, init));
  }
  const pad = (state: Partial<PadState>) => page.pad.onFrame!({ ...HOLDS_NOTHING, ...state });
  function touch(target: HTMLElement): void {
    const init = { pointerId: 7, pointerType: 'touch', bubbles: true };
    target.dispatchEvent(new PointerEvent('pointerdown', init));
  }
  const step = () => find('.steps .sr-only')?.textContent.slice(0, 6);

  /** What to hold in this frame to get on, whatever it is held with. */
  function wish(w: World, n: number): { way: -1 | 0 | 1; button: number | null } {
    const foe = w.foe.kind.findIndex((kind) => kind !== 0);
    const isWarned = w.area.windup.some((left, i) => w.area.owner[i] === 1 && left > 0);
    switch (step()) {
      case 'Step 1':
        return { way: 1, button: null };
      case 'Step 2': {
        const gap = w.foe.x[foe]! - w.h[H.x]!;
        if (Math.abs(gap) > 1500) return { way: gap > 0 ? 1 : -1, button: null };
        return { way: 0, button: n % 2 ? 1 : null };
      }
      case 'Step 3':
        return { way: 0, button: isWarned && n % 2 ? 0 : null };
      default:
        return { way: 0, button: n % 2 ? 2 : null };
    }
  }

  async function play(act: (way: -1 | 0 | 1, button: number | null) => void): Promise<string[]> {
    const texts: string[] = [];
    for (let n = 0; n < 3000 && !find('pv-rift-lesson-cards'); n++) {
      const text = find('pv-rift-coach .text')?.textContent.trim();
      if (text && text !== texts.at(-1)) texts.push(text);
      if (views.at(-1)?.world) {
        const { way, button } = wish(world(), n);
        act(way, button);
      }
      frame();
      await fixture.whenStable();
      if (n % 20 === 0) await new Promise((resolve) => setTimeout(resolve));
    }
    act(0, null);
    await seen('pv-rift-lesson-cards');
    return texts;
  }

  async function finish(): Promise<void> {
    await press(await seen('pv-rift-lesson-cards .card'));
    expect((await seen('#rift-taught')).textContent).toContain('You are ready!');
    await press(find('pv-rift-lesson-done .btn-primary')!);
    await seen('pv-rift-start');
    expect(find('.lesson')).toBeNull();
    expect(TestBed.inject(RiftOptionsService).all().taught).toBe(true);
    // It was no run.
    expect(saved()).toEqual([]);
  }

  it('is played with the keyboard, from the first step to the start page', async () => {
    await open();
    await begin();
    expect(find('pv-rift-progress')).toBeNull();
    const keys = [' ', 'j', 'k'];
    let held: string[] = [];
    const texts = await play((way, button) => {
      const next = [way > 0 ? 'd' : way < 0 ? 'a' : '', button === null ? '' : keys[button]!];
      for (const one of held) if (!next.includes(one)) key(one, 'keyup');
      held = next.filter((one) => one !== '');
      for (const one of held) key(one);
    });
    expect(texts).toHaveLength(LESSON_STEPS.length);
    expect(texts[0]).toContain('WASD');
    expect(texts[1]).toContain('press J');
    expect(texts[2]).toContain('press Space');
    expect(texts[3]).toContain('K, L or I');
    await finish();
  });

  it('is played with a gamepad', async () => {
    await open();
    await begin();
    const bits = [1, 0, 2];
    const texts = await play((way, button) => {
      pad({ ax: way, ay: 0, held: button === null ? 0 : 1 << bits[button]! });
    });
    // It was touched after the first text was there.
    expect(texts.join(' ')).toMatch(/left stick.*press A.*press B.*X, Y or RB/);
    await finish();
  });

  it('is played with fingers, where attack 1 goes off by itself', async () => {
    await open();
    await begin();
    page.input.mode.set('touch');
    const round = () => [...el.querySelectorAll<HTMLElement>('.round')];
    const zone = () => find('.zone')!;
    const finger = (target: HTMLElement, type: string, id: number, x = 0) =>
      target.dispatchEvent(
        new PointerEvent(type, { pointerId: id, bubbles: true, clientX: x, clientY: 0 }),
      );
    // The test browser has no pointers that could be captured.
    Object.assign(HTMLElement.prototype, { setPointerCapture: () => undefined });
    let walking = 0;
    const texts = await play((way, button) => {
      if (way !== walking && find('.zone')) {
        if (walking) finger(zone(), 'pointerup', 1);
        if (way) {
          finger(zone(), 'pointerdown', 1, 50);
          finger(zone(), 'pointermove', 1, 50 + way * 40);
        }
        walking = way;
      }
      // Nobody presses the first one.
      if (button && step() === 'Step 2') return;
      if (button !== null && round().length) {
        finger(round()[button]!, 'pointerdown', 2);
        finger(round()[button]!, 'pointerup', 2);
      }
    });
    expect(texts.join(' ')).toMatch(
      /your thumb.*goes off by itself.*button with the wind.*smaller/,
    );
    await finish();
  });

  it.each([
    ['the gamepad', 'left stick', () => pad({ aPressed: true, held: 1 })],
    ['the keyboard', 'WASD', () => key('Enter')],
    ['a finger', 'your thumb', () => touch(byText('.lesson button', 'Start the tutorial'))],
  ] as [string, string, () => void][])(
    'speaks of %s from its first word on',
    async (_, word, choose) => {
      await open();
      // With another one than it is chosen with in the end.
      page.input.mode.set(word === 'WASD' ? 'touch' : 'keys');
      const button = byText('.lesson button', 'Start the tutorial');
      await vi.waitFor(() => expect(button.getAttribute('aria-disabled')).toBeNull(), WAIT);
      button.focus();
      choose();
      // The test browser makes no click of a key.
      if (!find('pv-rift-coach') && document.activeElement === button) button.click();
      await seen('pv-rift-coach');
      expect(find('pv-rift-coach .text')!.textContent).toContain(word);
    },
  );

  it('asks for a card like a run does, and can still be skipped there', async () => {
    await open();
    await begin();
    page.course()!.ticked = () => undefined;
    Object.defineProperty(page.course(), 'over', { value: true });
    Object.defineProperty(page.course(), 'resting', { value: true });
    page.pause.clear();
    frame();
    frame();
    const cards = await seen('pv-rift-lesson-cards');
    expect(cards.textContent).not.toContain('Take nothing');
    await press(byText('pv-rift-lesson-cards button', 'Skip the tutorial'));
    await seen('pv-rift-start');
    expect(TestBed.inject(RiftOptionsService).all().taught).toBe(true);
    expect(saved()).toEqual([]);
  });

  it('is skipped with the button, with Escape, and with Start on the gamepad', async () => {
    await open();
    const ways = [
      () => Promise.resolve(find('pv-rift-coach button')!.click()),
      async () => {
        key('Escape');
        await seen('pv-rift-pause');
        byText('pv-rift-pause button', 'Skip the tutorial').click();
      },
      async () => {
        pad({});
        pad({ held: PAD_START });
        await seen('pv-rift-pause');
        pad({});
        for (let n = 0; n < 3; n++) pad({ nav: 'down' });
        expect(document.activeElement!.textContent).toContain('Skip the tutorial');
        pad({ aPressed: true, held: 1 });
      },
    ];
    for (const [n, skip] of ways.entries()) {
      if (n === 0) await begin();
      else await fromHelp();
      frame();
      frame();
      await skip();
      await seen('pv-rift-start');
      expect(find('.lesson, pv-rift-coach, [role="dialog"]')).toBeNull();
    }
    expect(saved()).toEqual([]);
  });

  async function fromHelp(): Promise<void> {
    await press(byText('pv-rift-start button', 'Help'));
    await seen('pv-rift-help');
    byText('pv-rift-help button', 'Start the tutorial').click();
    await seen('pv-rift-coach');
    expect(find('pv-rift-help')).toBeNull();
  }

  it('leaves a run alone that is open, and is not in its help', async () => {
    await open();
    await press(find('pv-rift-start .cards-actions .btn-primary')!);
    await seen('pv-rift-hud');
    page.pause.open();
    await seen('pv-rift-pause');
    expect(byText('pv-rift-pause button', 'Skip the tutorial')).toBeUndefined();
    await press(byText('pv-rift-pause button', 'Help'));
    await seen('pv-rift-help');
    expect(find('.tutorial button')).toBeNull();
    fixture.destroy();
    const run = localStorage.getItem('pv:modes:rift:run');
    expect(run).not.toBeNull();
    await open();
    expect(find('h2')!.textContent).toContain('Your open run');
    expect(find('.lesson')).toBeNull();
    await fromHelp();
    for (let n = 0; n < 5; n++) frame();
    expect(outcome(world())).toBe('running');
    find('pv-rift-coach button')!.click();
    await seen('pv-rift-start');
    expect(find('h2')!.textContent).toContain('Your open run');
    expect(localStorage.getItem('pv:modes:rift:run')).toBe(run);
  });

  it('says so when it cannot be fetched, and comes with the next try', async () => {
    let works = false;
    TestBed.overrideProvider(LOAD_CARDS, {
      useValue: () =>
        works
          ? Promise.all([import('./coach'), import('./lesson-cards')])
          : Promise.reject(new Error('offline')),
    });
    await open();
    await press(byText('.lesson button', 'Start the tutorial'));
    expect((await seen('pv-state')).textContent).toContain('The rift did not open');
    works = true;
    byText('pv-state button', 'Try again').click();
    await seen('pv-rift-coach');
  });
});

describe('The words of the tutorial', () => {
  it('exist in German for every step and every way to play', async () => {
    await german();
    const t = (key: string, params: unknown[]) => TestBed.inject(I18nService).t(key, params as []);
    const coach = TestBed.createComponent(RiftCoachComponent);
    const inside = coach.componentInstance as unknown as {
      text: () => string;
      keys: () => string[];
    };
    for (const mode of ['keys', 'pad', 'touch'] satisfies InputMode[]) {
      for (const value of LESSON_STEPS) {
        for (const note of [null, 'walked', 'hit'] as const) {
          for (const auto of [true, false]) {
            const [now, said] = [value, note];
            coach.componentRef.setInput('lesson', { step: () => now, note: () => said });
            coach.componentRef.setInput('mode', mode);
            coach.componentRef.setInput('auto', auto);
            const english = inside.text();
            const words = t(english, inside.keys());
            expect(words).not.toMatch(/\{|the |you /);
            expect(words).not.toBe(english);
          }
        }
      }
    }
    coach.destroy();
    localStorage.clear();
  });
});
