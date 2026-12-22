import { Injectable, Injector, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { BattlerFactory } from '../../core/battle/battler-factory';
import { resolveLoadout } from '../../core/battle/loadout';
import { ToastService } from '../../core/ui/toast/toast.service';
import { randomDexId } from '../../core/utils/dex';
import type { StatKey } from '../../core/utils/stat-calculator';
import type { PokemonType } from '../../core/utils/type-chart';
import type { EliteTrainer } from '../../game/arena/elite-four';
import type { GymLeader, LeaderMon } from '../../game/arena/gym-leaders';
import { badgeStatMultipliers } from '../../game/arena/gym-progression';
import type { Battler } from '../../game/engine';
import { TeamBuilderService } from '../team-builder/team-builder.service';

/** Gym fights: the first three Team Builder members (leaders bring three, four on rematches). */
export const TEAM_SIZE = 3;
/** The Champion Gauntlet fields a full team — the Elites bring four each, the Champion six. */
export const GAUNTLET_TEAM_SIZE = 6;

/** Where the player's squad came from. */
export type PlayerTeamSource = 'team-builder' | 'mixed' | 'random';

export interface PlayerTeamInfo {
  readonly source: PlayerTeamSource;
  /** Members taken from the Team Builder roster (with their moves, ability, nature, nickname). */
  readonly fromRoster: number;
  readonly size: number;
}

/** Builds the battlers for Arena fights: leader / Elite teams, the player's team and badge boosts. */
@Injectable({ providedIn: 'root' })
export class ArenaTeams {
  private readonly battle = inject(BattlerFactory);
  private readonly roster = inject(TeamBuilderService);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);

  /** Where the last player team came from (for the UI). */
  readonly lastPlayerTeam = signal<PlayerTeamInfo | null>(null);
  private announced = '';

  /** Apply the stat multipliers earned by the owned badges. */
  applyBadgeBoosts(team: Battler[], badges: ReadonlySet<PokemonType>): Battler[] {
    const mult = badgeStatMultipliers(badges);
    return team.map((mon) => {
      const stats = { ...mon.stats };
      for (const key of Object.keys(stats) as StatKey[])
        stats[key] = Math.round(stats[key] * mult[key]);
      return { ...mon, stats };
    });
  }

  /** A leader's signature team; rematches bring the ace twice. */
  async buildLeaderTeam(leader: GymLeader, level: number, rematch: boolean): Promise<Battler[]> {
    const team = rematch ? [...leader.team, leader.team[leader.team.length - 1]!] : leader.team;
    return this.buildLoadout(team, level);
  }

  async buildEliteTeam(trainer: EliteTrainer): Promise<Battler[]> {
    return this.buildLoadout(trainer.team, trainer.level);
  }

  /**
   * The player's squad: the first `size` Team Builder members with their full loadout (moves,
   * ability, nature, nickname) at the mode's level. A short roster is topped up with random
   * Pokémon so the player never fights short-handed; with no roster the whole squad is random.
   * The source is announced once per change and kept in {@link lastPlayerTeam}.
   */
  async buildPlayerTeam(level: number, size = TEAM_SIZE): Promise<Battler[]> {
    await this.roster.ready;
    const saved = this.roster.team().slice(0, size);
    const fromRoster = (
      await Promise.all(
        saved.map((m) =>
          this.battle.fromLoadout(resolveLoadout(m), level).catch(() => null as Battler | null),
        ),
      )
    ).filter((b): b is Battler => b !== null);

    const taken = new Set(fromRoster.map((b) => b.id));
    const ids: number[] = [];
    let guard = 0;
    while (fromRoster.length + ids.length < size && guard++ < size * 20) {
      const id = randomDexId();
      if (!taken.has(id)) {
        taken.add(id);
        ids.push(id);
      }
    }
    const random = await Promise.all(ids.map((id) => this.battle.buildBattler(id, level)));
    const team = [...fromRoster, ...random];

    const source: PlayerTeamSource = !fromRoster.length
      ? 'random'
      : random.length
        ? 'mixed'
        : 'team-builder';
    this.announce({ source, fromRoster: fromRoster.length, size: team.length });
    return team;
  }

  /** Tell the trainer where the squad comes from — once per change, not before every fight. */
  private announce(info: PlayerTeamInfo): void {
    this.lastPlayerTeam.set(info);
    const key = `${info.source}:${info.fromRoster}:${info.size}`;
    if (key === this.announced) return;
    this.announced = key;
    const toTeamBuilder = () => void this.injector.get(Router).navigateByUrl('/team-builder');
    const copy: Record<PlayerTeamSource, { title: string; text: string; action: string }> = {
      'team-builder': {
        title: 'Your Team Builder squad',
        text: 'Moves, abilities, natures and nicknames from the Team Builder apply.',
        action: 'Edit team',
      },
      mixed: {
        title: 'Squad topped up',
        text: 'Your Team Builder roster is short, so random Pokémon fill the free slots.',
        action: 'Build a team',
      },
      random: {
        title: 'Random squad',
        text: 'No Team Builder team saved — random Pokémon fight for you.',
        action: 'Build a team',
      },
    };
    const c = copy[info.source];
    this.toast.show({
      title: c.title,
      text: c.text,
      icon: 'wrench',
      kind: 'info',
      action: { label: c.action, run: toTeamBuilder },
    });
  }

  private async buildLoadout(team: readonly LeaderMon[], level: number): Promise<Battler[]> {
    const built = await Promise.all(
      team.map(async (mon): Promise<Battler | null> => {
        try {
          const b = await this.battle.buildBattler(mon.species, level);
          return { ...b, ability: mon.ability ?? b.ability, item: mon.item };
        } catch {
          return null;
        }
      }),
    );
    // All or nothing: a failed download must not hand the player a smaller, easier foe team.
    const loaded = built.filter((b): b is Battler => b !== null);
    return loaded.length === team.length ? loaded : [];
  }
}
