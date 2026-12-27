import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { german } from '../../../../testing/german';
import { dailyRun } from '../../../game/rift/daily';
import { decodeInput } from '../../../game/rift/input';
import { demoHero } from '../demo';
import { OptionsMenu } from '../options/options-menu';
import { RiftControlsComponent } from './controls';
import { RiftHudComponent } from './hud';
import type { HudState } from './hud-state';
import { buttonsOf } from './labels';
import { freshState } from '../run/rift-run';
import { RiftPauseComponent } from './pause-dialog';
import { RiftInput } from './rift-input';

/** jsdom has no pointer events of its own. */
function pointer(el: Element, type: string, init: Record<string, unknown> = {}): Event {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...init });
  const { pointerId = 1, pointerType = 'touch', isPrimary = false } = init;
  for (const [name, value] of Object.entries({ pointerId, pointerType, isPrimary }))
    Object.defineProperty(event, name, { value });
  el.dispatchEvent(event);
  return event;
}

describe('RiftControlsComponent', () => {
  async function open(inputs: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const input = new RiftInput({ live: () => true, pause: () => undefined });
    const fixture = TestBed.createComponent(RiftControlsComponent);
    const all = { input, buttons: buttonsOf(demoHero(25)), ...inputs };
    for (const [name, value] of Object.entries(all)) fixture.componentRef.setInput(name, value);
    const el = fixture.nativeElement as HTMLElement;
    const captured: number[] = [];
    const settle = async () => {
      await fixture.whenStable();
      for (const target of el.querySelectorAll<HTMLElement>('.zone, .round'))
        target.setPointerCapture = (id) => void captured.push(id);
    };
    await settle();
    const round = (id: number) => el.querySelector(`.b${id}`)!;
    const read = () => decodeInput(input.read(false));
    return { input, fixture, el, settle, round, read, captured, zone: el.querySelector('.zone')! };
  }

  it('lets one thumb walk while the other attacks', async () => {
    const { zone, round, read, captured, input, settle, el } = await open();
    pointer(zone, 'pointerdown', { pointerId: 1, isPrimary: true, clientX: 80, clientY: 500 });
    pointer(round(3), 'pointerdown', { pointerId: 2 });
    pointer(zone, 'pointermove', { pointerId: 1, clientX: 40, clientY: 500 });
    expect(captured).toEqual([1, 2]);
    expect(read()).toEqual({ moving: true, angle: 128, dodge: false, attacks: 4 });
    expect(input.mode()).toBe('touch');
    await settle();
    expect(el.querySelector<HTMLElement>('.ring')!.style.left).toBe('80px');
    expect(round(3).classList).toContain('held');
    pointer(round(3), 'pointerup', { pointerId: 2 });
    expect(read()).toMatchObject({ moving: true, attacks: 0 });
  });

  it.each(['pointerup', 'pointercancel', 'lostpointercapture'])(
    'lets go after %s',
    async (type) => {
      const { zone, round, read } = await open();
      pointer(zone, 'pointerdown', { pointerId: 1, clientX: 80, clientY: 500 });
      pointer(zone, 'pointermove', { pointerId: 1, clientX: 80, clientY: 400 });
      pointer(round(2), 'pointerdown', { pointerId: 2 });
      read();
      pointer(zone, type, { pointerId: 1 });
      pointer(round(2), type, { pointerId: 2 });
      expect(read()).toMatchObject({ moving: false, attacks: 0 });
    },
  );

  it('lets go when the screen is turned, but not when only its height changes', async () => {
    const { round, read } = await open();
    const size = (width: number, height: number) => {
      vi.stubGlobal('innerWidth', width);
      vi.stubGlobal('innerHeight', height);
      window.dispatchEvent(new Event('resize'));
    };
    size(375, 812);
    pointer(round(2), 'pointerdown');
    size(375, 740);
    expect(read().attacks).toBe(2);
    size(812, 375);
    expect(read().attacks).toBe(0);
  });

  it('lets go when the mouse leaves the window or was let go outside', async () => {
    const { zone, read, input } = await open();
    const mouse = { pointerType: 'mouse', buttons: 1, clientX: 80, clientY: 500 };
    const isWalking = (move: Record<string, unknown>) => {
      input.touch.reset();
      pointer(zone, 'pointerdown', mouse);
      pointer(zone, 'pointermove', { ...mouse, clientX: 120 });
      expect(read().moving).toBe(true);
      pointer(zone, 'pointermove', { ...mouse, clientX: 130, ...move });
      return read().moving;
    };
    expect(isWalking({})).toBe(true);
    expect(isWalking({ clientX: -5 })).toBe(false);
    expect(isWalking({ clientY: window.innerHeight })).toBe(false);
    expect(isWalking({ buttons: 0 })).toBe(false);
    // A mouse says nothing about fingers: the hints stay those of the keyboard.
    expect(input.mode()).toBe('keys');
  });

  it('ignores the other mouse buttons and never takes the focus', async () => {
    const { round, read } = await open();
    pointer(round(1), 'pointerdown', { pointerType: 'mouse', button: 2 });
    expect(read().attacks).toBe(0);
    expect(pointer(round(1), 'mousedown').defaultPrevented).toBe(true);
  });

  it('forgets a finger whose end nobody noticed as soon as a first one comes', async () => {
    const { round, read } = await open();
    pointer(round(1), 'pointerdown', { pointerId: 1, isPrimary: true });
    read();
    pointer(round(2), 'pointerdown', { pointerId: 7, isPrimary: true });
    expect(read().attacks).toBe(2);
  });

  it('goes on when the browser cannot capture the pointer', async () => {
    const { round, read } = await open();
    (round(1) as HTMLElement).setPointerCapture = () => {
      throw new DOMException('gone', 'NotFoundError');
    };
    pointer(round(1), 'pointerdown');
    expect(read().attacks).toBe(1);
  });

  it('names keys, pad buttons or nothing, and shows a stick to fingers only', async () => {
    const { el, input, settle } = await open();
    const keys = () => [...el.querySelectorAll('kbd')].map((kbd) => kbd.textContent);
    expect(keys()).toEqual(['Space', 'J', 'K', 'L', 'I']);
    expect(el.querySelector('.ring')).toBeNull();
    input.mode.set('pad');
    await settle();
    expect(keys()).toEqual(['B', 'A', 'X', 'Y', 'RB']);
    input.mode.set('touch');
    await settle();
    expect(keys()).toEqual([]);
    expect(el.querySelector('.ring.resting')).not.toBeNull();
  });

  it('shows what is not ready yet, and how long', async () => {
    const ready = { left: 0, seconds: 0 };
    const views = [ready, { left: 40, seconds: 0 }, { left: 70, seconds: 3 }, ready, ready];
    const { round, el } = await open({ views, swap: true });
    expect(round(1).classList).toContain('cooling');
    expect(round(1).querySelector('.seconds')).toBeNull();
    expect(round(2).querySelector('.seconds')!.textContent).toBe('3');
    expect(round(3).classList).not.toContain('cooling');
    expect(el.classList).toContain('swap');
  });

  it('calls the attacks by their names, in German too', async () => {
    const { round, settle, el } = await open({ buttons: buttonsOf(demoHero(4)) });
    expect(round(0).getAttribute('aria-label')).toBe('Dodge, Space');
    expect(round(1).getAttribute('aria-label')).toBe('Attack 1: Ember, J');
    await german();
    await settle();
    expect(round(0).getAttribute('aria-label')).toBe('Ausweichen, Leertaste');
    expect(round(1).getAttribute('aria-label')).toBe('Attacke 1: Glut, J');
    const keys = [...el.querySelectorAll('kbd')].map((kbd) => kbd.textContent);
    expect(keys).toEqual(['Leertaste', 'J', 'K', 'L', 'I']);
  });
});

