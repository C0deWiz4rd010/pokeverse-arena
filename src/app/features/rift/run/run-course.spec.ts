import { NO_HELP } from '../../../game/rift/help';
import type { Assist } from '../../../game/rift/types';
import { H, type World } from '../../../game/rift/world';
import { startRun } from './rift-run';
import { LOOK_BACK, RunCourse } from './run-course';

const CLEARED = 1;
const DOWN = 2;

function end(course: RunCourse, world: World, how: number): void {
  world.h[H.outcome] = how;
  for (let n = 0; n < LOOK_BACK; n++) {
    expect(course.over).toBe(false);
    course.ticked(world);
  }
  expect(course.over).toBe(true);
}

describe('RunCourse', () => {
  it('lets warnings and damage count from the next room, and only then remembers them', () => {
    const run = startRun('a');
    let help: Assist = NO_HELP;
    const course = new RunCourse(run, () => help);
    const first = course.next();
    help = { tempo: 100, warnPct: 160, damagePct: 40 };
    course.ticked(first);
    expect(run.state().eased).toEqual(NO_HELP);
    end(course, first, CLEARED);
    run.act({ t: 'pick', i: 0 });
    run.act({ t: 'door', i: 0 });
    const { room, hero } = course.next();
    expect([first.room.warnPct, room.warnPct]).toEqual([100, 160]);
    expect(hero.mods.takenPct).toBeLessThan(first.hero.mods.takenPct);
    // Switched off again it still belongs to the result.
    help = NO_HELP;
    expect(run.state()).toMatchObject({ assist: { damagePct: 40 }, eased: { damagePct: 40 } });
  });

  it('remembers a slower tempo with the first tick, and help nobody used never', () => {
    const run = startRun('a');
    let help: Assist = { tempo: 70, warnPct: 160, damagePct: 40 };
    const course = new RunCourse(run, () => help);
    help = NO_HELP;
    const world = course.next();
    expect(run.state().eased).toEqual(NO_HELP);
    help = { ...NO_HELP, tempo: 85 };
    course.ticked(world);
    help = NO_HELP;
    course.ticked(world);
    expect(run.state()).toMatchObject({ assist: NO_HELP, eased: { ...NO_HELP, tempo: 85 } });
  });

  it('forgets a slower tempo that was put away again in the countdown', () => {
    const run = startRun('a');
    let help: Assist = { tempo: 70, warnPct: 130, damagePct: 70 };
    const course = new RunCourse(run, () => help);
    const world = course.next();
    help = { ...help, tempo: 100 };
    course.ticked(world);
    // The other two are in the room already.
    const used = { tempo: 100, warnPct: 130, damagePct: 70 };
    expect(run.state()).toMatchObject({ assist: used, eased: used });
  });

  it('ends a room a moment after its last foe', () => {
    const course = new RunCourse(startRun('a'));
    const world = course.next();
    for (let n = 0; n < 500; n++) course.ticked(world);
    expect(course.over).toBe(false);
    end(course, world, CLEARED);
    expect(course.resting).toBe(true);
  });

  it('takes HP, time, foes and the one second chance out of the fight, and into the next one', () => {
    const run = startRun('a');
    const course = new RunCourse(run);
    const world = course.next();
    world.h[H.hp] = 37;
    world.h[H.tick] = 600;
    world.h[H.kills] = 12;
    world.h[H.revived] = 1;
    end(course, world, CLEARED);
    expect(run.state()).toMatchObject({ hp: 37, ticks: 600, kills: 12, revived: true });
    run.act({ t: 'pick', i: 0 });
    run.act({ t: 'door', i: 0 });
    const { h, room } = course.next();
    expect([room.room, h[H.hp], h[H.revived]]).toEqual([1, run.state().hp, 1]);
    expect(course.over).toBe(false);
  });

  it('ends the run when you go down', () => {
    const run = startRun('a');
    const course = new RunCourse(run);
    end(course, course.next(), DOWN);
    expect(run.state()).toMatchObject({ phase: 'end', won: false, hp: 0 });
  });

  it.each([
    ['cleared', CLEARED, { phase: 'offer', hp: 37, ticks: 600, kills: 12 }],
    ['down', DOWN, { phase: 'end', hp: 0, ticks: 600, kills: 12 }],
  ])('tells the run in the very tick that it is %s, and only once', (_, how, state) => {
    const run = startRun('a');
    let help: Assist = NO_HELP;
    const course = new RunCourse(run, () => help);
    const world = course.next();
    world.h[H.hp] = 37;
    world.h[H.tick] = 600;
    world.h[H.kills] = 12;
    world.h[H.outcome] = how;
    course.ticked(world);
    expect(run.state()).toMatchObject(state);
    expect(course.over).toBe(false);
    // Whoever changes the tempo now has not used it.
    const before = run.state();
    help = { ...NO_HELP, tempo: 70 };
    for (let n = 1; n < LOOK_BACK; n++) course.ticked(world);
    expect([course.over, run.state()]).toEqual([true, before]);
  });

  it('knows the next zone while the cards after a boss are still there', () => {
    const run = startRun('a');
    const course = new RunCourse(run);
    for (let n = 0; n < 40 && run.state().room < 4; n++) {
      if (run.state().phase === 'room') {
        run.act({ t: 'cleared', hp: 99, revived: false, ticks: 1, kills: 1 });
        expect(course.zone).toBe(0);
      } else if (!run.act({ t: 'pick', i: 0 }) && !run.act({ t: 'door', i: 0 }))
        if (!run.act({ t: 'skip' })) run.act({ t: 'answer', i: 0 });
    }
    expect(course.next().room).toMatchObject({ kind: 'boss', boss: 'snorlax', waves: [] });
    // Its picture is loaded with those of the zone.
    expect(course.species).toContain(143);
    const before = course.species;
    run.act({ t: 'cleared', hp: 99, revived: false, ticks: 1, kills: 1 });
    expect(run.state()).toMatchObject({ phase: 'offer', room: 4 });
    expect(course.zone).toBe(1);
    expect(course.species).not.toEqual(before);
    expect(course.species[0]).toBe(25);
  });
});
