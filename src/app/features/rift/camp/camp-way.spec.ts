/** The way to the camp and back, through the whole page: from the start, and after a run. */
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { PadState } from '../../../core/input/gamepad';
import { EMPTY_RIFT_META, type RiftMeta } from '../../../game/rift/meta';
import type { PadRouter } from '../controls/pad-router';
import { PAD_START } from '../controls/rift-input';
import { LOAD_OPTIONS } from '../options/options-menu';
import { RIFT_VIEWS, type RiftViewOptions } from '../render/rift-view';
import { RiftComponent } from '../rift';
import type { RiftRun } from '../run/rift-run';
import { SilentView } from '../silent-view.testing';

const WAIT = { timeout: 8000, interval: 20 };
const NOTHING: PadState = {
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
  readonly run: () => RiftRun;
  readonly pause: { clear(): void };
  readonly pad: { readonly onFrame: PadRouter['frame'] };
  quit(): void;
}

describe('The way to the camp', () => {
  let fixture: ComponentFixture<RiftComponent>;
  let el: HTMLElement;
  let page: Insides;

  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: RIFT_VIEWS,
          useValue: {
            supported: () => true,
            create: (options: RiftViewOptions) => new SilentView(options),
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

  const find = (selector: string) => el.querySelector<HTMLElement>(selector);
  const button = (inside: string, text: string) =>
    [...el.querySelectorAll<HTMLElement>(`${inside} button`)].find((one) =>
      one.textContent.includes(text),
    )!;
  const seen = (selector: string) =>
    vi.waitFor(() => {
      const one = find(selector);
      expect(one, selector).not.toBeNull();
      return one!;
    }, WAIT);
  const gone = (selector: string) =>
    vi.waitFor(() => expect(find(selector), selector).toBeNull(), WAIT);
  const free = (one: () => HTMLElement) =>
    vi.waitFor(() => expect(one().getAttribute('aria-disabled')).toBeNull(), WAIT);

  const focused = (one: () => HTMLElement) =>
    vi.waitFor(() => expect(document.activeElement === one()).toBe(true), WAIT);

  async function open(change: Partial<RiftMeta>): Promise<void> {
    const data = { ...EMPTY_RIFT_META, runs: 1, last: 25, ...change };
    localStorage.setItem('pv:modes:rift:meta', JSON.stringify({ v: 1, data }));
    fixture = TestBed.createComponent(RiftComponent);
    el = fixture.nativeElement as HTMLElement;
    page = fixture.componentInstance as unknown as Insides;
    document.body.append(el);
    await seen('pv-rift-start');
  }
  /** A press on the pad, let go again. */
  async function pad(pressed: Partial<PadState>): Promise<void> {
    page.pad.onFrame(NOTHING);
    page.pad.onFrame({ ...NOTHING, ...pressed });
    page.pad.onFrame(NOTHING);
    await fixture.whenStable();
  }

  it('leads by gamepad to a new Pokémon and with it into the next run', async () => {
    await open({ shards: 50 });
    const door = button('pv-rift-start', 'Rift Camp');
    await free(() => door);
    await pad({ down: true, nav: 'down' });
    expect(document.activeElement).toBe(door);
    await pad({ aPressed: true });
    await seen('pv-rift-camp');
    const gengarCard = () => find('[data-item="hero94"]')!;
    await free(gengarCard);
    gengarCard().focus();
    await pad({ aPressed: true });
    await seen('pv-rift-ask');
    // Start closes everything, and nothing was bought.
    await pad({ held: PAD_START });
    await gone('pv-rift-camp');
    await focused(() => door);
    await free(() => door);
    await pad({ aPressed: true });
    await seen('pv-rift-camp');
    await free(gengarCard);
    gengarCard().focus();
    await pad({ aPressed: true });
    await free(() => find('pv-rift-ask .btn-primary')!);
    await pad({ aPressed: true });
    await vi.waitFor(
      () => expect(find('pv-rift-camp [role="status"]')!.textContent).toContain('Gengar'),
      WAIT,
    );
    await free(() => find('pv-rift-camp .bar [data-pad-back]')!);
    await pad({ bPressed: true });
    await gone('pv-rift-camp');
    await focused(() => door);
    expect(find('.camp')!.textContent).toContain('20 Rift shards');
    const gengar = button('.heroes', 'Gengar');
    await free(() => gengar);
    gengar.click();
    button('pv-rift-start', 'Start the run').click();
    await seen('pv-rift-hud');
    expect(page.run().state().species).toBe(94);
  });

  it('leads there from the result, which says what is possible, and Escape leads back', async () => {
    await open({ shards: 60, camp: { ...EMPTY_RIFT_META.camp, sparks: 1 } });
    const go = () => button('pv-rift-start', 'Start the run');
    await free(go);
    go().click();
    await seen('pv-rift-hud');
    expect(page.run().state().sparks).toBe(10);
    page.pause.clear();
    page.quit();
    await seen('pv-rift-end');
    await seen('#rift-next');
    const chips = [...el.querySelectorAll('[aria-labelledby="rift-next"] li')];
    expect(chips.map((one) => one.textContent.trim())).toEqual([
      'An easier start',
      'Two new items',
      'A new Pokémon',
    ]);
    const door = () => button('pv-rift-end', 'Spend Rift shards');
    await free(door);
    door().focus();
    door().click();
    await seen('pv-rift-camp');
    await focused(() => find('#rift-camp')!);
    find('#rift-camp')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    await gone('pv-rift-camp');
    await focused(door);
  });

  it('says so when the camp cannot be fetched', async () => {
    TestBed.overrideProvider(LOAD_OPTIONS, {
      useValue: () => Promise.reject(new Error('offline')),
    });
    await open({ shards: 5 });
    await free(() => button('pv-rift-start', 'Rift Camp'));
    button('pv-rift-start', 'Rift Camp').click();
    expect((await seen('.camp [role="alert"]')).textContent).toContain('The camp did not load.');
  });

  it('accepts a bought Pokémon in the address and as the last one, but no other', async () => {
    await open({ last: 35, camp: { ...EMPTY_RIFT_META.camp, heroes: [94, 35] } });
    const first = () => find('.heroes [aria-pressed="true"]')!.textContent;
    expect(first()).toContain('Clefairy');
    fixture.componentRef.setInput('hero', '94');
    await vi.waitFor(() => expect(first()).toContain('Gengar'), WAIT);
    fixture.componentRef.setInput('hero', '150');
    await vi.waitFor(() => expect(first()).toContain('Clefairy'), WAIT);
  });
});
