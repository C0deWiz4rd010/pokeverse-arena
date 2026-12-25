/** The landscape behind the expedition: meadow, cave or shore, and the camp in the meadow. */
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
// Two constants without imports; the Adventure stays out of this chunk.
import { CLOUD_TILE, SKY_DAY } from '../rpg/ui/sky';

export type Place = 'field' | 'cave' | 'shore';

/** Fetch the pictures of the other places (16 kB), so a run begun online has them offline too. */
export function keepPlaces(): void {
  for (const name of ['cave', 'beach']) new Image().src = `rpg/backdrops/${name}.png`;
}

/** Pure decoration: whatever it shows is also said in words. What lies on it is projected. */
@Component({
  selector: 'pv-safari-scene',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[attr.data-place]': 'place()',
    '[style.--sky]': 'sky',
    '[style.--clouds]': 'clouds',
    '[style.--range]': "'url(rpg/backdrops/mountains.png)'",
    '[style.--cave]': "'url(rpg/backdrops/cave.png)'",
    '[style.--beach]': "'url(rpg/backdrops/beach.png)'",
    '[style.--nature]': "'url(rpg/sheets/nature.png)'",
    '[style.--gear]': "'url(rpg/sheets/camp.png)'",
  },
  template: `
    <div class="land" aria-hidden="true">
      @if (place() === 'field') {
        <i class="clouds"></i>
        <i class="range"></i>
        <i class="wood far"></i>
        <i class="floor"></i>
        <i class="wood left"></i>
        <i class="wood right"></i>
        @if (camp()) {
          <i class="gear tent"></i>
          <i class="gear log"></i>
          <i class="gear pit"></i>
          <i class="flame"></i>
          <i class="gear barrel"></i>
        } @else {
          <i class="tuft one"></i>
          <i class="tuft two"></i>
          <i class="tuft three"></i>
        }
      } @else {
        <i class="cover"></i>
      }
    </div>
    <ng-content />
  `,
  styleUrl: './scene.scss',
})
export class SafariSceneComponent {
  readonly place = input<Place>('field');
  /** Put up the tent; only in the meadow. */
  readonly camp = input(false);

  protected readonly sky = SKY_DAY;
  protected readonly clouds = CLOUD_TILE;
}
