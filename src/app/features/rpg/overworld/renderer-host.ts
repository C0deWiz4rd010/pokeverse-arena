import { inject } from '@angular/core';
import { RpgService } from '../rpg.service';
import { HapticsService } from '../../../core/haptics/haptics.service';
import { SfxService } from '../../../core/audio/sfx.service';
import { INPUT_HUB } from '../../../core/input/input-hub';
import { OverworldInput } from './input';
import type { MovementWorld } from './movement-controller';

/** The input and the walkable world a renderer needs, wired to the game. Injection context only. */
export function injectOverworld(): { input: OverworldInput; world: MovementWorld } {
  const svc = inject(RpgService);
  const haptics = inject(HapticsService);
  const sfx = inject(SfxService);
  const input = new OverworldInput(
    {
      phase: () => svc.phase(),
      interact: () => svc.interact(),
      openMenu: () => svc.openMenu(),
      openMap: () => svc.openMap(),
      fire: (p) => { haptics.fire(p); sfx.play(p === 'select' ? 'select' : 'tap'); },
    },
    inject(INPUT_HUB),
  );
  const world: MovementWorld = {
    phase: () => (svc.approach() ? 'approach' : svc.phase()),
    player: () => svc.player(),
    face: (dir) => svc.face(dir),
    commitStep: (dir) => svc.commitStep(dir),
  };
  return { input, world };
}

/** Before a renderer is hidden: hand back the focus, so nothing invisible keeps it. */
export function blurWithin(el: HTMLElement): void {
  const at = document.activeElement;
  if (at instanceof HTMLElement && el.contains(at)) at.blur();
}
