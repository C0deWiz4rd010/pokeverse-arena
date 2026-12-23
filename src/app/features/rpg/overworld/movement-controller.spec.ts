import { describe, expect, it } from 'vitest';
import type { Direction } from '../../../game/rpg/rpg-types';
import type { StepResult } from '../rpg.service';
import { MovementController, type MovementTiming } from './movement-controller';
import { RUN_STEP_MS } from './motion';

function setup(timing: Partial<MovementTiming> = {}) {
  const state = { phase: 'overworld', x: 3, y: 3, dir: null as Direction | null, run: false, result: { moved: true, warped: false, grass: false } as StepResult };
  const log: string[] = [];
  const movement = new MovementController(
    {
      phase: () => state.phase,
      player: () => ({ x: state.x, y: state.y }),
      face: (d) => log.push(`face ${d}`),
      commitStep: () => {
        if (state.result.moved) state.x += state.result.hopped ? 2 : 1;
        return state.result;
      },
    },
    { next: () => state.dir, isRunning: () => state.run },
    { reduced: false, walkMs: 150, ...timing },
    { turned: (d) => log.push(`turned ${d}`), stepped: (a, b) => log.push(`stepped ${a.x}>${b.x}`) },
  );
  movement.snap();
  return { state, log, movement };
}

describe('MovementController', () => {
  it('faces, commits and glides one tile, then accepts the next step', () => {
    const { state, log, movement } = setup();
    state.dir = 'right';
    movement.update(0);
    expect(log).toEqual(['face right', 'turned right', 'stepped 3>4']);
    movement.update(75);
    expect([movement.tween.x, movement.tween.active]).toEqual([3.5, true]);
    state.dir = null;
    movement.update(150);
    expect([movement.tween.x, movement.tween.active, state.x]).toEqual([4, false, 4]);
  });

  it('starts the next step where the last one ended while the direction stays held', () => {
    const { state, movement } = setup();
    state.dir = 'right';
    movement.update(0);
    movement.update(160);
    expect(state.x).toBe(5);
    // 10 ms of the second step have already passed
    expect(movement.tween.x).toBeCloseTo(4 + 10 / 150);
  });

  it('keeps the 140 ms pause without a glide under reduced motion', () => {
    const { state, movement } = setup({ reduced: true, walkMs: 140 });
    state.dir = 'right';
    movement.update(0);
    expect(movement.tween.x).toBe(4);
    movement.update(139);
    expect(state.x).toBe(4);
    movement.update(140);
    movement.update(141);
    expect(state.x).toBe(5);
  });

  it('runs faster, and times a hop on its own only when told to', () => {
    const run = setup();
    run.state.dir = 'right';
    run.state.run = true;
    run.movement.update(0);
    run.state.dir = null;
    run.movement.update(RUN_STEP_MS);
    expect(run.movement.tween.active).toBe(false);
    for (const [hopMs, done] of [[260, false], [undefined, true]] as const) {
      const hop = setup({ hopMs });
      hop.state.dir = 'right';
      hop.state.result = { moved: true, warped: false, grass: false, hopped: true };
      hop.movement.update(0);
      hop.state.dir = null;
      hop.movement.update(150);
      expect(hop.movement.tween.active).toBe(!done);
    }
  });

  it('takes the stairs once per press', () => {
    const { state, movement, log } = setup();
    state.dir = 'right';
    state.result = { moved: false, warped: false, grass: false, deeper: true };
    movement.update(0);
    movement.update(200);
    movement.update(400);
    expect(log).toEqual(['face right', 'turned right']);
    state.dir = null;
    movement.update(401);
    state.dir = 'right';
    movement.update(402);
    expect(log).toHaveLength(4);
  });

  it('places the walker at once on a warp and stands still outside the overworld phase', () => {
    const { state, movement, log } = setup();
    state.dir = 'right';
    state.result = { moved: true, warped: true, grass: false };
    movement.update(0);
    expect([movement.tween.x, movement.tween.active]).toEqual([4, false]);
    state.phase = 'battle';
    log.length = 0;
    movement.update(1);
    expect(log).toEqual([]);
    state.x = 9;
    movement.snap();
    expect(movement.tween.x).toBe(9);
  });
});
