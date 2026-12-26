/** The sentences of the Safari: the picture shows them and the live region reads them out. */
import { Injectable, inject } from '@angular/core';
import { SpeciesNamesService } from '../../core/api/species-names';
import { I18nService } from '../../core/i18n/i18n.service';
import { campCost, hasItem, isFinalStretch } from '../../game/modes/safari/risk';
import { odds } from '../../game/modes/safari/reduce';
import { bagValue } from '../../game/modes/safari/score';
import { SAFARI_NAMES } from '../../game/modes/safari/names';
import type {
  RegionId,
  SafariArea,
  SafariRegion,
  SafariState,
} from '../../game/modes/safari/types';
import { englishName } from '../../game/modes/species';
import { SafariService } from './safari.service';
import type { Sight } from './sights';

@Injectable()
export class SafariWords {
  private readonly i18n = inject(I18nService);
  private readonly names = inject(SpeciesNamesService);
  private readonly safari = inject(SafariService);

  /** The name of a species as the games write it. */
  species(id: number): string {
    const slug = this.safari.traits()[id - 1]?.name;
    if (!slug) return `#${id}`;
    const name = this.i18n.isGerman() ? this.names.name(slug) : englishName(slug);
    const sex = slug === 'nidoran-f' ? '♀' : slug === 'nidoran-m' ? '♂' : '';
    return sex && !name.endsWith(sex) ? name + sex : name;
  }

  region(id: RegionId): string {
    return this.i18n.t(SAFARI_NAMES.region[id]);
  }

  area(area: SafariArea): string {
    return this.i18n.isGerman() ? area.de : area.en;
  }

  /** The game an area is taken from; its region is that of the run unless it is said. */
  game(area: SafariArea, region: SafariRegion | null = this.safari.region()): string {
    const names = region?.games[area.game];
    return names?.[this.i18n.isGerman() ? 1 : 0] ?? '';
  }

  /** Unrest in per mille as percent, with a decimal only where there is one. */
  percent(unrest: number): string {
    return this.i18n.formatNumber(unrest / 10, { maximumFractionDigits: 1 });
  }

  /** How the last throw ended; camp and scare are told at camp and not again on the way. */
  thrown(state: SafariState): string | null {
    const kind = state.last?.t;
    return kind === 'camp' || kind === 'scare' ? null : this.last(state);
  }

  /** What the new button on the way is for, until the binoculars have been used for the first time. */
  glassHint({ kit, looks, lookAt, balls, meet }: SafariState): string | null {
    const isNew = hasItem(kit, 'look') && !this.safari.meta().looked;
    if (!isNew || !looks || lookAt || !balls || meet) return null;
    return this.i18n.t('New: the binoculars beside the ways show you who waits at the next step.');
  }

  /** What the last action brought; null when there is nothing to tell. */
  last({ last, balls }: SafariState): string | null {
    if (!last) return null;
    const { t, id, p } = last;
    switch (t) {
      case 'caught':
        return this.i18n.t('You caught {0}! {1} points.', [this.species(id), p]);
      case 'missed':
        return balls
          ? this.i18n.plural(
              balls,
              '{0} broke free. {1} ball left.',
              '{0} broke free. {1} balls left.',
              [this.species(id), balls],
            )
          : this.i18n.t('{0} broke free. That was your last ball.', [this.species(id)]);
      case 'fled':
        return this.i18n.t('{0} got away.', [this.species(id)]);
      case 'scare':
        if (!p) {
          return this.i18n.t(
            'Something big crashes through the bushes! You run to camp. Luckily your backpack was empty.',
          );
        }
        return this.i18n.t(
          'Something big crashes through the bushes! You run to camp and lose your backpack ({0} points).',
          [p],
        );
      case 'camp':
        if (!id) return this.i18n.t('A short rest at camp. The risk is back to 0.');
        return this.i18n.plural(
          id,
          'Safe at camp: {0} points, {1} species. The risk is back to 0.',
          'Safe at camp: {0} points, {1} different species. The risk is back to 0.',
          [p, id],
        );
    }
  }

  /** The Pokémon in front of you, in one sentence. */
  meeting(state: SafariState): string | null {
    const now = odds(state, this.safari.traits());
    if (!state.meet || !now) return null;
    return this.i18n.t(
      'Wild {0}, level {1}. Catch chance {2} percent, {3} points. Risk of the next step {4} percent. Backpack {5} points.',
      [
        this.species(state.meet.id),
        state.meet.level,
        now.chance,
        now.points,
        this.percent(state.unrest),
        bagValue(state.bag),
      ],
    );
  }

  /** What the binoculars show, in one sentence. A scare is not among it. */
  ahead(sights: readonly Sight[]): string {
    const all = sights.map(({ way, id, points }) =>
      this.i18n.t('{0}: {1}, {2} points', [
        this.i18n.t(SAFARI_NAMES.way[way!]),
        this.species(id),
        points,
      ]),
    );
    return this.i18n.t('At the next step: {0}. You may still get a scare.', [all.join('; ')]);
  }

  /** The banner of the last steps or balls; the steps win, for they decide about the backpack. */
  stretch(state: SafariState): string | null {
    const { phase, steps, balls } = state;
    if (phase === 'end' || !balls || !isFinalStretch(state)) return null;
    return steps <= 5
      ? this.i18n.plural(steps, 'Final stretch: {0} step left.', 'Final stretch: {0} steps left.')
      : this.i18n.plural(balls, 'Final stretch: {0} ball left.', 'Final stretch: {0} balls left.');
  }

  /** What the way to camp still asks for, while there is something to bring there. */
  advice(state: SafariState): string | null {
    if (!state.bag.length || !this.stretch(state)) return null;
    const cost = campCost(state);
    if (state.steps < cost) {
      return this.i18n.t('Not enough steps for camp: your backpack counts half.');
    }
    if (state.steps === cost) {
      return this.i18n.t('Go to camp now, or your backpack counts half!');
    }
    return this.i18n.plural(
      cost,
      'Keep {0} step for the way to camp.',
      'Keep {0} steps for the way to camp.',
    );
  }
}
