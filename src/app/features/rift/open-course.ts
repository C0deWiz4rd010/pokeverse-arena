import type { Assist } from '../../game/rift/types';
import type { Course } from './course';

/** What the address says; everything in it is optional, and nonsense counts as missing. */
export interface RiftAddress {
  readonly seed?: string;
  readonly hero?: string;
  readonly probe?: string;
  readonly zone?: string;
  readonly boons?: string;
  readonly items?: string;
}

/** Whether it names something that only a demo has, and not a run. */
export function isDemo({ probe, zone, boons, items }: RiftAddress): boolean {
  return [probe, zone, boons, items].some((part) => part !== undefined);
}

export async function openTutorial(): Promise<Course> {
  const { TutorialCourse } = await import('./tutorial/tutorial-course');
  return new TutorialCourse();
}

/** `help` is asked whenever a room begins. */
export async function openDemo(address: RiftAddress, help: () => Assist): Promise<Course> {
  const { demoCourse } = await import('./demo-course');
  return demoCourse(address, help);
}
