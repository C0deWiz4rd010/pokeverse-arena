/** On the way: who is in front of you, and the four buttons that never change their place. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ShortcutsService } from '../../core/ui/keyboard';
import { spriteUrl } from '../../core/utils/dex';
import { MAX_CHANCE } from '../../game/modes/safari/encounter';
import { atCamp, odds } from '../../game/modes/safari/reduce';
import { campCost, hasItem } from '../../game/modes/safari/risk';
import { bagValue, isKnown, stars, varietyOf } from '../../game/modes/safari/score';
import type { SafariArea, SafariState, Way } from '../../game/modes/safari/types';
import { SafariGlyphComponent } from './glyph';
import { SafariService } from './safari.service';
import { SafariWords } from './safari-words';
import { SafariSceneComponent, type Place } from './scene';
import { SafariSightListComponent } from './sight-list';
import { sightsAhead, sightsOf } from './sights';
import { SafariValuesComponent } from './values';
import { SafariWayPickerComponent } from './way-picker';

/** What a button of the trail asks for; the page checks it and may ask back. */
export type TrailPress = 'ball' | 'bait' | 'walk' | 'camp' | 'look';

interface CampButton {
  readonly text: string;
  readonly detail: string;
  /** The only way on: it becomes the main button. */
  readonly main: boolean;
}

/**
 * Inputs: `state` = what is on screen, which lags behind the save while a ball wobbles; `area` =
 * where you are; `locked` = presses are ignored for a moment; `wobble` = a ball is in the air;
 * `refused` = why the last press did nothing; `ahead` = the picture shows what the binoculars see;
 * `told` = the last throw is old news. Outputs: `press`, `way`.
 */
@Component({
  selector: 'pv-safari-trail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    SafariGlyphComponent,
    SafariSceneComponent,
    SafariSightListComponent,
    SafariValuesComponent,
    SafariWayPickerComponent,
  ],
  templateUrl: './trail.html',
  styleUrl: './trail.scss',
})
export class SafariTrailComponent {
  private readonly safari = inject(SafariService);
  private readonly i18n = inject(I18nService);
  protected readonly words = inject(SafariWords);
  protected readonly keys = inject(ShortcutsService).enabled;

  readonly state = input.required<SafariState>();
  readonly area = input.required<SafariArea>();
  readonly locked = input(false);
  readonly wobble = input(false);
  readonly refused = input<string | null>(null);
  readonly ahead = input(false);
  readonly told = input(false);
  readonly press = output<TrailPress>();
  readonly way = output<Way>();

  protected readonly sprite = (id: number): string => spriteUrl(id);
  protected readonly place = computed<Place>(() =>
    this.area().place === 'cave' ? 'cave' : this.state().way === 'foot' ? 'field' : 'shore',
  );
  protected readonly now = computed(() => odds(this.state(), this.safari.traits()));
  protected readonly known = computed(() => {
    const { meet } = this.state();
    return !!meet && isKnown(this.state(), meet.id);
  });
  /** In the picture while nobody is in front of you, or in front of them. */
  protected readonly sights = computed(() => {
    const [state, traits] = [this.state(), this.safari.traits()];
    return this.ahead()
      ? sightsAhead(this.safari.seenIn(this.area()), state, traits)
      : sightsOf(this.area(), state.way, state, traits, this.safari.meta().book).common;
  });
  /** Only who has earned them sees the button: one thing less for a beginner. */
  protected readonly hasGlass = computed(() => hasItem(this.state().kit, 'look'));
  protected readonly canLook = computed(() => {
    const { looks, lookAt, steps, balls } = this.state();
    return lookAt > 0 || (looks > 0 && steps > 0 && balls > 0);
  });
  /** The sentence at the bottom of the picture; the layout makes room for it. */
  protected readonly said = computed(() => {
    if (this.wobble()) return null;
    const thrown = this.told() ? null : this.words.thrown(this.state());
    return this.refused() ?? thrown ?? this.words.glassHint(this.state());
  });
  protected readonly bag = computed(() => bagValue(this.state().bag));
  protected readonly variety = computed(() => varietyOf(this.state().bag));
  /** How much the variety is worth: 1 to 1.5. */
  protected readonly times = computed(() =>
    this.i18n.formatNumber(1 + Math.min(5, this.variety()) / 10, { minimumFractionDigits: 1 }),
  );
  protected readonly safeStars = computed(() => '★'.repeat(stars(this.state().banked)));

  protected readonly canBait = computed(() => {
    const { meet, bait } = this.state();
    return !!meet && !meet.baited && bait > 0 && this.now()!.chance < MAX_CHANCE;
  });
  protected readonly canWalk = computed(() => this.state().steps > 0 && this.state().balls > 0);

  protected readonly camp = computed<CampButton>(() => {
    const state = this.state();
    const t = (key: string) => this.i18n.t(key);
    if (atCamp(state)) return { text: t('To camp'), detail: t('costs nothing yet'), main: false };
    const cost = campCost(state);
    const main = !state.balls;
    if (state.steps < cost) {
      return state.bag.length
        ? { text: t('Finish · backpack counts half'), detail: '', main }
        : { text: t('End the expedition'), detail: '', main };
    }
    if (main) return { text: t('To camp and finish'), detail: '', main };
    const detail = state.bag.length
      ? this.i18n.plural(cost, '{0} step · secures {1}', '{0} steps · secures {1}', [
          cost,
          this.bag(),
        ])
      : this.i18n.plural(cost, '{0} step · calms things down', '{0} steps · calms things down');
    return { text: t('To camp'), detail, main };
  });
}
