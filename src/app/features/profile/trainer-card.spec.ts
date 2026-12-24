import { afterEach, describe, expect, it, vi } from 'vitest';
import { frameTile } from '../../game/shop/frames';
import { fitText, renderTrainerCard } from './trainer-card';

/** A canvas context whose text width is 0.6 × font size per character. */
function ctx(): CanvasRenderingContext2D {
  const c = { font: '', measureText: (_t: string) => ({ width: 0 }) as TextMetrics };
  c.measureText = (t: string) => {
    const px = Number(/(\d+)px/.exec(c.font)?.[1] ?? 10);
    return { width: t.length * px * 0.6 } as TextMetrics;
  };
  return c as unknown as CanvasRenderingContext2D;
}

describe('fitText', () => {
  it('keeps the big font for a short name', () => {
    const c = ctx();
    expect(fitText(c, 'Red', 560, '800', 84, 48)).toBe('Red');
    expect(c.font).toContain('84px');
  });

  it('shrinks the font so a 20-character name fits completely', () => {
    const c = ctx();
    const name = 'Professor Willowbark'; // 20 characters
    expect(fitText(c, name, 560, '800', 84, 40)).toBe(name);
    expect(Number(/(\d+)px/.exec(c.font)![1])).toBeLessThan(84);
  });

  it('ellipsizes only below the minimum size', () => {
    const c = ctx();
    const out = fitText(c, 'W'.repeat(40), 560, '800', 84, 48);
    expect(out.endsWith('…')).toBe(true);
    expect(c.measureText(out).width).toBeLessThanOrEqual(560);
    expect(c.font).toContain('48px');
  });

  it('keeps the style prefix (italic titles)', () => {
    const c = ctx();
    fitText(c, 'Rising Challenger', 560, '600', 34, 24, 'italic ');
    expect(c.font.startsWith('italic 600')).toBe(true);
  });
});

describe('renderTrainerCard', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** Draw a card on a context that only writes down what it is asked to do. */
  async function draw(frame?: string, loads = true): Promise<string[]> {
    const done: string[] = [];
    const context = new Proxy(
      {},
      {
        get:
          (_t, name: string) =>
          (...args: unknown[]) => {
            done.push(name === 'drawImage' ? `image ${args.slice(5).join(' ')}` : name);
            return { width: 0, addColorStop: () => undefined };
          },
        set: () => true,
      },
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => cb(new Blob()));
    vi.stubGlobal(
      'Image',
      class {
        onload?: () => void;
        onerror?: () => void;
        set src(_url: string) {
          queueMicrotask(() => (loads ? this.onload?.() : this.onerror?.()));
        }
      },
    );
    await renderTrainerCard({
      name: 'Mara',
      title: 'Trainer',
      rank: 'Ace',
      completion: 10,
      stats: [],
      favoriteIds: [],
      accent: '#111111',
      accent2: '#222222',
      accent3: '#333333',
      version: '1',
      frame,
    });
    return done;
  }

  const tile = frameTile('dots', '#111111', '#222222');

  it('draws no frame unless one is given', async () => {
    expect((await draw()).filter((d) => d.startsWith('image'))).toEqual([]);
  });

  it('lays the frame 10 to 50 from the edge, before any text', async () => {
    const done = await draw(tile);
    const images = done.filter((d) => d.startsWith('image'));
    for (const corner of ['10 10', '1150 10', '1150 580', '10 580']) {
      expect(images).toContain(`image ${corner} 40 40`);
    }
    for (const image of images) {
      const [x, y, w, h] = image.split(' ').slice(1).map(Number) as [
        number,
        number,
        number,
        number,
      ];
      expect(x >= 10 && y >= 10 && x + w <= 1190 && y + h <= 620).toBe(true);
      expect(x + w <= 50 || x >= 1150 || y + h <= 50 || y >= 580).toBe(true);
    }
    const last = done.lastIndexOf(images.at(-1)!);
    expect(done.indexOf('fillText')).toBeGreaterThan(last);
  });

  it('keeps the plain card when the frame cannot be loaded', async () => {
    expect(await draw(tile, false)).toEqual(await draw());
  });
});
