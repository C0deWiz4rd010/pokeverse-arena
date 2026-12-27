import { SeededRng } from '../../core/utils/rng';
import { bankRun, noteSeen } from './bank';
import { FOES } from './data/kits';
import { speciesIn } from './foes';
import { NO_HELP } from './help';
import { buildMap } from './map';
import { EMPTY_RIFT_META, SETTLED_MOST, SHARDS_MOST, asRiftMeta, type RiftMeta } from './meta';
import { RISKS } from './risk';
import { newRun, offersOf, reduceRun } from './run';
import type { RiftAction, RiftState } from './types';

const FRESH = newRun({
  species: 4,
  risk: 0,
  assist: NO_HELP,
  perks: { hp: 0, rerolls: 0, sparks: 0, items: [] },
  daily: false,
});
const CLEARED: RiftAction = { t: 'cleared', hp: 60, revived: false, ticks: 600, kills: 9 };

/** Every state of a run in which everything goes well, one after the other. */
function wholeRun(seed: string): RiftState[] {
  const rng = new SeededRng(seed);
  const all = [FRESH];
  for (let s = FRESH; s.phase !== 'end'; ) {
    const steps: Readonly<Record<string, RiftAction>> = {
      room: CLEARED,
      offer: { t: 'pick', i: rng.int(0, 2) },
      fork: { t: 'door', i: rng.int(0, 1) },
      riddle: { t: 'answer', i: rng.int(0, 2) },
    };
    s = reduceRun(s, steps[s.phase] ?? { t: 'skip' }, seed);
    all.push(s);
  }
  return all;
}

describe('what a run leaves behind', () => {
  it('counts a win once, however often it is asked', () => {
    const won = wholeRun('a').at(-1)!;
    const meta = bankRun(EMPTY_RIFT_META, 'a', won);
    expect(meta).toMatchObject({
      settled: ['a'],
      shards: won.shards,
      runs: 1,
      wins: 1,
      best: 15,
      won: [4],
    });
    expect(won.shards).toBeGreaterThanOrEqual(63);
    expect(bankRun(meta, 'a', won)).toBe(meta);
    expect(asRiftMeta(JSON.parse(JSON.stringify(meta)))).toMatchObject({ settled: ['a'], runs: 1 });
  });

  it('keeps the shards of a run that was lost, given up or replaced', () => {
    const states = wholeRun('a');
    const inRoom = states.filter(({ phase, room }) => phase === 'room' && room < 9).at(-1)!;
    const ends = [
      reduceRun(inRoom, { t: 'down', ticks: 1, kills: 0 }, 'a'),
      reduceRun(inRoom, { t: 'quit' }, 'a'),
      inRoom,
    ];
    for (const end of ends) {
      expect(bankRun(EMPTY_RIFT_META, 'a', end)).toMatchObject({
        shards: inRoom.shards,
        runs: 1,
        wins: 0,
        best: inRoom.room + 1,
        won: [],
      });
    }
    expect(inRoom.shards).toBeGreaterThan(0);
  });

  it('opens the next level of risk with a win at the highest one, whoever plays', () => {
    const won = wholeRun('a').at(-1)!;
    const after = (meta: RiftMeta, change: Partial<RiftState>) =>
      bankRun(meta, 'a', { ...won, ...change }).risk;
    expect(RISKS.map((risk) => after({ ...EMPTY_RIFT_META, risk }, { risk }))).toEqual([
      1, 2, 3, 4, 5, 5,
    ]);
    const third = { ...EMPTY_RIFT_META, risk: 3 } as const;
    // Below the highest one nothing opens and nothing closes, and without a win neither.
    expect(after(third, { risk: 1, species: 25 })).toBe(3);
    expect(after(third, { risk: 3, won: false, hp: 0 })).toBe(3);
    // The Daily Run has the same level for everybody, so nobody has chosen it.
    expect(after(EMPTY_RIFT_META, { risk: 1, daily: true })).toBe(0);
    expect(after(third, { risk: 3, daily: true })).toBe(3);
  });

  it('keeps the seed of the last Daily Run, however many free runs come after it', () => {
    const won = wholeRun('a').at(-1)!;
    const day = { ...won, daily: true, risk: 1 } as const;
    let meta = bankRun(EMPTY_RIFT_META, 'rift-2026-12-26', day);
    meta = bankRun(meta, 'rift-2026-12-27', day);
    for (let n = 0; n < 40; n++) meta = bankRun(meta, `s${n}`, won);
    expect(meta.settled).toHaveLength(SETTLED_MOST);
    expect(meta.settled).toContain('rift-2026-12-27');
    expect(meta.settled).not.toContain('rift-2026-12-26');
    expect(meta.settled.at(-1)).toBe('s39');
    expect(bankRun(meta, 'rift-2026-12-27', day)).toBe(meta);
    expect(asRiftMeta(JSON.parse(JSON.stringify(meta)))!.settled).toEqual(meta.settled);
  });

  it('adds the shards of the level when it counts them, and only then', () => {
    const won = wholeRun('a').at(-1)!;
    for (const risk of RISKS) {
      const { shards } = bankRun(EMPTY_RIFT_META, 'a', { ...won, risk });
      expect(shards).toBe(won.shards + Math.floor(((won.shards - 15) * risk) / 10));
    }
  });

  it('remembers so many runs, and never more shards than the save takes', () => {
    let meta: RiftMeta = { ...EMPTY_RIFT_META, shards: SHARDS_MOST - 1 };
    const won = wholeRun('a').at(-1)!;
    for (let n = 0; n <= SETTLED_MOST; n++) meta = bankRun(meta, `s${n}`, won);
    expect(meta.settled).toHaveLength(SETTLED_MOST);
    expect(meta.settled).not.toContain('s0');
    expect([meta.shards, meta.won]).toEqual([SHARDS_MOST, [4]]);
    expect(asRiftMeta(meta)).toMatchObject({ shards: SHARDS_MOST, runs: SETTLED_MOST + 1 });
  });
});

