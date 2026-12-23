/** The rival: which partner Blue picked, how far his story has come and where he stands. Pure. */
import type { Direction, MapDef, NpcDef, RivalStage, RpgSave, ScriptNode, StarterSpecies, TrainerDef } from './rpg-types';

const NAME = 'Rival Blue';
/** Starter lines in dex order, so `ceil(dex / 3)` finds the line. */
const LINES: readonly StarterSpecies[] = ['bulbasaur', 'charmander', 'squirtle'];

/** The partner Oak gave; older saves tell it from the line they still own or caught. */
export function starterOf(save: RpgSave): StarterSpecies {
  if (save.starter) return save.starter;
  const owned = [...save.party, ...save.box, ...(save.nuzlocke?.fallen ?? [])].map((m) => m.dexId);
  const dex = [...owned, ...save.caught].find((id) => id >= 1 && id <= 9);
  return dex ? LINES[Math.ceil(dex / 3) - 1]! : 'bulbasaur';
}

/** Which appearance is due; 0 before the first partner. An unbeaten earlier one expires. */
export function rivalStage(save: RpgSave): 0 | RivalStage {
  if (!save.flags['starter']) return 0;
  if (save.flags['beat-champion']) return 5;
  if (save.badges.includes('Tide Badge')) return 4;
  if (save.badges.includes('Knuckle Badge')) return 3;
  return save.badges.includes('Hive Badge') || save.flags['visited:stonehollow'] ? 2 : 1;
}

/** The line that beats the player's, as base, middle and final form, and the two that travel with it. */
const COUNTER: Readonly<Record<StarterSpecies, { line: readonly [string, string, string]; partners: readonly [string, string] }>> = {
  bulbasaur: { line: ['charmander', 'charmeleon', 'charizard'], partners: ['gyarados', 'exeggcute'] },
  charmander: { line: ['squirtle', 'wartortle', 'blastoise'], partners: ['growlithe', 'exeggcute'] },
  squirtle: { line: ['bulbasaur', 'ivysaur', 'venusaur'], partners: ['growlithe', 'gyarados'] },
};
const EVOLVED: Readonly<Record<string, string>> = { exeggcute: 'exeggutor', growlithe: 'arcanine' };
const ACE_LEVEL: Readonly<Record<RivalStage, number>> = { 1: 4, 2: 14, 3: 24, 4: 30, 5: 40 };

export function rivalTeam(starter: StarterSpecies, stage: RivalStage): TrainerDef['team'] {
  const { line, partners } = COUNTER[starter];
  const level = ACE_LEVEL[stage];
  const ace = { species: line[level >= 36 ? 2 : level >= 16 ? 1 : 0], level };
  const mon = (species: string, lv: number) => ({ species: stage >= 4 ? EVOLVED[species] ?? species : species, level: lv });
  switch (stage) {
    case 1:
      return [ace];
    case 2:
      return [mon('pidgeotto', 12), ace];
    case 3:
    case 4: {
      const lv = stage === 3 ? 22 : 28;
      return [mon('pidgeotto', lv), mon(partners[0], lv), mon(partners[1], lv), ace];
    }
    case 5:
      return [mon('pidgeot', 37), mon(partners[0], 37), mon(partners[1], 38), mon('alakazam', 38), mon('snorlax', 38), ace];
  }
}

const say = (text: string): ScriptNode => ({ say: text, speaker: NAME });

interface Stage {
  readonly flag: string;
  readonly reward: number;
  readonly lines: readonly string[];
  readonly intro: string;
  readonly defeat: string;
  readonly ending?: string;
}