describe('RiftHudComponent', () => {
  const state: HudState = {
    hp: 40,
    maxHp: 160,
    statuses: [{ icon: 'shield', text: 'Shield {0}', params: [12], good: true }],
    buttons: [],
    boss: null,
  };

  it('says how you are and has a pause button that names its key', async () => {
    const fixture = TestBed.createComponent(RiftHudComponent);
    let pauses = 0;
    fixture.componentInstance.pause.subscribe(() => pauses++);
    fixture.componentRef.setInput('mode', 'keys');
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[role="meter"]')).toBeNull();
    fixture.componentRef.setInput('state', state);
    await fixture.whenStable();
    const meter = el.querySelector('[role="meter"]')!;
    expect(meter.getAttribute('aria-valuetext')).toBe('40 / 160');
    expect(meter.textContent).toContain('40 / 160');
    expect(el.querySelector<HTMLElement>('.fill')!.style.scale).toBe('0.25 1');
    expect(el.querySelector('li')!.textContent.trim()).toBe('Shield 12');
    const button = el.querySelector<HTMLButtonElement>('.pause')!;
    button.click();
    expect(pauses).toBe(1);
    expect(button.querySelector('kbd')!.textContent).toBe('Esc');
    fixture.componentRef.setInput('mode', 'touch');
    await fixture.whenStable();
    expect(button.querySelector('kbd')).toBeNull();
  });

  it('pauses for a second finger too, for which browsers make no click', async () => {
    const fixture = TestBed.createComponent(RiftHudComponent);
    let pauses = 0;
    fixture.componentInstance.pause.subscribe(() => pauses++);
    fixture.componentRef.setInput('mode', 'touch');
    await fixture.whenStable();
    const button = (fixture.nativeElement as HTMLElement).querySelector('.pause')!;
    const tap = (up: Record<string, unknown> = {}) => {
      pointer(button, 'pointerdown', { pointerId: 2 });
      pointer(button, 'pointerup', { pointerId: 2, ...up });
      return pointer(button, 'touchend').defaultPrevented;
    };
    // A click that came after all could hit the menu, which is open by then.
    expect([tap(), pauses]).toEqual([true, 1]);
    // Moved off the button before it was lifted.
    expect([tap({ clientX: 300 }), pauses]).toEqual([false, 1]);
    // Everything else clicks by itself.
    expect([tap({ pointerType: 'mouse' }), pauses]).toEqual([false, 1]);
    // It went down somewhere else, before there was a button here.
    expect([tap({ pointerId: 3 }), pauses]).toEqual([false, 1]);
  });
});

