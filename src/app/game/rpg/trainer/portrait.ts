/** A trainer's face, 36×36, composed from shapes in the same colours as the walking figure. Pure. */
import type { Grid } from './grid';
import type { Eyes, Mouth, TrainerLook } from './look';
import { PORTRAIT_HAIR } from './portrait-hair';
import { PORTRAIT_HATS } from './portrait-hats';
import { FLAT, HEADROOM, Picture, box, column, dot, poly, span, type Layer } from './portrait-layer';

export { PORTRAIT_SIZE } from './portrait-layer';

function body(p: Picture, look: TrainerLook): void {
  const shoulders = [[14, 24], [22, 24], [27, 28], [31, 31], [33, 37], [3, 37], [5, 31], [9, 28]] as const;
  if (look.top === 'swim') {
    p.add((l) => poly(l, shoulders, 's'));
    p.add((l) => {
      box(l, 10, 31, 25, 36, 'j');
      box(l, 10, 26, 12, 31, 'j');
      box(l, 23, 26, 25, 31, 'j');
      span(l, 33, 14, 21, 'a');
    });
  } else {
    p.add((l) => poly(l, shoulders, 'j'));
    if (look.top === 'dress') {
      p.add((l) => poly(l, [[12, 27], [24, 27], [21, 31], [18, 30], [15, 31]], 'w'), FLAT);
      p.add((l) => span(l, 34, 9, 26, 'a'), FLAT);
    } else if (look.top === 'tee') {
      p.add((l) => poly(l, [[13, 26], [23, 26], [21, 30], [15, 30]], 't'), FLAT);
      p.add((l) => {
        span(l, 33, 12, 23, 'a');
        span(l, 34, 12, 23, 'a');
        for (const x of [8, 27]) box(l, x, 31, x, 36, 'J');
      }, FLAT);
    } else if (look.top === 'robe') {
      p.add((l) => poly(l, [[13, 26], [23, 26], [18, 33]], 't'), FLAT);
      p.add((l) => {
        poly(l, [[12, 25], [15, 25], [24, 36], [20, 36]], 'J');
        poly(l, [[24, 25], [21, 25], [16, 31], [18, 33]], 'J');
        box(l, 7, 34, 28, 35, 'a');
      }, FLAT);
    } else {
      p.add((l) => poly(l, [[14, 26], [22, 26], [20, 37], [16, 37]], 't'), FLAT);
      const lapels = (l: Layer): void => {
        poly(l, [[12, 25], [15, 25], [17, 30], [14, 37], [11, 37], [10, 30]], 'J');
        poly(l, [[24, 25], [21, 25], [19, 30], [22, 37], [25, 37], [26, 30]], 'J');
      };
      if (look.top === 'coat') {
        p.add(lapels, FLAT);
        p.add((l) => {
          dot(l, 12, 33, 'a');
          dot(l, 23, 33, 'a');
        }, FLAT);
      } else {
        p.add(lapels);
        p.add((l) => {
          poly(l, [[11, 25], [15, 26], [16, 29], [12, 29]], 'j');
          poly(l, [[25, 25], [21, 26], [20, 29], [24, 29]], 'j');
        }, { shade: false });
      }
    }
  }
  if (look.pack) {
    p.add((l) => {
      box(l, 8, 28, 9, 35, 'r');
      box(l, 26, 28, 27, 35, 'q');
    }, { shade: false });
  }
  p.add((l) => column(l, 23, [3, 3, 3, 2], 'S'), FLAT);
}

