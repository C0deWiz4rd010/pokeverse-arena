import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ScriptNode } from '../../../game/rpg/rpg-types';
import { DialogueService, type GameEffect } from './dialogue.service';
import { RpgStore } from './rpg-store';

describe('dialogue service', () => {
  beforeEach(() => TestBed.resetTestingModule());

  const setup = () => ({ talk: TestBed.inject(DialogueService), store: TestBed.inject(RpgStore) });

  it('keeps the script a handler starts, and drops the rest of the old one', () => {
    const { talk, store } = setup();
    const seen: string[] = [];
    const apply = (e: GameEffect): void => {
      seen.push(e.kind);
      if (e.kind === 'depths') talk.run([{ choice: 'Where to?', options: [{ label: 'Back', then: [] }] }], undefined, apply);
    };
    talk.run([{ depths: { do: 'petra' } }, { heal: true }], undefined, apply);
    expect(talk.dialogue()?.text).toBe('Where to?');
    expect(store.phase()).toBe('dialogue');
    talk.choose(0, apply);
    expect(seen).toEqual(['depths']);
    expect(store.phase()).toBe('overworld');
  });

  it('holds a mood until the script ends or is stopped', () => {
    const { talk } = setup();
    const nodes: ScriptNode[] = [{ mood: 'sad' }, { say: 'Well.' }];
    const apply = (): void => {
      throw new Error('a mood is not an effect on the game');
    };
    talk.run(nodes, undefined, apply);
    expect(talk.mood()).toBe('sad');
    talk.advance(apply);
    expect(talk.mood()).toBeNull();
    talk.run(nodes, undefined, apply);
    talk.stop();
    expect(talk.mood()).toBeNull();
  });
});
