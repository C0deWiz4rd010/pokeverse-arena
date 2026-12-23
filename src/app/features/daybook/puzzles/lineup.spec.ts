import { beforeEach, describe, expect, it } from 'vitest';
import { lineupSorted } from '../../../game/modes/daybook/lineup';
import { TRAITS } from '../../../game/modes/daybook/page.testing';
import { LineupPuzzleComponent } from './lineup';
import { mount, setUp } from './puzzle.testing';

describe('LineupPuzzleComponent', () => {
  beforeEach(setUp);

  const open = async () => {
    const view = await mount(LineupPuzzleComponent, 'lineup');
    const order = () => view.state().lineup.order;
    const ids = () =>
      [...view.el.querySelectorAll('li[data-id]')].map((li) => Number(li.getAttribute('data-id')));
    const sorted = lineupSorted(view.state().lineup.ids, view.state().lineup.key, TRAITS);
    const part = (id: number, name: string) =>
      view.el.querySelector<HTMLButtonElement>(`li[data-id="${id}"] [data-part="${name}"]`)!;
    return { ...view, order, ids, sorted, part };
  };

  it('moves a card with its buttons and keeps the focus on it', async () => {
    const view = await open();
    document.body.appendChild(view.el);
    const [first, second] = view.order();
    expect(view.part(first!, 'up').disabled).toBe(true);
    await view.click(view.part(second!, 'up'));
    expect(view.ids().slice(0, 2)).toEqual([second, first]);
    expect(view.said.at(-1)).toContain('placed at position 1');
    expect(document.activeElement).toBe(view.part(second!, 'down'));
    view.el.remove();
  });

  it('picks a card up and moves it with the arrow keys', async () => {
    const view = await open();
    const id = view.order()[0]!;
    const press = async (key: string) => {
      view.part(id, 'grip').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await view.settle();
    };
    await press('ArrowDown');
    expect(view.order()[0]).toBe(id);
    await view.click(view.part(id, 'grip'));
    expect(view.part(id, 'grip').getAttribute('aria-pressed')).toBe('true');
    expect(view.said.at(-1)).toContain('picked up, position 1 of 5');
    await press('ArrowDown');
    await press('ArrowDown');
    expect(view.order()[2]).toBe(id);
    await press('Escape');
    expect(view.part(id, 'grip').getAttribute('aria-pressed')).toBe('false');
  });

  it('drops a dragged card onto the row under the pointer', async () => {
    const view = await open();
    const rows = [...view.el.querySelectorAll<HTMLElement>('li[data-id]')];
    rows.forEach((row, i) => {
      row.getBoundingClientRect = () => ({ top: i * 60, bottom: i * 60 + 60 }) as DOMRect;
    });
    const id = view.order()[0]!;
    const fire = async (type: string, clientY: number) => {
      const event = new MouseEvent(type, { clientY, bubbles: true, button: 0 });
      Object.defineProperty(event, 'pointerType', { value: 'touch' });
      view.part(id, 'grip').dispatchEvent(event);
      await view.settle();
    };
    await fire('pointerdown', 30);
    await fire('pointermove', 200);
    await fire('pointerup', 200);
    expect(view.order()[3]).toBe(id);
    expect(view.actions).toEqual([{ t: 'move', id, to: 3 }]);
  });

  it('locks the right cards at the first check and ends after the second', async () => {
    const view = await open();
    document.body.appendChild(view.el);
    expect(view.button('Check order').disabled).toBe(false);
    const right = view.order().filter((id, i) => id === view.sorted[i]).length;
    await view.click(view.button('Check order'));
    expect(view.said.at(-1)).toContain(`${right} of 5 in the right place.`);
    expect(view.el.querySelectorAll('li.locked')).toHaveLength(right);
    expect(view.button('Check order').disabled).toBe(true);
    if (view.state().lineup.status === 'open') {
      expect(document.activeElement).toBe(view.el.querySelector('[data-part="grip"]'));
    }

    const free = view.order().find((id, i) => id !== view.sorted[i])!;
    const down = view.part(free, 'down');
    await view.click(down.disabled ? view.part(free, 'up') : down);
    await view.click(view.button('Check order'));
    expect(view.state().lineup.status).not.toBe('open');
    expect(view.el.querySelectorAll('.value')).toHaveLength(5);
  });
});