describe('RiftPauseComponent', () => {
  it('starts on „Continue“ and lists the attacks with their keys', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), OptionsMenu] });
    const fixture = TestBed.createComponent(RiftPauseComponent);
    let count = 0;
    fixture.componentInstance.goOn.subscribe(() => count++);
    fixture.componentRef.setInput('buttons', buttonsOf(demoHero(25)));
    fixture.componentRef.setInput('mode', 'keys');
    const el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    await fixture.whenStable();
    expect(document.activeElement!.textContent).toContain('Continue');
    expect(el.querySelector('a')!.getAttribute('href')).toBe('/play');
    const rows = [...el.querySelectorAll('li')].map((li) => li.textContent.trim());
    expect(rows).toEqual([
      'ElectrowebJ',
      'Brick BreakK',
      'ThunderboltL',
      'Play RoughI',
      'DodgeSpace',
    ]);
    (document.activeElement as HTMLElement).click();
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
    document.activeElement!.dispatchEvent(escape);
    expect(count).toBe(2);
    expect(el.querySelector('p')!.textContent).toContain('WASD');
    fixture.componentRef.setInput('mode', 'touch');
    await fixture.whenStable();
    expect(el.querySelector('kbd, p')).toBeNull();
    fixture.destroy();
  });

  it('tells what becomes of the run, and asks before it ends', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), OptionsMenu] });
    const fixture = TestBed.createComponent(RiftPauseComponent);
    const heard: string[] = [];
    fixture.componentInstance.goOn.subscribe(() => heard.push('on'));
    fixture.componentInstance.quit.subscribe(() => heard.push('quit'));
    const run = freshState();
    const inputs = { buttons: buttonsOf(demoHero(25)), mode: 'touch', run, saved: true };
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    const el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    await fixture.whenStable();
    const fate = () => el.querySelector('.fate')!.textContent.replace(/\s+/g, ' ').trim();
    expect(fate()).toBe('If you leave, your run is still there. This room then begins anew.');
    fixture.componentRef.setInput('run', { ...run, phase: 'offer', shards: 12 });
    await fixture.whenStable();
    expect(fate()).toBe('If you leave, your run is still there.');

    const ask = () => el.querySelector<HTMLElement>('[data-ask]')!;
    ask().click();
    await fixture.whenStable();
    expect(el.querySelector('h2')!.textContent).toBe('End this run?');
    expect(fate()).toBe('You cannot go on with it after that. You keep its 12 Rift shards.');
    expect(document.activeElement!.textContent.trim()).toBe('Keep playing');
    // Escape takes the question back, not the menu.
    const escape = () => new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
    document.activeElement!.dispatchEvent(escape());
    await fixture.whenStable();
    expect(document.activeElement).toBe(ask());
    expect(heard).toEqual([]);
    ask().click();
    await fixture.whenStable();
    [...el.querySelectorAll('button')].at(-1)!.click();
    expect(heard).toEqual(['quit']);

    fixture.componentRef.setInput('saved', false);
    await fixture.whenStable();
    expect(fate()).toBe('You cannot go on with it after that.');
    document.activeElement!.dispatchEvent(escape());
    await fixture.whenStable();
    expect(fate()).toContain('you may lose it');
    fixture.destroy();
  });

  it('names the Daily Run and the risk, and what leaving a room costs', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), OptionsMenu] });
    const fixture = TestBed.createComponent(RiftPauseComponent);
    const run = dailyRun('2026-12-27');
    const inputs = { buttons: buttonsOf(demoHero(25)), mode: 'touch', run, saved: true };
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    const el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    const say = async (selector: string, change: object = {}) => {
      fixture.componentRef.setInput('run', { ...run, ...change });
      await fixture.whenStable();
      return el.querySelector(selector)?.textContent.replace(/\s+/g, ' ').trim();
    };
    expect(await say('.kind')).toBe('Daily Run · Risk level 1');
    expect(await say('.fate')).toMatch(/begins anew, this time for free\.$/);
    expect(await say('.fate', { roomRestarts: 1 })).toMatch(/but with only half your HP\.$/);
    expect(await say('.fate', { roomRestarts: 2 })).toContain('if you leave now, the run is over');
    expect(await say('.fate', { roomRestarts: 2, phase: 'offer' })).toBe(
      'If you leave, your run is still there.',
    );
    expect(await say('.kind', { daily: false, risk: 3 })).toBe('Risk level 3');
    expect(await say('.kind', { daily: false, risk: 0 })).toBeUndefined();
    el.querySelector<HTMLElement>('[data-ask]')!.click();
    expect(await say('.fate')).toContain('Your one try is then used up, and it brings no coins.');
    fixture.destroy();
  });

  it('has a way out of the tutorial, and nothing to end', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), OptionsMenu] });
    const fixture = TestBed.createComponent(RiftPauseComponent);
    let count = 0;
    fixture.componentInstance.quit.subscribe(() => count++);
    const inputs = { buttons: buttonsOf(demoHero(25)), mode: 'pad', lesson: true };
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const names = [...el.querySelectorAll('button, a')].map((one) => one.textContent.trim());
    expect(names).toEqual(['Continue', 'Options', 'Help', 'Skip the tutorial', 'Leave']);
    el.querySelectorAll('button')[3]!.click();
    expect(count).toBe(1);
    fixture.destroy();
  });

  it('goes on and leaves for a finger while a thumb still rests on the screen', async () => {
    const routes = [{ path: 'play', children: [] }];
    TestBed.configureTestingModule({ providers: [provideRouter(routes), OptionsMenu] });
    const fixture = TestBed.createComponent(RiftPauseComponent);
    let count = 0;
    fixture.componentInstance.goOn.subscribe(() => count++);
    fixture.componentRef.setInput('buttons', buttonsOf(demoHero(25)));
    fixture.componentRef.setInput('mode', 'touch');
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const tap = (selector: string) => {
      for (const type of ['pointerdown', 'pointerup'])
        pointer(el.querySelector(selector)!, type, { pointerId: 2 });
    };
    tap('button');
    expect(count).toBe(1);
    tap('a');
    await fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/play');
  });
});
