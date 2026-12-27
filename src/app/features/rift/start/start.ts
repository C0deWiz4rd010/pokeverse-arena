import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  output,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { SfxService } from '../../../core/audio/sfx.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon/icon';
import { ROOMS } from '../../../game/rift/map';
import { CardMenu } from '../cards/card-menu';
import { CardPage } from '../cards/card-page';
import { AnyFingerDirective } from '../controls/any-finger';
import { RiftOptionsButtonComponent } from '../options/options-button';

/**
 * Before the first room: nobody is thrown into a fight, whoever needs help can switch it on first,
 * and whoever cannot see the fight hears that before it begins. Choosing a Pokémon comes with D-7.
 */
@Component({
  selector: 'pv-rift-start',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AnyFingerDirective, IconComponent, RiftOptionsButtonComponent, TranslatePipe],
  // There is no fight yet that the pause menu could tell anything about.
  providers: [{ provide: CardMenu, useValue: null }],
  template: `
    <section aria-labelledby="rift-start">
      <header class="cards-title">
        <pv-icon name="swords" />
        <h2 #heading id="rift-start" tabindex="-1" aria-describedby="rift-goal rift-honest">
          {{ 'Rift Hunter' | t }}
        </h2>
        <p id="rift-goal">
          {{ 'Fight your way through {0} rooms. Three bosses are waiting for you.' | t: [rooms] }}
        </p>
      </header>
      <div class="cards-actions">
        <button
          type="button"
          class="btn btn-primary"
          pvAnyFinger
          [attr.aria-disabled]="page.ready() ? null : true"
          (click)="go()"
        >
          {{ 'Start the run' | t }}
        </button>
        <pv-rift-options-button [ready]="page.ready()" [may]="may" />
        <!-- No link: a router link would follow a press that does not count yet. -->
        <button
          type="button"
          class="btn btn-ghost"
          pvAnyFinger
          [attr.aria-disabled]="page.ready() ? null : true"
          (click)="leave()"
        >
          {{ 'Back to Play' | t }}
        </button>
      </div>
      <p>
        {{
          'Is it too fast or too hard? In the options you can slow the game down, see attacks for longer and take less damage.'
            | t
        }}
      </p>
      <p id="rift-honest">
        {{
          'The fights cannot be played with a screen reader. It can read out the cards, the menus and the result.'
            | t
        }}
      </p>
    </section>
  `,
  styleUrl: './start.scss',
  host: { class: 'cards-page' },
})
export class RiftStartComponent {
  readonly begin = output<void>();

  private readonly sfx = inject(SfxService);
  private readonly router = inject(Router);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  protected readonly page = new CardPage({ news: () => null, heading: this.heading });
  protected readonly may = () => this.page.done();
  protected readonly rooms = ROOMS;

  protected go(): void {
    if (!this.page.done()) return;
    this.sfx.play('tap');
    this.begin.emit();
  }

  protected leave(): void {
    if (this.page.done()) void this.router.navigateByUrl('/play');
  }
}
