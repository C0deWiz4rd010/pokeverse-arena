import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { I18nText } from '../../../core/i18n/i18n-params';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon/icon';
import type { IconName } from '../../../core/ui/icon/icons.data';

/** How far the set of a family is once the card is taken. */
export interface SetView {
  /** Different boons of the family by then, and how many the next step needs. */
  readonly have: number;
  readonly goal: 2 | 4;
  /** `new`: this card completes it. `have`: it was complete before. `open`: some are missing. */
  readonly step: 'open' | 'new' | 'have';
  readonly text: I18nText;
}

/** Everything that can stand on a card; most cards leave some of it out. */
export interface Face {
  readonly icon: IconName;
  readonly name: string;
  /** Which attack it is about. */
  readonly part?: string | null;
  /** The place an item takes: they are few, and it cannot be given back. */
  readonly place?: I18nText | null;
  /** Said in words, because a star alone does not tell a new boon from a better one. */
  readonly rank?: I18nText | null;
  readonly text?: I18nText | null;
  /** What holds it back, or what else is good to know. */
  readonly limit?: I18nText | null;
  readonly set?: SetView | null;
}

/** The face of a card: doors, boons, items, heals and answers all look like this. */
@Component({
  selector: 'pv-rift-face',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, TranslatePipe],
  templateUrl: './face.html',
  styleUrl: './face.scss',
})
export class RiftFaceComponent {
  readonly face = input.required<Face>();

  protected readonly dots = computed(() => {
    const set = this.face().set;
    return set ? Array.from({ length: set.goal }, (_, i) => i < set.have) : [];
  });
}
