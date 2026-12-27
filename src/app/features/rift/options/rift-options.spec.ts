/** The options as you meet them: from the start page, from the pause menu and from the result. */
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { PadState } from '../../../core/input/gamepad';
import { H } from '../../../game/rift/world';
import type { Pause } from '../controls/pause';
import type { PadRouter } from '../controls/pad-router';
import { PAD_START, type RiftInput } from '../controls/rift-input';
import type { RiftLoop } from '../rift-loop';
import { RIFT_VIEWS, type RiftViewOptions } from '../render/rift-view';
import { RiftComponent } from '../rift';
import type { RiftRun } from '../run/rift-run';
import { SilentView } from '../silent-view.testing';
import { LOAD_OPTIONS, type OptionsMenu } from './options-menu';
import { RiftOptionsService } from './options.service';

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
  readonly loop: RiftLoop;
  readonly input: RiftInput;
  readonly run: () => RiftRun;
  readonly pad: { readonly onFrame?: PadRouter['frame'] };
}

describe('The options of Rift Hunter', () => {
  let views: SilentView[];
  let frames: FrameRequestCallback[];
  let fixture: ComponentFixture<RiftComponent>;
  let el: HTMLElement;
  let page: Insides;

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
  const gone = (selector: string) =>
    vi.waitFor(() => expect(find(selector), selector).toBeNull(), WAIT);
  const options = () => TestBed.inject(RiftOptionsService);

  async function open(seed = 'a'): Promise<void> {
    fixture = TestBed.createComponent(RiftComponent);
    fixture.componentRef.setInput('seed', seed);
    el = fixture.nativeElement as HTMLElement;
    page = fixture.componentInstance as unknown as Insides;
    document.body.append(el);
    await seen('pv-rift-start');
  }

  /** Cards and the like cannot be pressed in their first moment. */
  async function press(button: HTMLElement): Promise<void> {
    await vi.waitFor(() => expect(button.getAttribute('aria-disabled')).toBeNull(), WAIT);
    button.click();
    await fixture.whenStable();
  }

  async function play(): Promise<void> {
    await press(find('pv-rift-start .btn-primary')!);
    await seen('pv-rift-hud');
    page.pause.clear();
    await fixture.whenStable();
  }

  function key(name: string): void {
    const init = { key: name, bubbles: true, cancelable: true };
    (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', init));
  }

  async function openFromPause(): Promise<void> {
    page.pause.open();
    await seen('pv-rift-pause');
    const button = byText('pv-rift-pause button', 'Options');
    button.focus();
    await press(button);
    await seen('pv-rift-options');
  }

  const step = (group: string, text: string) =>
    [...find(`[aria-labelledby="rift-${group}"]`)!.querySelectorAll('button')].find((one) =>
      one.textContent.includes(text),
    )!;
  const toggle = (name: string) => find(`[role="switch"][aria-labelledby="rift-${name}"]`)!;

  it('begins with a page on which nothing fights yet, and which is honest about it', async () => {
    await open();
    expect(document.activeElement).toBe(find('#rift-start'));
    expect(find('pv-rift-start')!.textContent).toContain('cannot be played with a screen reader');
    // Loaded behind it, so that nobody waits after the press.
    await vi.waitFor(() => expect(views[0]!.calls).toContain('load 0 8'), WAIT);
    expect(views[0]!.calls).not.toContain('room');
    await press(find('pv-rift-start .btn-primary')!);
    await seen('.count');
    expect(views).toHaveLength(1);
    expect(views[0]!.calls).toContain('room');
  });

  it('opens from the start page and gives the focus back to its button', async () => {
    await open();
    const button = byText('pv-rift-start button', 'Options');
    button.focus();
    await press(button);
    await seen('pv-rift-options');
    await vi.waitFor(() => expect(document.activeElement).toBe(find('#rift-options')), WAIT);
    step('damagePct', '40').click();
    key('Escape');
    await gone('pv-rift-options');
    expect(document.activeElement).toBe(button);
    await play();
    expect(page.run().state()).toMatchObject({
      assist: { damagePct: 40 },
      eased: { damagePct: 40 },
    });
  });

  it('lets warnings and damage wait for the next room, and the tempo not', async () => {
    await open();
    await play();
    await openFromPause();
    step('warnPct', '160').click();
    step('damagePct', '40').click();
    step('tempo', '70').click();
    await fixture.whenStable();
    expect(page.loop.tempo).toBe(70);
    expect(page.run().state().assist).toEqual({ tempo: 100, warnPct: 100, damagePct: 100 });
    expect(views[0]!.world!.room.warnPct).toBe(100);
    expect(step('tempo', '70').getAttribute('aria-checked')).toBe('true');
    expect(step('tempo', '100').getAttribute('aria-checked')).toBe('false');
  });

  it('changes the picture and the controls at once, also behind the menu', async () => {
    await open();
    await play();
    await openFromPause();
    expect(views[0]!.look ?? views[0]!.options.look).toEqual({
      calm: options().calm(),
      strong: false,
      swap: false,
    });
    for (const name of ['calm', 'outlines', 'swap', 'auto']) toggle(name).click();
    await fixture.whenStable();
    expect(views[0]!.look).toMatchObject({ strong: true, swap: true });
    expect(views[0]!.look!.calm).toBe(toggle('calm').getAttribute('aria-checked') === 'true');
    expect(page.input.autoAttack()).toBe(toggle('auto').getAttribute('aria-checked') === 'true');
    expect(find('pv-rift-hud')!.classList).toContain('swap');
  });

  it('goes back to the pause menu and not into the fight', async () => {
    await open();
    await play();
    await openFromPause();
    const tick = views[0]!.world!.h[H.tick];
    key('Escape');
    await gone('pv-rift-options');
    expect(page.pause.state()).toBe('menu');
    expect(document.activeElement!.textContent).toContain('Options');
    expect(views[0]!.world!.h[H.tick]).toBe(tick);
    key('Escape');
    await gone('pv-rift-pause');
    expect(page.pause.state()).toBe('count');
  });

  it('can be used with a gamepad: B and Start go back one step', async () => {
    await open();
    await play();
    const pad = (page.pad as unknown as { onFrame: PadRouter['frame'] }).onFrame;
    for (const pressed of [{ bPressed: true }, { held: PAD_START }]) {
      await openFromPause();
      pad({ ...HOLDS_NOTHING });
      pad({ ...HOLDS_NOTHING, ...pressed });
      await gone('pv-rift-options');
      expect(page.pause.state()).toBe('menu');
      pad({ ...HOLDS_NOTHING });
      page.pause.clear();
      await gone('pv-rift-pause');
    }
  });

  it('puts everything back to normal and says so', async () => {
    await open();
    options().set({ tempo: 70, outlines: true });
    await press(byText('pv-rift-start button', 'Options'));
    await seen('pv-rift-options');
    byText('pv-rift-options button', 'Everything back to normal').click();
    await fixture.whenStable();
    expect(options().all()).toMatchObject({ tempo: 100, outlines: false });
    expect(find('pv-rift-options [role="status"]')!.textContent).toContain('set to normal');
    step('tempo', '85').click();
    await fixture.whenStable();
    expect(find('pv-rift-options [role="status"]')!.textContent.trim()).toBe('');
  });

  it('says when they do not load, and tries again with the next press', async () => {
    const real = () => import('./options-page').then((m) => m.RiftOptionsComponent);
    let works = false;
    TestBed.overrideProvider(LOAD_OPTIONS, {
      useValue: () => (works ? real() : Promise.reject(new Error('offline'))),
    });
    await open();
    await press(byText('pv-rift-start button', 'Options'));
    expect((await seen('pv-rift-start [role="alert"]')).textContent).toContain('did not load');
    works = true;
    await press(byText('pv-rift-start button', 'Options'));
    await seen('pv-rift-options');
    expect(find('pv-rift-start [role="alert"]')).toBeNull();
  });

  it('do not come up in the fight when they were fetched too late', async () => {
    let come = () => {};
    TestBed.overrideProvider(LOAD_OPTIONS, {
      useValue: async () => {
        await new Promise<void>((resolve) => (come = resolve));
        return (await import('./options-page')).RiftOptionsComponent;
      },
    });
    await open();
    await play();
    const menu = () => (page as unknown as { optionsMenu: OptionsMenu }).optionsMenu;
    page.pause.open();
    await seen('pv-rift-pause');
    const asked = vi.spyOn(menu(), 'open');
    await press(byText('pv-rift-pause button', 'Options'));
    key('Escape');
    await gone('pv-rift-pause');
    come();
    await asked.mock.results[0]!.value;
    await fixture.whenStable();
    expect(menu().page()).toBeNull();
    expect(find('pv-rift-options')).toBeNull();
  });

  it('stays, like the start page, when a picture nobody needs yet is gone for good', async () => {
    await open();
    await vi.waitFor(() => expect(views[0]!.calls).toContain('load 0 8'), WAIT);
    await press(byText('pv-rift-start button', 'Options'));
    await seen('pv-rift-options');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    views[0]!.options.lost(true);
    vi.advanceTimersByTime(5000);
    vi.useRealTimers();
    await fixture.whenStable();
    expect(views[0]!.calls.at(-1)).toBe('destroy');
    expect(find('pv-state')).toBeNull();
    expect(find('pv-rift-options')).not.toBeNull();
    key('Escape');
    await gone('pv-rift-options');
    // The run opens a new one, and nothing speaks of the old one any more.
    await press(find('pv-rift-start .btn-primary')!);
    await seen('.count');
    expect(find('.banner')).toBeNull();
    expect(views).toHaveLength(2);
    expect(views[1]!.calls).toEqual(['mount', 'load 0 8', 'room']);
  });

  it('closes when the picture is gone for good, and the page asks what to do', async () => {
    await open();
    await play();
    await openFromPause();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    views[0]!.options.lost(true);
    vi.advanceTimersByTime(5000);
    vi.useRealTimers();
    await seen('pv-state');
    expect(find('[role="dialog"]')).toBeNull();
  });
});
