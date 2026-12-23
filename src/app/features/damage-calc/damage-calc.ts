/** `/damage-calc`: how hard one Pokémon's move hits another, in the battle engine's numbers. */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { SpeciesNamePipe, SpeciesNamesService } from '../../core/api/species-names';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { StateComponent } from '../../core/ui/state/state';
import { effectivenessLabel } from '../../core/utils/type-chart';
import { parseCalcQuery } from '../../game/calc/calc-link';
import { calculate, koVerdict, type CalcResult } from '../../game/calc/damage-calc';
import { abilityById } from '../../game/engine/abilities';
import type { BattleMove } from '../../game/engine/battle-types';
import { SCREEN_INFO, type ScreenKind } from '../../game/engine/field-effects';
import { BOOSTABLE_STATS, type Stages } from '../../game/engine/stat-stages';
import { TERRAIN_INFO, type Terrain } from '../../game/engine/terrain';
import { WEATHER_INFO, type Weather } from '../../game/engine/weather';
import { PokedexService } from '../pokedex/pokedex.service';
import { CalcSideComponent } from './calc-side';
import { CalcSide, DamageCalcService } from './damage-calc.service';

const STAT_LABEL: Readonly<Partial<Record<keyof Stages, string>>> = {
  attack: 'Attack',
  defense: 'Defense',
  'special-attack': 'Sp. Atk',
  'special-defense': 'Sp. Def',
  speed: 'Speed',
};

