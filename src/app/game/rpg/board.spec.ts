import { describe, expect, it } from 'vitest';
import { BOARD_TOWNS, claim, openBoard, recordTask, taskViews, tasksFor, type Task } from './board';
import type { RpgSave } from './rpg-types';
import { defaultSave } from './save';
import { SPECIES_IDS } from './species-ids';

const save = (patch: Partial<RpgSave> = {}): RpgSave => ({ ...defaultSave('Red', false, 3), ...patch });
const DAY = '2026-05-02';
const TOWN = 'sunreach';

/** The board read, with every task fulfilled. */
function fulfilled(): RpgSave {
  let s = openBoard(save(), TOWN, DAY);
  const [first, deliver, third] = tasksFor(TOWN, DAY, 3, false);
  const species = (t: Task) => (t.kind === 'deliver' ? '' : t.species);
  s = recordTask(s, 'catch', species(first), DAY);
  for (let i = 0; i < 4; i++) s = recordTask(s, 'defeat', species(third), DAY);
  return { ...s, bag: { [(deliver as { item: string }).item]: 3 } };
}

describe('notice boards', () => {
  it('asks the same three things for the same day, about species that exist', () => {
    for (const town of Object.keys(BOARD_TOWNS)) {
      const tasks = tasksFor(town, DAY, 3, false);
      expect(tasksFor(town, DAY, 3, false)).toEqual(tasks);
      expect(tasks.map((t) => t.kind)).toEqual(['catch', 'deliver', 'defeat']);
      const species = tasks.flatMap((t) => (t.kind === 'deliver' ? [] : [t.species]));
      expect(new Set(species).size).toBe(2);
      for (const s of species) expect(SPECIES_IDS[s], s).toBeGreaterThan(0);
    }
  });

  it('asks for no catch in a Nuzlocke run', () => {
    for (let d = 10; d < 28; d++) {
      const tasks = tasksFor('home-town', `2026-05-${d}`, 3, true);
      expect(tasks.map((t) => t.kind)).toEqual(['defeat', 'deliver', 'defeat']);
      expect((tasks[0] as { species: string }).species).not.toBe((tasks[2] as { species: string }).species);
    }
  });

  it('counts progress only once the board was read that day', () => {
    const [first] = tasksFor(TOWN, DAY, 3, false);
    const species = (first as { species: string }).species;
    const unread = save();
    expect(recordTask(unread, 'catch', species, DAY)).toBe(unread);
    const read = openBoard(unread, TOWN, DAY);
    expect(openBoard(read, TOWN, DAY)).toBe(read);
    expect(taskViews(recordTask(read, 'catch', species, DAY), TOWN)[0]).toMatchObject({ have: 1, ready: true });
    expect(recordTask(read, 'catch', species, '2026-05-03')).toBe(read);
  });

  it('pays each task once and adds berries with the third', () => {
    let s = fulfilled();
    const rewards = [0, 1, 2].map((i) => {
      const r = claim(s, TOWN, i, DAY)!;
      s = r.save;
      expect(claim(s, TOWN, i, DAY)).toBeNull();
      return r.reward;
    });
    expect(rewards[0]).toEqual({ money: 300 });
    expect(rewards[2]).toEqual({ money: 200, bonus: { item: 'leppa-berry', qty: 3 } });
    expect(rewards[1]!.qty).toBe(2);
    expect(s.money).toBe(save().money + 500);
    expect(s.bag['leppa-berry']).toBe(3);
  });

  it('keeps claims when the clock is set back, and starts over on a new day', () => {
    const paid = claim(fulfilled(), TOWN, 0, DAY)!.save;
    expect(openBoard(paid, TOWN, '2026-05-01')).toBe(paid);
    expect(taskViews(paid, TOWN)[0]!.done).toBe(true);
    const next = openBoard(paid, TOWN, '2026-05-03');
    expect(next.board!.day).toBe('2026-05-03');
    expect(taskViews(next, TOWN)[0]!.done).toBe(false);
  });
});
