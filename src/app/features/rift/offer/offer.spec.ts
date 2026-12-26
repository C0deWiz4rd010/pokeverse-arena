import { Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SfxService } from '../../../core/audio/sfx.service';
import { INPUT_HUB } from '../../../core/input/input-hub';
import type { PadState } from '../../../core/input/gamepad';
import { OverlayService } from '../../../core/ui/modal/overlay.service';
import type { Offer, RiftState } from '../../../game/rift/types';
import { german } from '../../../../testing/german';
import { RIFT_VIEWS } from '../render/rift-view';
import { RiftComponent } from '../rift';
import { startRun } from '../run/rift-run';
import { RiftOfferComponent, type Reroll } from './offer';
import { RiftOfferDemoComponent, demoState } from './offer-demo';
import { SETTLE_MOST_MS, SETTLE_MS } from './settle';

const FIRST: readonly Offer[] = [
  { t: 'boon', id: 'fire-dodge', rank: 1 },
  { t: 'boon', id: 'ice-first', rank: 2 },
  { t: 'item', id: 'leftovers' },
];
const SECOND: readonly Offer[] = [
  { t: 'boon', id: 'fire-others', rank: 1 },
  { t: 'boon', id: 'rock-dodge', rank: 1 },
  { t: 'heal', pct: 25 },
];

@Component({
  imports: [RiftOfferComponent],
  template: `<pv-rift-offer
    [offers]="offers()"
    [state]="state()"
    [rerolls]="rerolls()"
    (pick)="log.push('pick ' + $event)"
    (reroll)="log.push('reroll')"
    (skip)="log.push('skip')"
  />`,
})
class HostComponent {
  readonly offers = signal(FIRST);
  readonly state = signal<RiftState>({
    ...startRun('a').state(),
    hp: 40,
    build: { boons: [{ id: 'fire-first', rank: 1 }], items: [] },
  });
  readonly rerolls = signal<Reroll | null>({ left: 1 });
  readonly log: string[] = [];
}

const STILL: PadState = {
  up: false,
  down: false,
  left: false,
  right: false,
  run: false,
  aPressed: false,
  bPressed: false,
  nav: null,
};

