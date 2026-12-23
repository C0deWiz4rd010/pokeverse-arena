import type { Direction, NpcDef } from '../rpg-types';

interface TrainerSpec {
  readonly name: string;
  readonly at: readonly [x: number, y: number];
  readonly facing: Direction;
  readonly sprite: string;
  readonly team: readonly (readonly [species: string, level: number])[];
  readonly reward: number;
  readonly intro: string;
  readonly defeat: string;
  /** Tiles of line of sight; without it the trainer only fights when spoken to. */
  readonly sight?: number;
}

/** A trainer of the second wave; the once-only flag comes from the first name. */
export function trainerNpc({ name, at: [x, y], facing, sprite, team, reward, intro, defeat, sight }: TrainerSpec): NpcDef {
  const flag = `beat-${name.split(' ').at(-1)!.toLowerCase()}-b4`;
  return {
    id: name,
    x,
    y,
    facing,
    sprite,
    kind: 'trainer',
    script: [],
    trainer: { name, team: team.map(([species, level]) => ({ species, level })), reward, intro, defeat, flag, sight },
  };
}
