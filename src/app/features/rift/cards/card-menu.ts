import { Injectable, signal } from '@angular/core';

/** Whether the pause menu is open over a page of cards, where no fight has to stand still for it. */
@Injectable()
export class CardMenu {
  readonly open = signal(false);
}
