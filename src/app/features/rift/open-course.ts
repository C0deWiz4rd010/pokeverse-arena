import type { Assist } from '../../game/rift/types';
import type { Course } from './course';
import { startRun } from './run/rift-run';
import { RunCourse } from './run/run-course';

/** What the address says; everything in it is optional, and nonsense counts as missing. */
export interface RiftAddress {
  readonly seed?: string;
  readonly hero?: string;
  readonly probe?: string;
  readonly zone?: string;
  readonly boons?: string;
  readonly items?: string;
}

/**
 * A run, or a demo as soon as the address names something that only a demo has. `help` is asked
 * whenever a room begins.
 */
export async function openCourse(address: RiftAddress, help: () => Assist): Promise<Course> {
  const { seed, hero, probe, zone, boons, items } = address;
  if ([probe, zone, boons, items].some((part) => part !== undefined)) {
    const { demoCourse } = await import('./demo-course');
    return demoCourse(address, help);
  }
  return new RunCourse(startRun(seed || undefined, Number(hero) || undefined), help);
}
