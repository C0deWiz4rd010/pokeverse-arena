import { ChangeDetectionStrategy, Component, ViewEncapsulation } from '@angular/core';

/**
 * What lies in the place of the fight while there is something to choose. It scrolls by itself,
 * because the page behind it allows no touch gesture at all. Its styles hold for every page of cards in
 * it, so that a door, a price and a boon look like one family and are described once.
 */
@Component({
  selector: 'pv-rift-layer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: '<ng-content />',
  styleUrl: './layer.scss',
})
export class RiftLayerComponent {}
