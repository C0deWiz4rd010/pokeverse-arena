import { beforeEach, describe, expect, it } from 'vitest';
import { shortestPath } from '../../../game/modes/daybook/bridge';
import { TRAITS } from '../../../game/modes/daybook/page.testing';
import { BridgePuzzleComponent, PAGE_SIZE } from './bridge';
import { mount, setUp } from './puzzle.testing';

describe('BridgePuzzleComponent', () => {
  beforeEach(setUp);

  const open = async () => {
    const view = await mount(BridgePuzzleComponent, 'bridge');
    const { start, goal } = view.state().bridge;
    const way = shortestPath(TRAITS, start, goal);
    const rows = () => [...view.el.querySelectorAll<HTMLButtonElement>('.rows button')];
    const search = async (text: string) => {
      const input = view.el.querySelector('input')!;
      input.value = text;
      input.dispatchEvent(new Event('input'));
      await view.settle();
    };
    const step = async (id: number) => {
      view.fixture.componentInstance['pick'](id);
      await view.settle();
    };
    return { ...view, way, rows, search, step, goal };
  };

  it('shows the four features of the goal and compares the current species with them', async () => {
    const view = await open();
    expect(view.el.querySelectorAll('.target dt')).toHaveLength(4);
    const compare = [...view.el.querySelectorAll('.compare li')];
    expect(compare).toHaveLength(4);
    const matching = compare.filter((li) => li.classList.contains('match')).length;
    expect(view.el.querySelector('.need')!.textContent).toContain(`in ${matching} of the 2`);
  });

  it('lists candidates in pages, filters them by what the goal shares and searches them', async () => {
    const view = await open();
    expect(view.rows().length).toBeLessThanOrEqual(PAGE_SIZE);
    const all = view.fixture.componentInstance['total']();
    await view.click(view.button('Goal color'));
    expect(view.button('Goal color').getAttribute('aria-pressed')).toBe('true');
    expect(view.fixture.componentInstance['count']()).toBeLessThan(all);
    for (const row of view.rows()) expect(row.textContent).toContain('Goal also has:');
    await view.click(view.button('Goal color'));
    await view.search('zzzzz');
    expect(view.el.textContent).toContain('No Pokémon found');
  });

  it('says why a searched species is not a next step', async () => {
    const view = await open();
    await view.search(TRAITS[view.goal - 1]!.name);
    expect(view.el.textContent).toContain('is the goal');
  });

  it('solves along a shortest way and can step back on the way', async () => {
    const view = await open();
    await view.step(view.way[1]!);
    expect(view.said.at(-1)).toContain('Step 1.');
    await view.click('.tools .btn');
    expect(view.state().bridge.undos).toBe(1);
    expect(view.said.at(-1)).toContain('Step removed.');
    for (const id of view.way.slice(1, -1)) await view.step(id);
    expect(view.state().bridge.status).toBe('solved');
    expect(view.said.at(-1)).toContain('Bridge complete in 3 links.');
    expect(view.el.textContent).not.toContain('A shortest way');
  });
});
