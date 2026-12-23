import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CryService } from '../../../core/audio/cry.service';
import { TestBed } from '@angular/core/testing';
import { generationOfDexId } from '../../../core/utils/dex';
import { TRAITS } from '../../../game/modes/daybook/page.testing';
import { CryPuzzleComponent } from './cry';
import { mount, page, setUp } from './puzzle.testing';

describe('CryPuzzleComponent', () => {
  /** A species outside the answer's family, different from every id already used. */
  const miss = (answer: number, skip: number[] = []) =>
    TRAITS.find(
      (t) => t.chain !== TRAITS[answer - 1]!.chain && t.id !== answer && !skip.includes(t.id),
    )!.id;

  beforeEach(() => {
    setUp();
    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('probably');
  });

  const open = () => mount(CryPuzzleComponent, 'cry');

  it('plays the fetched cry and offers it again', async () => {
    const play = vi.spyOn(TestBed.inject(CryService), 'playUrl').mockImplementation(() => {});
    const view = await open();
    await view.click('.play');
    expect(play).toHaveBeenCalledWith('blob:0', view.state().cry.answer, 0.6);
    expect(view.el.querySelector('.play')!.textContent).toContain('Replay cry');
  });

  it('gives the types after one miss and the silhouette after two', async () => {
    const view = await open();
    const { answer } = view.state().cry;
    const first = miss(answer);
    const guess = async (id: number) => {
      view.fixture.componentInstance['guess'](id);
      await view.settle();
    };
    await guess(first);
    expect(view.el.querySelector('.hint')).not.toBeNull();
    expect(view.el.querySelector('.silhouette')).toBeNull();
    expect(view.said.at(-1)).toContain('Tries left: 2');
    await guess(miss(answer, [first]));
    expect(view.el.querySelector('.silhouette img')!.getAttribute('alt')).toContain('Silhouette');
    expect(view.el.querySelectorAll('.misses > li')).toHaveLength(2);
    expect(view.el.textContent).toContain('Try 3 of 3');
  });

  it('shows the fact card with types and generation only, at most 60 points', async () => {
    const view = await open();
    const { answer } = view.state().cry;
    expect(view.el.querySelector('.swap')!.textContent).toContain('Worth at most 60 points');
    await view.click('.swap');
    expect(view.actions).toEqual([{ t: 'card' }]);
    const card = view.el.querySelector('.card')!;
    expect(card.querySelectorAll('pv-type-badge')).toHaveLength(TRAITS[answer - 1]!.types.length);
    expect(card.textContent).toContain(String(generationOfDexId(answer)));
    expect(view.el.textContent).toContain('Worth 60 points now');
    expect(view.el.querySelector('.play')).toBeNull();
  });

  it('asks before playing anything while cries are muted', async () => {
    const cry = TestBed.inject(CryService);
    cry.muted.set(true);
    const view = await open();
    expect(view.el.textContent).toContain('Cries are muted.');
    expect(view.el.querySelector('.play')).toBeNull();
    expect(view.el.querySelector('.swap')).not.toBeNull();
  });

  it('says when the cry cannot be had and fetches it again', async () => {
    let fail = true;
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('x', { status: fail ? 404 : 200 })));
    const view = await open();
    expect(view.el.textContent).toContain("The cry can't be played.");
    fail = false;
    await view.click(view.button('Try again'));
    expect(view.el.querySelector('.play')).not.toBeNull();
  });

  it('reveals the answer after three misses', async () => {
    const start = page();
    const used: number[] = [];
    for (let i = 0; i < 3; i++) used.push(miss(start.cry.answer, used));
    const view = await mount(CryPuzzleComponent, 'cry', start);
    for (const id of used) {
      view.fixture.componentInstance['guess'](id);
      await view.settle();
    }
    expect(view.state().cry.status).toBe('failed');
    expect(view.el.querySelector('.reveal .answer strong')!.textContent).toBeTruthy();
    expect(view.el.querySelector('pv-species-search')).toBeNull();
  });
  it('keeps the focus when the button just used disappears, and words the task to match', async () => {
    const cry = TestBed.inject(CryService);
    cry.muted.set(true);
    const view = await open();
    document.body.appendChild(view.el);
    expect(view.el.querySelector('.lead')!.textContent).not.toContain('Listen');
    const unmute = view.button('Turn cries on');
    unmute.focus();
    await view.click(unmute);
    expect(document.activeElement).toBe(view.el.querySelector('.play'));
    expect(view.el.querySelector('.play')!.getAttribute('data-key')).toBe('r');
    view.el.querySelector<HTMLElement>('.swap')!.focus();
    await view.click('.swap');
    expect(document.activeElement).toBe(view.el.querySelector('.card'));
    expect(view.el.querySelector('.lead')!.textContent).toContain('from the card');
    view.el.remove();
  });
});
