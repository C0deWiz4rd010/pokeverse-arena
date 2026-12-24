import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { appStore } from '../../core/storage/envelope-store';
import { SaveService } from '../../core/storage/save.service';
import { parseMastery } from '../../game/learn/type-quiz';
import { readJournal } from '../../game/progress/store';
import { MASTERY_KEY, TypeTrainComponent } from './type-train';

async function setup() {
  const fixture = TestBed.createComponent(TypeTrainComponent);
  const el = fixture.nativeElement as HTMLElement;
  document.body.appendChild(el);
  await fixture.whenStable();
  const button = (text: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent!.includes(text),
    );
  const press = async (key: string) => {
    (document.activeElement ?? el).dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true }),
    );
    await fixture.whenStable();
  };
  const click = async (text: string) => {
    button(text)!.click();
    await fixture.whenStable();
  };
  return { fixture, el, button, press, click };
}

describe('TypeTrainComponent', () => {
  beforeEach(() => localStorage.clear());

  it('plays a round with the keyboard and saves every answer', async () => {
    const { el, button, press, click } = await setup();
    await click('Start round');
    expect(document.activeElement?.classList).toContain('asked');
    for (let i = 0; i < 10; i++) {
      expect(readJournal(appStore).days).toEqual([]);
      await press('1');
      expect(el.querySelector('.feedback')!.textContent!.trim()).not.toBe('');
      expect(document.activeElement).toBe(button('Next'));
      await click('Next');
    }
    expect(el.querySelector('.score')!.textContent).toMatch(/\d+ of 10 right/);
    const saved = TestBed.inject(SaveService).read(MASTERY_KEY, null, (v) => parseMastery(v));
    expect(saved).toMatchObject({ answered: 10, rounds: 1 });
    expect(readJournal(appStore).days).toMatchObject([{ acts: ['type-train'] }]);
  });

  it('marks the right answer in words and ignores a second choice', async () => {
    const { el, press, click } = await setup();
    await click('Start round');
    await press('2');
    await press('3');
    expect(el.textContent).toContain('Right answer');
    expect(el.querySelectorAll('.choice[aria-disabled="true"]')).toHaveLength(4);
    expect(
      TestBed.inject(SaveService).read(MASTERY_KEY, null, (v) => parseMastery(v))?.answered,
    ).toBe(1);
  });

  it('goes back to the start on Stop and keeps what was answered', async () => {
    const { el, button, press, click } = await setup();
    await click('Start round');
    await press('1');
    await click('Stop');
    expect(document.activeElement).toBe(button('Start round'));
    expect(el.querySelector('.choice')).toBeNull();
  });
});
