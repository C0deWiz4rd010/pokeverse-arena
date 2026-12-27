import { ChangeDetectionStrategy, Component, ElementRef, inject } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon/icon';
import type { IconName } from '../../../core/ui/icon/icons.data';
import { ModalDirective } from '../../../core/ui/modal/modal';
import { AnyFingerDirective } from '../controls/any-finger';
import { ignoreRepeats } from '../controls/pause-dialog';
import { RISKS } from '../../../game/rift/risk';
import { OptionsMenu } from '../options/options-menu';
import { RISK_TEXTS } from '../start/risks';

type Row = readonly [what: string, how: string];

interface Topic {
  readonly icon: IconName;
  readonly name: string;
  readonly lines: readonly string[];
  /** What to press, for every way to play. */
  readonly controls?: readonly { readonly name: string; readonly rows: readonly Row[] }[];
}

const TOPICS: readonly Topic[] = [
  {
    icon: 'map',
    name: 'How a run goes',
    lines: [
      'You fight your way through 15 rooms. Every fifth room is a boss.',
      'After every fight you choose one of three cards. They help you until the run is over.',
      'Between the rooms you often choose between two doors. Each one tells you what is behind it.',
      'If your Pokémon has no HP left, the run is over. The next one begins in the first room again.',
      'You can stop at any time. Your run is saved, and the room you are in then begins anew.',
    ],
  },
  {
    icon: 'target',
    name: 'Controls',
    lines: [
      'You never have to aim: your attacks go for the nearest foe in the direction you walk.',
    ],
    controls: [
      {
        name: 'Keyboard',
        rows: [
          ['Walk', 'WASD or arrow keys'],
          ['Dodge', 'Space'],
          ['Attacks 1 to 4', 'J, K, L, I or 1, 2, 3, 4'],
          ['Pause', 'Esc'],
        ],
      },
      {
        name: 'Gamepad',
        rows: [
          ['Walk', 'Left stick or d-pad'],
          ['Dodge', 'B'],
          ['Attacks 1 to 4', 'A, X, Y, RB'],
          ['Pause', 'Start'],
        ],
      },
      {
        name: 'Touch',
        rows: [
          ['Walk', 'Stick'],
          ['Dodge', 'Button with the wind'],
          ['Attacks 1 to 4', 'Buttons with type signs'],
          ['Pause', 'Button at the top'],
        ],
      },
    ],
  },
  {
    icon: 'triangle-alert',
    name: 'Warnings',
    lines: [
      'Before a foe attacks, you see on the ground where it will hit. Get out of there in time.',
      'For a short moment at the start of a roll nothing can hurt you.',
      'If you escape a hit in just that moment, the dodge is perfect. Then all your attacks are ready sooner.',
    ],
  },
  {
    icon: 'sparkles',
    name: 'Families and sets',
    lines: [
      'Most cards belong to a family, for example Fire or Water. In every run you meet four families.',
      'Two different cards of one family give you a bonus, and four give you a second one.',
      'If you get a card that you already have, it becomes stronger.',
    ],
  },
  {
    icon: 'gem',
    name: 'Rift shards and coins',
    lines: [
      'Every fight you win brings Rift shards, most of them from bosses. They are yours as soon as the run is over, even if you lose or stop.',
      'You spend them in the Rift Camp: on new Pokémon, new items and an easier start. What you buy stays yours for good.',
      'After your first run you get to the camp from the start page and from every result.',
      'Your very first win also brings you 100 coins.',
    ],
  },
  {
    icon: 'sun',
    name: 'Daily Run',
    lines: [
      'Once a day there is a run that is the same for everybody: the same Pokémon, the same rooms and the same foes.',
      'It is played at risk level 1. What you have in the Rift Camp does not count, but every item can turn up.',
      'Every zone you clear brings 20 coins, and winning brings 20 more. All modes together pay 150 coins a day.',
      'You have one try. If you end it yourself, it brings no coins, but you keep the Rift shards.',
      'You may leave and go on later. A room then begins anew: the first time for free, the second time with half your HP. The third time the run is over.',
    ],
  },
  {
    icon: 'flame',
    name: 'Risk levels',
    lines: [
      'When you win a free run, you open risk level 1. Winning a free run at your highest level opens the next one, up to level 5. The Daily Run opens none.',
      'You choose the level on the start page. Every level adds one thing to those before it.',
      ...RISKS.slice(1).map((level) => RISK_TEXTS[level]),
      'Every level brings 10% more Rift shards, but not for the first 15 of a run.',
    ],
  },
  {
    icon: 'heart',
    name: 'If it is too hard',
    lines: [
      'In the options you can slow the game down, see warnings for longer and take less damage.',
      'Attack 1 can go off by itself, so that you only walk and dodge.',
      'With strong outlines you can tell everything apart without colours. The calm view turns off shaking and flashing.',
      'With this help you get just as many Rift shards and coins.',
      'The fights cannot be played with a screen reader. It can read out the cards, the menus and the result.',
    ],
  },
];

/**
 * How the game is played, as a dialog over the menu it was opened from. In parts that fold, so that a
 * gamepad gets through it from one to the next.
 */
@Component({
  selector: 'pv-rift-help',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AnyFingerDirective, IconComponent, ModalDirective, TranslatePipe],
  templateUrl: './help-page.html',
  // The same layer with the same bar as the options.
  styleUrls: ['../options/options-page.scss', './help-page.scss'],
})
export class RiftHelpComponent {
  protected readonly menu = inject(OptionsMenu);
  protected readonly tutorial = this.menu.tutorial();
  protected readonly topics = TOPICS;

  constructor() {
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.addEventListener(
      'keydown',
      ignoreRepeats,
      true,
    );
  }
}
