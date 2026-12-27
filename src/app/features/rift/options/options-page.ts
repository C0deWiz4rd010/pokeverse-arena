import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon/icon';
import { ModalDirective } from '../../../core/ui/modal/modal';
import { RadioGroupDirective } from '../../../core/ui/radio-group/radio-group';
import { HELP_STEPS } from '../../../game/rift/help';
import type { Assist } from '../../../game/rift/types';
import { AnyFingerDirective } from '../controls/any-finger';
import { ignoreRepeats } from '../controls/pause-dialog';
import { buzzFor } from '../rift-buzz';
import type { RiftOptions } from './options';
import { OptionsMenu } from './options-menu';
import { RiftOptionsService } from './options.service';

interface Row<K> {
  readonly key: K;
  readonly name: string;
  readonly text: string;
}
type Switch = 'auto' | 'swap' | 'buzz' | 'calm' | 'outlines';

const HELP: readonly Row<keyof Assist>[] = [
  { key: 'tempo', name: 'Tempo', text: 'How fast everything goes. Counts at once.' },
  {
    key: 'warnPct',
    name: 'Warnings',
    text: 'How long you see an attack before it hits. Counts from the next room.',
  },
  {
    key: 'damagePct',
    name: 'Damage you take',
    text: 'How much a hit costs you. Counts from the next room.',
  },
];

const SWITCHES: readonly {
  readonly id: string;
  readonly name: string;
  readonly rows: readonly Row<Switch>[];
}[] = [
  {
    id: 'rift-options-controls',
    name: 'Controls',
    rows: [
      {
        key: 'auto',
        name: 'Attack 1 by itself',
        text: 'It goes off again and again while there are foes. You walk and dodge.',
      },
      { key: 'swap', name: 'Swap sides', text: 'Stick and buttons change places.' },
      { key: 'buzz', name: 'Vibration', text: 'You feel it when you are hit.' },
    ],
  },
  {
    id: 'rift-options-picture',
    name: 'Picture in the rift',
    rows: [
      {
        key: 'calm',
        name: 'Calm view',
        text: 'Nothing shakes or flashes, and there is less going on. You still see every warning.',
      },
      {
        key: 'outlines',
        name: 'Strong outlines',
        text: 'Thick lines around attacks, foes and you, and a sign for every kind of foe.',
      },
    ],
  },
];

/** What you can set, as a dialog over the game or over the menu it was opened from. */
@Component({
  selector: 'pv-rift-options',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AnyFingerDirective, IconComponent, ModalDirective, RadioGroupDirective, TranslatePipe],
  templateUrl: './options-page.html',
  styleUrl: './options-page.scss',
})
export class RiftOptionsComponent {
  protected readonly menu = inject(OptionsMenu);
  protected readonly options = inject(RiftOptionsService);
  protected readonly wasReset = signal(false);

  protected readonly help = computed(() => {
    const now = this.options.help();
    return HELP.map((row) => ({
      ...row,
      steps: HELP_STEPS[row.key].map((value) => ({
        value,
        on: now[row.key] === value,
        change: { [row.key]: value },
      })),
    }));
  });

  protected readonly switches = computed(() => {
    const { auto, swap, outlines } = this.options.all();
    const on: Readonly<Record<Switch, boolean>> = {
      auto: auto ?? this.menu.mode() === 'touch',
      swap,
      outlines,
      calm: this.options.calm(),
      buzz: this.options.buzz(),
    };
    return SWITCHES.map(({ rows, ...group }) => ({
      ...group,
      rows: rows
        .filter(({ key }) => key !== 'buzz' || this.options.canBuzz)
        .map((row) => ({ ...row, on: on[row.key] })),
    }));
  });

  constructor() {
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.addEventListener(
      'keydown',
      ignoreRepeats,
      true,
    );
  }

  protected choose(change: Partial<RiftOptions>): void {
    this.options.set(change);
    this.wasReset.set(false);
  }

  protected flip(key: Switch, on: boolean): void {
    this.choose({ [key]: on });
    // Whoever switches it on wants to know what it is like.
    if (key === 'buzz' && on) buzzFor('hurt');
  }

  protected reset(): void {
    this.options.reset();
    this.wasReset.set(true);
  }
}
