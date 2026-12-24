import { describe, expect, it } from 'vitest';
import { FRAME_IDS, frameItem, frameOf, frameStyle, frameTile, frameUrl } from './frames';

describe('card frames', () => {
  it.each(FRAME_IDS)('draws %s as a square tile in the two given colours only', (id) => {
    const svg = frameTile(id, '#abcdef', '#123456');
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    expect(doc.documentElement.getAttribute('width')).toBe('120');
    expect(doc.documentElement.getAttribute('height')).toBe('120');
    const colours = [...doc.querySelectorAll('*')]
      .flatMap((e) => [e.getAttribute('fill'), e.getAttribute('stroke')])
      .filter((c) => c && c !== 'none');
    expect(new Set(colours)).toEqual(new Set(['#abcdef', '#123456']));
    expect(frameTile(id, '#abcdef', '#123456')).toBe(svg);
  });

  it('draws five different frames', () => {
    expect(new Set(FRAME_IDS.map((id) => frameTile(id, 'a', 'b'))).size).toBe(5);
  });

  // Repeated edges have hairline gaps on the page, so nothing that crosses a cut may be repeated.
  it.each(FRAME_IDS)('splits %s into lines to stretch and ornaments to repeat', (id) => {
    const layers = Object.values(frameStyle(id, '#abcdef', '#123456')).map((css) => {
      const svg = decodeURIComponent(/^url\("data:image\/svg\+xml,(.*)"\)$/.exec(css)![1]!);
      const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
      expect(doc.querySelector('parsererror')).toBeNull();
      return doc.documentElement.innerHTML;
    });
    expect(layers.join('')).not.toBe('');
    const whole = new DOMParser().parseFromString(frameTile(id, '#abcdef', '#123456'), 'text/xml');
    expect(whole.documentElement.innerHTML).toBe(layers.join(''));
    expect(layers[1]).not.toMatch(/M40 |H80/);
  });

  it('knows its shop items and nothing else', () => {
    for (const id of FRAME_IDS) expect(frameOf(frameItem(id))).toBe(id);
    for (const other of ['frame:gold', 'accent:lagoon', null]) expect(frameOf(other)).toBeNull();
  });

  it('gives an address that keeps the colours readable for CSS', () => {
    expect(frameUrl('<svg fill="#fff"/>')).not.toMatch(/["#<> ]/);
  });
});
