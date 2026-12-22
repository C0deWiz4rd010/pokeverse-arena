import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { PRESET_LOOKS } from '../../../game/rpg/trainer/cast-looks';
import type { TrainerLook } from '../../../game/rpg/trainer/look';
import { sanitizeLook } from '../../../game/rpg/trainer/look-codec';
import { RpgService } from '../rpg.service';
import { FieldMenuComponent } from './field-menu';
import { LookEditorComponent } from './look-editor';
import { NewAdventureComponent, type NewTrainer } from './new-adventure';

const click = (el: HTMLElement, selector: string) => el.querySelector<HTMLElement>(selector)!.click();

describe('look editor', () => {
  beforeEach(() => localStorage.clear());

  it('reports the look with the chosen option applied, and a random one for the dice', () => {
    const f = TestBed.createComponent(LookEditorComponent);
    f.componentRef.setInput('look', PRESET_LOOKS.boy);
    const got: TrainerLook[] = [];
    f.componentInstance.changed.subscribe((l) => got.push(l));
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    click(el, '#le-tab-hair');
    f.detectChanges();
    click(el, '.le-option[aria-label="Mohawk"]');
    expect(got[0]).toEqual({ ...PRESET_LOOKS.boy, hair: 'mohawk' });
    click(el, '.le-dice');
    expect(sanitizeLook(got[1])).toEqual(got[1]);
    // every group is reachable with Tab, also one where nothing is checked
    for (const group of el.querySelectorAll('[role="radiogroup"]')) {
      expect(group.querySelectorAll('[role="radio"][tabindex="0"]').length).toBeGreaterThan(0);
    }
  });

  it('starts with the preset in one tap, or with the design on top of it', () => {
    const f = TestBed.createComponent(NewAdventureComponent);
    const got: NewTrainer[] = [];
    f.componentInstance.started.subscribe((t) => got.push(t));
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    click(el, '.cr-start');
    expect(got[0]).toEqual({ name: 'Red', look: 'boy', design: null });
    click(el, '.cr-custom');
    f.detectChanges();
    click(el, '#le-tab-extras');
    f.detectChanges();
    click(el, '.le-option[aria-label="With glasses"]');
    f.detectChanges();
    click(el, '.cr-start');
    expect(got[1]!.design).toEqual({ ...PRESET_LOOKS.boy, glasses: true });
  });

  it('applies live from the field menu, and Cancel takes it back', () => {
    const svc = TestBed.inject(RpgService);
    svc.newGame('Ash');
    const f = TestBed.createComponent(FieldMenuComponent);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const tap = (selector: string) => {
      click(el, selector);
      f.detectChanges();
    };
    tap('.fm-look-edit');
    tap('#le-tab-hat');
    tap('.le-option[aria-label="Crown"]');
    expect(svc.look().hat).toBe('crown');
    tap('.look-actions [data-pad-back]');
    expect(svc.look()).toEqual(PRESET_LOOKS.boy);
    expect(svc.game()!.look).toBeUndefined();

    tap('.fm-look-edit');
    tap('#le-tab-presets');
    tap('.le-option[aria-label="Leaf"]');
    expect(svc.appearance()).toBe('girl');
    expect(svc.game()!.look).toBeUndefined();
  });
});
