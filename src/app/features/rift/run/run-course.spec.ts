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
  course.leave(world);
}

describe('RunCourse', () => {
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
