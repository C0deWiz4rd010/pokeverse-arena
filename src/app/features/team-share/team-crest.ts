import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { tr } from '../../core/i18n/i18n-params';
import { titleCase } from '../../core/ui/format';
import { ICONS, type IconName } from '../../core/ui/icon/icons.data';
import type { PokemonType } from '../../core/utils/type-chart';
import { crestOf, crestSvg } from '../../game/team/crest';

const TYPE_ICONS: Readonly<Record<PokemonType, IconName>> = {
  normal: 'star',
  fire: 'flame',
  water: 'droplet',
  electric: 'zap',
  grass: 'leaf',
  ice: 'snowflake',
  fighting: 'dumbbell',
  poison: 'flask-conical',
  ground: 'mountain',
  flying: 'feather',
  psychic: 'brain',
  bug: 'bug',
  rock: 'gem',
  ghost: 'ghost',
  dragon: 'crown',
  dark: 'moon',
  steel: 'cog',
  fairy: 'wand-sparkles',
};

export interface CrestMember {
  readonly id: number;
  readonly types: readonly PokemonType[];
}

/** The crest as an image address: an `<img>` runs no scripts and can be drawn on a canvas. */
export function crestUrl(members: readonly CrestMember[], size?: number): string {
  const spec = crestOf(members);
  const svg = crestSvg(spec, ICONS[TYPE_ICONS[spec.charge]], size);
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** The coat of arms of a team. */
@Component({
  selector: 'pv-team-crest',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `<img [src]="url()" [alt]="'Team crest: {0} and {1}' | t: types()" />`,
  styles: `
    :host {
      flex: none;
      display: block;
      width: 4.5rem;
    }
    img {
      display: block;
      width: 100%;
    }
  `,
})
export class TeamCrestComponent {
  readonly members = input.required<readonly CrestMember[]>();

  protected readonly url = computed(() => crestUrl(this.members()));
  protected readonly types = computed(() =>
    crestOf(this.members()).colours.map((type) => tr(titleCase(type))),
  );
}
