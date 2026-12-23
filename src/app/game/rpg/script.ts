/**
 * The script VM as a pure state machine: it walks the node stack and hands back one effect at a
 * time. Conditions are resolved here, everything that changes the game is the caller's job.
 */
import type { DepthsAction, ItemId, ScriptNode } from './rpg-types';

export interface ScriptFrame {
  readonly nodes: readonly ScriptNode[];
  readonly i: number;
}
export type ScriptStack = readonly ScriptFrame[];

export type ScriptEffect =
  | { readonly kind: 'say'; readonly say: string; readonly speaker?: string }
  | {
      readonly kind: 'choice';
      readonly choice: string;
      readonly options: readonly { readonly label: string; readonly then: readonly ScriptNode[] }[];
    }
  | { readonly kind: 'giveItem'; readonly item: ItemId; readonly qty: number }
  | { readonly kind: 'setFlag'; readonly flag: string }
  | { readonly kind: 'badge'; readonly badge: string }
  | { readonly kind: 'starter' }
  | { readonly kind: 'heal' }
  | { readonly kind: 'rematch' }
  | { readonly kind: 'openShop' }
  | { readonly kind: 'startTrainer' }
  | { readonly kind: 'mood'; readonly mood: 'sad' }
  | { readonly kind: 'depths'; readonly action: DepthsAction };

export function startScript(nodes: readonly ScriptNode[]): ScriptStack {
  return [{ nodes, i: 0 }];
}

/** Run `nodes` next, then carry on where the script was. */
export function pushBranch(stack: ScriptStack, nodes: readonly ScriptNode[]): ScriptStack {
  return [...stack, { nodes, i: 0 }];
}

function effectOf(node: ScriptNode): ScriptEffect | null {
  if ('say' in node) return { kind: 'say', say: node.say, speaker: node.speaker };
  if ('choice' in node) return { kind: 'choice', choice: node.choice, options: node.options };
  if ('giveItem' in node) return { kind: 'giveItem', item: node.giveItem, qty: node.qty ?? 1 };
  if ('setFlag' in node) return { kind: 'setFlag', flag: node.setFlag };
  if ('badge' in node) return { kind: 'badge', badge: node.badge };
  if ('starter' in node) return { kind: 'starter' };
  if ('heal' in node) return { kind: 'heal' };
  if ('rematch' in node) return { kind: 'rematch' };
  if ('openShop' in node) return { kind: 'openShop' };
  if ('startTrainer' in node) return { kind: 'startTrainer' };
  if ('mood' in node) return { kind: 'mood', mood: node.mood };
  if ('depths' in node) return { kind: 'depths', action: node.depths };
  return null; // `giveStarter` is declared but does nothing yet
}

/**
 * The next effect and the stack after it; `effect` is null when the script is over. `hasFlag` is
 * asked when a condition is reached, so flags set earlier in the same script count.
 */
export function nextEffect(
  stack: ScriptStack,
  hasFlag: (flag: string) => boolean,
): { stack: ScriptStack; effect: ScriptEffect | null } {
  const rest = [...stack];
  while (rest.length) {
    const top = rest[rest.length - 1]!;
    if (top.i >= top.nodes.length) {
      rest.pop();
      continue;
    }
    const node = top.nodes[top.i]!;
    rest[rest.length - 1] = { nodes: top.nodes, i: top.i + 1 };
    if ('ifFlag' in node) {
      rest.push({ nodes: hasFlag(node.ifFlag) ? node.then : node.else ?? [], i: 0 });
      continue;
    }
    const effect = effectOf(node);
    if (effect) return { stack: rest, effect };
  }
  return { stack: rest, effect: null };
}

/** The guided start of a new game, ending in the starter choice. */
export function introScript(nuzlocke: boolean): readonly ScriptNode[] {
  return [
    { say: 'Welcome to your PokéVerse adventure!' },
    ...(nuzlocke
      ? [
          { say: '💀 This is a NUZLOCKE run. The rules are law:', speaker: 'Prof. Oak' },
          { say: '1) Only the FIRST wild Pokémon on each route may be caught.' },
          { say: '2) A fainted partner is gone forever.' },
          { say: '3) If your whole party falls, the run — and this save — ends.' },
        ]
      : []),
    { say: 'Prof. Oak: Take one of these three partners — choose well!', speaker: 'Prof. Oak' },
    { starter: true },
  ];
}

/** A league-tier rematch: the Champion's challengers come back with full teams. */
export function leagueRematchScript(name: string, rewardOpen: boolean): readonly ScriptNode[] {
  return [
    { say: `${name}: So the Champion is back. I have trained a whole new team for this!`, speaker: name },
    ...(rewardOpen
      ? []
      : [{ say: 'You already claimed today’s big reward here. Another win pays less.' }]),
    {
      choice: 'Take on the league rematch?',
      options: [
        { label: 'Bring it on', then: [{ rematch: true }] },
        { label: 'Not now', then: [{ say: `${name}: Come find me when you're ready.`, speaker: name }] },
      ],
    },
  ];
}

/** Said once by the first Center's nurse and the first Mart's clerk. */
export const TRAVEL_TIP: readonly ScriptNode[] = [
  { say: 'All healed! Open the Map (button or M) to fly back to any town whose Center you have used.', speaker: 'Nurse' },
];
export const SELL_TIP: readonly ScriptNode[] = [
  { say: 'Welcome! I also buy what you no longer need, at half price. Pick Sell at the counter.', speaker: 'Clerk' },
  { openShop: true },
];

/** A beaten trainer's offer to fight again. */
export function rematchScript(name: string): readonly ScriptNode[] {
  return [
    { say: `${name}: Back again? I've been training for a rematch!`, speaker: name },
    {
      choice: 'Accept the rematch?',
      options: [
        { label: 'Bring it on', then: [{ rematch: true }] },
        { label: 'Not now', then: [{ say: `${name}: Come find me when you're ready.`, speaker: name }] },
      ],
    },
  ];
}
