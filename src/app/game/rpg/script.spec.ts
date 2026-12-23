import { describe, expect, it } from 'vitest';
import type { ScriptNode } from './rpg-types';
import { introScript, nextEffect, pushBranch, startScript, type ScriptStack } from './script';

function effects(stack: ScriptStack, flags: Set<string> = new Set()): string[] {
  const seen: string[] = [];
  for (;;) {
    const r = nextEffect(stack, (f) => flags.has(f));
    stack = r.stack;
    if (!r.effect) return seen;
    if (r.effect.kind === 'setFlag') flags.add(r.effect.flag);
    seen.push(r.effect.kind);
  }
}

describe('rpg script', () => {
  it('hands out one effect per node, asking for flags as it gets there', () => {
    const nodes: ScriptNode[] = [
      { ifFlag: 'x', then: [{ heal: true }] },
      { setFlag: 'x' },
      { ifFlag: 'x', then: [{ badge: 'b' }, { rematch: true }], else: [{ openShop: true }] },
      { giveStarter: true },
      { startTrainer: true },
      { mood: 'sad' },
      { depths: { do: 'petra' } },
      { giveItem: 'potion' },
      { starter: true },
    ];
    expect(effects(startScript(nodes))).toEqual(['setFlag', 'badge', 'rematch', 'startTrainer', 'mood', 'depths', 'giveItem', 'starter']);
  });

  it('runs a chosen branch before the rest, leaving the old stack alone', () => {
    const start = startScript([{ say: 'after' }]);
    expect(effects(pushBranch(start, [{ heal: true }]))).toEqual(['heal', 'say']);
    expect(start).toHaveLength(1);
    expect(effects(start)).toEqual(['say']);
  });

  it('adds the rules to a Nuzlocke intro and ends in the starter choice', () => {
    expect(effects(startScript(introScript(false)))).toEqual(['say', 'say', 'starter']);
    expect(effects(startScript(introScript(true)))).toHaveLength(7);
  });
});
