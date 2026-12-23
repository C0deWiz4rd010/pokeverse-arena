import { describe, expect, it } from 'vitest';
import { SeededRng } from '../../core/utils/rng';
import type { SideIndex, TeamAction } from '../engine';
import { advance, startFlow, type Command, type Flow, type FlowInput } from './turn';

const move = (index: number, tera = false): TeamAction => ({ type: 'move', index, tera });
const RULES = { tera: true };

/** Plays the inputs one after the other and collects what the battle was told to do. */
function run(flow: Flow, inputs: readonly FlowInput[], rules = RULES) {
  const commands: Command[] = [];
  for (const input of inputs) {
    const step = advance(flow, input, rules);
    flow = step.flow;
    if (step.run) commands.push(step.run);
  }
  return { flow, commands };
}

const open: FlowInput = { t: 'open' };
const play: FlowInput = { t: 'play' };
const next: FlowInput = { t: 'next' };
const lock = (side: SideIndex, action = move(side)): FlowInput => ({ t: 'lock', side, action });
const send = (side: SideIndex, to: number): FlowInput => ({ t: 'send', side, to });
const settled = (a = false, b = false, winner: SideIndex | null = null): FlowInput => ({
  t: 'settled',
  owe: [a, b],
  winner,
});

describe('duel flow', () => {
  it('hides each choice behind a curtain and plays them together', () => {
    let { flow } = run(startFlow(0), [open]);
    let commands: readonly Command[];
    expect(flow.phase).toEqual({ k: 'pick', side: 0 });
    ({ flow, commands } = run(flow, [lock(0, move(2))]));
    expect(flow.phase).toEqual({ k: 'curtain', side: 1, for: 'pick' });
    expect(commands).toEqual([]);
    ({ flow, commands } = run(flow, [open, lock(1, { type: 'switch', to: 1 })]));
    expect(flow.phase).toEqual({ k: 'ready' });
    expect(commands).toEqual([]);
    ({ flow, commands } = run(flow, [play]));
    expect(commands).toEqual([{ t: 'turn', actions: [move(2), { type: 'switch', to: 1 }] }]);
    expect(flow.phase).toEqual({ k: 'resolving' });
    expect(flow.locked).toEqual([null, null]);
    ({ flow } = run(flow, [settled()]));
    expect(flow.phase).toEqual({ k: 'review' });
  });

  it('needs one hand-over per turn', () => {
    let flow = startFlow(0);
    const order: SideIndex[] = [];
    for (let turn = 0; turn < 3; turn++) {
      for (let i = 0; i < 2; i++) {
        const { phase } = flow;
        if (phase.k !== 'curtain') throw new Error(phase.k);
        order.push(phase.side);
        ({ flow } = run(flow, [open, lock(phase.side)]));
      }
      ({ flow } = run(flow, [play, settled(), next]));
    }
    expect(order).toEqual([0, 1, 1, 0, 0, 1]);
  });

  it('lets a single replacement be chosen in the open', () => {
    let { flow } = run(startFlow(0), [open, lock(0), open, lock(1), play, settled(true, false)]);
    expect(flow.phase).toEqual({ k: 'send', side: 0, private: false });
    const step = run(flow, [send(0, 2)]);
    expect(step.commands).toEqual([{ t: 'send', sends: [2, null] }]);
    // Fainted again on the way in (hazards).
    ({ flow } = run(step.flow, [settled(true, false)]));
    expect(flow.phase).toEqual({ k: 'send', side: 0, private: false });
    ({ flow } = run(flow, [send(0, 1), settled(), next]));
    expect(flow.phase).toEqual({ k: 'curtain', side: 0, for: 'pick' });
  });

  it('hides two replacements from each other', () => {
    const start = run(startFlow(0), [open, lock(0), open, lock(1), play, settled(true, true)]);
    expect(start.flow.phase).toEqual({ k: 'review' });
    let { flow } = run(start.flow, [next]);
    let commands: readonly Command[];
    expect(flow.phase).toEqual({ k: 'curtain', side: 1, for: 'send' });
    ({ flow, commands } = run(flow, [open, send(1, 0)]));
    expect(commands).toEqual([]);
    expect(flow.phase).toEqual({ k: 'curtain', side: 0, for: 'send' });
    ({ flow, commands } = run(flow, [open, send(0, 2), play]));
    expect(commands).toEqual([{ t: 'send', sends: [2, 0] }]);
    expect(flow.sends).toEqual([null, null]);
  });

  it('ignores whatever does not fit the phase', () => {
    const flow = startFlow(0);
    for (const input of [lock(0), send(0, 1), play, settled(), next])
      expect(advance(flow, input, RULES)).toEqual({ flow });
    const picking = run(flow, [open]).flow;
    expect(advance(picking, lock(1), RULES).flow).toBe(picking);
    const waiting = run(picking, [lock(0)]).flow;
    expect(advance(waiting, lock(0, move(3)), RULES).flow).toBe(waiting);
  });

  it('takes Terastallizing out of a choice when the rules do not allow it', () => {
    const { commands } = run(
      startFlow(1),
      [open, lock(1, move(0, true)), open, lock(0, move(1, true)), play],
      { tera: false },
    );
    expect(commands).toEqual([{ t: 'turn', actions: [move(1), move(0)] }]);
  });

  it('closes the curtain again when the page is hidden, keeping what is locked', () => {
    const { flow } = run(startFlow(0), [open, lock(0), open, { t: 'hide' }]);
    expect(flow.phase).toEqual({ k: 'curtain', side: 1, for: 'pick' });
    expect(run(flow, [open, lock(1), play]).commands).toHaveLength(1);
    const { flow: ready } = run(flow, [open, lock(1), { t: 'hide' }]);
    expect(ready.phase).toEqual({ k: 'ready' });
  });

  it('ends with the winner', () => {
    const { flow } = run(startFlow(0), [
      open,
      lock(0),
      open,
      lock(1),
      play,
      settled(false, true, 0),
    ]);
    expect(flow.phase).toEqual({ k: 'over', winner: 0 });
    expect(run(flow, [next, open, play]).flow).toBe(flow);
  });

  it('never starts a turn without both choices, whatever is pressed', () => {
    const rng = new SeededRng('chaos');
    const inputs: (() => FlowInput)[] = [
      () => open,
      () => play,
      () => next,
      () => ({ t: 'hide' }),
      () => lock(rng.chance(0.5) ? 0 : 1),
      () => send(rng.chance(0.5) ? 0 : 1, rng.int(0, 2)),
      () => settled(rng.chance(0.3), rng.chance(0.3)),
    ];
    let flow = startFlow(0);
    let done: SideIndex[] = [];
    let turns = 0;
    for (let i = 0; i < 5000; i++) {
      const before = flow;
      const input = rng.pick(inputs)();
      const step = advance(flow, input, RULES);
      flow = step.flow;
      if (input.t === 'lock' && flow !== before) done.push(input.side);
      if (step.run?.t !== 'turn') continue;
      expect([...done].sort()).toEqual([0, 1]);
      done = [];
      turns++;
    }
    expect(turns).toBeGreaterThan(20);
  });
});
