import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { german } from '../../../../testing/german';
import { SfxService } from '../../../core/audio/sfx.service';
import { appStore } from '../../../core/storage/envelope-store';
import type { PadState } from '../../../core/input/gamepad';
import { CAMP_ITEMS } from '../../../game/rift/camp';
import { EMPTY_RIFT_META, asRiftMeta, type RiftMeta } from '../../../game/rift/meta';
import { driveControls } from '../../rpg/ui/pad-navigation';
import { OptionsMenu } from '../options/options-menu';
import { RiftService } from '../rift.service';
import { walkTo } from '../run/walk.testing';
import { RiftCampComponent } from './camp-page';

const META = 'pv:modes:rift:meta';
const WAIT = { timeout: 8000, interval: 20 };
const FULL: RiftMeta['camp'] = {
  hp: 3,
  rerolls: 3,
  sparks: 3,
  packs: [1, 2],
  heroes: CAMP_ITEMS.filter(({ kind }) => kind === 'hero').map(({ n }) => n),
};
const NO_BUTTON: PadState = {
  up: false,
  down: false,
  left: false,
  right: false,
  run: false,
  aPressed: false,
  bPressed: false,
  nav: null,
};

describe('The camp of Rift Hunter', () => {
  let fixture: ComponentFixture<RiftCampComponent>;
  let el: HTMLElement;
  let sounds: string[];

  beforeEach(() => {
    localStorage.clear();
    sounds = [];
    TestBed.configureTestingModule({ providers: [OptionsMenu, RiftService] });
    vi.spyOn(TestBed.inject(SfxService), 'play').mockImplementation((name) => {
      sounds.push(name);
    });
  });
  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  function put(change: Partial<RiftMeta>): void {
    const data = { ...EMPTY_RIFT_META, runs: 1, ...change };
    localStorage.setItem(META, JSON.stringify({ v: 1, data }));
  }
  const kept = () =>
    asRiftMeta((JSON.parse(localStorage.getItem(META)!) as { data: unknown }).data)!;
  async function show(change: Partial<RiftMeta> = {}): Promise<void> {
    put(change);
    appStore.handleStorageEvent({ key: META });
    fixture = TestBed.createComponent(RiftCampComponent);
    el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    fixture.autoDetectChanges();
    await fixture.whenStable();
  }
  const text = (selector: string) =>
    el.querySelector(selector)!.textContent.replace(/\s+/g, ' ').trim();
  const card = (key: string) => el.querySelector<HTMLElement>(`[data-item="${key}"]`)!;
  const ask = () => el.querySelector<HTMLElement>('pv-rift-ask [role="dialog"]');
  const answer = (yes: boolean) =>
    ask()!.querySelector<HTMLElement>(yes ? '.btn-primary' : '[data-pad-back]')!;
  /** The question counts no press in its first moment. */
  const settled = () =>
    vi.waitFor(() => expect(answer(true).getAttribute('aria-disabled')).toBeNull(), WAIT);
  /** Nor does the page itself, after it was opened and after every answer. */
  const back = () => el.querySelector<HTMLElement>('.bar [data-pad-back]')!;
  const rested = () =>
    vi.waitFor(() => expect(back().getAttribute('aria-disabled')).toBeNull(), WAIT);
  /** With a finger, as a browser reports it. */
  const tap = (one: HTMLElement) => {
    const touch = { pointerId: 1, pointerType: 'touch', bubbles: true };
    one.dispatchEvent(new PointerEvent('pointerdown', touch));
    one.dispatchEvent(new PointerEvent('pointerup', touch));
  };
  async function open(key: string): Promise<void> {
    await rested();
    card(key).focus();
    card(key).click();
    await vi.waitFor(() => expect(ask()).not.toBeNull(), WAIT);
  }
  async function buy(key: string): Promise<void> {
    await open(key);
    await settled();
    answer(true).click();
    await vi.waitFor(() => expect(text('.bar [role="status"]')).not.toBe(''), WAIT);
  }

  it('shows three groups, what each thing does, its price and what is missing', async () => {
    await show({ shards: 45 });
    expect([...el.querySelectorAll('h3')].map((one) => one.textContent.trim())).toEqual([
      'For an easier start',
      'New items',
      'New Pokémon',
    ]);
    expect(el.querySelectorAll('.card')).toHaveLength(3 + 2 + 12);
    expect(text('.purse')).toBe('You have 45 Rift shards. 0 of 23 bought');
    expect(card('hp1').textContent).toMatch(
      /More HP.*Level 1 of 3.*With this .* 5% more HP.*20 Rift shards/s,
    );
    expect(card('pack1').textContent).toMatch(/Life Orb.*Shell Bell/s);
    expect(card('pack2').textContent).toMatch(/Scope Lens.*Metronome/s);
    expect(card('pack1').textContent).toContain('You are 15 Rift shards short.');
    expect(card('hero94').textContent).toMatch(/Gengar.*Ghost.*Good first choice.*30 Rift shards/s);
    expect(card('hero94').textContent).not.toContain('short');
    expect(card('hero94').querySelector('img')!.src).toContain('94');
    expect(document.activeElement).toBe(el.querySelector('h2'));
    // Whoever has no open run has no use for a sentence about it.
    expect(el.textContent).not.toContain('open run');
    expect(el.textContent).not.toContain('Every fight you win');
  });

  it('says of a comfort what it would do, and only of a bought one what it does', async () => {
    await show({ camp: { ...EMPTY_RIFT_META.camp, hp: 2, sparks: 3 } });
    expect(card('hp3').textContent).toContain('With this your Pokémon has 15% more HP in total.');
    expect(card('hp3').textContent).toContain('Level 2 is yours already.');
    expect(card('sparks3').textContent).toContain('You begin every run with 30 Sparks.');
    expect(card('rerolls1').textContent).toContain('With this you get new cards once');
  });

  it.each([true, false])(
    'rests after an answer, so that a double tap buys one thing and asks for no other (%s)',
    async (yes) => {
      await show({ shards: 200 });
      await open('hero169');
      await settled();
      tap(answer(yes));
      await vi.waitFor(() => expect(ask()).toBeNull(), WAIT);
      // What lies under the question gets the second tap.
      const close = vi.spyOn(TestBed.inject(OptionsMenu), 'close');
      tap(card('hero105'));
      tap(back());
      await fixture.whenStable();
      expect(ask()).toBeNull();
      expect(close).not.toHaveBeenCalled();
      if (yes) {
        await vi.waitFor(() => expect(text('[role="status"]')).toContain('is yours now!'), WAIT);
        // A press that does not count does not take the news away either.
        tap(card('hero105'));
        await fixture.whenStable();
        expect(text('[role="status"]')).toContain('is yours now!');
      }
      expect(kept().shards).toBe(yes ? 170 : 200);
      await rested();
      tap(card('hero105'));
      await vi.waitFor(() => expect(ask()).not.toBeNull(), WAIT);
    },
  );

  it('asks with price and rest, and buys what was asked about', async () => {
    await show({ shards: 47 });
    await open('hero94');
    expect(text('#rift-ask')).toBe('Buy Gengar?');
    expect(text('#rift-ask-text')).toBe('It costs 30 Rift shards. You will have 17 left.');
    expect(document.activeElement).toBe(answer(true));
    await settled();
    answer(true).click();
    await vi.waitFor(() => expect(text('[role="status"]')).toBe('Gengar is yours now!'), WAIT);
    expect(kept()).toMatchObject({ shards: 17, camp: { heroes: [94] } });
    expect(card('hero94').textContent).toContain('Bought');
    expect(card('hero94').getAttribute('aria-disabled')).toBe('true');
    expect(text('.progress')).toBe('1 of 23 bought');
    expect(sounds).toEqual(['tap', 'item']);
    await vi.waitFor(() => expect(document.activeElement).toBe(card('hero94')), WAIT);
    // Bought is bought: it does not ask again.
    await rested();
    card('hero94').click();
    await fixture.whenStable();
    expect(ask()).toBeNull();
  });

  it('sells a comfort level by level on the same card, and the focus stays there', async () => {
    await show({ shards: 120 });
    const own = card('rerolls1');
    await buy('rerolls1');
    expect(text('[role="status"]')).toBe('New cards (level 1) is yours now!');
    expect(card('rerolls2')).toBe(own);
    expect(own.textContent).toMatch(/Level 2 of 3.*up to 2 times.*Level 1 is yours already/s);
    await vi.waitFor(() => expect(document.activeElement).toBe(own), WAIT);
    await buy('rerolls2');
    await buy('rerolls3');
    expect(own.textContent).toMatch(/Level 3 of 3.*Bought/s);
    expect(kept()).toMatchObject({ shards: 0, camp: { rerolls: 3 } });
  });

  it('does nothing on "Cancel", Escape, or a press that comes too early', async () => {
    await show({ shards: 100 });
    await open('pack1');
    expect(text('#rift-ask')).toBe('Buy Life Orb and Shell Bell?');
    // The second half of a double press.
    answer(true).click();
    expect(ask()).not.toBeNull();
    answer(false).click();
    await vi.waitFor(() => expect(ask()).toBeNull(), WAIT);
    await open('pack1');
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
    const close = vi.spyOn(TestBed.inject(OptionsMenu), 'close');
    answer(true).dispatchEvent(escape);
    await vi.waitFor(() => expect(ask()).toBeNull(), WAIT);
    // One step at a time: the camp itself is still open.
    expect(close).not.toHaveBeenCalled();
    expect(kept().shards).toBe(100);
    await vi.waitFor(() => expect(document.activeElement).toBe(card('pack1')), WAIT);
  });

  it('does not ask for what is too dear', async () => {
    await show({ shards: 19 });
    await rested();
    expect(el.querySelectorAll('.card:not([aria-disabled])')).toHaveLength(0);
    card('hp1').click();
    card('hero94').click();
    await fixture.whenStable();
    expect([ask(), sounds]).toEqual([null, []]);
    expect(card('hp1').textContent).toContain('You are 1 Rift shard short.');
    expect(text('.purse')).toContain('Every fight you win brings Rift shards');
  });

  it('says it when the browser cannot save, and nothing is bought', async () => {
    await show({ shards: 30 });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    await buy('hero35');
    expect(text('[role="status"]')).toBe('Could not be saved. Nothing was bought.');
    expect(sounds.at(-1)).toBe('error');
    expect(text('.purse')).toContain('You have 30 Rift shards.');
    expect(card('hero35').textContent).not.toContain('Bought');
  });

  it('takes the question back when another tab has spent the shards', async () => {
    await show({ shards: 30 });
    await open('hero35');
    put({ shards: 0, camp: { ...EMPTY_RIFT_META.camp, heroes: [94] } });
    // Before the tab hears of it, the purchase itself finds out.
    await settled();
    answer(true).click();
    await vi.waitFor(
      () => expect(text('[role="status"]')).toContain('Rift shards are not enough'),
      WAIT,
    );
    expect(kept()).toMatchObject({ shards: 0, camp: { heroes: [94] } });
    put({ shards: 30 });
    appStore.handleStorageEvent({ key: META });
    await fixture.whenStable();
    await open('hero35');
    put({ shards: 5 });
    appStore.handleStorageEvent({ key: META });
    await vi.waitFor(() => expect(ask()).toBeNull(), WAIT);
    expect(card('hero35').textContent).toContain('You are 25 Rift shards short.');
  });

  it('says that the open run stays as it is, and when its shards come', async () => {
    put({ shards: 5 });
    const rift = TestBed.inject(RiftService);
    await rift.start(4);
    await show({ shards: 5, last: 4 });
    expect(text('.purse')).toContain('counts from the next run on');
    expect(text('.purse')).not.toContain('as soon as');
    walkTo(rift.play()!, 'offer');
    const { shards } = rift.play()!.state();
    await fixture.whenStable();
    expect(text('.purse')).toContain('You have 5 Rift shards.');
    expect(text('.purse')).toContain(
      `You get ${shards} more Rift shards as soon as your open run is over.`,
    );
  });

  it('is friendly when everything is bought, and honest about what is left', async () => {
    await show({ camp: FULL, shards: 0 });
    expect(text('#rift-camp-about')).toBe('Everything here is yours. Well done!');
    expect(text('.purse')).toBe('23 of 23 bought');
    expect([...el.querySelectorAll('.card')].every((one) => /Bought/.test(one.textContent))).toBe(
      true,
    );
    fixture.destroy();
    await show({ camp: FULL, shards: 12 });
    expect(text('#rift-camp-about')).toContain('You have 12 Rift shards left.');
    expect(text('#rift-camp-about')).toContain('never become coins');
  });

  it('can be seen to its end and used with a gamepad', async () => {
    await show({ shards: 30 });
    const top = () => [...el.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1)!;
    const pad = (change: Partial<PadState>) => driveControls(top(), { ...NO_BUTTON, ...change });
    await rested();
    const cards = [...el.querySelectorAll('.card')];
    for (const one of cards) {
      pad({ nav: 'down' });
      expect(document.activeElement).toBe(one);
    }
    card('hero94').focus();
    pad({ aPressed: true });
    await vi.waitFor(() => expect(ask()).not.toBeNull(), WAIT);
    pad({ bPressed: true });
    await vi.waitFor(() => expect(ask()).toBeNull(), WAIT);
    await vi.waitFor(() => expect(document.activeElement).toBe(card('hero94')), WAIT);
    await rested();
    pad({ aPressed: true });
    await vi.waitFor(() => expect(ask()).not.toBeNull(), WAIT);
    await settled();
    pad({ aPressed: true });
    await vi.waitFor(() => expect(kept().camp.heroes).toEqual([94]), WAIT);
    const close = vi.spyOn(TestBed.inject(OptionsMenu), 'close');
    await vi.waitFor(() => expect(ask()).toBeNull(), WAIT);
    await rested();
    pad({ bPressed: true });
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('speaks German, every word that comes from code', async () => {
    await german();
    await show({ shards: 100, camp: { ...EMPTY_RIFT_META.camp, hp: 1 } });
    const words = /\b(the|you|your|run|and|with|Buy|Level|shards?|short|Bought|yours)\b/;
    expect(el.textContent).not.toMatch(words);
    expect(text('h2')).toBe('Lager');
    await open('hp2');
    expect(text('#rift-ask')).toBe('Mehr KP (Stufe 2) kaufen?');
    expect(el.textContent).not.toMatch(words);
    await settled();
    answer(true).click();
    await vi.waitFor(() => expect(text('[role="status"]')).toContain('gehört jetzt'), WAIT);
    fixture.destroy();
    await show({ shards: 12, camp: FULL });
    expect(el.textContent).not.toMatch(words);
  });
});
