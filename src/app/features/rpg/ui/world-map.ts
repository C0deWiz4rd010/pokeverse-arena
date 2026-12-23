import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { SPRITE_BASE } from '../../../core/api/pokeapi-endpoints';
import { SpeciesNamePipe } from '../../../core/api/species-names';
import { I18nService } from '../../../core/i18n/i18n.service';
import { PluralPipe } from '../../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { ModalDirective } from '../../../core/ui/modal/modal';
import { RadioGroupDirective } from '../../../core/ui/radio-group/radio-group';
import { forageDay } from '../../../game/rpg/forage';
import { MAPS } from '../../../game/rpg/maps';
import { outbreakOn } from '../../../game/rpg/outbreak';
import {
  PLACES,
  TRAVEL_BLOCK_TEXT,
  interiorsOf,
  isDiscovered,
  placeOf,
  placeSpecies,
  travelBlock,
  type Place,
} from '../../../game/rpg/travel';
import { RpgService } from '../rpg.service';
import { FaceComponent } from './face';
import { MAP_H, MAP_SCALE, MAP_W, WORLD_SHEET, centre, paintWorld } from './map-art';

interface PlaceView {
  readonly place: Place;
  readonly name: string;
  readonly known: boolean;
  readonly here: boolean;
  /** Today's mass outbreak is here. */
  readonly swarming: boolean;
  /** Badge of the place's gym, once won. */
  readonly badge: string | null;
  readonly left: number;
  readonly top: number;
  readonly label: string;
}

/** The badge a place's gym hands out. */
const gymBadge = (placeId: string): string | undefined =>
  interiorsOf(placeId)
    .flatMap((m) => m.npcs)
    .find((n) => n.trainer?.badge)?.trainer?.badge;

/**
 * The world map: every place with the road between them, where the player is, what has been found
 * there, and flying back to towns whose Center was used.
 */
@Component({
  selector: 'pv-world-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, PluralPipe, SpeciesNamePipe, ModalDirective, RadioGroupDirective, FaceComponent],
  templateUrl: './world-map.html',
  styleUrl: './world-map.scss',
})
export class WorldMapComponent {
  protected readonly svc = inject(RpgService);
  private readonly i18n = inject(I18nService);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('art');
  private readonly sheet = signal<HTMLImageElement | null>(null);

  protected readonly width = MAP_W * MAP_SCALE;
  protected readonly height = MAP_H * MAP_SCALE;
  protected readonly sprites = `${SPRITE_BASE}/pokemon`;

  protected readonly here = computed(() => {
    const g = this.svc.game();
    return g ? placeOf(g) : 'home-town';
  });
  protected readonly selected = linkedSignal(() => this.here());
  protected readonly badgeCount = computed(() => this.svc.badges().length);

  protected readonly places = computed<PlaceView[]>(() => {
    const g = this.svc.game();
    this.i18n.locale();
    if (!g) return [];
    const here = this.here();
    return PLACES.map((place) => {
      const known = isDiscovered(g, place.id);
      const badge = gymBadge(place.id);
      const won = badge && g.badges.includes(badge) ? badge : null;
      const c = centre(place);
      const name = known ? MAPS[place.id]!.name : '???';
      const swarming = !!outbreakOn(g, place.id, forageDay());
      const label = [
        known ? this.i18n.t(name) : this.i18n.t('Unknown place'),
        ...(place.id === here ? [this.i18n.t('you are here')] : []),
        ...(won ? [this.i18n.t(won)] : []),
        ...(swarming ? [this.i18n.t('mass outbreak')] : []),
      ].join(', ');
      return { place, name, known, here: place.id === here, swarming, badge: won, left: (c.x / MAP_W) * 100, top: (c.y / MAP_H) * 100, label };
    });
  });

  protected readonly view = computed(() => this.places().find((p) => p.place.id === this.selected()));

  protected readonly details = computed(() => {
    const g = this.svc.game();
    const view = this.view();
    if (!g || !view?.known) return null;
    const id = view.place.id;
    const species = placeSpecies(g, id);
    const outbreak = outbreakOn(g, id, forageDay());
    const block = view.place.kind === 'town' ? travelBlock(g, id, !!this.svc.approach()) : null;
    return {
      buildings: interiorsOf(id).map((m) => m.name),
      known: species.filter((s) => s.state !== 'unknown'),
      unknown: species.filter((s) => s.state === 'unknown').length,
      caught: species.filter((s) => s.state === 'caught').length,
      total: species.length,
      outbreak: outbreak?.species,
      travel: view.place.kind === 'town',
      block: block && TRAVEL_BLOCK_TEXT[block],
    };
  });

  /** The known places' ids as one string, so the art is only repainted when it changes. */
  private readonly knownKey = computed(() => this.places().filter((p) => p.known).map((p) => p.place.id).join());

  constructor() {
    const img = new Image();
    img.onload = () => this.sheet.set(img);
    img.src = WORLD_SHEET;
    effect(() => {
      const sheet = this.sheet();
      const known = new Set(this.knownKey().split(','));
      const ctx = this.canvas().nativeElement.getContext('2d');
      if (sheet && ctx) paintWorld(ctx, sheet, known);
    });
  }

  protected close(): void {
    this.svc.closeMap();
  }

  protected onKey(event: KeyboardEvent): void {
    if ((event.key === 'm' || event.key === 'M') && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      this.close();
    }
  }

  protected travel(): void {
    this.svc.travel(this.selected());
  }
}
