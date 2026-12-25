import { Patience } from './patience';

describe('Patience', () => {
  let hidden: boolean;
  let over: number;
  let patience: Patience;

  beforeEach(() => {
    vi.useFakeTimers();
    hidden = false;
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
    over = 0;
    patience = new Patience(5000, () => over++);
  });

  afterEach(() => patience.destroy());

  const show = (visible: boolean) => {
    hidden = !visible;
    document.dispatchEvent(new Event('visibilitychange'));
  };

  it('ends once after the time, and can start again', () => {
    patience.wait(true);
    vi.advanceTimersByTime(4999);
    expect(over).toBe(0);
    vi.advanceTimersByTime(60_000);
    expect(over).toBe(1);
    patience.wait(true);
    vi.advanceTimersByTime(5000);
    expect(over).toBe(2);
  });

  it('does not end when it comes back in time or nobody waits any more', () => {
    patience.wait(true);
    vi.advanceTimersByTime(4000);
    patience.wait(false);
    vi.advanceTimersByTime(10_000);
    patience.wait(true);
    patience.destroy();
    show(false);
    show(true);
    vi.advanceTimersByTime(10_000);
    expect(over).toBe(0);
  });

  it('counts only while the page can be seen', () => {
    show(false);
    patience.wait(true);
    vi.advanceTimersByTime(60_000);
    show(true);
    vi.advanceTimersByTime(4000);
    show(false);
    vi.advanceTimersByTime(60_000);
    expect(over).toBe(0);
    show(true);
    vi.advanceTimersByTime(5000);
    expect(over).toBe(1);
  });
});
