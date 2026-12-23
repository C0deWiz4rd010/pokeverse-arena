import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BattleMove } from '../../../game/engine';
import { MoveButtonComponent } from './move-button';

const flamethrower: BattleMove = {
  name: 'flamethrower',
  type: 'fire',
  power: 90,
  accuracy: 100,
  damageClass: 'special',
  pp: 16,
};

describe('MoveButtonComponent PP display', () => {
  let fixture: ComponentFixture<MoveButtonComponent>;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    fixture.destroy();
  });

  function mount(move: BattleMove, ppLeft?: number | null): HTMLElement {
    fixture = TestBed.createComponent(MoveButtonComponent);
    fixture.componentRef.setInput('move', move);
    if (ppLeft !== undefined) fixture.componentRef.setInput('ppLeft', ppLeft);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const tipCell = (el: HTMLElement, label: string) =>
    [...el.querySelectorAll('.tip .cell')].find((c) => c.querySelector('i')?.textContent === label);

  it('shows remaining / max PP on the button and in the tooltip', () => {
    const el = mount(flamethrower, 9);
    const chip = el.querySelector('.stat.pp')!;
    expect(chip.textContent).toContain('PP 9/16');
    expect(chip.getAttribute('data-pp')).toBeNull();
    expect(tipCell(el, 'PP left')!.querySelector('b')!.textContent).toBe('9/16');
    expect(tipCell(el, 'Max PP')).toBeUndefined();
    expect(el.querySelector('button.mv')!.getAttribute('aria-label')).toContain('9 of 16 PP left');
  });

  it('warns when PP runs low and marks an empty move', () => {
    let el = mount(flamethrower, 4);
    expect(el.querySelector('.stat.pp')!.getAttribute('data-pp')).toBe('low');
    fixture.destroy();
    el = mount(flamethrower, 0);
    expect(el.querySelector('.stat.pp')!.getAttribute('data-pp')).toBe('empty');
    expect(el.querySelector('.stat.pp')!.textContent).toContain('PP 0/16');
  });

  it('labels the static value as the maximum when the battle does not track PP', () => {
    const el = mount(flamethrower);
    expect(el.querySelector('.stat.pp')).toBeNull();
    expect(tipCell(el, 'Max PP')!.querySelector('b')!.textContent).toBe('16');
    expect(el.querySelector('button.mv')!.getAttribute('aria-label')).not.toContain('PP');
  });

  it('says whether it is marked, but only where moves are marked first', () => {
    const el = mount(flamethrower);
    const button = el.querySelector('button.mv')!;
    expect(button.hasAttribute('aria-pressed')).toBe(false);
    fixture.componentRef.setInput('pressed', false);
    fixture.detectChanges();
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(el.querySelector('.mv-check')).toBeNull();
    fixture.componentRef.setInput('pressed', true);
    fixture.detectChanges();
    expect(button.getAttribute('aria-pressed')).toBe('true');
    // the check mark must not share the row of the name, or the name breaks when it appears
    expect(el.querySelector('.mv-check')).not.toBeNull();
    expect(el.querySelector('.mv-head .mv-check')).toBeNull();
  });

  it('keeps the effectiveness out of the row of the name, whatever its length', () => {
    const el = mount(flamethrower);
    fixture.componentRef.setInput('defenderTypes', ['grass']);
    for (const name of ['flamethrower', 'ember', 'earthquake']) {
      fixture.componentRef.setInput('move', { ...flamethrower, name });
      fixture.detectChanges();
      expect(el.querySelector('.mv-type .mv-eff')?.textContent?.trim()).toBe('×2');
      expect(el.querySelectorAll('.mv-eff')).toHaveLength(1);
    }
  });

  it('shows no PP for moves without a PP budget', () => {
    const el = mount({ ...flamethrower, pp: undefined }, null);
    expect(el.querySelector('.stat.pp')).toBeNull();
    expect(tipCell(el, 'Max PP')).toBeUndefined();
  });
});
