import { COUNT_FROM, COUNT_MS, Pause } from './pause';

describe('Pause', () => {
  let pause: Pause;
  let live: boolean;
  let seen: boolean;
  let held: boolean[];
  const ALL = COUNT_FROM * COUNT_MS;

  beforeEach(() => {
    vi.useFakeTimers();
    live = seen = true;
    held = [];
    pause = new Pause({ live: () => live, seen: () => seen, hold: (on) => held.push(on) });
  });
  afterEach(() => pause.destroy());

  it('counts down before the game goes on', () => {
    pause.open();
    expect([pause.state(), held]).toEqual(['menu', [true]]);
    pause.goOn();
    const seen: number[] = [];
    for (let n = 0; n < COUNT_FROM; n++) {
      expect(pause.state()).toBe('count');
      seen.push(pause.count());
      vi.advanceTimersByTime(COUNT_MS);
    }
    expect(seen).toEqual([3, 2, 1]);
    expect(pause.state()).toBe('off');
    expect(held).toEqual([true, true, false]);
  });

  it('opens again in the middle of a countdown, which then counts anew', () => {
    pause.open();
    pause.goOn();
    vi.advanceTimersByTime(ALL - 1);
    pause.open();
    vi.advanceTimersByTime(ALL * 5);
    expect(pause.state()).toBe('menu');
    expect(held).not.toContain(false);
    pause.goOn();
    expect(pause.count()).toBe(COUNT_FROM);
  });

  it('opens when the window loses the focus or the tab is hidden, but not when it is shown', () => {
    window.dispatchEvent(new Event('blur'));
    expect(pause.state()).toBe('menu');
    pause.clear();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(pause.state()).toBe('menu');
    pause.clear();
    window.dispatchEvent(new Event('focus'));
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(pause.state()).toBe('off');
  });

  it('never counts down for a window that is not in front', () => {
    window.dispatchEvent(new Event('blur'));
    // A gamepad still reaches the menu.
    pause.goOn();
    vi.advanceTimersByTime(ALL * 2);
    expect(pause.state()).toBe('menu');
    expect(held).not.toContain(false);
    window.dispatchEvent(new Event('focus'));
    expect(pause.state()).toBe('menu');
    pause.goOn();
    expect(pause.state()).toBe('count');
  });

  it('shows the menu when the search closes while the window is not in front', () => {
    pause.cover(true);
    window.dispatchEvent(new Event('blur'));
    pause.cover(false);
    expect(pause.state()).toBe('menu');
  });

  it('waits under another dialog of the app and then counts down', () => {
    pause.cover(true);
    expect([pause.state(), held]).toEqual(['covered', [true]]);
    window.dispatchEvent(new Event('blur'));
    expect(pause.state()).toBe('covered');
    window.dispatchEvent(new Event('focus'));
    pause.cover(false);
    expect(pause.state()).toBe('count');
    // One that opens during the countdown stops it.
    pause.cover(true);
    vi.advanceTimersByTime(ALL * 2);
    expect(pause.state()).toBe('covered');
  });

  it('stays open under something that comes and goes over the menu', () => {
    pause.open();
    pause.cover(true);
    pause.cover(false);
    expect(pause.state()).toBe('menu');
  });

  it('does not count while there is no picture, and begins anew with it', () => {
    seen = false;
    pause.goOn();
    vi.advanceTimersByTime(ALL * 5);
    expect([pause.state(), pause.count()]).toEqual(['count', COUNT_FROM]);
    seen = true;
    pause.recount();
    vi.advanceTimersByTime(ALL - 1);
    expect([pause.state(), pause.count()]).toEqual(['count', 1]);
    // Lost again at the last moment.
    seen = false;
    pause.recount();
    vi.advanceTimersByTime(ALL * 5);
    expect(held).not.toContain(false);
    seen = true;
    pause.recount();
    vi.advanceTimersByTime(ALL);
    expect([pause.state(), held.at(-1)]).toEqual(['off', false]);
  });

  it('starts no countdown just because the picture is back', () => {
    pause.recount();
    expect([pause.state(), held]).toEqual(['off', []]);
    pause.open();
    pause.recount();
    vi.advanceTimersByTime(ALL * 2);
    expect(pause.state()).toBe('menu');
  });

  it('does nothing without a game, and nothing after the end', () => {
    live = false;
    pause.open();
    pause.goOn();
    expect([pause.state(), held]).toEqual(['off', []]);
    live = true;
    pause.goOn();
    pause.destroy();
    held.length = 0;
    vi.advanceTimersByTime(ALL * 2);
    window.dispatchEvent(new Event('blur'));
    expect(held).toEqual([]);
  });
});
