import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { BattlerFactory } from '../../core/battle/battler-factory';
import type { PokemonDto } from '../../core/dto/pokeapi.dto';
import type { Battler } from '../../game/engine';
import { pickemMultiplier, teamPower } from '../../game/tournament';
import { TOURNAMENT_RUN_KEY, TournamentService } from './tournaments.service';
import { SaveService } from '../../core/storage/save.service';

function dto(id: number): PokemonDto {
  const names = ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed'];
  return {
    id,
    name: `mon-${id}`,
    types: [{ slot: 1, type: { name: 'normal', url: '' } }],
    stats: names.map((name) => ({ base_stat: 50 + (id % 40), effort: 0, stat: { name, url: '' } })),
    sprites: {},
  } as unknown as PokemonDto;
}

const built = (d: PokemonDto, level: number): Battler => {
  const v = 50 + (d.id % 40);
  return {
    id: d.id,
    name: d.name,
    level,
    types: ['normal'],
    stats: {
      hp: v * 2,
      attack: v,
      defense: v,
      'special-attack': v,
      'special-defense': v,
      speed: v,
    },
    moves: [{ name: 'Tackle', type: 'normal', power: 40, accuracy: 100, damageClass: 'physical' }],
  };
};

describe('TournamentService', () => {
  let failBuild = false;
  let failFetch = false;

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    failBuild = false;
    failFetch = false;
    const pokemon = vi.fn((id: number) => {
      if (failFetch) throw new Error('sync failure');
      return Promise.resolve(dto(id));
    });
    TestBed.configureTestingModule({
      providers: [
        {
          provide: PokeApiClient,
          useValue: {
            pokemon,
            type: () => Promise.resolve({ pokemon: [] }),
          },
        },
        {
          provide: BattlerFactory,
          useValue: {
            totalBaseStats: (d: PokemonDto) => d.stats.reduce((s, x) => s + x.base_stat, 0),
            buildBattlerFromDto: (d: PokemonDto, level: number) =>
              failBuild ? Promise.reject(new Error('boom')) : Promise.resolve(built(d, level)),
            battleSprite: () => 'sprite.png',
          },
        },
      ],
    });
  });

  const create = () => TestBed.inject(TournamentService);

  it('starts idle with nothing selected', () => {
    const svc = create();
    expect(svc.status()).toBe('idle');
    expect(svc.bracket()).toBeNull();
    expect(svc.currentMatchSetup()).toBeNull();
    expect(svc.champion()).toBeNull();
    expect(svc.rankedStandings()).toEqual([]);
    expect(svc.playerEliminated()).toBe(false);
  });

  it('builds a 16-trainer knockout bracket with a pending player match', async () => {
    const svc = create();
    await svc.startMode('classic');
    expect(svc.status()).toBe('ready');
    expect(svc.fieldList()).toHaveLength(16);
    expect(svc.fieldList().filter((t) => t.isRival)).toHaveLength(1);
    expect(svc.fieldList().filter((t) => t.isPlayer)).toHaveLength(1);
    const setup = svc.currentMatchSetup()!;
    expect(setup.player.isPlayer).toBe(true);
    expect(setup.playerTeam).toHaveLength(3);
    expect(svc.playerEliminated()).toBe(false);
  });

  it('winning every round crowns the player, logs the run once and pays the prize', async () => {
    const svc = create();
    await svc.startMode('classic');
    for (let i = 0; i < 4; i++) {
      expect(svc.status()).toBe('ready');
      svc.recordPlayerOutcome(true);
    }
    expect(svc.status()).toBe('done');
    expect(svc.champion()!.isPlayer).toBe(true);
    expect(svc.playerEliminated()).toBe(false);
    expect(svc.lastRun()!.placement).toBe(1);
    expect(svc.lastRun()!.playerWon).toBe(true);
    expect(svc.history()).toHaveLength(1);

    svc.recordPlayerOutcome(true); // nothing pending: ignored
    expect(svc.history()).toHaveLength(1);
  });

  it('losing eliminates the player and the CPU bracket plays out to a champion', async () => {
    const svc = create();
    await svc.startMode('classic');
    svc.recordPlayerOutcome(false);
    expect(svc.status()).toBe('done');
    expect(svc.playerEliminated()).toBe(true);
    expect(svc.champion()!.isPlayer).not.toBe(true);
    expect(svc.lastRun()!.playerWon).toBe(false);
    expect(svc.lastRun()!.placement).toBeGreaterThan(1);
  });

  it('losing the final records 2nd place and the runner-up prize', async () => {
    const svc = create();
    await svc.startMode('classic');
    for (let i = 0; i < 3; i++) svc.recordPlayerOutcome(true);
    expect(svc.currentMatchSetup()!.round).toBe('final');
    svc.recordPlayerOutcome(false);
    expect(svc.status()).toBe('done');
    expect(svc.lastRun()!.placement).toBe(2);
    expect(svc.lastRun()!.prize).toBe(164);
  });

  it('losing the semi-final records 3rd place', async () => {
    const svc = create();
    await svc.startMode('classic');
    svc.recordPlayerOutcome(true);
    svc.recordPlayerOutcome(true);
    svc.recordPlayerOutcome(false);
    expect(svc.lastRun()!.placement).toBe(3);
  });

  it('keeps lifetime totals in their own store (titles, prizes, match wins, runs)', async () => {
    const svc = create();
    await svc.startMode('classic');
    for (let i = 0; i < 4; i++) svc.recordPlayerOutcome(true);
    expect(svc.lifetime()).toMatchObject({ runs: 1, titles: 1, matchWins: 4, bestPlacement: 1 });
    expect(svc.lifetime().prizes).toBe(svc.lastRun()!.prize);
  });

  it('gives every attempt its own salted seed and marks the match in progress', async () => {
    const svc = create();
    await svc.startMode('classic');
    const id = svc.currentMatchSetup()!.match.id;
    svc.beginMatch();
    expect(svc.matchInProgress()).toBe(true);
    expect(svc.pickLocked()).toBe(true);
    const seed = svc.currentMatchSetup()!.seed!;
    expect(seed).toContain(`${id}#0`);
    expect(seed).not.toBe(`${id}#0`); // salted per run
    svc.recordPlayerOutcome(true);
    expect(svc.matchInProgress()).toBe(false);
  });

  it('a match left unfinished is settled as a loss (no free retry)', async () => {
    const svc = create();
    await svc.startMode('classic');
    svc.beginMatch();
    svc.settleAbandonedMatch();
    expect(svc.status()).toBe('done');
    expect(svc.lastRun()!.playerWon).toBe(false);
    expect(svc.lastRun()!.placement).toBe(9);
  });

  it('snapshots the run and resumes it after a reload; a mid-match reload is a loss', async () => {
    const svc = create();
    await svc.startMode('classic');
    svc.recordPlayerOutcome(true);
    svc.makePick('player');
    svc.beginMatch();
    expect(localStorage.getItem('pv:tournaments:run')).not.toBeNull();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: PokeApiClient, useValue: {} },
        { provide: BattlerFactory, useValue: {} },
      ],
    });
    const again = create();
    expect(again.savedRun()).not.toBeNull();
    expect(again.resumeRun()).toBe(true);
    // The quarterfinal was started before the reload, so it counted as a loss.
    expect(again.status()).toBe('done');
    expect(again.lastRun()!.placement).toBe(5);
    expect(again.savedRun()).toBeNull();
    expect(localStorage.getItem('pv:tournaments:run')).toBeNull();
  });

  it('resumes a league between matches with its standings', async () => {
    const svc = create();
    await svc.startMode('classic', 'swiss');
    svc.recordPlayerOutcome(true, [10, 10, 10], [0, 0, 0]);
    const played = svc.standings()!.find((s) => s.isPlayer)!.played;

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: PokeApiClient, useValue: {} },
        { provide: BattlerFactory, useValue: {} },
      ],
    });
    const again = create();
    expect(again.resumeRun()).toBe(true);
    expect(again.format()).toBe('swiss');
    expect(again.status()).toBe('ready');
    expect(again.standings()!.find((s) => s.isPlayer)!.played).toBe(played);
    expect(again.currentMatchSetup()).not.toBeNull();
  });

  it('abandoning a saved run records it as a loss and clears it', async () => {
    const svc = create();
    await svc.startMode('classic');
    svc.abandonSavedRun();
    expect(svc.history()).toHaveLength(1);
    expect(svc.history()[0]!.playerWon).toBe(false);
    expect(svc.savedRun()).toBeNull();
    expect(svc.status()).toBe('idle');
  });

  it('league formats keep the mode rules for the player match', async () => {
    const svc = create();
    await svc.startMode('inverse', 'round-robin');
    expect(svc.currentMatchSetup()!.rules).toEqual({ inverse: true });
  });

  it('draft mode works in a league too', async () => {
    const svc = create();
    await svc.startMode('draft', 'round-robin');
    expect(svc.status()).toBe('draft');
    await svc.confirmDraft(svc.draftPool().slice(0, 3));
    expect(svc.status()).toBe('ready');
    expect(svc.fieldList()).toHaveLength(8);
    expect(svc.standings()).not.toBeNull();
    expect(svc.currentMatchSetup()!.playerTeam.map((b) => b.id)).toEqual(
      svc
        .draftPool()
        .slice(0, 3)
        .map((b) => b.id),
    );
  });

  it('knocked-out trainers cannot be called; prices only count the survivors', async () => {
    const svc = create();
    await svc.startMode('classic');
    svc.recordPlayerOutcome(true); // the round of 16 is now decided
    const out = svc.fieldList().filter((t) => !svc.contenders().includes(t));
    expect(out.length).toBeGreaterThanOrEqual(8);
    svc.makePick(out[0]!.id);
    expect(svc.pick()).toBeNull();

    const survivor = svc.contenders().find((t) => !t.isPlayer)!;
    svc.makePick(survivor.id);
    // Priced against 8 survivors instead of 16, the call pays less than a blind one would.
    const blindPowers = svc.fieldList().map((t) => teamPower(t.team));
    expect(svc.pick()!.mult).toBeLessThanOrEqual(
      pickemMultiplier(teamPower(survivor.team), blindPowers),
    );
  });

  it('records the head-to-head result when the foe is the rival', async () => {
    const svc = create();
    await svc.startMode('classic');
    // Fight on until the rival shows up (or the player is out).
    let met = false;
    for (let i = 0; i < 4 && svc.status() === 'ready'; i++) {
      if (svc.currentMatchSetup()!.foe.isRival) {
        const before = svc.rival().playerWins;
        svc.recordPlayerOutcome(true);
        expect(svc.rival().playerWins).toBe(before + 1);
        met = true;
        break;
      }
      svc.recordPlayerOutcome(true);
    }
    // The rival is the strongest CPU so a winning streak always meets it before the title.
    expect(met).toBe(true);
  });

  it('carries surviving HP between rounds in survival mode', async () => {
    const svc = create();
    await svc.startMode('survival');
    expect(svc.mode()!.hpCarry).toBe(true);
    svc.recordPlayerOutcome(true, [7, 0, 3]);
    if (svc.status() === 'ready') {
      expect(svc.currentMatchSetup()!.playerStartHp).toEqual([7, 0, 3]);
    }
  });

  it('draft mode pauses for picks, then fills the field with CPU teams', async () => {
    const svc = create();
    await svc.startMode('draft');
    expect(svc.status()).toBe('draft');
    expect(svc.draftPool()).toHaveLength(9);

    await svc.confirmDraft(svc.draftPool().slice(0, 3));
    expect(svc.status()).toBe('ready');
    expect(svc.fieldList()).toHaveLength(16);
    expect(svc.fieldList().filter((t) => t.isPlayer)).toHaveLength(1);
    // Draft brackets are power-seeded like every other knockout.
    expect(svc.fieldList().every((t) => (t.seed ?? 0) > 0)).toBe(true);
    expect(svc.currentMatchSetup()!.playerTeam.map((b) => b.id)).toEqual(
      svc
        .draftPool()
        .slice(0, 3)
        .map((b) => b.id),
    );
  });

  it('confirmDraft without a mode does nothing', async () => {
    const svc = create();
    await svc.confirmDraft([]);
    expect(svc.status()).toBe('idle');
  });

  it('mono-type mode draws a type for the whole field', async () => {
    const svc = create();
    await svc.startMode('monotype');
    expect(svc.monoType()).not.toBeNull();
    expect(svc.status()).toBe('ready');
  });

  it('reports a load failure and returns to idle', async () => {
    failBuild = true;
    const svc = create();
    await svc.startMode('classic');
    expect(svc.error()).toBe('Could not load the tournament. Please try again.');
    expect(svc.status()).toBe('idle');
  });

  it('reports a draft-confirmation failure', async () => {
    const svc = create();
    await svc.startMode('draft');
    failFetch = true;
    await svc.confirmDraft(svc.draftPool().slice(0, 3));
    expect(svc.error()).toBe('Could not start the tournament. Please try again.');
    expect(svc.status()).toBe('idle');
  });

  it('runs a round-robin league to completion', async () => {
    const svc = create();
    await svc.startMode('classic', 'round-robin');
    expect(svc.format()).toBe('round-robin');
    expect(svc.fieldList()).toHaveLength(8);
    expect(svc.standings()).not.toBeNull();
    let guard = 0;
    while (svc.status() === 'ready' && guard++ < 20) {
      expect(svc.currentMatchSetup()).not.toBeNull();
      svc.recordPlayerOutcome(true);
    }
    expect(svc.status()).toBe('done');
    expect(svc.champion()).not.toBeNull();
    expect(svc.rankedStandings().length).toBe(8);
    expect(svc.history()).toHaveLength(1);
    expect(svc.lastRun()!.formatName).toBeTruthy();
  });

  it('runs a swiss league and records a loss', async () => {
    const svc = create();
    await svc.startMode('classic', 'swiss');
    expect(svc.format()).toBe('swiss');
    let guard = 0;
    while (svc.status() === 'ready' && guard++ < 20) svc.recordPlayerOutcome(false);
    expect(svc.status()).toBe('done');
    expect(svc.lastRun()!.playerWon).toBe(false);
  });

  it('league outcomes without an active league are ignored', () => {
    const svc = create();
    svc.format.set('swiss');
    svc.recordPlayerOutcome(true);
    expect(svc.status()).toBe('idle');
  });

  describe('crystal-ball pick', () => {
    it('makes, clears and locks a champion call', async () => {
      const svc = create();
      await svc.startMode('classic');
      const target = svc.fieldList().find((t) => !t.isPlayer && !t.isRival)!;

      svc.makePick('nobody'); // unknown trainer
      expect(svc.pick()).toBeNull();

      svc.makePick(target.id);
      expect(svc.pick()!.trainerId).toBe(target.id);
      expect(svc.pick()!.name).toBe(target.name);
      expect(svc.pick()!.mult).toBeGreaterThan(1);

      svc.clearPick();
      expect(svc.pick()).toBeNull();

      svc.makePick('player');
      expect(svc.pick()!.name).toBe('You');

      svc.lockPick();
      svc.clearPick();
      expect(svc.pick()).not.toBeNull();
      svc.makePick(target.id); // locked
      expect(svc.pick()!.trainerId).toBe('player');
    });

    it('cannot pick before the field exists', () => {
      const svc = create();
      svc.makePick('player');
      expect(svc.pick()).toBeNull();
    });

    it('a correct call pays the bonus and shows up in pickResult', async () => {
      const svc = create();
      await svc.startMode('classic');
      svc.makePick('player');
      const payout = svc.pick()!.payout;
      for (let i = 0; i < 4; i++) svc.recordPlayerOutcome(true);
      expect(svc.pickResult()!.hit).toBe(true);
      expect(svc.lastRun()!.pickBonus).toBe(payout);
    });

    it('a wrong call reports a miss', async () => {
      const svc = create();
      await svc.startMode('classic');
      svc.makePick('player');
      svc.recordPlayerOutcome(false);
      expect(svc.pickResult()!.hit).toBe(false);
    });
  });

  it('reset clears the run but keeps the history and rival', async () => {
    const svc = create();
    await svc.startMode('classic');
    svc.makePick('player');
    svc.lockPick();
    svc.recordPlayerOutcome(false);
    const rivalName = svc.rival().name;

    svc.reset();
    expect(svc.status()).toBe('idle');
    expect(svc.mode()).toBeNull();
    expect(svc.bracket()).toBeNull();
    expect(svc.fieldList()).toEqual([]);
    expect(svc.pick()).toBeNull();
    expect(svc.pickLocked()).toBe(false);
    expect(svc.lastRun()).toBeNull();
    expect(svc.history()).toHaveLength(1);
    expect(svc.rival().name).toBe(rivalName);
  });

  describe('quitting a cup', () => {
    it('pays no prize and no pick bonus for a forfeited run, but records it', async () => {
      const svc = create();
      await svc.startMode('classic');
      svc.makePick(svc.contenders().find((t) => !t.isPlayer)!.id);
      svc.forfeitRun();
      expect(svc.history()).toHaveLength(1);
      expect(svc.history()[0]!.prize).toBe(0);
      expect(svc.history()[0]!.pickBonus).toBeUndefined();
    });

    it('pays nothing when an unfinished league is abandoned from the lobby', async () => {
      const svc = create();
      await svc.startMode('classic', 'round-robin');
      svc.recordPlayerOutcome(true);
      svc.beginMatch();
      svc.abandonSavedRun();
      expect(svc.history()[0]!.prize).toBe(0);
    });
  });

  describe('a second tab', () => {
    const otherTab = (data: unknown): void => {
      if (data === null) localStorage.removeItem(`pv:${TOURNAMENT_RUN_KEY}`);
      else localStorage.setItem(`pv:${TOURNAMENT_RUN_KEY}`, JSON.stringify({ v: 1, data }));
      window.dispatchEvent(new StorageEvent('storage', { key: `pv:${TOURNAMENT_RUN_KEY}` }));
    };
    const stored = (): { runSalt: string } | null =>
      TestBed.inject(SaveService).read<{ runSalt: string } | null>(TOURNAMENT_RUN_KEY, null);

    it('makes the stale tab stop writing and offer the saved cup', async () => {
      const svc = create();
      await svc.startMode('classic');
      svc.beginMatch();
      const other = { ...stored()!, runSalt: 'other-tab', inProgress: null };
      otherTab(other);

      expect(svc.status()).toBe('idle');
      expect(svc.savedRun()!.runSalt).toBe('other-tab');
      svc.recordPlayerOutcome(true);
      svc.settleAbandonedMatch();
      expect(stored()!.runSalt).toBe('other-tab');
    });

    it('does not delete the other tab cup when a finished screen is left', async () => {
      const svc = create();
      await svc.startMode('classic');
      svc.recordPlayerOutcome(false);
      const snap = TestBed.inject(SaveService);
      snap.write(TOURNAMENT_RUN_KEY, { marker: true });
      svc.reset();
      expect(stored()).toEqual({ marker: true });
    });
  });
});