describe('the cards of an offer', () => {
  let fixture: ComponentFixture<HostComponent>;
  let el: HTMLElement;
  let played: ReturnType<typeof vi.spyOn>;
  const cards = () => [...el.querySelectorAll<HTMLButtonElement>('.card')];
  const buttons = () => [...el.querySelectorAll<HTMLButtonElement>('button')];
  const textOf = (one: Element) => one.textContent.replace(/\s+/g, ' ').trim();
  const settled = () => {
    vi.advanceTimersByTime(SETTLE_MS);
    fixture.detectChanges();
  };
  const press = (key: string, repeat = false) =>
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true }),
    );
  /** What a browser makes of it: Enter and Space click the button that has the focus. */
  const hit = (key: string) => {
    const { activeElement } = document;
    if (press(key) && activeElement instanceof HTMLButtonElement) activeElement.click();
  };
  const isReady = () => {
    fixture.detectChanges();
    return !cards()[0]!.hasAttribute('aria-disabled');
  };

  beforeEach(() => {
    vi.useFakeTimers();
    played = vi.spyOn(TestBed.inject(SfxService), 'play').mockImplementation(() => undefined);
    fixture = TestBed.createComponent(HostComponent);
    el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    fixture.detectChanges();
  });
  afterEach(() => el.remove());

  it('are three buttons with everything there is to know', () => {
    expect(
      cards().map((card) => card.innerHTML.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')),
    ).toEqual([
      expect.stringMatching(
        /^ Fire Dodge Your dodge .* Works at most every 4 seconds\. Set 2\/2 .*Set complete: Burns/,
      ),
      expect.stringMatching(/^ Ice Attack 1 ★ Rank 2 Attack 1 also .* Set 1\/2 With 2 from/),
      expect.stringMatching(/^ Leftovers Item 1 of 4 Every 10 seconds .*\. $/),
    ]);
  });

  it('put the focus on the heading, and again when new cards come', () => {
    const heading = el.querySelector('h2');
    expect(document.activeElement).toBe(heading);
    settled();
    cards()[1]!.focus();
    fixture.componentInstance.offers.set(SECOND);
    fixture.detectChanges();
    expect(document.activeElement).toBe(heading);
    expect(textOf(cards()[2]!)).toMatch(
      /^Healing ?You get back \d+ HP\. ?Then you have \d+ of \d+ HP\.$/,
    );
  });

  it('keep the focus when only something about you changes', () => {
    settled();
    const [first] = cards();
    first!.focus();
    fixture.componentInstance.state.update((state) => ({ ...state, sparks: 5 }));
    fixture.detectChanges();
    expect(cards()[0]).toBe(first);
    expect(document.activeElement).toBe(first);
  });

  it('leave the focus to a dialog that lies over them', () => {
    settled();
    const other = document.createElement('button');
    document.body.append(other);
    const layer = TestBed.inject(OverlayService).open(other);
    other.focus();
    fixture.componentInstance.offers.set(SECOND);
    fixture.detectChanges();
    expect(document.activeElement).toBe(other);
    layer.release();
    other.remove();
  });

  it('cannot be hit by accident in the first moment', () => {
    const { log } = fixture.componentInstance;
    expect(buttons().every((one) => one.getAttribute('aria-disabled') === 'true')).toBe(true);
    for (const one of buttons()) one.click();
    expect(log).toEqual([]);
    settled();
    expect(buttons().some((one) => one.hasAttribute('aria-disabled'))).toBe(false);
    cards()[2]!.click();
    expect(log).toEqual(['pick 2']);
  });

  describe('in the first moment', () => {
    const heading = () => el.querySelector('h2');

    it('wait until nobody hammers any more, but not for ever', () => {
      vi.advanceTimersByTime(SETTLE_MS - 1);
      press(' ');
      vi.advanceTimersByTime(SETTLE_MS - 1);
      expect(isReady()).toBe(false);
      vi.advanceTimersByTime(1);
      expect(isReady()).toBe(true);

      fixture.componentInstance.offers.set(SECOND);
      fixture.detectChanges();
      for (let ms = 0; ms < SETTLE_MOST_MS; ms += 100) {
        expect(isReady()).toBe(false);
        press('j');
        vi.advanceTimersByTime(100);
      }
      expect(isReady()).toBe(true);
      // Later presses change nothing any more.
      press('j');
      expect(isReady()).toBe(true);
    });

    it('take nothing from whoever still walks with a held key and dodges', () => {
      const { log } = fixture.componentInstance;
      for (let ms = 0; ms < SETTLE_MOST_MS * 2; ms += 40) {
        press('d', true);
        if (ms % 200 === 0) hit(' ');
        vi.advanceTimersByTime(40);
        fixture.detectChanges();
        expect(document.activeElement).toBe(heading());
      }
      expect(log).toEqual([]);
      // A new press counts.
      press('d');
      expect(document.activeElement).toBe(cards()[0]);
    });

    it('do not remember a direction for later', () => {
      press('ArrowRight');
      press('Tab');
      expect(document.activeElement).toBe(heading());
      for (let ms = 0; ms < SETTLE_MOST_MS; ms += 200) {
        hit(' ');
        vi.advanceTimersByTime(200);
      }
      hit(' ');
      expect(document.activeElement).toBe(heading());
      expect(fixture.componentInstance.log).toEqual([]);
    });

    it('leave the keys of the browser and of the app alone', () => {
      expect(press('ArrowDown')).toBe(false);
      expect(press(' ')).toBe(false);
      expect(press('F5')).toBe(true);
      expect(press('/')).toBe(true);
    });

    it('take nothing from whoever only taps A on the gamepad', () => {
      const hub = TestBed.inject(INPUT_HUB);
      for (let ms = 0; ms < SETTLE_MOST_MS * 2; ms += 250) {
        hub.pad({ ...STILL, aPressed: true, held: 1 });
        vi.advanceTimersByTime(125);
        hub.pad(STILL);
        vi.advanceTimersByTime(125);
      }
      expect(document.activeElement).toBe(heading());
      expect(fixture.componentInstance.log).toEqual([]);
    });

    it('want a held stick to come back to the middle first', () => {
      const hub = TestBed.inject(INPUT_HUB);
      const right: PadState = { ...STILL, right: true, nav: 'right' };
      hub.pad(right);
      settled();
      expect(isReady()).toBe(true);
      hub.pad(right);
      // Turned, but never let go.
      hub.pad({ ...STILL, down: true, nav: 'down' });
      expect(document.activeElement).toBe(heading());
      hub.pad(STILL);
      hub.pad(right);
      expect(document.activeElement).toBe(cards()[0]);
      hub.pad({ ...STILL, aPressed: true, held: 1 });
      expect(fixture.componentInstance.log).toEqual(['pick 0']);
    });

    const pointer = (type: string, pointerId = 5) => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true });
      Object.assign(event, { pointerId, pointerType: 'touch' });
      return cards()[1]!.dispatchEvent(event);
    };

    it('wait for fingers too, and one that came too early takes nothing', () => {
      const { log } = fixture.componentInstance;
      vi.advanceTimersByTime(SETTLE_MS - 1);
      pointer('pointerdown');
      // The browser would give it the focus.
      expect(pointer('mousedown')).toBe(false);
      vi.advanceTimersByTime(SETTLE_MS - 1);
      expect(isReady()).toBe(false);
      vi.advanceTimersByTime(1);
      expect(isReady()).toBe(true);
      pointer('pointerup');
      expect(log).toEqual([]);
      pointer('pointerdown');
      expect(pointer('mousedown')).toBe(true);
      pointer('pointerup');
      expect(log).toEqual(['pick 1']);
    });

    /** Measured in Chrome: it clicks what lies under a finger whose own target is gone. */
    it('take nothing from a thumb that rested on the stick until now', () => {
      const { log } = fixture.componentInstance;
      settled();
      pointer('pointerup', 2);
      expect(pointer('mousedown')).toBe(false);
      cards()[1]!.click();
      expect(log).toEqual([]);
      // Not even while another finger does it right, which still counts.
      pointer('pointerdown', 3);
      pointer('pointerup', 2);
      cards()[1]!.click();
      expect(log).toEqual([]);
      pointer('pointerup', 3);
      expect(log).toEqual(['pick 1']);
    });

    it('let a key choose although a finger came too early', () => {
      pointer('pointerdown');
      settled();
      pointer('pointerup');
      press('ArrowRight');
      hit('Enter');
      expect(fixture.componentInstance.log).toEqual(['pick 0']);
    });
  });

  it('take one choice, whatever else is pressed right after it', () => {
    const { log } = fixture.componentInstance;
    settled();
    cards()[0]!.click();
    for (const one of buttons()) one.click();
    expect(log).toEqual(['pick 0']);
    // Whoever refused the choice can still get another one.
    settled();
    cards()[1]!.click();
    expect(log).toEqual(['pick 0', 'pick 1']);
  });

  it('sound better when they complete a set', () => {
    settled();
    cards()[0]!.click();
    expect(played).toHaveBeenLastCalledWith('levelup');
    settled();
    cards()[1]!.click();
    expect(played).toHaveBeenLastCalledWith('item');
  });

  it('can be walked through with arrow keys', () => {
    settled();
    press('ArrowRight');
    expect(document.activeElement).toBe(cards()[0]);
    press('ArrowDown');
    expect(document.activeElement).toBe(cards()[1]);
    press('ArrowLeft');
    press('ArrowUp');
    expect(document.activeElement).toBe(buttons().at(-1));
    press('Escape');
    expect(fixture.componentInstance.log).toEqual([]);
  });

  it('and with a gamepad, on which the dodge button does nothing', () => {
    const hub = TestBed.inject(INPUT_HUB);
    settled();
    expect(hub.pad({ ...STILL, nav: 'right' })).toBe(true);
    hub.pad({ ...STILL, bPressed: true });
    expect(fixture.componentInstance.log).toEqual([]);
    hub.pad({ ...STILL, aPressed: true });
    expect(fixture.componentInstance.log).toEqual(['pick 0']);
    fixture.destroy();
    expect(hub.pad({ ...STILL, nav: 'right' })).toBe(false);
  });

  it('can be left alone, or changed for others as long as that is possible', () => {
    const { log, rerolls } = fixture.componentInstance;
    const again = () => buttons().find((one) => textOf(one).startsWith('New cards'));
    settled();
    expect(textOf(again()!)).toBe('New cards (1 left)');
    again()!.click();
    settled();
    buttons().at(-1)!.click();
    expect(log).toEqual(['reroll', 'skip']);

    rerolls.set({ price: 10, sparks: 12 });
    settled();
    expect(textOf(again()!)).toBe('New cards for 10 Sparks');
    expect(again()!.hasAttribute('aria-disabled')).toBe(false);
    rerolls.set({ price: 10, sparks: 4 });
    fixture.detectChanges();
    expect(again()!.getAttribute('aria-disabled')).toBe('true');
    expect(textOf(document.getElementById(again()!.getAttribute('aria-describedby')!)!)).toBe(
      'You have 4 Sparks.',
    );
    again()!.click();
    expect(log).toEqual(['reroll', 'skip']);

    for (const none of [null, { left: 0 }]) {
      rerolls.set(none);
      fixture.detectChanges();
      expect(again()).toBeUndefined();
    }
  });

  it('speak German', async () => {
    vi.useRealTimers();
    await german();
    fixture.detectChanges();
    expect(textOf(el.querySelector('h2')!)).toBe('Wähle eine Karte');
    expect(textOf(cards()[0]!)).toMatch(/^Feuer ?Ausweichen ?Beim Ausweichen .*Set komplett: Verb/);
  });
});

