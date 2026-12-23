import { describe, expect, it } from 'vitest';
import { makePartyMon } from './party';
import { defaultSave } from './save';
import { CALLS, CATCH_LINE, takeCall } from './story';
import type { RpgSave } from './rpg-types';

const save = (patch: Partial<RpgSave> = {}, flags: Record<string, boolean> = {}): RpgSave => ({
  ...defaultSave('Red', false, 1),
  party: [makePartyMon('a', 1, 5, 20)],
  ...patch,
  flags: { starter: true, ...flags },
});
const lines = (call: ReturnType<typeof takeCall>) => call!.script.map((n) => ('say' in n ? n.say : ''));

describe('Oak’s calls', () => {
  it('stays quiet until something happened', () => {
    expect(takeCall(save())).toBeNull();
  });

  it('calls once per step of the story, with Oak speaking', () => {
    const first = takeCall(save({}, { 'first-battle': true }))!;
    expect(lines(first)).toEqual([CATCH_LINE]);
    expect(first.script.every((n) => 'say' in n && n.speaker === 'Prof. Oak')).toBe(true);
    expect(first.save.flags['tip:call-catch']).toBe(true);
    expect(takeCall(first.save)).toBeNull();
  });

  it('adds the Nuzlocke rule to the catching tip', () => {
    const call = takeCall(save({ nuzlocke: { usedEncounters: [], fallen: [] } }, { 'first-battle': true }));
    expect(lines(call)).toHaveLength(2);
  });

  it('gives an old save only the newest call', () => {
    const old = save({ badges: ['Hive Badge', 'Boulder Badge', 'Knuckle Badge', 'Tide Badge'], caught: [1, 16] }, { 'first-battle': true, 'beat-champion': true });
    const call = takeCall(old)!;
    expect(lines(call)[0]).toContain('Champion!');
    expect(takeCall(call.save)).toBeNull();
    for (const id of ['catch', 'team', 'star', 'moves', 'cove', 'pass', 'crater']) expect(call.save.flags[`tip:call-${id}`]).toBe(true);
    expect(call.save.flags['tip:call-builder']).toBeUndefined();
  });

  it('has a distinct id per call', () => {
    expect(new Set(CALLS.map((c) => c.id)).size).toBe(CALLS.length);
  });
});
