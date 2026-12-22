import { TestBed } from '@angular/core/testing';
import { lookFor } from '../../../game/rpg/trainer/cast-looks';
import { FaceComponent } from './face';
import { SHEET_H, SHEET_W, TrainerArt } from './trainer-art';
import { WalkerComponent } from './walker';

describe('TrainerArt', () => {
  it('paints each look once, and survives a canvas without a context', () => {
    const art = TestBed.inject(TrainerArt);
    const boy = lookFor('boy');
    const sheet = art.sheet(boy);
    expect([sheet.width, sheet.height]).toEqual([SHEET_W, SHEET_H]);
    expect(art.sheet({ ...boy })).toBe(sheet);
    expect(art.sheet(lookFor('nurse'))).not.toBe(sheet);
    expect(art.portrait(boy).width).toBe(36);
    expect(() => art.portraitUrl(boy)).not.toThrow();
  });

  it('draws faces and walkers by key or by look', () => {
    const face = TestBed.createComponent(FaceComponent);
    face.componentRef.setInput('key', 'nurse');
    face.componentRef.setInput('label', 'Nurse');
    face.detectChanges();
    expect((face.nativeElement as HTMLElement).getAttribute('aria-label')).toBe('Nurse');

    const walker = TestBed.createComponent(WalkerComponent);
    walker.componentRef.setInput('look', lookFor('girl'));
    walker.detectChanges();
    expect((walker.nativeElement as HTMLElement).getAttribute('aria-hidden')).toBe('true');
  });
});
