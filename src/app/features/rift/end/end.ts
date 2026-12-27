import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { SfxService } from '../../../core/audio/sfx.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon/icon';
import { TICK_RATE } from '../../../game/rift/fixed';
import { ROOMS } from '../../../game/rift/map';
import type { RiftState } from '../../../game/rift/types';
import { CardPage } from '../cards/card-page';
import { AnyFingerDirective } from '../controls/any-finger';
import { RiftOptionsButtonComponent } from '../options/options-button';

/** How a run went. The real result page with everything that stays comes with D-7. */
@Component({
  selector: 'pv-rift-end',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AnyFingerDirective, IconComponent, RiftOptionsButtonComponent, TranslatePipe],
  template: `
    <section aria-labelledby="rift-end">
      <header class="cards-title">
        <pv-icon [name]="state().won ? 'trophy' : 'heart-crack'" />
        <h2 #heading id="rift-end" tabindex="-1" aria-describedby="rift-how">
          {{ (state().won ? 'You made it!' : 'The run is over') | t }}
        </h2>
        <p id="rift-how">
          {{
            (state().won
              ? 'All rooms are cleared, and the rift is closed.'
              : 'Your Pokémon is worn out and needs a rest.'
            ) | t
          }}
        </p>
      </header>
      <dl>
        <div>
          <dt>{{ 'Rooms cleared' | t }}</dt>
          <dd>{{ '{0} of {1}' | t: [done(), rooms] }}</dd>
        </div>
        <div>
          <dt>{{ 'Time in the rooms' | t }}</dt>
          <dd>{{ time() }}</dd>
        </div>
        <div>
          <dt>{{ 'Foes defeated' | t }}</dt>
          <dd>{{ state().kills }}</dd>
        </div>
        <div>
          <dt>{{ 'Rift shards' | t }}</dt>
          <dd>{{ state().shards }}</dd>
        </div>
      </dl>
      <div class="cards-actions">
        <button
          type="button"
          class="btn btn-primary"
          pvAnyFinger
          [attr.aria-disabled]="page.ready() ? null : true"
          (click)="again()"
        >
          {{ 'Play again' | t }}
        </button>
        <!-- The next run starts right here, so whoever wants help switches it on here. -->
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
    </section>
  `,
  styleUrl: './end.scss',
  host: { class: 'cards-page' },
})
export class RiftEndComponent {
  readonly state = input.required<RiftState>();
  readonly playAgain = output<void>();

  private readonly sfx = inject(SfxService);
  private readonly router = inject(Router);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  protected readonly page = new CardPage({ news: () => this.state(), heading: this.heading });

  protected readonly may = () => this.page.done();

  protected readonly rooms = ROOMS;
  /** You fell in the last one you entered. */
  protected readonly done = computed(() => this.state().room + (this.state().won ? 1 : 0));
  protected readonly time = computed(() => {
    const seconds = Math.round(this.state().ticks / TICK_RATE);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  });

  protected again(): void {
    if (!this.page.done()) return;
    this.sfx.play('tap');
    this.playAgain.emit();
  }

  protected leave(): void {
    if (this.page.done()) void this.router.navigateByUrl('/play');
  }
}
