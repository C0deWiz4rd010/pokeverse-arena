import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ShortcutsService, hasModifier, isTypingTarget } from './keyboard';

function key(init: KeyboardEventInit & { target?: HTMLElement }): KeyboardEvent {
  const ev = new KeyboardEvent('keydown', { bubbles: true, ...init });
  (init.target ?? document.body).dispatchEvent(ev);
  return ev;
}

describe('keyboard helpers', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('recognises typing targets', () => {
    const input = document.createElement('input');
    const div = document.createElement('div');
    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    const inner = document.createElement('span');
    editor.append(inner);
    document.body.append(input, div, editor);
    expect(isTypingTarget(input)).toBe(true);
    expect(isTypingTarget(div)).toBe(false);
    expect(isTypingTarget(inner)).toBe(true);
    expect(isTypingTarget(null)).toBe(false);
  });

  it('detects modifier combos', () => {
    expect(hasModifier(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }))).toBe(true);
    expect(hasModifier(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true }))).toBe(
      true,
    );
    expect(hasModifier(new KeyboardEvent('keydown', { key: 's' }))).toBe(false);
  });

  it('accepts plain keys only, outside inputs and dialogs', () => {
    const svc = TestBed.inject(ShortcutsService);
    expect(svc.accepts(key({ key: 's' }))).toBe(true);
    expect(svc.accepts(key({ key: 's', metaKey: true }))).toBe(false);
    expect(svc.accepts(key({ key: 'ArrowRight', repeat: true }))).toBe(false);
    expect(svc.accepts(key({ key: 'ArrowRight', repeat: true }), { allowRepeat: true })).toBe(true);
    const input = document.createElement('input');
    document.body.append(input);
    expect(svc.accepts(key({ key: 's', target: input }))).toBe(false);
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    document.body.append(dialog);
    expect(svc.accepts(key({ key: 's' }))).toBe(false);
  });

  it('can be switched off and remembers the choice', () => {
    const svc = TestBed.inject(ShortcutsService);
    svc.setEnabled(false);
    expect(svc.accepts(key({ key: 's' }))).toBe(false);
    TestBed.resetTestingModule();
    expect(TestBed.inject(ShortcutsService).enabled()).toBe(false);
  });
});
