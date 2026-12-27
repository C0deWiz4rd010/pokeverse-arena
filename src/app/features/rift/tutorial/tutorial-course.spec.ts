import { encodeInput } from '../../../game/rift/input';
import { TICK_RATE } from '../../../game/rift/fixed';
import { EVENT_SIZE, H, outcome, stepWorld, type World } from '../../../game/rift/world';
import { EV, YOU } from '../../../game/rift/events';
import { AREA_SHAPE } from '../../../game/rift/codes';
import { LESSON_STEPS } from './lesson';
import { TutorialCourse } from './tutorial-course';

const STILL = encodeInput({ angle: 0, moving: false, dodge: false, attacks: 0 });
const walk = (angle: number) => encodeInput({ angle, moving: true, dodge: false, attacks: 0 });
const ROLL = encodeInput({ angle: 0, moving: false, dodge: true, attacks: 0 });
const press = (slot: number) =>
  encodeInput({ angle: 0, moving: false, dodge: false, attacks: 1 << slot });
/** Longer than anybody reads. */
const AGES = 60 * TICK_RATE;

describe('The tutorial', () => {
  let course: TutorialCourse;
  let w: World;
  /** You have been hit since the last look. */
  let hits: number;

  beforeEach(() => {
    course = new TutorialCourse();
    w = course.next();
    hits = 0;
  });

  function tick(input = STILL, times = 1): void {
    for (let n = 0; n < times; n++) {
      stepWorld(w, input);
      for (let at = 0; at < w.evN * EVENT_SIZE; at += EVENT_SIZE) {
        if ((w.ev[at] === EV.hit || w.ev[at] === EV.crit) && w.ev[at + 1] === YOU) hits++;
      }
      course.ticked(w);
    }
  }
  function until(done: () => boolean, input = STILL): void {
    for (let n = 0; n < AGES && !done(); n++) tick(input);
    expect(done()).toBe(true);
  }
  /** Whether somebody else than you was hit in this tick. */
  function hitsFoe(): boolean {
    for (let at = 0; at < w.evN * EVENT_SIZE; at += EVENT_SIZE) {
      if ((w.ev[at] === EV.hit || w.ev[at] === EV.crit) && w.ev[at + 1] !== YOU) return true;
    }
    return false;
  }
  const step = () => course.lesson.step();
  const warned = () =>
    w.area.shape.some(
      (shape, i) => shape === AREA_SHAPE.circle && w.area.owner[i] !== 0 && w.area.windup[i]! > 0,
    );
  /** As a player does: towards the foe, and attack 1 again and again. */
  const toAttack = () => until(() => step() === 'attack', walk(0));
  function hitFoe(): void {
    const foe = w.foe.kind.findIndex((kind) => kind !== 0);
    for (let n = 0; n < AGES && step() === 'attack'; n++) {
      const isRight = w.foe.x[foe]! > w.h[H.x]!;
      const isNear = Math.abs(w.foe.x[foe]! - w.h[H.x]!) < 1500;
      tick(isNear && n % 2 ? press(0) : walk(isRight ? 0 : 128));
    }
    expect(step()).toBe('dodge');
  }
  function roll(input = ROLL): void {
    until(warned);
    tick(input);
    until(() => step() === 'second');
  }

  it('waits at every step for as long as you like', () => {
    const waits = () => {
      const now = step();
      tick(STILL, AGES);
      expect([step(), outcome(w), course.over]).toEqual([now, 'running', false]);
      expect(w.h[H.hp]).toBe(w.h[H.maxHp]);
    };
    waits();
    toAttack();
    waits();
    hitFoe();
    waits();
    expect(hits).toBe(0);
    roll();
    waits();
  });

  it('does not count a hit from far away: you have to walk up to the foe first', () => {
    toAttack();
    let far = 0;
    // On touch the first attack goes off by itself, again and again.
    for (let n = 0; n < AGES; n++) {
      tick(press(0));
      if (hitsFoe()) far++;
    }
    expect(far).toBeGreaterThan(0);
    expect(step()).toBe('attack');
    hitFoe();
  });

  it('is over after the second attack, and then come the cards', () => {
    toAttack();
    hitFoe();
    roll();
    // The first one is known already.
    tick(press(0));
    tick(STILL, 30);
    expect(step()).toBe('second');
    until(() => step() === 'card', press(2));
    expect([course.over, course.resting]).toEqual([false, false]);
    until(() => course.over);
    expect(course.resting).toBe(true);
    expect(LESSON_STEPS.at(-1)).toBe(step());
    expect(hits).toBe(0);
  });

  it('asks for a roll again when you walk out of the warning', () => {
    toAttack();
    hitFoe();
    until(warned);
    until(() => course.lesson.note() === 'walked', walk(64));
    expect([step(), hits]).toEqual(['dodge', 0]);
    // You stand at the wall now, so it has to be back into the meadow.
    roll(encodeInput({ angle: 192, moving: true, dodge: true, attacks: 0 }));
    expect(course.lesson.note()).toBeNull();
  });

  it('hurts nobody for long who rolls and comes back into it', () => {
    toAttack();
    hitFoe();
    until(warned);
    const i = w.area.shape.findIndex((shape, n) => shape !== 0 && w.area.windup[n]! > 0);
    const [x, y] = [w.area.x[i]!, w.area.y[i]!];
    tick(ROLL);
    tick(STILL, 20);
    for (let n = 0; n < 60; n++) {
      // Back to the middle, as if somebody had walked there.
      w.h[H.x] = x;
      w.h[H.y] = y;
      tick();
    }
    expect([hits, course.lesson.note(), step()]).toEqual([1, 'hit', 'dodge']);
    expect(w.h[H.hp]).toBe(w.h[H.maxHp]);
    tick(STILL, 60);
    roll();
  });

  it('has its foe where every screen shows it, and it never comes nearer', () => {
    // From every corner of the meadow.
    for (const angle of [0, 64, 128, 192, 32, 160]) {
      course = new TutorialCourse();
      w = course.next();
      until(() => step() === 'attack', walk(angle));
      const foe = w.foe.kind.findIndex((kind) => kind !== 0);
      const [x, y] = [w.foe.x[foe]!, w.foe.y[foe]!];
      expect(Math.abs(x - w.h[H.x]!)).toBeLessThan(4.75 * 1024);
      expect(y).toBe(w.h[H.y]);
      tick(STILL, 300);
      expect([w.foe.x[foe], w.foe.y[foe]]).toEqual([x, y]);
    }
  });
});
