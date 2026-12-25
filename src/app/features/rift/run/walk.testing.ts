/** For specs only: gets a run to where it is needed, without a fight. */
import type { RiftState } from '../../../game/rift/types';
import type { RiftRun } from './rift-run';

export const CLEARED = { t: 'cleared', hp: 50, revived: false, ticks: 100, kills: 5 } as const;

/** Takes first cards and second answers until `phase` comes, through the door that leads there. */
export function walkTo(run: RiftRun, phase: RiftState['phase']): RiftRun {
  for (let n = 0; n < 99 && run.state().phase !== phase; n++) {
    const { phase: now, room } = run.state();
    const doors: readonly string[] = run.map.doors[room + 1] ?? [];
    if (now === 'room') run.act(CLEARED);
    else if (now === 'offer') run.act({ t: 'pick', i: 0 });
    else if (now === 'fork') run.act({ t: 'door', i: Math.max(0, doors.indexOf(phase)) });
    else if (now === 'riddle') run.act({ t: 'answer', i: 1 });
    else run.act({ t: 'skip' });
  }
  if (run.state().phase !== phase) throw new Error(`no ${phase} in this run`);
  return run;
}
