import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { SpeciesNamePipe } from '../../../core/api/species-names';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { titleCase, typeColorVar } from '../../../core/ui/format';
import { IconComponent } from '../../../core/ui/icon/icon';
import { TYPE_ICONS } from '../../../core/ui/icon/type-icons';
import { spriteUrl } from '../../../core/utils/dex';
import { HERO_TAGS, heroOf } from './heroes';

/** What stands on the card of a Pokémon, where you choose one and where you buy one. */
@Component({
  selector: 'pv-rift-hero-face',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, SpeciesNamePipe, TranslatePipe],
  template: `
    @let one = hero();
    <img [src]="picture()" alt="" width="96" height="96" />
    <span class="about">
      <strong>
        {{ one.slug | pvSpecies }}
        @if (chosen()) {
          <pv-icon name="check" [strokeWidth]="4" />
        }
      </strong>
      <span class="types">
        @for (type of one.types; track type) {
          <span [style.--c]="colorOf(type)">
            <pv-icon [name]="icons[type]" />{{ nameOf(type) | t }}
          </span>
        }
      </span>
      @if (one.tag; as tag) {
        <em>{{ tags[tag] | t }}</em>
      }
      <span>{{ one.text | t }}</span>
    </span>
  `,
  styleUrl: './hero-face.scss',
})
export class RiftHeroFaceComponent {
  readonly species = input.required<number>();
  readonly chosen = input(false);

  protected readonly hero = computed(() => heroOf(this.species()));
  protected readonly picture = computed(() => spriteUrl(this.species()));
  protected readonly tags = HERO_TAGS;
  protected readonly icons = TYPE_ICONS;
  protected readonly colorOf = typeColorVar;
  protected readonly nameOf = titleCase;
}
