import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { RpgService } from '../rpg.service';
import { StarterComponent } from './starter';

describe('StarterComponent', () => {
  it('grants only one partner on a quick double click', async () => {
    const picked: string[] = [];
    let done = (): void => undefined;
    const svc = {
      chooseStarter: (species: string) => {
        picked.push(species);
        return new Promise<void>((resolve) => (done = resolve));
      },
    };
    TestBed.configureTestingModule({ providers: [{ provide: RpgService, useValue: svc }] });
    const fixture = TestBed.createComponent(StarterComponent);
    fixture.detectChanges();
    const cards = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button');
    cards[0]!.click();
    cards[1]!.click();
    fixture.detectChanges();
    expect(picked).toEqual(['bulbasaur']);
    expect(cards[1]!.disabled).toBe(true);
    done();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(cards[1]!.disabled).toBe(false);
  });
});
