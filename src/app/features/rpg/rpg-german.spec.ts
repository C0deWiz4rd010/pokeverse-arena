import { describe, expect, it } from 'vitest';
import { DE } from '../../core/i18n/de';
import { DE_PATTERNS } from '../../core/i18n/de.patterns';
import { Translator } from '../../core/i18n/translator';
import { STATUS_INFO, itemName } from '../../game/engine';
import { BADGE_BOONS } from '../../game/rpg/boons';
import { ITEMS } from '../../game/rpg/items-catalog';
import { MAPS } from '../../game/rpg/maps';
import { QUESTS } from '../../game/rpg/quests';
import { DISHES } from '../../game/rpg/cooking';
import { DEPTHS_REWARDS, wardenTrainer } from '../../game/rpg/depths/tables';
import { DEPTHS_RELICS } from '../../game/rpg/depths/ids';
import { exchangeMenu, exitMenu, petraClosed, petraGreeting, recordsLine, relicMenu, startMenu, wardenDone } from '../../game/rpg/depths/script';
import { rivalNpc } from '../../game/rpg/rival';
import { CALLS } from '../../game/rpg/story';
import type { ScriptNode, TrainerDef } from '../../game/rpg/rpg-types';

/**
 * The Adventure must read fully German. This walks the game data and lists every English text
 * without a German dictionary entry; literals in templates are covered by `npm run i18n:check`.
 */

const missingExact = (texts: Iterable<string>): string[] =>
  [...new Set(texts)].filter((t) => DE[t] === undefined).sort();

function scriptTexts(nodes: readonly ScriptNode[], out: string[]): void {
  for (const n of nodes) {
    if ('say' in n) out.push(n.say, ...(n.speaker ? [n.speaker] : []));
    else if ('choice' in n) {
      out.push(n.choice);
      for (const o of n.options) {
        out.push(o.label);
        scriptTexts(o.then, out);
      }
    } else if ('ifFlag' in n) {
      scriptTexts(n.then, out);
      scriptTexts(n.else ?? [], out);
    }
  }
}

function trainerTexts(t: TrainerDef): string[] {
  return [t.name, t.intro, t.defeat, t.badge, t.ending].filter((s): s is string => !!s);
}

