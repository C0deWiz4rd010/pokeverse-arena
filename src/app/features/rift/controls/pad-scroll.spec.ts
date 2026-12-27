import { scrollInstead } from './pad-scroll';

/** The tests have no layout: a box 400 px high, and buttons at fixed places of what scrolls in it. */
function page(places: readonly number[], length: number) {
  const menu = document.createElement('div');
  menu.innerHTML = `<div data-pad-scroll>${places.map(() => '<button></button>').join('')}</div>
    <button class="back"></button>`;
  document.body.append(menu);
  const box = menu.firstElementChild!;
  let at = 0;
  Object.defineProperty(box, 'scrollTop', {
    get: () => at,
    set: (to: number) => (at = Math.max(0, Math.min(length - 400, to))),
  });
  vi.spyOn(box, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 300, 400));
  const buttons = [...box.querySelectorAll('button')];
  buttons.forEach((one, i) =>
    vi
      .spyOn(one, 'getBoundingClientRect')
      .mockImplementation(() => new DOMRect(0, places[i]! - at, 300, 48)),
  );
  return { menu, buttons, back: menu.querySelector<HTMLElement>('.back')!, top: () => at };
}

describe('the d-pad on a page that is long to read', () => {
  afterEach(() => document.body.replaceChildren());

  it('scrolls until the next button is in sight, in both directions', () => {
    const { menu, buttons, top } = page([0, 900], 1000);
    buttons[0]!.focus();
    expect([scrollInstead(menu, 'down'), top()]).toEqual([true, 240]);
    expect([scrollInstead(menu, 'down'), top()]).toEqual([true, 480]);
    expect([scrollInstead(menu, 'down'), top()]).toEqual([true, 600]);
    // Now it is there, and the focus moves on.
    expect([scrollInstead(menu, 'down'), top()]).toEqual([false, 600]);
    buttons[1]!.focus();
    expect([scrollInstead(menu, 'up'), top()]).toEqual([true, 360]);
  });

  it('shows what lies behind the last button before it leaves', () => {
    const { menu, buttons, top } = page([0], 700);
    buttons[0]!.focus();
    expect([scrollInstead(menu, 'down'), top()]).toEqual([true, 240]);
    expect([scrollInstead(menu, 'down'), top()]).toEqual([true, 300]);
    expect(scrollInstead(menu, 'down')).toBe(false);
  });

  it('leaves all else to the buttons', () => {
    const { menu, buttons, back } = page([0, 100], 1000);
    buttons[0]!.focus();
    for (const nav of ['down', 'left', 'right', null] as const) {
      expect(scrollInstead(menu, nav), String(nav)).toBe(false);
    }
    // At the very top there is nothing above, so it goes around.
    expect(scrollInstead(menu, 'up')).toBe(false);
    back.focus();
    expect(scrollInstead(menu, 'down')).toBe(false);
    menu.firstElementChild!.removeAttribute('data-pad-scroll');
    buttons[1]!.focus();
    expect(scrollInstead(menu, 'down')).toBe(false);
  });
});
