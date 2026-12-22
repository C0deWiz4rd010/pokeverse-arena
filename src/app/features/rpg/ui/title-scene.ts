import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { PRESET_LOOKS } from '../../../game/rpg/trainer/cast-looks';
import type { TrainerLook } from '../../../game/rpg/trainer/look';
import { CLOUD_TILE, SKY_DAY } from './sky';
import { WalkerComponent } from './walker';

/** The title screen's landscape: three layers drifting at their own pace behind a walking hero. */
@Component({
  selector: 'pv-title-scene',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [WalkerComponent],
  // bound here, not in the styles: the pictures are served files, not bundled ones
  host: {
    'aria-hidden': 'true',
    '[style.--sky]': 'sky',
    '[style.--far]': 'clouds',
    '[style.--mid]': "'url(rpg/backdrops/mountains.png)'",
  },
  template: `
    <span class="far"></span>
    <span class="mid"></span>
    <span class="ground"></span>
    <pv-walker [look]="hero()" facing="right" />
  `,
  styles: `
    :host {
      position: absolute;
      inset: 0;
      overflow: hidden;
      border-radius: inherit;
    }
    span {
      position: absolute;
      left: 0;
      image-rendering: pixelated;
      background-repeat: repeat-x;
      background-position: left bottom;
    }
    /* each layer is one tile wider than the scene, so it can slide by a tile and start over */
    :host { background: var(--sky); }
    /* small clouds low enough to pass between the title and the mountains */
    .far { bottom: calc(24% + 74px); height: 64px; width: calc(100% + 384px); background-image: var(--far); background-size: 384px 64px; opacity: 0.85; }
    .mid { bottom: 24%; height: 124px; width: calc(100% + 224px); background-image: var(--mid); background-size: 224px 124px; }
    .ground {
      bottom: 0;
      height: 25%;
      width: calc(100% + 64px);
      background:
        repeating-linear-gradient(90deg, rgba(255, 255, 255, 0.1) 0 6px, transparent 6px 32px) 0 62% / 64px 4px repeat-x,
        linear-gradient(180deg, #6ab04c 0 14%, #4f9341 14% 46%, #d9b375 46% 80%, #4f9341 80%);
    }
    pv-walker { position: absolute; left: calc(50% - 24px); bottom: 6%; --walker: 48px; filter: drop-shadow(0 4px 0 rgba(0, 0, 0, 0.3)); }
    @media (prefers-reduced-motion: no-preference) {
      .far { animation: far 180s linear infinite; }
      .mid { animation: mid 26s linear infinite; }
      .ground { animation: ground 1.1s linear infinite; }
    }
    @keyframes far { to { transform: translateX(-384px); } }
    @keyframes mid { to { transform: translateX(-224px); } }
    @keyframes ground { to { transform: translateX(-64px); } }
  `,
})
export class TitleSceneComponent {
  protected readonly sky = SKY_DAY;
  protected readonly clouds = CLOUD_TILE;
  readonly hero = input<TrainerLook>(PRESET_LOOKS.boy);
}