@Component({
  selector: 'pv-damage-calc',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeaderComponent, StateComponent, CalcSideComponent, TranslatePipe, SpeciesNamePipe],
  providers: [DamageCalcService],
  templateUrl: './damage-calc.html',
  styleUrl: './damage-calc.scss',
})
export class DamageCalcComponent {
  private readonly calc = inject(DamageCalcService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly i18n = inject(I18nService);
  private readonly names = inject(SpeciesNamesService);
  private readonly pokedex = inject(PokedexService);

  /** Attacker first. */
  protected readonly sides = signal<readonly [CalcSide, CalcSide]>([
    new CalcSide(),
    new CalcSide(),
  ]);
  protected readonly attacker = computed(() => this.sides()[0]);
  protected readonly target = computed(() => this.sides()[1]);
  protected readonly pokemon = this.pokedex.names;

  protected readonly weather = signal<Weather | 'auto'>('auto');
  protected readonly terrain = signal<Terrain | 'auto'>('auto');
  protected readonly screens = signal<readonly ScreenKind[]>([]);
  protected readonly crit = signal(false);

  protected readonly weathers = Object.values(WEATHER_INFO);
  protected readonly terrains = Object.values(TERRAIN_INFO);
  protected readonly screenKinds = Object.entries(SCREEN_INFO) as [ScreenKind, { label: string }][];

  protected readonly busy = computed(() => this.sides().some((s) => s.loading()));

  protected readonly result = computed<{ r: CalcResult; move: BattleMove } | null>(() => {
    const [a, d] = this.sides();
    const attacker = a.battler();
    const defender = d.battler();
    const move = a.move();
    if (!attacker || !defender || !move) return null;
    const r = calculate({
      attacker: { ...attacker, moves: [move] },
      defender,
      move,
      a: a.setup(),
      d: d.setup(),
      weather: this.weather(),
      terrain: this.terrain(),
      screens: this.screens(),
      crit: this.crit(),
    });
    return { r, move };
  });

  /** The one sentence of the result, also what screen readers hear. */
  protected readonly sentence = computed(() => {
    const found = this.result();
    if (!found) return '';
    const { r, move } = found;
    const [a, d] = this.sides();
    const attack = this.names.move(move.name);
    const user = this.displayName(a);
    const foe = this.displayName(d);
    const t = (text: string, params?: readonly (string | number)[]) => this.i18n.t(text, params);
    switch (r.block) {
      case 'status-move':
        return t('{0} does no damage.', [attack]);
      case 'terrain':
        return t('Psychic Terrain stops priority moves.');
      case 'ohko':
        return t('A one-hit KO move fails here.');
      case 'ability':
        return t('{0} avoids it with its ability.', [foe]);
      case 'balloon':
        return t('{0} floats on its Air Balloon.', [foe]);
      case 'immune':
        return t('{0} has no effect on {1}.', [attack, foe]);
    }
    if (!user) return '';
    const ko = koVerdict(r.ko);
    if (ko.kind === 'survives') {
      return ko.uses <= 1
        ? t('{1} survives one use of {0}.', [attack, foe])
        : t('{1} survives at least {2} uses of {0}.', [attack, foe, ko.uses]);
    }
    if (ko.kind === 'guaranteed') {
      return ko.uses === 1
        ? t('{1} faints after one use of {0}, always.', [attack, foe])
        : t('{1} faints after {2} uses of {0}, always.', [attack, foe, ko.uses]);
    }
    const chance =
      ko.uses === 1
        ? t('{1} faints after one use of {0} with a {2} % chance.', [attack, foe, ko.percent])
        : t('{1} faints after {2} uses of {0} with a {3} % chance.', [
            attack,
            foe,
            ko.uses,
            ko.percent,
          ]);
    return ko.sureAt ? `${chance} ${t('{0} uses are always enough.', [ko.sureAt])}` : chance;
  });

  protected readonly facts = computed(() => {
    const r = this.result()?.r;
    if (!r || r.block) return [];
    const t = (text: string, params?: readonly (string | number)[]) => this.i18n.t(text, params);
    const out = [`×${r.effectiveness} · ${t(effectivenessLabel(r.effectiveness))}`];
    if (r.stab > 1) out.push(`${t('Same-type bonus')} ×${r.stab}`);
    out.push(t('Accuracy {0} %', [r.accuracy]));
    if (this.crit()) out.push(t('Critical hit'));
    return out;
  });

  /** Things the numbers alone do not say. */
  protected readonly notes = computed(() => {
    const found = this.result();
    if (!found) return [];
    const { r, move } = found;
    const t = (text: string, params?: readonly string[]) => this.i18n.t(text, params);
    const out: string[] = [];
    const fromAbilities = this.fromAbilities(r);
    if (fromAbilities.length) out.push(t('From abilities: {0}', [fromAbilities.join(', ')]));
    if (!r.block && r.strikes[1] > 1) {
      const [min, max] = r.strikes;
      out.push(
        min === max
          ? this.i18n.t('Strikes {0} times per use.', [min])
          : this.i18n.t('Strikes {0} to {1} times per use.', [min, max]),
      );
    }
    if (move.selfKo) out.push(t('The user faints.'));
    if (move.recharge || (move.charge && move.charge.skipWeather !== r.weather)) {
      out.push(t('Needs two turns per use.'));
    }
    if (r.speedTie) {
      out.push(t('Both have the same Speed; in battle a coin decides whose weather stays.'));
    }
    if (this.screens().includes('aurora-veil') && r.weather !== 'snow') {
      out.push(t('In battle Aurora Veil can only be raised in snow.'));
    }
    return out;
  });

  private fromAbilities(r: CalcResult): string[] {
    const t = (text: string) => this.i18n.t(text);
    const out: string[] = [];
    const set = (key: 'weatherOnEntry' | 'terrainOnEntry', value: Weather | Terrain) =>
      this.sides().some((s) => abilityById(s.battler()?.ability)?.[key] === value);
    if (this.weather() === 'auto' && set('weatherOnEntry', r.weather)) {
      out.push(t(WEATHER_INFO[r.weather].label));
    }
    if (this.terrain() === 'auto' && set('terrainOnEntry', r.terrain)) {
      out.push(t(TERRAIN_INFO[r.terrain].label));
    }
    const [a, d] = this.sides();
    for (const [side, stages] of [
      [a, r.entryStages.attacker],
      [d, r.entryStages.defender],
    ] as const) {
      for (const stat of BOOSTABLE_STATS) {
        const n = stages[stat];
        if (!n) continue;
        const by = n > 0 ? `+${n}` : `−${-n}`;
        out.push(`${this.displayName(side)}: ${t(STAT_LABEL[stat] ?? stat)} ${by}`);
      }
    }
    return out;
  }

  /** Chance of a knock-out after each use; uncertain never reads as 0 or 100. */
  protected percent(p: number): number {
    if (p <= 1e-9) return 0;
    if (p >= 1 - 1e-9) return 100;
    return Math.min(99, Math.max(1, Math.round(p * 100)));
  }

  protected bar(amount: number, max: number): number {
    return Math.min(100, (amount * 100) / max);
  }

  private displayName(side: CalcSide): string {
    const mon = side.mon();
    return mon ? mon.nickname || this.names.name(mon.dto.name) : '';
  }

  constructor() {
    const params = this.route.snapshot.queryParamMap;
    const query = parseCalcQuery((key) => params.get(key));
    const [a, d] = this.sides();
    if (query.slot !== undefined) void this.calc.loadSlot(a, query.slot, query.m);
    else if (query.a !== undefined) void this.calc.loadSpecies(a, query.a, query.m);
    if (query.d !== undefined) void this.calc.loadSpecies(d, query.d);
    void this.calc.loadTeamChoices();
    // the datalist only suggests names, so a failure is no error
    void this.pokedex.ensureLoaded().catch(() => undefined);

    // keep the pair in the address, so a reload or a shared link shows it again
    effect(() => {
      const [first, second] = this.sides();
      const wanted = first.wanted();
      const foe = second.wanted().id ?? second.mon()?.dto.id;
      const move = first.moveName();
      const queryParams: Record<string, string | number> = {};
      if (wanted.slot !== undefined) queryParams['slot'] = wanted.slot;
      else if (wanted.id !== undefined) queryParams['a'] = wanted.id;
      if (foe !== undefined) queryParams['d'] = foe;
      if (move) queryParams['m'] = move;
      untracked(() => {
        if (!Object.keys(queryParams).length) return;
        void this.router.navigate([], { relativeTo: this.route, queryParams, replaceUrl: true });
      });
    });
  }

  protected swap(): void {
    this.sides.update(([a, d]) => [d, a]);
    const [a] = this.sides();
    // a target never chose an attack, or its choice is not loaded any more
    const mon = a.mon();
    if (mon && !a.move()) void this.calc.pickMove(a, a.moveName() || mon.base.moves[0]!.name);
  }

  protected setWeather(event: Event): void {
    this.weather.set((event.target as HTMLSelectElement).value as Weather | 'auto');
  }

  protected setTerrain(event: Event): void {
    this.terrain.set((event.target as HTMLSelectElement).value as Terrain | 'auto');
  }

  protected toggleScreen(kind: ScreenKind, event: Event): void {
    const on = (event.target as HTMLInputElement).checked;
    this.screens.update((s) => (on ? [...s, kind] : s.filter((k) => k !== kind)));
  }

  protected setCrit(event: Event): void {
    this.crit.set((event.target as HTMLInputElement).checked);
  }
}