describe('Adventure in German', () => {
  const maps = Object.values(MAPS);

  it('translates every map name and sign', () => {
    expect(missingExact(maps.flatMap((m) => [m.name, ...m.signs.map((s) => s.text)]))).toEqual([]);
  });

  it('translates every NPC line, choice, speaker and trainer', () => {
    const texts: string[] = [];
    for (const npc of maps.flatMap((m) => m.npcs)) {
      scriptTexts(npc.script, texts);
      if (npc.trainer) texts.push(...trainerTexts(npc.trainer));
      // An NPC without a script is named in "{} has nothing to say."
      else if (npc.kind === 'talk' && !npc.script.length) texts.push(npc.id);
    }
    expect(texts.length).toBeGreaterThan(50);
    expect(missingExact(texts)).toEqual([]);
  });

  it('translates the rival, Oak’s calls and the camp dishes', () => {
    const texts: string[] = CALLS.flatMap((c) => Object.values(c).flatMap((v) => (Array.isArray(v) ? v : [])) as ScriptNode[]).flatMap((n) => {
      const out: string[] = [];
      scriptTexts([n], out);
      return out;
    });
    for (const stage of [1, 2, 3, 4, 5] as const) {
      const npc = rivalNpc(stage, 0, 0, 'down');
      scriptTexts(npc.script, texts);
      if (npc.trainer) texts.push(...trainerTexts(npc.trainer));
    }
    for (const d of DISHES) texts.push(...Object.values(d).filter((v): v is string => typeof v === 'string' && /^[A-Z]/.test(v)));
    expect(texts.length).toBeGreaterThan(30);
    expect(missingExact(texts)).toEqual([]);
  });

  it('translates the Crystal Depths', () => {
    const asked = new Set<string>();
    const t = (text: string) => (asked.add(text), text);
    const depths = { shards: 1, deepest: 5, best: 9, guardians: 1, runs: 1, lift: 6 };
    const texts: string[] = trainerTexts(wardenTrainer(5));
    for (const script of [petraClosed, petraGreeting(1, t), startMenu(6, true, t), relicMenu(DEPTHS_RELICS, t), exchangeMenu(99, {}, 0, t), recordsLine(depths, t), exitMenu(3, t), wardenDone])
      scriptTexts(script, texts);
    for (const r of DEPTHS_REWARDS) texts.push(...Object.values(r).filter((v): v is string => typeof v === 'string' && /^\d* ?[A-Z]/.test(v)));
    expect(missingExact([...asked])).toEqual([]);
    // what t() already filled in is no key any more; it was checked above
    expect(missingExact(texts.filter((s) => !/\d|: /.test(s)))).toEqual([]);
  });

  it('translates items, held items, quests, badge boons and status tags', () => {
    const items = Object.values(ITEMS);
    expect(
      missingExact([
        ...items.flatMap((i) => [i.name, i.desc]),
        ...items.flatMap((i) => (i.held ? [itemName(i.held)] : [])),
        ...QUESTS.flatMap((q) => [q.title, q.hint]),
        ...BADGE_BOONS.flatMap((b) => [b.badge, b.name, b.desc]),
        ...Object.values(STATUS_INFO)
          .map((s) => s.tag)
          .filter((tag) => /[A-Za-z]/.test(tag)),
        'day',
        'night',
        'dawn',
        'dusk',
      ]),
    ).toEqual([]);
  });

  it('translates the sentences the code builds with slots', () => {
    expect(
      missingExact([
        'Found {0}!',
        'Found {0} ×{1}!',
        '{0} gained {1} XP!',
        '{0} gained {1} XP! (EXP Share)',
        '{0} grew to Lv{1}!',
        '💀 {0} (Lv{1}) fell in battle… gone forever.',
        'You got {0} ₽ for winning!',
        '🏅 You earned the {0}!',
        '{0} was added to your team!',
        '{0} was added to your storage box!',
        '✨ Shiny {0} was added to your team!',
        '✨ Shiny {0} was added to your storage box!',
        '{0} partner fell along the way. The save has been laid to rest — honor them with a fresh start.',
        '{0} partners fell along the way. The save has been laid to rest — honor them with a fresh start.',
        'Run faster',
        'Buy {0} for {1} ₽',
        'Owned: {0}',
        'Cancel renaming {0}',
        'Make {0} (Lv{1}) the lead',
        'Move {0} (Lv{1}) to Box',
        'Rename {0} (Lv{1})',
        'Take item from {0} (Lv{1})',
        'Withdraw {0} (Lv{1})',
      ]),
    ).toEqual([]);
  });

  it('translates the messages of the service and the battle', () => {
    const translator = new Translator({ DE, DE_PATTERNS });
    // Samples of runtime strings that go through `| t`: a hit is an entry or a sentence pattern.
    const samples = [
      'Ranger: “The road ahead is closed until you hold the Hive Badge.”',
      'The Repel wore off.',
      'Pikachu is hurt by poison!',
      'Your team was empty, so partners from the storage box joined you.',
      'You scurried back to safety, all healed up.',
      'You need at least one Pokémon with you.',
      'Your team is full (6).',
      'Your Pokémon are bursting with energy!',
      'Sam has nothing to say.',
      'The water is calm. A fishing rod might change that…',
      'Not even a nibble.',
      'You cast the Old Rod… …',
      'A bite!',
      '🔗 Catch combo 3×! Shiny odds rising…',
      'The Pidgey combo broke…',
      'The bush is picked bare — try again tomorrow.',
      '🫐 You foraged a Potion!',
      'You have none of those.',
      'A Repel is already working.',
      'Wild Pokémon will keep away for 100 steps.',
      'No Pokémon there.',
      'Pikachu is already holding that.',
      'Pikachu now holds the Leftovers — the Lum Berry went back in the Bag.',
      'Pikachu is now holding the Leftovers.',
      'It would have no effect.',
      'Pikachu was revived!',
      'Pikachu has fainted — use a Revive.',
      'HP is already full.',
      'Pikachu recovered HP!',
      'Pikachu’s status was healed!'.replace('’', "'"),
      'You cannot use that here.',
      'Took the Leftovers from Pikachu.',
      'Bought Potion!',
      'You can only use that in battle.',
      'Adventure saved.',
      "Red's Nuzlocke run is over",
      'Pikachu — excellent choice! Your adventure begins!',
      'What? Pikachu is evolving!',
      'Congratulations! Pikachu evolved into Raichu!',
      'Youngster Sam wants to battle!',
      'The hooked Magikarp attacks!',
      'A wild Pidgey appeared!',
      '✨ It sparkles — a shiny!',
      'Go, Pikachu!',
      'The battle could not be restored. Try again once you are online.',
      'The wild Pokémon fled before the battle began.',
      'No fainted Pokémon to revive.',
      'You cannot use that now.',
      'You used a Potion.',
      "You can't catch another Trainer's Pokémon!",
      "Nuzlocke: this route's only catch chance is already spent!",
      'You threw a Poké Ball!',
      'Gotcha! Pidgey was caught!',
      'Oh no! Pidgey broke free!',
      'Got away safely!',
      'Choose your next Pokémon!',
      'Your whole party has fallen. The run ends here…',
      'You are out of usable Pokémon…',
    ];
    expect(samples.filter((s) => translator.translate(s) === s)).toEqual([]);
  });
});