describe('what you have seen', () => {
  const note = (meta: RiftMeta, s: RiftState) => noteSeen(meta, 'a', s);

  it('holds the cards on the table, also those you did not take', () => {
    const offer = wholeRun('a').find(({ phase }) => phase === 'offer')!;
    const meta = note(EMPTY_RIFT_META, offer);
    for (const card of offersOf(offer, 'a')) {
      if (card.t === 'boon') expect(meta.seen.boons).toContain(card.id);
      if (card.t === 'item') expect(meta.seen.items).toContain(card.id);
    }
    expect(note(meta, offer)).toBe(meta);
  });

  it('holds nobody from a room that is still to be played, and the first wave of the last one', () => {
    expect(note(EMPTY_RIFT_META, FRESH)).toBe(EMPTY_RIFT_META);
    const down = reduceRun(FRESH, { t: 'down', ticks: 1, kills: 0 }, 'a');
    const some = note(EMPTY_RIFT_META, down).seen.foes;
    const all = note(EMPTY_RIFT_META, reduceRun(FRESH, CLEARED, 'a')).seen.foes;
    expect(some.length).toBeGreaterThan(0);
    expect(all).toEqual(expect.arrayContaining([...some]));
    for (const species of all) expect(speciesIn(0)).toContain(species);
  });

  it('is the same at the end, whether it was written down on the way or not', () => {
    const states = wholeRun('a');
    const step = states.reduce(note, EMPTY_RIFT_META).seen;
    const atOnce = note(EMPTY_RIFT_META, states.at(-1)!).seen;
    expect(step.bosses).toEqual(['snorlax', 'steelix', 'giratina']);
    expect(new Set(step.foes)).toEqual(new Set(atOnce.foes));
    expect(step.foes.every((one) => FOES.some(({ species }) => species === one))).toBe(true);
    // Four families of a run; what was left lying is only known on the way.
    expect(step.boons).toEqual(expect.arrayContaining([...atOnce.boons]));
    const { families } = buildMap('a');
    expect(step.boons.every((id) => families.some((one) => id.startsWith(one)))).toBe(true);
  });
});
