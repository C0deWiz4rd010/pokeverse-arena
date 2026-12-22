import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OverworldInput } from '../overworld/input';
import { RpgService, type DialogueState } from '../rpg.service';
import { DialogueBoxComponent } from './dialogue-box';

describe('DialogueBoxComponent keys', () => {
  const cleanup: (() => void)[] = [];
  afterEach(() => {
    cleanup.splice(0).forEach((fn) => fn());
    vi.useRealTimers();
  });

  /** A one-line conversation in front of a live overworld input. */
  function setup() {
    vi.useFakeTimers();
    let phase = 'dialogue';
    let talked = 0;
    const dialogue = signal<DialogueState | null>({ text: 'Hi' });
    const svc = {
      dialogue,
      advance: () => {
        dialogue.set(null);
        phase = 'overworld';
      },
      choose: () => undefined,
    };
    TestBed.configureTestingModule({ providers: [{ provide: RpgService, useValue: svc }] });
    const fixture = TestBed.createComponent(DialogueBoxComponent);
    fixture.detectChanges();
    const input = new OverworldInput({
      phase: () => phase,
      interact: () => talked++,
      openMenu: () => undefined,
      fire: () => undefined,
    });
    const surface = document.createElement('div');
    document.body.appendChild(surface);
    input.attach(surface);
    cleanup.push(() => {
      input.detach();
      surface.remove();
      fixture.destroy();
    });
    vi.runAllTimers(); // typewriter done
    const press = (key: string, init: KeyboardEventInit = {}) =>
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
      );
    return { press, phase: () => phase, talked: () => talked };
  }

  for (const key of ['z', 'Enter', ' ']) {
    it(`closing the last line with "${key}" does not restart the conversation`, () => {
      const ctx = setup();
      ctx.press(key);
      expect(ctx.phase()).toBe('overworld');
      expect(ctx.talked()).toBe(0);
      ctx.press(key, { repeat: true });
      expect(ctx.talked()).toBe(0);
    });
  }

  it('leaves Ctrl+Enter and a held key alone', () => {
    const ctx = setup();
    ctx.press('Enter', { ctrlKey: true });
    ctx.press('Enter', { repeat: true });
    expect(ctx.phase()).toBe('dialogue');
  });
});
