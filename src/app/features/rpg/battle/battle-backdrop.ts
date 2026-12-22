import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { BACKDROP_SIZE, type Backdrop, type BackdropLayer } from '../../../game/rpg/backdrops';
import { CLOUD_TILE, SKY_DAY } from '../ui/sky';

interface LayerView {
  readonly url: string;
  readonly loop: boolean;
  readonly width: number;
  readonly height: number;
  readonly bottom: number;
}

/** 64x48 crops of `rpg/sheets/nature.png`: the three-tree groups. */
const PINES = [0, 32] as const;
const OAKS = [64, 32] as const;
const DEAD = [0, 80] as const;

const treeRow = (kinds: readonly (readonly [number, number])[]) =>
  Array.from({ length: 14 }, (_, i) => ({ x: kinds[i % kinds.length]![0], y: kinds[i % kinds.length]![1] }));

/** Screen pixels per picture pixel for the repeating layers (a whole number keeps the art crisp). */
const SCALE: Partial<Record<BackdropLayer['image'], number>> = { mountains: 4, desert: 4 };

/** Draws a {@link Backdrop} behind the fighters: picture layers, a room, ground, light, weather. */
@Component({
  selector: 'pv-battle-backdrop',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[attr.data-kind]': 'scene().kind',
    '[attr.data-scenery]': 'scene().key',
    '[attr.data-ground]': 'scene().ground',
    '[attr.data-light]': 'scene().light',
    '[attr.data-weather]': 'scene().weather',
    '[style.--accent-room]': 'scene().accent ?? null',
    '[style.--sky]': 'sky',
    '[style.--clouds]': 'clouds',
    '[style.--nature]': "'url(rpg/sheets/nature.png)'",
  },
  template: `
    @if (scene().sky) {
      <span class="sky"></span>
      @if (!scene().trees) { <span class="clouds"></span> }
    }
    @if (scene().trees) {
      @for (row of rows(); track $index) {
        <span class="wood" [class.far]="$index === 0">
          @for (t of row; track $index) { <i [style.--x]="t.x" [style.--y]="t.y"></i> }
        </span>
      }
    }
    @for (l of layers(); track $index) {
      @if (l.loop) {
        <span
          class="layer loop"
          [style.background-image]="l.url"
          [style.--tw.px]="l.width"
          [style.--th.px]="l.height"
          [style.bottom.%]="l.bottom"
        ></span>
      } @else {
        <span class="layer cover" [style.background-image]="l.url"></span>
      }
    }
    @switch (scene().kind) {
      @case ('room') { <span class="wall"></span><span class="window left"></span><span class="window right"></span><span class="boards"></span> }
      @case ('gym') { <span class="wall"></span><span class="banner left"></span><span class="banner right"></span><span class="court"></span> }
      @case ('league') { <span class="wall"></span><span class="pillar one"></span><span class="pillar two"></span><span class="pillar three"></span><span class="pillar four"></span><span class="boards"></span><span class="runner"></span> }
    }
    @if (scene().floor) { <span class="floor"></span> }
    @if (scene().light === 'night' && scene().tint.alpha > 0) { <span class="stars"></span> }
    <span class="tint" [style.background]="scene().tint.color" [style.opacity]="scene().tint.alpha"></span>
    @if (scene().light === 'night' && scene().tint.alpha > 0) { <span class="moon"></span> }
    @if (scene().weather !== 'none') { <span class="precip"></span> }
  `,
  styleUrl: './battle-backdrop.scss',
})
export class BattleBackdropComponent {
  readonly scene = input.required<Backdrop>();
  protected readonly sky = SKY_DAY;
  protected readonly clouds = CLOUD_TILE;
  protected readonly rows = computed(() =>
    this.scene().key === 'marsh'
      ? [treeRow([PINES, DEAD]), treeRow([DEAD, PINES, PINES])]
      : [treeRow([PINES, PINES, OAKS]), treeRow([OAKS, PINES])],
  );
  protected readonly layers = computed<LayerView[]>(() =>
    this.scene().layers.map((l) => {
      const [w, h] = BACKDROP_SIZE[l.image];
      const k = SCALE[l.image] ?? 4;
      return {
        url: `url(rpg/backdrops/${l.image}.png)`,
        loop: l.mode === 'loop',
        width: w * k,
        height: h * k,
        bottom: l.bottom ?? 0,
      };
    }),
  );
}
