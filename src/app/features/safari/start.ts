/** The travel board: the open run, eight regions, the rules in three lines, and the record. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PluralPipe } from '../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { spriteUrl } from '../../core/utils/dex';
import { SAFARI_REGIONS } from '../../game/modes/safari/areas';
import { stars } from '../../game/modes/safari/score';
import type { RegionId } from '../../game/modes/safari/types';
import { SafariGlyphComponent } from './glyph';
import { SafariWords } from './safari-words';
import { SafariService } from './safari.service';

/** Who waves from the tile of a region (they live there), and the colour of its sky. */
export const REGION_LOOK: Readonly<Record<RegionId, readonly [mon: number, sky: string]>> = {
  kanto: [25, '#4c9fdc'],
  johto: [163, '#7a5fc0'],
  hoenn: [278, '#1f9fb8'],
  sinnoh: [399, '#5b7fc4'],
  unova: [506, '#c06a3f'],
  kalos: [661, '#c75f8f'],
  alola: [731, '#d98a2b'],
  galar: [831, '#4f9a5c'],
};

/**
 * Inputs: `packing` = the region whose data is being fetched; `lost` = the one that could not be
 * had; `blocked` = the run could not be saved. Outputs: `go`, `resume` (also to the result of a
 * run that is over), `reload`.
 */
@Component({
  selector: 'pv-safari-start',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, PluralPipe, IconComponent, RouterLink, SafariGlyphComponent],
  // Set here and not in the stylesheet, so the path follows the base of the app.
  host: { '[style.--range]': "'url(rpg/backdrops/mountains.png)'" },
  templateUrl: './start.html',
  styleUrl: './start.scss',
})
export class SafariStartComponent {
  protected readonly safari = inject(SafariService);
  protected readonly words = inject(SafariWords);

  readonly packing = input<RegionId | null>(null);
  readonly lost = input<RegionId | null>(null);
  readonly blocked = input(false);
  readonly go = output<RegionId>();
  readonly resume = output<void>();
  readonly reload = output<void>();

  /** The run that ended last: a reload during its last throw must not hide how it went. */
  protected readonly over = computed(() => {
    const state = this.safari.over();
    if (!state) return null;
    return {
      region: this.words.region(state.region),
      points: state.banked,
      stars: stars(state.banked),
      // The names of the Pokémon come with the traits.
      last: this.safari.traits().length && state.last?.t !== 'camp' ? this.words.last(state) : null,
    };
  });
  protected readonly tiles = SAFARI_REGIONS.map((id) => ({
    id,
    sprite: spriteUrl(REGION_LOOK[id][0]),
    sky: REGION_LOOK[id][1],
  }));
  protected readonly beginner = computed(() => !this.safari.meta().runs);

  constructor() {
    // A region is kept a moment after its first use, so look whenever this screen opens.
    void this.safari.lookForKept();
  }
}
