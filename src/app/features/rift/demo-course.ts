/**
 * What the address can ask for instead of a run: `?zone=`, `?boons=` and `?items=` play the rooms of
 * one zone for ever, `?probe=1` shows a full crowd for `tools/perf-rift.mjs`. A chunk of its own.
 */
import type { Assist, HeroSpec, RoomSpec } from '../../game/rift/types';
import { AREA_CAP, SHOT_CAP, type World } from '../../game/rift/world';
import type { Course } from './course';
import { DemoRun, demoBuild, demoHero, demoSpecies, demoWorld } from './demo';
import { DemoAttacks } from './demo-attacks';
import { FrameStats } from './frame-stats';
import type { RiftAddress } from './open-course';

/** The crowd the engine is built for. */
const PROBE_FOES = 80;

/** A crowd that walks and attacks without an end, while every frame is measured. */
class Probe implements Course {
  readonly resting = false;
  readonly over = false;
  /** The crowd has to stay. */
  readonly autoAttack = false;
  readonly meter = (window.riftStats = new FrameStats());
  private readonly attacks = new DemoAttacks(AREA_CAP, SHOT_CAP, 0);

  constructor(
    readonly zone: RoomSpec['zone'],
    readonly kit: HeroSpec,
  ) {}

  get species(): number[] {
    return demoSpecies(this.zone, this.kit.species);
  }

  next(): World {
    return demoWorld(this.zone, PROBE_FOES, this.kit);
  }

  ticked(w: World): void {
    this.attacks.tick(w);
  }

  leave(): void {}
}

export function demoCourse(
  { probe, zone, hero, boons, items }: RiftAddress,
  help: () => Assist,
): Course {
  const place = zone === '1' ? 1 : zone === '2' ? 2 : 0;
  const build = demoBuild(boons, items);
  if (probe === '1') return new Probe(place, demoHero(Number(hero), build));
  return new DemoRun(place, (assist) => demoHero(Number(hero), build, assist), help);
}