/** Eyes at columns 12 and 21, with brows and lashes for the mood. */
function eyes(l: Layer, mood: Eyes): void {
  [12, 21].forEach((x, side) => {
    const right = side === 1;
    if (mood === 'happy') {
      span(l, 16, x, x + 2, 'k');
      dot(l, x - 1, 17, 'k');
      dot(l, x + 3, 17, 'k');
    } else {
      const top = mood === 'stern' ? 16 : 14;
      span(l, top, x - (right ? 0 : 1), x + 2 + (right ? 1 : 0), 'k');
      box(l, x, top + 1, x + 2, 18, 'k');
      dot(l, x, top + 1, 'w');
      if (top === 14) {
        dot(l, x, 15, 'w');
        dot(l, x, 16, 'w');
        span(l, 17, x + 1, x + 2, 'e');
        dot(l, x + 1, 18, 'e');
      }
    }
    if (mood === 'stern') {
      // brows slanting down towards the nose
      const inner = right ? x - 1 : x + 3;
      const step = right ? 1 : -1;
      for (let i = 0; i < 5; i++) dot(l, inner + step * i, i < 2 ? 15 : i < 4 ? 14 : 13, 'H');
    } else {
      span(l, mood === 'happy' ? 13 : 12, x - (right ? 0 : 1), x + 2, 'H');
    }
  });
}

function mouth(l: Layer, kind: Mouth): void {
  if (kind === 'smile') {
    span(l, 22, 16, 19, 'M');
    dot(l, 15, 21, 'M');
    dot(l, 20, 21, 'M');
  } else if (kind === 'grin') {
    span(l, 21, 15, 20, 'k');
    span(l, 22, 16, 19, 'w');
    span(l, 23, 16, 19, 'M');
  } else span(l, 22, 16, 19, 'M');
}

function head(p: Picture, look: TrainerLook): void {
  const ears = PORTRAIT_HAIR[look.hair].ears !== false;
  if (ears) {
    p.add((l) => {
      [6, 5, 5, 6].forEach((x, i) => span(l, 15 + i, x, 8, 's'));
      [29, 30, 30, 29].forEach((x, i) => span(l, 15 + i, 27, x, 'S'));
    }, { shade: false });
  }
  p.add((l) => column(l, 5, [6, 8, 9, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 9, 9, 8, 7, 5], 's'));
  p.add((l) => {
    eyes(l, look.eyes);
    span(l, 20, 9, 11, 'm');
    span(l, 20, 24, 26, 'm');
    dot(l, 18, 19, 'S');
    dot(l, 17, 19, 'S');
    mouth(l, look.mouth);
  }, FLAT);
  if (look.beard) {
    p.add((l) => poly(l, [[8, 17], [11, 20], [14, 19], [22, 19], [25, 20], [28, 17], [27, 24], [22, 29], [14, 29], [9, 24]], 'n'));
    p.add((l) => mouth(l, look.mouth), FLAT);
  }
  if (look.glasses) {
    p.add((l) => {
      for (const x of [10, 20]) {
        span(l, 13, x, x + 5, 'g');
        span(l, 19, x, x + 5, 'g');
        box(l, x, 13, x, 19, 'g');
        box(l, x + 5, 13, x + 5, 19, 'g');
      }
      span(l, 15, 16, 19, 'g');
    }, FLAT);
  }
}

export function composePortrait(look: TrainerLook): Grid {
  const p = new Picture();
  const hair = PORTRAIT_HAIR[look.hair];
  const hat = look.hat === 'none' ? null : PORTRAIT_HATS[look.hat];
  const crop = hat?.crop ?? 0;
  const cropped =
    (paint: (l: Layer) => void) =>
    (l: Layer): void => {
      paint(l);
      if (crop) for (let y = 0; y < crop + HEADROOM; y++) l[y]!.fill('');
    };
  // a hood swallows everything behind the head but the long ends
  if (hair.back && look.hat !== 'hood') p.add(cropped(hair.back));
  body(p, look);
  head(p, look);
  if (hair.stubble) p.add(cropped(hair.stubble), FLAT);
  if (hair.front) p.add(cropped(hair.front));
  if (look.hair === 'twin') {
    p.add((l) => {
      box(l, 5, 13, 7, 15, 'a');
      box(l, 28, 13, 30, 15, 'a');
    }, { shade: false });
  }
  hat?.paint(p);
  return p.grid();
}