const STAGES: Readonly<Record<RivalStage, Stage>> = {
  1: {
    flag: 'beat-rival-1',
    reward: 200,
    lines: ['Rival Blue: So Oak gave you one too? I picked the one that beats yours. Obviously.'],
    intro: 'First battle ever. Try not to cry!',
    defeat: 'Huh. Beginner’s luck. That’s all it was!',
  },
  2: {
    flag: 'beat-rival',
    reward: 800,
    lines: ['Rival Blue: Did you see that falling star? It came down somewhere east. I’m going to be the one who finds it.'],
    intro: 'Heh, took you long enough. Let’s see your team!',
    defeat: 'Not bad… I’ll be back stronger.',
  },
  3: {
    flag: 'beat-rival-3',
    reward: 1500,
    lines: [
      'Rival Blue: I found a shard on this beach. My team got restless just looking at it.',
      'Rival Blue: Power like that is wasted on people who play nice.',
    ],
    intro: 'Let’s see if friendship still beats training!',
    defeat: 'Again? What do you have that I don’t?',
  },
  4: {
    flag: 'beat-rival-4',
    reward: 2600,
    lines: [
      'Rival Blue: I pushed them too hard. Pidgeotto wouldn’t even look at me this morning.',
      'Rival Blue: One more fight. I need to know I’m still any good.',
    ],
    intro: 'Don’t hold back!',
    defeat: '…Thanks for not going easy. I have some thinking to do.',
  },
  5: {
    flag: 'beat-rival-5',
    reward: 8000,
    lines: [
      'Rival Blue: You’re the Champion. I used to think that would make me hate you.',
      'Rival Blue: I left the shard in the crater. My team came back to me without it.',
      'Rival Blue: So this one is just us. No stars, no excuses.',
    ],
    intro: 'Everything we’ve got. Together!',
    defeat: 'Ha… that was the best battle of my life. Same time tomorrow?',
    ending: '⭐ The star has come to rest. Blue is your friend again.',
  },
};

const NUZLOCKE_WARNING: ScriptNode = { say: 'Careful: in a Nuzlocke run this can cost you partners.' };

function offer(fight: ScriptNode, nuzlocke: boolean): readonly ScriptNode[] {
  return [
    ...(nuzlocke ? [NUZLOCKE_WARNING] : []),
    {
      choice: 'Battle now?',
      options: [
        { label: 'Bring it on', then: [fight] },
        { label: 'Not yet', then: [say('Rival Blue: Fine. I can wait. Not long, though.')] },
      ],
    },
  ];
}

function rivalScript(stage: RivalStage, beaten: boolean, nuzlocke: boolean): readonly ScriptNode[] {
  if (beaten) return [say('Rival Blue: Rematch? I never say no.'), ...offer({ rematch: true }, nuzlocke)];
  const mood: readonly ScriptNode[] = stage === 5 ? [{ mood: 'sad' }] : [];
  return [...mood, ...STAGES[stage].lines.map(say), ...offer({ startTrainer: true }, nuzlocke)];
}

/** The rival as a map authors him, with the team against a Bulbasaur; `stageMap` adapts it. */
export function rivalNpc(stage: RivalStage, x: number, y: number, facing: Direction): NpcDef {
  const { flag, reward, intro, defeat, ending } = STAGES[stage];
  return {
    id: NAME,
    x,
    y,
    facing,
    sprite: 'rival',
    kind: 'talk',
    rival: stage,
    script: rivalScript(stage, false, false),
    trainer: { name: NAME, team: rivalTeam('bulbasaur', stage), reward, intro, defeat, flag, ending },
  };
}

const staged = new WeakMap<MapDef, Map<string, MapDef>>();

/**
 * The map as this save sees it: only the rival who is due, with the team that counters the player's.
 * The same object comes back for the same map and variant, so renderers and caches stay stable.
 */
export function stageMap(map: MapDef, save: RpgSave): MapDef {
  if (!map.npcs.some((n) => n.rival)) return map;
  const stage = rivalStage(save);
  const beaten = !!stage && !!save.flags[STAGES[stage].flag];
  const starter = starterOf(save);
  const nuzlocke = !!save.nuzlocke;
  const variant = `${stage}:${beaten}:${starter}:${nuzlocke}`;
  const cache = staged.get(map) ?? new Map<string, MapDef>();
  staged.set(map, cache);
  let out = cache.get(variant);
  if (!out) {
    const npcs = map.npcs.flatMap((n): NpcDef[] => {
      if (!n.rival) return [n];
      // only the last one stays once beaten, for the daily rematch
      if (n.rival !== stage || (beaten && stage !== 5)) return [];
      return [{ ...n, script: rivalScript(stage, beaten, nuzlocke), trainer: { ...n.trainer!, team: rivalTeam(starter, stage) } }];
    });
    out = { ...map, npcs, variant };
    cache.set(variant, out);
  }
  return out;
}