describe('the preview', () => {
  it('stands on the page of the game in the place of the fight', async () => {
    const supported = vi.fn(() => true);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: RIFT_VIEWS, useValue: { supported } }],
    });
    const fixture = TestBed.createComponent(RiftComponent);
    fixture.componentRef.setInput('offer', 'start');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    // They come in a chunk of their own.
    await vi.waitFor(() => expect(el.querySelectorAll('pv-rift-offer .card')).toHaveLength(3));
    expect(el.querySelector('pv-rift-controls, pv-state')).toBeNull();
    expect(supported).not.toHaveBeenCalled();
  });

  it('sets the scene from its word', () => {
    expect(demoState('start').run).toMatchObject({ room: 0, build: { boons: [], items: [] } });
    expect(demoState('boss').run.room).toBe(4);
    expect(demoState('hurt').run.hp).toBe(1);
    expect(demoState('a')).toEqual(demoState('a'));
  });

  it('goes on to the next room with the card you took', () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(RiftOfferDemoComponent);
    fixture.componentRef.setInput('seed', 'start');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const click = (selector: string) => {
      vi.advanceTimersByTime(SETTLE_MS);
      el.querySelector<HTMLElement>(selector)!.click();
      fixture.detectChanges();
      return el.querySelector('.cards')!.textContent;
    };
    const before = el.querySelector('.cards')!.textContent;
    const rerolled = click('.cards-actions .btn');
    expect(rerolled).not.toBe(before);
    expect(el.querySelector('.cards-actions')!.textContent).toContain('(1 left)');
    // The first boon starts a set, and the next room offers something of its family.
    expect(click('.card')).not.toBe(rerolled);
    expect(el.querySelector('.card .step')!.textContent).toMatch(/2\/2|1\/2/);
    expect(el.querySelector('.cards-actions')!.textContent).toContain('(2 left)');
  });
});
