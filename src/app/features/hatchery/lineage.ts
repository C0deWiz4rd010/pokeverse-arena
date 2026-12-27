/** The family tree: every heir so far, the newest first. Loaded only when somebody looks at it. */
import {
  ChangeDetectionStrategy,
  Component,
  afterNextRender,
  computed,
  inject,
  output,
} from '@angular/core';
import { PluralPipe } from '../../core/i18n/i18n.pipes';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { spriteUrl } from '../../core/utils/dex';
import { HatcheryWords } from './hatchery-words';
import { HatcheryService } from './hatchery.service';

/** Outputs: `back`, `ready` = it is on screen, so its heading can take the focus. */
@Component({
  selector: 'pv-hatchery-lineage',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, PluralPipe, IconComponent],
  templateUrl: './lineage.html',
  styleUrl: './lineage.scss',
})
export class HatcheryLineageComponent {
  private readonly hatchery = inject(HatcheryService);
  private readonly words = inject(HatcheryWords);
  private readonly i18n = inject(I18nService);

  readonly back = output<void>();
  readonly ready = output<void>();

  protected readonly heirs = computed(() =>
    this.hatchery
      .meta()
      .lineage.map(({ dex, nature, moves, from }, i) => ({
        // The oldest is number 1, as long as nobody has dropped out.
        no: i + 1,
        sprite: spriteUrl(dex),
        name: this.words.species(dex),
        nature: this.words.nature(nature),
        moves: moves.map(({ id }) => this.words.move(id)),
        parents: this.i18n.t(
          '{0} and {1}',
          from.map((parent) => this.words.species(parent)),
        ),
      }))
      .reverse(),
  );

  constructor() {
    afterNextRender(() => this.ready.emit());
  }
}
