/** The attacks a foe is preparing: its areas whose wind-up still runs. */
import { OWNER, isBoss } from './codes';
import { EV, emit } from './events';
import { AREA_CAP, type World } from './layout';

export function isWindingUp({ area }: World, foe: number): boolean {
  for (let i = 0; i < AREA_CAP; i++) if (isWarning(area, i, foe)) return true;
  return false;
}

function isWarning(area: World['area'], i: number, foe: number): boolean {
  return (
    area.shape[i] !== 0 &&
    area.owner[i] === OWNER.foe &&
    area.source[i] === foe &&
    area.windup[i]! > 0
  );
}

/** Breaks off what a foe is preparing. Bosses go on. */
export function interrupt(w: World, foe: number): void {
  if (isBoss(w.foe.kind[foe]!)) return;
  let broken = false;
  for (let i = 0; i < AREA_CAP; i++) {
    if (!isWarning(w.area, i, foe)) continue;
    w.area.shape[i] = 0;
    broken = true;
  }
  if (broken) emit(w, EV.interrupt, foe, 0);
}

/** Takes away all areas of a foe that fell, so `source` always names somebody who is there. */
export function dropAreas({ area }: World, foe: number): void {
  for (let i = 0; i < AREA_CAP; i++) {
    if (area.owner[i] === OWNER.foe && area.source[i] === foe) area.shape[i] = 0;
  }
}
